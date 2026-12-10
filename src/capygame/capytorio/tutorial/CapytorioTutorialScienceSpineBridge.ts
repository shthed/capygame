// Spine-Driven Science Stage Planner Bridge
// Connects the Recipe-DAG Parametric Bay Generator (`CapytorioTutorialBayGenerator`),
// Seed-Adaptive Dual-Sided Corridor Spine (`CapytorioTutorialSpinePlanner`), and
// Interval-Allocated Slim Corridor Router (`CapytorioTutorialCorridorRouter`) to
// `ScienceTutorialPlan` for focused Red Science, Green Science, or combined Red+Green Science builds.
// Zero Three.js dependencies — 100% unit-testable via node:test.

import {
  CAPYTORIO_LANDING_PAD_GX,
  CAPYTORIO_LANDING_PAD_GZ,
  type CapytorioDirection,
  type CapytorioItemId,
  type CapytorioRecipeId,
} from '../core/CapytorioData';
import { CAPYTORIO_DIR_DX, CAPYTORIO_DIR_DZ } from '../core/CapytorioLogisticsMath';
import type { CapytorioFactoryEngine } from '../sim/CapytorioFactoryEngine';
import {
  analyzeDagLayoutAffinities,
  solveProductionDag,
  type ProductionTarget,
} from './CapytorioRecipeDagSolver';
import {
  resolveBayGenerationPolicy,
  synthesizeDirectInsertionRatioBay,
  synthesizeDualRowMirroredBay,
  synthesizeLabArrayBay,
  synthesizePairedSharedInputBay,
  type SynthesizedBayPlan,
} from './CapytorioTutorialBayGenerator';
import {
  planCorridorHalfBeltMerge,
  routeSlimCorridorStreams,
  type CorridorEndpoint,
  type CorridorHalfBeltMergePlan,
  type CorridorStreamRequest,
} from './CapytorioTutorialCorridorRouter';
import { createTutorialPoleBudget } from './CapytorioTutorialPowerRouter';
import {
  tileKey,
  type GridCoord,
  type PlannedBeltDrag,
  type PlannedMachineBuild,
} from './CapytorioTutorialSpatialCore';
import type {
  InstantiatedTutorialStamp,
  ResolvedStampPort,
} from './CapytorioTutorialStampEngine';
import {
  DEFAULT_SPINE_CORRIDOR_WIDTH,
  planDualSidedSpineLayout,
  resolveOrSelectRootSpineSegment,
  spineLocalToWorld,
  worldToSpineLocal,
  type FactorySpinePlan,
  type PlacedSpineBay,
  type SpineSegment,
} from './CapytorioTutorialSpinePlanner';
import {
  appendStampPowerNodes,
  buildBeltDragAction,
  buildPlateSplitterTapAndBeltActions,
  collectExistingPowerNodes,
  computeScienceTargetRates,
  detectLabArrayPortsFromEngine,
  getPort,
  inspectScienceFactoryReadiness,
  MILITARY_SCIENCE_PREREQ_TECHS,
  planPowerLink,
  reserveStampPortAprons,
  SCIENCE_LAB_TARGET_COUNT,
  stampBeltMachinesFirstThenBuildings,
  type ScienceTutorialAction,
  type ScienceTutorialPhase,
  type ScienceTutorialPlanResult,
} from './CapytorioTutorialSciencePlanner';
import { registerStampZone } from './CapytorioTutorialZonePlanner';

export type Stage1ScienceScope = 'red_only' | 'green_only' | 'red_and_green';

export interface SpineStage1PlanResult extends ScienceTutorialPlanResult {
  spinePlan?: FactorySpinePlan;
  corridorPeakTracks?: number;
  corridorReusedTracks?: number;
}

function buildStage1BaysForScope(
  engine: CapytorioFactoryEngine,
  scope: Stage1ScienceScope,
  adoptedMachineCounts: ReadonlyMap<CapytorioRecipeId, number>,
  needsLabs: boolean
): {
  bays: SynthesizedBayPlan[];
  dagEdges: ReturnType<typeof analyzeDagLayoutAffinities>['edges'];
} {
  const policy = resolveBayGenerationPolicy(engine);
  const targets: ProductionTarget[] = [];
  if (scope === 'red_only' || scope === 'red_and_green') {
    targets.push({ itemId: 'automation_science_pack', ratePerSec: 1.0 });
  }
  if (scope === 'green_only' || scope === 'red_and_green') {
    targets.push({ itemId: 'logistic_science_pack', ratePerSec: 1.0 });
  }

  const dag = solveProductionDag(targets, {
    assemblerVariant: policy.assemblerTier,
    beltTier: policy.beltTier,
    rawResources: new Set(['iron_plate', 'copper_plate', 'coal', 'stone', 'water']),
  });
  const affinities = analyzeDagLayoutAffinities(dag);

  const bays: SynthesizedBayPlan[] = [];
  if (needsLabs) {
    bays.push(synthesizeLabArrayBay(SCIENCE_LAB_TARGET_COUNT, policy));
  }

  // Synthesize stage bays with exact factorio-balanced ratios (and skip science bays already built!)
  const needRed =
    (scope === 'red_only' || scope === 'red_and_green') &&
    (adoptedMachineCounts.get('automation_science_pack') ?? 0) < 4;
  const needGreen =
    (scope === 'green_only' || scope === 'red_and_green') &&
    (adoptedMachineCounts.get('logistic_science_pack') ?? 0) < 4;
  // Starter Mall gear/belt/inserter/circuit assemblers dump into mall chests rather than belting onto the
  // Science spine, so any newly built Red or Green Science bay must synthesize its dedicated spine feeders.
  const needGears = needRed || needGreen;

  if (needRed) {
    bays.push(
      synthesizeDualRowMirroredBay({
        recipeId: 'automation_science_pack',
        outputItemId: 'automation_science_pack',
        solidInputs: [
          { itemId: 'copper_plate', ratePerSec: 1.0 },
          { itemId: 'iron_gear_wheel', ratePerSec: 1.0 },
        ],
        outputRatePerSec: 1.0,
        machineCount: 10,
        policy,
        labelPrefix: 'Red Science',
        thought:
          'Ten mirrored Red Science assemblers sit flush against the slim corridor, sharing a half-belt of Copper + Gears and returning Red Science straight up to the Labs!',
      })
    );
  }

  if (needGreen) {
    bays.push(
      synthesizeDualRowMirroredBay({
        recipeId: 'logistic_science_pack',
        outputItemId: 'logistic_science_pack',
        solidInputs: [
          { itemId: 'transport_belt', ratePerSec: 1.0 },
          { itemId: 'inserter', ratePerSec: 1.0 },
        ],
        outputRatePerSec: 1.0,
        machineCount: 12,
        policy,
        labelPrefix: 'Green Science',
        thought:
          'Twelve mirrored Green Science assemblers sit directly above their Belt & Inserter feeders, keeping return belts short, straight, and infinitely extendable outward!',
      })
    );

    bays.push(
      synthesizePairedSharedInputBay({
        recipeA: 'transport_belt',
        outputItemA: 'transport_belt',
        outputRateA: 2.0,
        countA: 2,
        recipeB: 'inserter',
        outputItemB: 'inserter',
        outputRateB: 2.0,
        countB: 2,
        sharedInputs: [
          { itemId: 'iron_plate', ratePerSec: 4.0 },
          { itemId: 'iron_gear_wheel', ratePerSec: 4.0 },
        ],
        uniqueInputB: { itemId: 'electronic_circuit', ratePerSec: 2.0 },
        policy,
        thought:
          'Transport Belt and Inserter rows pair back-to-back around shared Iron Plate and Iron Gear belts, keeping both rows flush on the corridor and expandable outward.',
      })
    );

    bays.push(
      synthesizeDirectInsertionRatioBay({
        producerRecipeId: 'copper_cable',
        producerInputItem: 'copper_plate',
        producerInputRatePerSec: 3.0,
        consumerRecipeId: 'electronic_circuit',
        consumerOutputItem: 'electronic_circuit',
        consumerOutputRatePerSec: 2.0,
        consumerExternalInputs: [{ itemId: 'iron_plate', ratePerSec: 2.0 }],
        ratio: '3:2',
        tileCount: 1,
        policy,
        thought:
          'Classic 3:2 Copper Cable to Electronic Circuit direct insertion sits right below the Inserter row—zero cable belts and infinitely tileable outward!',
      })
    );
  }

  if (needGears) {
    // ONE shared extendable Iron Gear dual-row bay placed directly across the slim corridor from Red & Belt/Inserter!
    bays.push(
      synthesizeDualRowMirroredBay({
        recipeId: 'iron_gear_wheel',
        outputItemId: 'iron_gear_wheel',
        solidInputs: [{ itemId: 'iron_plate', ratePerSec: 8.0 }],
        outputRatePerSec: 4.0,
        machineCount: 4,
        policy,
        labelPrefix: 'Shared Science Gears',
        thought:
          'One shared extendable Iron Gear bay sits right across the slim corridor from Red Science and Belt/Inserter—no duplicate gear factories needed!',
      })
    );
  }

  return { bays, dagEdges: affinities.edges };
}

function getEndpointFromPort(
  segment: SpineSegment,
  placed: PlacedSpineBay,
  port: ResolvedStampPort
): CorridorEndpoint {
  const local = worldToSpineLocal(segment, port.gx, port.gz);
  return {
    coord: { gx: port.gx, gz: port.gz },
    side: placed.side,
    s: local.s,
    t: local.t,
    dir: port.dir,
  };
}

function routeVerifiedBelt(
  engine: CapytorioFactoryEngine,
  startTile: GridCoord,
  goalTile: GridCoord,
  goalDir: CapytorioDirection,
  reserved: Set<string>,
  avoidTiles: ReadonlySet<string>,
  label: string,
  thought: string
): { ok: boolean; action: PlannedBeltDrag | null } {
  if (startTile.gx === goalTile.gx && startTile.gz === goalTile.gz) {
    return { ok: true, action: null };
  }
  const drag = buildBeltDragAction(
    engine,
    startTile,
    goalTile,
    goalDir,
    reserved,
    label,
    thought,
    true,
    avoidTiles
  );
  return { ok: Boolean(drag), action: drag };
}

/**
 * Plans Stage 1 Science (`red_only`, `green_only`, or `red_and_green`) using the unified
 * Seed-Adaptive Dual-Sided Corridor Spine, Parametric Bay Synthesizer, and Interval-Allocated
 * Slim Corridor Router.
 *
 * Returns `{ ok: false }` cleanly without mutating engine state if terrain blocks spine routing,
 * allowing callers to fall back gracefully on pathological seeds.
 */
export function planSpineStage1ScienceForEngine(
  engine: CapytorioFactoryEngine,
  scope: Stage1ScienceScope = 'red_and_green'
): SpineStage1PlanResult {
  const readiness = inspectScienceFactoryReadiness(engine);
  const searchCenter: GridCoord = {
    gx: Math.round((readiness.factoryCenter.gx + CAPYTORIO_LANDING_PAD_GX) * 0.5),
    gz: Math.round((readiness.factoryCenter.gz + CAPYTORIO_LANDING_PAD_GZ) * 0.5),
  };

  const { inferred, zoneMap, rootSegment } = resolveOrSelectRootSpineSegment(
    engine,
    searchCenter,
    [readiness.factoryCenter],
    DEFAULT_SPINE_CORRIDOR_WIDTH
  );
  if (!rootSegment) {
    return {
      ok: false,
      plan: null,
      blockedReason: 'No unobstructed dual-sided spine anchor available on this seed.',
    };
  }

  const needsLabs = inferred.liveLabCount < SCIENCE_LAB_TARGET_COUNT;
  const { bays, dagEdges } = buildStage1BaysForScope(
    engine,
    scope,
    inferred.adoptedMachineCounts,
    needsLabs
  );

  // If everything requested is already live on the map, return an immediate verification plan!
  if (bays.length === 0) {
    const existingLabs: GridCoord[] = [];
    for (const m of engine.machines.values()) {
      if (m.type === 'lab') existingLabs.push({ gx: m.gx, gz: m.gz });
    }
    const detected = detectLabArrayPortsFromEngine(engine, existingLabs);
    const requiredPacks: CapytorioItemId[] =
      scope === 'red_only'
        ? ['automation_science_pack']
        : scope === 'green_only'
          ? ['logistic_science_pack']
          : ['automation_science_pack', 'logistic_science_pack'];
    return {
      ok: true,
      plan: {
        stage: 'red_green_labs',
        phases: [
          {
            id: 'science_adopt_existing_spine',
            title: 'Adopt Existing Spine Production Lines',
            summary: 'All requested production bays are already built on your live factory spine.',
            actions: [
              {
                kind: 'verify_science_labs',
                label: 'Verify Science Packs in Labs',
                stage: 'red_green',
                requiredPacks,
                labAnchors: existingLabs,
                thought: 'Adopted your existing factory bays cleanly with zero duplicate construction!',
              },
            ],
          },
        ],
        labAnchors: existingLabs,
        labStampBounds: null,
        labMilitaryPort: detected.militaryPort,
        labBluePort: detected.bluePort,
        powerNodes: collectExistingPowerNodes(engine),
        targetRatesPerMin: computeScienceTargetRates(),
      },
      blockedReason: null,
    };
  }

  // Place all bays along the seed-adaptive dual-sided spine (with skew/bend/relocate & ore protection)
  const spinePlan = planDualSidedSpineLayout(
    engine,
    bays,
    dagEdges,
    rootSegment,
    zoneMap,
    zoneMap.hardReservedRunways
  );

  if (spinePlan.bays.length < bays.length) {
    return {
      ok: false,
      plan: null,
      blockedReason: `Spine placed ${spinePlan.bays.length}/${bays.length} required bays.`,
    };
  }

  const segById = new Map<string, SpineSegment>();
  for (let i = 0; i < spinePlan.segments.length; i++) {
    segById.set(spinePlan.segments[i].id, spinePlan.segments[i]);
  }

  const reserved = new Set<string>(spinePlan.reservedTiles);
  const powerNodes = collectExistingPowerNodes(engine);
  const poleBudget = createTutorialPoleBudget(engine);
  const tappedSources = new Set<string>();
  const phases: ScienceTutorialPhase[] = [];

  phases.push({
    id: 'science_adopt_starter',
    title: 'Survey Starter Plate Buses & Align Dual-Sided Spine',
    summary:
      'Tap Starter Iron and Copper plate buses while organizing Labs and Science bays along both sides of a slim, outward-expandable corridor.',
    actions: [
      {
        kind: 'adopt_existing',
        label: 'Aligned dual-sided Science Spine clear of ore patches & Starter Mall',
        targetTile: { gx: rootSegment.originGx, gz: rootSegment.originGz },
        thought:
          'Oriented our slim dual-sided logistics corridor into open ground clear of every ore patch—keeping producers close to consumers and leaving both outer sides 100% open to expand!',
      },
    ],
  });

  // Look up placed bays by archetype / recipe
  const labPlaced = spinePlan.bays.find((b) => b.bay.archetype === 'lab_array') ?? null;
  const redPlaced = spinePlan.bays.find((b) => b.bay.recipes.includes('automation_science_pack')) ?? null;
  const greenPlaced = spinePlan.bays.find((b) => b.bay.recipes.includes('logistic_science_pack')) ?? null;
  const feederPlaced = spinePlan.bays.find((b) => b.bay.archetype === 'paired_shared_input') ?? null;
  const circuitPlaced = spinePlan.bays.find((b) => b.bay.recipes.includes('electronic_circuit')) ?? null;
  const gearPlaced = spinePlan.bays.find((b) => b.bay.recipes.includes('iron_gear_wheel')) ?? null;

  // Register bay zones & reserve port aprons
  for (let i = 0; i < spinePlan.bays.length; i++) {
    const pb = spinePlan.bays[i];
    registerStampZone(
      zoneMap,
      pb.instance,
      pb.bay.archetype === 'lab_array' ? 'science_labs' : 'science_wing',
      reserved,
      {
        id: `spine_${pb.bay.id}`,
        preferredBufferTiles: 3,
        reserveRunwayInHardSet: true,
      }
    );
    reserveStampPortAprons(reserved, pb.instance);
  }

  // Resolve Lab anchors & ports (either newly placed 8-pack Lab Array or adopted live Labs)
  let labCoords: GridCoord[] = [];
  let labStampBounds: { gx: number; gz: number; width: number; height: number } | null = null;
  let labRedGreenPort: ResolvedStampPort | null = null;
  let labMilitaryPort: ResolvedStampPort | null = null;
  let labBluePort: ResolvedStampPort | null = null;

  if (labPlaced) {
    const labInst = labPlaced.instance;
    labStampBounds = labInst.bounds;
    labCoords = labInst.machines
      .filter((m) => m.machineType === 'lab')
      .map((m) => ({ gx: m.gx, gz: m.gz }));
    labRedGreenPort = getPort(labInst, 'red_green_in');
    labMilitaryPort = getPort(labInst, 'military_in');
    labBluePort = getPort(labInst, 'blue_in');
    const labPowerPort = getPort(labInst, 'power_in');
    const labPowerBridge = planPowerLink(
      engine,
      powerNodes,
      { gx: labPowerPort.gx, gz: labPowerPort.gz },
      reserved,
      'Lab Array Grid Pole',
      poleBudget
    );
    appendStampPowerNodes(powerNodes, labInst);
    phases.push({
      id: 'science_lab_array',
      title: 'Build 8-Pack-Ready Expandable Research Lab Array',
      summary:
        'Place 4 powered Labs flush along the corridor head with North (Red+Green & Purple+Yellow) and South (Military+Blue & Space) belts ready to expand outward.',
      actions: [...stampBeltMachinesFirstThenBuildings(labInst), ...labPowerBridge],
    });
  } else {
    for (const m of engine.machines.values()) {
      if (m.type === 'lab') labCoords.push({ gx: m.gx, gz: m.gz });
    }
    const detected = detectLabArrayPortsFromEngine(engine, labCoords);
    labRedGreenPort = detected.redPort ?? detected.greenPort;
    labMilitaryPort = detected.militaryPort;
    labBluePort = detected.bluePort;
  }

  if (!labRedGreenPort || labCoords.length === 0) {
    return {
      ok: false,
      plan: null,
      blockedReason: 'Could not resolve Lab science input belt port.',
    };
  }

  // Plan crisp Half-Belt T-Mergers in the corridor tap margin for Labs, Red Science, and Green Science
  const halfBeltMerges: CorridorHalfBeltMergePlan[] = [];
  const labSeg = labPlaced ? segById.get(labPlaced.segmentId)! : rootSegment;
  const labSide = labPlaced ? labPlaced.side : 'A';
  const labRedGreenMerge = planCorridorHalfBeltMerge(
    labSeg,
    labSide,
    { gx: labRedGreenPort.gx, gz: labRedGreenPort.gz },
    'automation_science_pack',
    'logistic_science_pack'
  );
  // Check all 3 T-merger tiles fit cleanly (or adopt matching belts already laid by Red Science!)
  const missingLabMergeMachines: PlannedMachineBuild[] = [];
  for (let i = 0; i < labRedGreenMerge.machines.length; i++) {
    const m = labRedGreenMerge.machines[i];
    const existing = engine.getMachineAt(m.gx, m.gz);
    if (existing && existing.type === 'belt' && existing.dir === m.dir) {
      continue;
    }
    if (!engine.canFootprintFit(m.gx, m.gz, 1, 1, undefined, false, false)) {
      return { ok: false, plan: null, blockedReason: 'Lab half-belt merger tile blocked.' };
    }
    missingLabMergeMachines.push(m);
  }
  halfBeltMerges.push({ ...labRedGreenMerge, machines: missingLabMergeMachines });

  let redInputMerge: CorridorHalfBeltMergePlan | null = null;
  if (redPlaced) {
    const redSeg = segById.get(redPlaced.segmentId)!;
    const redInPort = getPort(redPlaced.instance, 'in_0');
    redInputMerge = planCorridorHalfBeltMerge(
      redSeg,
      redPlaced.side,
      { gx: redInPort.gx, gz: redInPort.gz },
      'copper_plate',
      'iron_gear_wheel',
      'transport_belt',
      1
    );
    for (let i = 0; i < redInputMerge.machines.length; i++) {
      const m = redInputMerge.machines[i];
      if (!engine.canFootprintFit(m.gx, m.gz, 1, 1, undefined, false, false)) {
        return { ok: false, plan: null, blockedReason: 'Red Science half-belt merger tile blocked.' };
      }
    }
    halfBeltMerges.push(redInputMerge);
  }

  let greenInputMerge: CorridorHalfBeltMergePlan | null = null;
  if (greenPlaced) {
    const greenSeg = segById.get(greenPlaced.segmentId)!;
    const greenInPort = getPort(greenPlaced.instance, 'in_0');
    greenInputMerge = planCorridorHalfBeltMerge(
      greenSeg,
      greenPlaced.side,
      { gx: greenInPort.gx, gz: greenInPort.gz },
      'transport_belt',
      'inserter',
      'transport_belt',
      1
    );
    for (let i = 0; i < greenInputMerge.machines.length; i++) {
      const m = greenInputMerge.machines[i];
      if (!engine.canFootprintFit(m.gx, m.gz, 1, 1, undefined, false, false)) {
        return { ok: false, plan: null, blockedReason: 'Green Science half-belt merger tile blocked.' };
      }
    }
    halfBeltMerges.push(greenInputMerge);
  }

  // Reserve all half-belt T-merger tiles AND their 1-tile inline approach aprons so unrelated
  // buses never walk through a merger entry tile before its own incoming belt connects
  // (buildBeltDragAction automatically releases its own inline approach tile when routing to it).
  const mergerActions: ScienceTutorialAction[] = [];
  for (let i = 0; i < halfBeltMerges.length; i++) {
    const hm = halfBeltMerges[i];
    for (let j = 0; j < hm.machines.length; j++) {
      mergerActions.push(hm.machines[j]);
      reserved.add(tileKey(hm.machines[j].gx, hm.machines[j].gz));
    }
    reserved.add(
      tileKey(
        hm.entryA.coord.gx - CAPYTORIO_DIR_DX[hm.entryA.dir],
        hm.entryA.coord.gz - CAPYTORIO_DIR_DZ[hm.entryA.dir]
      )
    );
    reserved.add(
      tileKey(
        hm.entryB.coord.gx - CAPYTORIO_DIR_DX[hm.entryB.dir],
        hm.entryB.coord.gz - CAPYTORIO_DIR_DZ[hm.entryB.dir]
      )
    );
  }

  // Build intra-corridor stream list for slim interval-allocated track assignment (on rootSegment)
  const corridorStreams: CorridorStreamRequest[] = [];
  const addCorridorStream = (
    id: string,
    itemId: CapytorioItemId,
    prod: PlacedSpineBay,
    outPortId: string,
    targetEp: CorridorEndpoint
  ): boolean => {
    if (prod.segmentId !== rootSegment.id) return false;
    const outPort = getPort(prod.instance, outPortId);
    const exitTile: GridCoord = {
      gx: outPort.gx + CAPYTORIO_DIR_DX[outPort.dir],
      gz: outPort.gz + CAPYTORIO_DIR_DZ[outPort.dir],
    };
    const localExit = worldToSpineLocal(rootSegment, exitTile.gx, exitTile.gz);
    corridorStreams.push({
      id,
      itemId,
      source: {
        coord: exitTile,
        side: prod.side,
        s: localExit.s,
        t: localExit.t,
        dir: outPort.dir,
      },
      targets: [targetEp],
    });
    return true;
  };

  if (redPlaced && labSeg.id === rootSegment.id) {
    addCorridorStream('stream_red_to_labs', 'automation_science_pack', redPlaced, 'out_0', labRedGreenMerge.entryA);
  }
  if (greenPlaced && labSeg.id === rootSegment.id) {
    addCorridorStream('stream_green_to_labs', 'logistic_science_pack', greenPlaced, 'out_0', labRedGreenMerge.entryB);
  }
  if (feederPlaced && greenPlaced && greenInputMerge && greenPlaced.segmentId === rootSegment.id) {
    addCorridorStream('stream_belt_to_green', 'transport_belt', feederPlaced, 'out_a', greenInputMerge.entryA);
    addCorridorStream('stream_ins_to_green', 'inserter', feederPlaced, 'out_b', greenInputMerge.entryB);
  }
  if (circuitPlaced && feederPlaced && feederPlaced.segmentId === rootSegment.id) {
    const circInPort = getPort(feederPlaced.instance, 'unique_b_in');
    const ep = getEndpointFromPort(rootSegment, feederPlaced, circInPort);
    addCorridorStream('stream_circuit_to_ins', 'electronic_circuit', circuitPlaced, 'out_0', ep);
  }

  // Run interval-allocated slim corridor channel assignment for telemetry & track planning
  const corridorRes = routeSlimCorridorStreams(
    engine,
    rootSegment,
    corridorStreams,
    [],
    new Set(reserved)
  );

  // Place & power all bays + verify every live Starter tap and intra-spine belt connection!
  // 1. Shared Iron Gear Bay (Side B across the corridor!)
  const gearActions: ScienceTutorialAction[] = [];
  if (gearPlaced) {
    const gInst = gearPlaced.instance;
    const gIronPort = getPort(gInst, 'in_0');
    const gPowPort = getPort(gInst, 'power_in');
    const gPowBridge = planPowerLink(
      engine,
      powerNodes,
      { gx: gPowPort.gx, gz: gPowPort.gz },
      reserved,
      'Shared Gear Bay Pole',
      poleBudget
    );
    appendStampPowerNodes(powerNodes, gInst);
    const gIronTap = buildPlateSplitterTapAndBeltActions(
      engine,
      'iron_plate',
      'Iron plate',
      gIronPort,
      reserved,
      powerNodes,
      tappedSources,
      zoneMap.runwayLogisticsAvoid,
      poleBudget
    );
    if (!gIronTap.ok) {
      return { ok: false, plan: null, blockedReason: 'Could not route Starter Iron plates to Shared Gear bay.' };
    }
    gearActions.push(
      ...stampBeltMachinesFirstThenBuildings(gInst),
      ...gPowBridge,
      ...gIronTap.actions
    );
  }

  // Helper to route directly from a placed bay's output port to a target tile + facing dir
  const routeBayOutputToTarget = (
    prod: PlacedSpineBay,
    outPortId: string,
    goalTile: GridCoord,
    goalDir: CapytorioDirection,
    label: string,
    thought: string
  ): { ok: boolean; action: PlannedBeltDrag | null } => {
    const outPort = getPort(prod.instance, outPortId);
    const startTile: GridCoord = {
      gx: outPort.gx + CAPYTORIO_DIR_DX[outPort.dir],
      gz: outPort.gz + CAPYTORIO_DIR_DZ[outPort.dir],
    };
    return routeVerifiedBelt(
      engine,
      startTile,
      goalTile,
      goalDir,
      reserved,
      zoneMap.runwayLogisticsAvoid,
      label,
      thought
    );
  };

  // Note: buildBeltDragAction(..., allowGoalOccupied = true) automatically routes up to
  // `goal - dir` facing into `goal` without overwriting `goal`, so pass each T-merger's
  // `entry.coord` directly to avoid leaving a 1-tile gap before the merger!

  // 2. Red Science Bay (if in scope)
  if (redPlaced && redInputMerge) {
    const rInst = redPlaced.instance;
    const rPowPort = getPort(rInst, 'power_in');
    const rPowBridge = planPowerLink(
      engine,
      powerNodes,
      { gx: rPowPort.gx, gz: rPowPort.gz },
      reserved,
      'Red Science Bay Pole',
      poleBudget
    );
    appendStampPowerNodes(powerNodes, rInst);

    const redCopperDestPort: ResolvedStampPort = {
      id: 'red_copper_merge_in',
      kind: 'belt',
      flow: 'input',
      gx: redInputMerge.entryA.coord.gx,
      gz: redInputMerge.entryA.coord.gz,
      dir: redInputMerge.entryA.dir,
      resourceTag: 'copper_plate',
    };
    const redCopperTap = buildPlateSplitterTapAndBeltActions(
      engine,
      'copper_plate',
      'Copper plate',
      redCopperDestPort,
      reserved,
      powerNodes,
      tappedSources,
      zoneMap.runwayLogisticsAvoid,
      poleBudget
    );
    if (!redCopperTap.ok) {
      return { ok: false, plan: null, blockedReason: 'Could not route Copper plates to Red Science bay.' };
    }

    // Route Gears from Shared Gear Bay (or split if both Red & Belt/Inserter need gears!)
    const gearToRedActions: ScienceTutorialAction[] = [];
    if (gearPlaced) {
      const gOut = getPort(gearPlaced.instance, 'out_0');
      const gExit: GridCoord = {
        gx: gOut.gx + CAPYTORIO_DIR_DX[gOut.dir],
        gz: gOut.gz + CAPYTORIO_DIR_DZ[gOut.dir],
      };
      const redGearGoal = redInputMerge.entryB.coord;
      if (feederPlaced) {
        // Place clean 50/50 Gear splitter right outside Shared Gear Bay so Red Science and Belt/Inserter share evenly!
        const splitDir = gOut.dir;
        const perpDir = ((splitDir + 1) & 3) as CapytorioDirection;
        const sideTile: GridCoord = {
          gx: gExit.gx + CAPYTORIO_DIR_DX[perpDir],
          gz: gExit.gz + CAPYTORIO_DIR_DZ[perpDir],
        };
        const splitterOriginGx = Math.min(gExit.gx, sideTile.gx);
        const splitterOriginGz = Math.min(gExit.gz, sideTile.gz);
        const sw = splitDir === 0 || splitDir === 2 ? 2 : 1;
        const sh = splitDir === 0 || splitDir === 2 ? 1 : 2;
        if (
          engine.canFootprintFit(splitterOriginGx, splitterOriginGz, sw, sh, undefined, false, false) &&
          !reserved.has(tileKey(gExit.gx, gExit.gz)) &&
          !reserved.has(tileKey(sideTile.gx, sideTile.gz))
        ) {
          reserved.add(tileKey(gExit.gx, gExit.gz));
          reserved.add(tileKey(sideTile.gx, sideTile.gz));
          gearToRedActions.push({
            kind: 'place_machine',
            label: 'Shared Iron Gear 50/50 Corridor Splitter',
            machineType: 'splitter',
            toolId: 'splitter',
            gx: splitterOriginGx,
            gz: splitterOriginGz,
            dir: splitDir,
            thought: 'Split one shared Iron Gear bay cleanly 50/50 between Red Science and Belt/Inserter!',
          });
          const outRedStart: GridCoord = {
            gx: gExit.gx + CAPYTORIO_DIR_DX[splitDir],
            gz: gExit.gz + CAPYTORIO_DIR_DZ[splitDir],
          };
          const redGearLeg = routeVerifiedBelt(
            engine,
            outRedStart,
            redGearGoal,
            redInputMerge.entryB.dir,
            reserved,
            zoneMap.runwayLogisticsAvoid,
            'Shared Gears -> Red Science Half-Belt',
            'Short cross-corridor belt delivering Iron Gears onto Lane 1 of Red Science.'
          );
          if (!redGearLeg.ok) {
            return { ok: false, plan: null, blockedReason: 'Could not route split Gears to Red Science.' };
          }
          if (redGearLeg.action) gearToRedActions.push(redGearLeg.action);

          const feederGearPort = getPort(feederPlaced.instance, 'shared_in_1');
          const outFeedStart: GridCoord = {
            gx: sideTile.gx + CAPYTORIO_DIR_DX[splitDir],
            gz: sideTile.gz + CAPYTORIO_DIR_DZ[splitDir],
          };
          const feederGearLeg = routeVerifiedBelt(
            engine,
            outFeedStart,
            { gx: feederGearPort.gx, gz: feederGearPort.gz },
            feederGearPort.dir,
            reserved,
            zoneMap.runwayLogisticsAvoid,
            'Shared Gears -> Belt & Inserter Bay',
            'Second half of the shared Iron Gear splitter feeds the paired Belt & Inserter bay cleanly.'
          );
          if (!feederGearLeg.ok) {
            return { ok: false, plan: null, blockedReason: 'Could not route split Gears to Belt & Inserter bay.' };
          }
          if (feederGearLeg.action) gearToRedActions.push(feederGearLeg.action);
        } else {
          return { ok: false, plan: null, blockedReason: 'Shared Gear splitter tile blocked.' };
        }
      } else {
        const redGearLeg = routeBayOutputToTarget(
          gearPlaced,
          'out_0',
          redGearGoal,
          redInputMerge.entryB.dir,
          'Shared Gears -> Red Science Half-Belt',
          'Short cross-corridor belt delivering Iron Gears onto Lane 1 of Red Science.'
        );
        if (!redGearLeg.ok) {
          return { ok: false, plan: null, blockedReason: 'Could not route Gears to Red Science bay.' };
        }
        if (redGearLeg.action) gearToRedActions.push(redGearLeg.action);
      }
    }

    const redToLabs = routeBayOutputToTarget(
      redPlaced,
      'out_0',
      labRedGreenMerge.entryA.coord,
      labRedGreenMerge.entryA.dir,
      'Red Science -> Labs Half-Belt (Lane 0)',
      'Return Red Science straight up the corridor onto Lane 0 of the Labs combined belt.'
    );
    if (!redToLabs.ok) {
      return { ok: false, plan: null, blockedReason: 'Could not route Red Science to Labs.' };
    }

    phases.push({
      id: 'science_red_wing',
      title: 'Automate Red Science & Shared Gear Bay',
      summary:
        'Build the shared extendable Iron Gear bay across the corridor and 10 mirrored Red Science assemblers feeding Lane 0 of the Labs.',
      actions: [
        ...mergerActions.splice(0, mergerActions.length),
        ...gearActions,
        ...stampBeltMachinesFirstThenBuildings(rInst),
        ...rPowBridge,
        ...redCopperTap.actions,
        ...gearToRedActions,
        ...(redToLabs.action ? [redToLabs.action] : []),
      ],
    });
  } else if (gearActions.length > 0 && feederPlaced && gearPlaced) {
    // Green-only scope with newly built Gear bay feeding Belt/Inserter directly
    const feederGearPort = getPort(feederPlaced.instance, 'shared_in_1');
    const gearToFeeder = routeBayOutputToTarget(
      gearPlaced,
      'out_0',
      { gx: feederGearPort.gx, gz: feederGearPort.gz },
      feederGearPort.dir,
      'Shared Gears -> Belt & Inserter Bay',
      'Deliver Iron Gears straight across the corridor into the paired Belt & Inserter bay.'
    );
    if (!gearToFeeder.ok) {
      return { ok: false, plan: null, blockedReason: 'Could not route Gears to Belt & Inserter bay.' };
    }
    if (gearToFeeder.action) gearActions.push(gearToFeeder.action);
  }

  // 3. Green Science Bay + Paired Belt/Inserter + 3:2 Direct-Insertion Circuits (if in scope)
  if (greenPlaced && greenInputMerge) {
    const greenPhaseActions: ScienceTutorialAction[] = [...mergerActions];
    if (!redPlaced && gearActions.length > 0) {
      greenPhaseActions.push(...gearActions);
    }

    // Route all short intra-corridor Green wing belts BEFORE external Starter plate taps
    // so long iron/copper/gear tap belts cannot box in the slim corridor lanes on green_only runs.
    const greenToLabs = routeBayOutputToTarget(
      greenPlaced,
      'out_0',
      labRedGreenMerge.entryB.coord,
      labRedGreenMerge.entryB.dir,
      'Green Science -> Labs Half-Belt (Lane 1)',
      'Return Green Science straight up the slim corridor onto Lane 1 of the Labs combined belt.'
    );
    if (!greenToLabs.ok) {
      return { ok: false, plan: null, blockedReason: 'Could not route Green Science to Labs.' };
    }

    let circuitToFeederAction: PlannedBeltDrag | null = null;
    if (circuitPlaced && feederPlaced) {
      const fCircPort = getPort(feederPlaced.instance, 'unique_b_in');
      const cToF = routeBayOutputToTarget(
        circuitPlaced,
        'out_0',
        { gx: fCircPort.gx, gz: fCircPort.gz },
        fCircPort.dir,
        '3:2 Circuits -> Inserter Row',
        'Short corridor return feeding Electronic Circuits right up into the Inserter row.'
      );
      if (!cToF.ok) {
        return { ok: false, plan: null, blockedReason: 'Could not route Electronic Circuits to Inserter bay.' };
      }
      circuitToFeederAction = cToF.action;
    }

    let beltToGreenAction: PlannedBeltDrag | null = null;
    let insToGreenAction: PlannedBeltDrag | null = null;
    if (feederPlaced) {
      const beltToGreen = routeBayOutputToTarget(
        feederPlaced,
        'out_a',
        greenInputMerge.entryA.coord,
        greenInputMerge.entryA.dir,
        'Transport Belts -> Green Science Half-Belt (Lane 0)',
        'Route Transport Belts right up the corridor onto Lane 0 of Green Science.'
      );
      const insToGreen = routeBayOutputToTarget(
        feederPlaced,
        'out_b',
        greenInputMerge.entryB.coord,
        greenInputMerge.entryB.dir,
        'Inserters -> Green Science Half-Belt (Lane 1)',
        'Route Inserters right up the corridor onto Lane 1 of Green Science.'
      );
      if (!beltToGreen.ok || !insToGreen.ok) {
        return { ok: false, plan: null, blockedReason: 'Could not route Belts/Inserters to Green Science bay.' };
      }
      beltToGreenAction = beltToGreen.action;
      insToGreenAction = insToGreen.action;
    }

    if (circuitPlaced) {
      const cInst = circuitPlaced.instance;
      const cPow = getPort(cInst, 'power_in');
      const cPowBridge = planPowerLink(
        engine,
        powerNodes,
        { gx: cPow.gx, gz: cPow.gz },
        reserved,
        '3:2 Circuit Bay Pole',
        poleBudget
      );
      appendStampPowerNodes(powerNodes, cInst);

      const cCopperPort = getPort(cInst, 'prod_in_0');
      const cIronPort = getPort(cInst, 'cons_in_0');
      const cCopperTap = buildPlateSplitterTapAndBeltActions(
        engine,
        'copper_plate',
        'Copper plate',
        cCopperPort,
        reserved,
        powerNodes,
        tappedSources,
        zoneMap.runwayLogisticsAvoid,
        poleBudget
      );
      const cIronTap = buildPlateSplitterTapAndBeltActions(
        engine,
        'iron_plate',
        'Iron plate',
        cIronPort,
        reserved,
        powerNodes,
        tappedSources,
        zoneMap.runwayLogisticsAvoid,
        poleBudget
      );
      if (!cCopperTap.ok || !cIronTap.ok) {
        return { ok: false, plan: null, blockedReason: 'Could not route Copper/Iron to 3:2 Circuit bay.' };
      }
      greenPhaseActions.push(
        ...stampBeltMachinesFirstThenBuildings(cInst),
        ...cPowBridge,
        ...cCopperTap.actions,
        ...cIronTap.actions
      );
    }

    if (feederPlaced) {
      const fInst = feederPlaced.instance;
      const fPow = getPort(fInst, 'power_in');
      const fPowBridge = planPowerLink(
        engine,
        powerNodes,
        { gx: fPow.gx, gz: fPow.gz },
        reserved,
        'Belt & Inserter Bay Pole',
        poleBudget
      );
      appendStampPowerNodes(powerNodes, fInst);

      const fIronPort = getPort(fInst, 'shared_in_0');
      const fIronTap = buildPlateSplitterTapAndBeltActions(
        engine,
        'iron_plate',
        'Iron plate',
        fIronPort,
        reserved,
        powerNodes,
        tappedSources,
        zoneMap.runwayLogisticsAvoid,
        poleBudget
      );
      if (!fIronTap.ok) {
        return { ok: false, plan: null, blockedReason: 'Could not route Iron plates to Belt & Inserter bay.' };
      }

      const adoptedGearTapActions: ScienceTutorialAction[] = [];
      if (!gearPlaced) {
        const fGearPort = getPort(fInst, 'shared_in_1');
        const fGearTap = buildPlateSplitterTapAndBeltActions(
          engine,
          'iron_gear_wheel',
          'Iron gear wheel',
          fGearPort,
          reserved,
          powerNodes,
          tappedSources,
          zoneMap.runwayLogisticsAvoid,
          poleBudget
        );
        if (!fGearTap.ok) {
          return {
            ok: false,
            plan: null,
            blockedReason: 'Could not tap existing Iron gear wheel belt for Belt & Inserter bay.',
          };
        }
        adoptedGearTapActions.push(...fGearTap.actions);
      }

      if (circuitToFeederAction) {
        greenPhaseActions.push(circuitToFeederAction);
      }

      greenPhaseActions.push(
        ...stampBeltMachinesFirstThenBuildings(fInst),
        ...fPowBridge,
        ...fIronTap.actions,
        ...adoptedGearTapActions,
        ...(beltToGreenAction ? [beltToGreenAction] : []),
        ...(insToGreenAction ? [insToGreenAction] : [])
      );
    }

    const gInst = greenPlaced.instance;
    const gPow = getPort(gInst, 'power_in');
    const gPowBridge = planPowerLink(
      engine,
      powerNodes,
      { gx: gPow.gx, gz: gPow.gz },
      reserved,
      'Green Science Bay Pole',
      poleBudget
    );
    appendStampPowerNodes(powerNodes, gInst);

    greenPhaseActions.push(
      ...stampBeltMachinesFirstThenBuildings(gInst),
      ...gPowBridge,
      ...(greenToLabs.action ? [greenToLabs.action] : [])
    );

    const requiredPacks: CapytorioItemId[] =
      scope === 'green_only'
        ? ['logistic_science_pack']
        : ['automation_science_pack', 'logistic_science_pack'];

    greenPhaseActions.push({
      kind: 'verify_science_labs',
      label:
        scope === 'green_only'
          ? 'Verify Green Science buffered in Labs'
          : 'Verify Red & Green Science buffered in Labs',
      stage: 'red_green',
      requiredPacks,
      labAnchors: labCoords,
      thought:
        'Your dual-sided corridor spine is live—all rows stay flush-aligned, short-belted, clear of ore patches, and infinitely expandable outward!',
    });

    phases.push({
      id: 'science_green_wing',
      title: 'Automate 3:2 Circuits, Belt/Inserter & Green Science',
      summary:
        'Build flush-aligned 3:2 Circuits, paired Belt/Inserter, and 12 Green Science assemblers along the corridor merging onto Lane 1 of the Labs belt.',
      actions: greenPhaseActions,
    });
  } else if (scope === 'red_only') {
    phases[phases.length - 1].actions.push({
      kind: 'verify_science_labs',
      label: 'Verify Red Science buffered in Labs',
      stage: 'red_green',
      requiredPacks: ['automation_science_pack'],
      labAnchors: labCoords,
      thought: 'Red Science is flowing cleanly into your 8-pack-ready Lab array!',
    });
  }

  // Only append Military tech gate when running full multi-stage pipeline (`red_and_green`)
  if (scope === 'red_and_green') {
    phases.push({
      id: 'science_military_gate',
      title: 'Unlock Military Science Techs',
      summary:
        'Research Stone Wall, Military, Steel Processing, and Military 2 at your own pace before building the Military wing.',
      actions: [
        {
          kind: 'await_military_tech',
          label: 'Awaiting Military 2 unlock to build Military Science wing',
          requiredTechs: MILITARY_SCIENCE_PREREQ_TECHS,
          thought:
            'Steel, Walls, Grenades, and Piercing Rounds require Military 2. Choose your own research in Tech (T), or click Queue Prereqs to auto-step through them.',
        },
      ],
    });
  }

  return {
    ok: true,
    plan: {
      stage: 'red_green_labs',
      phases,
      labAnchors: labCoords,
      labStampBounds,
      labMilitaryPort,
      labBluePort,
      powerNodes,
      targetRatesPerMin: computeScienceTargetRates(),
    },
    blockedReason: null,
    spinePlan,
    corridorPeakTracks: corridorRes.peakTracksUsed,
    corridorReusedTracks: corridorRes.reusedTrackCount,
  };
}
