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
  ensureAndExtendMainBus,
  getMainBusSpillCandidates,
  getMainBusSpillT,
  planCorridorBusTapOff,
  planCorridorFluidChasePipe,
  planCorridorHalfBeltMerge,
  planCorridorMainBusTrunk,
  planMainBusExpansionLaneIfNeeded,
  routeSlimCorridorStreams,
  type CorridorStreamRequest,
} from './CapytorioTutorialCorridorRouter';
import {
  createPlannedPowerNode,
  createTutorialPoleBudget,
  planMultiTierPoleBridge,
} from './CapytorioTutorialPowerRouter';
import {
  collectContiguousResourcePatchTiles,
  pickDirectionallyDiverseCandidates,
} from './CapytorioMiningArrayPlanner';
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
  LEGACY_16_SPINE_CORRIDOR_LANES,
  LEGACY_SPINE_CORRIDOR_WIDTH,
  MAIN_BUS_SINGLE_BELT_CAPACITY_PER_SEC,
  SPINE_CORRIDOR_LANES,
  SPINE_BEEPORT_SETBACK_TILES,
  attachLiveSpineExclusionsToZoneMap,
  buildTutorialArchitecturalZoneOverlay,
  createSpineSegment,
  estimateLiveMainBusDemandPerSec,
  getFluidChaseRangeT,
  getMainBusLaneCapacityCount,
  getMainBusLaneTForItem,
  getSpineCorridorLayout,
  inferLiveSpineFromEngine,
  instantiateStampOnSpine,
  isRectClearOfOrePatches,
  planDualSidedSpineLayout,
  reserveCorridorExpansionAndSetbackLanes,
  reserveCorridorFluidChase,
  resolveOrSelectRootSpineSegment,
  selectOptimalSpineAnchorAndDirection,
  spineLocalToWorld,
  worldToSpineLocal,
} from './CapytorioTutorialSpinePlanner';
import {
  planSpineStage1ScienceForEngine,
} from './CapytorioTutorialScienceSpineBridge';
import {
  attachSpineBehindModuleRunways,
  detectLiveFactoryZones,
  detectRawOrePatchZones,
  projectOutwardExpansionStrip,
  searchSpacedStampPlacements,
} from './CapytorioTutorialZonePlanner';
import { hasPerpBeltFeederInto, routeBeltWithTunnels } from './CapytorioTutorialRouters';
import { buildPumpedPipeActions } from './CapytorioTutorialScienceStage3Planner';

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

test('Legacy 16-tile Foundry/EM-ready corridor backward compatibility: 2+2 Main Bus splitters, zero-surface-belt Fluid Chase hops & staggered underground chase pipes', () => {
  try {
    assert.equal(LEGACY_SPINE_CORRIDOR_WIDTH, 16, 'Legacy spine corridor width must remain 16 tiles');
    assert.equal(DEFAULT_SPINE_CORRIDOR_WIDTH, 30, 'Default spine corridor must be 30 tiles wide');
    assert.equal(SPINE_BEEPORT_SETBACK_TILES, 4, 'Beeport setback must be 4 tiles on each corridor edge');
    assert.equal(DEFAULT_INTRA_SPINE_BAY_GAP, 8, 'Intra-spine bay pitch must leave 8 tiles for wider breathing room, Foundries & EM Plants');

    const engine = createEngineForSeed(424242);
    const zoneMap = detectLiveFactoryZones(engine);
    const cand = selectOptimalSpineAnchorAndDirection(
      engine,
      zoneMap,
      zoneMap.hardReservedRunways,
      { searchCenter: { gx: 0, gz: 0 }, corridorWidth: 16, probeLengthS: 44, probeSideDepthT: 18 }
    );
    assert.ok(cand, 'Must find a clean legacy 16-tile spine anchor on seed 424242');
    const seg = cand.segment;
    assert.equal(seg.corridorWidth, 16);

    // Verify canonical legacy 16-tile 2+2 bus lanes & dedicated non-colliding spill gaps; Coal & Plastic NEVER on Main Bus!
    assert.equal(getMainBusLaneTForItem(seg, 'iron_plate'), LEGACY_16_SPINE_CORRIDOR_LANES.MAIN_BUS_IRON_T);
    assert.equal(getMainBusLaneTForItem(seg, 'copper_plate'), LEGACY_16_SPINE_CORRIDOR_LANES.MAIN_BUS_COPPER_T);
    assert.equal(getMainBusLaneTForItem(seg, 'steel_plate'), LEGACY_16_SPINE_CORRIDOR_LANES.MAIN_BUS_STEEL_T);
    assert.equal(getMainBusLaneTForItem(seg, 'electronic_circuit'), LEGACY_16_SPINE_CORRIDOR_LANES.MAIN_BUS_CIRCUIT_T);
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

test('30-tile Main Spine layout: 4-tile Beeport setbacks, 4+4 Iron/Copper lanes, zero-collision splitters, and full-length behind-module belt exclusion', () => {
  try {
    const engine = createEngineForSeed(424242);
    const zoneMap = detectLiveFactoryZones(engine);
    const cand = selectOptimalSpineAnchorAndDirection(
      engine,
      zoneMap,
      zoneMap.hardReservedRunways,
      { searchCenter: { gx: 0, gz: 0 }, corridorWidth: DEFAULT_SPINE_CORRIDOR_WIDTH, probeLengthS: 44, probeSideDepthT: 18 }
    );
    assert.ok(cand, 'Must find a clean 30-tile spine anchor on seed 424242');
    const seg = cand.segment;
    assert.equal(seg.corridorWidth, 30);

    const layout = getSpineCorridorLayout(seg.corridorWidth);
    assert.equal(layout.sideBSetbackStartT, 0);
    assert.equal(layout.sideBSetbackEndT, 3, 'Side B Beeport setback must span 4 tiles (t=0..3)');
    assert.equal(layout.sideASetbackStartT, 26);
    assert.equal(layout.sideASetbackEndT, 29, 'Side A Beeport setback must span 4 tiles (t=26..29)');
    assert.equal(layout.ironEndT - layout.ironStartT + 1, 4, 'Must reserve 4 full Iron Plate lanes (t=4..7)');
    assert.equal(layout.copperEndT - layout.copperStartT + 1, 4, 'Must reserve 4 full Copper Plate lanes (t=10..13)');
    assert.equal(getMainBusLaneTForItem(seg, 'iron_plate'), SPINE_CORRIDOR_LANES.MAIN_BUS_IRON_T);
    assert.equal(getMainBusLaneTForItem(seg, 'copper_plate'), SPINE_CORRIDOR_LANES.MAIN_BUS_COPPER_T);
    assert.equal(getMainBusLaneTForItem(seg, 'steel_plate'), SPINE_CORRIDOR_LANES.MAIN_BUS_STEEL_T);
    assert.equal(getMainBusLaneTForItem(seg, 'electronic_circuit'), SPINE_CORRIDOR_LANES.MAIN_BUS_CIRCUIT_T);
    assert.equal(getMainBusSpillT(seg, 'iron_plate'), 8);
    assert.equal(getMainBusSpillT(seg, 'copper_plate'), 9);
    assert.equal(getMainBusSpillT(seg, 'steel_plate'), 15);
    assert.equal(getMainBusSpillT(seg, 'electronic_circuit'), 18);
    assert.deepEqual(getFluidChaseRangeT(seg), { startT: 20, endT: 23 });
    assert.deepEqual(layout.scienceReturnTracks, [24, 25]);

    const reserved = new Set<string>();
    const softAvoid = new Set<string>();
    reserveCorridorFluidChase(seg, 0, 36, softAvoid);
    reserveCorridorExpansionAndSetbackLanes(seg, 0, 36, softAvoid);
    assert.equal(softAvoid.has(tileKey(spineLocalToWorld(seg, 10, 1).gx, spineLocalToWorld(seg, 10, 1).gz)), true, 'Setback lane t=1 must be protected');
    assert.equal(softAvoid.has(tileKey(spineLocalToWorld(seg, 10, 5).gx, spineLocalToWorld(seg, 10, 5).gz)), true, 'Future Iron expansion lane t=5 must be protected');
    assert.equal(softAvoid.has(tileKey(spineLocalToWorld(seg, 10, 12).gx, spineLocalToWorld(seg, 10, 12).gz)), true, 'Future Copper expansion lane t=12 must be protected');
    assert.equal(softAvoid.has(tileKey(spineLocalToWorld(seg, 10, 27).gx, spineLocalToWorld(seg, 10, 27).gz)), true, 'Setback lane t=27 must be protected');

    // Verify full-length outward behind-module expansion strip blocks belt routing in hard mode
    const bayOrigin = spineLocalToWorld(seg, 8, 30);
    const fakeBay = { gx: bayOrigin.gx, gz: bayOrigin.gz, width: 10, height: 10 };
    const strip = projectOutwardExpansionStrip(engine, fakeBay, seg.sideADir, zoneMap, 120);
    assert.ok(strip && strip.depthTiles >= 16, `Expected outward behind-module strip >= 16 tiles deep, got ${strip?.depthTiles}`);
    attachSpineBehindModuleRunways(engine, zoneMap, [{ bounds: fakeBay, outwardDir: seg.sideADir }], 120);
    assert.ok(zoneMap.behindModuleStrips.length >= 1, 'attachSpineBehindModuleRunways must register behind-module strip');

    // Route a belt across the strip's lateral edges in graded-soft mode: must avoid the immediate back of the bay!
    const sRect = strip!.rect;
    const isVertOut = strip!.outwardDz !== 0;
    const testStrip = { ...strip!, rect: { ...sRect }, depthTiles: Math.min(strip!.depthTiles, 24) };
    if (isVertOut) {
      testStrip.rect.height = testStrip.depthTiles;
      if (testStrip.outwardDz < 0) testStrip.rect.gz = sRect.gz + sRect.height - testStrip.depthTiles;
    } else {
      testStrip.rect.width = testStrip.depthTiles;
      if (testStrip.outwardDx < 0) testStrip.rect.gx = sRect.gx + sRect.width - testStrip.depthTiles;
    }
    const tr = testStrip.rect;
    let startPt: { gx: number; gz: number } | null = null;
    let goalPt: { gx: number; gz: number } | null = null;
    for (let off = 1; off <= Math.min(8, testStrip.depthTiles - 1); off++) {
      const sp = isVertOut
        ? { gx: tr.gx - 2, gz: testStrip.outwardDz > 0 ? tr.gz + off : tr.gz + tr.height - 1 - off }
        : { gx: testStrip.outwardDx > 0 ? tr.gx + off : tr.gx + tr.width - 1 - off, gz: tr.gz - 2 };
      const gp = isVertOut
        ? { gx: tr.gx + tr.width + 2, gz: sp.gz }
        : { gx: sp.gx, gz: tr.gz + tr.height + 2 };
      if (
        engine.canFootprintFit(sp.gx, sp.gz, 1, 1, undefined, false, false) &&
        engine.canFootprintFit(gp.gx, gp.gz, 1, 1, undefined, false, false) &&
        !isSolidOreTile(sp.gx, sp.gz) &&
        !isSolidOreTile(gp.gx, gp.gz)
      ) {
        startPt = sp;
        goalPt = gp;
        break;
      }
    }
    assert.ok(startPt && goalPt, 'Must find dry non-ore endpoints flanking the behind-module strip');
    const routedSoft = routeBeltWithTunnels(
      engine,
      startPt!,
      goalPt!,
      new Set<string>(),
      true,
      40000,
      4,
      undefined,
      14,
      undefined,
      undefined,
      undefined,
      undefined,
      [testStrip],
      'graded_soft'
    );
    assert.ok(routedSoft && routedSoft.path.length > 0, 'Distance-graded soft mode must still find a valid route');
    // Confirm inner edge right behind module (dist=0..1) is avoided compared to straight line!
    let innerEdgeHits = 0;
    for (const pt of routedSoft!.path) {
      if (
        pt.gx >= tr.gx &&
        pt.gx < tr.gx + tr.width &&
        pt.gz >= tr.gz &&
        pt.gz < tr.gz + tr.height
      ) {
        const outCoord = testStrip.outwardDx !== 0 ? pt.gx * testStrip.outwardDx : pt.gz * testStrip.outwardDz;
        if (outCoord - testStrip.originOutwardCoord <= 1) innerEdgeHits++;
      }
    }
    assert.equal(innerEdgeHits, 0, `Graded-soft behind-module routing must stay away from the immediate module back, got ${innerEdgeHits} hits`);
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('buildPumpedPipeActions: inserts powered inline booster pumps on >245-tile Crude Oil pipelines with overExtent === false', () => {
  try {
    const engine = createEngineForSeed(424242);
    engine.freeBuildMode = true;
    // Find a clean 440-tile dry north-south span on seed 424242
    const start = { gx: 20, gz: -220 };
    const goal = { gx: 20, gz: 220 };
    let sx = start.gx;
    for (let dx = -40; dx <= 40; dx += 4) {
      const tx = start.gx + dx;
      if (
        !engine.isTileWater(tx, start.gz) &&
        !engine.isTileWater(tx, goal.gz) &&
        !engine.isTileWater(tx, 0) &&
        !isSolidOreTile(tx, start.gz) &&
        !isSolidOreTile(tx, goal.gz) &&
        !isSolidOreTile(tx, 0)
      ) {
        sx = tx;
        break;
      }
    }
    const reserved = new Set<string>();
    const actions = buildPumpedPipeActions(
      engine,
      { gx: sx, gz: start.gz },
      { gx: sx, gz: goal.gz },
      reserved,
      [],
      undefined,
      'Long Crude Oil Pipeline',
      'Pipe Crude Oil across 440 tiles with powered inline booster pumps.',
      undefined,
      'crude_oil'
    );
    assert.ok(actions && actions.length >= 3, '440-tile pipeline must emit multi-segment pipe drags plus inline booster pump(s)');
    const pumpPlacements = actions!.filter(
      (a) => a.kind === 'place_machine' && a.toolId === 'pump'
    );
    const pipeDrags = actions!.filter((a) => a.kind === 'drag_pipe_line');
    assert.ok(pumpPlacements.length >= 1, `Expected >= 1 inline booster pump on 440-tile run, got ${pumpPlacements.length}`);
    assert.equal(pipeDrags.length, pumpPlacements.length + 1, 'Number of pipe segments must equal pumpCount + 1');

    // Materialize every action onto the engine and verify zero fluid segments exceed CAPYTORIO_FLUID_SEGMENT_MAX_EXTENT!
    for (const act of actions!) {
      if (act.kind === 'place_machine' && act.toolId) {
        engine.placeMachine(act.toolId, act.gx, act.gz, act.dir, act.recipeId);
      } else if (act.kind === 'drag_pipe_line') {
        const covered = new Set<string>();
        for (const u of act.tunnels) {
          const inDir = ((u.dir + 2) & 3) as CapytorioDirection;
          engine.placeMachine('pipe_to_ground', u.entry.gx, u.entry.gz, inDir);
          engine.placeMachine('pipe_to_ground', u.exit.gx, u.exit.gz, u.dir);
          covered.add(tileKey(u.entry.gx, u.entry.gz));
          covered.add(tileKey(u.exit.gx, u.exit.gz));
        }
        for (const pt of act.path) {
          if (!covered.has(tileKey(pt.gx, pt.gz))) {
            engine.placeMachine('pipe', pt.gx, pt.gz, 0);
          }
        }
      }
    }
    engine.step(0.05);
    const fn = (engine as unknown as { fluidNetwork?: { segments?: Map<number, { overExtent?: boolean }> } }).fluidNetwork;
    const segments = fn?.segments ? [...fn.segments.values()] : [];
    assert.ok(segments.length >= 2, `Expected >= 2 isolated fluid segments split by inline booster pump, got ${segments.length}`);
    for (const segInfo of segments) {
      assert.equal(segInfo.overExtent, false, 'Every pumped pipeline segment must have overExtent === false');
    }
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('planCorridorMainBusTrunk & planCorridorBusTapOff: guards new trunk headEntryTile against tunnel hoods and skips planned tunnel exits when placing splitters', () => {
  try {
    const engine = createEngineForSeed(424242);
    engine.freeBuildMode = true;
    const zoneMap = detectLiveFactoryZones(engine);
    const cand = selectOptimalSpineAnchorAndDirection(
      engine,
      zoneMap,
      zoneMap.hardReservedRunways,
      { searchCenter: { gx: 0, gz: 0 }, corridorWidth: DEFAULT_SPINE_CORRIDOR_WIDTH, probeLengthS: 32, probeSideDepthT: 14 }
    );
    assert.ok(cand, 'Must find a clean 30-tile corridor for Main Bus tunnel guard test');
    const seg = cand.segment;
    const circuitT = getMainBusLaneTForItem(seg, 'electronic_circuit')!;
    // Place a perpendicular crossing belt on the circuit lane at s=5 so the trunk must tunnel from s=4 -> s=6
    const crossAt5 = spineLocalToWorld(seg, 5, circuitT);
    engine.placeMachine('belt', crossAt5.gx, crossAt5.gz, seg.sideADir);

    // 1. Starting a brand-new trunk at s=4 (where s=4 becomes a tunnel entrance hood) must be rejected
    const badHead = planCorridorMainBusTrunk(engine, seg, 'electronic_circuit', 4, 14, new Set<string>());
    assert.equal(badHead.ok, false, 'Brand-new trunk must not start with an underground tunnel entrance on headEntryTile');

    // 2. Starting at s=2 gives a plain belt head at s=2..3, tunnel s=4..6, plain belt s=7..14
    const reserved = new Set<string>();
    const trunk = planCorridorMainBusTrunk(engine, seg, 'electronic_circuit', 2, 14, reserved);
    assert.equal(trunk.ok, true, 'Trunk starting upstream of crossing must succeed');
    const exitAt6 = spineLocalToWorld(seg, 6, circuitT);
    const exitKey = tileKey(exitAt6.gx, exitAt6.gz);
    assert.ok(
      (trunk.tunnelTileKeys ?? []).includes(exitKey),
      'tunnelTileKeys must include the newly planned tunnel exit tile'
    );

    // 3. Registering tunnelTileKeys into usedBusSplitterKeys must force planCorridorBusTapOff away from s=6
    const usedBusSplitterKeys = new Set<string>();
    for (const tk of trunk.tunnelTileKeys ?? []) usedBusSplitterKeys.add(`tunnel:${tk}`);
    const destNear6 = spineLocalToWorld(seg, 6, 30);
    const tap = planCorridorBusTapOff(
      engine,
      seg,
      'electronic_circuit',
      2,
      14,
      {
        gx: destNear6.gx,
        gz: destNear6.gz,
        dir: seg.sideADir,
      },
      reserved,
      undefined,
      undefined,
      usedBusSplitterKeys,
      'Test Circuit Tap'
    );
    assert.equal(tap.ok, true, 'Bus tap-off must still succeed by shifting off the planned tunnel exit');
    assert.notEqual(tap.tapS, 4, 'Splitter must not land on planned tunnel entrance s=4');
    assert.notEqual(tap.tapS, 5, 'Splitter must not land on crossing belt s=5');
    assert.notEqual(tap.tapS, 6, 'Splitter must not land on planned tunnel exit s=6');
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('Wave 2 Multi-Lane Main Bus: maps Iron (t=7,6,5,4) & Copper (t=10,11,12,13), auto-opens Lane 2 with head balancer splitter when demand exceeds 13.2/s, and detects both lanes in inferLiveSpineFromEngine', () => {
  try {
    const engine = createEngineForSeed(424242);
    engine.freeBuildMode = true;
    const zoneMap = detectLiveFactoryZones(engine);
    const cand = selectOptimalSpineAnchorAndDirection(
      engine,
      zoneMap,
      zoneMap.hardReservedRunways,
      {
        searchCenter: { gx: 0, gz: 0 },
        corridorWidth: DEFAULT_SPINE_CORRIDOR_WIDTH,
        probeLengthS: 44,
        probeSideDepthT: 18,
      }
    );
    assert.ok(cand, 'Must find an open 30-tile spine anchor');
    const seg = cand.segment;

    // 1. Verify 4+4 lane index coordinates & spill lanes
    assert.equal(getMainBusLaneCapacityCount(seg, 'iron_plate'), 4);
    assert.equal(getMainBusLaneCapacityCount(seg, 'copper_plate'), 4);
    assert.deepEqual(
      [0, 1, 2, 3].map((idx) => getMainBusLaneTForItem(seg, 'iron_plate', idx)),
      [7, 6, 5, 4]
    );
    assert.deepEqual(
      [0, 1, 2, 3].map((idx) => getMainBusLaneTForItem(seg, 'copper_plate', idx)),
      [10, 11, 12, 13]
    );
    assert.deepEqual(
      [0, 1, 2, 3].map((idx) => getMainBusSpillT(seg, 'iron_plate', idx)),
      [8, 5, 4, 5]
    );
    assert.deepEqual(
      [0, 1, 2, 3].map((idx) => getMainBusSpillT(seg, 'copper_plate', idx)),
      [9, 12, 13, 12]
    );

    // 2. Place Labs on Side A + Iron Gears on Side B so inferLiveSpineFromEngine detects the 30-tile spine,
    //    and lay Iron Lane 0 (t=7) across s=0..24 with live iron_plate items.
    const policy = resolveBayGenerationPolicy(engine);
    const labInst = instantiateStampOnSpine(synthesizeLabArrayBay(4, policy).baseStamp, seg, 'A', 0, 0);
    const gearBay = synthesizeDualRowMirroredBay({
      recipeId: 'iron_gear_wheel',
      outputItemId: 'iron_gear_wheel',
      solidInputs: [{ itemId: 'iron_plate', ratePerSec: 6 }],
      outputRatePerSec: 3,
      machineCount: 2,
      policy,
    });
    const gearInst = instantiateStampOnSpine(gearBay.baseStamp, seg, 'B', 0, 0);
    for (const m of [...labInst.machines, ...gearInst.machines]) {
      const tool = m.toolId ?? CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[m.machineType];
      engine.placeMachine(tool, m.gx, m.gz, m.dir, m.recipeId);
    }
    const reserved = new Set<string>();
    const lane0 = planCorridorMainBusTrunk(engine, seg, 'iron_plate', 0, 24, reserved, undefined, 0);
    assert.equal(lane0.ok, true, 'Iron Lane 0 trunk must plan cleanly');
    for (const drag of lane0.drags) {
      for (const pt of drag.path) {
        const res = engine.placeMachine('transport_belt', pt.gx, pt.gz, seg.spineDir);
        if (res.ok && res.machine) {
          res.machine.beltItems = [{ item: 'iron_plate', lane: 0, progress: 0.5 }];
        }
      }
    }

    const inferredBefore = inferLiveSpineFromEngine(engine);
    assert.ok(inferredBefore.rootSegment, 'Must infer live 30-tile spine');
    const ironLanesBefore = inferredBefore.activeBusLanesByItem.get('iron_plate') ?? [];
    assert.equal(ironLanesBefore.length, 1, 'Before expansion, exactly 1 Iron Main Bus lane must be active');
    assert.equal(ironLanesBefore[0].trackT, 7);

    // 3. Demand <= single-belt capacity must NOT expand
    const liveDemand = estimateLiveMainBusDemandPerSec(engine, 'iron_plate');
    assert.ok(
      liveDemand < MAIN_BUS_SINGLE_BELT_CAPACITY_PER_SEC,
      `Expected 2-assembler Iron live demand < 13.2/s, got ${liveDemand}`
    );
    const noExpand = planMainBusExpansionLaneIfNeeded(
      engine,
      inferredBefore.rootSegment!,
      'iron_plate',
      ironLanesBefore,
      1.0,
      24,
      new Set<string>()
    );
    assert.equal(noExpand.expanded, false, 'Demand below 13.2/s must not open Lane 2');

    // 4. Demand exceeding MAIN_BUS_SINGLE_BELT_CAPACITY_PER_SEC (13.2/s) MUST open Iron Lane 2 (t=6) with balancer splitter!
    const exp = planMainBusExpansionLaneIfNeeded(
      engine,
      inferredBefore.rootSegment!,
      'iron_plate',
      ironLanesBefore,
      MAIN_BUS_SINGLE_BELT_CAPACITY_PER_SEC + 3.0 - liveDemand,
      24,
      new Set<string>()
    );
    assert.equal(exp.expanded, true, 'Demand exceeding 13.2/s must open Iron Lane 2');
    assert.equal(exp.laneIndex, 1);
    assert.equal(exp.laneT, 6);
    const balancerSplitter = exp.actions.find(
      (a) => a.kind === 'place_machine' && a.machineType === 'splitter'
    );
    assert.ok(balancerSplitter, 'Lane 2 expansion must emit a 2x1 head balancer splitter bridging t=7 & t=6');

    // Materialize Lane 2 actions onto engine and verify inferLiveSpineFromEngine detects BOTH lanes!
    for (const act of exp.actions) {
      if (act.kind === 'place_machine') {
        const tool = act.toolId ?? CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[act.machineType];
        engine.placeMachine(tool, act.gx, act.gz, act.dir, act.recipeId);
      } else if (act.kind === 'drag_belt_line') {
        for (const pt of act.path) {
          const res = engine.placeMachine('transport_belt', pt.gx, pt.gz, seg.spineDir);
          if (res.ok && res.machine) {
            res.machine.beltItems = [{ item: 'iron_plate', lane: 0, progress: 0.5 }];
          }
        }
      }
    }
    const inferredAfter = inferLiveSpineFromEngine(engine);
    const ironLanesAfter = inferredAfter.activeBusLanesByItem.get('iron_plate') ?? [];
    assert.equal(ironLanesAfter.length, 2, 'After expansion, inferLiveSpineFromEngine must detect 2 Iron Main Bus lanes');
    assert.deepEqual(
      ironLanesAfter.map((l) => l.trackT),
      [7, 6]
    );
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('Wave 3: ensureAndExtendMainBus, CapytorioMiningArrayPlanner, and buildTutorialArchitecturalZoneOverlay derive live 30-tile spine architectural bands', () => {
  try {
    const engine = createEngineForSeed(424242);
    // 1. Shared CapytorioMiningArrayPlanner contiguous BFS + directional diversity
    const ironPatch = collectContiguousResourcePatchTiles('iron_ore', { gx: 0, gz: 0 }, 96);
    assert.ok(ironPatch.length >= 12, `Expected >= 12 contiguous iron_ore tiles, got ${ironPatch.length}`);
    const diverse = pickDirectionallyDiverseCandidates(
      [
        { item: { beltDir: 0 as CapytorioDirection, id: 'n1' }, score: 100 },
        { item: { beltDir: 0 as CapytorioDirection, id: 'n2' }, score: 90 },
        { item: { beltDir: 1 as CapytorioDirection, id: 'e1' }, score: 85 },
        { item: { beltDir: 2 as CapytorioDirection, id: 's1' }, score: 80 },
        { item: { beltDir: 3 as CapytorioDirection, id: 'w1' }, score: 75 },
      ],
      4
    );
    assert.deepEqual(
      diverse.map((c) => c.beltDir).sort((a, b) => a - b),
      [0, 1, 2, 3],
      'pickDirectionallyDiverseCandidates must cover all 4 cardinal directions before duplicating'
    );

    // 2. Stage a minimal 30-tile Main Spine (Side A Labs + Side B Gear bay) and verify ensureAndExtendMainBus + 3D Zone Overlay
    const zoneMap = detectLiveFactoryZones(engine);
    const cand = selectOptimalSpineAnchorAndDirection(
      engine,
      zoneMap,
      zoneMap.hardReservedRunways,
      { searchCenter: { gx: 0, gz: 0 }, corridorWidth: 30, probeLengthS: 44, probeSideDepthT: 18 }
    );
    assert.ok(cand, 'Must find a 30-tile spine anchor on seed 424242');
    const seg = cand.segment;

    // Place Side A Labs + Side B Gear assemblers so inferLiveSpineFromEngine detects the 30-tile spine
    const sideALab = spineLocalToWorld(seg, 6, 30);
    const sideALab2 = spineLocalToWorld(seg, 10, 30);
    const sideBGear = spineLocalToWorld(seg, 6, -3);
    const sideBGear2 = spineLocalToWorld(seg, 10, -3);
    engine.placeMachine('lab', sideALab.gx, sideALab.gz, seg.spineDir);
    engine.placeMachine('lab', sideALab2.gx, sideALab2.gz, seg.spineDir);
    engine.placeMachine('assembling_machine_1', sideBGear.gx, sideBGear.gz, seg.spineDir, 'iron_gear_wheel');
    engine.placeMachine('assembling_machine_1', sideBGear2.gx, sideBGear2.gz, seg.spineDir, 'iron_gear_wheel');

    // Place an initial live Iron Main Bus segment s=0..12, then extend via ensureAndExtendMainBus to s=28
    const ironLaneT = getMainBusLaneTForItem(seg, 'iron_plate');
    assert.ok(ironLaneT !== null, 'Iron lane track must exist on 30-tile spine');
    for (let s = 0; s <= 12; s++) {
      const w = spineLocalToWorld(seg, s, ironLaneT!);
      const r = engine.placeMachine('transport_belt', w.gx, w.gz, seg.spineDir);
      if (r.ok && r.machine) {
        r.machine.beltItems = [{ item: 'iron_plate', lane: 0, progress: 0.5 }];
      }
    }
    const reserved = new Set<string>();
    const noOp = ensureAndExtendMainBus(
      engine,
      seg,
      'iron_plate',
      { minS: 0, maxS: 12, laneIndex: 0 },
      { desiredMaxS: 10, reserved }
    );
    assert.equal(noOp.extended, false, 'ensureAndExtendMainBus must no-op when desiredMaxS <= maxS');

    const extBus = ensureAndExtendMainBus(
      engine,
      seg,
      'iron_plate',
      { minS: 0, maxS: 12, laneIndex: 0 },
      { desiredMaxS: 28, reserved }
    );
    assert.equal(extBus.extended, true, 'ensureAndExtendMainBus must extend trunk when desiredMaxS > maxS');
    assert.ok(extBus.maxS >= 28 && extBus.drags.length >= 1, 'Extension must emit belt drags reaching s>=28');

    // 3. Verify buildTutorialArchitecturalZoneOverlay derives Main Bus, Beeport Setback, and Fluid Chase bands
    const overlay = buildTutorialArchitecturalZoneOverlay(engine);
    assert.ok(overlay && overlay.length >= 4, `Expected >= 4 architectural zone overlay bands, got ${overlay?.length}`);
    const kinds = new Set(overlay!.map((r) => r.kind));
    assert.equal(kinds.has('main_bus'), true, 'Zone overlay must include main_bus bands');
    assert.equal(kinds.has('beeport_setback'), true, 'Zone overlay must include 4-tile beeport_setback bands');
    assert.equal(kinds.has('fluid_chase'), true, 'Zone overlay must include fluid_chase band');
    for (const r of overlay!) {
      assert.ok(r.maxGx >= r.minGx && r.maxGz >= r.minGz, 'Overlay rect bounds must be normalized');
    }
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('Belt & spine hygiene: zero unintentional underground sideloading, direct same-side setback routing & global Main Spine forward-path exclusion', () => {
  try {
    const engine = createEngineForSeed(424242);
    const zoneMap = detectLiveFactoryZones(engine);
    const cand = selectOptimalSpineAnchorAndDirection(
      engine,
      zoneMap,
      zoneMap.hardReservedRunways,
      { searchCenter: { gx: 0, gz: 0 }, corridorWidth: 30, probeLengthS: 56, probeSideDepthT: 20 }
    );
    assert.ok(cand, 'Must locate a 30-tile spine anchor on seed 424242');
    const seg = cand.segment;

    // 1. Zero unintentional underground belt sideloading in routeBeltWithTunnels:
    //    Place an L-turn directly before a chest wall AND a perpendicular live feeder belt beside a candidate tunnel slot.
    const base = spineLocalToWorld(seg, 18, 20);
    // Ensure a small dry patch around base for deterministic A* routing
    const ox = base.gx;
    const oz = base.gz;
    // Place a 1x1 chest obstacle directly East of the L-turn corner (ox, oz+1) -> (ox+1, oz+1) [chest at ox+2, oz+1]
    engine.placeMachine('wooden_chest', ox + 2, oz + 1, 0);
    // Place a live perpendicular feeder belt pointing South into (ox+1, oz+1) from (ox+1, oz)
    engine.placeMachine('transport_belt', ox + 1, oz, 2);
    assert.equal(
      hasPerpBeltFeederInto(engine, ox + 1, oz + 1, 1),
      true,
      'hasPerpBeltFeederInto must detect live perpendicular belt feeding South into an East-bound tile'
    );
    const routed = routeBeltWithTunnels(
      engine,
      { gx: ox, gz: oz + 1 },
      { gx: ox + 5, gz: oz + 1 },
      new Set<string>(),
      true,
      8000,
      4
    );
    assert.ok(routed && routed.path.length > 0, 'routeBeltWithTunnels must find a clean non-sideloaded path');
    const rPath = routed!.path;
    for (const pair of routed!.tunnels) {
      assert.equal(
        hasPerpBeltFeederInto(engine, pair.entry.gx, pair.entry.gz, pair.dir),
        false,
        `Tunnel entrance (${pair.entry.gx},${pair.entry.gz}) dir=${pair.dir} must NEVER have a perpendicular live belt feeder`
      );
      assert.equal(
        hasPerpBeltFeederInto(engine, pair.exit.gx, pair.exit.gz, pair.dir),
        false,
        `Tunnel exit (${pair.exit.gx},${pair.exit.gz}) dir=${pair.dir} must NEVER have a perpendicular live belt feeder`
      );
      const entryIdx = rPath.findIndex((p) => p.gx === pair.entry.gx && p.gz === pair.entry.gz);
      if (entryIdx > 0) {
        const prevPt = rPath[entryIdx - 1];
        const stepDx = pair.entry.gx - prevPt.gx;
        const stepDz = pair.entry.gz - prevPt.gz;
        assert.equal(
          stepDx === CAPYTORIO_DIR_DX[pair.dir] && stepDz === CAPYTORIO_DIR_DZ[pair.dir],
          true,
          `Path step into tunnel entrance (${pair.entry.gx},${pair.entry.gz}) must be strictly collinear with tunnel dir=${pair.dir}`
        );
      }
    }

    // 2. Same-side Side B -> Side B routing via routeSlimCorridorStreams stays in Side B setback (t <= 3), never crossing Main Bus!
    const engine2 = createEngineForSeed(424242);
    const sideBSrc = spineLocalToWorld(seg, 6, 0);
    const sideBDst = spineLocalToWorld(seg, 18, 0);
    // Block t=8 (as an Iron Main Bus splitter would) to confirm Side B local tracks t=0..3 are prioritized first
    const reserved2 = new Set<string>();
    for (let s = 4; s <= 20; s++) {
      const bTile = spineLocalToWorld(seg, s, 8);
      reserved2.add(tileKey(bTile.gx, bTile.gz));
    }
    const layout30 = getSpineCorridorLayout(seg.corridorWidth);
    const streamReq: CorridorStreamRequest = {
      id: 'same_side_b_test',
      itemId: 'electronic_circuit',
      source: { coord: sideBSrc, side: 'B', s: 6, t: 0, dir: seg.sideADir },
      targets: [
        {
          coord: sideBDst,
          side: 'B',
          s: 18,
          t: 0,
          dir: seg.sideBDir,
          targetTileOccupied: false,
        },
      ],
    };
    const sameSideRes = routeSlimCorridorStreams(engine2, seg, [streamReq], [], reserved2, {
      allowedTracks: [...layout30.sideBLocalTracks, ...layout30.intermediateTracks],
    });
    assert.equal(sameSideRes.overflowStreams.length, 0, 'Same-side Side B stream must route cleanly');
    const drags = sameSideRes.dragsByStreamId.get('same_side_b_test') ?? [];
    assert.ok(drags.length > 0, 'Same-side Side B stream must emit belt drags');
    for (const drag of drags) {
      for (const pt of drag.path) {
        const loc = worldToSpineLocal(seg, pt.gx, pt.gz);
        assert.ok(
          loc.t <= layout30.sideBSetbackEndT,
          `Same-side Side B belt tile (${pt.gx},${pt.gz}) must stay in Side B setback (t<=${layout30.sideBSetbackEndT}), got t=${loc.t}`
        );
      }
    }

    // 3. Global Main Spine forward-path exclusion: searchSpacedStampPlacements never places any module inside spineCorridorExcludeRects
    const engine3 = createEngineForSeed(424242);
    // Stage a live 30-tile spine (Side A Labs + Side B Assemblers + live Iron Main Bus trunk)
    for (const sOff of [4, 8]) {
      const labW = spineLocalToWorld(seg, sOff, 30);
      const gearW = spineLocalToWorld(seg, sOff, -3);
      engine3.placeMachine('lab', labW.gx, labW.gz, seg.spineDir);
      engine3.placeMachine('assembling_machine_1', gearW.gx, gearW.gz, seg.spineDir, 'iron_gear_wheel');
    }
    const ironT3 = getMainBusLaneTForItem(seg, 'iron_plate')!;
    for (let s = 0; s <= 12; s++) {
      const w = spineLocalToWorld(seg, s, ironT3);
      const r = engine3.placeMachine('transport_belt', w.gx, w.gz, seg.spineDir);
      if (r.ok && r.machine) {
        r.machine.beltItems = [{ item: 'iron_plate', lane: 0, progress: 0.5 }];
      }
    }
    const zoneMap3 = detectLiveFactoryZones(engine3);
    attachLiveSpineExclusionsToZoneMap(engine3, zoneMap3);
    assert.ok(
      zoneMap3.spineCorridorExcludeRects.length >= 1,
      'attachLiveSpineExclusionsToZoneMap must populate spineCorridorExcludeRects for a live spine'
    );
    const dummyStamp: TutorialStampSpec = {
      id: 'spine_exclusion_probe',
      name: 'Spine Exclusion Probe',
      width: 5,
      height: 5,
      allowMirror: false,
      entries: [
        {
          machineType: 'assembler',
          toolId: 'assembling_machine_1',
          lx: 1,
          lz: 1,
          dir: 0,
          label: 'Probe Assembler',
        },
      ],
      ports: [],
    };
    const deadCenterForwardSpine = spineLocalToWorld(seg, 45, 15);
    const searchRes = searchSpacedStampPlacements(
      engine3,
      dummyStamp,
      deadCenterForwardSpine,
      48,
      new Set<string>(),
      zoneMap3,
      { stride: 4, rotations: [0], maxResults: 6, preferredClearance: 6 }
    );
    assert.ok(searchRes.candidates.length > 0, 'Must still find valid dry sites outside the Main Spine corridor');
    for (const c of searchRes.candidates) {
      const b = c.instance.bounds;
      for (const corner of [
        { gx: b.gx, gz: b.gz },
        { gx: b.gx + b.width - 1, gz: b.gz },
        { gx: b.gx, gz: b.gz + b.height - 1 },
        { gx: b.gx + b.width - 1, gz: b.gz + b.height - 1 },
      ]) {
        const loc = worldToSpineLocal(seg, corner.gx, corner.gz);
        const insideForwardSpine =
          loc.t >= 0 && loc.t < seg.corridorWidth && loc.s >= -16 && loc.s <= 240;
        assert.equal(
          insideForwardSpine,
          false,
          `Candidate stamp corner (${corner.gx},${corner.gz}) s=${loc.s}, t=${loc.t} must NEVER land inside the Main Spine forward corridor`
        );
      }
    }
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('Main Bus tap alignment, 4-lane expansion compatibility, adjacent-port same-side setback pre-step & pole corridor soft-avoid', () => {
  try {
    const engine = createEngineForSeed(424242);
    const seg = createSpineSegment('seg_tap_align', 20, 20, 2, DEFAULT_SPINE_CORRIDOR_WIDTH);
    const layout = getSpineCorridorLayout(seg.corridorWidth);

    // 1. Verify side-aware spill candidate ordering on 30-tile corridor
    assert.deepEqual(
      getMainBusSpillCandidates(seg, 'iron_plate', 0, 'B'),
      [6, 8],
      'Iron Lane 0 targeting Side B must prefer East spill t=6 before West t=8'
    );
    assert.deepEqual(
      getMainBusSpillCandidates(seg, 'iron_plate', 0, 'A'),
      [8, 6],
      'Iron Lane 0 targeting Side A must prefer West spill t=8 before East t=6'
    );
    assert.deepEqual(
      getMainBusSpillCandidates(seg, 'copper_plate', 0, 'B'),
      [9, 11],
      'Copper Lane 0 targeting Side B must prefer East spill t=9 before West t=11'
    );
    assert.deepEqual(
      getMainBusSpillCandidates(seg, 'copper_plate', 0, 'A'),
      [11, 9],
      'Copper Lane 0 targeting Side A must prefer West spill t=11 before East t=9'
    );

    // Build live Iron (t=7) and Copper (t=10) Lane 0 Main Bus belts across s=0..28
    const reserved = new Set<string>();
    const usedSplitters = new Set<string>();
    const ironT0 = getMainBusLaneTForItem(seg, 'iron_plate', 0)!;
    const copperT0 = getMainBusLaneTForItem(seg, 'copper_plate', 0)!;
    for (let s = 0; s <= 28; s++) {
      for (const [tCol, item] of [
        [ironT0, 'iron_plate'],
        [copperT0, 'copper_plate'],
      ] as const) {
        const w = spineLocalToWorld(seg, s, tCol);
        const res = engine.placeMachine('transport_belt', w.gx, w.gz, seg.spineDir);
        if (res.ok && res.machine) {
          res.machine.beltItems = [{ item, lane: 0, progress: 0.5 }];
        }
        reserved.add(tileKey(w.gx, w.gz));
      }
    }
    const fluidChaseBlocked = new Set<string>();
    reserveCorridorFluidChase(seg, -4, 36, fluidChaseBlocked);

    // 2. Iron Lane 0 -> Side B at s=12: splitter at s=11 (1 tile upstream), spills East (t=6), zero bends/undergrounds/U-turns!
    const ironSideBDestWorld = spineLocalToWorld(seg, 12, -1);
    const ironTapB = planCorridorBusTapOff(
      engine,
      seg,
      'iron_plate',
      0,
      28,
      {
        gx: ironSideBDestWorld.gx,
        gz: ironSideBDestWorld.gz,
        dir: seg.sideBDir,
      },
      reserved,
      new Set<string>(),
      fluidChaseBlocked,
      usedSplitters,
      'Iron -> Side B Aligned Tap'
    );
    assert.equal(ironTapB.ok, true, 'Iron -> Side B tap must succeed');
    const ironSplitter = ironTapB.actions.find(
      (a) => a.kind === 'place_machine' && a.machineType === 'splitter'
    );
    assert.ok(ironSplitter && ironSplitter.kind === 'place_machine', 'Iron tap must place splitter');
    const ironSplitLoc = worldToSpineLocal(seg, ironSplitter.gx, ironSplitter.gz);
    assert.equal(ironSplitLoc.s, 11, 'Iron -> Side B splitter must sit 1 tile upstream (s = destS - 1 = 11)');
    const ironDrag = ironTapB.actions.find((a) => a.kind === 'drag_belt_line');
    assert.ok(ironDrag && ironDrag.kind === 'drag_belt_line', 'Iron tap must emit belt drag');
    assert.equal(ironDrag.tunnels?.length ?? 0, 0, 'Iron -> Side B tap must need zero underground belts');
    for (const pt of ironDrag.path) {
      const loc = worldToSpineLocal(seg, pt.gx, pt.gz);
      assert.equal(loc.s, 12, `Iron -> Side B branch must stay dead-straight on s=12, got s=${loc.s}`);
      assert.ok(loc.t <= ironT0, `Iron -> Side B branch must stay East of Iron (t<=${ironT0}), got t=${loc.t}`);
    }

    // Place the Iron splitter + branch tiles live on the engine so we can verify Iron Lane 1 (t=6) expansion hops cleanly under it!
    for (const a of ironTapB.actions) {
      if (a.kind === 'place_machine') {
        engine.placeMachine(a.toolId ?? 'splitter', a.gx, a.gz, a.dir);
      } else if (a.kind === 'drag_belt_line') {
        for (const pt of a.path) {
          engine.placeMachine('transport_belt', pt.gx, pt.gz, seg.sideBDir);
        }
      }
    }

    // 3. Copper Lane 0 -> Side B at s=18: splitter at s=17, spills East (t=9), straight hop under Iron (t=7), zero West-of-Copper U-turns!
    const copperSideBDestWorld = spineLocalToWorld(seg, 18, -1);
    const copperTapB = planCorridorBusTapOff(
      engine,
      seg,
      'copper_plate',
      0,
      28,
      {
        gx: copperSideBDestWorld.gx,
        gz: copperSideBDestWorld.gz,
        dir: seg.sideBDir,
      },
      reserved,
      new Set<string>(),
      fluidChaseBlocked,
      usedSplitters,
      'Copper -> Side B Aligned Tap'
    );
    assert.equal(copperTapB.ok, true, 'Copper -> Side B tap must succeed');
    const copperSplitter = copperTapB.actions.find(
      (a) => a.kind === 'place_machine' && a.machineType === 'splitter'
    );
    assert.ok(copperSplitter && copperSplitter.kind === 'place_machine', 'Copper tap must place splitter');
    const copperSplitLoc = worldToSpineLocal(seg, copperSplitter.gx, copperSplitter.gz);
    assert.equal(copperSplitLoc.s, 17, 'Copper -> Side B splitter must sit 1 tile upstream (s = destS - 1 = 17)');
    const copperDrag = copperTapB.actions.find((a) => a.kind === 'drag_belt_line');
    assert.ok(copperDrag && copperDrag.kind === 'drag_belt_line', 'Copper tap must emit belt drag');
    for (const pt of copperDrag.path) {
      const loc = worldToSpineLocal(seg, pt.gx, pt.gz);
      assert.equal(loc.s, 18, `Copper -> Side B branch must stay straight on s=18 without pretzels, got s=${loc.s}`);
      assert.ok(
        loc.t < copperT0,
        `Copper -> Side B branch must NEVER U-turn West of Copper (t>=${copperT0}), got t=${loc.t}`
      );
    }

    // 4. Copper Lane 0 -> Side A at s=22: splitter at s=21, spills West (t=11), straight toward Side A
    const copperSideADestWorld = spineLocalToWorld(seg, 22, 30);
    const copperTapA = planCorridorBusTapOff(
      engine,
      seg,
      'copper_plate',
      0,
      28,
      {
        gx: copperSideADestWorld.gx,
        gz: copperSideADestWorld.gz,
        dir: seg.sideADir,
      },
      reserved,
      new Set<string>(),
      fluidChaseBlocked,
      usedSplitters,
      'Copper -> Side A Aligned Tap'
    );
    assert.equal(copperTapA.ok, true, 'Copper -> Side A tap must succeed');
    const copperASplitter = copperTapA.actions.find(
      (a) => a.kind === 'place_machine' && a.machineType === 'splitter'
    );
    assert.ok(copperASplitter && copperASplitter.kind === 'place_machine');
    assert.equal(
      worldToSpineLocal(seg, copperASplitter.gx, copperASplitter.gz).s,
      21,
      'Copper -> Side A splitter must sit 1 tile upstream (s = 21)'
    );
    for (const a of copperTapA.actions) {
      if (a.kind === 'place_machine') {
        engine.placeMachine(a.toolId ?? 'splitter', a.gx, a.gz, a.dir);
      } else if (a.kind === 'drag_belt_line') {
        for (const pt of a.path) {
          engine.placeMachine('transport_belt', pt.gx, pt.gz, seg.sideADir);
        }
      }
    }

    // 5. 4-lane Main Bus expansion compatibility: opening Iron Lane 1 (t=6) and Copper Lane 1 (t=11)
    // must cleanly tunnel underneath the earlier 2-tile Side B / Side A splitter+turns!
    const ironExpTrunk = planCorridorMainBusTrunk(
      engine,
      seg,
      'iron_plate',
      0,
      28,
      new Set(reserved),
      undefined,
      1
    );
    assert.equal(
      ironExpTrunk.ok,
      true,
      'Iron Lane 1 (t=6) expansion trunk must tunnel cleanly under earlier Side B splitter+turn at s=11..12'
    );
    const copperExpTrunk = planCorridorMainBusTrunk(
      engine,
      seg,
      'copper_plate',
      0,
      28,
      new Set(reserved),
      undefined,
      1
    );
    assert.equal(
      copperExpTrunk.ok,
      true,
      'Copper Lane 1 (t=11) expansion trunk must tunnel cleanly under earlier Side A splitter+turn at s=21..22'
    );

    // 6. Adjacent-port (Δs = 1) same-side setback routing via 1-tile inline pre-step:
    // Block s=11 across t=0..3 (simulating a bay's own in_0 belt 1 tile next to out_0 at s=10)
    // and verify a Side B -> Side B stream stays 100% inside t <= 3 with zero cross-bus detours and zero sideloading!
    const engineAdj = createEngineForSeed(424242);
    const resAdj = new Set<string>();
    for (let t = 0; t <= 4; t++) {
      const bw = spineLocalToWorld(seg, 11, t);
      engineAdj.placeMachine('transport_belt', bw.gx, bw.gz, seg.sideBDir);
      resAdj.add(tileKey(bw.gx, bw.gz));
    }
    const adjSrc = spineLocalToWorld(seg, 10, 0);
    const adjDst = spineLocalToWorld(seg, 22, 0);
    const adjStream: CorridorStreamRequest = {
      id: 'adj_port_same_side_b',
      itemId: 'iron_gear_wheel',
      source: { coord: adjSrc, side: 'B', s: 10, t: 0, dir: seg.sideADir },
      targets: [
        {
          coord: adjDst,
          side: 'B',
          s: 22,
          t: 0,
          dir: seg.sideBDir,
          targetTileOccupied: false,
        },
      ],
    };
    const adjRouted = routeSlimCorridorStreams(engineAdj, seg, [adjStream], [], resAdj, {
      allowedTracks: [...layout.sideBLocalTracks, ...layout.intermediateTracks],
    });
    assert.equal(
      adjRouted.overflowStreams.length,
      0,
      'Adjacent-port same-side Side B stream must route cleanly via 1-tile inline pre-step without overflowing'
    );
    const adjDrags = adjRouted.dragsByStreamId.get('adj_port_same_side_b') ?? [];
    assert.ok(adjDrags.length > 0, 'Adjacent-port same-side stream must emit belt drags');
    for (const drag of adjDrags) {
      for (const pt of drag.path) {
        const loc = worldToSpineLocal(seg, pt.gx, pt.gz);
        assert.ok(
          loc.t <= layout.sideBSetbackEndT,
          `Adjacent-port Side B stream must stay strictly in t<=${layout.sideBSetbackEndT}, got t=${loc.t} (s=${loc.s})`
        );
      }
      for (const pair of drag.tunnels ?? []) {
        const idx = drag.path.findIndex((p) => p.gx === pair.entry.gx && p.gz === pair.entry.gz);
        if (idx > 0) {
          const prev = drag.path[idx - 1];
          assert.equal(
            pair.entry.gx - prev.gx === CAPYTORIO_DIR_DX[pair.dir] &&
              pair.entry.gz - prev.gz === CAPYTORIO_DIR_DZ[pair.dir],
            true,
            `Pre-step tunnel entrance (${pair.entry.gx},${pair.entry.gz}) must be strictly collinear with preceding step (zero sideloading)`
          );
        }
      }
    }

    // 7. Pole corridor soft-avoid: planMultiTierPoleBridge avoids soft-avoided corridor tiles when adjacent clean ground exists
    const enginePole = createEngineForSeed(424242);
    const startPole = spineLocalToWorld(seg, 6, -2);
    const destPole = spineLocalToWorld(seg, 18, -2);
    const poleAvoid = new Set<string>();
    for (let s = 0; s <= 24; s++) {
      for (let t = 0; t < seg.corridorWidth; t++) {
        const w = spineLocalToWorld(seg, s, t);
        poleAvoid.add(tileKey(w.gx, w.gz));
      }
    }
    const bridge = planMultiTierPoleBridge(
      enginePole,
      [createPlannedPowerNode(startPole.gx, startPole.gz, 'small_electric_pole')],
      destPole.gx,
      destPole.gz,
      CAPYTORIO_ELECTRIC_POLE_SPECS.small_electric_pole.maxWireDistance,
      new Set<string>(),
      createTutorialPoleBudget(enginePole),
      false,
      poleAvoid
    );
    assert.ok(bridge && bridge.length > 0, 'Pole bridge must connect along Side B bay apron');
    for (const p of bridge) {
      assert.equal(
        poleAvoid.has(tileKey(p.gx, p.gz)),
        false,
        `Relay pole (${p.gx},${p.gz}) must avoid soft-avoided corridor tiles when bay apron is free`
      );
    }

    // 8. Perpendicular finalDirOverride on orthogonal tap leg: tunnel dir must follow travel axis `rowDir` (NOT finalDirOverride),
    // and tunnel exit must never land on `toT` when `finalDirOverride !== rowDir`!
    const enginePerp = createEngineForSeed(424242);
    const resPerp = new Set<string>();
    // Place an obstacle at (s=18, t=6) along a dry non-ore orthogonal tap leg from trackT=14 -> Side B target at (s=18, t=0)
    // whose unoccupied port faces `seg.spineDir` (perpendicular to `sideBDir`)!
    const obsW = spineLocalToWorld(seg, 18, 6);
    enginePerp.placeMachine('transport_belt', obsW.gx, obsW.gz, seg.spineDir);
    resPerp.add(tileKey(obsW.gx, obsW.gz));
    const perpSrc = spineLocalToWorld(seg, 10, 14);
    const perpDst = spineLocalToWorld(seg, 18, 0);
    const perpStream: CorridorStreamRequest = {
      id: 'perp_final_dir_tap_test',
      itemId: 'iron_gear_wheel',
      source: { coord: perpSrc, side: 'A', s: 10, t: 14, dir: seg.sideBDir },
      targets: [
        {
          coord: perpDst,
          side: 'B',
          s: 18,
          t: 0,
          dir: seg.spineDir, // Perpendicular to `sideBDir`!
          targetTileOccupied: false,
        },
      ],
    };
    const perpRes = routeSlimCorridorStreams(enginePerp, seg, [perpStream], [], resPerp, {
      allowedTracks: [14],
    });
    assert.equal(perpRes.overflowStreams.length, 0, 'Cross-corridor stream with perpendicular target dir must route cleanly');
    const perpDrags = perpRes.dragsByStreamId.get('perp_final_dir_tap_test') ?? [];
    assert.ok(perpDrags.length > 0, 'Cross-corridor stream must emit belt drags');
    let sawHopTunnel = false;
    for (const drag of perpDrags) {
      for (const pair of drag.tunnels ?? []) {
        sawHopTunnel = true;
        const ddx = Math.sign(pair.exit.gx - pair.entry.gx);
        const ddz = Math.sign(pair.exit.gz - pair.entry.gz);
        assert.equal(
          ddx === CAPYTORIO_DIR_DX[pair.dir] && ddz === CAPYTORIO_DIR_DZ[pair.dir],
          true,
          `Tunnel pair (${pair.entry.gx},${pair.entry.gz})->(${pair.exit.gx},${pair.exit.gz}) must have dir=${pair.dir} collinear with travel axis`
        );
        if (drag.finalDirOverride !== undefined && drag.finalDirOverride !== pair.dir) {
          assert.equal(
            pair.exit.gx === perpDst.gx && pair.exit.gz === perpDst.gz,
            false,
            'Underground exit hood must never land directly on target tile when finalDirOverride turns 90 degrees'
          );
        }
      }
    }
    assert.equal(sawHopTunnel, true, 'Orthogonal tap leg must emit a rowDir underground hop over the obstacle at t=6');

    // 9. Stage 4/5 softAvoid (containing setback + expansion lanes) paired with fluidChaseBlocked (t=20..23 ONLY)
    // must still allow Side B Iron Lane 0 tap spilling East onto t=6 cleanly!
    const stage45SoftAvoid = new Set<string>(fluidChaseBlocked);
    reserveCorridorExpansionAndSetbackLanes(seg, -4, 36, stage45SoftAvoid);
    const sideBStage45Dest = spineLocalToWorld(seg, 25, -1);
    const stage45Tap = planCorridorBusTapOff(
      engine,
      seg,
      'iron_plate',
      0,
      28,
      { gx: sideBStage45Dest.gx, gz: sideBStage45Dest.gz, dir: seg.sideBDir },
      new Set(reserved),
      stage45SoftAvoid,
      fluidChaseBlocked,
      new Set(usedSplitters),
      'Stage 4/5 Iron -> Side B Tap'
    );
    assert.equal(
      stage45Tap.ok,
      true,
      'Stage 4/5 Side B Iron tap must succeed when fluidChaseBlocked only guards t=20..23 and expansion/setbacks are in softAvoid'
    );
    assert.equal(stage45Tap.spillT, 6, 'Stage 4/5 Side B Iron tap must still spill East onto t=6');
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});



