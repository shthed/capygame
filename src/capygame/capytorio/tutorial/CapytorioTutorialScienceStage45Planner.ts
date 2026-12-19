// Pure Deterministic Spatial Planners for Capytorio Science Stages 4 & 5
// Stage 4: Production (Purple) Science (`rail` 1:1 DI, `electric_furnace`, `productivity_module`, `production_science_pack`)
// Stage 5: Utility (Yellow) Science (non-mixing `lubricant`, `sulfuric_acid`, `battery`, `electric_engine_unit`,
//          `bee_frame`, `processing_unit`, `low_density_structure`, `utility_science_pack`)
// Both stages build flush, outward-expandable bays on the unified dual-sided corridor spine, protect ore patches,
// adopt existing player-built machines without duplicating them, and route into the 8-pack Lab Array (`purple_yellow_in`).
// Zero Three.js dependencies — 100% unit-testable via node:test across any Capys World map seed.

import {
  CAPYTORIO_ELECTRIC_POLE_SPECS,
  CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE,
  type CapytorioDirection,
  type CapytorioFluidId,
  type CapytorioItemId,
  type CapytorioRecipeId,
} from '../core/CapytorioData';
import type { CapytorioFactoryEngine } from '../sim/CapytorioFactoryEngine';
import { getMachineFluidBoxTemplates } from '../networks/CapytorioFluidNetwork';
import { CAPYTORIO_DIR_DX, CAPYTORIO_DIR_DZ } from '../core/CapytorioLogisticsMath';
import {
  createPlannedPowerNode,
  createTutorialPoleBudget,
  getTutorialPoleCenter,
  planMultiTierPoleBridge,
  reservePoleFootprint,
  type PlannedPowerNode,
  type TutorialElectricPoleId,
} from './CapytorioTutorialPowerRouter';
import {
  tileKey,
  type GridCoord,
  type PlannedBeltDrag,
  type PlannedMachineBuild,
  type PlannedPipeDrag,
} from './CapytorioTutorialSpatialCore';
import {
  buildPumpedPipeActions,
  getMainGridNodes,
  reserveBeltTunnelSpans,
  reservePipeTunnelSpans,
  routeBeltWithTunnels,
  routePipeWithUndergrounds,
} from './CapytorioTutorialRouters';
import {
  reserveInstantiatedStamp,
  type InstantiatedTutorialStamp,
  type ResolvedStampPort,
  type TutorialStampSpec,
} from './CapytorioTutorialStampEngine';
import {
  buildPlateSplitterTapAndBeltActions,
  detectLabArrayPortsFromEngine,
  inspectScienceFactoryReadiness,
  type ScienceTutorialAction,
  type ScienceTutorialPhase,
  type ScienceTutorialPlanResult,
} from './CapytorioTutorialSciencePlanner';
import {
  resolveBayGenerationPolicy,
  synthesizeDirectInsertionRatioBay,
  synthesizeFluidChemBay,
  synthesizeSingleRowMultiInputBay,
  type SynthesizedBayPlan,
} from './CapytorioTutorialBayGenerator';
import {
  buildSameSideCorridorAvoidTiles,
  DEFAULT_INTRA_SPINE_BAY_GAP,
  getSpineCorridorLayout,
  inferLiveSpineFromEngine,
  planDualSidedSpineLayout,
  reserveCorridorExpansionAndSetbackLanes,
  reserveCorridorFluidChase,
  spineLocalToWorld,
  worldToSpineLocal,
  type InferredLiveBusLane,
  type PlacedSpineBay,
  type SpineSegment,
} from './CapytorioTutorialSpinePlanner';
import { solveProductionDag } from './CapytorioRecipeDagSolver';
import {
  createFactoryLibraryContext,
  resolveOrExpandSupply,
} from './CapytorioFactoryLibrary';
import {
  attachSpineBehindModuleRunways,
  searchSpacedStampPlacements,
  type BehindModuleExclusionStrip,
  type FactoryZoneMap,
} from './CapytorioTutorialZonePlanner';
import {
  ensureAndExtendMainBus,
  planCorridorBusTapOff,
  planCorridorFluidChasePipe,
  planCorridorHalfBeltMerge,
  planMainBusExpansionLaneIfNeeded,
  routeBeltToLabHead,
} from './CapytorioTutorialCorridorRouter';

function findPort(stamp: InstantiatedTutorialStamp, portId: string): ResolvedStampPort | null {
  for (let i = 0; i < stamp.ports.length; i++) {
    if (stamp.ports[i].id === portId) return stamp.ports[i];
  }
  return null;
}

function getMergeApproachCoord(ep: { coord: GridCoord; dir: CapytorioDirection }): GridCoord {
  return {
    gx: ep.coord.gx - CAPYTORIO_DIR_DX[ep.dir],
    gz: ep.coord.gz - CAPYTORIO_DIR_DZ[ep.dir],
  };
}

function getPortApron(port: ResolvedStampPort): GridCoord {
  const dx = CAPYTORIO_DIR_DX[port.dir];
  const dz = CAPYTORIO_DIR_DZ[port.dir];
  return port.flow === 'output'
    ? { gx: port.gx + dx, gz: port.gz + dz }
    : { gx: port.gx - dx, gz: port.gz - dz };
}

function reserveStampPortAprons(
  stamp: InstantiatedTutorialStamp,
  reserved: Set<string>,
  apronKeys: Set<string>
): void {
  for (let i = 0; i < stamp.ports.length; i++) {
    const p = stamp.ports[i];
    if (p.kind !== 'belt' && p.kind !== 'pipe') continue;
    const apron = getPortApron(p);
    const k = tileKey(apron.gx, apron.gz);
    if (!reserved.has(k)) {
      reserved.add(k);
      apronKeys.add(k);
    }
  }
}

function withReleasedPortAprons<T>(
  reserved: Set<string>,
  apronKeys: Set<string>,
  ports: ReadonlyArray<ResolvedStampPort | null | undefined>,
  fn: () => T,
  retireOnSuccess?: (result: T) => boolean
): T {
  const released: string[] = [];
  for (let i = 0; i < ports.length; i++) {
    const p = ports[i];
    if (!p || (p.kind !== 'belt' && p.kind !== 'pipe')) continue;
    const apron = getPortApron(p);
    const k = tileKey(apron.gx, apron.gz);
    if (apronKeys.has(k) && reserved.delete(k)) {
      released.push(k);
    }
  }
  const result = fn();
  const shouldRetire = retireOnSuccess ? retireOnSuccess(result) : false;
  for (let i = 0; i < released.length; i++) {
    const k = released[i];
    if (reserved.has(k) || shouldRetire) {
      apronKeys.delete(k);
    } else {
      reserved.add(k);
    }
  }
  return result;
}

function releaseUnusedPortAprons(reserved: Set<string>, apronKeys: Set<string>): void {
  for (const k of apronKeys) {
    reserved.delete(k);
  }
  apronKeys.clear();
}

function convertStampToBuildActions(
  stamp: InstantiatedTutorialStamp,
  reserved: Set<string>
): PlannedMachineBuild[] {
  const buildings: PlannedMachineBuild[] = [];
  const logistics: PlannedMachineBuild[] = [];
  const inserters: PlannedMachineBuild[] = [];
  const poles: PlannedMachineBuild[] = [];
  for (let i = 0; i < stamp.machines.length; i++) {
    const m = stamp.machines[i];
    const toolId = m.toolId ?? CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[m.machineType];
    const act: PlannedMachineBuild = {
      kind: 'place_machine',
      machineType: m.machineType,
      toolId,
      gx: m.gx,
      gz: m.gz,
      dir: m.dir,
      recipeId: m.recipeId,
      label: m.label,
    };
    if (isTutorialElectricPoleTool(toolId)) {
      poles.push(act);
    } else if (m.machineType === 'inserter') {
      inserters.push(act);
    } else if (
      m.machineType === 'belt' ||
      m.machineType === 'splitter' ||
      m.machineType === 'tunnel' ||
      toolId === 'pipe' ||
      toolId === 'pipe_to_ground'
    ) {
      logistics.push(act);
    } else {
      buildings.push(act);
    }
  }
  reserveInstantiatedStamp(reserved, stamp);
  return [...buildings, ...logistics, ...inserters, ...poles];
}

function isTutorialElectricPoleTool(toolId: string | undefined): toolId is TutorialElectricPoleId {
  return (
    toolId === 'small_electric_pole' ||
    toolId === 'medium_electric_pole' ||
    toolId === 'big_electric_pole' ||
    toolId === 'substation'
  );
}

function connectBayPowerToGrid(
  engine: CapytorioFactoryEngine,
  stamp: InstantiatedTutorialStamp,
  powerNodes: PlannedPowerNode[],
  reserved: Set<string>,
  poleBudget: ReturnType<typeof createTutorialPoleBudget>,
  softAvoidKeys?: ReadonlySet<string>
): PlannedMachineBuild[] {
  const powerPort = findPort(stamp, 'power_in');
  if (!powerPort || powerNodes.length === 0) return [];
  let destPoleTool: TutorialElectricPoleId = 'small_electric_pole';
  for (let i = 0; i < stamp.machines.length; i++) {
    const m = stamp.machines[i];
    if (m.gx === powerPort.gx && m.gz === powerPort.gz && isTutorialElectricPoleTool(m.toolId)) {
      destPoleTool = m.toolId;
      break;
    }
  }
  const destCenter = getTutorialPoleCenter(powerPort.gx, powerPort.gz, destPoleTool);
  const wireReach = CAPYTORIO_ELECTRIC_POLE_SPECS[destPoleTool].maxWireDistance;
  const bridge = planMultiTierPoleBridge(
    engine,
    powerNodes,
    destCenter.cx,
    destCenter.cz,
    wireReach,
    reserved,
    poleBudget,
    false,
    softAvoidKeys
  );
  if (bridge === null) return [];
  const builds: PlannedMachineBuild[] = [];
  for (let i = 0; i < bridge.length; i++) {
    const p = bridge[i];
    builds.push({
      kind: 'place_machine',
      machineType: 'chest',
      toolId: p.toolId,
      gx: p.gx,
      gz: p.gz,
      dir: 0,
      label: `Power Bridge (${p.toolId})`,
    });
    reservePoleFootprint(reserved, p.gx, p.gz, p.toolId);
    powerNodes.push(createPlannedPowerNode(p.gx, p.gz, p.toolId));
  }
  for (let i = 0; i < stamp.machines.length; i++) {
    const m = stamp.machines[i];
    if (isTutorialElectricPoleTool(m.toolId)) {
      powerNodes.push(createPlannedPowerNode(m.gx, m.gz, m.toolId));
    }
  }
  return builds;
}

function routeBeltBetweenPorts(
  engine: CapytorioFactoryEngine,
  from: GridCoord,
  to: GridCoord,
  finalDir: CapytorioDirection | undefined,
  label: string,
  reserved: Set<string>,
  softAvoid: ReadonlySet<string>,
  behindModuleStrips?: readonly BehindModuleExclusionStrip[],
  segment?: SpineSegment
): PlannedBeltDrag | null {
  const startKey = tileKey(from.gx, from.gz);
  const goalKey = tileKey(to.gx, to.gz);
  const hadStart = reserved.delete(startKey);
  const hadGoal = reserved.delete(goalKey);
  const hasBehind = Boolean(behindModuleStrips && behindModuleStrips.length > 0);
  let effectiveSoftAvoid = softAvoid;
  if (segment) {
    const layout = getSpineCorridorLayout(segment.corridorWidth);
    const locFrom = worldToSpineLocal(segment, from.gx, from.gz);
    const locTo = worldToSpineLocal(segment, to.gx, to.gz);
    const onSideB = locFrom.t <= layout.sideBSetbackEndT + 1 && locTo.t <= layout.sideBSetbackEndT + 1;
    const onSideA = locFrom.t >= layout.sideASetbackStartT - 1 && locTo.t >= layout.sideASetbackStartT - 1;
    if (onSideB || onSideA) {
      effectiveSoftAvoid = buildSameSideCorridorAvoidTiles(
        segment,
        softAvoid,
        locFrom.s,
        locTo.s,
        onSideB ? 'B' : 'A'
      );
    }
  }
  const softAvoidPenalty = segment ? 36 : 10;
  let routed = routeBeltWithTunnels(
    engine,
    from,
    to,
    reserved,
    true,
    16000,
    4,
    effectiveSoftAvoid,
    softAvoidPenalty,
    undefined,
    undefined,
    undefined,
    segment?.spineDir,
    hasBehind ? behindModuleStrips : undefined,
    'hard'
  );
  if ((!routed || routed.path.length === 0) && hasBehind) {
    routed = routeBeltWithTunnels(
      engine,
      from,
      to,
      reserved,
      true,
      20000,
      4,
      effectiveSoftAvoid,
      softAvoidPenalty,
      undefined,
      undefined,
      undefined,
      segment?.spineDir,
      behindModuleStrips,
      'graded_soft'
    );
  }
  if (hadStart) reserved.add(startKey);
  if (hadGoal) reserved.add(goalKey);
  if (!routed || routed.path.length === 0) return null;

  for (let i = 0; i < routed.path.length; i++) {
    reserved.add(tileKey(routed.path[i].gx, routed.path[i].gz));
  }
  if (routed.tunnels.length > 0) {
    reserveBeltTunnelSpans(reserved, routed.tunnels);
  }
  return {
    kind: 'drag_belt_line',
    label,
    path: routed.path,
    tunnels: routed.tunnels.length > 0 ? routed.tunnels : undefined,
    finalDirOverride: finalDir,
  };
}

export interface PlannedFluidTile {
  gx: number;
  gz: number;
  fluidId: CapytorioFluidId;
}

function isAdjacentToDifferentPlannedFluid(
  gx: number,
  gz: number,
  expectedFluidId: CapytorioFluidId,
  plannedPipeFluids: ReadonlyMap<string, PlannedFluidTile>
): boolean {
  const self = plannedPipeFluids.get(tileKey(gx, gz));
  if (self && self.fluidId !== expectedFluidId) return true;
  for (let d = 0; d < 4; d++) {
    const nb = plannedPipeFluids.get(tileKey(gx + CAPYTORIO_DIR_DX[d], gz + CAPYTORIO_DIR_DZ[d]));
    if (nb && nb.fluidId !== expectedFluidId) return true;
  }
  return false;
}

function recordPlannedPipeDragFluids(
  plannedPipeFluids: Map<string, PlannedFluidTile>,
  pipe: PlannedPipeDrag,
  fluidId: CapytorioFluidId
): void {
  // `pipe.path` contains only surface `pipe` tiles and `pipe_to_ground` entry/exit mouth tiles
  // (never buried interior underground tunnel span tiles).
  for (let i = 0; i < pipe.path.length; i++) {
    const pt = pipe.path[i];
    plannedPipeFluids.set(tileKey(pt.gx, pt.gz), { gx: pt.gx, gz: pt.gz, fluidId });
  }
}

function seedBayPlannedPipeFluids(
  stamp: InstantiatedTutorialStamp,
  plannedPipeFluids: Map<string, PlannedFluidTile>
): void {
  const pipeMachines = new Map<
    string,
    { gx: number; gz: number; toolId: 'pipe' | 'pipe_to_ground'; dir: CapytorioDirection }
  >();
  for (let i = 0; i < stamp.machines.length; i++) {
    const m = stamp.machines[i];
    if (m.toolId === 'pipe' || m.toolId === 'pipe_to_ground') {
      pipeMachines.set(tileKey(m.gx, m.gz), {
        gx: m.gx,
        gz: m.gz,
        toolId: m.toolId,
        dir: m.dir,
      });
    }
  }
  if (pipeMachines.size === 0) return;

  const queue: PlannedFluidTile[] = [];
  const visit = (gx: number, gz: number, fluidId: CapytorioFluidId): void => {
    const k = tileKey(gx, gz);
    if (plannedPipeFluids.has(k)) return;
    const entry: PlannedFluidTile = { gx, gz, fluidId };
    plannedPipeFluids.set(k, entry);
    queue.push(entry);
  };

  for (let i = 0; i < stamp.ports.length; i++) {
    const p = stamp.ports[i];
    if (p.kind === 'pipe' && p.resourceTag) {
      const fluidId = p.resourceTag as CapytorioFluidId;
      visit(p.gx, p.gz, fluidId);
      // Tag the 1-tile exterior apron tile outside each fluid port (without BFS-expanding)
      // so different-fluid intra-spine pipes cannot run orthogonally adjacent to an unconnected
      // fluid port's exterior entry/exit tile and seal it off under `tempFluidBlocked`.
      const apron = getPortApron(p);
      const ak = tileKey(apron.gx, apron.gz);
      if (!plannedPipeFluids.has(ak)) {
        plannedPipeFluids.set(ak, { gx: apron.gx, gz: apron.gz, fluidId });
      }
    }
  }

  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    const curMachine = pipeMachines.get(tileKey(cur.gx, cur.gz));
    if (!curMachine || curMachine.toolId === 'pipe') {
      for (let d = 0; d < 4; d++) {
        const nx = cur.gx + CAPYTORIO_DIR_DX[d];
        const nz = cur.gz + CAPYTORIO_DIR_DZ[d];
        const nb = pipeMachines.get(tileKey(nx, nz));
        if (!nb) continue;
        if (nb.toolId === 'pipe') {
          visit(nx, nz, cur.fluidId);
        } else {
          const mouthDir = ((nb.dir + 2) & 3) as CapytorioDirection;
          if (nx + CAPYTORIO_DIR_DX[mouthDir] === cur.gx && nz + CAPYTORIO_DIR_DZ[mouthDir] === cur.gz) {
            visit(nx, nz, cur.fluidId);
          }
        }
      }
    } else {
      const mouthDir = ((curMachine.dir + 2) & 3) as CapytorioDirection;
      const mx = cur.gx + CAPYTORIO_DIR_DX[mouthDir];
      const mz = cur.gz + CAPYTORIO_DIR_DZ[mouthDir];
      if (pipeMachines.has(tileKey(mx, mz))) {
        visit(mx, mz, cur.fluidId);
      }
      const udx = CAPYTORIO_DIR_DX[curMachine.dir];
      const udz = CAPYTORIO_DIR_DZ[curMachine.dir];
      for (let s = 1; s <= 10; s++) {
        const px = cur.gx + udx * s;
        const pz = cur.gz + udz * s;
        const partner = pipeMachines.get(tileKey(px, pz));
        if (partner && partner.toolId === 'pipe_to_ground' && partner.dir === mouthDir) {
          visit(px, pz, cur.fluidId);
          break;
        }
      }
    }
  }
}

function routePipeBetweenPorts(
  engine: CapytorioFactoryEngine,
  from: GridCoord,
  to: GridCoord,
  label: string,
  reserved: Set<string>,
  softAvoid: ReadonlySet<string>,
  expectedFluidId?: CapytorioFluidId,
  maxExpansions: number = 12000,
  plannedPipeFluids?: Map<string, PlannedFluidTile>
): PlannedPipeDrag | null {
  if (
    plannedPipeFluids &&
    expectedFluidId &&
    (isAdjacentToDifferentPlannedFluid(from.gx, from.gz, expectedFluidId, plannedPipeFluids) ||
      isAdjacentToDifferentPlannedFluid(to.gx, to.gz, expectedFluidId, plannedPipeFluids))
  ) {
    return null;
  }

  const tempFluidBlocked: string[] = [];
  if (plannedPipeFluids && expectedFluidId) {
    for (const entry of plannedPipeFluids.values()) {
      if (entry.fluidId === expectedFluidId) continue;
      for (let d = 0; d < 4; d++) {
        const nk = tileKey(entry.gx + CAPYTORIO_DIR_DX[d], entry.gz + CAPYTORIO_DIR_DZ[d]);
        if (!reserved.has(nk)) {
          reserved.add(nk);
          tempFluidBlocked.push(nk);
        }
      }
    }
  }

  const startKey = tileKey(from.gx, from.gz);
  const goalKey = tileKey(to.gx, to.gz);
  let hadStart = false;
  let hadGoal = false;
  let routed: ReturnType<typeof routePipeWithUndergrounds> = null;
  try {
    hadStart = reserved.delete(startKey);
    hadGoal = reserved.delete(goalKey);
    routed = routePipeWithUndergrounds(
      engine,
      from,
      to,
      reserved,
      maxExpansions,
      10,
      softAvoid,
      14,
      true,
      expectedFluidId ?? null
    );
  } finally {
    if (hadStart) reserved.add(startKey);
    if (hadGoal) reserved.add(goalKey);
    for (let i = 0; i < tempFluidBlocked.length; i++) {
      reserved.delete(tempFluidBlocked[i]);
    }
  }

  if (!routed || routed.path.length === 0) return null;
  for (let i = 0; i < routed.path.length; i++) {
    reserved.add(tileKey(routed.path[i].gx, routed.path[i].gz));
  }
  if (routed.tunnels.length > 0) {
    reservePipeTunnelSpans(reserved, routed.tunnels);
  }
  const drag: PlannedPipeDrag = {
    kind: 'drag_pipe_line',
    label,
    path: routed.path,
    tunnels: routed.tunnels,
  };
  if (plannedPipeFluids && expectedFluidId) {
    recordPlannedPipeDragFluids(plannedPipeFluids, drag, expectedFluidId);
  }
  return drag;
}

function collectLiveLabAnchors(
  engine: CapytorioFactoryEngine,
  existingLabAnchors?: readonly GridCoord[]
): GridCoord[] {
  if (existingLabAnchors && existingLabAnchors.length > 0) {
    return [...existingLabAnchors];
  }
  const anchors: GridCoord[] = [];
  for (const m of engine.machines.values()) {
    if (m.type === 'lab' && (m.variantItemId ?? 'lab') === 'lab') {
      anchors.push({ gx: m.gx, gz: m.gz });
    }
  }
  return anchors;
}

function resolveLabTargetPortForPurpleYellow(
  engine: CapytorioFactoryEngine,
  existingLabAnchors?: readonly GridCoord[]
): {
  labAnchors: GridCoord[];
  purpleYellowPort: ResolvedStampPort | null;
  militaryPort: ResolvedStampPort | null;
  bluePort: ResolvedStampPort | null;
  targetPort: ResolvedStampPort | null;
} {
  const labAnchors = collectLiveLabAnchors(engine, existingLabAnchors);
  const detected =
    labAnchors.length > 0 ? detectLabArrayPortsFromEngine(engine, labAnchors) : null;
  const targetPort =
    detected?.purpleYellowPort ??
    detected?.bluePort ??
    detected?.militaryPort ??
    null;
  return {
    labAnchors,
    purpleYellowPort: detected?.purpleYellowPort ?? null,
    militaryPort: detected?.militaryPort ?? null,
    bluePort: detected?.bluePort ?? null,
    targetPort,
  };
}

interface StageMainBusContext {
  segment: SpineSegment;
  activeBusRanges: Map<CapytorioItemId, { minS: number; maxS: number }>;
  activeBusLanesByItem: Map<CapytorioItemId, Array<{ laneIndex: number; minS: number; maxS: number }>>;
  fluidChaseBlocked: ReadonlySet<string>;
  fluidChaseSoftAvoid: ReadonlySet<string>;
  usedBusSplitterKeys: Set<string>;
  behindModuleStrips?: readonly BehindModuleExclusionStrip[];
}

function extendLiveMainBusForStage(
  engine: CapytorioFactoryEngine,
  rootSegment: SpineSegment | null,
  maxS: number,
  reserved: Set<string>,
  behindModuleStrips?: readonly BehindModuleExclusionStrip[],
  addedBusDemandPerSec?: Partial<Record<'iron_plate' | 'copper_plate', number>>
): { context: StageMainBusContext; busActions: ScienceTutorialAction[] } | null {
  if (!rootSegment || rootSegment.corridorWidth < 12) return null;
  const inferred = inferLiveSpineFromEngine(engine);
  const fluidChaseBlocked = new Set<string>();
  const fluidChaseSoftAvoid = new Set<string>();
  reserveCorridorFluidChase(rootSegment, -16, maxS + 48, fluidChaseBlocked);
  reserveCorridorFluidChase(rootSegment, -16, maxS + 48, fluidChaseSoftAvoid);
  reserveCorridorExpansionAndSetbackLanes(rootSegment, -16, maxS + 48, fluidChaseSoftAvoid);
  const activeBusRanges = new Map<CapytorioItemId, { minS: number; maxS: number }>();
  const activeBusLanesByItem = new Map<
    CapytorioItemId,
    Array<{ laneIndex: number; minS: number; maxS: number }>
  >();
  const busActions: ScienceTutorialAction[] = [];

  const usedBusSplitterKeys = new Set<string>();

  for (const itemId of ['iron_plate', 'copper_plate', 'steel_plate', 'electronic_circuit'] as const) {
    const detectedList = inferred.activeBusLanesByItem.get(itemId);
    const liveList: InferredLiveBusLane[] =
      detectedList && detectedList.length > 0
        ? detectedList
        : inferred.activeBusLanes.has(itemId)
          ? [inferred.activeBusLanes.get(itemId)!]
          : [];
    if (liveList.length === 0) continue;

    const extendedLive: InferredLiveBusLane[] = [];
    const trackedLanes: Array<{ laneIndex: number; minS: number; maxS: number }> = [];

    for (let li = 0; li < liveList.length; li++) {
      const live = liveList[li];
      const laneIdx = live.laneIndex ?? li;
      const ext = ensureAndExtendMainBus(engine, rootSegment, itemId, live, {
        desiredMaxS: maxS,
        reserved,
        usedBusSplitterKeys,
        laneIndex: laneIdx,
      });
      if (ext.extended) {
        busActions.push(...ext.drags);
      }
      extendedLive.push({ ...live, maxS: ext.maxS, laneIndex: laneIdx });
      trackedLanes.push({ laneIndex: laneIdx, minS: ext.minS, maxS: ext.maxS });
    }

    // Auto-expand Iron / Copper Main Bus into parallel Lane 2+ (`t=6` Iron / `t=11` Copper) when
    // cumulative live + stage demand exceeds a single belt (`13.2 items/s`) on 30-tile corridors!
    if (itemId === 'iron_plate' || itemId === 'copper_plate') {
      const addedDemand = addedBusDemandPerSec?.[itemId] ?? 0;
      const exp = planMainBusExpansionLaneIfNeeded(
        engine,
        rootSegment,
        itemId,
        extendedLive,
        addedDemand,
        maxS,
        reserved,
        usedBusSplitterKeys
      );
      if (exp.expanded) {
        for (const tk of exp.tunnelTileKeys) usedBusSplitterKeys.add(`tunnel:${tk}`);
        busActions.push(...exp.actions);
        trackedLanes.push({ laneIndex: exp.laneIndex, minS: exp.minS, maxS: exp.maxS });
      }
    }

    activeBusRanges.set(itemId, { minS: trackedLanes[0].minS, maxS: trackedLanes[0].maxS });
    activeBusLanesByItem.set(itemId, trackedLanes);
  }

  return {
    context: {
      segment: rootSegment,
      activeBusRanges,
      activeBusLanesByItem,
      fluidChaseBlocked,
      fluidChaseSoftAvoid,
      usedBusSplitterKeys,
      behindModuleStrips,
    },
    busActions,
  };
}

function tryRouteFluidViaChase(
  engine: CapytorioFactoryEngine,
  segment: SpineSegment | null,
  fluidId: 'sulfuric_acid' | 'lubricant',
  src: ResolvedStampPort,
  destinations: ReadonlyArray<{ port: ResolvedStampPort; label: string }>,
  reserved: Set<string>,
  softAvoid: ReadonlySet<string>,
  plannedPipeFluids: Map<string, PlannedFluidTile>
): { trunkDrag: PlannedPipeDrag; srcSpur: PlannedPipeDrag; dstSpurs: PlannedPipeDrag[] } | null {
  if (!segment || segment.corridorWidth < 12 || destinations.length === 0) return null;
  const srcS = worldToSpineLocal(segment, src.gx, src.gz).s;
  const dstSs = destinations.map((d) => worldToSpineLocal(segment, d.port.gx, d.port.gz).s);
  const allSs = [srcS, ...dstSs];
  const minS = Math.min(...allSs);
  const maxS = Math.max(...allSs);
  if (maxS - minS < 4) return null;

  const tryRes = new Set<string>(reserved);
  const tryFluids = new Map<string, PlannedFluidTile>(plannedPipeFluids);
  const chase = planCorridorFluidChasePipe(
    engine,
    segment,
    fluidId,
    minS,
    maxS,
    allSs,
    tryRes,
    `${fluidId === 'sulfuric_acid' ? 'Sulfuric Acid' : 'Lubricant'} Main Pipe`
  );
  if (!chase.ok || !chase.pipeDrag) return null;
  recordPlannedPipeDragFluids(tryFluids, chase.pipeDrag, fluidId);

  const srcTee = spineLocalToWorld(segment, srcS, chase.laneT);
  const srcSpur = routePipeBetweenPorts(
    engine,
    { gx: src.gx, gz: src.gz },
    srcTee,
    `Connect ${fluidId === 'sulfuric_acid' ? 'Sulfuric Acid' : 'Lubricant'} Output Pipe`,
    tryRes,
    softAvoid,
    fluidId,
    12000,
    tryFluids
  );
  if (!srcSpur) return null;

  const dstSpurs: PlannedPipeDrag[] = [];
  for (let i = 0; i < destinations.length; i++) {
    const dstTee = spineLocalToWorld(segment, dstSs[i], chase.laneT);
    const spur = routePipeBetweenPorts(
      engine,
      dstTee,
      { gx: destinations[i].port.gx, gz: destinations[i].port.gz },
      destinations[i].label,
      tryRes,
      softAvoid,
      fluidId,
      12000,
      tryFluids
    );
    if (!spur) return null;
    dstSpurs.push(spur);
  }

  reserved.clear();
  for (const k of tryRes) reserved.add(k);
  plannedPipeFluids.clear();
  for (const [k, v] of tryFluids) plannedPipeFluids.set(k, v);
  return { trunkDrag: chase.pipeDrag, srcSpur, dstSpurs };
}

function planExternalTapIfLive(
  engine: CapytorioFactoryEngine,
  itemId: CapytorioItemId,
  displayName: string,
  destPort: ResolvedStampPort,
  reserved: Set<string>,
  powerNodes: PlannedPowerNode[],
  tappedSources: Set<string>,
  softAvoid: ReadonlySet<string>,
  poleBudget: ReturnType<typeof createTutorialPoleBudget>,
  busContext?: StageMainBusContext | null
): ScienceTutorialAction[] {
  const busLanes = busContext?.activeBusLanesByItem.get(itemId);
  if (busContext && busLanes && busLanes.length > 0) {
    for (let li = busLanes.length - 1; li >= 0; li--) {
      const lane = busLanes[li];
      const busTap = planCorridorBusTapOff(
        engine,
        busContext.segment,
        itemId,
        lane.minS,
        lane.maxS,
        destPort,
        reserved,
        softAvoid,
        busContext.fluidChaseBlocked,
        busContext.usedBusSplitterKeys,
        `Tap ${displayName} off Main Bus`,
        undefined,
        lane.laneIndex
      );
      if (busTap.ok) {
        return [...busTap.actions];
      }
    }
  }

  const actions: ScienceTutorialAction[] = [];
  const tap = buildPlateSplitterTapAndBeltActions(
    engine,
    itemId,
    displayName,
    destPort,
    reserved,
    powerNodes,
    tappedSources,
    softAvoid,
    poleBudget,
    undefined,
    true,
    busContext?.segment.spineDir,
    busContext?.behindModuleStrips
  );
  if (tap) {
    actions.push(...tap.actions);
  }
  return actions;
}

function planHalfBeltExternalTapsIfLive(
  engine: CapytorioFactoryEngine,
  segmentById: ReadonlyMap<string, SpineSegment>,
  fallbackSegment: SpineSegment,
  bay: PlacedSpineBay | null | undefined,
  portId: string,
  itemA: CapytorioItemId,
  labelA: string,
  itemB: CapytorioItemId,
  labelB: string,
  beltTool: 'transport_belt' | 'fast_transport_belt' | 'express_transport_belt' | 'turbo_transport_belt',
  reserved: Set<string>,
  powerNodes: PlannedPowerNode[],
  tappedSources: Set<string>,
  softAvoid: ReadonlySet<string>,
  poleBudget: ReturnType<typeof createTutorialPoleBudget>,
  busContext?: StageMainBusContext | null
): ScienceTutorialAction[] {
  if (!bay) return [];
  const port = findPort(bay.instance, portId);
  if (!port) return [];
  const seg = segmentById.get(bay.segmentId) ?? fallbackSegment;
  const merge = planCorridorHalfBeltMerge(
    seg,
    bay.side,
    { gx: port.gx, gz: port.gz },
    itemA,
    itemB,
    beltTool
  );
  const buildShiftedMerge = (inset: number): {
    machines: PlannedMachineBuild[];
    entryA: { coord: GridCoord; dir: CapytorioDirection };
    entryB: { coord: GridCoord; dir: CapytorioDirection };
  } => {
    if (inset === 0) {
      return {
        machines: merge.machines,
        entryA: { coord: merge.entryA.coord, dir: merge.entryA.dir },
        entryB: { coord: merge.entryB.coord, dir: merge.entryB.dir },
      };
    }
    const mdx = CAPYTORIO_DIR_DX[merge.mergeDir];
    const mdz = CAPYTORIO_DIR_DZ[merge.mergeDir];
    const shiftedMachines: PlannedMachineBuild[] = merge.machines.map((m) => ({
      ...m,
      gx: m.gx - mdx * inset,
      gz: m.gz - mdz * inset,
    }));
    for (let k = 0; k < inset; k++) {
      shiftedMachines.push({
        kind: 'place_machine',
        label: `${itemA}+${itemB} Belt Bridge`,
        machineType: 'belt',
        toolId: beltTool,
        gx: merge.mergeWorld.gx - mdx * k,
        gz: merge.mergeWorld.gz - mdz * k,
        dir: merge.mergeDir,
      });
    }
    return {
      machines: shiftedMachines,
      entryA: {
        coord: { gx: merge.entryA.coord.gx - mdx * inset, gz: merge.entryA.coord.gz - mdz * inset },
        dir: merge.entryA.dir,
      },
      entryB: {
        coord: { gx: merge.entryB.coord.gx - mdx * inset, gz: merge.entryB.coord.gz - mdz * inset },
        dir: merge.entryB.dir,
      },
    };
  };

  let chosenMerge: ReturnType<typeof buildShiftedMerge> | null = null;
  for (const inset of [0, 1]) {
    const cand = buildShiftedMerge(inset);
    const fits = cand.machines.every(
      (m) =>
        !reserved.has(tileKey(m.gx, m.gz)) &&
        engine.canFootprintFit(m.gx, m.gz, 1, 1, undefined, false, false)
    );
    if (fits) {
      chosenMerge = cand;
      break;
    }
  }

  if (chosenMerge) {
    const addedKeys: string[] = [];
    for (let i = 0; i < chosenMerge.machines.length; i++) {
      const k = tileKey(chosenMerge.machines[i].gx, chosenMerge.machines[i].gz);
      if (!reserved.has(k)) {
        reserved.add(k);
        addedKeys.push(k);
      }
    }
    const approachA = getMergeApproachCoord(chosenMerge.entryA);
    const approachB = getMergeApproachCoord(chosenMerge.entryB);
    const tapA = planExternalTapIfLive(
      engine,
      itemA,
      labelA,
      { ...port, gx: approachA.gx, gz: approachA.gz, dir: chosenMerge.entryA.dir },
      reserved,
      powerNodes,
      tappedSources,
      softAvoid,
      poleBudget,
      busContext
    );
    const tapB = planExternalTapIfLive(
      engine,
      itemB,
      labelB,
      { ...port, gx: approachB.gx, gz: approachB.gz, dir: chosenMerge.entryB.dir },
      reserved,
      powerNodes,
      tappedSources,
      softAvoid,
      poleBudget,
      busContext
    );
    if (tapA.length > 0 || tapB.length > 0) {
      return [...chosenMerge.machines, ...tapA, ...tapB];
    }
    for (let i = 0; i < addedKeys.length; i++) {
      reserved.delete(addedKeys[i]);
    }
    return [];
  }

  // Fallback if merge margin is obstructed: tap whichever live source fits directly into the port
  const directA = planExternalTapIfLive(
    engine,
    itemA,
    labelA,
    port,
    reserved,
    powerNodes,
    tappedSources,
    softAvoid,
    poleBudget,
    busContext
  );
  if (directA.length > 0) return directA;
  return planExternalTapIfLive(
    engine,
    itemB,
    labelB,
    port,
    reserved,
    powerNodes,
    tappedSources,
    softAvoid,
    poleBudget,
    busContext
  );
}

function planLiveFluidTapIfPresent(
  engine: CapytorioFactoryEngine,
  fluidId: CapytorioFluidId,
  label: string,
  destPort: ResolvedStampPort,
  reserved: Set<string>,
  softAvoid: ReadonlySet<string>,
  plannedPipeFluids?: Map<string, PlannedFluidTile>,
  powerNodes?: PlannedPowerNode[],
  poleBudget?: ReturnType<typeof createTutorialPoleBudget>
): ScienceTutorialAction[] {
  engine.ensureFluidNetworkSynced();

  const seen = new Set<string>();
  const candidates: Array<{ tile: GridCoord; dist: number; machineId: number }> = [];

  for (const m of engine.machines.values()) {
    const v = m.variantItemId;
    const isCarrierVariant = v === 'pipe' || v === 'pipe_to_ground' || v === 'storage_tank';
    const isLiveFluidCarrier =
      isCarrierVariant &&
      (engine.fluidNetwork.getActiveFluidIdForMachine(m.id) === fluidId ||
        Boolean(m.fluidBoxes?.some((fb) => fb.fluidId === fluidId)));
    const isWaterPump = fluidId === 'water' && v === 'offshore_pump';
    const isCrudePumpjack = fluidId === 'crude_oil' && v === 'pumpjack';
    const isAdvancedRefinery =
      (fluidId === 'heavy_oil' || fluidId === 'light_oil' || fluidId === 'petroleum_gas') &&
      v === 'oil_refinery' &&
      m.recipeId === 'advanced_oil_processing';
    if (!isLiveFluidCarrier && !isWaterPump && !isCrudePumpjack && !isAdvancedRefinery) continue;

    const templates = getMachineFluidBoxTemplates(
      m.type,
      v,
      m.gx,
      m.gz,
      m.dir,
      m.recipeId,
      engine.surfaceId,
      true,
      Boolean(m.flipped),
      m.turretDir8,
      m.fluidOutputScale ?? 1
    );
    for (let ti = 0; ti < templates.length; ti++) {
      const tpl = templates[ti];
      const boxMatches = isLiveFluidCarrier
        ? tpl.filterFluidId === fluidId || tpl.filterFluidId === null
        : tpl.role === 'output' && tpl.filterFluidId === fluidId;
      if (!boxMatches) continue;
      for (let pi = 0; pi < tpl.ports.length; pi++) {
        const port = tpl.ports[pi];
        const nx = port.gx + CAPYTORIO_DIR_DX[port.outDir];
        const nz = port.gz + CAPYTORIO_DIR_DZ[port.outDir];
        const k = tileKey(nx, nz);
        if (seen.has(k) || reserved.has(k)) continue;
        if (
          plannedPipeFluids &&
          isAdjacentToDifferentPlannedFluid(nx, nz, fluidId, plannedPipeFluids)
        ) {
          continue;
        }
        if (!engine.canFootprintFit(nx, nz, 1, 1, undefined, false, false)) continue;
        if (
          !engine.fluidNetwork.checkFluidMixingForPlacement(
            'chest',
            'pipe',
            nx,
            nz,
            0,
            undefined,
            undefined,
            fluidId
          ).ok
        ) {
          continue;
        }
        seen.add(k);
        candidates.push({
          tile: { gx: nx, gz: nz },
          dist: Math.abs(nx - destPort.gx) + Math.abs(nz - destPort.gz),
          machineId: m.id,
        });
      }
    }
  }

  if (candidates.length === 0) return [];
  candidates.sort((a, b) => a.dist - b.dist);

  // Prefer distinct source machines first before retrying alternate ports on the same machine
  const ordered: Array<{ tile: GridCoord; dist: number; machineId: number }> = [];
  const seenMachine = new Set<number>();
  const deferred: Array<{ tile: GridCoord; dist: number; machineId: number }> = [];
  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    if (!seenMachine.has(c.machineId)) {
      seenMachine.add(c.machineId);
      ordered.push(c);
    } else {
      deferred.push(c);
    }
  }
  for (let i = 0; i < deferred.length && ordered.length < 4; i++) {
    ordered.push(deferred[i]);
  }

  const maxTries = Math.min(4, ordered.length);
  for (let i = 0; i < maxTries; i++) {
    const srcTile = ordered[i].tile;
    const dist = ordered[i].dist;
    const maxAxis = Math.max(Math.abs(srcTile.gx - destPort.gx), Math.abs(srcTile.gz - destPort.gz));
    if (maxAxis > 245 && powerNodes) {
      const tempFluidBlocked: string[] = [];
      if (plannedPipeFluids) {
        if (
          isAdjacentToDifferentPlannedFluid(srcTile.gx, srcTile.gz, fluidId, plannedPipeFluids) ||
          isAdjacentToDifferentPlannedFluid(destPort.gx, destPort.gz, fluidId, plannedPipeFluids)
        ) {
          continue;
        }
        for (const entry of plannedPipeFluids.values()) {
          if (entry.fluidId === fluidId) continue;
          for (let d = 0; d < 4; d++) {
            const nk = tileKey(entry.gx + CAPYTORIO_DIR_DX[d], entry.gz + CAPYTORIO_DIR_DZ[d]);
            if (!reserved.has(nk)) {
              reserved.add(nk);
              tempFluidBlocked.push(nk);
            }
          }
        }
      }
      let pumped: ReturnType<typeof buildPumpedPipeActions> = null;
      try {
        pumped = buildPumpedPipeActions(
          engine,
          srcTile,
          { gx: destPort.gx, gz: destPort.gz },
          reserved,
          powerNodes,
          poleBudget,
          label,
          `Pumping ${fluidId.replace(/_/g, ' ')} with inline booster relays so long-distance fluid segments stay pressurized.`,
          softAvoid,
          fluidId
        );
      } finally {
        for (let bi = 0; bi < tempFluidBlocked.length; bi++) {
          reserved.delete(tempFluidBlocked[bi]);
        }
      }
      if (pumped && pumped.length > 0) {
        if (plannedPipeFluids) {
          for (let pi = 0; pi < pumped.length; pi++) {
            const act = pumped[pi];
            if (act.kind === 'drag_pipe_line') {
              recordPlannedPipeDragFluids(plannedPipeFluids, act, fluidId);
            }
          }
        }
        return pumped;
      }
    }
    const maxExpansions =
      dist > 180 ? 220000 : dist > 100 ? 140000 : dist > 50 ? 64000 : 32000;
    let pipe = routePipeBetweenPorts(
      engine,
      srcTile,
      { gx: destPort.gx, gz: destPort.gz },
      label,
      reserved,
      softAvoid,
      fluidId,
      maxExpansions,
      plannedPipeFluids
    );
    if (!pipe && softAvoid.size > 0 && dist > 140) {
      pipe = routePipeBetweenPorts(
        engine,
        srcTile,
        { gx: destPort.gx, gz: destPort.gz },
        label,
        reserved,
        new Set<string>(),
        fluidId,
        maxExpansions,
        plannedPipeFluids
      );
    }
    if (pipe) return [pipe];
  }
  return [];
}

/**
 * 13x12 Zero-Mixing Advanced Oil Processing + Solid Fuel Complex (`allowMirror: false`):
 * - `oil_refinery` (`5x5`, `advanced_oil_processing`) at `(4..8, 6..10)`:
 *   - `water_in` at `(5, 11)` and `crude_oil_in` at `(7, 11)` (1-tile air gap at `(6, 11)`)
 *   - `heavy_oil_out` along `(0..4, 5)` -> Yellow Science Lubricant
 *   - `light_oil_out` via `(6, 5)->(6, 4)` into `solid_fuel_from_light_oil` (`6..8, 1..3`) and branch `(5, 4..0)` -> Space Rocket Fuel
 *   - `petroleum_gas_out` along `(8..12, 5)` buffered by a 25k `storage_tank` at `(10..12, 7..9)` via `(10, 6)`
 * - 100% air-gapped between all 5 fluids (`water`, `crude_oil`, `heavy_oil`, `light_oil`, `petroleum_gas`).
 */
export const ADVANCED_OIL_SOLID_FUEL_STAMP: TutorialStampSpec = {
  id: 'science_advanced_oil_solid_fuel',
  name: 'Advanced Oil Processing & Solid Fuel Complex',
  width: 13,
  height: 12,
  allowMirror: false,
  entries: [
    {
      machineType: 'assembler',
      toolId: 'oil_refinery',
      lx: 4,
      lz: 6,
      dir: 0,
      label: 'Advanced Oil Refinery',
      recipeId: 'advanced_oil_processing',
      thought:
        'Advanced Oil Processing cracks Crude Oil + Water into Heavy Oil (Lubricant), Light Oil (Solid/Rocket Fuel), and Petroleum Gas.',
    },
    {
      machineType: 'assembler',
      toolId: 'chemical_plant',
      lx: 6,
      lz: 1,
      dir: 0,
      label: 'Solid Fuel Chemical Plant (Light Oil)',
      recipeId: 'solid_fuel_from_light_oil',
      thought:
        'Turning Light Oil into Solid Fuel uses the highest-yield recipe and feeds the Rocket Fuel bay automatically.',
    },
    {
      machineType: 'chest',
      toolId: 'storage_tank',
      lx: 10,
      lz: 7,
      dir: 0,
      label: 'Petroleum Gas Surge Tank',
      thought:
        'Buffering surplus Petroleum Gas keeps Heavy Oil and Light Oil flowing continuously.',
    },
    // Intake pipes (1-tile air gap at (6, 11))
    { machineType: 'chest', toolId: 'pipe', lx: 5, lz: 11, dir: 0, label: 'Adv Oil Water Intake' },
    { machineType: 'chest', toolId: 'pipe', lx: 7, lz: 11, dir: 0, label: 'Adv Oil Crude Intake' },
    // Heavy oil manifold (0..4, 5)
    { machineType: 'chest', toolId: 'pipe', lx: 4, lz: 5, dir: 0, label: 'Heavy Oil Pipe #1' },
    { machineType: 'chest', toolId: 'pipe', lx: 3, lz: 5, dir: 0, label: 'Heavy Oil Pipe #2' },
    { machineType: 'chest', toolId: 'pipe', lx: 2, lz: 5, dir: 0, label: 'Heavy Oil Pipe #3' },
    { machineType: 'chest', toolId: 'pipe', lx: 1, lz: 5, dir: 0, label: 'Heavy Oil Pipe #4' },
    { machineType: 'chest', toolId: 'pipe', lx: 0, lz: 5, dir: 0, label: 'Heavy Oil Out' },
    // Light oil manifold (6, 5) -> (6, 4) -> chem plant in0 (6, 3) + branch (5, 4..0)
    { machineType: 'chest', toolId: 'pipe', lx: 6, lz: 5, dir: 0, label: 'Light Oil Riser #1' },
    { machineType: 'chest', toolId: 'pipe', lx: 6, lz: 4, dir: 0, label: 'Light Oil Riser #2' },
    { machineType: 'chest', toolId: 'pipe', lx: 5, lz: 4, dir: 0, label: 'Light Oil Branch #1' },
    { machineType: 'chest', toolId: 'pipe', lx: 5, lz: 3, dir: 0, label: 'Light Oil Branch #2' },
    { machineType: 'chest', toolId: 'pipe', lx: 5, lz: 2, dir: 0, label: 'Light Oil Branch #3' },
    { machineType: 'chest', toolId: 'pipe', lx: 5, lz: 1, dir: 0, label: 'Light Oil Branch #4' },
    { machineType: 'chest', toolId: 'pipe', lx: 5, lz: 0, dir: 0, label: 'Light Oil Out' },
    // Petroleum gas manifold (8..12, 5) + tank feed (10, 6)
    { machineType: 'chest', toolId: 'pipe', lx: 8, lz: 5, dir: 0, label: 'Petroleum Gas Pipe #1' },
    { machineType: 'chest', toolId: 'pipe', lx: 9, lz: 5, dir: 0, label: 'Petroleum Gas Pipe #2' },
    { machineType: 'chest', toolId: 'pipe', lx: 10, lz: 5, dir: 0, label: 'Petroleum Gas Pipe #3' },
    { machineType: 'chest', toolId: 'pipe', lx: 11, lz: 5, dir: 0, label: 'Petroleum Gas Pipe #4' },
    { machineType: 'chest', toolId: 'pipe', lx: 12, lz: 5, dir: 0, label: 'Petroleum Gas Out' },
    { machineType: 'chest', toolId: 'pipe', lx: 10, lz: 6, dir: 0, label: 'Petroleum Gas Tank Feed' },
    // Solid fuel output inserter & belt (9, 2) -> (10, 2..0) -> (12, 0)
    { machineType: 'inserter', toolId: 'fast_inserter', lx: 9, lz: 2, dir: 1, label: 'Solid Fuel Output Inserter' },
    { machineType: 'belt', toolId: 'fast_transport_belt', lx: 10, lz: 2, dir: 0, label: 'Solid Fuel Out Belt #1' },
    { machineType: 'belt', toolId: 'fast_transport_belt', lx: 10, lz: 1, dir: 0, label: 'Solid Fuel Out Belt #2' },
    { machineType: 'belt', toolId: 'fast_transport_belt', lx: 10, lz: 0, dir: 1, label: 'Solid Fuel Out Belt #3' },
    { machineType: 'belt', toolId: 'fast_transport_belt', lx: 11, lz: 0, dir: 1, label: 'Solid Fuel Out Belt #4' },
    { machineType: 'belt', toolId: 'fast_transport_belt', lx: 12, lz: 0, dir: 1, label: 'Solid Fuel Out Belt #5' },
    // Medium poles (7x7 supply area, 9-tile wire reach; dist = 6.08 <= 9)
    { machineType: 'chest', toolId: 'medium_electric_pole', lx: 3, lz: 3, dir: 0, label: 'Adv Oil Pole W' },
    { machineType: 'chest', toolId: 'medium_electric_pole', lx: 9, lz: 4, dir: 0, label: 'Adv Oil Pole E' },
  ],
  ports: [
    { id: 'water_in', kind: 'pipe', flow: 'input', lx: 5, lz: 11, dir: 0 },
    { id: 'crude_oil_in', kind: 'pipe', flow: 'input', lx: 7, lz: 11, dir: 0 },
    { id: 'heavy_oil_out', kind: 'pipe', flow: 'output', lx: 0, lz: 5, dir: 3 },
    { id: 'light_oil_out', kind: 'pipe', flow: 'output', lx: 5, lz: 0, dir: 0 },
    { id: 'petroleum_gas_out', kind: 'pipe', flow: 'output', lx: 12, lz: 5, dir: 1 },
    { id: 'solid_fuel_out', kind: 'belt', flow: 'output', lx: 12, lz: 0, dir: 1, resourceTag: 'solid_fuel' },
    { id: 'power_in', kind: 'power', flow: 'bidirectional', lx: 3, lz: 3, dir: 0 },
  ],
};

export interface PlannedAdvancedOilWing {
  actions: ScienceTutorialAction[];
  heavyOilPort: ResolvedStampPort | null;
  lightOilPort: ResolvedStampPort | null;
  solidFuelOutPort: ResolvedStampPort | null;
}

/**
 * Ensures an `advanced_oil_processing` refinery and `solid_fuel_from_light_oil` plant exist on
 * Capys World before Yellow Science (`lubricant`) or Space Science (`rocket_fuel`) tries to tap
 * `heavy_oil`, `light_oil`, or `solid_fuel`. Places cleanly inside the spacious Petrochemical
 * District (near existing refineries if present, or 64 tiles clear of the Main Spine).
 */
export function planAdvancedOilAndSolidFuelWingIfNeeded(
  engine: CapytorioFactoryEngine,
  zoneMap: FactoryZoneMap,
  rootSegment: SpineSegment | null,
  reserved: Set<string>,
  powerNodes: PlannedPowerNode[],
  poleBudget: ReturnType<typeof createTutorialPoleBudget>,
  plannedPipeFluids?: Map<string, PlannedFluidTile>,
  requireSolidFuel: boolean = true
): PlannedAdvancedOilWing {
  let hasAdvRefinery = false;
  let hasSolidFuelPlant = false;
  let existingRefineryPos: GridCoord | null = null;
  let hasCrudeSource = false;

  for (const m of engine.machines.values()) {
    const v = m.variantItemId;
    if (v === 'oil_refinery') {
      if (!existingRefineryPos) existingRefineryPos = { gx: m.gx, gz: m.gz };
      if (m.recipeId === 'advanced_oil_processing') hasAdvRefinery = true;
    }
    if (v === 'chemical_plant' && (m.recipeId === 'solid_fuel_from_light_oil' || m.recipeId === 'solid_fuel_from_petroleum_gas' || m.recipeId === 'solid_fuel_from_heavy_oil')) {
      hasSolidFuelPlant = true;
    }
    if (v === 'pumpjack') {
      hasCrudeSource = true;
    }
  }

  if (hasAdvRefinery && (!requireSolidFuel || hasSolidFuelPlant)) {
    return { actions: [], heavyOilPort: null, lightOilPort: null, solidFuelOutPort: null };
  }
  if (!hasCrudeSource && !existingRefineryPos) {
    return { actions: [], heavyOilPort: null, lightOilPort: null, solidFuelOutPort: null };
  }

  const anchor: GridCoord = existingRefineryPos
    ? { gx: existingRefineryPos.gx + 16, gz: existingRefineryPos.gz }
    : rootSegment
      ? spineLocalToWorld(rootSegment, Math.max(rootSegment.nextSA, rootSegment.nextSB), rootSegment.corridorWidth + 64)
      : { gx: 64, gz: 0 };

  const search = searchSpacedStampPlacements(
    engine,
    ADVANCED_OIL_SOLID_FUEL_STAMP,
    anchor,
    48,
    reserved,
    zoneMap,
    {
      preferredClearance: 10,
      radiusSteps: [48, 76, 108],
      clearanceFallbacks: [10, 6, 2],
    }
  );
  if (search.candidates.length === 0) {
    return { actions: [], heavyOilPort: null, lightOilPort: null, solidFuelOutPort: null };
  }

  const inst = search.candidates[0].instance;
  reserveInstantiatedStamp(reserved, inst);

  const fluidMap = plannedPipeFluids ?? new Map<string, PlannedFluidTile>();
  const tagByLabel = (lbl: string): CapytorioFluidId | null => {
    if (lbl.includes('Water')) return 'water';
    if (lbl.includes('Crude')) return 'crude_oil';
    if (lbl.includes('Heavy Oil')) return 'heavy_oil';
    if (lbl.includes('Light Oil')) return 'light_oil';
    if (lbl.includes('Petroleum Gas')) return 'petroleum_gas';
    return null;
  };
  for (let i = 0; i < inst.machines.length; i++) {
    const m = inst.machines[i];
    if (m.toolId !== 'pipe' && m.toolId !== 'storage_tank') continue;
    const fid = tagByLabel(m.label);
    if (!fid) continue;
    if (m.toolId === 'storage_tank') {
      for (let dx = 0; dx < 3; dx++) {
        for (let dz = 0; dz < 3; dz++) {
          fluidMap.set(tileKey(m.gx + dx, m.gz + dz), { gx: m.gx + dx, gz: m.gz + dz, fluidId: fid });
        }
      }
    } else {
      fluidMap.set(tileKey(m.gx, m.gz), { gx: m.gx, gz: m.gz, fluidId: fid });
    }
  }

  const actions: ScienceTutorialAction[] = [
    ...convertStampToBuildActions(inst, reserved),
    ...connectBayPowerToGrid(engine, inst, powerNodes, reserved, poleBudget, zoneMap.runwayLogisticsAvoid),
  ];

  const waterIn = findPort(inst, 'water_in');
  const crudeIn = findPort(inst, 'crude_oil_in');
  const heavyOut = findPort(inst, 'heavy_oil_out');
  const lightOut = findPort(inst, 'light_oil_out');
  const petGasOut = findPort(inst, 'petroleum_gas_out');
  const solidFuelOut = findPort(inst, 'solid_fuel_out');

  if (waterIn) {
    actions.push(
      ...planLiveFluidTapIfPresent(
        engine,
        'water',
        'Tap Water to Advanced Oil Refinery',
        waterIn,
        reserved,
        zoneMap.runwayLogisticsAvoid,
        fluidMap,
        powerNodes,
        poleBudget
      )
    );
  }
  if (crudeIn) {
    actions.push(
      ...planLiveFluidTapIfPresent(
        engine,
        'crude_oil',
        'Tap Crude Oil to Advanced Oil Refinery',
        crudeIn,
        reserved,
        zoneMap.runwayLogisticsAvoid,
        fluidMap,
        powerNodes,
        poleBudget
      )
    );
  }
  if (petGasOut) {
    actions.push(
      ...planLiveFluidTapIfPresent(
        engine,
        'petroleum_gas',
        'Link Advanced Refinery Petroleum Gas to Petrochemical Manifold',
        petGasOut,
        reserved,
        zoneMap.runwayLogisticsAvoid,
        fluidMap,
        powerNodes,
        poleBudget
      )
    );
  }

  return {
    actions,
    heavyOilPort: heavyOut,
    lightOilPort: lightOut,
    solidFuelOutPort: solidFuelOut,
  };
}

// ---------------------------------------------------------------------------
// Stage 4 — Production (Purple) Science Spine Planner
// ---------------------------------------------------------------------------

/**
 * Plans Stage 4 (**Production / Purple Science**) along the unified dual-sided corridor spine:
 * - `rail` (1:1 Direct-Insertion `iron_stick -> rail`, fed by `iron_plate`, `stone`, `steel_plate`)
 * - `electric_furnace` (`steel_plate`, `advanced_circuit`, `stone_brick`)
 * - `productivity_module` (`advanced_circuit`, `electronic_circuit`)
 * - `production_science_pack` (`rail`, `electric_furnace`, `productivity_module`) -> Labs North Outer Belt (`purple_yellow_in` Lane 0)
 *
 * Adopts existing player-built machines cleanly without duplication and strictly protects ore patches.
 */
/**
 * Protects open fluid output nozzle tiles on existing live `oil_refinery` and `offshore_pump`
 * machines so Stage 4 belts/poles never seal off Heavy Oil or Water outlets needed by Stage 5.
 */
function reserveLiveFluidOutputPortAprons(
  engine: CapytorioFactoryEngine,
  reserved: Set<string>
): void {
  for (const m of engine.machines.values()) {
    const v = m.variantItemId;
    if (v !== 'oil_refinery' && v !== 'offshore_pump') continue;
    const templates = getMachineFluidBoxTemplates(
      m.type,
      v,
      m.gx,
      m.gz,
      m.dir,
      m.recipeId,
      engine.surfaceId,
      true,
      Boolean(m.flipped),
      m.turretDir8,
      m.fluidOutputScale ?? 1
    );
    for (let ti = 0; ti < templates.length; ti++) {
      const tpl = templates[ti];
      if (tpl.role !== 'output') continue;
      for (let pi = 0; pi < tpl.ports.length; pi++) {
        const port = tpl.ports[pi];
        const nx = port.gx + CAPYTORIO_DIR_DX[port.outDir];
        const nz = port.gz + CAPYTORIO_DIR_DZ[port.outDir];
        if (!engine.getMachineAt(nx, nz)) {
          reserved.add(tileKey(nx, nz));
        }
      }
    }
  }
}

interface StageDagSizing {
  getMachineCount: (recipeId: CapytorioRecipeId, min: number, max: number, fallback: number) => number;
  getOutputRate: (recipeId: CapytorioRecipeId, fallback: number) => number;
  getRawRate: (itemId: CapytorioItemId) => number;
}

function solveStageDagSizing(
  targetItem: CapytorioItemId,
  targetRatePerSec: number,
  policy: ReturnType<typeof createFactoryLibraryContext>['policy'],
  rawStopItems: readonly CapytorioItemId[]
): StageDagSizing {
  const dag = solveProductionDag(
    [{ itemId: targetItem, ratePerSec: targetRatePerSec }],
    {
      assemblerVariant: policy.assemblerTier,
      beltTier: policy.beltTier,
      rawResources: new Set<CapytorioItemId>(rawStopItems),
    }
  );
  const byRecipe = new Map<CapytorioRecipeId, { machineCount: number; outputRatePerSec: number }>();
  for (let i = 0; i < dag.nodes.length; i++) {
    const n = dag.nodes[i];
    byRecipe.set(n.recipeId, {
      machineCount: n.machineCount,
      outputRatePerSec: n.outputRatePerSec,
    });
  }
  const rawMap = new Map<CapytorioItemId, number>();
  for (let i = 0; i < dag.rawResources.length; i++) {
    const r = dag.rawResources[i];
    rawMap.set(r.itemId, (rawMap.get(r.itemId) ?? 0) + r.ratePerSec);
  }
  return {
    getMachineCount: (recipeId, min, max, fallback) => {
      const node = byRecipe.get(recipeId);
      if (!node || !Number.isFinite(node.machineCount) || node.machineCount <= 0) return fallback;
      return Math.max(min, Math.min(max, Math.ceil(node.machineCount)));
    },
    getOutputRate: (recipeId, fallback) => {
      const node = byRecipe.get(recipeId);
      if (!node || !Number.isFinite(node.outputRatePerSec) || node.outputRatePerSec <= 0) {
        return fallback;
      }
      return node.outputRatePerSec;
    },
    getRawRate: (itemId) => rawMap.get(itemId) ?? 0,
  };
}

export function planProductionScienceStageForEngine(
  engine: CapytorioFactoryEngine,
  existingLabAnchors?: readonly GridCoord[]
): ScienceTutorialPlanResult {
  const readiness = inspectScienceFactoryReadiness(engine);
  const labInfo = resolveLabTargetPortForPurpleYellow(engine, existingLabAnchors);
  if (labInfo.labAnchors.length === 0 || !labInfo.targetPort) {
    return {
      ok: false,
      plan: null,
      blockedReason:
        'No powered Research Lab array found. Build Red & Green Science Labs first before automating Production (Purple) Science.',
    };
  }

  const libCtx = createFactoryLibraryContext(engine, {
    searchCenter: readiness.factoryCenter,
    feederTargets: [readiness.factoryCenter],
  });
  const zoneMap = libCtx.supply.zoneMap;
  const rootSegment = libCtx.rootSegment;
  if (!rootSegment) {
    return {
      ok: false,
      plan: null,
      blockedReason:
        'Could not locate open dry land clear of ore patches for the Production (Purple) Science wing.',
    };
  }

  const policy = libCtx.policy;
  const stage4Dag = solveStageDagSizing(
    'production_science_pack',
    0.15,
    policy,
    ['iron_plate', 'copper_plate', 'steel_plate', 'stone', 'stone_brick', 'electronic_circuit', 'advanced_circuit']
  );
  const reserved = new Set<string>(libCtx.reservedTiles);
  reserveLiveFluidOutputPortAprons(engine, reserved);
  const powerNodes: PlannedPowerNode[] = getMainGridNodes(engine);
  const poleBudget = createTutorialPoleBudget(engine);
  const tappedSources = new Set<string>();

  const baysToPlace: SynthesizedBayPlan[] = [];
  const adoptedNotes: string[] = [];

  const railRes = resolveOrExpandSupply(
    engine,
    {
      itemId: 'rail',
      recipeId: 'rail',
      targetRatePerSec: 0,
      minMachineCount: 1,
      allowMallAdoption: false,
      sharedSupplier: true,
      placeOnSpine: false,
    },
    libCtx
  );
  const furnaceRes = resolveOrExpandSupply(
    engine,
    {
      itemId: 'electric_furnace',
      recipeId: 'electric_furnace',
      targetRatePerSec: 0,
      minMachineCount: 1,
      allowMallAdoption: false,
      sharedSupplier: true,
      placeOnSpine: false,
    },
    libCtx
  );
  const prodModRes = resolveOrExpandSupply(
    engine,
    {
      itemId: 'productivity_module',
      recipeId: 'productivity_module',
      targetRatePerSec: 0,
      minMachineCount: 1,
      allowMallAdoption: false,
      sharedSupplier: true,
      placeOnSpine: false,
    },
    libCtx
  );
  const purpleRes = resolveOrExpandSupply(
    engine,
    {
      itemId: 'production_science_pack',
      recipeId: 'production_science_pack',
      targetRatePerSec: 0,
      minMachineCount: 1,
      allowMallAdoption: false,
      placeOnSpine: false,
    },
    libCtx
  );

  const needRail = railRes.strategy === 'synthesize_new_bay';
  const needFurnace = furnaceRes.strategy === 'synthesize_new_bay';
  const needProdMod = prodModRes.strategy === 'synthesize_new_bay';
  const needPurple = purpleRes.strategy === 'synthesize_new_bay';

  if (needPurple) {
    baysToPlace.push(
      synthesizeSingleRowMultiInputBay({
        recipeId: 'production_science_pack',
        outputItemId: 'production_science_pack',
        solidInputs: [
          { itemId: 'rail', ratePerSec: stage4Dag.getOutputRate('rail', 1.5) },
          { itemId: 'electric_furnace', ratePerSec: stage4Dag.getOutputRate('electric_furnace', 0.05) },
          { itemId: 'productivity_module', ratePerSec: stage4Dag.getOutputRate('productivity_module', 0.05) },
        ],
        outputRatePerSec: stage4Dag.getOutputRate('production_science_pack', 0.15),
        machineCount: stage4Dag.getMachineCount('production_science_pack', 1, 2, 2),
        policy,
      })
    );
  } else {
    adoptedNotes.push('Production Science assemblers');
  }

  if (needRail) {
    baysToPlace.push(
      synthesizeDirectInsertionRatioBay({
        producerRecipeId: 'iron_stick',
        producerInputItem: 'iron_plate',
        producerInputRatePerSec: Math.max(0.5, stage4Dag.getOutputRate('iron_stick', 1.5) * 0.5),
        consumerRecipeId: 'rail',
        consumerOutputItem: 'rail',
        consumerOutputRatePerSec: stage4Dag.getOutputRate('rail', 1.5),
        consumerExternalInputs: [
          { itemId: 'stone', ratePerSec: stage4Dag.getRawRate('stone') || 0.75 },
          { itemId: 'steel_plate', ratePerSec: stage4Dag.getRawRate('steel_plate') || 0.75 },
        ],
        ratio: '1:1',
        tileCount: stage4Dag.getMachineCount('rail', 1, 2, 1),
        policy,
      })
    );
  } else {
    adoptedNotes.push('Rail 1:1 Direct-Insertion cell');
  }

  if (needFurnace) {
    baysToPlace.push(
      synthesizeSingleRowMultiInputBay({
        recipeId: 'electric_furnace',
        outputItemId: 'electric_furnace',
        solidInputs: [
          { itemId: 'steel_plate', ratePerSec: 0.5 },
          { itemId: 'advanced_circuit', ratePerSec: 0.25 },
          { itemId: 'stone_brick', ratePerSec: 0.5 },
        ],
        outputRatePerSec: stage4Dag.getOutputRate('electric_furnace', 0.05),
        machineCount: stage4Dag.getMachineCount('electric_furnace', 1, 2, 2),
        policy,
      })
    );
  } else {
    adoptedNotes.push('Electric Furnace bay');
  }

  if (needProdMod) {
    baysToPlace.push(
      synthesizeSingleRowMultiInputBay({
        recipeId: 'productivity_module',
        outputItemId: 'productivity_module',
        solidInputs: [
          { itemId: 'advanced_circuit', ratePerSec: 0.25 },
          { itemId: 'electronic_circuit', ratePerSec: 0.25 },
        ],
        outputRatePerSec: stage4Dag.getOutputRate('productivity_module', 0.05),
        machineCount: stage4Dag.getMachineCount('productivity_module', 1, 2, 2),
        policy,
      })
    );
  } else {
    adoptedNotes.push('Productivity Module bay');
  }

  const phases: ScienceTutorialPhase[] = [];
  if (adoptedNotes.length > 0) {
    phases.push({
      id: 'purple_adopt_existing',
      title: 'Adopt Existing Production Science Infrastructure',
      summary: `Reusing live ${adoptedNotes.join(', ')} without duplicating rows.`,
      actions: [
        {
          kind: 'adopt_existing',
          label: `Adopt ${adoptedNotes.join(', ')}`,
          targetTile: labInfo.labAnchors[0],
          thought:
            'Keeping your existing Production Science bays intact avoids redundant builds and lets us splice only the missing lines.',
        },
      ],
    });
  }

  let railPlaced: PlacedSpineBay | null = null;
  let furnacePlaced: PlacedSpineBay | null = null;
  let prodModPlaced: PlacedSpineBay | null = null;
  let purplePlaced: PlacedSpineBay | null = null;

  if (baysToPlace.length > 0) {
    const layout = planDualSidedSpineLayout(
      engine,
      baysToPlace,
      [
        {
          producerRecipeId: 'rail',
          consumerRecipeId: 'production_science_pack',
          itemId: 'rail',
          ratePerSec: 1.5,
          isFluid: false,
          canShareHalfBelt: true,
        },
        {
          producerRecipeId: 'electric_furnace',
          consumerRecipeId: 'production_science_pack',
          itemId: 'electric_furnace',
          ratePerSec: 0.05,
          isFluid: false,
          canShareHalfBelt: true,
        },
        {
          producerRecipeId: 'productivity_module',
          consumerRecipeId: 'production_science_pack',
          itemId: 'productivity_module',
          ratePerSec: 0.05,
          isFluid: false,
          canShareHalfBelt: true,
        },
      ],
      rootSegment,
      zoneMap,
      reserved,
      { intraSpineBayGap: DEFAULT_INTRA_SPINE_BAY_GAP, foreignZoneBufferTiles: 6 }
    );

    if (layout.bays.length < baysToPlace.length) {
      return {
        ok: false,
        plan: null,
        blockedReason: `Could not fit all Production (Purple) Science bays clear of ore patches or obstacles (${layout.bays.length}/${baysToPlace.length} placed).`,
      };
    }

    const segmentById = new Map<string, SpineSegment>();
    for (let i = 0; i < layout.segments.length; i++) {
      segmentById.set(layout.segments[i].id, layout.segments[i]);
    }

    for (let i = 0; i < layout.bays.length; i++) {
      const pb = layout.bays[i];
      if (pb.bay.recipes.includes('rail')) railPlaced = pb;
      else if (pb.bay.recipes.includes('electric_furnace')) furnacePlaced = pb;
      else if (pb.bay.recipes.includes('productivity_module')) prodModPlaced = pb;
      else if (pb.bay.recipes.includes('production_science_pack')) purplePlaced = pb;
    }

    // Pre-reserve ALL Stage 4 bay footprints first, then all belt+pipe port aprons,
    // BEFORE any power bridging or belt/pipe routing so poles never crush later bays or block port exits.
    const stage4Aprons = new Set<string>();
    let stage4MaxS = Math.max(rootSegment.nextSA, rootSegment.nextSB);
    for (let i = 0; i < layout.bays.length; i++) {
      const bay = layout.bays[i];
      reserveInstantiatedStamp(reserved, bay.instance);
      const bayEndS = bay.startS + bay.spanS;
      if (bay.segmentId === rootSegment.id && bayEndS > stage4MaxS) {
        stage4MaxS = bayEndS;
      }
    }
    for (let i = 0; i < layout.bays.length; i++) {
      reserveStampPortAprons(layout.bays[i].instance, reserved, stage4Aprons);
    }
    attachSpineBehindModuleRunways(
      engine,
      zoneMap,
      layout.bays.map((bay) => {
        const seg = layout.segments.find((s) => s.id === bay.segmentId) ?? rootSegment;
        return {
          bounds: bay.instance.bounds,
          outwardDir: bay.side === 'A' ? seg.sideADir : seg.sideBDir,
        };
      })
    );

    const stage4Bus = extendLiveMainBusForStage(
      engine,
      rootSegment,
      stage4MaxS + 2,
      reserved,
      zoneMap.behindModuleStrips,
      {
        iron_plate: stage4Dag.getRawRate('iron_plate'),
        copper_plate: stage4Dag.getRawRate('copper_plate'),
      }
    );
    const stage4BusContext = stage4Bus?.context ?? null;
    const stage4SoftAvoid = new Set<string>(zoneMap.runwayLogisticsAvoid);
    if (stage4BusContext) {
      for (const ck of stage4BusContext.fluidChaseSoftAvoid) stage4SoftAvoid.add(ck);
    }

    // Phase 1: Build Rail (1:1 DI) + Electric Furnace + Productivity Module bays FIRST, then connect Main Bus
    const intermActions: ScienceTutorialAction[] = [];
    for (const pb of [railPlaced, furnacePlaced, prodModPlaced]) {
      if (!pb) continue;
      intermActions.push(...convertStampToBuildActions(pb.instance, reserved));
    }
    if (stage4Bus && stage4Bus.busActions.length > 0) {
      intermActions.push(...stage4Bus.busActions);
    }

    // Reserve & wire corridor half-belt T-merger FIRST so single-port A* belt drags never cut across its margin!
    // Rail 1:1 DI bay consumer port (`cons_in_0`) takes Stone + Steel Plates via half-belt merge
    const railConsPort = railPlaced ? findPort(railPlaced.instance, 'cons_in_0') : null;
    intermActions.push(
      ...withReleasedPortAprons(
        reserved,
        stage4Aprons,
        [railConsPort],
        () =>
          planHalfBeltExternalTapsIfLive(
            engine,
            segmentById,
            rootSegment,
            railPlaced,
            'cons_in_0',
            'stone',
            'Stone',
            'steel_plate',
            'Steel Plates',
            policy.beltTier,
            reserved,
            powerNodes,
            tappedSources,
            stage4SoftAvoid,
            poleBudget,
            stage4BusContext
          ),
        (acts) => acts.length > 0
      )
    );

    // Tap live factory feeds for newly placed Stage 4 intermediate bays (even when Purple assemblers were adopted!)
    const externalTaps: Array<{
      bay: PlacedSpineBay | null;
      portId: string;
      itemId: CapytorioItemId;
      label: string;
    }> = [
      { bay: railPlaced, portId: 'prod_in_0', itemId: 'iron_plate', label: 'Iron Plates' },
      { bay: furnacePlaced, portId: 'in_0', itemId: 'steel_plate', label: 'Steel Plates' },
      { bay: furnacePlaced, portId: 'in_1', itemId: 'advanced_circuit', label: 'Red Circuits' },
      { bay: furnacePlaced, portId: 'in_2', itemId: 'stone_brick', label: 'Stone Bricks' },
      { bay: prodModPlaced, portId: 'in_0', itemId: 'advanced_circuit', label: 'Red Circuits' },
      { bay: prodModPlaced, portId: 'in_1', itemId: 'electronic_circuit', label: 'Green Circuits' },
    ];
    for (let i = 0; i < externalTaps.length; i++) {
      const t = externalTaps[i];
      if (!t.bay) continue;
      const p = findPort(t.bay.instance, t.portId);
      if (!p) continue;
      intermActions.push(
        ...withReleasedPortAprons(
          reserved,
          stage4Aprons,
          [p],
          () =>
            planExternalTapIfLive(
              engine,
              t.itemId,
              t.label,
              p,
              reserved,
              powerNodes,
              tappedSources,
              stage4SoftAvoid,
              poleBudget,
              stage4BusContext
            ),
          (acts) => acts.length > 0
        )
      );
    }

    // Bridge Stage 4 intermediate bay poles AFTER bus taps and belts so poles never block belt paths
    for (const pb of [railPlaced, furnacePlaced, prodModPlaced]) {
      if (!pb) continue;
      intermActions.push(
        ...connectBayPowerToGrid(engine, pb.instance, powerNodes, reserved, poleBudget, stage4SoftAvoid)
      );
    }

    if (intermActions.length > 0) {
      phases.push({
        id: 'purple_intermediates',
        title: 'Build Rail (1:1 DI), Electric Furnace & Prod Module Bays',
        summary:
          'Stamp compact flush-aligned Production Science ingredient bays on both sides of the corridor.',
        actions: intermActions,
      });
    }

    // Phase 2: Production (Purple) Science Assemblers + Corridor Routing -> Labs
    const purpleActions: ScienceTutorialAction[] = [];
    if (purplePlaced) {
      purpleActions.push(...convertStampToBuildActions(purplePlaced.instance, reserved));

      const purpleIn0 = findPort(purplePlaced.instance, 'in_0');
      const purpleIn1 = findPort(purplePlaced.instance, 'in_1');
      const purpleIn2 = findPort(purplePlaced.instance, 'in_2');

      if (railPlaced && purpleIn0) {
        const railOut = findPort(railPlaced.instance, 'out_0');
        if (railOut) {
          const drag = withReleasedPortAprons(
            reserved,
            stage4Aprons,
            [railOut, purpleIn0],
            () =>
              routeBeltBetweenPorts(
                engine,
                { gx: railOut.gx, gz: railOut.gz },
                { gx: purpleIn0.gx, gz: purpleIn0.gz },
                purpleIn0.dir,
                'Route Rails to Production Science',
                reserved,
                stage4SoftAvoid,
                zoneMap.behindModuleStrips,
                rootSegment
              ),
            Boolean
          );
          if (drag) purpleActions.push(drag);
        }
      } else if (!railPlaced && purpleIn0) {
        purpleActions.push(
          ...withReleasedPortAprons(
            reserved,
            stage4Aprons,
            [purpleIn0],
            () =>
              planExternalTapIfLive(
                engine,
                'rail',
                'Rail',
                purpleIn0,
                reserved,
                powerNodes,
                tappedSources,
                stage4SoftAvoid,
                poleBudget,
                stage4BusContext
              ),
            (acts) => acts.length > 0
          )
        );
      }
      if (furnacePlaced && purpleIn1) {
        const furnOut = findPort(furnacePlaced.instance, 'out_0');
        if (furnOut) {
          const drag = withReleasedPortAprons(
            reserved,
            stage4Aprons,
            [furnOut, purpleIn1],
            () =>
              routeBeltBetweenPorts(
                engine,
                { gx: furnOut.gx, gz: furnOut.gz },
                { gx: purpleIn1.gx, gz: purpleIn1.gz },
                purpleIn1.dir,
                'Route Electric Furnaces to Production Science',
                reserved,
                stage4SoftAvoid,
                zoneMap.behindModuleStrips,
                rootSegment
              ),
            Boolean
          );
          if (drag) purpleActions.push(drag);
        }
      } else if (!furnacePlaced && purpleIn1) {
        purpleActions.push(
          ...withReleasedPortAprons(
            reserved,
            stage4Aprons,
            [purpleIn1],
            () =>
              planExternalTapIfLive(
                engine,
                'electric_furnace',
                'Electric furnace',
                purpleIn1,
                reserved,
                powerNodes,
                tappedSources,
                stage4SoftAvoid,
                poleBudget,
                stage4BusContext
              ),
            (acts) => acts.length > 0
          )
        );
      }
      if (prodModPlaced && purpleIn2) {
        const modOut = findPort(prodModPlaced.instance, 'out_0');
        if (modOut) {
          const drag = withReleasedPortAprons(
            reserved,
            stage4Aprons,
            [modOut, purpleIn2],
            () =>
              routeBeltBetweenPorts(
                engine,
                { gx: modOut.gx, gz: modOut.gz },
                { gx: purpleIn2.gx, gz: purpleIn2.gz },
                purpleIn2.dir,
                'Route Productivity Modules to Production Science',
                reserved,
                stage4SoftAvoid,
                zoneMap.behindModuleStrips,
                rootSegment
              ),
            Boolean
          );
          if (drag) purpleActions.push(drag);
        }
      } else if (!prodModPlaced && purpleIn2) {
        purpleActions.push(
          ...withReleasedPortAprons(
            reserved,
            stage4Aprons,
            [purpleIn2],
            () =>
              planExternalTapIfLive(
                engine,
                'productivity_module',
                'Productivity module',
                purpleIn2,
                reserved,
                powerNodes,
                tappedSources,
                stage4SoftAvoid,
                poleBudget,
                stage4BusContext
              ),
            (acts) => acts.length > 0
          )
        );
      }

      // Release all remaining Stage 4 unused port aprons BEFORE routing Purple Science to Labs
      // so stale axial aprons of already-connected input ports never trap `purpleOut`.
      releaseUnusedPortAprons(reserved, stage4Aprons);

      const purpleOut = findPort(purplePlaced.instance, 'out_0');
      const labTargetPort = labInfo.targetPort;
      if (purpleOut && labTargetPort) {
        const labRouted = routeBeltToLabHead(
          engine,
          { gx: purpleOut.gx, gz: purpleOut.gz },
          labTargetPort,
          0,
          'production_science_pack',
          'utility_science_pack',
          'Route Production (Purple) Science to Labs',
          reserved,
          stage4SoftAvoid
        );
        if (labRouted.ok) {
          purpleActions.push(...labRouted.actions);
        }
      }

      // Bridge Purple Science bay poles AFTER ingredient belts and Lab return belt
      purpleActions.push(
        ...connectBayPowerToGrid(engine, purplePlaced.instance, powerNodes, reserved, poleBudget, stage4SoftAvoid)
      );

      phases.push({
        id: 'purple_science_line',
        title: 'Automate Production (Purple) Science & Link Labs',
        summary:
          'Connect Rails, Electric Furnaces, and Productivity Modules to Purple Science and feed the North Outer Lab belt.',
        actions: purpleActions,
      });
    }
    releaseUnusedPortAprons(reserved, stage4Aprons);
  }

  phases.push({
    id: 'purple_verify_labs',
    title: 'Verify Production (Purple) Science in Labs',
    summary: 'Confirm Purple Science packs arrive cleanly inside powered Research Labs.',
    actions: [
      {
        kind: 'verify_science_labs',
        label: 'Verify Production (Purple) Science Delivery',
        stage: 'purple',
        requiredPacks: ['production_science_pack'],
        labAnchors: labInfo.labAnchors,
        thought:
          'Production (Purple) Science rides the North Outer Lab belt alongside future Utility (Yellow) Science via long-handed inserters.',
      },
    ],
  });

  return {
    ok: true,
    plan: {
      stage: 'purple_science_wing',
      phases,
      labAnchors: labInfo.labAnchors,
      labStampBounds: null,
      labMilitaryPort: labInfo.militaryPort,
      labBluePort: labInfo.bluePort,
      labPurpleYellowPort: labInfo.purpleYellowPort,
      powerNodes,
      targetRatesPerMin: { red: 30, green: 30, military: 15, blue: 15, purple: 9 },
    },
    blockedReason: null,
  };
}

// ---------------------------------------------------------------------------
// Stage 5 — Utility (Yellow) Science Spine Planner (Non-Mixing Fluids + Bee Frame)
// ---------------------------------------------------------------------------

/**
 * Plans Stage 5 (**Utility / Yellow Science**) along the unified dual-sided corridor spine:
 * - Non-mixing fluid chemistry: `lubricant` (`heavy_oil`), `sulfuric_acid` (`sulfur + iron_plate + water`), `battery`
 * - Fluid-fed AM2 bays: `electric_engine_unit` (`lubricant`), `processing_unit` (`sulfuric_acid`)
 * - Solid bays: `bee_frame`, `low_density_structure`, `utility_science_pack` -> Labs North Outer Belt (`purple_yellow_in` Lane 1)
 */
export function planUtilityScienceStageForEngine(
  engine: CapytorioFactoryEngine,
  existingLabAnchors?: readonly GridCoord[]
): ScienceTutorialPlanResult {
  const readiness = inspectScienceFactoryReadiness(engine);
  const labInfo = resolveLabTargetPortForPurpleYellow(engine, existingLabAnchors);
  if (labInfo.labAnchors.length === 0 || !labInfo.targetPort) {
    return {
      ok: false,
      plan: null,
      blockedReason:
        'No powered Research Lab array found. Build Red & Green Science Labs first before automating Utility (Yellow) Science.',
    };
  }

  const libCtx = createFactoryLibraryContext(engine, {
    searchCenter: readiness.factoryCenter,
    feederTargets: [readiness.factoryCenter],
  });
  const zoneMap = libCtx.supply.zoneMap;
  const rootSegment = libCtx.rootSegment;
  if (!rootSegment) {
    return {
      ok: false,
      plan: null,
      blockedReason:
        'Could not locate open dry land clear of ore patches for the Utility (Yellow) Science wing.',
    };
  }

  const policy = libCtx.policy;
  const stage5Dag = solveStageDagSizing(
    'utility_science_pack',
    0.15,
    policy,
    [
      'iron_plate',
      'copper_plate',
      'steel_plate',
      'plastic_bar',
      'electronic_circuit',
      'advanced_circuit',
      'engine_unit',
      'sulfur',
      'water',
      'heavy_oil',
    ]
  );
  const reserved = new Set<string>(libCtx.reservedTiles);
  const powerNodes: PlannedPowerNode[] = getMainGridNodes(engine);
  const poleBudget = createTutorialPoleBudget(engine);
  const tappedSources = new Set<string>();

  const baysToPlace: SynthesizedBayPlan[] = [];
  const adoptedNotes: string[] = [];

  const needRecipe = (itemId: CapytorioItemId, recipeId: CapytorioRecipeId, _rate: number, shared = true): boolean => {
    const res = resolveOrExpandSupply(
      engine,
      {
        itemId,
        recipeId,
        targetRatePerSec: 0,
        minMachineCount: 1,
        allowMallAdoption: false,
        sharedSupplier: shared,
        placeOnSpine: false,
      },
      libCtx
    );
    return res.strategy === 'synthesize_new_bay';
  };

  const needLube = (libCtx.supply.baysByRecipe.get('lubricant')?.length ?? 0) === 0;
  const needAcid = (libCtx.supply.baysByRecipe.get('sulfuric_acid')?.length ?? 0) === 0;
  const needBattery = needRecipe('battery', 'battery', stage5Dag.getOutputRate('battery', 0.2));
  const needElecEng = needRecipe('electric_engine_unit', 'electric_engine_unit', stage5Dag.getOutputRate('electric_engine_unit', 0.1));
  const needBeeFrame = needRecipe('bee_frame', 'bee_frame', stage5Dag.getOutputRate('bee_frame', 0.05));
  const needBlueCirc = needRecipe('processing_unit', 'processing_unit', stage5Dag.getOutputRate('processing_unit', 0.1));
  const needLds = needRecipe('low_density_structure', 'low_density_structure', stage5Dag.getOutputRate('low_density_structure', 0.15));
  const needYellow = needRecipe('utility_science_pack', 'utility_science_pack', stage5Dag.getOutputRate('utility_science_pack', 0.15), false);

  if (needYellow) {
    baysToPlace.push(
      synthesizeSingleRowMultiInputBay({
        recipeId: 'utility_science_pack',
        outputItemId: 'utility_science_pack',
        solidInputs: [
          { itemId: 'low_density_structure', ratePerSec: stage5Dag.getOutputRate('low_density_structure', 0.15) },
          { itemId: 'processing_unit', ratePerSec: stage5Dag.getOutputRate('processing_unit', 0.1) },
          { itemId: 'bee_frame', ratePerSec: stage5Dag.getOutputRate('bee_frame', 0.05) },
        ],
        outputRatePerSec: stage5Dag.getOutputRate('utility_science_pack', 0.15),
        machineCount: stage5Dag.getMachineCount('utility_science_pack', 1, 2, 2),
        policy,
      })
    );
  } else {
    adoptedNotes.push('Utility Science assemblers');
  }

  if (needLds) {
    baysToPlace.push(
      synthesizeSingleRowMultiInputBay({
        recipeId: 'low_density_structure',
        outputItemId: 'low_density_structure',
        solidInputs: [
          { itemId: 'steel_plate', ratePerSec: 0.1 },
          { itemId: 'copper_plate', ratePerSec: 1.0 },
          { itemId: 'plastic_bar', ratePerSec: 0.25 },
        ],
        outputRatePerSec: stage5Dag.getOutputRate('low_density_structure', 0.15),
        machineCount: stage5Dag.getMachineCount('low_density_structure', 1, 2, 2),
        policy,
      })
    );
  } else {
    adoptedNotes.push('Low Density Structure bay');
  }

  if (needBlueCirc) {
    baysToPlace.push(
      synthesizeFluidChemBay({
        recipeId: 'processing_unit',
        outputItemId: 'processing_unit',
        machineVariant: 'assembling_machine_2',
        solidInputs: [
          { itemId: 'electronic_circuit', ratePerSec: 2.0 },
          { itemId: 'advanced_circuit', ratePerSec: 0.2 },
        ],
        fluidInputs: [{ itemId: 'sulfuric_acid', ratePerSec: 0.5 }],
        outputRatePerSec: stage5Dag.getOutputRate('processing_unit', 0.1),
        isFluidOutput: false,
        machineCount: stage5Dag.getMachineCount('processing_unit', 1, 2, 2),
        policy,
      })
    );
  } else {
    adoptedNotes.push('Processing Unit (Blue Circuit) bay');
  }

  if (needBeeFrame) {
    baysToPlace.push(
      synthesizeSingleRowMultiInputBay({
        recipeId: 'bee_frame',
        outputItemId: 'bee_frame',
        solidInputs: [
          { itemId: 'electric_engine_unit', ratePerSec: stage5Dag.getOutputRate('electric_engine_unit', 0.05) },
          { itemId: 'battery', ratePerSec: stage5Dag.getOutputRate('battery', 0.1) },
          { itemId: 'steel_plate', ratePerSec: 0.05 },
          { itemId: 'electronic_circuit', ratePerSec: 0.15 },
        ],
        outputRatePerSec: stage5Dag.getOutputRate('bee_frame', 0.05),
        machineCount: stage5Dag.getMachineCount('bee_frame', 1, 2, 2),
        policy,
      })
    );
  } else {
    adoptedNotes.push('Bee Frame bay');
  }

  if (needElecEng) {
    baysToPlace.push(
      synthesizeFluidChemBay({
        recipeId: 'electric_engine_unit',
        outputItemId: 'electric_engine_unit',
        machineVariant: 'assembling_machine_2',
        solidInputs: [
          { itemId: 'engine_unit', ratePerSec: 0.1 },
          { itemId: 'electronic_circuit', ratePerSec: 0.2 },
        ],
        fluidInputs: [{ itemId: 'lubricant', ratePerSec: 1.5 }],
        outputRatePerSec: stage5Dag.getOutputRate('electric_engine_unit', 0.1),
        isFluidOutput: false,
        machineCount: stage5Dag.getMachineCount('electric_engine_unit', 1, 2, 2),
        policy,
      })
    );
  } else {
    adoptedNotes.push('Electric Engine bay');
  }

  if (needBattery) {
    baysToPlace.push(
      synthesizeFluidChemBay({
        recipeId: 'battery',
        outputItemId: 'battery',
        machineVariant: 'chemical_plant',
        solidInputs: [
          { itemId: 'iron_plate', ratePerSec: 0.25 },
          { itemId: 'copper_plate', ratePerSec: 0.25 },
        ],
        fluidInputs: [{ itemId: 'sulfuric_acid', ratePerSec: 5.0 }],
        outputRatePerSec: stage5Dag.getOutputRate('battery', 0.25),
        isFluidOutput: false,
        machineCount: stage5Dag.getMachineCount('battery', 1, 2, 2),
        policy,
      })
    );
  } else {
    adoptedNotes.push('Battery chemical bay');
  }

  if (needAcid) {
    baysToPlace.push(
      synthesizeFluidChemBay({
        recipeId: 'sulfuric_acid',
        outputItemId: 'sulfuric_acid',
        machineVariant: 'chemical_plant',
        solidInputs: [
          { itemId: 'sulfur', ratePerSec: 2.5 },
          { itemId: 'iron_plate', ratePerSec: 0.5 },
        ],
        fluidInputs: [{ itemId: 'water', ratePerSec: 50.0 }],
        outputRatePerSec: stage5Dag.getOutputRate('sulfuric_acid', 25.0),
        isFluidOutput: true,
        machineCount: stage5Dag.getMachineCount('sulfuric_acid', 1, 2, 1),
        policy,
      })
    );
  } else {
    adoptedNotes.push('Sulfuric Acid plant');
  }

  if (needLube) {
    baysToPlace.push(
      synthesizeFluidChemBay({
        recipeId: 'lubricant',
        outputItemId: 'lubricant',
        machineVariant: 'chemical_plant',
        solidInputs: [],
        fluidInputs: [{ itemId: 'heavy_oil', ratePerSec: 10.0 }],
        outputRatePerSec: stage5Dag.getOutputRate('lubricant', 10.0),
        isFluidOutput: true,
        machineCount: stage5Dag.getMachineCount('lubricant', 1, 2, 1),
        policy,
      })
    );
  } else {
    adoptedNotes.push('Lubricant plant');
  }

  const phases: ScienceTutorialPhase[] = [];
  if (adoptedNotes.length > 0) {
    phases.push({
      id: 'yellow_adopt_existing',
      title: 'Adopt Existing Utility Science Infrastructure',
      summary: `Reusing live ${adoptedNotes.join(', ')} without duplicating rows.`,
      actions: [
        {
          kind: 'adopt_existing',
          label: `Adopt ${adoptedNotes.join(', ')}`,
          targetTile: labInfo.labAnchors[0],
          thought: 'Adopting existing chemical and circuit lines keeps the factory compact and expands only what is missing.',
        },
      ],
    });
  }

  if (baysToPlace.length > 0) {
    const layout = planDualSidedSpineLayout(
      engine,
      baysToPlace,
      [
        { producerRecipeId: 'lubricant', consumerRecipeId: 'electric_engine_unit', itemId: 'lubricant', ratePerSec: 1.5, isFluid: true, canShareHalfBelt: false },
        { producerRecipeId: 'sulfuric_acid', consumerRecipeId: 'battery', itemId: 'sulfuric_acid', ratePerSec: 5.0, isFluid: true, canShareHalfBelt: false },
        { producerRecipeId: 'sulfuric_acid', consumerRecipeId: 'processing_unit', itemId: 'sulfuric_acid', ratePerSec: 0.5, isFluid: true, canShareHalfBelt: false },
        { producerRecipeId: 'battery', consumerRecipeId: 'bee_frame', itemId: 'battery', ratePerSec: 0.1, isFluid: false, canShareHalfBelt: true },
        { producerRecipeId: 'electric_engine_unit', consumerRecipeId: 'bee_frame', itemId: 'electric_engine_unit', ratePerSec: 0.05, isFluid: false, canShareHalfBelt: true },
        { producerRecipeId: 'bee_frame', consumerRecipeId: 'utility_science_pack', itemId: 'bee_frame', ratePerSec: 0.05, isFluid: false, canShareHalfBelt: true },
        { producerRecipeId: 'processing_unit', consumerRecipeId: 'utility_science_pack', itemId: 'processing_unit', ratePerSec: 0.1, isFluid: false, canShareHalfBelt: true },
        { producerRecipeId: 'low_density_structure', consumerRecipeId: 'utility_science_pack', itemId: 'low_density_structure', ratePerSec: 0.15, isFluid: false, canShareHalfBelt: true },
      ],
      rootSegment,
      zoneMap,
      reserved,
      { intraSpineBayGap: DEFAULT_INTRA_SPINE_BAY_GAP, foreignZoneBufferTiles: 6 }
    );

    if (layout.bays.length < baysToPlace.length) {
      return {
        ok: false,
        plan: null,
        blockedReason: `Could not fit all Utility (Yellow) Science bays clear of ore patches (${layout.bays.length}/${baysToPlace.length} placed).`,
      };
    }

    const segmentById = new Map<string, SpineSegment>();
    for (let i = 0; i < layout.segments.length; i++) {
      segmentById.set(layout.segments[i].id, layout.segments[i]);
    }

    const byRecipe = new Map<CapytorioRecipeId, PlacedSpineBay>();
    for (let i = 0; i < layout.bays.length; i++) {
      const pb = layout.bays[i];
      for (let j = 0; j < pb.bay.recipes.length; j++) {
        byRecipe.set(pb.bay.recipes[j], pb);
      }
    }

    // Pre-reserve ALL Stage 5 bay footprints first, then all belt+pipe port aprons,
    // and seed intra-plan fluid pipe occupancy across every Stage 5 bay BEFORE routing any pipes.
    const stage5Aprons = new Set<string>();
    const plannedPipeFluids = new Map<string, PlannedFluidTile>();
    let stage5MaxS = Math.max(rootSegment.nextSA, rootSegment.nextSB);
    for (let i = 0; i < layout.bays.length; i++) {
      const bay = layout.bays[i];
      reserveInstantiatedStamp(reserved, bay.instance);
      seedBayPlannedPipeFluids(bay.instance, plannedPipeFluids);
      const bayEndS = bay.startS + bay.spanS;
      if (bay.segmentId === rootSegment.id && bayEndS > stage5MaxS) {
        stage5MaxS = bayEndS;
      }
    }
    for (let i = 0; i < layout.bays.length; i++) {
      reserveStampPortAprons(layout.bays[i].instance, reserved, stage5Aprons);
    }
    attachSpineBehindModuleRunways(
      engine,
      zoneMap,
      layout.bays.map((bay) => {
        const seg = segmentById.get(bay.segmentId) ?? rootSegment;
        return {
          bounds: bay.instance.bounds,
          outwardDir: bay.side === 'A' ? seg.sideADir : seg.sideBDir,
        };
      })
    );

    const stage5Bus = extendLiveMainBusForStage(
      engine,
      rootSegment,
      stage5MaxS + 2,
      reserved,
      zoneMap.behindModuleStrips,
      {
        iron_plate: stage5Dag.getRawRate('iron_plate'),
        copper_plate: stage5Dag.getRawRate('copper_plate'),
      }
    );
    const stage5BusContext = stage5Bus?.context ?? null;
    const stage5SoftAvoid = new Set<string>(zoneMap.runwayLogisticsAvoid);
    if (stage5BusContext) {
      for (const ck of stage5BusContext.fluidChaseSoftAvoid) stage5SoftAvoid.add(ck);
    }

    // Phase 1: Build Non-mixing Lubricant + Sulfuric Acid + Battery + Electric Engine bays FIRST, then connect Main Bus
    const chemActions: ScienceTutorialAction[] = [];
    for (const rid of ['lubricant', 'sulfuric_acid', 'battery', 'electric_engine_unit'] as CapytorioRecipeId[]) {
      const pb = byRecipe.get(rid);
      if (!pb) continue;
      chemActions.push(...convertStampToBuildActions(pb.instance, reserved));
    }
    if (stage5Bus && stage5Bus.busActions.length > 0) {
      chemActions.push(...stage5Bus.busActions);
    }

    const lubePb = byRecipe.get('lubricant');
    const acidPb = byRecipe.get('sulfuric_acid');
    const battPb = byRecipe.get('battery');
    const elecEngPb = byRecipe.get('electric_engine_unit');
    const blueCircPb = byRecipe.get('processing_unit');

    // Route short intra-spine non-mixing chemical pipes FIRST (preferring reserved Fluid Chase t=11/12 when longitudinal!)
    if (lubePb && elecEngPb) {
      const src = findPort(lubePb.instance, 'fluid_out_0');
      const dst = findPort(elecEngPb.instance, 'fluid_in_0');
      if (src && dst) {
        const lubeChase =
          lubePb.segmentId === rootSegment.id && elecEngPb.segmentId === rootSegment.id
            ? withReleasedPortAprons(
                reserved,
                stage5Aprons,
                [src, dst],
                () =>
                  tryRouteFluidViaChase(
                    engine,
                    rootSegment,
                    'lubricant',
                    src,
                    [{ port: dst, label: 'Pipe Lubricant to Electric Engines' }],
                    reserved,
                    zoneMap.runwayLogisticsAvoid,
                    plannedPipeFluids
                  ),
                Boolean
              )
            : null;
        if (lubeChase) {
          chemActions.push(lubeChase.trunkDrag, lubeChase.srcSpur, ...lubeChase.dstSpurs);
        } else {
          const pipe = withReleasedPortAprons(
            reserved,
            stage5Aprons,
            [src, dst],
            () =>
              routePipeBetweenPorts(
                engine,
                { gx: src.gx, gz: src.gz },
                { gx: dst.gx, gz: dst.gz },
                'Pipe Lubricant to Electric Engines',
                reserved,
                zoneMap.runwayLogisticsAvoid,
                'lubricant',
                12000,
                plannedPipeFluids
              ),
            Boolean
          );
          if (pipe) chemActions.push(pipe);
        }
      }
    }
    let acidToBattPipe: PlannedPipeDrag | null = null;
    let acidToPuPipe: PlannedPipeDrag | null = null;
    let acidRoutedViaChase = false;
    if (acidPb && (battPb || blueCircPb)) {
      const acidSrc = findPort(acidPb.instance, 'fluid_out_0');
      const battDst = battPb ? findPort(battPb.instance, 'fluid_in_0') : null;
      const puDst = blueCircPb ? findPort(blueCircPb.instance, 'fluid_in_0') : null;
      const chaseDests: Array<{ port: ResolvedStampPort; label: string; target: 'batt' | 'pu' }> = [];
      if (battPb && battDst && battPb.segmentId === rootSegment.id) {
        chaseDests.push({
          port: battDst,
          label: 'Pipe Sulfuric Acid to Batteries',
          target: 'batt',
        });
      }
      if (blueCircPb && puDst && blueCircPb.segmentId === rootSegment.id) {
        chaseDests.push({
          port: puDst,
          label: 'Pipe Sulfuric Acid to Processing Units',
          target: 'pu',
        });
      }
      if (acidSrc && acidPb.segmentId === rootSegment.id && chaseDests.length > 0) {
        const chaseRes = withReleasedPortAprons(
          reserved,
          stage5Aprons,
          [acidSrc, ...chaseDests.map((d) => d.port)],
          () =>
            tryRouteFluidViaChase(
              engine,
              rootSegment,
              'sulfuric_acid',
              acidSrc,
              chaseDests,
              reserved,
              zoneMap.runwayLogisticsAvoid,
              plannedPipeFluids
            ),
          Boolean
        );
        if (chaseRes) {
          acidRoutedViaChase = true;
          chemActions.push(chaseRes.trunkDrag, chaseRes.srcSpur);
          for (let di = 0; di < chaseDests.length; di++) {
            if (chaseDests[di].target === 'batt') {
              acidToBattPipe = chaseRes.dstSpurs[di];
              chemActions.push(chaseRes.dstSpurs[di]);
            } else {
              acidToPuPipe = chaseRes.dstSpurs[di];
            }
          }
        }
      }
    }
    if (!acidRoutedViaChase && acidPb && battPb) {
      const src = findPort(acidPb.instance, 'fluid_out_0');
      const dst = findPort(battPb.instance, 'fluid_in_0');
      if (src && dst) {
        const pipe = withReleasedPortAprons(reserved, stage5Aprons, [src, dst], () =>
          routePipeBetweenPorts(
            engine,
            { gx: src.gx, gz: src.gz },
            { gx: dst.gx, gz: dst.gz },
            'Pipe Sulfuric Acid to Batteries',
            reserved,
            zoneMap.runwayLogisticsAvoid,
            'sulfuric_acid',
            12000,
            plannedPipeFluids
          )
        );
        if (pipe) {
          acidToBattPipe = pipe;
          chemActions.push(pipe);
        }
      }
    }

    // Also route short intra-spine `acid->pu` BEFORE long external water/heavy_oil taps so
    // long shoreline water pipelines never wrap around `blueCircPb`'s `fluid_in_0` port apron.
    // The resulting drag executes in Phase 2 (`yellowActions`) right after `blueCircPb` is stamped.
    if (!acidRoutedViaChase && acidPb && blueCircPb) {
      const src = findPort(acidPb.instance, 'fluid_out_0');
      const dst = findPort(blueCircPb.instance, 'fluid_in_0');
      if (src && dst) {
        const acidSurfaceSources: GridCoord[] = [];
        const acidSurfaceSeen = new Set<string>();
        const addAcidSurfaceSource = (gx: number, gz: number): void => {
          const k = tileKey(gx, gz);
          if (acidSurfaceSeen.has(k)) return;
          acidSurfaceSeen.add(k);
          acidSurfaceSources.push({ gx, gz });
        };

        // 1. Surface `pipe` tiles belonging to `acidPb`'s `sulfuric_acid` output header
        for (let i = 0; i < acidPb.instance.machines.length; i++) {
          const m = acidPb.instance.machines[i];
          if (m.toolId !== 'pipe') continue;
          const tagged = plannedPipeFluids.get(tileKey(m.gx, m.gz));
          if (tagged && tagged.fluidId === 'sulfuric_acid') {
            addAcidSurfaceSource(m.gx, m.gz);
          }
        }
        // 2. Surface `pipe` tiles (excluding `pipe_to_ground` endpoints) along Phase 1 `acid->batt`
        if (acidToBattPipe) {
          const tunnelEndpoints = new Set<string>();
          for (let i = 0; i < acidToBattPipe.tunnels.length; i++) {
            const t = acidToBattPipe.tunnels[i];
            tunnelEndpoints.add(tileKey(t.entry.gx, t.entry.gz));
            tunnelEndpoints.add(tileKey(t.exit.gx, t.exit.gz));
          }
          for (let i = 0; i < acidToBattPipe.path.length; i++) {
            const pt = acidToBattPipe.path[i];
            if (!tunnelEndpoints.has(tileKey(pt.gx, pt.gz))) {
              addAcidSurfaceSource(pt.gx, pt.gz);
            }
          }
        }

        acidToPuPipe = withReleasedPortAprons(
          reserved,
          stage5Aprons,
          [src, dst],
          () => {
            const tapCandidates: Array<{ tile: GridCoord; dist: number }> = [];
            const seenTap = new Set<string>();
            for (let i = 0; i < acidSurfaceSources.length; i++) {
              const sp = acidSurfaceSources[i];
              for (let d = 0; d < 4; d++) {
                const nx = sp.gx + CAPYTORIO_DIR_DX[d];
                const nz = sp.gz + CAPYTORIO_DIR_DZ[d];
                const nk = tileKey(nx, nz);
                if (seenTap.has(nk) || reserved.has(nk)) continue;
                if (!engine.canFootprintFit(nx, nz, 1, 1, undefined, false, false)) continue;
                if (isAdjacentToDifferentPlannedFluid(nx, nz, 'sulfuric_acid', plannedPipeFluids)) {
                  continue;
                }
                if (
                  !engine.fluidNetwork.checkFluidMixingForPlacement(
                    'chest',
                    'pipe',
                    nx,
                    nz,
                    0,
                    undefined,
                    undefined,
                    'sulfuric_acid'
                  ).ok
                ) {
                  continue;
                }
                seenTap.add(nk);
                tapCandidates.push({
                  tile: { gx: nx, gz: nz },
                  dist: Math.abs(nx - dst.gx) + Math.abs(nz - dst.gz),
                });
              }
            }
            tapCandidates.sort((a, b) => a.dist - b.dist);

            const maxTries = Math.min(6, tapCandidates.length);
            for (let i = 0; i < maxTries; i++) {
              const branched = routePipeBetweenPorts(
                engine,
                tapCandidates[i].tile,
                { gx: dst.gx, gz: dst.gz },
                'Pipe Sulfuric Acid to Processing Units',
                reserved,
                zoneMap.runwayLogisticsAvoid,
                'sulfuric_acid',
                24000,
                plannedPipeFluids
              );
              if (branched) return branched;
            }

            return routePipeBetweenPorts(
              engine,
              { gx: src.gx, gz: src.gz },
              { gx: dst.gx, gz: dst.gz },
              'Pipe Sulfuric Acid to Processing Units',
              reserved,
              zoneMap.runwayLogisticsAvoid,
              'sulfuric_acid',
              24000,
              plannedPipeFluids
            );
          },
          Boolean
        );
      }
    }

    const advOil = planAdvancedOilAndSolidFuelWingIfNeeded(
      engine,
      zoneMap,
      rootSegment,
      reserved,
      powerNodes,
      poleBudget,
      plannedPipeFluids,
      false
    );
    if (advOil.actions.length > 0) {
      chemActions.push(...advOil.actions);
    }

    if (lubePb) {
      const heavyIn = findPort(lubePb.instance, 'fluid_in_0');
      if (heavyIn) {
        let heavyTap = withReleasedPortAprons(
          reserved,
          stage5Aprons,
          [heavyIn],
          () =>
            planLiveFluidTapIfPresent(
              engine,
              'heavy_oil',
              'Tap Heavy Oil to Lubricant Plant',
              heavyIn,
              reserved,
              zoneMap.runwayLogisticsAvoid,
              plannedPipeFluids,
              powerNodes,
              poleBudget
            ),
          (acts) => acts.length > 0
        );
        if (heavyTap.length === 0 && advOil.heavyOilPort) {
          const directHeavy = withReleasedPortAprons(
            reserved,
            stage5Aprons,
            [heavyIn],
            () => {
              const pumped = buildPumpedPipeActions(
                engine,
                {
                  gx: advOil.heavyOilPort!.gx + CAPYTORIO_DIR_DX[advOil.heavyOilPort!.dir],
                  gz: advOil.heavyOilPort!.gz + CAPYTORIO_DIR_DZ[advOil.heavyOilPort!.dir],
                },
                { gx: heavyIn.gx, gz: heavyIn.gz },
                reserved,
                powerNodes,
                poleBudget,
                'Tap Heavy Oil to Lubricant Plant',
                'Piping Heavy Oil from the Advanced Oil Refinery into the Lubricant Chemical Plant for Electric Engines and Yellow Science.',
                zoneMap.runwayLogisticsAvoid,
                'heavy_oil'
              );
              return pumped ?? [];
            },
            (acts) => acts.length > 0
          );
          if (directHeavy.length > 0) {
            for (let pi = 0; pi < directHeavy.length; pi++) {
              const act = directHeavy[pi];
              if (act.kind === 'drag_pipe_line') {
                recordPlannedPipeDragFluids(plannedPipeFluids, act, 'heavy_oil');
              }
            }
            heavyTap = directHeavy;
          }
        }
        chemActions.push(...heavyTap);
      }
    }
    if (acidPb) {
      const waterIn = findPort(acidPb.instance, 'fluid_in_0');
      if (waterIn) {
        chemActions.push(
          ...withReleasedPortAprons(
            reserved,
            stage5Aprons,
            [waterIn],
            () =>
              planLiveFluidTapIfPresent(
                engine,
                'water',
                'Tap Water to Sulfuric Acid Plant',
                waterIn,
                reserved,
                zoneMap.runwayLogisticsAvoid,
                plannedPipeFluids,
                powerNodes,
                poleBudget
              ),
            (acts) => acts.length > 0
          )
        );
      }
      const acidIn0 = findPort(acidPb.instance, 'in_0');
      chemActions.push(
        ...withReleasedPortAprons(
          reserved,
          stage5Aprons,
          [acidIn0],
          () =>
            planHalfBeltExternalTapsIfLive(
              engine,
              segmentById,
              rootSegment,
              acidPb,
              'in_0',
              'sulfur',
              'Sulfur',
              'iron_plate',
              'Iron Plates',
              policy.beltTier,
              reserved,
              powerNodes,
              tappedSources,
              stage5SoftAvoid,
              poleBudget,
              stage5BusContext
            ),
          (acts) => acts.length > 0
        )
      );
    }
    if (battPb) {
      const battIn0 = findPort(battPb.instance, 'in_0');
      chemActions.push(
        ...withReleasedPortAprons(
          reserved,
          stage5Aprons,
          [battIn0],
          () =>
            planHalfBeltExternalTapsIfLive(
              engine,
              segmentById,
              rootSegment,
              battPb,
              'in_0',
              'iron_plate',
              'Iron Plates',
              'copper_plate',
              'Copper Plates',
              policy.beltTier,
              reserved,
              powerNodes,
              tappedSources,
              stage5SoftAvoid,
              poleBudget,
              stage5BusContext
            ),
          (acts) => acts.length > 0
        )
      );
    }
    if (elecEngPb) {
      const elecEngIn0 = findPort(elecEngPb.instance, 'in_0');
      chemActions.push(
        ...withReleasedPortAprons(
          reserved,
          stage5Aprons,
          [elecEngIn0],
          () =>
            planHalfBeltExternalTapsIfLive(
              engine,
              segmentById,
              rootSegment,
              elecEngPb,
              'in_0',
              'engine_unit',
              'Engine Units',
              'electronic_circuit',
              'Green Circuits',
              policy.beltTier,
              reserved,
              powerNodes,
              tappedSources,
              stage5SoftAvoid,
              poleBudget,
              stage5BusContext
            ),
          (acts) => acts.length > 0
        )
      );
    }
    // Bridge Stage 5 Phase 1 bay poles AFTER chemical pipes and bus taps
    for (const rid of ['lubricant', 'sulfuric_acid', 'battery', 'electric_engine_unit'] as CapytorioRecipeId[]) {
      const pb = byRecipe.get(rid);
      if (!pb) continue;
      chemActions.push(
        ...connectBayPowerToGrid(engine, pb.instance, powerNodes, reserved, poleBudget, stage5SoftAvoid)
      );
    }
    if (chemActions.length > 0) {
      phases.push({
        id: 'yellow_chemistry_complex',
        title: 'Build Lubricant, Sulfuric Acid, Battery & Electric Engine Complex',
        summary:
          'Stamp non-mixing chemical plants and fluid-fed Assembly Machine 2 bays along the spine.',
        actions: chemActions,
      });
    }

    // Phase 2: Processing Units (Blue Circuits), Low Density Structures, Bee Frames & Utility (Yellow) Science
    const yellowActions: ScienceTutorialAction[] = [];
    for (const rid of ['processing_unit', 'low_density_structure', 'bee_frame', 'utility_science_pack'] as CapytorioRecipeId[]) {
      const pb = byRecipe.get(rid);
      if (!pb) continue;
      yellowActions.push(...convertStampToBuildActions(pb.instance, reserved));
    }

    if (acidToPuPipe) {
      yellowActions.push(acidToPuPipe);
    }

    const beeFramePb = byRecipe.get('bee_frame');
    const ldsPb = byRecipe.get('low_density_structure');
    const yellowPb = byRecipe.get('utility_science_pack');

    const linkSolid = (
      fromPb: PlacedSpineBay | undefined,
      toPb: PlacedSpineBay | undefined,
      toPortId: string,
      label: string
    ) => {
      if (!fromPb || !toPb) return;
      const src = findPort(fromPb.instance, 'out_0');
      const dst = findPort(toPb.instance, toPortId);
      if (!src || !dst) return;
      const drag = withReleasedPortAprons(
        reserved,
        stage5Aprons,
        [src, dst],
        () =>
          routeBeltBetweenPorts(
            engine,
            { gx: src.gx, gz: src.gz },
            { gx: dst.gx, gz: dst.gz },
            dst.dir,
            label,
            reserved,
            stage5SoftAvoid,
            zoneMap.behindModuleStrips,
            rootSegment
          ),
        Boolean
      );
      if (drag) yellowActions.push(drag);
    };

    linkSolid(elecEngPb, beeFramePb, 'in_0', 'Route Electric Engines to Bee Frames');
    linkSolid(battPb, beeFramePb, 'in_1', 'Route Batteries to Bee Frames');
    linkSolid(ldsPb, yellowPb, 'in_0', 'Route Low Density Structures to Utility Science');
    linkSolid(blueCircPb, yellowPb, 'in_1', 'Route Processing Units to Utility Science');
    linkSolid(beeFramePb, yellowPb, 'in_2', 'Route Bee Frames to Utility Science');

    // Tap live factory feeds for Stage 5 solid intermediates (half-belt mergers first, then single-port LDS taps)
    if (blueCircPb) {
      const bcPort = findPort(blueCircPb.instance, 'in_0');
      yellowActions.push(
        ...withReleasedPortAprons(
          reserved,
          stage5Aprons,
          [bcPort],
          () =>
            planHalfBeltExternalTapsIfLive(
              engine,
              segmentById,
              rootSegment,
              blueCircPb,
              'in_0',
              'electronic_circuit',
              'Green Circuits',
              'advanced_circuit',
              'Red Circuits',
              policy.beltTier,
              reserved,
              powerNodes,
              tappedSources,
              stage5SoftAvoid,
              poleBudget,
              stage5BusContext
            ),
          (acts) => acts.length > 0
        )
      );
    }
    if (beeFramePb) {
      const bfPort = findPort(beeFramePb.instance, 'in_2');
      yellowActions.push(
        ...withReleasedPortAprons(
          reserved,
          stage5Aprons,
          [bfPort],
          () =>
            planHalfBeltExternalTapsIfLive(
              engine,
              segmentById,
              rootSegment,
              beeFramePb,
              'in_2',
              'steel_plate',
              'Steel Plates',
              'electronic_circuit',
              'Green Circuits',
              policy.beltTier,
              reserved,
              powerNodes,
              tappedSources,
              stage5SoftAvoid,
              poleBudget,
              stage5BusContext
            ),
          (acts) => acts.length > 0
        )
      );
    }
    if (ldsPb) {
      const ldsTaps: Array<{ portId: string; itemId: CapytorioItemId; label: string }> = [
        { portId: 'in_0', itemId: 'steel_plate', label: 'Steel Plates' },
        { portId: 'in_1', itemId: 'copper_plate', label: 'Copper Plates' },
        { portId: 'in_2', itemId: 'plastic_bar', label: 'Plastic Bars' },
      ];
      for (let i = 0; i < ldsTaps.length; i++) {
        const p = findPort(ldsPb.instance, ldsTaps[i].portId);
        if (!p) continue;
        yellowActions.push(
          ...withReleasedPortAprons(
            reserved,
            stage5Aprons,
            [p],
            () =>
              planExternalTapIfLive(
                engine,
                ldsTaps[i].itemId,
                ldsTaps[i].label,
                p,
                reserved,
                powerNodes,
                tappedSources,
                stage5SoftAvoid,
                poleBudget,
                stage5BusContext
              ),
            (acts) => acts.length > 0
          )
        );
      }
    }

    // Release all remaining Stage 5 unused port aprons BEFORE routing Utility Science to Labs
    // so stale axial aprons of already-connected input ports (e.g., `in_2` connected perpendicularly)
    // can never trap `yellowOut`.
    releaseUnusedPortAprons(reserved, stage5Aprons);

    if (yellowPb) {
      const yellowOut = findPort(yellowPb.instance, 'out_0');
      const labTargetPort = labInfo.targetPort;
      if (yellowOut && labTargetPort) {
        const labRouted = routeBeltToLabHead(
          engine,
          { gx: yellowOut.gx, gz: yellowOut.gz },
          labTargetPort,
          1,
          'production_science_pack',
          'utility_science_pack',
          'Route Utility (Yellow) Science to Labs',
          reserved,
          stage5SoftAvoid
        );
        if (labRouted.ok) {
          yellowActions.push(...labRouted.actions);
        }
      }
    }

    // Bridge Stage 5 Phase 2 bay poles AFTER ingredient links, taps, and Utility Science Lab belt
    for (const rid of ['processing_unit', 'low_density_structure', 'bee_frame', 'utility_science_pack'] as CapytorioRecipeId[]) {
      const pb = byRecipe.get(rid);
      if (!pb) continue;
      yellowActions.push(
        ...connectBayPowerToGrid(engine, pb.instance, powerNodes, reserved, poleBudget, stage5SoftAvoid)
      );
    }

    if (yellowActions.length > 0) {
      phases.push({
        id: 'yellow_science_line',
        title: 'Automate Processing Units, LDS, Bee Frames & Utility (Yellow) Science',
        summary:
          'Complete Yellow Science intermediates and merge Yellow Science onto the North Outer Lab belt.',
        actions: yellowActions,
      });
    }
  }

  phases.push({
    id: 'yellow_verify_labs',
    title: 'Verify Utility (Yellow) Science in Labs',
    summary: 'Confirm Utility (Yellow) Science packs arrive cleanly inside powered Research Labs.',
    actions: [
      {
        kind: 'verify_science_labs',
        label: 'Verify Utility (Yellow) Science Delivery',
        stage: 'yellow',
        requiredPacks: ['utility_science_pack'],
        labAnchors: labInfo.labAnchors,
        thought:
          'Utility (Yellow) Science shares the North Outer Lab belt with Production (Purple) Science, unlocking Rocket Silo and Space Age progression!',
      },
    ],
  });

  return {
    ok: true,
    plan: {
      stage: 'yellow_science_wing',
      phases,
      labAnchors: labInfo.labAnchors,
      labStampBounds: null,
      labMilitaryPort: labInfo.militaryPort,
      labBluePort: labInfo.bluePort,
      labPurpleYellowPort: labInfo.purpleYellowPort,
      powerNodes,
      targetRatesPerMin: { red: 30, green: 30, military: 15, blue: 15, purple: 9, yellow: 9 },
    },
    blockedReason: null,
  };
}
