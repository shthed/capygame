// Pure Deterministic Interval-Allocated Slim Corridor Belt Router
// Keeps belts inside a dual-sided tutorial spine short, straight, parallel, and slim:
// 1. Interval-graph channel coloring reuses each corridor track column outside a stream's active [sMin..sMax] span
// 2. Automatic half-belt T-mergers in the corridor tap margin pair low-rate inputs (<= 50% belt capacity) cleanly
// 3. Deterministic 90-degree taps + single straight underground_belt hops at perpendicular crossings (zero zig-zags)
// Zero Three.js dependencies — 100% unit-testable via node:test.

import type { CapytorioDirection, CapytorioItemId } from '../core/CapytorioData';
import { CAPYTORIO_DIR_DX, CAPYTORIO_DIR_DZ } from '../core/CapytorioLogisticsMath';
import type { CapytorioFactoryEngine } from '../sim/CapytorioFactoryEngine';
import {
  routeBeltWithTunnels,
  reserveBeltTunnelSpans,
  type BeltRouteWithTunnelsResult,
} from './CapytorioTutorialRouters';
import {
  tileKey,
  type GridCoord,
  type PlannedBeltDrag,
  type PlannedMachineBuild,
} from './CapytorioTutorialSpatialCore';
import {
  spineLocalToWorld,
  worldToSpineLocal,
  type SpineSegment,
  type SpineSide,
} from './CapytorioTutorialSpinePlanner';

export const CORRIDOR_STREAM_VERTICAL_GAP = 2;

export interface CorridorEndpoint {
  /** World tile immediately outside the bay port (or the port itself). */
  coord: GridCoord;
  side: SpineSide | 'head';
  /** Spine-local along-axis coordinate `s`. */
  s: number;
  /** Spine-local cross-axis coordinate `t`. */
  t: number;
  /** Direction of flow entering (for consumer) or exiting (for producer). */
  dir: CapytorioDirection;
}

export interface CorridorStreamRequest {
  id: string;
  itemId: CapytorioItemId;
  /** Producer exit port (or external corridor head entry). */
  source: CorridorEndpoint;
  /** One or more consumer entry ports on Side A or Side B along this segment. */
  targets: CorridorEndpoint[];
}

export interface AssignedCorridorTrack {
  stream: CorridorStreamRequest;
  /** Assigned corridor cross-axis track column `t` in `[1 .. corridorWidth - 2]`. */
  trackT: number;
  /** Inclusive active along-spine interval `[sMin, sMax]` occupied by this stream. */
  sMin: number;
  sMax: number;
  /** True when the track flows in `+s` (`spineDir`), false when flowing `-s` (`opposite(spineDir)`). */
  flowsForward: boolean;
}

export interface CorridorHalfBeltMergePlan {
  /** Spine-local `(s, t)` of the center merge belt tile feeding directly into the bay port. */
  mergeS: number;
  mergeT: number;
  mergeWorld: GridCoord;
  mergeDir: CapytorioDirection;
  /** Entry tile for Lane 0 (`itemA`) approaching from `mergeS - 1`. */
  entryA: CorridorEndpoint;
  itemA: CapytorioItemId;
  /** Entry tile for Lane 1 (`itemB`) approaching from `mergeS + 1`. */
  entryB: CorridorEndpoint;
  itemB: CapytorioItemId;
  /** The 3 T-merger belt machines to place in the corridor tap margin. */
  machines: PlannedMachineBuild[];
}

export interface CorridorRoutingResult {
  tracks: AssignedCorridorTrack[];
  halfBeltMerges: CorridorHalfBeltMergePlan[];
  machines: PlannedMachineBuild[];
  beltDrags: PlannedBeltDrag[];
  /** Number of distinct corridor track columns actually used (slimness metric). */
  peakTracksUsed: number;
  /** Number of streams that reused a track column shared with an earlier non-overlapping stream. */
  reusedTrackCount: number;
  /** Streams that could not fit on orthogonal corridor tracks and need fallback A* routing. */
  overflowStreams: CorridorStreamRequest[];
}

function oppositeDir(dir: CapytorioDirection): CapytorioDirection {
  return ((dir + 2) & 3) as CapytorioDirection;
}

/**
 * Plans a crisp 3-tile half-belt T-merger directly in the corridor tap margin adjacent to a bay's
 * corridor-head input port (`t = corridorWidth - 1` for Side A, `t = 0` for Side B):
 * - `(portS, marginT)` flows straight into the bay (`sideADir` for Side A, `sideBDir` for Side B)
 * - `(portS - 1, marginT)` flows `+s` (`spineDir`) onto Lane 0 of the merge tile
 * - `(portS + 1, marginT)` flows `-s` (`opposite(spineDir)`) onto Lane 1 of the merge tile
 */
export function planCorridorHalfBeltMerge(
  segment: SpineSegment,
  side: SpineSide,
  portWorld: GridCoord,
  itemA: CapytorioItemId,
  itemB: CapytorioItemId,
  beltTool: 'transport_belt' | 'fast_transport_belt' | 'express_transport_belt' | 'turbo_transport_belt' = 'transport_belt',
  insetFromEdge: number = 0
): CorridorHalfBeltMergePlan {
  const local = worldToSpineLocal(segment, portWorld.gx, portWorld.gz);
  const mergeS = local.s;
  const edgeT = side === 'A' ? segment.corridorWidth - 1 : 0;
  const safeInset =
    insetFromEdge > 0 && segment.corridorWidth >= insetFromEdge + 2 ? insetFromEdge : 0;
  const mergeT = side === 'A' ? edgeT - safeInset : edgeT + safeInset;
  const mergeDir: CapytorioDirection = side === 'A' ? segment.sideADir : segment.sideBDir;

  const mergeWorld = spineLocalToWorld(segment, mergeS, mergeT);
  const entryAWorld = spineLocalToWorld(segment, mergeS - 1, mergeT);
  const entryBWorld = spineLocalToWorld(segment, mergeS + 1, mergeT);

  const dirA = segment.spineDir;
  const dirB = oppositeDir(segment.spineDir);

  const machines: PlannedMachineBuild[] = [
    {
      kind: 'place_machine',
      label: `${itemA} Half-Belt Merge Entry`,
      machineType: 'belt',
      toolId: beltTool,
      gx: entryAWorld.gx,
      gz: entryAWorld.gz,
      dir: dirA,
    },
    {
      kind: 'place_machine',
      label: `${itemB} Half-Belt Merge Entry`,
      machineType: 'belt',
      toolId: beltTool,
      gx: entryBWorld.gx,
      gz: entryBWorld.gz,
      dir: dirB,
    },
    {
      kind: 'place_machine',
      label: `${itemA}+${itemB} Half-Belt Merger`,
      machineType: 'belt',
      toolId: beltTool,
      gx: mergeWorld.gx,
      gz: mergeWorld.gz,
      dir: mergeDir,
    },
  ];
  for (let step = 1; step <= safeInset; step++) {
    const bridgeT = side === 'A' ? mergeT + step : mergeT - step;
    const bridgeWorld = spineLocalToWorld(segment, mergeS, bridgeT);
    machines.push({
      kind: 'place_machine',
      label: `${itemA}+${itemB} Half-Belt Feed`,
      machineType: 'belt',
      toolId: beltTool,
      gx: bridgeWorld.gx,
      gz: bridgeWorld.gz,
      dir: mergeDir,
    });
  }

  return {
    mergeS,
    mergeT,
    mergeWorld,
    mergeDir,
    entryA: {
      coord: entryAWorld,
      side,
      s: mergeS - 1,
      t: mergeT,
      dir: dirA,
    },
    itemA,
    entryB: {
      coord: entryBWorld,
      side,
      s: mergeS + 1,
      t: mergeT,
      dir: dirB,
    },
    itemB,
    machines,
  };
}

/**
 * Interval-graph channel coloring for slim corridor belt tracks:
 * - Each stream occupies `[sMin, sMax]` along `s` on a single straight track column `trackT`.
 * - Non-overlapping streams separated by `>= CORRIDOR_STREAM_VERTICAL_GAP` (2 tiles) cleanly REUSE
 *   the exact same track column — keeping the corridor narrow instead of expanding like a mega-bus!
 * - Side-A-only streams bias toward the Side-A side of the corridor; Side-B-only streams bias toward
 *   Side B; head-fed raw streams prefer outer tracks.
 */
export function assignCorridorBeltTracks(
  segment: SpineSegment,
  streams: readonly CorridorStreamRequest[]
): {
  assigned: AssignedCorridorTrack[];
  overflow: CorridorStreamRequest[];
  peakTracksUsed: number;
  reusedTrackCount: number;
} {
  // Reserve t=0 (Side B tap margin) and t=corridorWidth-1 (Side A tap margin) when corridorWidth >= 4
  const minTrackT = segment.corridorWidth >= 4 ? 1 : 0;
  const maxTrackT = segment.corridorWidth >= 4 ? segment.corridorWidth - 2 : segment.corridorWidth - 1;
  const availableTracks: number[] = [];
  for (let t = minTrackT; t <= maxTrackT; t++) {
    availableTracks.push(t);
  }

  // Compute exact active [sMin, sMax] span per stream
  const enriched = streams.map((stream) => {
    let sMin = stream.source.s;
    let sMax = stream.source.s;
    let avgTargetS = 0;
    let sideACount = stream.source.side === 'A' ? 1 : 0;
    let sideBCount = stream.source.side === 'B' ? 1 : 0;
    for (let i = 0; i < stream.targets.length; i++) {
      const tg = stream.targets[i];
      if (tg.s < sMin) sMin = tg.s;
      if (tg.s > sMax) sMax = tg.s;
      avgTargetS += tg.s;
      if (tg.side === 'A') sideACount++;
      if (tg.side === 'B') sideBCount++;
    }
    avgTargetS /= Math.max(1, stream.targets.length);
    const flowsForward = avgTargetS >= stream.source.s;
    const preferHighT = sideACount > sideBCount;
    const preferLowT = sideBCount > sideACount;
    return { stream, sMin, sMax, flowsForward, preferHighT, preferLowT };
  });

  // Sort by sMin ascending, then shorter spans first (optimal interval coloring packing!)
  enriched.sort((a, b) => {
    if (a.sMin !== b.sMin) return a.sMin - b.sMin;
    return a.sMax - a.sMin - (b.sMax - b.sMin);
  });

  // Track occupied intervals per track column
  const intervalsByTrack = new Map<number, Array<{ sMin: number; sMax: number }>>();
  for (let i = 0; i < availableTracks.length; i++) {
    intervalsByTrack.set(availableTracks[i], []);
  }

  const assigned: AssignedCorridorTrack[] = [];
  const overflow: CorridorStreamRequest[] = [];
  let reusedTrackCount = 0;

  for (let i = 0; i < enriched.length; i++) {
    const item = enriched[i];
    // Order candidate track columns by side affinity (innermost to the serving side first!)
    const orderedTracks = [...availableTracks].sort((ta, tb) => {
      if (item.preferHighT) return tb - ta;
      if (item.preferLowT) return ta - tb;
      // Head/cross-corridor streams prefer center-to-outer tracks
      const mid = (minTrackT + maxTrackT) * 0.5;
      return Math.abs(ta - mid) - Math.abs(tb - mid);
    });

    let chosenT: number | null = null;
    for (let ti = 0; ti < orderedTracks.length; ti++) {
      const candT = orderedTracks[ti];
      const existing = intervalsByTrack.get(candT)!;
      let conflicts = false;
      for (let ei = 0; ei < existing.length; ei++) {
        const iv = existing[ei];
        if (
          item.sMin <= iv.sMax + CORRIDOR_STREAM_VERTICAL_GAP &&
          item.sMax >= iv.sMin - CORRIDOR_STREAM_VERTICAL_GAP
        ) {
          conflicts = true;
          break;
        }
      }
      if (!conflicts) {
        chosenT = candT;
        if (existing.length > 0) reusedTrackCount++;
        existing.push({ sMin: item.sMin, sMax: item.sMax });
        break;
      }
    }

    if (chosenT === null) {
      overflow.push(item.stream);
    } else {
      assigned.push({
        stream: item.stream,
        trackT: chosenT,
        sMin: item.sMin,
        sMax: item.sMax,
        flowsForward: item.flowsForward,
      });
    }
  }

  let peakTracksUsed = 0;
  for (const ivs of intervalsByTrack.values()) {
    if (ivs.length > 0) peakTracksUsed++;
  }

  return {
    assigned,
    overflow,
    peakTracksUsed,
    reusedTrackCount,
  };
}

/**
 * Routes a straight orthogonal horizontal/cross-corridor leg from `(s, fromT)` to `(s, toT)`
 * along row `s`, using plain surface belts across open tiles and inserting single straight
 * `underground_belt` hops cleanly under any perpendicular occupied longitudinal track!
 */
function buildOrthogonalTapLeg(
  engine: CapytorioFactoryEngine,
  segment: SpineSegment,
  s: number,
  fromT: number,
  toT: number,
  flowTowardPositiveT: boolean,
  label: string,
  reserved: Set<string>,
  corridorOccupied: Set<string>
): PlannedBeltDrag | null {
  const startWorld = spineLocalToWorld(segment, s, fromT);
  const dir: CapytorioDirection = flowTowardPositiveT ? segment.sideADir : segment.sideBDir;

  if (fromT === toT) {
    const k = tileKey(startWorld.gx, startWorld.gz);
    if (reserved.has(k) || !engine.canFootprintFit(startWorld.gx, startWorld.gz, 1, 1, undefined, false, false)) {
      return null;
    }
    reserved.add(k);
    return {
      kind: 'drag_belt_line',
      label,
      path: [startWorld],
      finalDirOverride: dir,
    };
  }

  const goalWorld = spineLocalToWorld(segment, s, toT);

  // Use the battle-tested directional A* tunnel router strictly constrained to a tight 3-tile band
  // around row `s` so the tap stays crisp, straight, and weaves single straight underground tunnels!
  const routed: BeltRouteWithTunnelsResult | null = routeBeltWithTunnels(
    engine,
    startWorld,
    goalWorld,
    reserved,
    true,
    4000,
    4,
    corridorOccupied,
    14
  );
  if (!routed || routed.path.length === 0) return null;

  const drag: PlannedBeltDrag = {
    kind: 'drag_belt_line',
    label,
    path: routed.path,
    tunnels: routed.tunnels.length > 0 ? routed.tunnels : undefined,
    finalDirOverride: dir,
  };
  for (let i = 0; i < routed.path.length; i++) {
    reserved.add(tileKey(routed.path[i].gx, routed.path[i].gz));
  }
  if (routed.tunnels.length > 0) {
    reserveBeltTunnelSpans(reserved, routed.tunnels);
  }
  return drag;
}

/**
 * Emits crisp, straight longitudinal corridor tracks + perpendicular taps + automatic half-belt
 * T-mergers for a `SpineSegment`!
 * Guarantees:
 * - Longitudinal corridor streams occupy straight non-overlapping interval tracks (`trackT`)
 * - Perpendicular bay taps hop cleanly under crossing tracks with straight underground tunnels
 * - Zero diagonal staircases or messy spaghetti inside the corridor
 */
export function routeSlimCorridorStreams(
  engine: CapytorioFactoryEngine,
  segment: SpineSegment,
  streams: readonly CorridorStreamRequest[],
  halfBeltMerges: readonly CorridorHalfBeltMergePlan[],
  reserved: Set<string>
): CorridorRoutingResult {
  const machines: PlannedMachineBuild[] = [];
  const beltDrags: PlannedBeltDrag[] = [];
  const corridorOccupied = new Set<string>();

  // 1. Place half-belt T-mergers in the corridor tap margins first so track endpoints connect cleanly
  for (let i = 0; i < halfBeltMerges.length; i++) {
    const merge = halfBeltMerges[i];
    for (let j = 0; j < merge.machines.length; j++) {
      const m = merge.machines[j];
      machines.push(m);
      const k = tileKey(m.gx, m.gz);
      reserved.add(k);
      corridorOccupied.add(k);
    }
  }

  // 2. Assign slim interval-allocated tracks
  const { assigned, overflow, peakTracksUsed, reusedTrackCount } = assignCorridorBeltTracks(
    segment,
    streams
  );

  // 3. Emit straight longitudinal track spines first so perpendicular taps weave cleanly under them
  for (let i = 0; i < assigned.length; i++) {
    const tr = assigned[i];
    const dir = tr.flowsForward ? segment.spineDir : oppositeDir(segment.spineDir);
    const sStart = tr.flowsForward ? tr.sMin : tr.sMax;
    const sEnd = tr.flowsForward ? tr.sMax : tr.sMin;
    const step = tr.flowsForward ? 1 : -1;

    const path: GridCoord[] = [];
    for (let s = sStart; tr.flowsForward ? s <= sEnd : s >= sEnd; s += step) {
      const w = spineLocalToWorld(segment, s, tr.trackT);
      const k = tileKey(w.gx, w.gz);
      if (reserved.has(k) || !engine.canFootprintFit(w.gx, w.gz, 1, 1, undefined, false, false)) {
        continue;
      }
      path.push(w);
      reserved.add(k);
      corridorOccupied.add(k);
    }

    if (path.length > 0) {
      beltDrags.push({
        kind: 'drag_belt_line',
        label: `Corridor ${tr.stream.itemId} Track #${tr.trackT}`,
        path,
        finalDirOverride: dir,
      });
    }
  }

  // 4. Emit crisp perpendicular source-entry and target-tap legs crossing straight under longitudinal tracks
  for (let i = 0; i < assigned.length; i++) {
    const tr = assigned[i];
    const src = tr.stream.source;

    // Source -> Track leg (if source is on Side A or Side B rather than already on trackT)
    if (src.t !== tr.trackT) {
      const dirToTrack = tr.trackT > src.t ? 1 : -1;
      const startT = src.t;
      const goalT = tr.trackT - dirToTrack;
      const leg = buildOrthogonalTapLeg(
        engine,
        segment,
        src.s,
        startT,
        goalT,
        dirToTrack > 0,
        `${tr.stream.itemId} Corridor Entry`,
        reserved,
        corridorOccupied
      );
      if (leg) beltDrags.push(leg);
    }

    // Track -> Target leg(s)
    for (let ti = 0; ti < tr.stream.targets.length; ti++) {
      const tg = tr.stream.targets[ti];
      if (tg.t === tr.trackT) continue;
      const dirToTarget = tg.t > tr.trackT ? 1 : -1;
      const startT = tr.trackT + dirToTarget;
      const goalT = tg.t;
      const leg = buildOrthogonalTapLeg(
        engine,
        segment,
        tg.s,
        startT,
        goalT,
        dirToTarget > 0,
        `${tr.stream.itemId} Corridor Tap`,
        reserved,
        corridorOccupied
      );
      if (leg) beltDrags.push(leg);
    }
  }

  return {
    tracks: assigned,
    halfBeltMerges: [...halfBeltMerges],
    machines,
    beltDrags,
    peakTracksUsed,
    reusedTrackCount,
    overflowStreams: overflow,
  };
}

export interface LabHeadHalfBeltMergeCandidate {
  kind: 'outward_t_merge' | 'inline_t_merge' | 'side_load_existing';
  mergeWorld: GridCoord;
  mergeDir: CapytorioDirection;
  entryA: { coord: GridCoord; dir: CapytorioDirection };
  entryB: { coord: GridCoord; dir: CapytorioDirection };
  /** Only the MISSING 1x1 belt tiles (existing matching-dir belts are adopted, NEVER overwritten). */
  machines: PlannedMachineBuild[];
  /** All tiles belonging to this merger (reserved during A* routing so drag_belt_line never clobbers them). */
  mergeFootprint: GridCoord[];
  /** Approach tile 1 step behind the selected entry belt (A* goal). */
  targetApproach: GridCoord;
  /** Exact outgoing belt dir at `targetApproach` (`finalDirOverride`). */
  targetFinalDir: CapytorioDirection;
}

function isBeltLikeFeederInto(
  engine: CapytorioFactoryEngine,
  gx: number,
  gz: number,
  expectedDir: CapytorioDirection
): boolean {
  const m = engine.getMachineAt(gx, gz);
  if (!m) return false;
  if (m.dir !== expectedDir) return false;
  return m.type === 'belt' || m.type === 'tunnel' || m.type === 'splitter';
}

/**
 * Enumerates direction-aware, seed-independent half-belt T-merger candidates directly at a Lab
 * array belt head (`purple_yellow_in` or `blue_in`), with zero dependency on `rootSegment` or
 * spine `'A'`/`'B'` side:
 * 1. Outward perpendicular 3-tile T-merger (strict Lane 0 / Lane 1 split via 90-degree curve into `P`,
 *    sits completely outside the Lab stamp so it never collides with adjacent Lab belts across all 4
 *    rotations and mirrored stamps).
 * 2. Inline 3-tile T-merger behind `P` (`k = 1`, then `k = 2`) when `P` has no inline back-feeder.
 * 3. Direct outward side-load onto a live straight Lab belt tile `P + step * fwd` (when `P` already
 *    has a live inline back-feeder such as Stage 3 Blue Science, or Priorities 1–2 are blocked).
 */
export function enumerateLabHeadHalfBeltMergeCandidates(
  engine: CapytorioFactoryEngine,
  labPort: { gx: number; gz: number; dir: CapytorioDirection },
  preferredLane: 0 | 1,
  itemA: CapytorioItemId,
  itemB: CapytorioItemId,
  reserved: ReadonlySet<string>,
  beltTool:
    | 'transport_belt'
    | 'fast_transport_belt'
    | 'express_transport_belt'
    | 'turbo_transport_belt' = 'transport_belt',
  sourceStart?: GridCoord
): LabHeadHalfBeltMergeCandidate[] {
  const candidates: LabHeadHalfBeltMergeCandidate[] = [];
  const P: GridCoord = { gx: labPort.gx, gz: labPort.gz };
  const fwdDir = labPort.dir;
  const fwdDx = CAPYTORIO_DIR_DX[fwdDir];
  const fwdDz = CAPYTORIO_DIR_DZ[fwdDir];
  const rightDir = ((fwdDir + 1) & 3) as CapytorioDirection;
  const leftDir = ((fwdDir + 3) & 3) as CapytorioDirection;
  const sourceKey = sourceStart ? tileKey(sourceStart.gx, sourceStart.gz) : null;

  const isMatchingBelt = (gx: number, gz: number, dir: CapytorioDirection): boolean => {
    const m = engine.getMachineAt(gx, gz);
    return Boolean(m && m.type === 'belt' && m.dir === dir);
  };

  const canUseBeltTile = (gx: number, gz: number, dir: CapytorioDirection): boolean => {
    if (isMatchingBelt(gx, gz, dir)) return true;
    const k = tileKey(gx, gz);
    if (reserved.has(k)) return false;
    if (engine.getMachineAt(gx, gz)) return false;
    return engine.canFootprintFit(gx, gz, 1, 1, undefined, false, false);
  };

  const isApproachClear = (gx: number, gz: number): boolean => {
    const k = tileKey(gx, gz);
    if (sourceKey !== null && k === sourceKey) return true;
    if (reserved.has(k)) return false;
    if (engine.getMachineAt(gx, gz)) return false;
    return engine.canFootprintFit(gx, gz, 1, 1, undefined, false, false);
  };

  const push3TileTMerge = (
    kind: 'outward_t_merge' | 'inline_t_merge',
    mergeWorld: GridCoord,
    mergeDir: CapytorioDirection,
    bridgeTiles: ReadonlyArray<{ coord: GridCoord; dir: CapytorioDirection }>
  ): void => {
    const mLeftDir = ((mergeDir + 3) & 3) as CapytorioDirection;
    const mRightDir = ((mergeDir + 1) & 3) as CapytorioDirection;
    const entryA = {
      coord: {
        gx: mergeWorld.gx + CAPYTORIO_DIR_DX[mLeftDir],
        gz: mergeWorld.gz + CAPYTORIO_DIR_DZ[mLeftDir],
      },
      dir: mRightDir,
    };
    const entryB = {
      coord: {
        gx: mergeWorld.gx + CAPYTORIO_DIR_DX[mRightDir],
        gz: mergeWorld.gz + CAPYTORIO_DIR_DZ[mRightDir],
      },
      dir: mLeftDir,
    };

    for (let i = 0; i < bridgeTiles.length; i++) {
      const b = bridgeTiles[i];
      if (!canUseBeltTile(b.coord.gx, b.coord.gz, b.dir)) return;
    }
    if (!canUseBeltTile(mergeWorld.gx, mergeWorld.gz, mergeDir)) return;

    const mergeHasBackFeeder = isBeltLikeFeederInto(
      engine,
      mergeWorld.gx - CAPYTORIO_DIR_DX[mergeDir],
      mergeWorld.gz - CAPYTORIO_DIR_DZ[mergeDir],
      mergeDir
    );
    const canA = canUseBeltTile(entryA.coord.gx, entryA.coord.gz, entryA.dir);
    const canB = canUseBeltTile(entryB.coord.gx, entryB.coord.gz, entryB.dir);
    if (!mergeHasBackFeeder && (!canA || !canB)) return;
    if (mergeHasBackFeeder && !canA && !canB) return;

    const orderedEntries: Array<{
      entry: { coord: GridCoord; dir: CapytorioDirection };
      canUse: boolean;
      otherCanUse: boolean;
    }> =
      preferredLane === 0
        ? [
            { entry: entryA, canUse: canA, otherCanUse: canB },
            { entry: entryB, canUse: canB, otherCanUse: canA },
          ]
        : [
            { entry: entryB, canUse: canB, otherCanUse: canA },
            { entry: entryA, canUse: canA, otherCanUse: canB },
          ];

    for (let ei = 0; ei < orderedEntries.length; ei++) {
      const choice = orderedEntries[ei];
      if (!choice.canUse) continue;
      const approach: GridCoord = {
        gx: choice.entry.coord.gx - CAPYTORIO_DIR_DX[choice.entry.dir],
        gz: choice.entry.coord.gz - CAPYTORIO_DIR_DZ[choice.entry.dir],
      };
      if (!isApproachClear(approach.gx, approach.gz)) continue;

      const includeBothEntries = !mergeHasBackFeeder || (canA && canB);
      const selectedTiles: Array<{ coord: GridCoord; dir: CapytorioDirection; label: string }> = [];
      for (let i = 0; i < bridgeTiles.length; i++) {
        selectedTiles.push({
          coord: bridgeTiles[i].coord,
          dir: bridgeTiles[i].dir,
          label: `${itemA}+${itemB} Lab Merge Bridge`,
        });
      }
      if (includeBothEntries || choice.entry === entryA) {
        selectedTiles.push({
          coord: entryA.coord,
          dir: entryA.dir,
          label: `${itemA} Lab Half-Belt Merge Entry`,
        });
      }
      if (includeBothEntries || choice.entry === entryB) {
        selectedTiles.push({
          coord: entryB.coord,
          dir: entryB.dir,
          label: `${itemB} Lab Half-Belt Merge Entry`,
        });
      }
      selectedTiles.push({
        coord: mergeWorld,
        dir: mergeDir,
        label: `${itemA}+${itemB} Lab Half-Belt Merger`,
      });

      const machines: PlannedMachineBuild[] = [];
      const mergeFootprint: GridCoord[] = [];
      for (let i = 0; i < selectedTiles.length; i++) {
        const st = selectedTiles[i];
        mergeFootprint.push(st.coord);
        if (!isMatchingBelt(st.coord.gx, st.coord.gz, st.dir)) {
          machines.push({
            kind: 'place_machine',
            label: st.label,
            machineType: 'belt',
            toolId: beltTool,
            gx: st.coord.gx,
            gz: st.coord.gz,
            dir: st.dir,
          });
        }
      }

      candidates.push({
        kind,
        mergeWorld,
        mergeDir,
        entryA,
        entryB,
        machines,
        mergeFootprint,
        targetApproach: approach,
        targetFinalDir: choice.entry.dir,
      });
    }
  };

  // Detect outward side away from the adjacent inner Lab belt across all 4 rotations & mirrors
  const leftNb = engine.getMachineAt(P.gx + CAPYTORIO_DIR_DX[leftDir], P.gz + CAPYTORIO_DIR_DZ[leftDir]);
  const rightNb = engine.getMachineAt(
    P.gx + CAPYTORIO_DIR_DX[rightDir],
    P.gz + CAPYTORIO_DIR_DZ[rightDir]
  );
  const outwardDirs: readonly [CapytorioDirection, CapytorioDirection] =
    leftNb?.type === 'belt' && leftNb.dir === fwdDir
      ? [rightDir, leftDir]
      : rightNb?.type === 'belt' && rightNb.dir === fwdDir
        ? [leftDir, rightDir]
        : [leftDir, rightDir];

  const hasBackFeeder = isBeltLikeFeederInto(engine, P.gx - fwdDx, P.gz - fwdDz, fwdDir);

  // Priority 1: Outward Perpendicular T-Merger
  if (!hasBackFeeder) {
    for (let i = 0; i < outwardDirs.length; i++) {
      const outDir = outwardDirs[i];
      const mergeWorld: GridCoord = {
        gx: P.gx + CAPYTORIO_DIR_DX[outDir],
        gz: P.gz + CAPYTORIO_DIR_DZ[outDir],
      };
      push3TileTMerge('outward_t_merge', mergeWorld, oppositeDir(outDir), []);
    }

    // Priority 2: Inline T-Merger Behind P (k = 1, then k = 2)
    push3TileTMerge(
      'inline_t_merge',
      { gx: P.gx - fwdDx, gz: P.gz - fwdDz },
      fwdDir,
      []
    );
    push3TileTMerge(
      'inline_t_merge',
      { gx: P.gx - 2 * fwdDx, gz: P.gz - 2 * fwdDz },
      fwdDir,
      [{ coord: { gx: P.gx - fwdDx, gz: P.gz - fwdDz }, dir: fwdDir }]
    );
  }

  // Priority 3: Direct Outward Side-Load onto a live straight Lab belt tile
  for (let step = 0; step <= 8; step++) {
    const tx = P.gx + step * fwdDx;
    const tz = P.gz + step * fwdDz;
    const tBelt = engine.getMachineAt(tx, tz);
    if (!tBelt || tBelt.type !== 'belt' || tBelt.dir !== fwdDir) {
      if (step > 0) break;
      continue;
    }
    if (step === 0 && !hasBackFeeder) continue;

    for (let i = 0; i < outwardDirs.length; i++) {
      const outDir = outwardDirs[i];
      const inwardDir = oppositeDir(outDir);
      const sideTile: GridCoord = {
        gx: tx + CAPYTORIO_DIR_DX[outDir],
        gz: tz + CAPYTORIO_DIR_DZ[outDir],
      };
      const approach: GridCoord = {
        gx: sideTile.gx + CAPYTORIO_DIR_DX[outDir],
        gz: sideTile.gz + CAPYTORIO_DIR_DZ[outDir],
      };
      if (!canUseBeltTile(sideTile.gx, sideTile.gz, inwardDir)) continue;
      if (!isApproachClear(approach.gx, approach.gz)) continue;

      const sideMachines: PlannedMachineBuild[] = isMatchingBelt(sideTile.gx, sideTile.gz, inwardDir)
        ? []
        : [
            {
              kind: 'place_machine',
              label: `${preferredLane === 0 ? itemA : itemB} Lab Side-Load Entry`,
              machineType: 'belt',
              toolId: beltTool,
              gx: sideTile.gx,
              gz: sideTile.gz,
              dir: inwardDir,
            },
          ];

      candidates.push({
        kind: 'side_load_existing',
        mergeWorld: { gx: tx, gz: tz },
        mergeDir: fwdDir,
        entryA: { coord: sideTile, dir: inwardDir },
        entryB: { coord: sideTile, dir: inwardDir },
        machines: sideMachines,
        mergeFootprint: [sideTile],
        targetApproach: approach,
        targetFinalDir: inwardDir,
      });
    }
  }

  return candidates;
}

/**
 * Atomically routes a science pack belt from `sourceStart` into a Lab array head port via
 * `enumerateLabHeadHalfBeltMergeCandidates`, committing merger tiles ONLY after A* routing
 * succeeds so zero orphaned T-merger tiles are ever left behind.
 */
export function routeBeltToLabHead(
  engine: CapytorioFactoryEngine,
  sourceStart: GridCoord,
  labPort: { gx: number; gz: number; dir: CapytorioDirection },
  preferredLane: 0 | 1,
  itemA: CapytorioItemId,
  itemB: CapytorioItemId,
  label: string,
  reserved: Set<string>,
  softAvoid?: ReadonlySet<string>,
  maxExpansions: number = 20000,
  beltTool:
    | 'transport_belt'
    | 'fast_transport_belt'
    | 'express_transport_belt'
    | 'turbo_transport_belt' = 'transport_belt'
): { ok: boolean; actions: Array<PlannedMachineBuild | PlannedBeltDrag> } {
  const candidates = enumerateLabHeadHalfBeltMergeCandidates(
    engine,
    labPort,
    preferredLane,
    itemA,
    itemB,
    reserved,
    beltTool,
    sourceStart
  );
  const srcKey = tileKey(sourceStart.gx, sourceStart.gz);

  for (let i = 0; i < candidates.length; i++) {
    const cand = candidates[i];
    const tryReserved = new Set<string>(reserved);
    for (let f = 0; f < cand.mergeFootprint.length; f++) {
      tryReserved.add(tileKey(cand.mergeFootprint[f].gx, cand.mergeFootprint[f].gz));
    }
    const goalKey = tileKey(cand.targetApproach.gx, cand.targetApproach.gz);
    tryReserved.delete(srcKey);
    tryReserved.delete(goalKey);

    const routed = routeBeltWithTunnels(
      engine,
      sourceStart,
      cand.targetApproach,
      tryReserved,
      true,
      maxExpansions,
      4,
      softAvoid,
      10
    );
    if (routed && routed.path.length > 0) {
      const actions: Array<PlannedMachineBuild | PlannedBeltDrag> = [
        ...cand.machines,
        {
          kind: 'drag_belt_line',
          label,
          path: routed.path,
          tunnels: routed.tunnels.length > 0 ? routed.tunnels : undefined,
          finalDirOverride: cand.targetFinalDir,
        },
      ];
      for (let f = 0; f < cand.mergeFootprint.length; f++) {
        reserved.add(tileKey(cand.mergeFootprint[f].gx, cand.mergeFootprint[f].gz));
      }
      for (let p = 0; p < routed.path.length; p++) {
        reserved.add(tileKey(routed.path[p].gx, routed.path[p].gz));
      }
      if (routed.tunnels.length > 0) {
        reserveBeltTunnelSpans(reserved, routed.tunnels);
      }
      return { ok: true, actions };
    }
  }

  // Last-resort direct fallback onto the Lab belt along labPort.dir
  const fwdDx = CAPYTORIO_DIR_DX[labPort.dir];
  const fwdDz = CAPYTORIO_DIR_DZ[labPort.dir];
  for (let step = 0; step <= 9; step++) {
    const gx = labPort.gx + step * fwdDx;
    const gz = labPort.gz + step * fwdDz;
    if (step > 0) {
      const m = engine.getMachineAt(gx, gz);
      if (!m || m.type !== 'belt' || m.dir !== labPort.dir) break;
    }
    const tryReserved = new Set<string>(reserved);
    const goalKey = tileKey(gx, gz);
    tryReserved.delete(srcKey);
    tryReserved.delete(goalKey);
    const routed = routeBeltWithTunnels(
      engine,
      sourceStart,
      { gx, gz },
      tryReserved,
      true,
      maxExpansions,
      4,
      softAvoid,
      10
    );
    if (routed && routed.path.length > 0) {
      const drag: PlannedBeltDrag = {
        kind: 'drag_belt_line',
        label,
        path: routed.path,
        tunnels: routed.tunnels.length > 0 ? routed.tunnels : undefined,
        finalDirOverride: labPort.dir,
      };
      for (let p = 0; p < routed.path.length; p++) {
        reserved.add(tileKey(routed.path[p].gx, routed.path[p].gz));
      }
      if (routed.tunnels.length > 0) {
        reserveBeltTunnelSpans(reserved, routed.tunnels);
      }
      return { ok: true, actions: [drag] };
    }
  }

  return { ok: false, actions: [] };
}

