import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CAPYTORIO_ELECTRIC_POLE_SPECS,
  CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE,
  isCapytorioElectricPoleVariant,
  type CapytorioDirection,
  type CapytorioRecipeId,
} from '../core/CapytorioData';
import { CAPYTORIO_DIR_DX, CAPYTORIO_DIR_DZ } from '../core/CapytorioLogisticsMath';
import { doesFootprintOverlapSupplyBounds } from '../networks/CapytorioElectricNetwork';
import { createCapytorioMapPreset } from '../core/CapytorioMapExchangeCodec';
import {
  resetActiveCapytorioMapGenToDefault,
  sampleCapytorioBaseResource,
} from '../mapgen/CapytorioTerrainGen';
import { CapytorioFactoryEngine } from '../sim/CapytorioFactoryEngine';
import { CAPYTORIO_TUTORIALS } from '../../engine/TutorialCatalog';
import {
  analyzeDagLayoutAffinities,
  solveProductionDag,
} from './CapytorioRecipeDagSolver';
import {
  resolveBayGenerationPolicy,
  synthesizeBaysFromDag,
  synthesizeDirectInsertionRatioBay,
  synthesizeDualRowMirroredBay,
  synthesizeFluidChemBay,
  synthesizeLabArrayBay,
  synthesizePairedSharedInputBay,
  synthesizeSingleRowMultiInputBay,
  type BayGenerationPolicy,
} from './CapytorioTutorialBayGenerator';
import {
  assignCorridorBeltTracks,
  getMainBusSpillT,
  planCorridorBusTapOff,
  planCorridorFluidChasePipe,
  planCorridorHalfBeltMerge,
  planCorridorMainBusTrunk,
  type CorridorStreamRequest,
} from './CapytorioTutorialCorridorRouter';
import {
  collectProtectedShorelineWaterTiles,
  computeMachineSizeForDir,
  isSolidOreTile,
  tileKey,
} from './CapytorioTutorialSpatialCore';
import {
  instantiateTutorialStamp,
  type TutorialStampSpec,
} from './CapytorioTutorialStampEngine';
import {
  DEFAULT_INTRA_SPINE_BAY_GAP,
  DEFAULT_SPINE_CORRIDOR_WIDTH,
  SPINE_CORRIDOR_LANES,
  createSpineSegment,
  getFluidChaseRangeT,
  getMainBusLaneTForItem,
  inferLiveSpineFromEngine,
  instantiateStampOnSpine,
  isRectClearOfOrePatches,
  planDualSidedSpineLayout,
  reserveCorridorFluidChase,
  resolveOrSelectRootSpineSegment,
  selectOptimalSpineAnchorAndDirection,
  spineLocalToWorld,
} from './CapytorioTutorialSpinePlanner';
import {
  planSpineStage1ScienceForEngine,
} from './CapytorioTutorialScienceSpineBridge';
import {
  detectLiveFactoryZones,
  detectRawOrePatchZones,
} from './CapytorioTutorialZonePlanner';

function createEngineForSeed(seed: number): CapytorioFactoryEngine {
  const engine = new CapytorioFactoryEngine(null);
  engine.applyMapGenConfig(createCapytorioMapPreset('default', seed), true);
  return engine;
}

function assertParametricStampValid(stamp: TutorialStampSpec): void {
  const mirrorModes = stamp.allowMirror ? [false, true] : [false];
  for (const mirrorX of mirrorModes) {
    for (const rot of [0, 1, 2, 3] as const) {
      const inst = instantiateTutorialStamp(stamp, 0, 0, rot, mirrorX);
      const occ = new Map<string, string>();
      const poles: Array<{ gx: number; gz: number; radius: number; wireReach: number }> = [];
      const machines: Array<{
        gx: number;
        gz: number;
        w: number;
        h: number;
        type: string;
        toolId: string;
        dir: CapytorioDirection;
        label: string;
      }> = [];

      for (const m of inst.machines) {
        const toolId = m.toolId ?? CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[m.machineType];
        const { w, h } = computeMachineSizeForDir(m.machineType, m.dir, toolId);
        for (let dz = 0; dz < h; dz++) {
          for (let dx = 0; dx < w; dx++) {
            const k = tileKey(m.gx + dx, m.gz + dz);
            assert.equal(
              occ.has(k),
              false,
              `${stamp.id} (rot=${rot}, mirror=${mirrorX}): tile ${k} overlap between ${occ.get(k)} and ${m.label}`
            );
            occ.set(k, m.label);
          }
        }
        if (m.machineType === 'chest' && isCapytorioElectricPoleVariant(toolId)) {
          const spec = CAPYTORIO_ELECTRIC_POLE_SPECS[toolId];
          poles.push({
            gx: m.gx,
            gz: m.gz,
            radius: spec.supplyAreaDistance,
            wireReach: spec.maxWireDistance,
          });
        }
        machines.push({
          gx: m.gx,
          gz: m.gz,
          w,
          h,
          type: m.machineType,
          toolId,
          dir: m.dir,
          label: m.label,
        });
      }

      // Verify every electric machine (assembler, lab, inserter) is covered by a pole
      assert.ok(poles.length > 0, `${stamp.id}: must include electric poles`);
      for (const m of machines) {
        if (m.type === 'assembler' || m.type === 'lab' || m.type === 'inserter') {
          const covered = poles.some((p) =>
            doesFootprintOverlapSupplyBounds(
              m.gx,
              m.gz,
              m.w,
              m.h,
              p.gx - p.radius,
              p.gx + p.radius,
              p.gz - p.radius,
              p.gz + p.radius
            )
          );
          assert.equal(
            covered,
            true,
            `${stamp.id} (rot=${rot}, mirror=${mirrorX}): ${m.label} at (${m.gx},${m.gz}) is not powered by any pole`
          );
        }
      }

      // Verify all poles inside the stamp form one connected wire graph
      if (poles.length > 1) {
        const visited = new Set<number>([0]);
        const queue = [0];
        for (let head = 0; head < queue.length; head++) {
          const a = poles[queue[head]];
          for (let j = 0; j < poles.length; j++) {
            if (visited.has(j)) continue;
            const b = poles[j];
            const dist = Math.hypot(a.gx - b.gx, a.gz - b.gz);
            if (dist <= Math.min(a.wireReach, b.wireReach) + 1e-6) {
              visited.add(j);
              queue.push(j);
            }
          }
        }
        assert.equal(
          visited.size,
          poles.length,
          `${stamp.id} (rot=${rot}, mirror=${mirrorX}): poles are disconnected (${visited.size}/${poles.length})`
        );
      }

      // Verify every inserter picks from and drops onto an occupied belt/building tile
      for (const m of machines) {
        if (m.type !== 'inserter') continue;
        const reach = m.toolId === 'long_handed_inserter' ? 2 : 1;
        const pickKey = tileKey(
          m.gx - CAPYTORIO_DIR_DX[m.dir] * reach,
          m.gz - CAPYTORIO_DIR_DZ[m.dir] * reach
        );
        const dropKey = tileKey(
          m.gx + CAPYTORIO_DIR_DX[m.dir] * reach,
          m.gz + CAPYTORIO_DIR_DZ[m.dir] * reach
        );
        assert.ok(
          occ.has(pickKey),
          `${stamp.id} (rot=${rot}, mirror=${mirrorX}): inserter ${m.label} picks from empty tile ${pickKey}`
        );
        assert.ok(
          occ.has(dropKey),
          `${stamp.id} (rot=${rot}, mirror=${mirrorX}): inserter ${m.label} drops onto empty tile ${dropKey}`
        );
      }

      // Verify every non-power port sits flush on corridor edge lx=0 in canonical space
      for (const p of stamp.ports) {
        if (p.kind !== 'power') {
          assert.equal(p.lx, 0, `${stamp.id}: port ${p.id} must be flush at lx=0, got lx=${p.lx}`);
        }
      }
      assert.ok(
        stamp.expansionRunway && stamp.expansionRunway.lx === stamp.width,
        `${stamp.id}: expansionRunway must open cleanly past lx=${stamp.width}`
      );
    }
  }
}

test('CapytorioRecipeDagSolver: analyzeDagLayoutAffinities detects 3:2 direct insertion, shared-input pairing, and half-belt eligibility', () => {
  const dag = solveProductionDag(
    [
      { itemId: 'automation_science_pack', ratePerSec: 1.0 },
      { itemId: 'logistic_science_pack', ratePerSec: 1.0 },
    ],
    {
      assemblerVariant: 'assembling_machine_1',
      beltTier: 'transport_belt',
      rawResources: new Set(['iron_plate', 'copper_plate', 'coal', 'stone']),
    }
  );
  const aff = analyzeDagLayoutAffinities(dag);

  const cableCircuit = aff.directInsertionPairs.find(
    (p) => p.producerRecipeId === 'copper_cable' && p.consumerRecipeId === 'electronic_circuit'
  );
  assert.ok(cableCircuit, 'Must detect copper_cable -> electronic_circuit direct-insertion pair');
  assert.equal(cableCircuit.producerPerTile, 3);
  assert.equal(cableCircuit.consumerPerTile, 2);

  const beltInserter = aff.sharedInputPairs.find(
    (p) =>
      (p.recipeA === 'transport_belt' && p.recipeB === 'inserter') ||
      (p.recipeA === 'inserter' && p.recipeB === 'transport_belt')
  );
  assert.ok(beltInserter, 'Must pair transport_belt + inserter sharing iron_plate & iron_gear_wheel');
  assert.ok(beltInserter.sharedSolidInputs.includes('iron_plate'));
  assert.ok(beltInserter.sharedSolidInputs.includes('iron_gear_wheel'));

  const redHalf = aff.halfBeltEligibleInputsByRecipe.get('automation_science_pack');
  assert.ok(
    redHalf?.has('copper_plate') && redHalf?.has('iron_gear_wheel'),
    'Red Science inputs (1/s each <= 7.5/s) must be eligible for half-belt lane sharing'
  );
});

test('CapytorioTutorialBayGenerator: all parametric archetypes (Labs, Dual-Row, Paired, 3:2/1:1 DI, Multi-Input, Fluid AM2/Chem, DAG compiler) pass geometry, reach & power across all orientations', () => {
  const defaultPolicy: BayGenerationPolicy = {
    poleTier: 'small_electric_pole',
    assemblerTier: 'assembling_machine_1',
    beltTier: 'transport_belt',
    allowHalfBeltInputs: true,
  };

  const labs = synthesizeLabArrayBay(4, defaultPolicy);
  assertParametricStampValid(labs.baseStamp);
  assertParametricStampValid(labs.extensionStamp!);
  assert.equal(labs.baseStamp.height, 9);
  assert.ok(labs.baseStamp.ports.some((p) => p.id === 'purple_yellow_in'));
  assert.ok(labs.baseStamp.ports.some((p) => p.id === 'red_green_in'));
  assert.ok(labs.baseStamp.ports.some((p) => p.id === 'military_in'));
  assert.ok(labs.baseStamp.ports.some((p) => p.id === 'blue_in'));

  const redCompact = synthesizeDualRowMirroredBay({
    recipeId: 'automation_science_pack',
    outputItemId: 'automation_science_pack',
    solidInputs: [
      { itemId: 'copper_plate', ratePerSec: 1.0 },
      { itemId: 'iron_gear_wheel', ratePerSec: 1.0 },
    ],
    outputRatePerSec: 1.0,
    machineCount: 10,
    policy: defaultPolicy,
  });
  assertParametricStampValid(redCompact.baseStamp);
  assertParametricStampValid(redCompact.extensionStamp!);
  assert.equal(redCompact.inputs[0].requiresHalfBeltMerge, true);

  const wideDual = synthesizeDualRowMirroredBay({
    recipeId: 'electronic_circuit',
    outputItemId: 'electronic_circuit',
    solidInputs: [
      { itemId: 'iron_plate', ratePerSec: 10.0 },
      { itemId: 'copper_cable', ratePerSec: 14.0 },
    ],
    outputRatePerSec: 10.0,
    machineCount: 6,
    policy: defaultPolicy,
  });
  assertParametricStampValid(wideDual.baseStamp);
  assert.equal(wideDual.baseStamp.height, 14);

  const paired = synthesizePairedSharedInputBay({
    recipeA: 'transport_belt',
    outputItemA: 'transport_belt',
    outputRateA: 2.0,
    countA: 4,
    recipeB: 'inserter',
    outputItemB: 'inserter',
    outputRateB: 2.0,
    countB: 4,
    sharedInputs: [
      { itemId: 'iron_plate', ratePerSec: 4.0 },
      { itemId: 'iron_gear_wheel', ratePerSec: 4.0 },
    ],
    uniqueInputB: { itemId: 'electronic_circuit', ratePerSec: 2.0 },
    policy: defaultPolicy,
  });
  assertParametricStampValid(paired.baseStamp);
  assertParametricStampValid(paired.extensionStamp!);

  const di32 = synthesizeDirectInsertionRatioBay({
    producerRecipeId: 'copper_cable',
    producerInputItem: 'copper_plate',
    producerInputRatePerSec: 6.0,
    consumerRecipeId: 'electronic_circuit',
    consumerOutputItem: 'electronic_circuit',
    consumerOutputRatePerSec: 4.0,
    consumerExternalInputs: [{ itemId: 'iron_plate', ratePerSec: 4.0 }],
    ratio: '3:2',
    tileCount: 2,
    policy: defaultPolicy,
  });
  assertParametricStampValid(di32.baseStamp);
  assertParametricStampValid(di32.extensionStamp!);

  const di11 = synthesizeDirectInsertionRatioBay({
    producerRecipeId: 'iron_stick',
    producerInputItem: 'iron_plate',
    producerInputRatePerSec: 2.0,
    consumerRecipeId: 'rail',
    consumerOutputItem: 'rail',
    consumerOutputRatePerSec: 2.0,
    consumerExternalInputs: [
      { itemId: 'stone', ratePerSec: 1.0 },
      { itemId: 'steel_plate', ratePerSec: 1.0 },
    ],
    ratio: '1:1',
    tileCount: 2,
    policy: defaultPolicy,
  });
  assertParametricStampValid(di11.baseStamp);

  const multi3 = synthesizeSingleRowMultiInputBay({
    recipeId: 'chemical_science_pack',
    outputItemId: 'chemical_science_pack',
    solidInputs: [
      { itemId: 'engine_unit', ratePerSec: 0.5 },
      { itemId: 'advanced_circuit', ratePerSec: 0.75 },
      { itemId: 'sulfur', ratePerSec: 0.25 },
    ],
    outputRatePerSec: 0.5,
    machineCount: 4,
    policy: defaultPolicy,
  });
  assertParametricStampValid(multi3.baseStamp);
  assertParametricStampValid(multi3.extensionStamp!);

  const fluidAm2 = synthesizeFluidChemBay({
    recipeId: 'processing_unit',
    outputItemId: 'processing_unit',
    machineVariant: 'assembling_machine_2',
    solidInputs: [
      { itemId: 'electronic_circuit', ratePerSec: 4.0 },
      { itemId: 'advanced_circuit', ratePerSec: 0.4 },
    ],
    fluidInputs: [{ itemId: 'sulfuric_acid', ratePerSec: 1.0 }],
    outputRatePerSec: 0.2,
    isFluidOutput: false,
    machineCount: 2,
    policy: defaultPolicy,
  });
  assertParametricStampValid(fluidAm2.baseStamp);

  const chemPlastic = synthesizeFluidChemBay({
    recipeId: 'plastic_bar',
    outputItemId: 'plastic_bar',
    machineVariant: 'chemical_plant',
    solidInputs: [{ itemId: 'coal', ratePerSec: 2.0 }],
    fluidInputs: [{ itemId: 'petroleum_gas', ratePerSec: 40.0 }],
    outputRatePerSec: 4.0,
    isFluidOutput: false,
    machineCount: 2,
    policy: defaultPolicy,
  });
  assertParametricStampValid(chemPlastic.baseStamp);

  const chemLube = synthesizeFluidChemBay({
    recipeId: 'lubricant',
    outputItemId: 'lubricant',
    machineVariant: 'chemical_plant',
    solidInputs: [],
    fluidInputs: [{ itemId: 'heavy_oil', ratePerSec: 20.0 }],
    outputRatePerSec: 20.0,
    isFluidOutput: true,
    machineCount: 2,
    policy: defaultPolicy,
  });
  assertParametricStampValid(chemLube.baseStamp);

  // Verify tech-aware policy keeps bay dimensions 100% invariant when upgrading to medium poles / AM2!
  const eng = createEngineForSeed(424242);
  try {
    const earlyPolicy = resolveBayGenerationPolicy(eng);
    assert.equal(earlyPolicy.poleTier, 'small_electric_pole');
    assert.equal(earlyPolicy.assemblerTier, 'assembling_machine_1');

    eng.unlockedTechs.add('electric_energy_distribution_1');
    eng.unlockedTechs.add('automation_2');
    eng.addPocketItem('medium_electric_pole', 12);
    eng.addPocketItem('assembling_machine_2', 12);
    const upgradedPolicy = resolveBayGenerationPolicy(eng);
    assert.equal(upgradedPolicy.poleTier, 'medium_electric_pole');
    assert.equal(upgradedPolicy.assemblerTier, 'assembling_machine_2');

    const redUpgraded = synthesizeDualRowMirroredBay({
      recipeId: 'automation_science_pack',
      outputItemId: 'automation_science_pack',
      solidInputs: [
        { itemId: 'copper_plate', ratePerSec: 1.0 },
        { itemId: 'iron_gear_wheel', ratePerSec: 1.0 },
      ],
      outputRatePerSec: 1.0,
      machineCount: 10,
      policy: upgradedPolicy,
    });
    assert.equal(redUpgraded.baseStamp.width, redCompact.baseStamp.width);
    assert.equal(redUpgraded.baseStamp.height, redCompact.baseStamp.height);
    assertParametricStampValid(redUpgraded.baseStamp);

    // Full DAG -> Bays compilation smoke test
    const dag = solveProductionDag(
      [
        { itemId: 'automation_science_pack', ratePerSec: 0.5 },
        { itemId: 'logistic_science_pack', ratePerSec: 0.5 },
      ],
      {
        assemblerVariant: 'assembling_machine_1',
        rawResources: new Set(['iron_plate', 'copper_plate']),
      }
    );
    const compiledBays = synthesizeBaysFromDag(dag, {
      policy: defaultPolicy,
      includeLabArray: true,
      labCount: 4,
    });
    assert.ok(compiledBays.some((b) => b.archetype === 'lab_array'));
    assert.ok(compiledBays.some((b) => b.archetype === 'direct_insertion_ratio'));
    assert.ok(compiledBays.some((b) => b.archetype === 'paired_shared_input'));
    for (const b of compiledBays) {
      assertParametricStampValid(b.baseStamp);
    }
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CapytorioTutorialCorridorRouter: interval-graph coloring reuses corridor tracks and places crisp half-belt T-mergers', () => {
  const seg = createSpineSegment('test_seg', -34, -40, 2, 8, 'root');
  // Mirror the user's screenshot: electronic_circuit runs s=68..52 (bottom -> inserter),
  // logistic_science_pack runs s=30..2 (green science -> labs): non-overlapping so they MUST reuse 1 track!
  const streams: CorridorStreamRequest[] = [
    {
      id: 'circuits_up',
      itemId: 'electronic_circuit',
      source: { coord: spineLocalToWorld(seg, 68, 7), side: 'A', s: 68, t: 7, dir: 3 },
      targets: [{ coord: spineLocalToWorld(seg, 52, 7), side: 'A', s: 52, t: 7, dir: 1 }],
    },
    {
      id: 'green_sci_up',
      itemId: 'logistic_science_pack',
      source: { coord: spineLocalToWorld(seg, 30, 7), side: 'A', s: 30, t: 7, dir: 3 },
      targets: [{ coord: spineLocalToWorld(seg, 2, 7), side: 'A', s: 2, t: 7, dir: 1 }],
    },
    {
      id: 'red_sci_up',
      itemId: 'automation_science_pack',
      source: { coord: spineLocalToWorld(seg, 16, 7), side: 'A', s: 16, t: 7, dir: 3 },
      targets: [{ coord: spineLocalToWorld(seg, 0, 7), side: 'A', s: 0, t: 7, dir: 1 }],
    },
  ];

  const assigned = assignCorridorBeltTracks(seg, streams);
  assert.equal(assigned.overflow.length, 0);
  assert.equal(assigned.peakTracksUsed, 2, '3 streams with 2 non-overlapping spans must pack into just 2 slim tracks');
  assert.equal(assigned.reusedTrackCount, 1, 'Non-overlapping circuit and green science streams must reuse the same track column');

  const circTrack = assigned.assigned.find((a) => a.stream.id === 'circuits_up')!;
  const redTrack = assigned.assigned.find((a) => a.stream.id === 'red_sci_up')!;
  assert.equal(circTrack.trackT, redTrack.trackT);

  // Verify half-belt T-merger geometry on both Side A and Side B
  const portA = spineLocalToWorld(seg, 16, 8);
  const mergeA = planCorridorHalfBeltMerge(seg, 'A', portA, 'copper_plate', 'iron_gear_wheel');
  assert.equal(mergeA.mergeT, 7);
  assert.equal(mergeA.machines.length, 3);
  assert.equal(mergeA.mergeDir, seg.sideADir);
  assert.equal(mergeA.entryA.dir, seg.spineDir);
  assert.equal(mergeA.entryB.dir, (seg.spineDir + 2) & 3);
});

test('CapytorioTutorialSpinePlanner: zero-bias orientation, strict ore-patch miner protection & Side A/B flush alignment', () => {
  try {
    const seeds = [424242, 13371337, 987654];
    const policy: BayGenerationPolicy = {
      poleTier: 'small_electric_pole',
      assemblerTier: 'assembling_machine_1',
      beltTier: 'transport_belt',
      allowHalfBeltInputs: true,
    };

    for (const seed of seeds) {
      const engine = createEngineForSeed(seed);
      const zoneMap = detectLiveFactoryZones(engine);
      const oreZones = detectRawOrePatchZones();
      const cand = selectOptimalSpineAnchorAndDirection(
        engine,
        zoneMap,
        zoneMap.hardReservedRunways,
        {
          searchCenter: { gx: 0, gz: 0 },
          feederTargets: [{ gx: 0, gz: 0 }],
        }
      );
      assert.ok(cand, `Seed ${seed}: must find an open dual-sided spine anchor`);

      const dag = solveProductionDag(
        [
          { itemId: 'automation_science_pack', ratePerSec: 0.5 },
          { itemId: 'logistic_science_pack', ratePerSec: 0.5 },
        ],
        {
          assemblerVariant: 'assembling_machine_1',
          rawResources: new Set(['iron_plate', 'copper_plate']),
        }
      );
      const aff = analyzeDagLayoutAffinities(dag);
      const bays = synthesizeBaysFromDag(dag, { policy, includeLabArray: true, labCount: 4 });
      const spinePlan = planDualSidedSpineLayout(
        engine,
        bays,
        aff.edges,
        cand.segment,
        zoneMap,
        zoneMap.hardReservedRunways
      );

      assert.equal(
        spinePlan.bays.length,
        bays.length,
        `Seed ${seed}: expected all ${bays.length} bays placed on spine, got ${spinePlan.bays.length}`
      );

      // Verify zero machines overlap any raw ore tile and every bay preserves ore-patch miner clearance!
      for (const pb of spinePlan.bays) {
        assert.equal(
          isRectClearOfOrePatches(pb.instance.bounds, oreZones, 8),
          true,
          `Seed ${seed}: bay ${pb.bay.id} violated ore-patch miner clearance`
        );
        for (const m of pb.instance.machines) {
          const res = sampleCapytorioBaseResource(m.gx, m.gz);
          assert.equal(
            Boolean(res && res.resource !== 'crude_oil'),
            false,
            `Seed ${seed}: machine ${m.label} at (${m.gx},${m.gz}) overlapped raw ore`
          );
        }
      }

      // Verify Side A + Side B dual-sided instantiation keeps lx=0 flush on corridor across all 4 spineDirs!
      const testLab = synthesizeLabArrayBay(4, policy).baseStamp;
      for (const d of [0, 1, 2, 3] as const) {
        const s = createSpineSegment(`dir_${d}`, 0, 0, d, 8, 'root');
        const instA = instantiateStampOnSpine(testLab, s, 'A', 4, 0);
        const instB = instantiateStampOnSpine(testLab, s, 'B', 4, 0);
        const pA = instA.ports.find((p) => p.id === 'red_green_in')!;
        const pB = instB.ports.find((p) => p.id === 'red_green_in')!;
        assert.equal(pA.dir, s.sideADir, `spineDir=${d} Side A input must flow along sideADir`);
        assert.equal(pB.dir, s.sideBDir, `spineDir=${d} Side B input must flow along sideBDir`);
      }
    }
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CapytorioTutorialSpinePlanner: infers live spine & adopts player-built reference factory layout without duplicating rows', () => {
  try {
    const engine = createEngineForSeed(424242);
    engine.freeBuildMode = true;

    // Build a clean player-built spine matching the user's attached factory screenshot geometry
    // on dry ground: Labs at top, Red Science (5+5), Green Science (6+6), Belt/Inserter (6+6),
    // 3:2 Cable->Circuit below, and Iron Gears across the corridor!
    const zoneMap = detectLiveFactoryZones(engine);
    const cand = selectOptimalSpineAnchorAndDirection(
      engine,
      zoneMap,
      zoneMap.hardReservedRunways,
      { searchCenter: { gx: 0, gz: 0 }, probeLengthS: 64, probeSideDepthT: 26 }
    );
    assert.ok(cand, 'Must find open ground to stage reference player factory');
    const seg = cand.segment;

    const policy: BayGenerationPolicy = {
      poleTier: 'small_electric_pole',
      assemblerTier: 'assembling_machine_1',
      beltTier: 'transport_belt',
      allowHalfBeltInputs: true,
    };

    const refBays = [
      { bay: synthesizeLabArrayBay(6, policy), side: 'A' as const, s: 0 },
      {
        bay: synthesizeDualRowMirroredBay({
          recipeId: 'automation_science_pack',
          outputItemId: 'automation_science_pack',
          solidInputs: [
            { itemId: 'copper_plate', ratePerSec: 1 },
            { itemId: 'iron_gear_wheel', ratePerSec: 1 },
          ],
          outputRatePerSec: 1,
          machineCount: 10,
          policy,
        }),
        side: 'A' as const,
        s: 12,
      },
      {
        bay: synthesizeDualRowMirroredBay({
          recipeId: 'logistic_science_pack',
          outputItemId: 'logistic_science_pack',
          solidInputs: [
            { itemId: 'transport_belt', ratePerSec: 1 },
            { itemId: 'inserter', ratePerSec: 1 },
          ],
          outputRatePerSec: 1,
          machineCount: 12,
          policy,
        }),
        side: 'A' as const,
        s: 25,
      },
      {
        bay: synthesizeDualRowMirroredBay({
          recipeId: 'iron_gear_wheel',
          outputItemId: 'iron_gear_wheel',
          solidInputs: [{ itemId: 'iron_plate', ratePerSec: 12 }],
          outputRatePerSec: 6,
          machineCount: 6,
          policy,
        }),
        side: 'B' as const,
        s: 12,
      },
    ];

    for (const item of refBays) {
      const inst = instantiateStampOnSpine(item.bay.baseStamp, seg, item.side, item.s, 0);
      for (const m of inst.machines) {
        const tool = m.toolId ?? CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[m.machineType];
        engine.placeMachine(tool, m.gx, m.gz, m.dir, m.recipeId);
      }
    }

    const inferred = inferLiveSpineFromEngine(engine);
    assert.ok(inferred.rootSegment, 'Must infer live spine alignment from player-built rows');
    assert.equal(inferred.liveLabCount, 6);
    assert.equal(inferred.adoptedMachineCounts.get('automation_science_pack'), 10);
    assert.equal(inferred.adoptedMachineCounts.get('logistic_science_pack'), 12);
    assert.equal(inferred.adoptedMachineCounts.get('iron_gear_wheel'), 6);
    assert.ok(
      inferred.bays.some((b) => b.openTailTiles >= 6),
      'Must detect open outward tail tiles for future in-place expansion'
    );

    // Running Red-only Spine planner on this already-complete player factory must adopt cleanly with 0 duplicate builds!
    const redAdopt = planSpineStage1ScienceForEngine(engine, 'red_only');
    assert.equal(redAdopt.ok, true);
    assert.equal(
      redAdopt.plan!.phases.every((p) => p.actions.every((a) => a.kind !== 'place_machine')),
      true,
      'Must adopt existing player Red Science + Labs + Gears without placing duplicate machines'
    );

    // Regression guard: inferLiveSpineFromEngine must reconstruct non-overlapping corridor origins across all 4 cardinal spine directions!
    for (let d = 0 as CapytorioDirection; d < 4; d = (d + 1) as CapytorioDirection) {
      const dirEngine = createEngineForSeed(424242);
      dirEngine.freeBuildMode = true;
      const testSeg = createSpineSegment(`dir_${d}`, 40, 40, d, 8, 'root');
      const labBay = synthesizeLabArrayBay(4, policy);
      const redBay = synthesizeDualRowMirroredBay({
        recipeId: 'automation_science_pack',
        outputItemId: 'automation_science_pack',
        solidInputs: [
          { itemId: 'copper_plate', ratePerSec: 1 },
          { itemId: 'iron_gear_wheel', ratePerSec: 1 },
        ],
        outputRatePerSec: 1,
        machineCount: 4,
        policy,
      });
      for (const item of [
        { bay: labBay, s: 0 },
        { bay: redBay, s: 12 },
      ]) {
        const inst = instantiateStampOnSpine(item.bay.baseStamp, testSeg, 'A', item.s, 0);
        for (const m of inst.machines) {
          const tool = m.toolId ?? CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[m.machineType];
          dirEngine.placeMachine(tool, m.gx, m.gz, m.dir, m.recipeId);
        }
      }
      const infDir = inferLiveSpineFromEngine(dirEngine);
      assert.ok(infDir.rootSegment, `Direction ${d}: must infer rootSegment`);
      assert.equal(infDir.rootSegment!.spineDir, d, `Direction ${d}: inferred spineDir must match`);
      // Corridor tiles [t = 0..cw-1] at s=0..15 must never overlap any placed Lab/Assembler machine!
      for (let s = 0; s < 16; s += 2) {
        for (let t = 0; t < infDir.rootSegment!.corridorWidth; t++) {
          const w = spineLocalToWorld(infDir.rootSegment!, s, t);
          const occ = dirEngine.getMachineAt(w.gx, w.gz);
          assert.equal(
            occ,
            undefined,
            `Direction ${d}: inferred corridor tile (s=${s}, t=${t}) -> (${w.gx},${w.gz}) collided with ${occ?.type}`
          );
        }
      }
    }
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('TutorialCatalog splits Starter, Coal Power, Red, Green, Military & Blue Science into separate player choices', () => {
  const expectedIds = [
    'capytorio_starter_autopilot',
    'capytorio_red_science_autopilot',
    'capytorio_green_science_autopilot',
    'capytorio_military_science_autopilot',
    'capytorio_blue_science_autopilot',
    'capytorio_science_autopilot',
    'capytorio_coal_power_autopilot',
  ];
  for (const id of expectedIds) {
    assert.ok(
      CAPYTORIO_TUTORIALS.some((t) => t.id === id),
      `Expected ${id} in CAPYTORIO_TUTORIALS`
    );
  }
});

test('16-tile Foundry/EM-ready corridor: 2+2 Main Bus splitters, zero-surface-belt Fluid Chase hops & staggered back-to-back underground chase pipes', () => {
  try {
    assert.equal(DEFAULT_SPINE_CORRIDOR_WIDTH, 16, 'Default spine corridor must be 16 tiles wide');
    assert.equal(DEFAULT_INTRA_SPINE_BAY_GAP, 5, 'Intra-spine bay pitch must leave 5 tiles for Foundries & EM Plants');

    const engine = createEngineForSeed(424242);
    const zoneMap = detectLiveFactoryZones(engine);
    const cand = selectOptimalSpineAnchorAndDirection(
      engine,
      zoneMap,
      zoneMap.hardReservedRunways,
      { searchCenter: { gx: 0, gz: 0 }, corridorWidth: 16, probeLengthS: 44, probeSideDepthT: 18 }
    );
    assert.ok(cand, 'Must find a clean 16-tile spine anchor on seed 424242');
    const seg = cand.segment;
    assert.equal(seg.corridorWidth, 16);

    // Verify canonical 2+2 bus lanes & dedicated non-colliding spill gaps; Coal & Plastic NEVER on Main Bus!
    assert.equal(getMainBusLaneTForItem(seg, 'iron_plate'), SPINE_CORRIDOR_LANES.MAIN_BUS_IRON_T);
    assert.equal(getMainBusLaneTForItem(seg, 'copper_plate'), SPINE_CORRIDOR_LANES.MAIN_BUS_COPPER_T);
    assert.equal(getMainBusLaneTForItem(seg, 'steel_plate'), SPINE_CORRIDOR_LANES.MAIN_BUS_STEEL_T);
    assert.equal(getMainBusLaneTForItem(seg, 'electronic_circuit'), SPINE_CORRIDOR_LANES.MAIN_BUS_CIRCUIT_T);
    assert.equal(getMainBusLaneTForItem(seg, 'coal'), null, 'Coal must NEVER receive a Main Bus lane');
    assert.equal(getMainBusLaneTForItem(seg, 'plastic_bar'), null, 'Plastic must NEVER receive a Main Bus lane');

    assert.equal(getMainBusSpillT(seg, 'iron_plate'), 0);
    assert.equal(getMainBusSpillT(seg, 'copper_plate'), 3);
    assert.equal(getMainBusSpillT(seg, 'steel_plate'), 4);
    assert.equal(getMainBusSpillT(seg, 'electronic_circuit'), 7);

    const chaseRange = getFluidChaseRangeT(seg);
    assert.deepEqual(chaseRange, { startT: 9, endT: 12 }, 'Fluid & Molten Metal Chase must reserve t=9..12');

    const reserved = new Set<string>();
    const fluidChaseBlocked = new Set<string>();
    reserveCorridorFluidChase(seg, 0, 36, fluidChaseBlocked);

    const ironTrunk = planCorridorMainBusTrunk(engine, seg, 'iron_plate', 0, 32, reserved);
    const copperTrunk = planCorridorMainBusTrunk(engine, seg, 'copper_plate', 0, 32, reserved);
    assert.equal(ironTrunk.ok, true, 'Iron Main Bus trunk must plan cleanly along t=1');
    assert.equal(copperTrunk.ok, true, 'Copper Main Bus trunk must plan cleanly along t=2');

    // Tap Copper (t=2 -> spill t=3) across the 4-tile Fluid Chase (t=9..12) to Side A (t=16)
    const sideAPortWorld = spineLocalToWorld(seg, 16, 16);
    const usedSplitters = new Set<string>();
    const tapSideA = planCorridorBusTapOff(
      engine,
      seg,
      'copper_plate',
      0,
      32,
      { gx: sideAPortWorld.gx, gz: sideAPortWorld.gz, dir: seg.sideADir },
      reserved,
      fluidChaseBlocked,
      fluidChaseBlocked,
      usedSplitters,
      'Test Copper -> Side A'
    );
    assert.equal(tapSideA.ok, true, 'Copper tap across 4-tile Fluid Chase to Side A must succeed');
    assert.equal(tapSideA.spillT, 3, 'Copper splitter must spill into dedicated gap t=3');
    for (const act of tapSideA.actions) {
      if (act.kind === 'drag_belt_line') {
        for (const p of act.path) {
          assert.equal(
            fluidChaseBlocked.has(tileKey(p.gx, p.gz)),
            false,
            `Tap to Side A placed a surface belt inside reserved t=9..12 Fluid Chase at (${p.gx},${p.gz})`
          );
          assert.equal(isSolidOreTile(p.gx, p.gz), false, 'Tap belt must never touch solid ore');
        }
      }
    }

    // Tap Copper (t=2 -> spill t=3) across Iron Bus (t=1) directly into Side B (t=-1) via direct goal tunnel exit!
    const sideBPortWorld = spineLocalToWorld(seg, 24, -1);
    reserved.add(tileKey(sideBPortWorld.gx, sideBPortWorld.gz));
    const tapSideB = planCorridorBusTapOff(
      engine,
      seg,
      'copper_plate',
      0,
      32,
      { gx: sideBPortWorld.gx, gz: sideBPortWorld.gz, dir: seg.sideBDir },
      reserved,
      fluidChaseBlocked,
      fluidChaseBlocked,
      usedSplitters,
      'Test Copper -> Side B'
    );
    assert.equal(tapSideB.ok, true, 'Copper tap across Iron Bus into Side B bay must succeed');

    // Plan Molten Iron (t=9) and Molten Copper (t=10) inside the Fluid Chase with staggered surface tees
    const moltenFe = planCorridorFluidChasePipe(engine, seg, 'molten_iron', 0, 32, [10, 22], reserved);
    const moltenCu = planCorridorFluidChasePipe(engine, seg, 'molten_copper', 0, 32, [14, 26], reserved);
    assert.equal(moltenFe.ok, true, 'Molten Iron chase pipe must plan cleanly along t=9');
    assert.equal(moltenCu.ok, true, 'Molten Copper chase pipe must plan cleanly along t=10');
    assert.equal(moltenFe.laneT, 9);
    assert.equal(moltenCu.laneT, 10);
    assert.ok(
      (moltenFe.pipeDrag?.tunnels?.length ?? 0) >= 2 && (moltenCu.pipeDrag?.tunnels?.length ?? 0) >= 2,
      'Long straight Fluid Chase runs must pack back-to-back pipe_to_ground spans'
    );
    for (const drag of [moltenFe.pipeDrag!, moltenCu.pipeDrag!]) {
      for (const p of drag.path) {
        assert.equal(isSolidOreTile(p.gx, p.gz), false, 'Fluid Chase pipe must never touch solid ore');
      }
    }
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('inferLiveSpineFromEngine reconstructs corridorWidth=16, nextSA, nextSB, and activeBusLanes while ignoring Starter Mall cells and distant foreign belts', () => {
  try {
    const engine = createEngineForSeed(424242);
    engine.freeBuildMode = true;
    const zoneMap = detectLiveFactoryZones(engine);
    const cand = selectOptimalSpineAnchorAndDirection(
      engine,
      zoneMap,
      zoneMap.hardReservedRunways,
      { searchCenter: { gx: 0, gz: 0 }, corridorWidth: 16, probeLengthS: 44, probeSideDepthT: 18 }
    );
    assert.ok(cand, 'Must find 16-tile spine anchor');
    const seg = cand.segment;
    const policy: BayGenerationPolicy = {
      poleTier: 'small_electric_pole',
      assemblerTier: 'assembling_machine_1',
      beltTier: 'transport_belt',
      allowHalfBeltInputs: true,
    };

    // Place Labs (Side A, s=0), Red Science (Side A, s=16), Shared 4-assembler Gear bay (Side B, s=0)
    const staged = [
      { bay: synthesizeLabArrayBay(4, policy), side: 'A' as const, s: 0 },
      {
        bay: synthesizeDualRowMirroredBay({
          recipeId: 'automation_science_pack',
          outputItemId: 'automation_science_pack',
          solidInputs: [
            { itemId: 'copper_plate', ratePerSec: 1 },
            { itemId: 'iron_gear_wheel', ratePerSec: 1 },
          ],
          outputRatePerSec: 1,
          machineCount: 10,
          policy,
        }),
        side: 'A' as const,
        s: 16,
      },
      {
        bay: synthesizeDualRowMirroredBay({
          recipeId: 'iron_gear_wheel',
          outputItemId: 'iron_gear_wheel',
          solidInputs: [{ itemId: 'iron_plate', ratePerSec: 8 }],
          outputRatePerSec: 4,
          machineCount: 4,
          policy,
        }),
        side: 'B' as const,
        s: 0,
      },
    ];
    for (const item of staged) {
      const inst = instantiateStampOnSpine(item.bay.baseStamp, seg, item.side, item.s, 0);
      for (const m of inst.machines) {
        const tool = m.toolId ?? CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[m.machineType];
        engine.placeMachine(tool, m.gx, m.gz, m.dir, m.recipeId);
      }
    }

    // Place live Iron (t=1) and Copper (t=2) Main Bus belts along s=0..26, plus an unrelated foreign-item belt far downstream at s=42
    for (let s = 0; s <= 26; s++) {
      const wFe = spineLocalToWorld(seg, s, 1);
      const wCu = spineLocalToWorld(seg, s, 2);
      engine.placeMachine('transport_belt', wFe.gx, wFe.gz, seg.spineDir);
      engine.placeMachine('transport_belt', wCu.gx, wCu.gz, seg.spineDir);
      const mFe = engine.getMachineAt(wFe.gx, wFe.gz);
      const mCu = engine.getMachineAt(wCu.gx, wCu.gz);
      if (mFe && s % 4 === 0) mFe.beltItems.push({ item: 'iron_plate', progress: 0.5, lane: 0 });
      if (mCu && s % 4 === 0) mCu.beltItems.push({ item: 'copper_plate', progress: 0.5, lane: 0 });
    }
    const farForeign = spineLocalToWorld(seg, 42, 1);
    engine.placeMachine('transport_belt', farForeign.gx, farForeign.gz, seg.spineDir);
    engine.getMachineAt(farForeign.gx, farForeign.gz)?.beltItems.push({ item: 'coal', progress: 0.5, lane: 0 });

    const inferred = inferLiveSpineFromEngine(engine);
    assert.ok(inferred.rootSegment, 'Must infer live 16-tile spine');
    assert.equal(inferred.rootSegment!.corridorWidth, 16, 'Must reconstruct exact 16-tile corridor width');
    assert.equal(inferred.rootSegment!.spineDir, seg.spineDir, 'Must preserve canonical spineDir');
    assert.ok(inferred.rootSegment!.nextSA >= 26, `Must reconstruct Side A frontier nextSA, got ${inferred.rootSegment!.nextSA}`);
    assert.ok(inferred.rootSegment!.nextSB >= 10, `Must reconstruct Side B frontier nextSB, got ${inferred.rootSegment!.nextSB}`);

    const feBus = inferred.activeBusLanes.get('iron_plate');
    const cuBus = inferred.activeBusLanes.get('copper_plate');
    assert.ok(feBus && feBus.trackT === 1 && feBus.maxS >= 24, 'Must detect live Iron Main Bus lane despite distant foreign belt');
    assert.ok(cuBus && cuBus.trackT === 2 && cuBus.maxS >= 24, 'Must detect live Copper Main Bus lane');

    // Compact 4-assembler Gear bay on Side B must still infer outward expandDir === seg.sideBDir despite 28 perpendicular Main Bus belts outside its head!
    const gearBay = inferred.bays.find((b) => b.recipeId === 'iron_gear_wheel');
    assert.ok(gearBay, 'Must detect compact 4-assembler Shared Gear bay');
    assert.equal(
      gearBay!.expandDir,
      seg.sideBDir,
      'Compact 4-assembler Gear bay expandDir must follow interior bay belts outward along sideBDir'
    );
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('Conditional spine landfill preserves 3-tile offshore pump water aprons while unlocking water-clipped 16-tile corridors', () => {
  try {
    const engine = createEngineForSeed(424242);
    engine.freeBuildMode = true;

    // Place an active offshore_pump on a valid shoreline tile so we can assert strict apron preservation
    let pumpTile: { gx: number; gz: number } | null = null;
    outer: for (let r = 8; r <= 70; r += 2) {
      for (let gx = -r; gx <= r; gx += 2) {
        for (const gz of [-r, r]) {
          for (let d = 0 as CapytorioDirection; d < 4; d = (d + 1) as CapytorioDirection) {
            if (engine.placeMachine('offshore_pump', gx, gz, d).ok) {
              pumpTile = { gx, gz };
              break outer;
            }
          }
        }
      }
    }
    assert.ok(pumpTile, 'Must place a reference offshore_pump on shoreline');
    const protectedWater = collectProtectedShorelineWaterTiles(engine, 3);
    assert.ok(protectedWater.size >= 3, 'Must protect >= 3-tile water apron around offshore pump');

    // Locate a tight shoreline-clipped search center where dry-only 16-tile spine fails
    // and conditional landfill unlocks the corridor with landfillTiles.length > 0!
    const zoneMap = detectLiveFactoryZones(engine);
    const emptyReserved = new Set<string>();
    let dryBlockedCenter: { gx: number; gz: number } | null = null;
    let fillCandidate: ReturnType<typeof selectOptimalSpineAnchorAndDirection> = null;
    searchShore: for (let gz = pumpTile.gz - 24; gz <= pumpTile.gz + 24; gz += 4) {
      for (let gx = pumpTile.gx - 24; gx <= pumpTile.gx + 24; gx += 4) {
        const baseOpts = {
          searchCenter: { gx, gz },
          corridorWidth: 16,
          probeLengthS: 36,
          probeSideDepthT: 6,
          searchRadius: 4,
          oreMinerBufferTiles: 0,
        };
        const dryCand = selectOptimalSpineAnchorAndDirection(engine, zoneMap, emptyReserved, baseOpts);
        if (dryCand) continue;
        const fillCand = selectOptimalSpineAnchorAndDirection(engine, zoneMap, emptyReserved, {
          ...baseOpts,
          landfillOptions: {
            enabled: true,
            maxTiles: 96,
            protectedWaterTiles: protectedWater,
          },
        });
        if (fillCand && (fillCand.landfillTiles?.length ?? 0) > 0) {
          dryBlockedCenter = { gx, gz };
          fillCandidate = fillCand;
          break searchShore;
        }
      }
    }

    assert.ok(
      dryBlockedCenter && fillCandidate,
      'Must find a water-clipped shoreline center where dry-only fails and conditional landfill succeeds'
    );
    const landfillTiles = fillCandidate!.landfillTiles ?? [];
    assert.ok(
      landfillTiles.length > 0,
      `Conditional spine landfill must emit > 0 water tiles when unlocking a water-clipped corridor, got ${landfillTiles.length}`
    );

    const virtualDryTiles = new Set<string>();
    for (const tile of landfillTiles) {
      const k = tileKey(tile.gx, tile.gz);
      virtualDryTiles.add(k);
      assert.equal(
        engine.isTileWater(tile.gx, tile.gz),
        true,
        `Spine landfill tile (${tile.gx},${tile.gz}) must be an actual water tile`
      );
      assert.equal(
        protectedWater.has(k),
        false,
        `Spine landfill tile (${tile.gx},${tile.gz}) violated protected offshore pump shoreline water apron`
      );
      assert.equal(isSolidOreTile(tile.gx, tile.gz), false, 'Spine landfill tile must never overlap solid ore');
    }

    // Verify Main Bus trunk and tap-off planning honor virtualDryTiles across water tiles scheduled for Phase 0 landfill
    const waterSeg = fillCandidate!.segment;
    const waterBusReserved = new Set<string>();
    const ironTrunk = planCorridorMainBusTrunk(
      engine,
      waterSeg,
      'iron_plate',
      0,
      24,
      waterBusReserved,
      virtualDryTiles
    );
    assert.equal(
      ironTrunk.ok,
      true,
      'planCorridorMainBusTrunk must plan cleanly over Phase 0 landfilled corridor water tiles via virtualDryTiles'
    );
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

