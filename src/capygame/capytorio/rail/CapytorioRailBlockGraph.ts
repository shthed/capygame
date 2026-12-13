/**
 * Rail topology graph builder, BFS signal block partitioner, atomic chain-signal reservation,
 * and Factorio 2.0 directed A* rail pathfinder.
 */
import { CAPYTORIO_TILE_SIZE } from '../core/CapytorioData';
import { ObjectMinHeap } from '../core/CapytorioMinHeap';
import type {
  CapytorioRailRampState,
  CapytorioRailSegmentState,
  CapytorioRailSignalState,
  CapytorioRailStepContext,
  CapytorioTrainScheduleStop,
  CapytorioTrainState,
  CapytorioTrainStopState,
} from './CapytorioRailContracts';
import {
  doRailPiecesCross2D,
  doRailRampAndGroundSegmentCross2D,
  evaluateRailPiecePose,
  isCardinalDir16 as geomIsCardinalDir16,
  getRailPieceSignalSlots,
  getRailPieceTemplate,
  isPointOnRightSideOfRail,
} from './CapytorioRailGeometry';
import {
  CAPYTORIO_CAR_SPACING_METERS,
  CAPYTORIO_ELEVATED_RAIL_Y,
  CAPYTORIO_GROUND_RAIL_Y,
  CAPYTORIO_RAIL_RAMP_LENGTH_TILES,
  SCRATCH_CHAIN_BLOCKS,
  SCRATCH_POSE_2D,
  SCRATCH_QUEUE_DIRS,
  SCRATCH_QUEUE_NODES,
  SCRATCH_SIGNAL_CHECK,
  SCRATCH_SIGNAL_SLOTS,
  dir16ToYaw,
  edgeStateKey,
  getDir16Vector,
  getRampElevatedTopGrid,
  normalizeDir16,
  normalizeSignedAngleRad,
  oppositeDir16,
  shortestDir16Diff,
  tileKey,
  type DirectedTrackEdge,
  type RouteStep,
  type ScratchSignalCheckResult,
  type SignalBinding,
  type TrackNodeRecord,
  type TrainRoutePlan,
  type TrainStopBinding,
} from './CapytorioRailShared';

const _railNetworkOpenHeap = new ObjectMinHeap<unknown>(128);

export interface CapytorioRailBlockGraphHost {
  blockCount: number;
  readonly blockedOneWayEdges: Set<number>;
  readonly carNodeIdsByTrain: Map<number, number[]>;
  readonly nodeMatchScratch: { node: TrackNodeRecord | null; travelDir: 1 | -1 };
  readonly occupiedBlocks: Set<number>;
  readonly pendingReserveScratch: number[];
  readonly ramps: CapytorioRailRampState[];
  readonly reservedBlocks: Map<number, number>;
  readonly reservedBlocksByTrain: Map<number, number[]>;
  readonly segments: CapytorioRailSegmentState[];
  readonly signalBindings: Map<number, SignalBinding>;
  readonly signalByEdgeKey: Map<number, SignalBinding>;
  readonly signals: CapytorioRailSignalState[];
  readonly stopBindings: Map<number, TrainStopBinding>;
  readonly stopBindingsByNodeId: Map<number, TrainStopBinding[]>;
  readonly topologyRevision: number;
  readonly trackNodes: Map<number, TrackNodeRecord>;
  readonly trainRoutes: Map<number, TrainRoutePlan>;
  readonly trainStops: CapytorioTrainStopState[];
  readonly trains: CapytorioTrainState[];
  readonly visitedStateSet: Set<number>;
  getInternalStopEffectiveLimit(stop: CapytorioTrainStopState): number;
  getTrainStopEffectivePriority(stopId: number): number;
  isStopEffectivelyEnabled(stop: CapytorioTrainStopState): boolean;
}

export class CapytorioRailBlockGraph {
  constructor(private readonly host: CapytorioRailBlockGraphHost) {}

  public rebuildTopologyGraph(): void {
    this.host.trackNodes.clear();
    this.host.signalBindings.clear();
    this.host.signalByEdgeKey.clear();
    this.host.blockedOneWayEdges.clear();
    this.host.stopBindings.clear();
    this.host.stopBindingsByNodeId.clear();
    this.host.reservedBlocks.clear();
    this.host.reservedBlocksByTrain.clear();

    const portBuckets = new Map<string, Array<{ node: TrackNodeRecord; port: 0 | 1 }>>();
    const registerPort = (gx: number, gz: number, elevated: boolean, node: TrackNodeRecord, port: 0 | 1) => {
      const k = tileKey(gx, gz, elevated);
      let list = portBuckets.get(k);
      if (!list) {
        list = [];
        portBuckets.set(k, list);
      }
      list.push({ node, port });
    };

    // 1. Register all Factorio 2.1 rail segments using exact Radius-13 template geometry
    for (let i = 0; i < this.host.segments.length; i++) {
      const seg = this.host.segments[i];
      const tpl = getRailPieceTemplate(seg.dir16, seg.curveEndDir16);
      const outDir = tpl.curveEndDir16 ?? tpl.dir16;
      const p1Gx = seg.gx + tpl.dgx;
      const p1Gz = seg.gz + tpl.dgz;
      const lengthMeters = tpl.arcLengthTiles * CAPYTORIO_TILE_SIZE;

      const node: TrackNodeRecord = {
        id: seg.id,
        isRamp: false,
        segment: seg,
        ramp: null,
        p0Gx: seg.gx,
        p0Gz: seg.gz,
        p0Elevated: seg.elevated,
        p0InDir16: tpl.dir16,
        p0OutDir16: oppositeDir16(tpl.dir16),
        p1Gx,
        p1Gz,
        p1Elevated: seg.elevated,
        p1InDir16: oppositeDir16(outDir),
        p1OutDir16: outDir,
        lengthMeters,
        fwdEdges: [],
        revEdges: [],
        crossingNodeIds: [],
        blockId: 0,
      };
      this.host.trackNodes.set(node.id, node);
      registerPort(node.p0Gx, node.p0Gz, node.p0Elevated, node, 0);
      registerPort(node.p1Gx, node.p1Gz, node.p1Elevated, node, 1);
    }

    // 2. Register all 4x16 rail ramps
    for (let i = 0; i < this.host.ramps.length; i++) {
      const ramp = this.host.ramps[i];
      const top = getRampElevatedTopGrid(ramp);
      const lengthMeters = CAPYTORIO_RAIL_RAMP_LENGTH_TILES * CAPYTORIO_TILE_SIZE;
      const node: TrackNodeRecord = {
        id: ramp.id,
        isRamp: true,
        segment: null,
        ramp,
        p0Gx: ramp.gx,
        p0Gz: ramp.gz,
        p0Elevated: false,
        p0InDir16: ramp.dir16,
        p0OutDir16: oppositeDir16(ramp.dir16),
        p1Gx: top.gx,
        p1Gz: top.gz,
        p1Elevated: true,
        p1InDir16: oppositeDir16(ramp.dir16),
        p1OutDir16: ramp.dir16,
        lengthMeters,
        fwdEdges: [],
        revEdges: [],
        crossingNodeIds: [],
        blockId: 0,
      };
      this.host.trackNodes.set(node.id, node);
      registerPort(node.p0Gx, node.p0Gz, false, node, 0);
      registerPort(node.p1Gx, node.p1Gz, true, node, 1);
    }

    // 3. Connect directed edges at matching ports with exact Factorio 2.1 tangent match
    portBuckets.forEach((entries) => {
      for (let i = 0; i < entries.length; i++) {
        const a = entries[i];
        const aOutHeading = a.port === 1 ? a.node.p1OutDir16 : a.node.p0OutDir16;
        const aInHeading = a.port === 0 ? a.node.p0InDir16 : a.node.p1InDir16;
        const aEdgeList = a.port === 1 ? a.node.fwdEdges : a.node.revEdges;

        for (let j = 0; j < entries.length; j++) {
          if (i === j) continue;
          const b = entries[j];
          if (a.node.id === b.node.id) continue;
          const bInHeading = b.port === 0 ? b.node.p0InDir16 : b.node.p1InDir16;
          if (aOutHeading === bInHeading) {
            const toTravelDir: 1 | -1 = b.port === 0 ? 1 : -1;
            if (!aEdgeList.some((e) => e.toNodeId === b.node.id && e.toTravelDir === toTravelDir)) {
              aEdgeList.push({ toNodeId: b.node.id, toTravelDir });
            }
          } else if (
            aInHeading !== bInHeading &&
            aInHeading !== oppositeDir16(bInHeading)
          ) {
            // Non-collinear tracks meeting at the same even-grid vertex (e.g. 90-deg flat diamond
            // crossing or 45-deg X-crossing) physically overlap and MUST share a signal block.
            if (!a.node.crossingNodeIds.includes(b.node.id)) {
              a.node.crossingNodeIds.push(b.node.id);
            }
            if (!b.node.crossingNodeIds.includes(a.node.id)) {
              b.node.crossingNodeIds.push(a.node.id);
            }
          }
        }
      }
    });

    // 4. Register same-elevation geometric crossings (diamond, diagonal & curved crossovers share a signal block)
    const segCount = this.host.segments.length;
    for (let i = 0; i < segCount; i++) {
      const segA = this.host.segments[i];
      const nodeA = this.host.trackNodes.get(segA.id);
      if (!nodeA) continue;
      for (let j = i + 1; j < segCount; j++) {
        const segB = this.host.segments[j];
        if (segA.elevated !== segB.elevated) continue;
        if (
          doRailPiecesCross2D(
            segA.gx,
            segA.gz,
            segA.dir16,
            segA.curveEndDir16,
            segB.gx,
            segB.gz,
            segB.dir16,
            segB.curveEndDir16
          )
        ) {
          const nodeB = this.host.trackNodes.get(segB.id);
          if (!nodeB) continue;
          if (!nodeA.crossingNodeIds.includes(nodeB.id)) nodeA.crossingNodeIds.push(nodeB.id);
          if (!nodeB.crossingNodeIds.includes(nodeA.id)) nodeB.crossingNodeIds.push(nodeA.id);
        }
      }
    }

    // 4b. Register ground-layer crossings overlapping a rail_ramp's ground-level lower span (elevated rails stay isolated)
    for (let r = 0; r < this.host.ramps.length; r++) {
      const ramp = this.host.ramps[r];
      const rampNode = this.host.trackNodes.get(ramp.id);
      if (!rampNode) continue;
      for (let s = 0; s < segCount; s++) {
        const seg = this.host.segments[s];
        if (seg.elevated) continue;
        if (
          doRailRampAndGroundSegmentCross2D(
            ramp.gx,
            ramp.gz,
            ramp.dir16,
            seg.gx,
            seg.gz,
            seg.dir16,
            seg.curveEndDir16
          )
        ) {
          const segNode = this.host.trackNodes.get(seg.id);
          if (!segNode) continue;
          if (!rampNode.crossingNodeIds.includes(segNode.id)) rampNode.crossingNodeIds.push(segNode.id);
          if (!segNode.crossingNodeIds.includes(rampNode.id)) segNode.crossingNodeIds.push(rampNode.id);
        }
      }
    }

    // 5. Bind signals to ALL guarded track nodes entering the matched rail port (including curved & half-diagonal rails)
    const signalSplitEdges = new Set<string>();
    const undirEdgeKey = (a: number, b: number) => (a < b ? `${a}|${b}` : `${b}|${a}`);
    const boundSignalPorts: Array<{
      binding: SignalBinding;
      portKey: string;
    }> = [];

    for (let i = 0; i < this.host.signals.length; i++) {
      const sig = this.host.signals[i];
      const match = this.findGuardedNodeForSignal(sig);
      if (!match) {
        sig.unbound = true;
        sig.color = 'red';
        continue;
      }
      sig.unbound = false;

      const { node, travelDir } = match;
      const portGx = travelDir === 1 ? node.p0Gx : node.p1Gx;
      const portGz = travelDir === 1 ? node.p0Gz : node.p1Gz;
      const portElev = travelDir === 1 ? node.p0Elevated : node.p1Elevated;
      const portKey = tileKey(portGx, portGz, portElev);
      const portEntries = portBuckets.get(portKey) ?? [];

      const fromNodeIds: number[] = [];
      const guardedEntries: Array<{ node: TrackNodeRecord; travelDir: 1 | -1 }> = [];

      for (let p = 0; p < portEntries.length; p++) {
        const entry = portEntries[p];
        const entryInHeading = entry.port === 0 ? entry.node.p0InDir16 : entry.node.p1InDir16;
        if (shortestDir16Diff(entryInHeading, sig.dir16) <= 1) {
          const tDir: 1 | -1 = entry.port === 0 ? 1 : -1;
          guardedEntries.push({ node: entry.node, travelDir: tDir });
          const entryPortEdges = tDir === 1 ? entry.node.revEdges : entry.node.fwdEdges;
          for (let k = 0; k < entryPortEdges.length; k++) {
            const prevId = entryPortEdges[k].toNodeId;
            if (!fromNodeIds.includes(prevId)) fromNodeIds.push(prevId);
            signalSplitEdges.add(undirEdgeKey(prevId, entry.node.id));
          }
        }
      }

      // Ensure the directly matched curved/straight node is always guarded even if signal sits near curve midpoint
      if (!guardedEntries.some((ge) => ge.node.id === node.id && ge.travelDir === travelDir)) {
        guardedEntries.push({ node, travelDir });
        const entryPortEdges = travelDir === 1 ? node.revEdges : node.fwdEdges;
        for (let k = 0; k < entryPortEdges.length; k++) {
          const prevId = entryPortEdges[k].toNodeId;
          if (!fromNodeIds.includes(prevId)) fromNodeIds.push(prevId);
          signalSplitEdges.add(undirEdgeKey(prevId, node.id));
        }
      }

      const binding: SignalBinding = {
        signal: sig,
        guardedNodeId: node.id,
        guardedTravelDir: travelDir,
        guardedEntries: guardedEntries.map((ge) => ({ nodeId: ge.node.id, travelDir: ge.travelDir })),
        fromNodeIds,
        guardedBlockId: 0,
      };
      this.host.signalBindings.set(sig.id, binding);
      boundSignalPorts.push({ binding, portKey });
      for (let g = 0; g < guardedEntries.length; g++) {
        const ge = guardedEntries[g];
        this.host.signalByEdgeKey.set(edgeStateKey(ge.node.id, ge.travelDir), binding);
      }
    }

    // 5b. Paired Bidirectional Signal Enforcement:
    // Any rail joint with a signal on only one side acts as a strict one-way no-entry barrier
    // against travel passing that signal on the LEFT, unless paired with an opposing signal.
    for (let i = 0; i < boundSignalPorts.length; i++) {
      const { binding, portKey } = boundSignalPorts[i];
      const oppHeading = oppositeDir16(binding.signal.dir16);
      const portEntries = portBuckets.get(portKey) ?? [];
      let foundOpposingJointEntry = false;
      for (let p = 0; p < portEntries.length; p++) {
        const entry = portEntries[p];
        const entryInHeading = entry.port === 0 ? entry.node.p0InDir16 : entry.node.p1InDir16;
        if (shortestDir16Diff(entryInHeading, oppHeading) <= 1) {
          foundOpposingJointEntry = true;
          const oppDir: 1 | -1 = entry.port === 0 ? 1 : -1;
          const oppKey = edgeStateKey(entry.node.id, oppDir);
          if (!this.host.signalByEdgeKey.has(oppKey)) {
            this.host.blockedOneWayEdges.add(oppKey);
          }
        }
      }
      if (!foundOpposingJointEntry) {
        // Standalone/mid-curve signal: block reverse traversal of the guarded node unless paired
        const revDir: 1 | -1 = binding.guardedTravelDir === 1 ? -1 : 1;
        const revKey = edgeStateKey(binding.guardedNodeId, revDir);
        if (!this.host.signalByEdgeKey.has(revKey)) {
          this.host.blockedOneWayEdges.add(revKey);
        }
      }
    }

    // 6. Partition contiguous Signal Blocks via BFS (strictly NOT crossing signal boundaries)
    let nextBlockId = 1;
    const queue: number[] = [];
    this.host.trackNodes.forEach((startNode) => {
      if (startNode.blockId !== 0) return;
      const bid = nextBlockId++;
      startNode.blockId = bid;
      queue.length = 0;
      queue.push(startNode.id);
      let head = 0;

      while (head < queue.length) {
        const currId = queue[head++];
        const curr = this.host.trackNodes.get(currId);
        if (!curr) continue;

        // Forward neighbors
        for (let k = 0; k < curr.fwdEdges.length; k++) {
          const nxtId = curr.fwdEdges[k].toNodeId;
          if (signalSplitEdges.has(undirEdgeKey(currId, nxtId))) continue;
          const nxt = this.host.trackNodes.get(nxtId);
          if (nxt && nxt.blockId === 0) {
            nxt.blockId = bid;
            queue.push(nxtId);
          }
        }
        // Reverse neighbors
        for (let k = 0; k < curr.revEdges.length; k++) {
          const nxtId = curr.revEdges[k].toNodeId;
          if (signalSplitEdges.has(undirEdgeKey(currId, nxtId))) continue;
          const nxt = this.host.trackNodes.get(nxtId);
          if (nxt && nxt.blockId === 0) {
            nxt.blockId = bid;
            queue.push(nxtId);
          }
        }
        // Same-elevation geometric crossing neighbors
        for (let k = 0; k < curr.crossingNodeIds.length; k++) {
          const nxtId = curr.crossingNodeIds[k];
          const nxt = this.host.trackNodes.get(nxtId);
          if (nxt && nxt.blockId === 0) {
            nxt.blockId = bid;
            queue.push(nxtId);
          }
        }
      }
    });

    this.host.blockCount = nextBlockId - 1;

    // Write computed blockIds back onto segments, ramps & signal bindings
    this.host.trackNodes.forEach((node) => {
      if (node.segment) node.segment.blockId = node.blockId;
      if (node.ramp) node.ramp.blockId = node.blockId;
    });

    this.host.signalBindings.forEach((binding) => {
      const guardedNode = this.host.trackNodes.get(binding.guardedNodeId);
      if (guardedNode) {
        (binding as { guardedBlockId: number }).guardedBlockId = guardedNode.blockId;
      }
    });

    // 7. Bind train stops to nearest compatible ground track node
    for (let i = 0; i < this.host.trainStops.length; i++) {
      const stop = this.host.trainStops[i];
      const match = this.findNodeForTrainStop(stop);
      if (!match) continue;
      const binding: TrainStopBinding = {
        stop,
        nodeId: match.node.id,
        travelDir: match.travelDir,
      };
      this.host.stopBindings.set(stop.id, binding);
      let list = this.host.stopBindingsByNodeId.get(match.node.id);
      if (!list) {
        list = [];
        this.host.stopBindingsByNodeId.set(match.node.id, list);
      }
      list.push(binding);
    }
  }

  public findGuardedNodeForSignal(
    sig: CapytorioRailSignalState
  ): { node: TrackNodeRecord; travelDir: 1 | -1 } | null {
    let bestNode: TrackNodeRecord | null = null;
    let bestDir: 1 | -1 = 1;
    let bestScore = 11.5;

    this.host.trackNodes.forEach((node) => {
      // Signals are strictly forbidden on sloped rail_ramp spans
      if (node.isRamp) return;
      if (node.p0Elevated !== sig.elevated) return;

      // Check Port 0 entry (travelDir = +1) — reject left-side; prefer strict right-side over legacy centerline
      if (
        shortestDir16Diff(node.p0InDir16, sig.dir16) <= 1 &&
        isPointOnRightSideOfRail(node.p0Gx, node.p0Gz, node.p0InDir16, sig.gx, sig.gz, true)
      ) {
        const dx = node.p0Gx - sig.gx;
        const dz = node.p0Gz - sig.gz;
        const dSq = dx * dx + dz * dz;
        if (dSq < 9.5) {
          const strictRight = isPointOnRightSideOfRail(
            node.p0Gx,
            node.p0Gz,
            node.p0InDir16,
            sig.gx,
            sig.gz,
            false
          );
          const score = dSq + (strictRight ? 0 : 2.0);
          if (score < bestScore) {
            bestScore = score;
            bestNode = node;
            bestDir = 1;
          }
        }
      }
      // Check Port 1 entry (travelDir = -1) — reject left-side; prefer strict right-side over legacy centerline
      if (
        shortestDir16Diff(node.p1InDir16, sig.dir16) <= 1 &&
        isPointOnRightSideOfRail(node.p1Gx, node.p1Gz, node.p1InDir16, sig.gx, sig.gz, true)
      ) {
        const dx = node.p1Gx - sig.gx;
        const dz = node.p1Gz - sig.gz;
        const dSq = dx * dx + dz * dz;
        if (dSq < 9.5) {
          const strictRight = isPointOnRightSideOfRail(
            node.p1Gx,
            node.p1Gz,
            node.p1InDir16,
            sig.gx,
            sig.gz,
            false
          );
          const score = dSq + (strictRight ? 0 : 2.0);
          if (score < bestScore) {
            bestScore = score;
            bestNode = node;
            bestDir = -1;
          }
        }
      }
      // Check Factorio 2.1 curve / half-diagonal right-hand signal attachment slots
      if (node.segment && (node.segment.curveEndDir16 !== undefined || node.segment.kind === 'half_diagonal')) {
        getRailPieceSignalSlots(
          node.segment.gx,
          node.segment.gz,
          node.segment.dir16,
          node.segment.curveEndDir16,
          SCRATCH_SIGNAL_SLOTS
        );
        for (let s = 0; s < SCRATCH_SIGNAL_SLOTS.length; s++) {
          const slot = SCRATCH_SIGNAL_SLOTS[s];
          if (shortestDir16Diff(slot.dir16, sig.dir16) > 1) continue;
          const dx = slot.relGx - sig.gx;
          const dz = slot.relGz - sig.gz;
          const dSq = dx * dx + dz * dz;
          if (dSq <= 3.0 && dSq < bestScore) {
            bestScore = dSq;
            bestNode = node;
            bestDir = slot.travelDir;
          }
        }
      }
    });

    return bestNode ? { node: bestNode, travelDir: bestDir } : null;
  }

  public findNodeForTrainStop(
    stop: CapytorioTrainStopState
  ): { node: TrackNodeRecord; travelDir: 1 | -1 } | null {
    if (!this.findNodeForTrainStopInto(stop, this.host.nodeMatchScratch) || !this.host.nodeMatchScratch.node) {
      return null;
    }
    return { node: this.host.nodeMatchScratch.node, travelDir: this.host.nodeMatchScratch.travelDir };
  }

  public findNodeForTrainStopInto(
    stop: CapytorioTrainStopState,
    out: { node: TrackNodeRecord | null; travelDir: 1 | -1 }
  ): boolean {
    let bestNode: TrackNodeRecord | null = null;
    let bestDir: 1 | -1 = 1;
    let bestScore = 20.0;

    this.host.trackNodes.forEach((node) => {
      // Train stops bind strictly to straight, level, cardinal ground rails
      if (
        node.isRamp ||
        node.p0Elevated ||
        !node.segment ||
        node.segment.kind !== 'straight' ||
        !geomIsCardinalDir16(node.segment.dir16)
      ) {
        return;
      }
      const midGx = (node.p0Gx + node.p1Gx) * 0.5;
      const midGz = (node.p0Gz + node.p1Gz) * 0.5;

      const d0 = Math.min(
        (node.p0Gx - stop.gx) ** 2 + (node.p0Gz - stop.gz) ** 2,
        (midGx - stop.gx) ** 2 + (midGz - stop.gz) ** 2,
        (node.p1Gx - stop.gx) ** 2 + (node.p1Gz - stop.gz) ** 2
      );
      if (d0 >= 18.0) return;

      if (
        shortestDir16Diff(node.p0InDir16, stop.dir16) <= 1 &&
        isPointOnRightSideOfRail(midGx, midGz, node.p0InDir16, stop.gx, stop.gz, true)
      ) {
        const strictRight = isPointOnRightSideOfRail(
          midGx,
          midGz,
          node.p0InDir16,
          stop.gx,
          stop.gz,
          false
        );
        const score = d0 + (strictRight ? 0 : 2.0);
        if (score < bestScore) {
          bestScore = score;
          bestNode = node;
          bestDir = 1;
        }
      } else if (
        shortestDir16Diff(node.p1InDir16, stop.dir16) <= 1 &&
        isPointOnRightSideOfRail(midGx, midGz, node.p1InDir16, stop.gx, stop.gz, true)
      ) {
        const strictRight = isPointOnRightSideOfRail(
          midGx,
          midGz,
          node.p1InDir16,
          stop.gx,
          stop.gz,
          false
        );
        const score = d0 + (strictRight ? 0 : 2.0);
        if (score < bestScore) {
          bestScore = score;
          bestNode = node;
          bestDir = -1;
        }
      }
    });

    out.node = bestNode;
    out.travelDir = bestDir;
    return bestNode !== null;
  }

  // =========================================================================
  // Block Occupancy & Signal Color Evaluation
  // =========================================================================

  public rebuildOccupiedBlocks(): void {
    this.host.occupiedBlocks.clear();
    for (let t = 0; t < this.host.trains.length; t++) {
      const train = this.host.trains[t];
      const leadNode = this.host.trackNodes.get(train.currentSegmentId);
      if (leadNode && leadNode.blockId > 0) {
        this.host.occupiedBlocks.add(leadNode.blockId);
      }
      const carNodes = this.host.carNodeIdsByTrain.get(train.id);
      if (carNodes) {
        for (let i = 0; i < carNodes.length; i++) {
          const node = this.host.trackNodes.get(carNodes[i]);
          if (node && node.blockId > 0) {
            this.host.occupiedBlocks.add(node.blockId);
          }
        }
      }
    }
  }

  public recomputeBlockOccupancyAndSignals(_ctx: CapytorioRailStepContext | null): void {
    this.rebuildOccupiedBlocks();
    this.updateAllSignalColors();
  }

  public updateAllSignalColors(): void {
    // Pass 1: Evaluate all regular signals first
    for (let i = 0; i < this.host.signals.length; i++) {
      const sig = this.host.signals[i];
      if (sig.isChain) continue;
      const binding = this.host.signalBindings.get(sig.id);
      if (sig.circuitClosed || !binding || binding.guardedBlockId <= 0) {
        sig.color = 'red';
      } else if (this.host.occupiedBlocks.has(binding.guardedBlockId)) {
        sig.color = 'red';
      } else if (this.host.reservedBlocks.has(binding.guardedBlockId)) {
        sig.color = 'yellow';
      } else {
        sig.color = 'green';
      }
    }

    // Pass 2: Evaluate chain signals based on immediate block + downstream regular signal exits
    for (let i = 0; i < this.host.signals.length; i++) {
      const sig = this.host.signals[i];
      if (!sig.isChain) continue;
      const binding = this.host.signalBindings.get(sig.id);
      if (sig.circuitClosed || !binding || binding.guardedBlockId <= 0) {
        sig.color = 'red';
        continue;
      }
      if (this.host.occupiedBlocks.has(binding.guardedBlockId)) {
        sig.color = 'red';
        continue;
      }
      if (this.host.reservedBlocks.has(binding.guardedBlockId)) {
        sig.color = 'yellow';
        continue;
      }

      // BFS forward through guarded chain block(s) to find all downstream regular exit signals
      let totalExits = 0;
      let clearExits = 0;
      this.host.visitedStateSet.clear();
      SCRATCH_QUEUE_NODES.length = 0;
      SCRATCH_QUEUE_DIRS.length = 0;
      for (let g = 0; g < binding.guardedEntries.length; g++) {
        const ge = binding.guardedEntries[g];
        const sKey = edgeStateKey(ge.nodeId, ge.travelDir);
        if (!this.host.visitedStateSet.has(sKey)) {
          this.host.visitedStateSet.add(sKey);
          SCRATCH_QUEUE_NODES.push(ge.nodeId);
          SCRATCH_QUEUE_DIRS.push(ge.travelDir);
        }
      }

      let head = 0;
      let steps = 0;
      while (head < SCRATCH_QUEUE_NODES.length && steps < 256) {
        steps++;
        const nodeId = SCRATCH_QUEUE_NODES[head];
        const tDir = SCRATCH_QUEUE_DIRS[head];
        head++;
        const node = this.host.trackNodes.get(nodeId);
        if (!node) continue;

        const edges = tDir === 1 ? node.fwdEdges : node.revEdges;
        for (let e = 0; e < edges.length; e++) {
          const edge = edges[e];
          const stateKey = edgeStateKey(edge.toNodeId, edge.toTravelDir);
          if (this.host.blockedOneWayEdges.has(stateKey)) continue;
          const edgeSig = this.host.signalByEdgeKey.get(stateKey);
          if (edgeSig) {
            if (!edgeSig.signal.isChain) {
              totalExits++;
              if (edgeSig.signal.color === 'green') {
                clearExits++;
              }
              continue; // Stop at regular exit signal
            }
            // Downstream chain signal: if its immediate block is occupied/closed, this branch is blocked
            if (
              edgeSig.signal.circuitClosed ||
              edgeSig.guardedBlockId <= 0 ||
              this.host.occupiedBlocks.has(edgeSig.guardedBlockId) ||
              this.host.reservedBlocks.has(edgeSig.guardedBlockId)
            ) {
              totalExits++;
              continue;
            }
          }
          if (!this.host.visitedStateSet.has(stateKey)) {
            this.host.visitedStateSet.add(stateKey);
            SCRATCH_QUEUE_NODES.push(edge.toNodeId);
            SCRATCH_QUEUE_DIRS.push(edge.toTravelDir);
          }
        }
      }

      if (totalExits === 0) {
        sig.color = 'green';
      } else if (clearExits === 0) {
        sig.color = 'red';
      } else if (clearExits < totalExits) {
        sig.color = 'blue';
      } else {
        sig.color = 'green';
      }
    }
  }


  public releaseTrainReservations(trainId: number): void {
    const held = this.host.reservedBlocksByTrain.get(trainId);
    if (!held) return;
    for (let i = 0; i < held.length; i++) {
      const bId = held[i];
      if (this.host.reservedBlocks.get(bId) === trainId) {
        this.host.reservedBlocks.delete(bId);
      }
    }
    held.length = 0;
    this.host.reservedBlocksByTrain.delete(trainId);
  }

  public setTrainReservations(trainId: number, blocks: readonly number[]): void {
    const prev = this.host.reservedBlocksByTrain.get(trainId);
    if (prev) {
      for (let i = 0; i < prev.length; i++) {
        const bId = prev[i];
        if (this.host.reservedBlocks.get(bId) === trainId) {
          this.host.reservedBlocks.delete(bId);
        }
      }
      prev.length = 0;
    }
    if (blocks.length === 0) {
      if (prev) this.host.reservedBlocksByTrain.delete(trainId);
      return;
    }
    const target = prev ?? [];
    for (let i = 0; i < blocks.length; i++) {
      const bId = blocks[i];
      this.host.reservedBlocks.set(bId, trainId);
      target.push(bId);
    }
    if (!prev) {
      this.host.reservedBlocksByTrain.set(trainId, target);
    }
  }

  public checkAndReserveAheadSignals(
    train: CapytorioTrainState,
    route: TrainRoutePlan,
    lookaheadMeters: number,
    commitOnBlocked: boolean = true
  ): ScratchSignalCheckResult {
    SCRATCH_SIGNAL_CHECK.blockedByBlueChain = false;
    this.host.pendingReserveScratch.length = 0;
    const currNode = this.host.trackNodes.get(train.currentSegmentId);
    if (!currNode) {
      if (commitOnBlocked) this.releaseTrainReservations(train.id);
      SCRATCH_SIGNAL_CHECK.blocked = false;
      SCRATCH_SIGNAL_CHECK.stopDistanceMeters = lookaheadMeters;
      return SCRATCH_SIGNAL_CHECK;
    }

    let distAccum = train.travelDir === 1
      ? (1 - train.segmentT) * currNode.lengthMeters
      : train.segmentT * currNode.lengthMeters;

    const currentBlockId = currNode.blockId;

    for (let idx = route.stepIndex + 1; idx < route.steps.length; idx++) {
      if (distAccum > lookaheadMeters) break;
      const step = route.steps[idx];
      const nextNode = this.host.trackNodes.get(step.nodeId);
      if (!nextNode) break;

      const stepEdgeKey = edgeStateKey(step.nodeId, step.travelDir);
      if (this.host.blockedOneWayEdges.has(stepEdgeKey)) {
        return this.finishBlockedSignalCheck(train.id, commitOnBlocked, Math.max(0, distAccum - 1.5), false);
      }

      const sigBinding = this.host.signalByEdgeKey.get(stepEdgeKey);
      if (sigBinding) {
        if (sigBinding.signal.circuitClosed) {
          return this.finishBlockedSignalCheck(train.id, commitOnBlocked, Math.max(0, distAccum - 1.5), false);
        }

        if (sigBinding.signal.isChain) {
          // Deadlock-free atomic chain reservation: collect all blocks through to & including the first regular exit block
          SCRATCH_CHAIN_BLOCKS.length = 0;
          let chainClear = true;
          let foundRegularExit = false;

          for (let j = idx; j < route.steps.length; j++) {
            const cStep = route.steps[j];
            const cNode = this.host.trackNodes.get(cStep.nodeId);
            if (!cNode) {
              chainClear = false;
              break;
            }
            const cEdgeKey = edgeStateKey(cStep.nodeId, cStep.travelDir);
            if (this.host.blockedOneWayEdges.has(cEdgeKey)) {
              chainClear = false;
              break;
            }
            const cSig = this.host.signalByEdgeKey.get(cEdgeKey);
            if (cSig && cSig.signal.circuitClosed) {
              chainClear = false;
              break;
            }
            const bId = cNode.blockId;
            if (bId > 0 && bId !== currentBlockId) {
              const resOwner = this.host.reservedBlocks.get(bId);
              if (this.host.occupiedBlocks.has(bId) || (resOwner !== undefined && resOwner !== train.id)) {
                chainClear = false;
                break;
              }
              if (!SCRATCH_CHAIN_BLOCKS.includes(bId)) {
                SCRATCH_CHAIN_BLOCKS.push(bId);
              }
            }
            if (j > idx && cSig && !cSig.signal.isChain) {
              foundRegularExit = true;
              break;
            }
          }

          if (!chainClear) {
            return this.finishBlockedSignalCheck(
              train.id,
              commitOnBlocked,
              Math.max(0, distAccum - 1.5),
              sigBinding.signal.color === 'blue'
            );
          }
          // Stage the entire chain + exit block for transactional commit
          for (let b = 0; b < SCRATCH_CHAIN_BLOCKS.length; b++) {
            const bId = SCRATCH_CHAIN_BLOCKS[b];
            if (!this.host.pendingReserveScratch.includes(bId)) {
              this.host.pendingReserveScratch.push(bId);
            }
          }
          if (foundRegularExit) {
            distAccum += nextNode.lengthMeters;
            continue;
          }
        } else {
          // Regular rail signal
          const bId = nextNode.blockId;
          if (bId > 0 && bId !== currentBlockId) {
            const resOwner = this.host.reservedBlocks.get(bId);
            if (this.host.occupiedBlocks.has(bId) || (resOwner !== undefined && resOwner !== train.id)) {
              return this.finishBlockedSignalCheck(train.id, commitOnBlocked, Math.max(0, distAccum - 1.5), false);
            }
            if (!this.host.pendingReserveScratch.includes(bId)) {
              this.host.pendingReserveScratch.push(bId);
            }
          }
        }
      }

      distAccum += nextNode.lengthMeters;
    }

    // All signals within lookahead are clear: atomically commit staged reservations
    this.setTrainReservations(train.id, this.host.pendingReserveScratch);
    this.host.pendingReserveScratch.length = 0;
    SCRATCH_SIGNAL_CHECK.blocked = false;
    SCRATCH_SIGNAL_CHECK.stopDistanceMeters = lookaheadMeters;
    return SCRATCH_SIGNAL_CHECK;
  }

  private finishBlockedSignalCheck(
    trainId: number,
    commitOnBlocked: boolean,
    stopDist: number,
    blueChain: boolean
  ): ScratchSignalCheckResult {
    if (commitOnBlocked) {
      this.setTrainReservations(trainId, this.host.pendingReserveScratch);
    }
    this.host.pendingReserveScratch.length = 0;
    SCRATCH_SIGNAL_CHECK.blocked = true;
    SCRATCH_SIGNAL_CHECK.blockedByBlueChain = blueChain;
    SCRATCH_SIGNAL_CHECK.stopDistanceMeters = stopDist;
    return SCRATCH_SIGNAL_CHECK;
  }

  // =========================================================================
  // Factorio 2.0 A* Directed Rail Pathfinder
  // =========================================================================

  public computeAStarRouteForScheduleStop(
    train: CapytorioTrainState,
    scheduleStop: CapytorioTrainScheduleStop,
    avoidBusyExits = false
  ): TrainRoutePlan | null {
    if (scheduleStop.targetRailSegmentId !== undefined) {
      return this.computeAStarRouteToSegment(train, scheduleStop.targetRailSegmentId, avoidBusyExits);
    }
    return this.computeAStarRoute(train, scheduleStop.stationName, avoidBusyExits);
  }

  public computeAStarRouteToSegment(
    train: CapytorioTrainState,
    targetSegmentId: number,
    avoidBusyExits = false
  ): TrainRoutePlan | null {
    const targetNode = this.host.trackNodes.get(targetSegmentId);
    if (!targetNode) return null;
    const goalKeyToStopId = new Map<string, number>();
    const sentinelId = -targetSegmentId;
    goalKeyToStopId.set(`${targetSegmentId}:1`, sentinelId);
    goalKeyToStopId.set(`${targetSegmentId}:-1`, sentinelId);
    const goalCoords = [{ gx: targetNode.p0Gx, gz: targetNode.p0Gz }];
    return this.runAStarSearch(train, '', goalKeyToStopId, goalCoords, avoidBusyExits);
  }

  public computeAStarRoute(
    train: CapytorioTrainState,
    targetStationName: string,
    avoidBusyExits = false
  ): TrainRoutePlan | null {
    // Collect candidate enabled stops with matching name and available trainLimit capacity
    const candidateStops: Array<{ binding: TrainStopBinding; priority: number }> = [];
    for (let i = 0; i < this.host.trainStops.length; i++) {
      const stop = this.host.trainStops[i];
      if (!this.host.isStopEffectivelyEnabled(stop)) continue;
      if (stop.name !== targetStationName) continue;

      const effLimit = this.host.getInternalStopEffectiveLimit(stop);
      if (effLimit === 0) continue; // Circuit train limit <= 0 blocks new dispatches
      if (effLimit > 0) {
        const assignedCount = this.countTrainsAssignedToStop(stop.id, train.id);
        if (assignedCount >= effLimit) continue;
      }

      const binding = this.host.stopBindings.get(stop.id);
      if (binding) {
        candidateStops.push({
          binding,
          priority: this.host.getTrainStopEffectivePriority(stop.id),
        });
      }
    }

    if (candidateStops.length === 0) return null;

    // Sort candidate stops by descending priority (Factorio 2.0: dispatch highest priority tier first)
    candidateStops.sort((a, b) => b.priority - a.priority);

    // Evaluate each distinct priority tier from highest to lowest; break ties within a tier by shortest A* cost
    let idx = 0;
    while (idx < candidateStops.length) {
      const tierPriority = candidateStops[idx].priority;
      const goalKeyToStopId = new Map<string, number>();
      const goalCoords: Array<{ gx: number; gz: number }> = [];
      while (idx < candidateStops.length && candidateStops[idx].priority === tierPriority) {
        const b = candidateStops[idx].binding;
        goalKeyToStopId.set(`${b.nodeId}:${b.travelDir}`, b.stop.id);
        goalCoords.push({ gx: b.stop.gx, gz: b.stop.gz });
        idx++;
      }

      const route = this.runAStarSearch(
        train,
        targetStationName,
        goalKeyToStopId,
        goalCoords,
        avoidBusyExits
      );
      if (route) return route;
    }

    return null;
  }

  private runAStarSearch(
    train: CapytorioTrainState,
    targetStationName: string,
    goalKeyToStopId: ReadonlyMap<string, number>,
    goalCoords: ReadonlyArray<{ gx: number; gz: number }>,
    avoidBusyExits: boolean
  ): TrainRoutePlan | null {
    const startNode = this.host.trackNodes.get(train.currentSegmentId);
    if (!startNode) return null;

    // Check if already at a candidate stop node
    const directGoal = goalKeyToStopId.get(`${train.currentSegmentId}:${train.travelDir}`);
    if (directGoal !== undefined) {
      return {
        targetStopId: directGoal,
        steps: [{ nodeId: train.currentSegmentId, travelDir: train.travelDir }],
        builtAtRevision: this.host.topologyRevision,
        stepIndex: 0,
      };
    }

    const startDirections: Array<1 | -1> =
      Math.abs(train.speedMps) < 0.25 && this.canTrainReverse(train)
        ? [train.travelDir, train.travelDir === 1 ? -1 : 1]
        : [train.travelDir];

    interface OpenItem {
      key: string;
      nodeId: number;
      travelDir: 1 | -1;
      g: number;
      f: number;
    }

    const gScore = new Map<string, number>();
    const parentMap = new Map<string, { prevKey: string | null; nodeId: number; travelDir: 1 | -1 }>();
    const openHeap = _railNetworkOpenHeap as ObjectMinHeap<OpenItem>;
    openHeap.reset();

    const heuristic = (nodeId: number): number => {
      const n = this.host.trackNodes.get(nodeId);
      if (!n) return 0;
      const nx = n.p0Gx * CAPYTORIO_TILE_SIZE;
      const nz = n.p0Gz * CAPYTORIO_TILE_SIZE;
      let best = Number.POSITIVE_INFINITY;
      for (let i = 0; i < goalCoords.length; i++) {
        const st = goalCoords[i];
        const d = Math.hypot(st.gx * CAPYTORIO_TILE_SIZE - nx, st.gz * CAPYTORIO_TILE_SIZE - nz);
        if (d < best) best = d;
      }
      return Number.isFinite(best) ? best : 0;
    };

    try {
      for (let i = 0; i < startDirections.length; i++) {
        const d = startDirections[i];
        const key = `${startNode.id}:${d}`;
        const startPenalty = d === train.travelDir ? 0 : 15;
        gScore.set(key, startPenalty);
        parentMap.set(key, { prevKey: null, nodeId: startNode.id, travelDir: d });
        const f = startPenalty + heuristic(startNode.id);
        openHeap.push({ key, nodeId: startNode.id, travelDir: d, g: startPenalty, f }, f);
      }

      let expansions = 0;
      const maxExpansions = 4096;

      while (openHeap.size > 0 && expansions < maxExpansions) {
        const curr = openHeap.pop()!;
        expansions++;
        if (curr.g > (gScore.get(curr.key) ?? Number.POSITIVE_INFINITY) + 1e-6) continue;

        const matchedStopId = goalKeyToStopId.get(curr.key);
        if (matchedStopId !== undefined) {
          // Reconstruct path
          const steps: RouteStep[] = [];
          let cursorKey: string | null = curr.key;
          while (cursorKey) {
            const rec = parentMap.get(cursorKey);
            if (!rec) break;
            steps.push({ nodeId: rec.nodeId, travelDir: rec.travelDir });
            cursorKey = rec.prevKey;
          }
          steps.reverse();
          return {
            targetStopId: matchedStopId,
            steps,
            builtAtRevision: this.host.topologyRevision,
            stepIndex: 0,
          };
        }

        const currNode = this.host.trackNodes.get(curr.nodeId);
        if (!currNode) continue;
        const edges = curr.travelDir === 1 ? currNode.fwdEdges : currNode.revEdges;

        for (let e = 0; e < edges.length; e++) {
          const edge = edges[e];
          const nextEdgeKey = edgeStateKey(edge.toNodeId, edge.toTravelDir);
          // Strict unpaired opposing signal no-entry barrier
          if (this.host.blockedOneWayEdges.has(nextEdgeKey)) continue;

          const nextNode = this.host.trackNodes.get(edge.toNodeId);
          if (!nextNode) continue;

          let edgeCost = nextNode.lengthMeters;

          // Non-target Train Stop penalty (+2000m eq.)
          const stopsOnNext = this.host.stopBindingsByNodeId.get(nextNode.id);
          if (stopsOnNext) {
            for (let s = 0; s < stopsOnNext.length; s++) {
              const sb = stopsOnNext[s];
              if (sb.travelDir === edge.toTravelDir && sb.stop.name !== targetStationName) {
                edgeCost += 2000;
              }
            }
          }

          // Occupied or reserved block penalty (higher when dynamically re-pathing around a blue chain signal)
          if (nextNode.blockId > 0 && nextNode.blockId !== startNode.blockId) {
            if (this.host.occupiedBlocks.has(nextNode.blockId)) {
              edgeCost += avoidBusyExits ? 3500 : 500;
            } else {
              const resOwner = this.host.reservedBlocks.get(nextNode.blockId);
              if (resOwner !== undefined && resOwner !== train.id) {
                edgeCost += avoidBusyExits ? 3000 : 600;
              }
            }
          }

          // Circuit-closed or blocked red signal penalty
          const sigBinding = this.host.signalByEdgeKey.get(nextEdgeKey);
          if (sigBinding) {
            if (sigBinding.signal.circuitClosed) {
              edgeCost += avoidBusyExits ? 4000 : 1000;
            } else if (avoidBusyExits && !sigBinding.signal.isChain && sigBinding.signal.color !== 'green') {
              edgeCost += 2500;
            }
          }

          const nextKey = `${edge.toNodeId}:${edge.toTravelDir}`;
          const tentativeG = curr.g + edgeCost;
          if (tentativeG < (gScore.get(nextKey) ?? Number.POSITIVE_INFINITY)) {
            gScore.set(nextKey, tentativeG);
            parentMap.set(nextKey, { prevKey: curr.key, nodeId: edge.toNodeId, travelDir: edge.toTravelDir });
            const f = tentativeG + heuristic(edge.toNodeId);
            openHeap.push(
              {
                key: nextKey,
                nodeId: edge.toNodeId,
                travelDir: edge.toTravelDir,
                g: tentativeG,
                f,
              },
              f
            );
          }
        }
      }

      return null;
    } finally {
      openHeap.reset();
    }
  }

  public countTrainsAssignedToStop(stopId: number, excludeTrainId: number): number {
    let count = 0;
    for (let i = 0; i < this.host.trains.length; i++) {
      const t = this.host.trains[i];
      if (t.id === excludeTrainId) continue;
      if (t.mode !== 'automatic') continue;
      if (t.state === 'wait_station' && t.parkedAtStopId === stopId) {
        count++;
        continue;
      }
      if (t.state === 'no_path' || !this.host.trackNodes.has(t.currentSegmentId)) {
        continue;
      }
      const route = this.host.trainRoutes.get(t.id);
      if (route && route.targetStopId === stopId) {
        count++;
      }
    }
    return count;
  }

  public canTrainReverse(train: CapytorioTrainState): boolean {
    if (train.cars.length === 1 && train.cars[0].kind === 'locomotive') return true;
    for (let i = 0; i < train.cars.length; i++) {
      if (train.cars[i].kind === 'locomotive' && (train.cars[i].reversed || i === train.cars.length - 1)) {
        return true;
      }
    }
    return false;
  }

  public computeRemainingRouteDistance(train: CapytorioTrainState, route: TrainRoutePlan): number {
    const currNode = this.host.trackNodes.get(train.currentSegmentId);
    if (!currNode) return 0;

    if (route.stepIndex >= route.steps.length - 1) {
      // On target stop segment: directional distance remaining to t = 0.5
      const remainT = train.travelDir === 1
        ? Math.max(0, 0.5 - train.segmentT)
        : Math.max(0, train.segmentT - 0.5);
      return remainT * currNode.lengthMeters;
    }

    let dist = train.travelDir === 1
      ? (1 - train.segmentT) * currNode.lengthMeters
      : train.segmentT * currNode.lengthMeters;

    for (let i = route.stepIndex + 1; i < route.steps.length; i++) {
      const n = this.host.trackNodes.get(route.steps[i].nodeId);
      if (!n) continue;
      if (i === route.steps.length - 1) {
        dist += n.lengthMeters * 0.5;
      } else {
        dist += n.lengthMeters;
      }
    }
    return dist;
  }


  public isNodeReachableDirected(
    startNodeId: number,
    startDir: 1 | -1,
    targetNodeId: number,
    maxTrackDistMeters: number
  ): boolean {
    if (startNodeId === targetNodeId) return true;
    const bestDist = new Map<number, number>();
    const startKey = edgeStateKey(startNodeId, startDir);
    bestDist.set(startKey, 0);
    const queue: Array<{ nodeId: number; dir: 1 | -1; dist: number }> = [
      { nodeId: startNodeId, dir: startDir, dist: 0 },
    ];
    let head = 0;
    let hops = 0;

    while (head < queue.length && hops < 64) {
      hops++;
      const cur = queue[head++];
      const node = this.host.trackNodes.get(cur.nodeId);
      if (!node) continue;
      const edges = cur.dir === 1 ? node.fwdEdges : node.revEdges;
      for (let i = 0; i < edges.length; i++) {
        const edge = edges[i];
        const nextNode = this.host.trackNodes.get(edge.toNodeId);
        if (!nextNode) continue;
        const nextDist = cur.dist + nextNode.lengthMeters;
        if (edge.toNodeId === targetNodeId && cur.dist <= maxTrackDistMeters) {
          return true;
        }
        if (nextDist > maxTrackDistMeters) continue;
        const nextKey = edgeStateKey(edge.toNodeId, edge.toTravelDir);
        const prevBest = bestDist.get(nextKey);
        if (prevBest === undefined || nextDist < prevBest) {
          bestDist.set(nextKey, nextDist);
          queue.push({ nodeId: edge.toNodeId, dir: edge.toTravelDir, dist: nextDist });
        }
      }
    }
    return false;
  }

}
