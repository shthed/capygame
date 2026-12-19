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
  ensureAndExtendMainBus,
  planCorridorBusTapOff,
  planCorridorHalfBeltMerge,
  planCorridorMainBusTrunk,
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
  buildSameSideCorridorAvoidTiles,
  getMainBusLaneTForItem,
  getSpineCorridorLayout,
  planDualSidedSpineLayout,
  reserveCorridorExpansionAndSetbackLanes,
  reserveCorridorFluidChase,
  spineLocalToWorld,
  worldToSpineLocal,
  type FactorySpinePlan,
  type PlacedSpineBay,
  type SpineSegment,
} from './CapytorioTutorialSpinePlanner';
import {
  createFactoryLibraryContext,
  resolveOrExpandLabArray,
  resolveOrExpandSupply,
  type FactoryLibraryContext,
  type LabArrayResolutionResult,
  type SupplyResolutionResult,
} from './CapytorioFactoryLibrary';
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
  releasePortCorridor,
  reservePortCorridor,
  reserveStampPortAprons,
  SCIENCE_LAB_TARGET_COUNT,
  stampBeltMachinesFirstThenBuildings,
  type ScienceTutorialAction,
  type ScienceTutorialPhase,
  type ScienceTutorialPlanResult,
} from './CapytorioTutorialSciencePlanner';
import {
  attachSpineBehindModuleRunways,
  registerStampZone,
} from './CapytorioTutorialZonePlanner';

export type Stage1ScienceScope = 'red_only' | 'green_only' | 'red_and_green';

export interface SpineStage1PlanResult extends ScienceTutorialPlanResult {
  spinePlan?: FactorySpinePlan;
  corridorPeakTracks?: number;
  corridorReusedTracks?: number;
}

interface Stage1LibraryResolution {
  bays: SynthesizedBayPlan[];
  dagEdges: ReturnType<typeof analyzeDagLayoutAffinities>['edges'];
  labRes: LabArrayResolutionResult;
  gearRes: SupplyResolutionResult | null;
  circuitRes: SupplyResolutionResult | null;
  beltRes: SupplyResolutionResult | null;
  inserterRes: SupplyResolutionResult | null;
}

function buildStage1BaysForScope(
  engine: CapytorioFactoryEngine,
  scope: Stage1ScienceScope,
  libCtx: FactoryLibraryContext
): Stage1LibraryResolution {
  const policy = libCtx.policy;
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
  // 1. Resolve Research Lab Array (Adopt -> Expand In-Place -> Synthesize New Bay)
  const labRes = resolveOrExpandLabArray(engine, SCIENCE_LAB_TARGET_COUNT, libCtx);
  if (labRes.strategy === 'synthesize_new_bay') {
    bays.push(labRes.synthesizedBay ?? synthesizeLabArrayBay(SCIENCE_LAB_TARGET_COUNT, policy));
  }

  // 2. Check live non-mall Red & Green Science spine bays (ignore chest-fed Starter Mall)
  const liveRedBusCount = libCtx.supply.items.get('automation_science_pack')?.busProducerMachineCount ?? 0;
  const liveGreenBusCount = libCtx.supply.items.get('logistic_science_pack')?.busProducerMachineCount ?? 0;
  const needRed = (scope === 'red_only' || scope === 'red_and_green') && liveRedBusCount < 4;
  const needGreen = (scope === 'green_only' || scope === 'red_and_green') && liveGreenBusCount < 4;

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

  let circuitRes: SupplyResolutionResult | null = null;
  let beltRes: SupplyResolutionResult | null = null;
  let inserterRes: SupplyResolutionResult | null = null;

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

    beltRes = resolveOrExpandSupply(
      engine,
      {
        itemId: 'transport_belt',
        recipeId: 'transport_belt',
        targetRatePerSec: 1.0,
        minMachineCount: 1,
        allowMallAdoption: false,
        placeOnSpine: false,
      },
      libCtx
    );
    inserterRes = resolveOrExpandSupply(
      engine,
      {
        itemId: 'inserter',
        recipeId: 'inserter',
        targetRatePerSec: 1.0,
        minMachineCount: 1,
        allowMallAdoption: false,
        placeOnSpine: false,
      },
      libCtx
    );
    const needPairedFeeder =
      beltRes.strategy === 'synthesize_new_bay' || inserterRes.strategy === 'synthesize_new_bay';
    if (needPairedFeeder) {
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

      circuitRes = resolveOrExpandSupply(
        engine,
        {
          itemId: 'electronic_circuit',
          recipeId: 'electronic_circuit',
          targetRatePerSec: 2.0,
          minMachineCount: 2,
          allowMallAdoption: false,
          sharedSupplier: true,
          placeOnSpine: false,
        },
        libCtx
      );
      if (circuitRes.strategy === 'synthesize_new_bay') {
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
    }
  }

  let gearRes: SupplyResolutionResult | null = null;
  const needPairedFeeder = Boolean(
    needGreen &&
      beltRes &&
      inserterRes &&
      (beltRes.strategy === 'synthesize_new_bay' || inserterRes.strategy === 'synthesize_new_bay')
  );
  if (needRed || needPairedFeeder) {
    gearRes = resolveOrExpandSupply(
      engine,
      {
        itemId: 'iron_gear_wheel',
        recipeId: 'iron_gear_wheel',
        targetRatePerSec: needRed && needPairedFeeder ? 4.0 : 2.0,
        minMachineCount: 4,
        allowMallAdoption: false,
        sharedSupplier: true,
        placeOnSpine: false,
      },
      libCtx
    );
    if (gearRes.strategy === 'synthesize_new_bay') {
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
  }

  return { bays, dagEdges: affinities.edges, labRes, gearRes, circuitRes, beltRes, inserterRes };
}

function routeVerifiedBelt(
  engine: CapytorioFactoryEngine,
  startTile: GridCoord,
  goalTile: GridCoord,
  goalDir: CapytorioDirection,
  reserved: Set<string>,
  avoidTiles: ReadonlySet<string>,
  label: string,
  thought: string,
  hardAvoidTiles?: ReadonlySet<string>,
  longitudinalAvoidDir?: CapytorioDirection
): { ok: boolean; action: PlannedBeltDrag | null } {
  if (startTile.gx === goalTile.gx && startTile.gz === goalTile.gz) {
    return { ok: true, action: null };
  }
  if (hardAvoidTiles && hardAvoidTiles.size > 0) {
    const startKey = tileKey(startTile.gx, startTile.gz);
    const goalKey = tileKey(goalTile.gx, goalTile.gz);
    const tryRes = new Set<string>(reserved);
    for (const hk of hardAvoidTiles) {
      if (hk !== startKey && hk !== goalKey) tryRes.add(hk);
    }
    const strictDrag = buildBeltDragAction(
      engine,
      startTile,
      goalTile,
      goalDir,
      tryRes,
      label,
      thought,
      true,
      avoidTiles,
      true,
      longitudinalAvoidDir
    );
    if (strictDrag) {
      for (const k of tryRes) {
        if (!hardAvoidTiles.has(k) || reserved.has(k)) {
          reserved.add(k);
        }
      }
      return { ok: true, action: strictDrag };
    }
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
    avoidTiles,
    true,
    longitudinalAvoidDir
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

  const libCtx = createFactoryLibraryContext(engine, {
    searchCenter,
    feederTargets: [readiness.factoryCenter],
    corridorWidth: DEFAULT_SPINE_CORRIDOR_WIDTH,
  });
  const zoneMap = libCtx.supply.zoneMap;
  const rootSegment = libCtx.rootSegment;
  if (!rootSegment) {
    return {
      ok: false,
      plan: null,
      blockedReason: 'No unobstructed dual-sided spine anchor available on this seed.',
    };
  }

  const { bays, dagEdges, labRes, gearRes, circuitRes, beltRes, inserterRes } =
    buildStage1BaysForScope(engine, scope, libCtx);
  const hasInPlaceExpansions =
    (labRes.strategy === 'expand_in_place' && labRes.expansionStamps.length > 0) ||
    (gearRes?.strategy === 'expand_in_place' && gearRes.expansionStamps.length > 0) ||
    (circuitRes?.strategy === 'expand_in_place' && circuitRes.expansionStamps.length > 0) ||
    (beltRes?.strategy === 'expand_in_place' && beltRes.expansionStamps.length > 0) ||
    (inserterRes?.strategy === 'expand_in_place' && inserterRes.expansionStamps.length > 0);

  // If everything requested is already live on the map, return an immediate verification plan!
  if (bays.length === 0 && !hasInPlaceExpansions) {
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

  // Place all newly synthesized bays along the seed-adaptive dual-sided spine (with skew/bend/relocate & ore protection)
  const spinePlan: FactorySpinePlan =
    bays.length > 0
      ? planDualSidedSpineLayout(
          engine,
          bays,
          dagEdges,
          rootSegment,
          zoneMap,
          libCtx.reservedTiles
        )
      : {
          segments: [rootSegment],
          bays: [],
          reservedTiles: new Set<string>(libCtx.reservedTiles),
          totalWeightedProximityScore: 0,
          obstacleAdaptationStats: {
            skewedBays: 0,
            bentSegments: 0,
            relocatedSegments: 0,
          },
        };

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

  const emitExpansionStamps = (
    stamps: readonly InstantiatedTutorialStamp[],
    poleLabel: string
  ): ScienceTutorialAction[] => {
    const out: ScienceTutorialAction[] = [];
    for (let si = 0; si < stamps.length; si++) {
      const st = stamps[si];
      for (let gx = st.bounds.gx; gx < st.bounds.gx + st.bounds.width; gx++) {
        for (let gz = st.bounds.gz; gz < st.bounds.gz + st.bounds.height; gz++) {
          reserved.add(tileKey(gx, gz));
        }
      }
      reserveStampPortAprons(reserved, st);
      const powPort = st.ports.find((p) => p.kind === 'power') ?? null;
      if (powPort) {
        out.push(
          ...planPowerLink(
            engine,
            powerNodes,
            { gx: powPort.gx, gz: powPort.gz },
            reserved,
            poleLabel,
            poleBudget
          )
        );
      }
      appendStampPowerNodes(powerNodes, st);
      out.push(...stampBeltMachinesFirstThenBuildings(st));
    }
    return out;
  };

  if (libCtx.landfillTiles && libCtx.landfillTiles.length > 0) {
    spinePlan.landfillTiles = libCtx.landfillTiles;
  }

  const phase0Actions: ScienceTutorialAction[] = [
    {
      kind: 'adopt_existing',
      label: 'Choose open ground for Science & Labs',
      targetTile: { gx: rootSegment.originGx, gz: rootSegment.originGz },
      thought:
        'Pick open ground clear of ore patches and the starter factory so every science line has room to grow.',
    },
  ];
  if (libCtx.landfillTiles && libCtx.landfillTiles.length > 0) {
    phase0Actions.push({
      kind: 'pave_tiles',
      label: `Fill ${libCtx.landfillTiles.length} water tiles with Landfill`,
      tileId: 'landfill',
      tiles: libCtx.landfillTiles,
      thought:
        'Fill small water pockets so the science lines fit cleanly while leaving shorelines open for pumps.',
    });
  }
  const virtualDryTiles: ReadonlySet<string> | undefined =
    libCtx.landfillTiles && libCtx.landfillTiles.length > 0
      ? new Set(libCtx.landfillTiles.map((t) => tileKey(t.gx, t.gz)))
      : undefined;

  phases.push({
    id: 'science_adopt_starter',
    title: 'Survey Starter Factory & Plan Science Layout',
    summary:
      'Bring Iron and Copper plates from your starter smelters to feed your Research Labs and science lines.',
    actions: phase0Actions,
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

  let labPowerPortToBridge: ResolvedStampPort | null = null;
  if (labPlaced) {
    const labInst = labPlaced.instance;
    labStampBounds = labInst.bounds;
    labCoords = labInst.machines
      .filter((m) => m.machineType === 'lab')
      .map((m) => ({ gx: m.gx, gz: m.gz }));
    labRedGreenPort = getPort(labInst, 'red_green_in');
    labMilitaryPort = getPort(labInst, 'military_in');
    labBluePort = getPort(labInst, 'blue_in');
    labPowerPortToBridge = getPort(labInst, 'power_in');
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

  // Protect the Labs' future Military & Blue Science intake corridors throughout Stage 1
  // so Red/Green/plate tap belts never wall off Stage 2 Military or Stage 3 Blue Lab entry!
  if (labMilitaryPort) {
    reservePortCorridor(reserved, labMilitaryPort, 5);
  }
  if (labBluePort) {
    reservePortCorridor(reserved, labBluePort, 5);
  }

  // Plan crisp Half-Belt T-Mergers in the corridor tap margin for Labs, Red Science, and Green Science
  const halfBeltMerges: CorridorHalfBeltMergePlan[] = [];
  const labSeg = labPlaced ? segById.get(labPlaced.segmentId)! : rootSegment;
  const labSide = labPlaced ? labPlaced.side : 'A';
  let labRedGreenMerge: CorridorHalfBeltMergePlan;
  const missingLabMergeMachines: PlannedMachineBuild[] = [];

  if (labPlaced) {
    labRedGreenMerge = planCorridorHalfBeltMerge(
      labSeg,
      labSide,
      { gx: labRedGreenPort.gx, gz: labRedGreenPort.gz },
      'automation_science_pack',
      'logistic_science_pack'
    );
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
  } else {
    // Adopted existing live Labs: detectLabArrayPortsFromEngine walks upstream along the Lab belt
    // all the way to the T-merger center tile if Red Science already placed one. Check whether
    // `labRedGreenPort` itself already has perpendicular T-merger entry belts before stepping upstream!
    const pDir = labRedGreenPort.dir;
    const leftSideDir = ((pDir + 3) & 3) as CapytorioDirection;
    const rightSideDir = ((pDir + 1) & 3) as CapytorioDirection;
    const leftFeedDir = rightSideDir;
    const rightFeedDir = leftSideDir;
    const portLeftM = engine.getMachineAt(
      labRedGreenPort.gx + CAPYTORIO_DIR_DX[leftSideDir],
      labRedGreenPort.gz + CAPYTORIO_DIR_DZ[leftSideDir]
    );
    const portRightM = engine.getMachineAt(
      labRedGreenPort.gx + CAPYTORIO_DIR_DX[rightSideDir],
      labRedGreenPort.gz + CAPYTORIO_DIR_DZ[rightSideDir]
    );
    const portIsAlreadyMergerCenter =
      (portLeftM?.type === 'belt' && portLeftM.dir === leftFeedDir) ||
      (portRightM?.type === 'belt' && portRightM.dir === rightFeedDir);

    const centerCoord: GridCoord = portIsAlreadyMergerCenter
      ? { gx: labRedGreenPort.gx, gz: labRedGreenPort.gz }
      : {
          gx: labRedGreenPort.gx - CAPYTORIO_DIR_DX[pDir],
          gz: labRedGreenPort.gz - CAPYTORIO_DIR_DZ[pDir],
        };
    const leftCoord: GridCoord = {
      gx: centerCoord.gx + CAPYTORIO_DIR_DX[leftSideDir],
      gz: centerCoord.gz + CAPYTORIO_DIR_DZ[leftSideDir],
    };
    const rightCoord: GridCoord = {
      gx: centerCoord.gx + CAPYTORIO_DIR_DX[rightSideDir],
      gz: centerCoord.gz + CAPYTORIO_DIR_DZ[rightSideDir],
    };

    // Check which side already has an incoming feeder belt (inline OR 90-degree corridor side-load!)
    // so Green targets the free branch cleanly.
    const hasUpstreamBelt = (c: GridCoord, feedDir: CapytorioDirection): boolean => {
      const m = engine.getMachineAt(c.gx, c.gz);
      if (m && m.beltItems.some((bi) => bi.item === 'automation_science_pack')) return true;
      // Check inline behind + both perpendicular side-load directions feeding INTO `c`
      for (const offset of [0, 1, 3]) {
        const inDir = ((feedDir + offset) & 3) as CapytorioDirection;
        const nb = engine.getMachineAt(
          c.gx - CAPYTORIO_DIR_DX[inDir],
          c.gz - CAPYTORIO_DIR_DZ[inDir]
        );
        if (
          nb &&
          (nb.type === 'belt' || nb.type === 'tunnel' || nb.type === 'splitter') &&
          nb.dir === inDir
        ) {
          return true;
        }
      }
      return false;
    };
    const leftBusy = hasUpstreamBelt(leftCoord, leftFeedDir);
    const rightBusy = hasUpstreamBelt(rightCoord, rightFeedDir);

    const aCoord = leftBusy || !rightBusy ? leftCoord : rightCoord;
    const aDir = leftBusy || !rightBusy ? leftFeedDir : rightFeedDir;
    const bCoord = leftBusy || !rightBusy ? rightCoord : leftCoord;
    const bDir = leftBusy || !rightBusy ? rightFeedDir : leftFeedDir;

    const candidateMachines: PlannedMachineBuild[] = [
      {
        kind: 'place_machine',
        label: 'Red Science Merge Entry',
        machineType: 'belt',
        toolId: 'transport_belt',
        gx: aCoord.gx,
        gz: aCoord.gz,
        dir: aDir,
      },
      {
        kind: 'place_machine',
        label: 'Green Science Merge Entry',
        machineType: 'belt',
        toolId: 'transport_belt',
        gx: bCoord.gx,
        gz: bCoord.gz,
        dir: bDir,
      },
      {
        kind: 'place_machine',
        label: 'Red & Green Science Belt Merge',
        machineType: 'belt',
        toolId: 'transport_belt',
        gx: centerCoord.gx,
        gz: centerCoord.gz,
        dir: pDir,
      },
    ];

    let allFitOrAdopted = true;
    for (let i = 0; i < candidateMachines.length; i++) {
      const m = candidateMachines[i];
      const existing = engine.getMachineAt(m.gx, m.gz);
      if (existing && existing.type === 'belt' && existing.dir === m.dir) {
        continue;
      }
      if (!engine.canFootprintFit(m.gx, m.gz, 1, 1, undefined, false, false)) {
        allFitOrAdopted = false;
        break;
      }
      missingLabMergeMachines.push(m);
    }

    if (allFitOrAdopted) {
      const centerLocal = worldToSpineLocal(labSeg, centerCoord.gx, centerCoord.gz);
      const aLocal = worldToSpineLocal(labSeg, aCoord.gx, aCoord.gz);
      const bLocal = worldToSpineLocal(labSeg, bCoord.gx, bCoord.gz);
      labRedGreenMerge = {
        mergeS: centerLocal.s,
        mergeT: centerLocal.t,
        mergeWorld: centerCoord,
        mergeDir: pDir,
        entryA: { coord: aCoord, side: labSide, s: aLocal.s, t: aLocal.t, dir: aDir, targetTileOccupied: true },
        itemA: 'automation_science_pack',
        entryB: { coord: bCoord, side: labSide, s: bLocal.s, t: bLocal.t, dir: bDir, targetTileOccupied: true },
        itemB: 'logistic_science_pack',
        machines: missingLabMergeMachines,
      };
    } else {
      // Fallback for custom/legacy Lab layouts: route Green directly into the live Lab belt port
      missingLabMergeMachines.length = 0;
      const pLocal = worldToSpineLocal(labSeg, labRedGreenPort.gx, labRedGreenPort.gz);
      const portEp: CorridorEndpoint = {
        coord: { gx: labRedGreenPort.gx, gz: labRedGreenPort.gz },
        side: labSide,
        s: pLocal.s,
        t: pLocal.t,
        dir: pDir,
      };
      labRedGreenMerge = {
        mergeS: pLocal.s,
        mergeT: pLocal.t,
        mergeWorld: { gx: labRedGreenPort.gx, gz: labRedGreenPort.gz },
        mergeDir: pDir,
        entryA: portEp,
        itemA: 'automation_science_pack',
        entryB: portEp,
        itemB: 'logistic_science_pack',
        machines: [],
      };
    }
  }
  halfBeltMerges.push({ ...labRedGreenMerge, machines: missingLabMergeMachines });

  const pickSafeMergeInset = (placed: PlacedSpineBay, seg: SpineSegment): number => {
    if (placed.side !== 'B' || seg.corridorWidth < 12) return 1;
    // On branch segments (no Main Bus on t=1..2), inset=1 keeps entryB clear of out_0 exit tile!
    if (placed.segmentId !== rootSegment.id) return 1;
    // On root Side B, check whether inset=0 collides with out_0's immediate exit tile (dual-row bays)
    const outP = getPort(placed.instance, 'out_0');
    const inP = getPort(placed.instance, 'in_0');
    const outS: GridCoord = {
      gx: outP.gx + CAPYTORIO_DIR_DX[outP.dir],
      gz: outP.gz + CAPYTORIO_DIR_DZ[outP.dir],
    };
    const inLocal = worldToSpineLocal(seg, inP.gx, inP.gz);
    const outSLocal = worldToSpineLocal(seg, outS.gx, outS.gz);
    if (outSLocal.t === 0 && Math.abs(outSLocal.s - inLocal.s) <= 1) {
      return seg.corridorWidth >= 28 ? 1 : seg.corridorWidth >= 14 ? 3 : 1;
    }
    return 0;
  };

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
      pickSafeMergeInset(redPlaced, redSeg)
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
      pickSafeMergeInset(greenPlaced, greenSeg)
    );
    for (let i = 0; i < greenInputMerge.machines.length; i++) {
      const m = greenInputMerge.machines[i];
      if (!engine.canFootprintFit(m.gx, m.gz, 1, 1, undefined, false, false)) {
        return { ok: false, plan: null, blockedReason: 'Green Science half-belt merger tile blocked.' };
      }
    }
    halfBeltMerges.push(greenInputMerge);
  }

  // Reserve all half-belt T-merger machine tiles (keep outer neighbor tiles free for routing,
  // while guarding labRedGreenMerge approach tiles during pole placement).
  for (let i = 0; i < halfBeltMerges.length; i++) {
    const hm = halfBeltMerges[i];
    for (let j = 0; j < hm.machines.length; j++) {
      reserved.add(tileKey(hm.machines[j].gx, hm.machines[j].gz));
    }
  }
  const labEntryAGuard: GridCoord[] = [];
  const labEntryBGuard: GridCoord[] = [];
  const redEntryAGuard: GridCoord[] = [];
  const redEntryBGuard: GridCoord[] = [];
  const greenEntryAGuard: GridCoord[] = [];
  const greenEntryBGuard: GridCoord[] = [];
  const earlyMergePairs: Array<readonly [CorridorEndpoint, GridCoord[]]> = [
    [labRedGreenMerge.entryA, labEntryAGuard],
    [labRedGreenMerge.entryB, labEntryBGuard],
  ];
  if (redInputMerge) {
    earlyMergePairs.push(
      [redInputMerge.entryA, redEntryAGuard],
      [redInputMerge.entryB, redEntryBGuard]
    );
  }
  if (greenInputMerge) {
    earlyMergePairs.push(
      [greenInputMerge.entryA, greenEntryAGuard],
      [greenInputMerge.entryB, greenEntryBGuard]
    );
  }
  for (const [ep, bucket] of earlyMergePairs) {
    const pre: GridCoord = {
      gx: ep.coord.gx - CAPYTORIO_DIR_DX[ep.dir],
      gz: ep.coord.gz - CAPYTORIO_DIR_DZ[ep.dir],
    };
    const pk = tileKey(pre.gx, pre.gz);
    if (!reserved.has(pk)) {
      reserved.add(pk);
      bucket.push(pre);
    }
  }
  // When Red/Green Science uses an insetFromEdge=1 T-merger on `in_0`, `out_0 + dir` has 3 sides
  // walled by the bay + merger — guard its 1-tile escape step away from `in_0` until routing runs!
  const guardBayOutEscape = (bay: PlacedSpineBay | null): GridCoord[] => {
    if (!bay) return [];
    const outP = getPort(bay.instance, 'out_0');
    const inP = getPort(bay.instance, 'in_0');
    const outS: GridCoord = {
      gx: outP.gx + CAPYTORIO_DIR_DX[outP.dir],
      gz: outP.gz + CAPYTORIO_DIR_DZ[outP.dir],
    };
    const awayDx = Math.sign(outP.gx - inP.gx);
    const awayDz = Math.sign(outP.gz - inP.gz);
    const guarded: GridCoord[] = [];
    const candidates: GridCoord[] = [
      outS,
      {
        gx: outS.gx + CAPYTORIO_DIR_DX[outP.dir],
        gz: outS.gz + CAPYTORIO_DIR_DZ[outP.dir],
      },
      { gx: outS.gx + awayDx, gz: outS.gz + awayDz },
      { gx: outS.gx + awayDx * 2, gz: outS.gz + awayDz * 2 },
    ];
    for (let ci = 0; ci < candidates.length; ci++) {
      const c = candidates[ci];
      const ck = tileKey(c.gx, c.gz);
      if (!reserved.has(ck)) {
        reserved.add(ck);
        guarded.push(c);
      }
    }
    return guarded;
  };
  const redOutEscapeGuard = guardBayOutEscape(redPlaced);
  const greenOutEscapeGuard = guardBayOutEscape(greenPlaced);

  // Compute active corridor extent; keep empty Fluid Chase lanes (`t = 20..23`) in soft-avoid ONLY so
  // longitudinal belts stay out while perpendicular crossings stay on surface with zero empty-grass undergrounds.
  let maxBayS = Math.max(rootSegment.nextSA, rootSegment.nextSB, 16);
  for (let i = 0; i < spinePlan.bays.length; i++) {
    const pb = spinePlan.bays[i];
    if (pb.segmentId === rootSegment.id) {
      const endS = pb.startS + pb.spanS;
      if (endS > maxBayS) maxBayS = endS;
    }
  }
  const busMinS = 0;
  const busMaxS = Math.max(20, maxBayS + 2);

  const corridorAvoidTiles = new Set<string>(zoneMap.runwayLogisticsAvoid);
  const fluidChaseBlocked = new Set<string>();
  const spineLayout = getSpineCorridorLayout(rootSegment.corridorWidth);
  reserveCorridorFluidChase(rootSegment, -16, busMaxS + 48, corridorAvoidTiles);
  reserveCorridorFluidChase(rootSegment, -16, busMaxS + 48, fluidChaseBlocked);
  reserveCorridorExpansionAndSetbackLanes(rootSegment, -4, busMaxS + 6, corridorAvoidTiles);

  // Soft-avoid the entire corridor width for electric pole placement so poles hug bay aprons cleanly
  // instead of landing in bus gaps, setback tracks, or Fluid Chase lanes unless bridging across.
  const poleSoftAvoid = new Set<string>(corridorAvoidTiles);
  for (let s = -4; s <= busMaxS + 6; s++) {
    for (let t = 0; t < rootSegment.corridorWidth; t++) {
      const w = spineLocalToWorld(rootSegment, s, t);
      poleSoftAvoid.add(tileKey(w.gx, w.gz));
    }
  }

  attachSpineBehindModuleRunways(
    engine,
    zoneMap,
    spinePlan.bays.map((pb) => {
      const seg = segById.get(pb.segmentId) ?? rootSegment;
      return {
        bounds: pb.instance.bounds,
        outwardDir: pb.side === 'A' ? seg.sideADir : seg.sideBDir,
      };
    })
  );

  // Now that all Lab intake corridors and half-belt T-mergers are reserved, plan Lab power links
  // so no electric pole can ever land on a Lab T-merger entry or future Military/Blue corridor!
  if (labPlaced && labPowerPortToBridge) {
    const labInst = labPlaced.instance;
    const labPowerBridge = planPowerLink(
      engine,
      powerNodes,
      { gx: labPowerPortToBridge.gx, gz: labPowerPortToBridge.gz },
      reserved,
      'Lab Array Grid Pole',
      poleBudget,
      poleSoftAvoid
    );
    appendStampPowerNodes(powerNodes, labInst);
    phases.push({
      id: 'science_lab_array',
      title: 'Build Expandable Research Lab Array',
      summary:
        'Place 4 powered Labs at the head of the factory with room to expand for all future science packs.',
      actions: [...stampBeltMachinesFirstThenBuildings(labInst), ...labPowerBridge],
    });
  } else if (!labPlaced && labRes.strategy === 'expand_in_place' && labRes.expansionStamps.length > 0) {
    const labExpActions = emitExpansionStamps(labRes.expansionStamps, 'Lab Array Expansion Pole');
    for (let si = 0; si < labRes.expansionStamps.length; si++) {
      const st = labRes.expansionStamps[si];
      for (let mi = 0; mi < st.machines.length; mi++) {
        if (st.machines[mi].machineType === 'lab') {
          labCoords.push({ gx: st.machines[mi].gx, gz: st.machines[mi].gz });
        }
      }
    }
    phases.push({
      id: 'science_lab_array',
      title: `Expand Research Lab Array (+${labRes.addedLabCount} Labs)`,
      summary:
        'Extend the existing Research Lab row along its open runway instead of building a duplicate Lab block.',
      actions: labExpActions,
    });
  }

  // Feed-Once Main Bus Trunks (`iron_plate`, `copper_plate`) on >=12-tile corridors.
  // Reuses and extends existing live bus trunks across sequential Red -> Green -> Military -> Blue runs!
  const useMainBus = rootSegment.corridorWidth >= 12;
  const liveBusLanes = libCtx.inferredSpine.activeBusLanes;
  const mainBusSetupActions: ScienceTutorialAction[] = [];
  const usedBusSplitterKeys = new Set<string>();
  let ironBusReady = false;
  let copperBusReady = false;
  let ironBusRange = { minS: busMinS, maxS: busMaxS };
  let copperBusRange = { minS: busMinS, maxS: busMaxS };

  const tapBeltWithCorridorAvoid = (
    itemId: CapytorioItemId,
    displayName: string,
    destPort: ResolvedStampPort,
    targetReserved: Set<string>,
    targetPowerNodes: typeof powerNodes,
    targetTappedSources: Set<string>,
    targetPoleBudget: typeof poleBudget,
    preferredTapTiles?: readonly GridCoord[],
    allowReleaseInlineApproach: boolean = true
  ): ReturnType<typeof buildPlateSplitterTapAndBeltActions> => {
    let effectiveAvoid: ReadonlySet<string> = corridorAvoidTiles;
    const destLoc = worldToSpineLocal(rootSegment, destPort.gx, destPort.gz);
    const destSide: 'A' | 'B' | null =
      destLoc.t <= spineLayout.sideBSetbackEndT + 1
        ? 'B'
        : destLoc.t >= spineLayout.sideASetbackStartT - 1
          ? 'A'
          : null;
    if (destSide && itemId !== 'iron_plate' && itemId !== 'copper_plate') {
      let sMin = destLoc.s;
      let sMax = destLoc.s;
      let hasSameSideSource = false;
      if (preferredTapTiles && preferredTapTiles.length > 0) {
        for (let i = 0; i < preferredTapTiles.length; i++) {
          const pLoc = worldToSpineLocal(rootSegment, preferredTapTiles[i].gx, preferredTapTiles[i].gz);
          const sameSide =
            (destSide === 'B' && pLoc.t <= spineLayout.sideBSetbackEndT + 1) ||
            (destSide === 'A' && pLoc.t >= spineLayout.sideASetbackStartT - 1);
          if (sameSide) {
            hasSameSideSource = true;
            if (pLoc.s < sMin) sMin = pLoc.s;
            if (pLoc.s > sMax) sMax = pLoc.s;
          }
        }
      } else {
        // Fallback window along the same side when tapping live non-bus intermediates without explicit tap tiles
        hasSameSideSource = true;
        sMin = destLoc.s - 36;
        sMax = destLoc.s + 36;
      }
      if (hasSameSideSource) {
        effectiveAvoid = buildSameSideCorridorAvoidTiles(
          rootSegment,
          corridorAvoidTiles,
          sMin,
          sMax,
          destSide
        );
      }
    }
    return buildPlateSplitterTapAndBeltActions(
      engine,
      itemId,
      displayName,
      destPort,
      targetReserved,
      targetPowerNodes,
      targetTappedSources,
      effectiveAvoid,
      targetPoleBudget,
      preferredTapTiles,
      allowReleaseInlineApproach,
      rootSegment.spineDir,
      zoneMap.behindModuleStrips
    );
  };

  const ensureMainBusLane = (
    itemId: 'iron_plate' | 'copper_plate',
    displayName: string
  ): { ok: boolean; minS: number; maxS: number } => {
    if (!useMainBus) return { ok: false, minS: busMinS, maxS: busMaxS };
    const live = liveBusLanes.get(itemId);
    const desiredMinS = live ? Math.min(busMinS, live.minS) : busMinS;
    const desiredMaxS = live ? Math.max(busMaxS, live.maxS) : busMaxS;

    if (live) {
      const ext = ensureAndExtendMainBus(engine, rootSegment, itemId, live, {
        desiredMaxS,
        reserved,
        usedBusSplitterKeys,
        virtualDryTiles,
      });
      if (ext.extended) {
        mainBusSetupActions.push(...ext.drags);
      }
      return { ok: true, minS: ext.minS, maxS: ext.maxS };
    }

    const tryRes = new Set<string>(reserved);
    const tryPower = [...powerNodes];
    const tryBudget = { ...poleBudget };
    const tryTapped = new Set<string>(tappedSources);

    const trunkRes = planCorridorMainBusTrunk(
      engine,
      rootSegment,
      itemId,
      desiredMinS,
      desiredMaxS,
      tryRes,
      virtualDryTiles
    );
    if (!trunkRes.ok) {
      return { ok: false, minS: desiredMinS, maxS: desiredMaxS };
    }

    const headPort: ResolvedStampPort = {
      id: `main_bus_head_${itemId}`,
      kind: 'belt',
      flow: 'input',
      gx: trunkRes.headEntryTile.gx,
      gz: trunkRes.headEntryTile.gz,
      dir: trunkRes.headEntryDir,
      resourceTag: itemId,
    };
    const feedRes = tapBeltWithCorridorAvoid(
      itemId,
      displayName,
      headPort,
      tryRes,
      tryPower,
      tryTapped,
      tryBudget,
      undefined,
      false
    );
    if (!feedRes.ok) {
      return { ok: false, minS: desiredMinS, maxS: desiredMaxS };
    }

    // Commit Feed-Once Starter feeder + straight Main Bus trunk
    reserved.clear();
    for (const k of tryRes) reserved.add(k);
    powerNodes.length = 0;
    for (let i = 0; i < tryPower.length; i++) powerNodes.push(tryPower[i]);
    Object.assign(poleBudget, tryBudget);
    tappedSources.clear();
    for (const tk of tryTapped) tappedSources.add(tk);
    for (const tk of trunkRes.tunnelTileKeys ?? []) usedBusSplitterKeys.add(`tunnel:${tk}`);

    mainBusSetupActions.push(...feedRes.actions, ...trunkRes.drags);
    return { ok: true, minS: desiredMinS, maxS: desiredMaxS };
  };

  // Pre-reserve BOTH sibling Main Bus trunks AND their 1-tile inline head entry aprons (`busMinS - 1`)
  // before routing any feeder so Iron's feeder cannot walk across Copper's head tile (forcing a clean
  // underground belt hop instead of belt overwrite / plate contamination!).
  const needIronBus = Boolean(gearPlaced || circuitPlaced || feederPlaced);
  const needCopperBus = Boolean(redPlaced || circuitPlaced);
  const preReservedMainBusByItem = new Map<'iron_plate' | 'copper_plate', string[]>();
  if (useMainBus) {
    const preItems: Array<'iron_plate' | 'copper_plate'> = [];
    if (needIronBus && !liveBusLanes.has('iron_plate')) preItems.push('iron_plate');
    if (needCopperBus && !liveBusLanes.has('copper_plate')) preItems.push('copper_plate');
    for (let i = 0; i < preItems.length; i++) {
      const itemId = preItems[i];
      const laneT = getMainBusLaneTForItem(rootSegment, itemId);
      if (laneT === null) continue;
      const added: string[] = [];
      for (let s = busMinS - 1; s <= busMaxS; s++) {
        const w = spineLocalToWorld(rootSegment, s, laneT);
        const k = tileKey(w.gx, w.gz);
        if (!reserved.has(k)) {
          reserved.add(k);
          added.push(k);
        }
      }
      preReservedMainBusByItem.set(itemId, added);
    }
  }
  const releasePreReservedMainBus = (itemId: 'iron_plate' | 'copper_plate'): void => {
    const keys = preReservedMainBusByItem.get(itemId);
    if (!keys) return;
    for (let i = 0; i < keys.length; i++) reserved.delete(keys[i]);
    preReservedMainBusByItem.delete(itemId);
  };

  if (needIronBus) {
    releasePreReservedMainBus('iron_plate');
    const ironInit = ensureMainBusLane('iron_plate', 'Iron plate');
    ironBusReady = ironInit.ok;
    ironBusRange = { minS: ironInit.minS, maxS: ironInit.maxS };
  }
  if (needCopperBus) {
    releasePreReservedMainBus('copper_plate');
    const copperInit = ensureMainBusLane('copper_plate', 'Copper plate');
    copperBusReady = copperInit.ok;
    copperBusRange = { minS: copperInit.minS, maxS: copperInit.maxS };
  }

  const tapPlateFromMainBusOrFallback = (
    itemId: 'iron_plate' | 'copper_plate',
    displayName: string,
    destPort: ResolvedStampPort,
    bayLabel: string,
    _baySegmentId: string
  ): { ok: boolean; actions: ScienceTutorialAction[] } => {
    const busReady = itemId === 'iron_plate' ? ironBusReady : copperBusReady;
    const busRange = itemId === 'iron_plate' ? ironBusRange : copperBusRange;
    if (busReady) {
      const tap = planCorridorBusTapOff(
        engine,
        rootSegment,
        itemId,
        busRange.minS,
        busRange.maxS,
        destPort,
        reserved,
        corridorAvoidTiles,
        fluidChaseBlocked,
        usedBusSplitterKeys,
        bayLabel,
        virtualDryTiles
      );
      if (tap.ok) {
        return { ok: true, actions: tap.actions };
      }
    }
    return tapBeltWithCorridorAvoid(
      itemId,
      displayName,
      destPort,
      reserved,
      powerNodes,
      tappedSources,
      poleBudget
    );
  };

  const makeCorridorStream = (
    id: string,
    itemId: CapytorioItemId,
    prod: PlacedSpineBay,
    outPortId: string,
    targetEp: CorridorEndpoint
  ): CorridorStreamRequest | null => {
    if (prod.segmentId !== rootSegment.id) return null;
    const outPort = getPort(prod.instance, outPortId);
    const exitTile: GridCoord = {
      gx: outPort.gx + CAPYTORIO_DIR_DX[outPort.dir],
      gz: outPort.gz + CAPYTORIO_DIR_DZ[outPort.dir],
    };
    const localExit = worldToSpineLocal(rootSegment, exitTile.gx, exitTile.gz);
    return {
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
    };
  };

  let corridorPeakTracks = 0;
  let corridorReusedTracks = 0;
  const usedCorridorTrackCols = new Set<number>();

  // Pre-reserve Shared Gear 50/50 splitter footprint (when both Gear & Feeder bays exist) BEFORE
  // gIronTap / redToLabs / redCopperTap so no belt or pole can ever block the splitter tiles.
  const gearSplitterGuard: GridCoord[] = [];
  if (gearPlaced && feederPlaced) {
    const gOutPre = getPort(gearPlaced.instance, 'out_0');
    const gExitPre: GridCoord = {
      gx: gOutPre.gx + CAPYTORIO_DIR_DX[gOutPre.dir],
      gz: gOutPre.gz + CAPYTORIO_DIR_DZ[gOutPre.dir],
    };
    const perpPre = ((gOutPre.dir + 1) & 3) as CapytorioDirection;
    const sidePre: GridCoord = {
      gx: gExitPre.gx + CAPYTORIO_DIR_DX[perpPre],
      gz: gExitPre.gz + CAPYTORIO_DIR_DZ[perpPre],
    };
    for (const gc of [gExitPre, sidePre]) {
      const gk = tileKey(gc.gx, gc.gz);
      if (!reserved.has(gk)) {
        reserved.add(gk);
        gearSplitterGuard.push(gc);
      }
    }
  }

  // Place & power all bays + verify every live Main Bus tap and intra-spine belt connection!
  // 1. Shared Iron Gear Bay (Side B across the corridor!) — route Main Bus tap BEFORE power bridge
  const gearBayActions: ScienceTutorialAction[] = [];
  const gearTapActions: ScienceTutorialAction[] = [];
  if (gearPlaced) {
    const gInst = gearPlaced.instance;
    const gIronPort = getPort(gInst, 'in_0');
    const gPowPort = getPort(gInst, 'power_in');
    const gIronTap = tapPlateFromMainBusOrFallback(
      'iron_plate',
      'Iron plate',
      gIronPort,
      'Main Bus Iron -> Shared Gear Bay',
      gearPlaced.segmentId
    );
    if (!gIronTap.ok) {
      releasePortCorridor(reserved, gearSplitterGuard);
      return { ok: false, plan: null, blockedReason: 'Could not route Starter Iron plates to Shared Gear bay.' };
    }
    const gPowBridge = planPowerLink(
      engine,
      powerNodes,
      { gx: gPowPort.gx, gz: gPowPort.gz },
      reserved,
      'Shared Gear Bay Pole',
      poleBudget,
      poleSoftAvoid
    );
    appendStampPowerNodes(powerNodes, gInst);
    gearBayActions.push(...stampBeltMachinesFirstThenBuildings(gInst), ...gPowBridge);
    gearTapActions.push(...gIronTap.actions);
  } else if (gearRes?.strategy === 'expand_in_place' && gearRes.expansionStamps.length > 0) {
    gearBayActions.push(...emitExpansionStamps(gearRes.expansionStamps, 'Shared Gear Expansion Pole'));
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
    const startLoc = worldToSpineLocal(rootSegment, startTile.gx, startTile.gz);
    const goalLoc = worldToSpineLocal(rootSegment, goalTile.gx, goalTile.gz);
    const sameSideGoal =
      (prod.side === 'B' && goalLoc.t <= spineLayout.sideBSetbackEndT) ||
      (prod.side === 'A' && goalLoc.t >= spineLayout.sideASetbackStartT);
    const avoidSet = sameSideGoal
      ? buildSameSideCorridorAvoidTiles(rootSegment, corridorAvoidTiles, startLoc.s, goalLoc.s, prod.side)
      : corridorAvoidTiles;
    return routeVerifiedBelt(
      engine,
      startTile,
      goalTile,
      goalDir,
      reserved,
      avoidSet,
      label,
      thought,
      undefined,
      rootSegment.spineDir
    );
  };

  // Note: buildBeltDragAction(..., allowGoalOccupied = true) automatically routes up to
  // `goal - dir` facing into `goal` without overwriting `goal`, so pass each T-merger's
  // `entry.coord` directly to avoid leaving a 1-tile gap before the merger!

  // 2. Red Science Bay (if in scope)
  if (redPlaced && redInputMerge) {
    const rInst = redPlaced.instance;
    const redOutPort = getPort(rInst, 'out_0');
    const rPowPort = getPort(rInst, 'power_in');

    // 2a. Route Red Science -> Labs FIRST (matching Green Science!) while guarding `redInputMerge`
    // entry tiles — excluding `redPlaced.out_0`'s own exit & 1-step escape tile so `out_0` is never trapped!
    const redOutStartKey = tileKey(
      redOutPort.gx + CAPYTORIO_DIR_DX[redOutPort.dir],
      redOutPort.gz + CAPYTORIO_DIR_DZ[redOutPort.dir]
    );
    const redOutEscapeKey = tileKey(
      redOutPort.gx + CAPYTORIO_DIR_DX[redOutPort.dir] * 2,
      redOutPort.gz + CAPYTORIO_DIR_DZ[redOutPort.dir] * 2
    );
    // Release Red out_0 apron/escape guards FIRST so redMergeApproachGuard cleanly protects
    // both corridor-side and inline approach tiles for `redInputMerge` entryA/entryB!
    releasePortCorridor(reserved, redOutEscapeGuard);
    reserved.delete(redOutStartKey);

    const redMergeApproachGuard: GridCoord[] = [];
    for (const ep of [redInputMerge.entryA, redInputMerge.entryB]) {
      const corridorStepT = ep.t > 1 ? -1 : 1;
      const corridorSide = spineLocalToWorld(rootSegment, ep.s, ep.t + corridorStepT);
      for (const c of [
        corridorSide,
        {
          gx: ep.coord.gx - CAPYTORIO_DIR_DX[ep.dir],
          gz: ep.coord.gz - CAPYTORIO_DIR_DZ[ep.dir],
        },
      ]) {
        const ck = tileKey(c.gx, c.gz);
        if (ck === redOutStartKey || ck === redOutEscapeKey) continue;
        if (!reserved.has(ck)) {
          reserved.add(ck);
          redMergeApproachGuard.push(c);
        }
      }
    }

    // Release Lab entryA guard right before Red -> Labs routing
    releasePortCorridor(reserved, labEntryAGuard);

    const redToLabsActions: ScienceTutorialAction[] = [];
    const redStream =
      labSeg.id === rootSegment.id
        ? makeCorridorStream(
            'stream_red_to_labs',
            'automation_science_pack',
            redPlaced,
            'out_0',
            labRedGreenMerge.entryA
          )
        : null;
    if (redStream) {
      const redCorr = routeSlimCorridorStreams(engine, rootSegment, [redStream], [], reserved, {
        allowedTracks:
          rootSegment.corridorWidth >= 14 ? spineLayout.scienceReturnTracks : undefined,
        virtualDryTiles,
      });
      const redDrags = redCorr.dragsByStreamId.get('stream_red_to_labs');
      if (redDrags && redDrags.length > 0) {
        redToLabsActions.push(...redDrags);
        for (let t = 0; t < redCorr.tracks.length; t++) {
          usedCorridorTrackCols.add(redCorr.tracks[t].trackT);
        }
        corridorReusedTracks += redCorr.reusedTrackCount;
      }
    }
    if (redToLabsActions.length === 0) {
      let redToLabs = routeBayOutputToTarget(
        redPlaced,
        'out_0',
        labRedGreenMerge.entryA.coord,
        labRedGreenMerge.entryA.dir,
        'Red Science -> Research Labs',
        'Deliver Red Science packs directly into the Research Labs.'
      );
      if (!redToLabs.ok && redMergeApproachGuard.length > 0) {
        releasePortCorridor(reserved, redMergeApproachGuard);
        redMergeApproachGuard.length = 0;
        redToLabs = routeBayOutputToTarget(
          redPlaced,
          'out_0',
          labRedGreenMerge.entryA.coord,
          labRedGreenMerge.entryA.dir,
          'Red Science -> Research Labs',
          'Deliver Red Science packs directly into the Research Labs.'
        );
      }
      if (!redToLabs.ok) {
        releasePortCorridor(reserved, redMergeApproachGuard);
        releasePortCorridor(reserved, gearSplitterGuard);
        return { ok: false, plan: null, blockedReason: 'Could not route Red Science to Labs.' };
      }
      if (redToLabs.action) redToLabsActions.push(redToLabs.action);
    }
    releasePortCorridor(reserved, redMergeApproachGuard);
    releasePortCorridor(reserved, redEntryAGuard);

    const redCopperDestPort: ResolvedStampPort = {
      id: 'red_copper_merge_in',
      kind: 'belt',
      flow: 'input',
      gx: redInputMerge.entryA.coord.gx,
      gz: redInputMerge.entryA.coord.gz,
      dir: redInputMerge.entryA.dir,
      resourceTag: 'copper_plate',
    };
    const redCopperTap = tapPlateFromMainBusOrFallback(
      'copper_plate',
      'Copper plate',
      redCopperDestPort,
      'Main Bus Copper -> Red Science Bay',
      redPlaced.segmentId
    );
    if (!redCopperTap.ok) {
      releasePortCorridor(reserved, redEntryBGuard);
      releasePortCorridor(reserved, gearSplitterGuard);
      return { ok: false, plan: null, blockedReason: 'Could not route Copper plates to Red Science bay.' };
    }

    releasePortCorridor(reserved, redEntryBGuard);
    releasePortCorridor(reserved, gearSplitterGuard);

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
        // Place clean 50/50 Gear splitter outside Shared Gear Bay:
        // 1) Try directly at `gExit` if both outputs are clear of reserved Main Bus trunks.
        // 2) On Side B where `gExit` sits at t=0 right against Main Bus Iron (t=1) & Copper (t=2),
        //    hop cleanly underneath the Main Bus first and place the 50/50 splitter in the open corridor!
        const splitDir = gOut.dir;
        let placedSplitter = false;

        const trySplitterAt = (
          anchorTile: GridCoord,
          preBeltActions: ScienceTutorialAction[],
          baseReserved: ReadonlySet<string>
        ): boolean => {
          for (const perpOffset of [1, 3] as const) {
            const perpDir = ((splitDir + perpOffset) & 3) as CapytorioDirection;
            const sideTile: GridCoord = {
              gx: anchorTile.gx + CAPYTORIO_DIR_DX[perpDir],
              gz: anchorTile.gz + CAPYTORIO_DIR_DZ[perpDir],
            };
            const splitterOriginGx = Math.min(anchorTile.gx, sideTile.gx);
            const splitterOriginGz = Math.min(anchorTile.gz, sideTile.gz);
            const sw = splitDir === 0 || splitDir === 2 ? 2 : 1;
            const sh = splitDir === 0 || splitDir === 2 ? 1 : 2;
            const outRedStart: GridCoord = {
              gx: anchorTile.gx + CAPYTORIO_DIR_DX[splitDir],
              gz: anchorTile.gz + CAPYTORIO_DIR_DZ[splitDir],
            };
            const outFeedStart: GridCoord = {
              gx: sideTile.gx + CAPYTORIO_DIR_DX[splitDir],
              gz: sideTile.gz + CAPYTORIO_DIR_DZ[splitDir],
            };
            if (
              !engine.canFootprintFit(splitterOriginGx, splitterOriginGz, sw, sh, undefined, false, false) ||
              baseReserved.has(tileKey(anchorTile.gx, anchorTile.gz)) ||
              baseReserved.has(tileKey(sideTile.gx, sideTile.gz)) ||
              baseReserved.has(tileKey(outRedStart.gx, outRedStart.gz)) ||
              baseReserved.has(tileKey(outFeedStart.gx, outFeedStart.gz))
            ) {
              continue;
            }
            const tryRes = new Set(baseReserved);
            tryRes.add(tileKey(anchorTile.gx, anchorTile.gz));
            tryRes.add(tileKey(sideTile.gx, sideTile.gz));

            const redGearStartLoc = worldToSpineLocal(rootSegment, outRedStart.gx, outRedStart.gz);
            const redGearGoalLoc = worldToSpineLocal(rootSegment, redGearGoal.gx, redGearGoal.gz);
            const redGearSameSide =
              gearPlaced.side === redPlaced.side &&
              ((gearPlaced.side === 'B' && redGearStartLoc.t <= spineLayout.sideBSetbackEndT + 1) ||
                (gearPlaced.side === 'A' && redGearStartLoc.t >= spineLayout.sideASetbackStartT - 1));
            const redGearAvoid = redGearSameSide
              ? buildSameSideCorridorAvoidTiles(
                  rootSegment,
                  corridorAvoidTiles,
                  redGearStartLoc.s,
                  redGearGoalLoc.s,
                  gearPlaced.side
                )
              : corridorAvoidTiles;
            const redGearLeg = routeVerifiedBelt(
              engine,
              outRedStart,
              redGearGoal,
              redInputMerge.entryB.dir,
              tryRes,
              redGearAvoid,
              'Shared Gears -> Red Science',
              'Deliver Iron Gears directly into the Red Science assemblers.',
              undefined,
              rootSegment.spineDir
            );
            if (!redGearLeg.ok) continue;

            const feederGearPort = getPort(feederPlaced.instance, 'shared_in_1');
            const feederGearStartLoc = worldToSpineLocal(rootSegment, outFeedStart.gx, outFeedStart.gz);
            const feederGearGoalLoc = worldToSpineLocal(rootSegment, feederGearPort.gx, feederGearPort.gz);
            const feederGearSameSide =
              (gearPlaced.side === feederPlaced.side) &&
              ((gearPlaced.side === 'B' && feederGearStartLoc.t <= spineLayout.sideBSetbackEndT + 1) ||
                (gearPlaced.side === 'A' && feederGearStartLoc.t >= spineLayout.sideASetbackStartT - 1));
            const feederGearAvoid = feederGearSameSide
              ? buildSameSideCorridorAvoidTiles(
                  rootSegment,
                  corridorAvoidTiles,
                  feederGearStartLoc.s,
                  feederGearGoalLoc.s,
                  gearPlaced.side
                )
              : corridorAvoidTiles;
            const feederGearLeg = routeVerifiedBelt(
              engine,
              outFeedStart,
              { gx: feederGearPort.gx, gz: feederGearPort.gz },
              feederGearPort.dir,
              tryRes,
              feederGearAvoid,
              'Shared Gears -> Belt & Inserter Bay',
              'Second half of the Iron Gear splitter feeds the Belt & Inserter assemblers.',
              undefined,
              rootSegment.spineDir
            );
            if (!feederGearLeg.ok) continue;

            reserved.clear();
            for (const k of tryRes) reserved.add(k);
            gearToRedActions.push(...preBeltActions, {
              kind: 'place_machine',
              label: 'Shared Iron Gear 50/50 Splitter',
              machineType: 'splitter',
              toolId: 'splitter',
              gx: splitterOriginGx,
              gz: splitterOriginGz,
              dir: splitDir,
              thought: 'Split one shared Iron Gear bay cleanly 50/50 between Red Science and Belt/Inserter.',
            });
            if (redGearLeg.action) gearToRedActions.push(redGearLeg.action);
            if (feederGearLeg.action) gearToRedActions.push(feederGearLeg.action);
            return true;
          }
          return false;
        };

        placedSplitter = trySplitterAt(gExit, [], reserved);

        if (!placedSplitter) {
          // Place the 50/50 splitter closest to the Gear bay's own side first before trying interior lanes
          const gExitLocal = worldToSpineLocal(rootSegment, gExit.gx, gExit.gz);
          const allConsumersSameSide =
            gearPlaced.side === redPlaced.side && gearPlaced.side === feederPlaced.side;
          const candidateTs =
            gearPlaced.side === 'B'
              ? allConsumersSameSide
                ? [...spineLayout.sideBLocalTracks]
                : [
                    ...spineLayout.sideBLocalTracks,
                    ...[...spineLayout.intermediateTracks].sort((a, b) => a - b),
                  ]
              : allConsumersSameSide
                ? [...spineLayout.sideALocalTracks]
                : [
                    ...spineLayout.sideALocalTracks,
                    ...spineLayout.scienceReturnTracks,
                    ...[...spineLayout.intermediateTracks].sort((a, b) => b - a),
                  ];
          const candidateSOffsets = [0, 1, -1, 2, -2];
          for (let ci = 0; ci < candidateTs.length && !placedSplitter; ci++) {
            const targetT = candidateTs[ci];
            if (targetT < 0 || targetT >= rootSegment.corridorWidth) continue;
            for (let si = 0; si < candidateSOffsets.length && !placedSplitter; si++) {
              const splitAnchor = spineLocalToWorld(
                rootSegment,
                gExitLocal.s + candidateSOffsets[si],
                targetT
              );
              const preAnchor: GridCoord = {
                gx: splitAnchor.gx - CAPYTORIO_DIR_DX[splitDir],
                gz: splitAnchor.gz - CAPYTORIO_DIR_DZ[splitDir],
              };
              const preAnchorKey = tileKey(preAnchor.gx, preAnchor.gz);
              if (
                reserved.has(preAnchorKey) ||
                !engine.canFootprintFit(preAnchor.gx, preAnchor.gz, 1, 1, undefined, false, false)
              ) {
                continue;
              }
              const preRes = new Set(reserved);
              preRes.add(tileKey(splitAnchor.gx, splitAnchor.gz));
              const leadAvoid = buildSameSideCorridorAvoidTiles(
                rootSegment,
                corridorAvoidTiles,
                gExitLocal.s,
                gExitLocal.s + candidateSOffsets[si],
                gearPlaced.side
              );
              const leadDrag = buildBeltDragAction(
                engine,
                gExit,
                preAnchor,
                splitDir,
                preRes,
                'Shared Gears -> Corridor Splitter',
                'Route Iron Gears cleanly to the 50/50 splitter.',
                false,
                leadAvoid,
                true,
                rootSegment.spineDir
              );
              if (!leadDrag) continue;
              preRes.delete(tileKey(splitAnchor.gx, splitAnchor.gz));
              if (trySplitterAt(splitAnchor, [leadDrag], preRes)) {
                placedSplitter = true;
              }
            }
          }
        }

        if (!placedSplitter) {
          return { ok: false, plan: null, blockedReason: 'Shared Gear splitter tile blocked.' };
        }
      } else {
        let routedGearViaCorridor = false;
        const gearRedStream = makeCorridorStream(
          'stream_gear_to_red',
          'iron_gear_wheel',
          gearPlaced,
          'out_0',
          redInputMerge.entryB
        );
        if (gearRedStream) {
          const gCorr = routeSlimCorridorStreams(
            engine,
            rootSegment,
            [gearRedStream],
            [],
            reserved,
            {
              allowedTracks:
                rootSegment.corridorWidth >= 14 ? spineLayout.intermediateTracks : undefined,
              virtualDryTiles,
            }
          );
          const gDrags = gCorr.dragsByStreamId.get('stream_gear_to_red');
          if (gDrags && gDrags.length > 0) {
            gearToRedActions.push(...gDrags);
            for (let t = 0; t < gCorr.tracks.length; t++) {
              usedCorridorTrackCols.add(gCorr.tracks[t].trackT);
            }
            corridorReusedTracks += gCorr.reusedTrackCount;
            routedGearViaCorridor = true;
          }
        }
        if (!routedGearViaCorridor) {
          const redGearLeg = routeBayOutputToTarget(
            gearPlaced,
            'out_0',
            redGearGoal,
            redInputMerge.entryB.dir,
            'Shared Gears -> Red Science',
            'Deliver Iron Gears directly into the Red Science assemblers.'
          );
          if (!redGearLeg.ok) {
            return { ok: false, plan: null, blockedReason: 'Could not route Gears to Red Science bay.' };
          }
          if (redGearLeg.action) gearToRedActions.push(redGearLeg.action);
        }
      }
    } else {
      const redGearDestPort: ResolvedStampPort = {
        id: 'red_gear_merge_in',
        kind: 'belt',
        flow: 'input',
        gx: redInputMerge.entryB.coord.gx,
        gz: redInputMerge.entryB.coord.gz,
        dir: redInputMerge.entryB.dir,
        resourceTag: 'iron_gear_wheel',
      };
      const redGearTap = tapBeltWithCorridorAvoid(
        'iron_gear_wheel',
        'Iron gear wheel',
        redGearDestPort,
        reserved,
        powerNodes,
        tappedSources,
        poleBudget,
        gearRes?.adoptedBay?.beltTapTiles
      );
      if (!redGearTap.ok) {
        return {
          ok: false,
          plan: null,
          blockedReason: 'Could not tap existing Iron gear wheel belt for Red Science bay.',
        };
      }
      gearToRedActions.push(...redGearTap.actions);
    }

    const rPowBridge = planPowerLink(
      engine,
      powerNodes,
      { gx: rPowPort.gx, gz: rPowPort.gz },
      reserved,
      'Red Science Bay Pole',
      poleBudget,
      poleSoftAvoid
    );
    appendStampPowerNodes(powerNodes, rInst);

    const redPhaseMergerActions: ScienceTutorialAction[] = [
      ...missingLabMergeMachines,
      ...redInputMerge.machines,
    ];
    phases.push({
      id: 'science_red_wing',
      title: 'Automate Red Science & Shared Gear Bay',
      summary:
        'Build the shared extendable Iron Gear bay and 10 mirrored Red Science assemblers first, then feed Iron & Copper once into the Main Bus and return Red Science cleanly to Labs.',
      actions: [
        ...gearBayActions,
        ...stampBeltMachinesFirstThenBuildings(rInst),
        ...rPowBridge,
        ...mainBusSetupActions.splice(0, mainBusSetupActions.length),
        ...redPhaseMergerActions,
        ...gearTapActions,
        ...redToLabsActions,
        ...redCopperTap.actions,
        ...gearToRedActions,
      ],
    });
  }

  // 3. Green Science Bay + Paired Belt/Inserter + 3:2 Direct-Insertion Circuits (if in scope)
  if (greenPlaced && greenInputMerge) {
    const greenPhaseBayActions: ScienceTutorialAction[] = [];
    const greenPhaseConnectActions: ScienceTutorialAction[] = [
      ...mainBusSetupActions.splice(0, mainBusSetupActions.length),
      ...(!redPlaced ? missingLabMergeMachines : []),
      ...greenInputMerge.machines,
    ];
    if (!redPlaced && gearBayActions.length > 0) {
      greenPhaseBayActions.push(...gearBayActions);
    }
    if (!redPlaced && gearTapActions.length > 0) {
      greenPhaseConnectActions.push(...gearTapActions);
    }

    // Route short intra-wing corridor streams (`Green -> Labs`, `Belts/Inserters -> Green`,
    // `3:2 Circuits -> Inserter`) FIRST while `t = 13..14` is clean (`reserveStampPortAprons`
    // already protects each bay's 1-tile input port apron at `t = 15` without walling off `t = 14`).
    const preGOutPort = getPort(greenPlaced.instance, 'out_0');
    const gOutGuardNeck = reservePortCorridor(reserved, preGOutPort, 2);

    // Route Green Science -> Labs via real corridor track (`t = 14` inner Science Return track)
    // and intra-wing streams (Belt/Inserter -> Green, Circuits -> Feeder) via `routeSlimCorridorStreams`
    // with automatic A* fallback only for overflow streams!
    let beltToGreenActions: PlannedBeltDrag[] = [];
    let insToGreenActions: PlannedBeltDrag[] = [];
    let circuitToFeederActions: PlannedBeltDrag[] = [];
    let greenToLabsActions: PlannedBeltDrag[] = [];

    const greenStreams: CorridorStreamRequest[] = [];
    const greenLabStream =
      labSeg.id === rootSegment.id
        ? makeCorridorStream(
            'stream_green_to_labs',
            'logistic_science_pack',
            greenPlaced,
            'out_0',
            labRedGreenMerge.entryB
          )
        : null;
    if (greenLabStream) greenStreams.push(greenLabStream);

    if (feederPlaced && greenPlaced.segmentId === rootSegment.id) {
      const bStr = makeCorridorStream(
        'stream_belt_to_green',
        'transport_belt',
        feederPlaced,
        'out_a',
        greenInputMerge.entryA
      );
      const iStr = makeCorridorStream(
        'stream_ins_to_green',
        'inserter',
        feederPlaced,
        'out_b',
        greenInputMerge.entryB
      );
      if (bStr) greenStreams.push(bStr);
      if (iStr) greenStreams.push(iStr);
    }
    if (circuitPlaced && feederPlaced && feederPlaced.segmentId === rootSegment.id) {
      const circInPort = getPort(feederPlaced.instance, 'unique_b_in');
      const circApproach: GridCoord = {
        gx: circInPort.gx - CAPYTORIO_DIR_DX[circInPort.dir],
        gz: circInPort.gz - CAPYTORIO_DIR_DZ[circInPort.dir],
      };
      const localApp = worldToSpineLocal(rootSegment, circApproach.gx, circApproach.gz);
      const ep: CorridorEndpoint = {
        coord: circApproach,
        side: feederPlaced.side,
        s: localApp.s,
        t: localApp.t,
        dir: circInPort.dir,
        targetTileOccupied: false,
      };
      const cStr = makeCorridorStream(
        'stream_circuit_to_ins',
        'electronic_circuit',
        circuitPlaced,
        'out_0',
        ep
      );
      if (cStr) greenStreams.push(cStr);
    }

    // Release `gOutGuardNeck` and `greenOutEscapeGuard` FIRST so `greenMergeStep1Guard`
    // cleanly protects both inline (`step=1..2`) and corridor-side approach tiles for `entryA`/`entryB`!
    releasePortCorridor(reserved, gOutGuardNeck);
    releasePortCorridor(reserved, greenOutEscapeGuard);
    const greenOutPort = getPort(greenPlaced.instance, 'out_0');
    const greenOutStartKey = tileKey(
      greenOutPort.gx + CAPYTORIO_DIR_DX[greenOutPort.dir],
      greenOutPort.gz + CAPYTORIO_DIR_DZ[greenOutPort.dir]
    );
    reserved.delete(greenOutStartKey);

    const greenMergeStep1Guard: GridCoord[] = [];
    const greenMergeStep2Guard: GridCoord[] = [];
    for (const ep of [greenInputMerge.entryA, greenInputMerge.entryB]) {
      const corridorStepT = ep.t > 1 ? -1 : 1;
      const corridorSide = spineLocalToWorld(rootSegment, ep.s, ep.t + corridorStepT);
      const csk = tileKey(corridorSide.gx, corridorSide.gz);
      if (csk !== greenOutStartKey && !reserved.has(csk)) {
        reserved.add(csk);
        greenMergeStep1Guard.push(corridorSide);
      }
      for (let step = 1; step <= 2; step++) {
        const appCoord: GridCoord = {
          gx: ep.coord.gx - CAPYTORIO_DIR_DX[ep.dir] * step,
          gz: ep.coord.gz - CAPYTORIO_DIR_DZ[ep.dir] * step,
        };
        const appKey = tileKey(appCoord.gx, appCoord.gz);
        if (appKey === greenOutStartKey) continue;
        if (!reserved.has(appKey)) {
          reserved.add(appKey);
          if (step === 1) greenMergeStep1Guard.push(appCoord);
          else greenMergeStep2Guard.push(appCoord);
        }
      }
    }
    const greenMergeApproachGuard: GridCoord[] = [...greenMergeStep1Guard, ...greenMergeStep2Guard];

    const preRoutedFeederIronActions: ScienceTutorialAction[] = [];
    const preRoutedFeederGearActions: ScienceTutorialAction[] = [];
    let preRoutedFeederInputs = false;

    if (greenStreams.length > 0 || greenPlaced) {
      // 1. Route Green -> Labs FIRST (corridor track `t = 14`, with immediate verified fallback if
      // `redInputMerge` or terrain interrupts `t = 14`) BEFORE `circStream`/`feederStreams` touch `out_0`!
      releasePortCorridor(reserved, labEntryBGuard);
      if (greenLabStream) {
        const gLabRes = routeSlimCorridorStreams(
          engine,
          rootSegment,
          [greenLabStream],
          [],
          reserved,
          {
            allowedTracks:
              rootSegment.corridorWidth >= 14
                ? [...spineLayout.scienceReturnTracks].reverse()
                : undefined,
            virtualDryTiles,
          }
        );
        const gLabDrags = gLabRes.dragsByStreamId.get('stream_green_to_labs');
        if (gLabDrags && gLabDrags.length > 0) {
          greenToLabsActions = gLabDrags;
          for (let t = 0; t < gLabRes.tracks.length; t++) {
            usedCorridorTrackCols.add(gLabRes.tracks[t].trackT);
          }
          corridorReusedTracks += gLabRes.reusedTrackCount;
        }
      }
      if (greenToLabsActions.length === 0) {
        let greenToLabs = routeBayOutputToTarget(
          greenPlaced,
          'out_0',
          labRedGreenMerge.entryB.coord,
          labRedGreenMerge.entryB.dir,
          'Green Science -> Research Labs',
          'Deliver Green Science packs directly into the Research Labs.'
        );
        if (!greenToLabs.ok && greenMergeStep2Guard.length > 0) {
          releasePortCorridor(reserved, greenMergeStep2Guard);
          greenMergeStep2Guard.length = 0;
          greenToLabs = routeBayOutputToTarget(
            greenPlaced,
            'out_0',
            labRedGreenMerge.entryB.coord,
            labRedGreenMerge.entryB.dir,
            'Green Science -> Research Labs',
            'Deliver Green Science packs directly into the Research Labs.'
          );
        }
        if (!greenToLabs.ok && greenMergeStep1Guard.length > 0) {
          releasePortCorridor(reserved, greenMergeStep1Guard);
          greenMergeStep1Guard.length = 0;
          greenToLabs = routeBayOutputToTarget(
            greenPlaced,
            'out_0',
            labRedGreenMerge.entryB.coord,
            labRedGreenMerge.entryB.dir,
            'Green Science -> Research Labs',
            'Deliver Green Science packs directly into the Research Labs.'
          );
        }
        if (!greenToLabs.ok) {
          releasePortCorridor(reserved, greenMergeStep1Guard);
          releasePortCorridor(reserved, greenMergeStep2Guard);
          return { ok: false, plan: null, blockedReason: 'Could not route Green Science to Labs.' };
        }
        if (greenToLabs.action) greenToLabsActions = [greenToLabs.action];
      }

      // 2. Route 3:2 Circuits -> Inserter BEFORE Belt/Inserter -> Green (protecting feeder output necks)
      // so Belt/Inserter corridor streams never pinch off `unique_b_in`!
      const circStream = greenStreams.find((s) => s.id === 'stream_circuit_to_ins');
      const feederStreams = greenStreams.filter(
        (s) => s.id === 'stream_belt_to_green' || s.id === 'stream_ins_to_green'
      );
      if (circStream && feederPlaced) {
        const fOutAGuard = reservePortCorridor(reserved, getPort(feederPlaced.instance, 'out_a'), 2);
        const fOutBGuard = reservePortCorridor(reserved, getPort(feederPlaced.instance, 'out_b'), 2);
        const fIronGuard = reservePortCorridor(reserved, getPort(feederPlaced.instance, 'shared_in_0'), 2);
        const fGearGuard = reservePortCorridor(reserved, getPort(feederPlaced.instance, 'shared_in_1'), 2);
        const circRes = routeSlimCorridorStreams(
          engine,
          rootSegment,
          [circStream],
          [],
          reserved,
          {
            allowedTracks:
              rootSegment.corridorWidth >= 14
                ? [...spineLayout.intermediateTracks, ...spineLayout.scienceReturnTracks]
                : undefined,
            virtualDryTiles,
          }
        );
        const cDrags = circRes.dragsByStreamId.get('stream_circuit_to_ins');
        if (cDrags && cDrags.length > 0) {
          circuitToFeederActions = cDrags;
          for (let t = 0; t < circRes.tracks.length; t++) {
            usedCorridorTrackCols.add(circRes.tracks[t].trackT);
          }
          corridorReusedTracks += circRes.reusedTrackCount;
        }
        releasePortCorridor(reserved, fOutAGuard);
        releasePortCorridor(reserved, fOutBGuard);
        releasePortCorridor(reserved, fIronGuard);
        releasePortCorridor(reserved, fGearGuard);
      }

      // 2b. When `feederPlaced` sits on Side A (across the 4-tile Fluid Chase from the Main Bus),
      // route its perpendicular `shared_in_0` (Iron) and `shared_in_1` (Gears) taps BEFORE longitudinal
      // `beltToGreen`/`insToGreen` occupy Science Return tracks so taps cross cleanly on the surface!
      if (feederPlaced && feederPlaced.side === 'A' && rootSegment.corridorWidth >= 14) {
        const fInst = feederPlaced.instance;
        const fOutAGuard2 = reservePortCorridor(reserved, getPort(fInst, 'out_a'), 2);
        const fOutBGuard2 = reservePortCorridor(reserved, getPort(fInst, 'out_b'), 2);
        const fCircGuard2 =
          circuitToFeederActions.length === 0
            ? reservePortCorridor(reserved, getPort(fInst, 'unique_b_in'), 2)
            : [];
        const tryIronRes = tapPlateFromMainBusOrFallback(
          'iron_plate',
          'Iron plate',
          getPort(fInst, 'shared_in_0'),
          'Main Bus Iron -> Belt & Inserter Bay',
          feederPlaced.segmentId
        );
        if (tryIronRes.ok) {
          preRoutedFeederIronActions.push(...tryIronRes.actions);
          if (!gearPlaced) {
            const tryGearRes = tapBeltWithCorridorAvoid(
              'iron_gear_wheel',
              'Iron gear wheel',
              getPort(fInst, 'shared_in_1'),
              reserved,
              powerNodes,
              tappedSources,
              poleBudget,
              gearRes?.adoptedBay?.beltTapTiles
            );
            if (tryGearRes.ok) {
              preRoutedFeederGearActions.push(...tryGearRes.actions);
              preRoutedFeederInputs = true;
            }
          } else if (!redPlaced) {
            const fGearPort = getPort(fInst, 'shared_in_1');
            const gToF = routeBayOutputToTarget(
              gearPlaced,
              'out_0',
              { gx: fGearPort.gx, gz: fGearPort.gz },
              fGearPort.dir,
              'Shared Gears -> Belt & Inserter Bay',
              'Deliver Iron Gears cleanly along the corridor into the paired Belt & Inserter bay.'
            );
            if (gToF.ok) {
              if (gToF.action) preRoutedFeederGearActions.push(gToF.action);
              preRoutedFeederInputs = true;
            }
          } else {
            preRoutedFeederInputs = true;
          }
        }
        releasePortCorridor(reserved, fOutAGuard2);
        releasePortCorridor(reserved, fOutBGuard2);
        releasePortCorridor(reserved, fCircGuard2);
      }

      releasePortCorridor(reserved, greenMergeApproachGuard);
      releasePortCorridor(reserved, greenEntryAGuard);
      releasePortCorridor(reserved, greenEntryBGuard);

      if (feederStreams.length > 0) {
        const fCircGuard =
          circuitPlaced && feederPlaced && circuitToFeederActions.length === 0
            ? reservePortCorridor(reserved, getPort(feederPlaced.instance, 'unique_b_in'), 2)
            : [];
        const fIronGuard2 =
          feederPlaced && preRoutedFeederIronActions.length === 0
            ? reservePortCorridor(reserved, getPort(feederPlaced.instance, 'shared_in_0'), 2)
            : [];
        const fGearGuard2 =
          feederPlaced && !preRoutedFeederInputs
            ? reservePortCorridor(reserved, getPort(feederPlaced.instance, 'shared_in_1'), 2)
            : [];
        const cOutGuard =
          circuitPlaced && feederPlaced && circuitToFeederActions.length === 0
            ? reservePortCorridor(reserved, getPort(circuitPlaced.instance, 'out_0'), 2)
            : [];
        const beltStream = feederStreams.find((s) => s.id === 'stream_belt_to_green') ?? null;
        const insStream = feederStreams.find((s) => s.id === 'stream_ins_to_green') ?? null;
        const feederAllowedTracks =
          rootSegment.corridorWidth >= 14
            ? [...spineLayout.scienceReturnTracks, ...spineLayout.intermediateTracks]
            : undefined;
        const batchStreams: CorridorStreamRequest[] = [];
        if (beltStream) batchStreams.push(beltStream);
        if (insStream) batchStreams.push(insStream);
        if (batchStreams.length > 0) {
          const batchRes = routeSlimCorridorStreams(
            engine,
            rootSegment,
            batchStreams,
            [],
            reserved,
            {
              allowedTracks: feederAllowedTracks,
              virtualDryTiles,
            }
          );
          const bDrags = batchRes.dragsByStreamId.get('stream_belt_to_green');
          if (bDrags && bDrags.length > 0) beltToGreenActions = bDrags;
          const iDrags = batchRes.dragsByStreamId.get('stream_ins_to_green');
          if (iDrags && iDrags.length > 0) insToGreenActions = iDrags;
          for (let t = 0; t < batchRes.tracks.length; t++) {
            usedCorridorTrackCols.add(batchRes.tracks[t].trackT);
          }
          corridorReusedTracks += batchRes.reusedTrackCount;
        }
        releasePortCorridor(reserved, fCircGuard);
        releasePortCorridor(reserved, fIronGuard2);
        releasePortCorridor(reserved, fGearGuard2);
        releasePortCorridor(reserved, cOutGuard);
      }
    }

    // Release `gOutGuardNeck` right before fallback routing (which manages its own per-port neck guards)
    if (greenToLabsActions.length === 0) {
      releasePortCorridor(reserved, gOutGuardNeck);
    }

    // Fallback A* verification for any stream that could not fit on a straight corridor track
    const needFallbackBelt = Boolean(feederPlaced && beltToGreenActions.length === 0);
    const needFallbackIns = Boolean(feederPlaced && insToGreenActions.length === 0);
    const needFallbackCirc = Boolean(circuitPlaced && feederPlaced && circuitToFeederActions.length === 0);
    const needFallbackLabs = greenToLabsActions.length === 0;

    const feederIronLateGuard =
      feederPlaced && preRoutedFeederIronActions.length === 0
        ? reservePortCorridor(reserved, getPort(feederPlaced.instance, 'shared_in_0'), 2)
        : [];
    const feederGearLateGuard =
      feederPlaced && !preRoutedFeederInputs
        ? reservePortCorridor(reserved, getPort(feederPlaced.instance, 'shared_in_1'), 2)
        : [];

    if (needFallbackBelt || needFallbackIns || needFallbackCirc || needFallbackLabs) {
      const tryRouteGreenFallback = (
        circuitsFirst: boolean
      ): {
        ok: boolean;
        blockedReason: string | null;
        beltAct: PlannedBeltDrag | null;
        insAct: PlannedBeltDrag | null;
        circAct: PlannedBeltDrag | null;
        labsAct: PlannedBeltDrag | null;
        nextReserved: Set<string>;
      } => {
        const tryRes = new Set(reserved);
        const routeLocal = (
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
          const startLoc = worldToSpineLocal(rootSegment, startTile.gx, startTile.gz);
          const goalLoc = worldToSpineLocal(rootSegment, goalTile.gx, goalTile.gz);
          const sameSideGoal =
            (prod.side === 'B' && goalLoc.t <= spineLayout.sideBSetbackEndT) ||
            (prod.side === 'A' && goalLoc.t >= spineLayout.sideASetbackStartT);
          const avoidSet = sameSideGoal
            ? buildSameSideCorridorAvoidTiles(
                rootSegment,
                corridorAvoidTiles,
                startLoc.s,
                goalLoc.s,
                prod.side
              )
            : corridorAvoidTiles;
          return routeVerifiedBelt(
            engine,
            startTile,
            goalTile,
            goalDir,
            tryRes,
            avoidSet,
            label,
            thought,
            undefined,
            rootSegment.spineDir
          );
        };

        const fCircPort = needFallbackCirc && feederPlaced ? getPort(feederPlaced.instance, 'unique_b_in') : null;
        const cOutPort = needFallbackCirc && circuitPlaced ? getPort(circuitPlaced.instance, 'out_0') : null;
        const fOutAPort = needFallbackBelt && feederPlaced ? getPort(feederPlaced.instance, 'out_a') : null;
        const fOutBPort = needFallbackIns && feederPlaced ? getPort(feederPlaced.instance, 'out_b') : null;
        const gOutPort = needFallbackLabs ? getPort(greenPlaced.instance, 'out_0') : null;

        const fCircNeck = fCircPort ? reservePortCorridor(tryRes, fCircPort, 2) : [];
        const cOutNeck = cOutPort ? reservePortCorridor(tryRes, cOutPort, 2) : [];
        const fOutANeck = fOutAPort ? reservePortCorridor(tryRes, fOutAPort, 2) : [];
        const fOutBNeck = fOutBPort ? reservePortCorridor(tryRes, fOutBPort, 2) : [];
        const gOutNeck = gOutPort ? reservePortCorridor(tryRes, gOutPort, 2) : [];

        let bAct: PlannedBeltDrag | null = null;
        let iAct: PlannedBeltDrag | null = null;
        let cAct: PlannedBeltDrag | null = null;

        const doFeeder = (): string | null => {
          if (!feederPlaced) return null;
          if (needFallbackBelt) {
            releasePortCorridor(tryRes, fOutANeck);
            const guardedBCoords: GridCoord[] = [];
            if (needFallbackIns) {
              for (let step = 1; step <= 2; step++) {
                const c: GridCoord = {
                  gx: greenInputMerge.entryB.coord.gx - CAPYTORIO_DIR_DX[greenInputMerge.entryB.dir] * step,
                  gz: greenInputMerge.entryB.coord.gz - CAPYTORIO_DIR_DZ[greenInputMerge.entryB.dir] * step,
                };
                const ck = tileKey(c.gx, c.gz);
                if (!tryRes.has(ck)) {
                  tryRes.add(ck);
                  guardedBCoords.push(c);
                }
              }
            }
            const beltToGreen = routeLocal(
              feederPlaced,
              'out_a',
              greenInputMerge.entryA.coord,
              greenInputMerge.entryA.dir,
              'Transport Belts -> Green Science',
              'Deliver Transport Belts into the Green Science assemblers.'
            );
            releasePortCorridor(tryRes, guardedBCoords);
            if (!beltToGreen.ok) return 'Could not route Belts to Green Science bay.';
            bAct = beltToGreen.action;
          }
          if (needFallbackIns) {
            releasePortCorridor(tryRes, fOutBNeck);
            const insToGreen = routeLocal(
              feederPlaced,
              'out_b',
              greenInputMerge.entryB.coord,
              greenInputMerge.entryB.dir,
              'Inserters -> Green Science',
              'Deliver Inserters into the Green Science assemblers.'
            );
            if (!insToGreen.ok) return 'Could not route Inserters to Green Science bay.';
            iAct = insToGreen.action;
          }
          return null;
        };

        const doCircuits = (): string | null => {
          if (!needFallbackCirc || !circuitPlaced || !feederPlaced || !fCircPort) return null;
          releasePortCorridor(tryRes, cOutNeck);
          releasePortCorridor(tryRes, fCircNeck);
          const cToF = routeLocal(
            circuitPlaced,
            'out_0',
            { gx: fCircPort.gx, gz: fCircPort.gz },
            fCircPort.dir,
            'Electronic Circuits -> Inserters',
            'Deliver Electronic Circuits into the Inserter assemblers.'
          );
          if (!cToF.ok) return 'Could not route Electronic Circuits to Inserter bay.';
          cAct = cToF.action;
          return null;
        };

        const err1 = circuitsFirst ? doCircuits() : doFeeder();
        if (err1) {
          return { ok: false, blockedReason: err1, beltAct: null, insAct: null, circAct: null, labsAct: null, nextReserved: tryRes };
        }
        const err2 = circuitsFirst ? doFeeder() : doCircuits();
        if (err2) {
          return { ok: false, blockedReason: err2, beltAct: null, insAct: null, circAct: null, labsAct: null, nextReserved: tryRes };
        }

        let labsAct: PlannedBeltDrag | null = null;
        if (needFallbackLabs) {
          releasePortCorridor(tryRes, gOutNeck);
          const greenToLabs = routeLocal(
            greenPlaced,
            'out_0',
            labRedGreenMerge.entryB.coord,
            labRedGreenMerge.entryB.dir,
            'Green Science -> Research Labs',
            'Deliver Green Science packs into your Research Labs.'
          );
          if (!greenToLabs.ok) {
            return {
              ok: false,
              blockedReason: 'Could not route Green Science to Labs.',
              beltAct: null,
              insAct: null,
              circAct: null,
              labsAct: null,
              nextReserved: tryRes,
            };
          }
          labsAct = greenToLabs.action;
        }
        return {
          ok: true,
          blockedReason: null,
          beltAct: bAct,
          insAct: iAct,
          circAct: cAct,
          labsAct,
          nextReserved: tryRes,
        };
      };

      const fbAttempt = tryRouteGreenFallback(false);
      const chosenFb = fbAttempt.ok ? fbAttempt : tryRouteGreenFallback(true);
      if (!chosenFb.ok) {
        return {
          ok: false,
          plan: null,
          blockedReason: chosenFb.blockedReason ?? 'Could not route Green Science intra-wing belts.',
        };
      }
      reserved.clear();
      for (const k of chosenFb.nextReserved) reserved.add(k);
      if (chosenFb.beltAct) beltToGreenActions = [chosenFb.beltAct];
      if (chosenFb.insAct) insToGreenActions = [chosenFb.insAct];
      if (chosenFb.circAct) circuitToFeederActions = [chosenFb.circAct];
      if (chosenFb.labsAct) greenToLabsActions = [chosenFb.labsAct];
    }

    // Now tap Main Bus Copper/Iron into 3:2 Circuits and Paired Belt/Inserter BEFORE bridging poles!
    const circuitBayActions: ScienceTutorialAction[] = [];
    const circuitTapActions: ScienceTutorialAction[] = [];
    if (circuitPlaced) {
      const cInst = circuitPlaced.instance;
      const cPow = getPort(cInst, 'power_in');
      const cCopperPort = getPort(cInst, 'prod_in_0');
      const cIronPort = getPort(cInst, 'cons_in_0');
      const cCopperTap = tapPlateFromMainBusOrFallback(
        'copper_plate',
        'Copper plate',
        cCopperPort,
        'Main Bus Copper -> 3:2 Circuit Bay',
        circuitPlaced.segmentId
      );
      const cIronTap = tapPlateFromMainBusOrFallback(
        'iron_plate',
        'Iron plate',
        cIronPort,
        'Main Bus Iron -> 3:2 Circuit Bay',
        circuitPlaced.segmentId
      );
      if (!cCopperTap.ok || !cIronTap.ok) {
        return { ok: false, plan: null, blockedReason: 'Could not route Copper/Iron to 3:2 Circuit bay.' };
      }
      const cPowBridge = planPowerLink(
        engine,
        powerNodes,
        { gx: cPow.gx, gz: cPow.gz },
        reserved,
        '3:2 Circuit Bay Pole',
        poleBudget,
        poleSoftAvoid
      );
      appendStampPowerNodes(powerNodes, cInst);
      circuitBayActions.push(...stampBeltMachinesFirstThenBuildings(cInst), ...cPowBridge);
      circuitTapActions.push(...cCopperTap.actions, ...cIronTap.actions);
    }

    const feederBayActions: ScienceTutorialAction[] = [];
    const feederTapActions: ScienceTutorialAction[] = [];
    if (feederPlaced) {
      const fInst = feederPlaced.instance;
      const fPow = getPort(fInst, 'power_in');

      releasePortCorridor(reserved, feederIronLateGuard);
      const fIronPort = getPort(fInst, 'shared_in_0');
      const fIronActions: ScienceTutorialAction[] = [];
      if (preRoutedFeederIronActions.length > 0) {
        fIronActions.push(...preRoutedFeederIronActions);
      } else {
        const fIronTap = tapPlateFromMainBusOrFallback(
          'iron_plate',
          'Iron plate',
          fIronPort,
          'Main Bus Iron -> Belt & Inserter Bay',
          feederPlaced.segmentId
        );
        if (!fIronTap.ok) {
          releasePortCorridor(reserved, feederGearLateGuard);
          return { ok: false, plan: null, blockedReason: 'Could not route Iron plates to Belt & Inserter bay.' };
        }
        fIronActions.push(...fIronTap.actions);
      }

      releasePortCorridor(reserved, feederGearLateGuard);
      const adoptedGearTapActions: ScienceTutorialAction[] = [];
      if (preRoutedFeederInputs) {
        adoptedGearTapActions.push(...preRoutedFeederGearActions);
      } else if (!gearPlaced) {
        const fGearPort = getPort(fInst, 'shared_in_1');
        const fGearTap = tapBeltWithCorridorAvoid(
          'iron_gear_wheel',
          'Iron gear wheel',
          fGearPort,
          reserved,
          powerNodes,
          tappedSources,
          poleBudget,
          gearRes?.adoptedBay?.beltTapTiles
        );
        if (!fGearTap.ok) {
          return {
            ok: false,
            plan: null,
            blockedReason: 'Could not tap existing Iron gear wheel belt for Belt & Inserter bay.',
          };
        }
        adoptedGearTapActions.push(...fGearTap.actions);
      } else if (!redPlaced) {
        // Green-only scope with newly built Gear bay feeding Belt/Inserter directly (routed AFTER intra-wing streams!)
        const feederGearPort = getPort(fInst, 'shared_in_1');
        const gearToFeeder = routeBayOutputToTarget(
          gearPlaced,
          'out_0',
          { gx: feederGearPort.gx, gz: feederGearPort.gz },
          feederGearPort.dir,
          'Shared Gears -> Belt & Inserter Bay',
          'Deliver Iron Gears cleanly along the corridor into the paired Belt & Inserter bay.'
        );
        if (!gearToFeeder.ok) {
          return { ok: false, plan: null, blockedReason: 'Could not route Gears to Belt & Inserter bay.' };
        }
        if (gearToFeeder.action) adoptedGearTapActions.push(gearToFeeder.action);
      }

      const adoptedCircuitTapActions: ScienceTutorialAction[] = [];
      if (!circuitPlaced) {
        if (circuitRes?.strategy === 'expand_in_place' && circuitRes.expansionStamps.length > 0) {
          feederBayActions.push(
            ...emitExpansionStamps(circuitRes.expansionStamps, 'Circuit Bay Expansion Pole')
          );
        }
        const fCircPort = getPort(fInst, 'unique_b_in');
        const fCircTap = tapBeltWithCorridorAvoid(
          'electronic_circuit',
          'Electronic circuit',
          fCircPort,
          reserved,
          powerNodes,
          tappedSources,
          poleBudget,
          circuitRes?.adoptedBay?.beltTapTiles
        );
        if (!fCircTap.ok) {
          return {
            ok: false,
            plan: null,
            blockedReason: 'Could not tap existing Electronic circuit belt for Belt & Inserter bay.',
          };
        }
        adoptedCircuitTapActions.push(...fCircTap.actions);
      }

      const fPowBridge = planPowerLink(
        engine,
        powerNodes,
        { gx: fPow.gx, gz: fPow.gz },
        reserved,
        'Belt & Inserter Bay Pole',
        poleBudget,
        poleSoftAvoid
      );
      appendStampPowerNodes(powerNodes, fInst);

      feederBayActions.push(...stampBeltMachinesFirstThenBuildings(fInst), ...fPowBridge);
      feederTapActions.push(
        ...fIronActions,
        ...adoptedGearTapActions,
        ...adoptedCircuitTapActions
      );
    }

    greenPhaseBayActions.push(...circuitBayActions);

    const adoptedFeederConnectActions: ScienceTutorialAction[] = [];
    if (feederPlaced) {
      greenPhaseBayActions.push(...feederBayActions);
    } else {
      // Both Transport Belt and Inserter bays were adopted/expanded on the live factory!
      if (beltRes?.strategy === 'expand_in_place' && beltRes.expansionStamps.length > 0) {
        greenPhaseBayActions.push(...emitExpansionStamps(beltRes.expansionStamps, 'Belt Bay Expansion Pole'));
      }
      if (inserterRes?.strategy === 'expand_in_place' && inserterRes.expansionStamps.length > 0) {
        greenPhaseBayActions.push(
          ...emitExpansionStamps(inserterRes.expansionStamps, 'Inserter Bay Expansion Pole')
        );
      }
      const beltDestPort: ResolvedStampPort = {
        id: 'green_belt_merge_in',
        kind: 'belt',
        flow: 'input',
        gx: greenInputMerge.entryA.coord.gx,
        gz: greenInputMerge.entryA.coord.gz,
        dir: greenInputMerge.entryA.dir,
        resourceTag: 'transport_belt',
      };
      const insDestPort: ResolvedStampPort = {
        id: 'green_ins_merge_in',
        kind: 'belt',
        flow: 'input',
        gx: greenInputMerge.entryB.coord.gx,
        gz: greenInputMerge.entryB.coord.gz,
        dir: greenInputMerge.entryB.dir,
        resourceTag: 'inserter',
      };
      const liveBeltTap = tapBeltWithCorridorAvoid(
        'transport_belt',
        'Transport belt',
        beltDestPort,
        reserved,
        powerNodes,
        tappedSources,
        poleBudget,
        beltRes?.adoptedBay?.beltTapTiles
      );
      const liveInsTap = tapBeltWithCorridorAvoid(
        'inserter',
        'Inserter',
        insDestPort,
        reserved,
        powerNodes,
        tappedSources,
        poleBudget,
        inserterRes?.adoptedBay?.beltTapTiles
      );
      if (!liveBeltTap.ok || !liveInsTap.ok) {
        return {
          ok: false,
          plan: null,
          blockedReason: 'Could not tap adopted Transport belt / Inserter belts for Green Science bay.',
        };
      }
      adoptedFeederConnectActions.push(...liveBeltTap.actions, ...liveInsTap.actions);
    }

    const gInst = greenPlaced.instance;
    const gPow = getPort(gInst, 'power_in');
    const gPowBridge = planPowerLink(
      engine,
      powerNodes,
      { gx: gPow.gx, gz: gPow.gz },
      reserved,
      'Green Science Bay Pole',
      poleBudget,
      poleSoftAvoid
    );
    appendStampPowerNodes(powerNodes, gInst);

    greenPhaseBayActions.push(...stampBeltMachinesFirstThenBuildings(gInst), ...gPowBridge);

    // Build ALL factory modules FIRST, then connect Main Bus, T-mergers, and belts in exact planning order
    // (Green -> Labs first so later belts that tunnel under it see live belts instead of empty grass)!
    const greenPhaseActions: ScienceTutorialAction[] = [
      ...greenPhaseBayActions,
      ...greenPhaseConnectActions,
      ...greenToLabsActions,
      ...circuitTapActions,
      ...(feederPlaced
        ? [...circuitToFeederActions, ...feederTapActions, ...beltToGreenActions, ...insToGreenActions]
        : adoptedFeederConnectActions),
    ];

    const requiredPacks: CapytorioItemId[] =
      scope === 'green_only'
        ? ['logistic_science_pack']
        : ['automation_science_pack', 'logistic_science_pack'];

    greenPhaseActions.push({
      kind: 'verify_science_labs',
      label:
        scope === 'green_only'
          ? 'Verify Green Science in Labs'
          : 'Verify Red & Green Science in Labs',
      stage: 'red_green',
      requiredPacks,
      labAnchors: labCoords,
      thought:
        'Red and Green Science are connected to your Labs, with both sides left open for future expansion.',
    });

    phases.push({
      id: 'science_green_wing',
      title: 'Automate Circuits, Belts, Inserters & Green Science',
      summary:
        'Build Electronic Circuits, Transport Belts, Inserters, and Green Science assemblers and belt the packs to your Labs.',
      actions: greenPhaseActions,
    });
  } else if (scope === 'red_only') {
    phases[phases.length - 1].actions.push({
      kind: 'verify_science_labs',
      label: 'Verify Red Science in Labs',
      stage: 'red_green',
      requiredPacks: ['automation_science_pack'],
      labAnchors: labCoords,
      thought: 'Red Science is connected and ready to feed your Research Labs.',
    });
  }

  corridorPeakTracks = usedCorridorTrackCols.size;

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
    corridorPeakTracks,
    corridorReusedTracks,
  };
}
