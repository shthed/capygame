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
  hasPerpBeltFeederInto,
  routeBeltWithTunnels,
  reserveBeltTunnelSpans,
  type BeltRouteWithTunnelsResult,
} from './CapytorioTutorialRouters';
import {
  isSolidOreTile,
  tileKey,
  type GridCoord,
  type PlannedBeltDrag,
  type PlannedMachineBuild,
  type PlannedPipeDrag,
  type PlannedTunnelPair,
} from './CapytorioTutorialSpatialCore';
import {
  estimateLiveMainBusDemandPerSec,
  FLUID_CHASE_LANE_BY_FLUID,
  getFluidChaseRangeT,
  getMainBusLaneCapacityCount,
  getMainBusLaneTForItem,
  getSpineCorridorLayout,
  MAIN_BUS_SINGLE_BELT_CAPACITY_PER_SEC,
  SPINE_CORRIDOR_LANES,
  spineLocalToWorld,
  worldToSpineLocal,
  type InferredLiveBusLane,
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
  /** True when `coord` already holds a belt (e.g. half-belt T-merger entry) so tap stops 1 tile before `coord`. */
  targetTileOccupied?: boolean;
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
  /** Per-stream ordered belt drags keyed by `stream.id`, allowing callers to emit drags in the exact right build phase. */
  dragsByStreamId: Map<string, PlannedBeltDrag[]>;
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
      label: `${itemA} Merge Belt`,
      machineType: 'belt',
      toolId: beltTool,
      gx: entryAWorld.gx,
      gz: entryAWorld.gz,
      dir: dirA,
    },
    {
      kind: 'place_machine',
      label: `${itemB} Merge Belt`,
      machineType: 'belt',
      toolId: beltTool,
      gx: entryBWorld.gx,
      gz: entryBWorld.gz,
      dir: dirB,
    },
    {
      kind: 'place_machine',
      label: `${itemA} + ${itemB} Belt Merger`,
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
      label: `${itemA} + ${itemB} Input Belt`,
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
      targetTileOccupied: true,
    },
    itemA,
    entryB: {
      coord: entryBWorld,
      side,
      s: mergeS + 1,
      t: mergeT,
      dir: dirB,
      targetTileOccupied: true,
    },
    itemB,
    machines,
  };
}

export interface CorridorTrackOptions {
  /** Optional explicit cross-axis track columns `t` available for interval-allocated streams. */
  allowedTracks?: readonly number[];
  /** Optional world tiles hard-blocked from surface belts (e.g. Reserved Fluid Chase `t = 9..12`), hopped via undergrounds. */
  fluidChaseBlocked?: ReadonlySet<string>;
  /** Optional water tiles scheduled to be landfilled in Phase 0 before corridor tracks are laid. */
  virtualDryTiles?: ReadonlySet<string>;
}

/**
 * Interval-graph channel coloring for slim corridor belt tracks:
 * - Each stream occupies `[sMin, sMax]` along `s` on a single straight track column `trackT`.
 * - Non-overlapping streams separated by `>= CORRIDOR_STREAM_VERTICAL_GAP` (2 tiles) cleanly REUSE
 *   the exact same track column — keeping the corridor narrow instead of expanding like a mega-bus!
 * - On 16-tile Foundry-ready corridors (`corridorWidth >= 14`), defaults to Science Return (`t=13..14`)
 *   and bus-gap helper tracks (`t=3,4,7,8`), strictly preserving Main Bus (`1,2,5,6`) and Fluid Chase (`9..12`).
 */
export function assignCorridorBeltTracks(
  segment: SpineSegment,
  streams: readonly CorridorStreamRequest[],
  options?: CorridorTrackOptions
): {
  assigned: AssignedCorridorTrack[];
  overflow: CorridorStreamRequest[];
  peakTracksUsed: number;
  reusedTrackCount: number;
} {
  const layoutForAssign = getSpineCorridorLayout(segment.corridorWidth);
  let availableTracks: number[];
  if (options?.allowedTracks && options.allowedTracks.length > 0) {
    availableTracks = [...options.allowedTracks];
  } else if (segment.corridorWidth >= 12) {
    availableTracks = [...layoutForAssign.scienceReturnTracks, ...layoutForAssign.intermediateTracks].filter(
      (t) => t >= 1 && t <= segment.corridorWidth - 2
    );
  } else {
    // Reserve t=0 (Side B tap margin) and t=corridorWidth-1 (Side A tap margin) when corridorWidth >= 4
    const minTrackT = segment.corridorWidth >= 4 ? 1 : 0;
    const maxTrackT =
      segment.corridorWidth >= 4 ? segment.corridorWidth - 2 : segment.corridorWidth - 1;
    availableTracks = [];
    for (let t = minTrackT; t <= maxTrackT; t++) {
      availableTracks.push(t);
    }
  }
  const minTrackT = availableTracks.length > 0 ? Math.min(...availableTracks) : 0;
  const maxTrackT = availableTracks.length > 0 ? Math.max(...availableTracks) : 0;

  // Compute exact active [sMin, sMax] span per stream
  const enriched = streams.map((stream) => {
    let sMin = stream.source.s;
    let sMax = stream.source.s;
    let avgTargetS = 0;
    let sideACount = stream.source.side === 'A' ? 1 : 0;
    let sideBCount = stream.source.side === 'B' ? 1 : 0;
    let allSideA = stream.source.side === 'A' && stream.targets.length > 0;
    let allSideB = stream.source.side === 'B' && stream.targets.length > 0;
    for (let i = 0; i < stream.targets.length; i++) {
      const tg = stream.targets[i];
      if (tg.s < sMin) sMin = tg.s;
      if (tg.s > sMax) sMax = tg.s;
      avgTargetS += tg.s;
      if (tg.side === 'A') sideACount++;
      else allSideA = false;
      if (tg.side === 'B') sideBCount++;
      else allSideB = false;
    }
    avgTargetS /= Math.max(1, stream.targets.length);
    const flowsForward = avgTargetS >= stream.source.s;
    const preferHighT = sideACount > sideBCount;
    const preferLowT = sideBCount > sideACount;
    const sameSide: 'A' | 'B' | null = allSideA ? 'A' : allSideB ? 'B' : null;
    return { stream, sMin, sMax, flowsForward, preferHighT, preferLowT, sameSide };
  });

  // Sort by sMin ascending, then shorter spans first (optimal interval coloring packing!)
  enriched.sort((a, b) => {
    if (a.sMin !== b.sMin) return a.sMin - b.sMin;
    return a.sMax - a.sMin - (b.sMax - b.sMin);
  });

  // Track occupied intervals per track column (including same-side local setback tracks on >=12 corridors)
  const intervalsByTrack = new Map<number, Array<{ sMin: number; sMax: number }>>();
  for (let i = 0; i < availableTracks.length; i++) {
    intervalsByTrack.set(availableTracks[i], []);
  }
  if (segment.corridorWidth >= 12) {
    for (const lt of [...layoutForAssign.sideBLocalTracks, ...layoutForAssign.sideALocalTracks]) {
      if (!intervalsByTrack.has(lt)) intervalsByTrack.set(lt, []);
    }
  }

  const assigned: AssignedCorridorTrack[] = [];
  const overflow: CorridorStreamRequest[] = [];
  let reusedTrackCount = 0;

  for (let i = 0; i < enriched.length; i++) {
    const item = enriched[i];
    // Order candidate track columns by side affinity (same-side local setback lanes first so
    // adjacent same-side modules NEVER cross over the Main Spine!)
    const sortedInterior = [...availableTracks].sort((ta, tb) => {
      if (item.preferHighT) return tb - ta;
      if (item.preferLowT) return ta - tb;
      // Head/cross-corridor streams prefer center-to-outer tracks
      const mid = (minTrackT + maxTrackT) * 0.5;
      return Math.abs(ta - mid) - Math.abs(tb - mid);
    });
    const orderedTracks: number[] = [];
    if (item.sameSide === 'B' && segment.corridorWidth >= 12) {
      for (const lt of layoutForAssign.sideBLocalTracks) {
        if (!orderedTracks.includes(lt)) orderedTracks.push(lt);
      }
    } else if (item.sameSide === 'A' && segment.corridorWidth >= 12) {
      for (const lt of layoutForAssign.sideALocalTracks) {
        if (!orderedTracks.includes(lt)) orderedTracks.push(lt);
      }
    } else {
      for (const t of sortedInterior) {
        if (!orderedTracks.includes(t)) orderedTracks.push(t);
      }
    }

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
 * Helper: builds a straight longitudinal belt run along `(sStart .. sEnd, trackT)` flowing in `dir`,
 * adopting any existing matching-direction live belt/tunnel/splitter tiles (idempotent extension)
 * and automatically inserting straight `underground_belt` hops (`gap = 1..4`, zero ore spans, zero
 * perpendicular sideloading or tunnel-parity interleaving) cleanly under any crossing tiles!
 */
function planStraightTrackWithTunnels(
  engine: CapytorioFactoryEngine,
  segment: SpineSegment,
  trackT: number,
  sStart: number,
  sEnd: number,
  dir: CapytorioDirection,
  label: string,
  reserved: Set<string>,
  adoptExistingLive: boolean = false,
  finalDirAtEnd?: CapytorioDirection,
  virtualDryTiles?: ReadonlySet<string>,
  forbidTunnelAtS?: ReadonlySet<number>
): { ok: boolean; drags: PlannedBeltDrag[]; newlyReserved: string[] } {
  const step = sEnd >= sStart ? 1 : -1;
  const drags: PlannedBeltDrag[] = [];
  const newlyReserved: string[] = [];

  let curPath: GridCoord[] = [];
  let curTunnels: PlannedTunnelPair[] = [];

  const flushDrag = (isFinal: boolean): void => {
    if (curPath.length > 0) {
      drags.push({
        kind: 'drag_belt_line',
        label,
        path: curPath,
        tunnels: curTunnels.length > 0 ? curTunnels : undefined,
        finalDirOverride: isFinal && finalDirAtEnd !== undefined ? finalDirAtEnd : dir,
      });
      curPath = [];
      curTunnels = [];
    }
  };

  const isFreeDryNonOre = (gx: number, gz: number): boolean => {
    const k = tileKey(gx, gz);
    if (reserved.has(k)) return false;
    if (isSolidOreTile(gx, gz)) return false;
    if (virtualDryTiles?.has(k)) {
      return !engine.getMachineAt(gx, gz) && engine.canFootprintFit(gx, gz, 1, 1, undefined, true, false);
    }
    return engine.canFootprintFit(gx, gz, 1, 1, undefined, false, false);
  };

  const isMatchingLiveBelt = (gx: number, gz: number, curS: number): boolean => {
    if (!adoptExistingLive) return false;
    const m = engine.getMachineAt(gx, gz);
    if (!m || m.dir !== dir) return false;
    if (m.type === 'belt' || m.type === 'tunnel') return true;
    if (m.type === 'splitter') {
      // Only adopt a live splitter on this track if both its upstream feeder (when extending a new
      // parallel trunk) and downstream exit continue straight along `dir` (main bus lane). If the
      // spill side has no matching upstream live belt or turns perpendicular downstream, treat it as
      // an obstacle so parallel expansion lanes (Iron t=6, Copper t=11) cleanly tunnel underneath!
      const prevS = curS - step;
      if (curPath.length > 0 && inBounds(prevS)) {
        const pw = spineLocalToWorld(segment, prevS, trackT);
        const pm = engine.getMachineAt(pw.gx, pw.gz);
        if (!pm || (pm.type !== 'belt' && pm.type !== 'tunnel' && pm.type !== 'splitter') || pm.dir !== dir) {
          return false;
        }
      }
      const nextS = curS + step;
      if (inBounds(nextS)) {
        const nw = spineLocalToWorld(segment, nextS, trackT);
        const nm = engine.getMachineAt(nw.gx, nw.gz);
        if (nm && nm.dir !== dir) return false;
        if (!nm && reserved.has(tileKey(nw.gx, nw.gz))) return false;
      }
      return true;
    }
    return false;
  };

  const hasCollinearTunnelConflict = (gx: number, gz: number): boolean => {
    if (reserved.has(`${gx},${gz}|td${dir}`)) return true;
    const dx = CAPYTORIO_DIR_DX[dir];
    const dz = CAPYTORIO_DIR_DZ[dir];
    for (let off = -5; off <= 5; off++) {
      if (off === 0) continue;
      const m = engine.getMachineAt(gx + dx * off, gz + dz * off);
      if (m && m.type === 'tunnel' && m.dir === dir) return true;
    }
    return false;
  };

  const inBounds = (s: number): boolean => (step > 0 ? s <= sEnd : s >= sEnd);

  let s = sStart;
  while (inBounds(s)) {
    const w = spineLocalToWorld(segment, s, trackT);
    const k = tileKey(w.gx, w.gz);

    if (isMatchingLiveBelt(w.gx, w.gz, s)) {
      flushDrag(false);
      s += step;
      continue;
    }

    if (isFreeDryNonOre(w.gx, w.gz)) {
      curPath.push(w);
      reserved.add(k);
      newlyReserved.push(k);
      s += step;
      continue;
    }

    // Tile (s, trackT) is obstructed: try hopping cleanly under it from the previous tile `s - step`!
    if (curPath.length === 0) {
      return { ok: false, drags: [], newlyReserved };
    }
    const enterCoord = curPath[curPath.length - 1];
    // Never turn an existing tunnel exit into an entrance on the same tile
    if (
      curTunnels.length > 0 &&
      curTunnels[curTunnels.length - 1].exit.gx === enterCoord.gx &&
      curTunnels[curTunnels.length - 1].exit.gz === enterCoord.gz
    ) {
      return { ok: false, drags: [], newlyReserved };
    }

    const enterS = s - step;
    // Never place a tunnel entrance at a perpendicular entry/tap row (`forbidTunnelAtS`) or where
    // a live perpendicular belt points into the hood's side (would sideload the underground belt!).
    if (
      forbidTunnelAtS?.has(enterS) ||
      hasPerpBeltFeederInto(engine, enterCoord.gx, enterCoord.gz, dir) ||
      hasCollinearTunnelConflict(enterCoord.gx, enterCoord.gz)
    ) {
      return { ok: false, drags: [], newlyReserved };
    }

    let hopped = false;
    for (let gap = 1; gap <= 4; gap++) {
      const exitS = enterS + (gap + 1) * step;
      if (!inBounds(exitS)) break;
      // An underground belt exit hood cannot turn 90 degrees or receive perpendicular corridor taps!
      if (forbidTunnelAtS?.has(exitS)) {
        continue;
      }
      if (exitS === sEnd && finalDirAtEnd !== undefined && finalDirAtEnd !== dir) {
        break;
      }

      // Verify zero solid ore tiles or collinear tunnel conflicts strictly inside the tunnel span
      let spanBlocked = false;
      for (let g = 1; g <= gap; g++) {
        const mid = spineLocalToWorld(segment, enterS + g * step, trackT);
        if (isSolidOreTile(mid.gx, mid.gz) || reserved.has(`${mid.gx},${mid.gz}|td${dir}`)) {
          spanBlocked = true;
          break;
        }
      }
      if (spanBlocked) break;

      const exitW = spineLocalToWorld(segment, exitS, trackT);
      if (
        isFreeDryNonOre(exitW.gx, exitW.gz) &&
        !hasPerpBeltFeederInto(engine, exitW.gx, exitW.gz, dir) &&
        !hasCollinearTunnelConflict(exitW.gx, exitW.gz)
      ) {
        const exitK = tileKey(exitW.gx, exitW.gz);
        curTunnels.push({ entry: enterCoord, exit: exitW, dir });
        curPath.push(exitW);
        reserved.add(exitK);
        newlyReserved.push(exitK);
        s = exitS + step;
        hopped = true;
        break;
      }
    }

    if (!hopped) {
      return { ok: false, drags: [], newlyReserved };
    }
  }

  flushDrag(true);
  return { ok: true, drags, newlyReserved };
}

/**
 * Routes a straight orthogonal horizontal/cross-corridor leg from `(s, fromT)` to `(s, toT)`
 * along row `s`, using plain surface belts across open tiles and inserting single straight
 * `underground_belt` hops cleanly under any perpendicular occupied longitudinal track or Fluid Chase!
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
  corridorOccupied: Set<string>,
  fluidChaseBlocked?: ReadonlySet<string>,
  allowStartPortApron: boolean = false,
  allowGoalPortApron: boolean = false,
  finalDirOverride?: CapytorioDirection
): PlannedBeltDrag | null {
  const startWorld = spineLocalToWorld(segment, s, fromT);
  const dir: CapytorioDirection =
    finalDirOverride ?? (flowTowardPositiveT ? segment.sideADir : segment.sideBDir);

  if (fromT === toT) {
    const k = tileKey(startWorld.gx, startWorld.gz);
    const blockedByReserved =
      reserved.has(k) && !(allowStartPortApron && !corridorOccupied.has(k));
    if (
      blockedByReserved ||
      fluidChaseBlocked?.has(k) ||
      isSolidOreTile(startWorld.gx, startWorld.gz) ||
      !engine.canFootprintFit(startWorld.gx, startWorld.gz, 1, 1, undefined, false, false)
    ) {
      return null;
    }
    reserved.add(k);
    corridorOccupied.add(k);
    return {
      kind: 'drag_belt_line',
      label,
      path: [startWorld],
      finalDirOverride: dir,
    };
  }

  const goalWorld = spineLocalToWorld(segment, s, toT);
  const startK = tileKey(startWorld.gx, startWorld.gz);
  const goalK = tileKey(goalWorld.gx, goalWorld.gz);
  const routeReserved = new Set<string>(reserved);
  if (allowStartPortApron && !corridorOccupied.has(startK)) {
    routeReserved.delete(startK);
  }
  if (allowGoalPortApron && !corridorOccupied.has(goalK)) {
    routeReserved.delete(goalK);
  }
  if (
    routeReserved.has(startK) ||
    routeReserved.has(goalK) ||
    fluidChaseBlocked?.has(startK) ||
    fluidChaseBlocked?.has(goalK) ||
    isSolidOreTile(startWorld.gx, startWorld.gz) ||
    isSolidOreTile(goalWorld.gx, goalWorld.gz) ||
    !engine.canFootprintFit(startWorld.gx, startWorld.gz, 1, 1, undefined, false, false) ||
    !engine.canFootprintFit(goalWorld.gx, goalWorld.gz, 1, 1, undefined, false, false)
  ) {
    return null;
  }
  if (fluidChaseBlocked) {
    for (const fk of fluidChaseBlocked) {
      if (fk !== startK && fk !== goalK) routeReserved.add(fk);
    }
  }

  const tapSoftAvoid = new Set<string>(corridorOccupied);
  const chase = getFluidChaseRangeT(segment);
  if (chase) {
    for (let sc = s - 6; sc <= s + 6; sc++) {
      for (let tc = chase.startT; tc <= chase.endT; tc++) {
        const w = spineLocalToWorld(segment, sc, tc);
        tapSoftAvoid.add(tileKey(w.gx, w.gz));
      }
    }
  }

  // 1. Try a strict single-row orthogonal belt + straight underground hops along row `s` first
  // so perpendicular taps NEVER wander into `s +- 1` and collide with adjacent bay ports!
  const tryStrictRowTap = (): BeltRouteWithTunnelsResult | null => {
    const stepT = flowTowardPositiveT ? 1 : -1;
    const rowDir: CapytorioDirection = flowTowardPositiveT ? segment.sideADir : segment.sideBDir;
    const isRowFree = (tx: number, tz: number, tk: string): boolean =>
      !routeReserved.has(tk) &&
      !isSolidOreTile(tx, tz) &&
      engine.canFootprintFit(tx, tz, 1, 1, undefined, false, false);
    const hasInterleave = (tx: number, tz: number): boolean => {
      if (routeReserved.has(`${tx},${tz}|td${rowDir}`)) return true;
      const ddx = CAPYTORIO_DIR_DX[rowDir];
      const ddz = CAPYTORIO_DIR_DZ[rowDir];
      for (let d = -5; d <= 5; d++) {
        if (d === 0) continue;
        const m = engine.getMachineAt(tx + ddx * d, tz + ddz * d);
        if (m && m.type === 'tunnel' && m.dir === rowDir) return true;
      }
      return false;
    };
    const path: GridCoord[] = [];
    const tunnels: PlannedTunnelPair[] = [];
    let curT = fromT;
    const inRange = (t: number) => (stepT > 0 ? t <= toT : t >= toT);
    while (inRange(curT)) {
      const w = spineLocalToWorld(segment, s, curT);
      const k = tileKey(w.gx, w.gz);
      if (isRowFree(w.gx, w.gz, k)) {
        path.push(w);
        curT += stepT;
        continue;
      }
      if (path.length < 2) return null;
      const enterCoord = path[path.length - 1];
      if (
        tunnels.length > 0 &&
        tunnels[tunnels.length - 1].exit.gx === enterCoord.gx &&
        tunnels[tunnels.length - 1].exit.gz === enterCoord.gz
      ) {
        return null;
      }
      if (
        hasPerpBeltFeederInto(engine, enterCoord.gx, enterCoord.gz, rowDir) ||
        hasInterleave(enterCoord.gx, enterCoord.gz)
      ) {
        return null;
      }
      const enterT = curT - stepT;
      let hopped = false;
      for (let gap = 1; gap <= 4; gap++) {
        const exitT = enterT + (gap + 1) * stepT;
        if (!inRange(exitT)) break;
        // An underground belt exit hood at `toT` cannot turn 90 degrees into a perpendicular `finalDirOverride`
        if (exitT === toT && dir !== rowDir) break;
        let spanBad = false;
        for (let g = 1; g <= gap; g++) {
          const mid = spineLocalToWorld(segment, s, enterT + g * stepT);
          if (isSolidOreTile(mid.gx, mid.gz) || routeReserved.has(`${mid.gx},${mid.gz}|td${rowDir}`)) {
            spanBad = true;
            break;
          }
        }
        if (spanBad) break;
        const exitW = spineLocalToWorld(segment, s, exitT);
        const exitK = tileKey(exitW.gx, exitW.gz);
        if (
          isRowFree(exitW.gx, exitW.gz, exitK) &&
          !hasPerpBeltFeederInto(engine, exitW.gx, exitW.gz, rowDir) &&
          !hasInterleave(exitW.gx, exitW.gz)
        ) {
          tunnels.push({ entry: enterCoord, exit: exitW, dir: rowDir });
          path.push(exitW);
          curT = exitT + stepT;
          hopped = true;
          break;
        }
      }
      if (!hopped) return null;
    }
    return path.length > 0 ? { path, tunnels } : null;
  };

  let routed: BeltRouteWithTunnelsResult | null = tryStrictRowTap();
  if (!routed) {
    // Fallback to bounded 2D A* only when strict single-row orthogonal hopping cannot clear an obstacle
    routed = routeBeltWithTunnels(
      engine,
      startWorld,
      goalWorld,
      routeReserved,
      true,
      2500,
      4,
      tapSoftAvoid,
      36,
      undefined,
      undefined,
      undefined,
      segment.spineDir
    );
  }
  if (!routed || routed.path.length === 0) return null;

  const drag: PlannedBeltDrag = {
    kind: 'drag_belt_line',
    label,
    path: routed.path,
    tunnels: routed.tunnels.length > 0 ? routed.tunnels : undefined,
    finalDirOverride: dir,
  };
  for (let i = 0; i < routed.path.length; i++) {
    const pk = tileKey(routed.path[i].gx, routed.path[i].gz);
    reserved.add(pk);
    corridorOccupied.add(pk);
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
 * - Same-side streams stay on their own side's local setback tracks (`t=0..3` Side B, `t=26..29` Side A)
 * - Longitudinal corridor streams occupy straight non-overlapping interval tracks (`trackT`)
 * - Longitudinal tracks hop cleanly under crossing perpendicular taps without sideloading entry/tap hoods
 * - Streams that cannot be routed cleanly are rolled back and returned in `overflowStreams`
 */
export function routeSlimCorridorStreams(
  engine: CapytorioFactoryEngine,
  segment: SpineSegment,
  streams: readonly CorridorStreamRequest[],
  halfBeltMerges: readonly CorridorHalfBeltMergePlan[],
  reserved: Set<string>,
  options?: CorridorTrackOptions
): CorridorRoutingResult {
  const machines: PlannedMachineBuild[] = [];
  const beltDrags: PlannedBeltDrag[] = [];
  const dragsByStreamId = new Map<string, PlannedBeltDrag[]>();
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

  // 2. Assign slim interval-allocated tracks (same-side local setback lanes first, then interior tracks)
  const { assigned, overflow, peakTracksUsed, reusedTrackCount } = assignCorridorBeltTracks(
    segment,
    streams,
    options
  );

  const layoutForFallback = getSpineCorridorLayout(segment.corridorWidth);
  const fallbackTrackPool: number[] =
    options?.allowedTracks && options.allowedTracks.length > 0
      ? [...options.allowedTracks]
      : segment.corridorWidth >= 14
        ? [...layoutForFallback.scienceReturnTracks, ...layoutForFallback.intermediateTracks].filter(
            (t) => t >= 1 && t <= segment.corridorWidth - 2
          )
        : [];

  // 3. Emit each assigned stream atomically (longitudinal track + entry + target taps), retrying
  // alternative side-sorted allowed track columns if the first track is blocked before overflowing.
  const succeededTracks: AssignedCorridorTrack[] = [];
  const finalOverflow: CorridorStreamRequest[] = [...overflow];

  for (let i = 0; i < assigned.length; i++) {
    const tr = assigned[i];
    const dir = tr.flowsForward ? segment.spineDir : oppositeDir(segment.spineDir);
    const sStart = tr.flowsForward ? tr.sMin : tr.sMax;
    const sEnd = tr.flowsForward ? tr.sMax : tr.sMin;

    // Order fallback tracks strictly by side affinity so Side B -> Side B tries `t=0,1,2,3` then
    // ascending interior tracks (`8,9,14,15,18,19`) rather than jumping straight to `t=18`!
    const allSideB =
      tr.stream.source.side === 'B' &&
      tr.stream.targets.length > 0 &&
      tr.stream.targets.every((t) => t.side === 'B');
    const allSideA =
      tr.stream.source.side === 'A' &&
      tr.stream.targets.length > 0 &&
      tr.stream.targets.every((t) => t.side === 'A');
    let sideACount = tr.stream.source.side === 'A' ? 1 : 0;
    let sideBCount = tr.stream.source.side === 'B' ? 1 : 0;
    for (const tg of tr.stream.targets) {
      if (tg.side === 'A') sideACount++;
      else if (tg.side === 'B') sideBCount++;
    }
    const sortedFallback = [...fallbackTrackPool].sort((a, b) => {
      if (sideBCount > sideACount) return a - b;
      if (sideACount > sideBCount) return b - a;
      return Math.abs(a - tr.stream.source.t) - Math.abs(b - tr.stream.source.t);
    });

    // Strict same-side isolation: never silently jump a Side B -> Side B or Side A -> Side A
    // stream across the Main Bus into interior tracks! Overflow cleanly to same-side A* instead.
    const candidateTracks: number[] = [tr.trackT];
    if (allSideB && segment.corridorWidth >= 12) {
      for (const lt of layoutForFallback.sideBLocalTracks) {
        if (!candidateTracks.includes(lt)) candidateTracks.push(lt);
      }
    } else if (allSideA && segment.corridorWidth >= 12) {
      for (const lt of layoutForFallback.sideALocalTracks) {
        if (!candidateTracks.includes(lt)) candidateTracks.push(lt);
      }
    } else {
      for (let k = 0; k < sortedFallback.length; k++) {
        const altT = sortedFallback[k];
        if (!candidateTracks.includes(altT)) candidateTracks.push(altT);
      }
    }

    let committed = false;
    for (let ci = 0; ci < candidateTracks.length && !committed; ci++) {
      const trackT = candidateTracks[ci];
      const stepS = sEnd >= sStart ? 1 : -1;

      // Attempt mode 0: direct start at `sStart`;
      // Attempt mode 1 (adjacent-port 1-tile inline pre-step): when `sStart + stepS` is blocked by an
      // adjacent perpendicular belt (e.g. `in_0` 1 tile next to `out_0`), step 1 tile behind `sStart`
      // (`preS = sStart - stepS`) so `(sStart, trackT)` receives a straight inline belt and can legally
      // dive underground under `sStart + stepS` with zero underground sideloading!
      const attemptModes =
        tr.stream.source.t !== trackT && sStart !== sEnd && tr.stream.source.s === sStart
          ? ([false, true] as const)
          : ([false] as const);

      for (let mi = 0; mi < attemptModes.length && !committed; mi++) {
        const usePreStep = attemptModes[mi];
        const tryReserved = new Set<string>(reserved);
        const tryOccupied = new Set<string>(corridorOccupied);
        const streamDrags: PlannedBeltDrag[] = [];

        const effectiveStartS = usePreStep ? sStart - stepS : sStart;
        const src = tr.stream.source;

        if (usePreStep) {
          const srcWorld = spineLocalToWorld(segment, sStart, src.t);
          const preSrcWorld = spineLocalToWorld(segment, effectiveStartS, src.t);
          const srcK = tileKey(srcWorld.gx, srcWorld.gz);
          const preSrcK = tileKey(preSrcWorld.gx, preSrcWorld.gz);
          if (
            tryOccupied.has(srcK) ||
            tryReserved.has(preSrcK) ||
            options?.fluidChaseBlocked?.has(preSrcK) ||
            isSolidOreTile(preSrcWorld.gx, preSrcWorld.gz) ||
            !engine.canFootprintFit(preSrcWorld.gx, preSrcWorld.gz, 1, 1, undefined, false, false) ||
            !engine.canFootprintFit(srcWorld.gx, srcWorld.gz, 1, 1, undefined, false, false)
          ) {
            continue;
          }
          tryReserved.add(srcK);
          tryOccupied.add(srcK);
          const preDir: CapytorioDirection =
            stepS > 0 ? oppositeDir(segment.spineDir) : segment.spineDir;
          streamDrags.push({
            kind: 'drag_belt_line',
            label: `${tr.stream.itemId} Setback Pre-Step`,
            path: [srcWorld],
            finalDirOverride: preDir,
          });
        }

        // When a single-target stream terminates at `sEnd` perpendicular to `trackT`, turn the final
        // track tile 90 degrees directly toward `tg.t` so items flow cleanly off the track into the tap/merger!
        let finalTrackDir: CapytorioDirection | undefined;
        if (tr.stream.targets.length === 1) {
          const singleTg = tr.stream.targets[0];
          if (singleTg.s === sEnd && singleTg.t !== trackT) {
            finalTrackDir = singleTg.t > trackT ? segment.sideADir : segment.sideBDir;
          }
        }

        // Forbid placing underground belt hoods on any row where a perpendicular Corridor Entry or
        // Corridor Tap leg connects to `trackT` — guarantees zero underground belt sideloading!
        const forbidTunnelAtS = new Set<number>();
        if (src.t !== trackT) {
          forbidTunnelAtS.add(effectiveStartS);
        }
        for (let ti = 0; ti < tr.stream.targets.length; ti++) {
          if (tr.stream.targets[ti].t !== trackT) {
            forbidTunnelAtS.add(tr.stream.targets[ti].s);
          }
        }

        const trackRes = planStraightTrackWithTunnels(
          engine,
          segment,
          trackT,
          effectiveStartS,
          sEnd,
          dir,
          `${tr.stream.itemId} Transport Belt`,
          tryReserved,
          false,
          finalTrackDir,
          options?.virtualDryTiles,
          forbidTunnelAtS
        );
        if (!trackRes.ok || trackRes.drags.length === 0) {
          continue;
        }
        for (let d = 0; d < trackRes.drags.length; d++) {
          streamDrags.push(trackRes.drags[d]);
          const drag = trackRes.drags[d];
          for (let p = 0; p < drag.path.length; p++) {
            tryOccupied.add(tileKey(drag.path[p].gx, drag.path[p].gz));
          }
          if (drag.tunnels && drag.tunnels.length > 0) {
            reserveBeltTunnelSpans(tryReserved, drag.tunnels);
          }
        }

        let legsOk = true;
        if (src.t !== trackT) {
          const dirToTrack = trackT > src.t ? 1 : -1;
          const startT = src.t;
          const goalT = trackT - dirToTrack;
          const leg = buildOrthogonalTapLeg(
            engine,
            segment,
            effectiveStartS,
            startT,
            goalT,
            dirToTrack > 0,
            `${tr.stream.itemId} Corridor Entry`,
            tryReserved,
            tryOccupied,
            options?.fluidChaseBlocked,
            true,
            false
          );
          if (!leg) {
            legsOk = false;
          } else {
            streamDrags.push(leg);
          }
        }

        if (legsOk) {
          for (let ti = 0; ti < tr.stream.targets.length; ti++) {
            const tg = tr.stream.targets[ti];
            if (tg.t === trackT) continue;
            const dirToTarget = tg.t > trackT ? 1 : -1;
            const tgKey = tileKey(tg.coord.gx, tg.coord.gz);
            const tgOccupied =
              tg.targetTileOccupied !== undefined
                ? tg.targetTileOccupied
                : Boolean(tryOccupied.has(tgKey) || engine.getMachineAt(tg.coord.gx, tg.coord.gz));

            if (
              tgOccupied &&
              Math.abs(tg.t - trackT) === 1 &&
              finalTrackDir !== undefined &&
              tg.s === sEnd
            ) {
              continue;
            }
            const startT = trackT + dirToTarget;
            const goalT = tgOccupied ? tg.t - dirToTarget : tg.t;
            if ((dirToTarget > 0 && startT > goalT) || (dirToTarget < 0 && startT < goalT)) {
              continue;
            }
            const leg = buildOrthogonalTapLeg(
              engine,
              segment,
              tg.s,
              startT,
              goalT,
              dirToTarget > 0,
              `${tr.stream.itemId} Corridor Tap`,
              tryReserved,
              tryOccupied,
              options?.fluidChaseBlocked,
              !tgOccupied && startT === tg.t,
              !tgOccupied,
              !tgOccupied ? tg.dir : undefined
            );
            if (!leg) {
              legsOk = false;
              break;
            }
            streamDrags.push(leg);
          }
        }

        if (!legsOk) {
          continue;
        }

        // Commit stream!
        reserved.clear();
        for (const k of tryReserved) reserved.add(k);
        corridorOccupied.clear();
        for (const k of tryOccupied) corridorOccupied.add(k);
        for (let d = 0; d < streamDrags.length; d++) {
          beltDrags.push(streamDrags[d]);
        }
        dragsByStreamId.set(tr.stream.id, streamDrags);
        succeededTracks.push(trackT === tr.trackT ? tr : { ...tr, trackT });
        committed = true;
      }
    }

    if (!committed) {
      finalOverflow.push(tr.stream);
    }
  }

  return {
    tracks: succeededTracks,
    halfBeltMerges: [...halfBeltMerges],
    machines,
    beltDrags,
    dragsByStreamId,
    peakTracksUsed,
    reusedTrackCount,
    overflowStreams: finalOverflow,
  };
}

// ============================================================================
// 16-Tile Foundry-Ready Main Bus & Fluid Chase Corridor Planners
// ============================================================================

/**
 * Returns the dedicated zero-collision splitter spill column `spillT` adjacent to `itemId`'s
 * Main Bus lane on `segment`:
 * - On 16-tile corridors (`[1 Iron | 2 Copper]`, gap `[3,4]`, `[5 Steel | 6 Circuit]`, gap `[7,8]`):
 *   Iron (`t=1`) -> `spillT = 0`, Copper (`t=2`) -> `spillT = 3`,
 *   Steel (`t=5`) -> `spillT = 4`, Circuit (`t=6`) -> `spillT = 7`.
 *   Zero two Main Bus items ever share a spill lane or collide!
 */
export function getMainBusSpillCandidates(
  segment: SpineSegment,
  itemId: CapytorioItemId,
  laneIndex: number = 0,
  targetSide?: SpineSide
): number[] {
  const laneT = getMainBusLaneTForItem(segment, itemId, laneIndex);
  if (laneT === null) return [];
  if (segment.corridorWidth >= 28) {
    const layout = getSpineCorridorLayout(segment.corridorWidth);
    const out: number[] = [];
    const pushUnique = (t: number): void => {
      if (t >= 0 && t < segment.corridorWidth && !out.includes(t)) out.push(t);
    };
    if (laneIndex === 0) {
      if (itemId === 'iron_plate') {
        if (targetSide === 'B') {
          // Spill East directly toward Side B (zero bends, zero U-turns; later Iron Lane 1 tunnels under cleanly)
          pushUnique(laneT - 1); // 6
          pushUnique(SPINE_CORRIDOR_LANES.BUS_GAP_1_START_T); // 8
        } else {
          pushUnique(SPINE_CORRIDOR_LANES.BUS_GAP_1_START_T); // 8
          if (targetSide === 'A') pushUnique(laneT - 1); // 6 fallback
        }
        return out;
      }
      if (itemId === 'copper_plate') {
        if (targetSide === 'A') {
          // Spill West directly toward Side A (zero bends, zero U-turns; later Copper Lane 1 tunnels under cleanly)
          pushUnique(laneT + 1); // 11
          pushUnique(SPINE_CORRIDOR_LANES.BUS_GAP_1_END_T); // 9
        } else {
          pushUnique(SPINE_CORRIDOR_LANES.BUS_GAP_1_END_T); // 9
          if (targetSide === 'B') pushUnique(laneT + 1); // 11 fallback
        }
        return out;
      }
      if (itemId === 'steel_plate') {
        if (targetSide === 'A') {
          pushUnique(laneT + 1); // 17 (if Circuit lane is empty)
          pushUnique(SPINE_CORRIDOR_LANES.BUS_GAP_2_END_T); // 15
        } else {
          pushUnique(SPINE_CORRIDOR_LANES.BUS_GAP_2_END_T); // 15
          if (targetSide === 'B') pushUnique(laneT + 1);
        }
        return out;
      }
      if (itemId === 'electronic_circuit') {
        if (targetSide === 'B') {
          pushUnique(laneT - 1); // 16 (if Steel lane is empty)
          pushUnique(SPINE_CORRIDOR_LANES.BUS_GAP_3_START_T); // 18
        } else {
          pushUnique(SPINE_CORRIDOR_LANES.BUS_GAP_3_START_T); // 18
          if (targetSide === 'A') pushUnique(laneT - 1);
        }
        return out;
      }
      return out;
    }
    if (itemId === 'iron_plate') {
      if (targetSide === 'A') {
        pushUnique(laneT + 1);
        if (laneT - 1 >= layout.ironStartT) pushUnique(laneT - 1);
      } else {
        if (laneT - 1 >= layout.ironStartT) pushUnique(laneT - 1);
        else if (targetSide === 'B' && laneT - 1 >= layout.sideBSetbackEndT) pushUnique(laneT - 1);
        pushUnique(laneT + 1);
      }
      return out;
    }
    if (itemId === 'copper_plate') {
      if (targetSide === 'B') {
        pushUnique(laneT - 1);
        if (laneT + 1 <= layout.copperEndT) pushUnique(laneT + 1);
      } else {
        if (laneT + 1 <= layout.copperEndT) pushUnique(laneT + 1);
        else if (targetSide === 'A' && laneT + 1 <= SPINE_CORRIDOR_LANES.BUS_GAP_2_START_T) {
          pushUnique(laneT + 1);
        }
        pushUnique(laneT - 1);
      }
      return out;
    }
    return out;
  }
  if (laneIndex > 0) return [];
  if (segment.corridorWidth >= 14) {
    if (itemId === 'iron_plate') return [0];
    if (itemId === 'copper_plate') return [3];
    if (itemId === 'steel_plate') return [4];
    if (itemId === 'electronic_circuit') return [7];
    return [];
  }
  if (segment.corridorWidth >= 12) {
    if (itemId === 'iron_plate') return [0];
    if (itemId === 'copper_plate') return [3];
    if (itemId === 'steel_plate') return [3];
    return [];
  }
  return [];
}

export function getMainBusSpillT(
  segment: SpineSegment,
  itemId: CapytorioItemId,
  laneIndex: number = 0,
  targetSide?: SpineSide
): number | null {
  const cands = getMainBusSpillCandidates(segment, itemId, laneIndex, targetSide);
  return cands.length > 0 ? cands[0] : null;
}

export interface MainBusTrunkPlanResult {
  ok: boolean;
  laneT: number;
  fromS: number;
  toS: number;
  headEntryTile: GridCoord;
  headEntryDir: CapytorioDirection;
  drags: PlannedBeltDrag[];
  /** World tile keys (`gx,gz`) occupied by newly planned underground tunnel entries, exits, and spans along this trunk. */
  tunnelTileKeys?: string[];
}

/**
 * Builds or extends a straight longitudinal Main Bus trunk belt along `itemId`'s dedicated lane
 * (`t = 7..4 Iron, t = 10..13 Copper, t = 16 Steel, t = 17 Electronic circuit` on 30-tile corridors)
 * flowing along `+s` (`spineDir`). Idempotently adopts existing live trunk tiles and hops straight
 * under perpendicular crossings.
 */
export function planCorridorMainBusTrunk(
  engine: CapytorioFactoryEngine,
  segment: SpineSegment,
  itemId: CapytorioItemId,
  fromS: number,
  toS: number,
  reserved: Set<string>,
  virtualDryTiles?: ReadonlySet<string>,
  laneIndex: number = 0
): MainBusTrunkPlanResult {
  const laneT = getMainBusLaneTForItem(segment, itemId, laneIndex);
  if (laneT === null || toS < fromS) {
    return {
      ok: false,
      laneT: -1,
      fromS,
      toS,
      headEntryTile: spineLocalToWorld(segment, fromS, 0),
      headEntryDir: segment.spineDir,
      drags: [],
      tunnelTileKeys: [],
    };
  }

  const headEntryTile = spineLocalToWorld(segment, fromS, laneT);
  const tryReserved = new Set<string>(reserved);
  const headForbidS = !engine.getMachineAt(headEntryTile.gx, headEntryTile.gz)
    ? new Set<number>([fromS])
    : undefined;
  const res = planStraightTrackWithTunnels(
    engine,
    segment,
    laneT,
    fromS,
    toS,
    segment.spineDir,
    laneIndex > 0 ? `Main ${itemId} Belt (Lane ${laneIndex + 1})` : `Main ${itemId} Belt`,
    tryReserved,
    true,
    undefined,
    virtualDryTiles,
    headForbidS
  );
  if (!res.ok) {
    return {
      ok: false,
      laneT,
      fromS,
      toS,
      headEntryTile,
      headEntryDir: segment.spineDir,
      drags: [],
      tunnelTileKeys: [],
    };
  }

  const tunnelTileKeys: string[] = [];
  for (let d = 0; d < res.drags.length; d++) {
    const drag = res.drags[d];
    if (drag.tunnels && drag.tunnels.length > 0) {
      reserveBeltTunnelSpans(tryReserved, drag.tunnels);
      for (let ti = 0; ti < drag.tunnels.length; ti++) {
        const tp = drag.tunnels[ti];
        const tdx = CAPYTORIO_DIR_DX[tp.dir];
        const tdz = CAPYTORIO_DIR_DZ[tp.dir];
        const span = Math.abs(tp.exit.gx - tp.entry.gx) + Math.abs(tp.exit.gz - tp.entry.gz);
        for (let step = 0; step <= span; step++) {
          tunnelTileKeys.push(tileKey(tp.entry.gx + tdx * step, tp.entry.gz + tdz * step));
        }
      }
    }
  }
  // When starting a brand-new Main Bus trunk (headEntryTile not already occupied by an upstream
  // inline bus belt), headEntryTile MUST be a plain open belt tile rather than a tunnel entrance
  // hood, otherwise a perpendicular feeder belt approaching headEntryTile from the side gets blocked.
  const headKey = tileKey(headEntryTile.gx, headEntryTile.gz);
  if (!engine.getMachineAt(headEntryTile.gx, headEntryTile.gz) && tunnelTileKeys.includes(headKey)) {
    return {
      ok: false,
      laneT,
      fromS,
      toS,
      headEntryTile,
      headEntryDir: segment.spineDir,
      drags: [],
      tunnelTileKeys: [],
    };
  }
  // Protect the 1-tile open mouth ahead of the trunk tail (s = toS + 1) so belts routed later
  // in the same planning pass cannot step onto it and get side-load contaminated by the bus.
  const tailEjectTile = spineLocalToWorld(segment, toS + 1, laneT);
  tryReserved.add(tileKey(tailEjectTile.gx, tailEjectTile.gz));

  reserved.clear();
  for (const k of tryReserved) reserved.add(k);

  return {
    ok: true,
    laneT,
    fromS,
    toS,
    headEntryTile,
    headEntryDir: segment.spineDir,
    drags: res.drags,
    tunnelTileKeys,
  };
}

export interface MainBusExpansionLaneResult {
  expanded: boolean;
  laneIndex: number;
  laneT: number;
  minS: number;
  maxS: number;
  actions: Array<PlannedMachineBuild | PlannedBeltDrag>;
  tunnelTileKeys: string[];
}

/**
 * Checks cumulative Iron/Copper Main Bus demand (`liveDemand + addedStageDemandPerSec`) against
 * active belt capacity (`activeLanes.length * 13.2 items/s`). On 30-tile corridors (`4+4` lanes),
 * when demand crosses the single-lane threshold and a spare parallel lane (`t=6` Iron / `t=11` Copper)
 * is available, places a clean `2x1` head balancer splitter across `(splitS, prevLaneT) + (splitS, nextLaneT)`
 * and extends the new parallel trunk through `targetMaxS` so downstream stages draw across both lanes
 * without 7-splitter serial starvation (and future smelter columns can plug straight into the new lane head).
 */
export function planMainBusExpansionLaneIfNeeded(
  engine: CapytorioFactoryEngine,
  segment: SpineSegment,
  itemId: 'iron_plate' | 'copper_plate',
  activeLanes: readonly InferredLiveBusLane[],
  addedStageDemandPerSec: number,
  targetMaxS: number,
  reserved: Set<string>,
  usedBusSplitterKeys?: Set<string>,
  virtualDryTiles?: ReadonlySet<string>
): MainBusExpansionLaneResult {
  const empty: MainBusExpansionLaneResult = {
    expanded: false,
    laneIndex: -1,
    laneT: -1,
    minS: 0,
    maxS: 0,
    actions: [],
    tunnelTileKeys: [],
  };
  if (segment.corridorWidth < 28 || activeLanes.length === 0) return empty;
  const maxCapacity = getMainBusLaneCapacityCount(segment, itemId);
  const nextLaneIndex = activeLanes.length;
  if (nextLaneIndex >= maxCapacity) return empty;

  const liveDemand = estimateLiveMainBusDemandPerSec(engine, itemId);
  const totalDemand = liveDemand + Math.max(0, addedStageDemandPerSec);
  if (totalDemand <= activeLanes.length * MAIN_BUS_SINGLE_BELT_CAPACITY_PER_SEC) {
    return empty;
  }

  const prevLane = activeLanes[nextLaneIndex - 1];
  const prevLaneT = prevLane.trackT;
  const nextLaneT = getMainBusLaneTForItem(segment, itemId, nextLaneIndex);
  if (nextLaneT === null || Math.abs(nextLaneT - prevLaneT) !== 1) return empty;

  const canTileFit = (gx: number, gz: number, key: string): boolean => {
    if (engine.canFootprintFit(gx, gz, 1, 1, undefined, false, false)) return true;
    return Boolean(
      virtualDryTiles?.has(key) && !engine.getMachineAt(gx, gz) && !engine.hasCliffAt(gx, gz)
    );
  };

  // Pick the earliest clean upstream `splitS` on `prevLane` to place a 2x1 parallel bus balancer splitter
  const scanStart = prevLane.minS + 1;
  const scanEnd = Math.min(prevLane.maxS - 1, targetMaxS - 2);
  let chosenSplitS = -1;
  for (let s = scanStart; s <= scanEnd; s++) {
    const prevWorld = spineLocalToWorld(segment, s, prevLaneT);
    const nextWorld = spineLocalToWorld(segment, s, nextLaneT);
    const prevKey = tileKey(prevWorld.gx, prevWorld.gz);
    const nextKey = tileKey(nextWorld.gx, nextWorld.gz);
    if (usedBusSplitterKeys?.has(prevKey) || usedBusSplitterKeys?.has(nextKey)) continue;
    const livePrev = engine.getMachineAt(prevWorld.gx, prevWorld.gz);
    if (!livePrev || livePrev.type !== 'belt' || livePrev.dir !== segment.spineDir) continue;
    if (reserved.has(nextKey) || engine.getMachineAt(nextWorld.gx, nextWorld.gz)) continue;
    if (!canTileFit(nextWorld.gx, nextWorld.gz, nextKey)) continue;
    // Keep >= 1 tile gap from adjacent splitters on prevLane
    const beforeW = spineLocalToWorld(segment, s - 1, prevLaneT);
    const afterW = spineLocalToWorld(segment, s + 1, prevLaneT);
    if (
      engine.getMachineAt(beforeW.gx, beforeW.gz)?.type === 'splitter' ||
      engine.getMachineAt(afterW.gx, afterW.gz)?.type === 'splitter' ||
      usedBusSplitterKeys?.has(tileKey(beforeW.gx, beforeW.gz)) ||
      usedBusSplitterKeys?.has(tileKey(afterW.gx, afterW.gz))
    ) {
      continue;
    }
    chosenSplitS = s;
    break;
  }
  if (chosenSplitS < 0) return empty;

  const trunkStartS = chosenSplitS + 1;
  const trunkEndS = Math.max(trunkStartS + 3, targetMaxS);
  const tryReserved = new Set<string>(reserved);
  const prevWorld = spineLocalToWorld(segment, chosenSplitS, prevLaneT);
  const nextWorld = spineLocalToWorld(segment, chosenSplitS, nextLaneT);
  const prevKey = tileKey(prevWorld.gx, prevWorld.gz);
  const nextKey = tileKey(nextWorld.gx, nextWorld.gz);
  tryReserved.add(prevKey);
  tryReserved.add(nextKey);

  const trunk = planCorridorMainBusTrunk(
    engine,
    segment,
    itemId,
    trunkStartS,
    trunkEndS,
    tryReserved,
    virtualDryTiles,
    nextLaneIndex
  );
  if (!trunk.ok) return empty;

  const splitterAction: PlannedMachineBuild = {
    kind: 'place_machine',
    label: `Expand ${itemId === 'iron_plate' ? 'Iron Plate' : 'Copper Plate'} Main Bus (Parallel Belt ${nextLaneIndex + 1})`,
    machineType: 'splitter',
    toolId: 'splitter',
    gx: Math.min(prevWorld.gx, nextWorld.gx),
    gz: Math.min(prevWorld.gz, nextWorld.gz),
    dir: segment.spineDir,
    thought: `Cumulative ${itemId === 'iron_plate' ? 'Iron plate' : 'Copper plate'} draw exceeded a single belt, so we open a parallel Main Bus lane to feed late-game bays without starving downstream lines.`,
  };

  reserved.clear();
  for (const k of tryReserved) reserved.add(k);
  usedBusSplitterKeys?.add(prevKey);
  usedBusSplitterKeys?.add(nextKey);

  return {
    expanded: true,
    laneIndex: nextLaneIndex,
    laneT: nextLaneT,
    minS: chosenSplitS,
    maxS: trunkEndS,
    actions: [splitterAction, ...trunk.drags],
    tunnelTileKeys: trunk.tunnelTileKeys ?? [],
  };
}

export interface EnsureMainBusExtendOptions {
  desiredMaxS: number;
  reserved: Set<string>;
  usedBusSplitterKeys?: Set<string>;
  virtualDryTiles?: ReadonlySet<string>;
  laneIndex?: number;
  stepBackS?: number;
}

export interface EnsureMainBusExtendResult {
  extended: boolean;
  minS: number;
  maxS: number;
  drags: PlannedBeltDrag[];
  tunnelTileKeys: string[];
}

/**
 * Shared Main Bus extension helper reused across Stage 1--5 Science planners.
 * Extends an existing live Main Bus lane forward from `liveLane.maxS` up to `desiredMaxS`
 * (gracefully stepping back by `stepBackS = 8` tiles if terrain/obstacles truncate the tail),
 * commits newly reserved tiles, and registers tunnel keys in `usedBusSplitterKeys`.
 */
export function ensureAndExtendMainBus(
  engine: CapytorioFactoryEngine,
  segment: SpineSegment,
  itemId: CapytorioItemId,
  liveLane: Pick<InferredLiveBusLane, 'minS' | 'maxS' | 'laneIndex'>,
  options: EnsureMainBusExtendOptions
): EnsureMainBusExtendResult {
  const {
    desiredMaxS,
    reserved,
    usedBusSplitterKeys,
    virtualDryTiles,
    laneIndex = liveLane.laneIndex ?? 0,
    stepBackS = 8,
  } = options;
  if (desiredMaxS <= liveLane.maxS) {
    return {
      extended: false,
      minS: liveLane.minS,
      maxS: liveLane.maxS,
      drags: [],
      tunnelTileKeys: [],
    };
  }
  for (let tryMaxS = desiredMaxS; tryMaxS > liveLane.maxS; tryMaxS -= stepBackS) {
    const tryRes = new Set<string>(reserved);
    const ext = planCorridorMainBusTrunk(
      engine,
      segment,
      itemId,
      liveLane.maxS,
      tryMaxS,
      tryRes,
      virtualDryTiles,
      laneIndex
    );
    if (ext.ok) {
      reserved.clear();
      for (const k of tryRes) reserved.add(k);
      const tunnelTileKeys = ext.tunnelTileKeys ?? [];
      if (usedBusSplitterKeys) {
        for (let i = 0; i < tunnelTileKeys.length; i++) {
          usedBusSplitterKeys.add(`tunnel:${tunnelTileKeys[i]}`);
        }
      }
      return {
        extended: true,
        minS: liveLane.minS,
        maxS: tryMaxS,
        drags: ext.drags,
        tunnelTileKeys,
      };
    }
  }
  return {
    extended: false,
    minS: liveLane.minS,
    maxS: liveLane.maxS,
    drags: [],
    tunnelTileKeys: [],
  };
}

export interface CorridorBusTapOffResult {
  ok: boolean;
  tapS: number;
  laneT: number;
  spillT: number;
  actions: Array<PlannedMachineBuild | PlannedBeltDrag>;
}

/**
 * Places a collision-free `2x1` splitter on `(tapS, laneT) + (tapS, spillT)` along the Main Bus
 * (always spilling into the lane's dedicated gap — NEVER colliding with an adjacent bus lane!)
 * and routes a crisp perpendicular tap leg into `destPort`, hopping cleanly under crossing bus
 * lanes and under the 4-tile Reserved Fluid Chase via early yellow underground belts!
 */
export function planCorridorBusTapOff(
  engine: CapytorioFactoryEngine,
  segment: SpineSegment,
  itemId: CapytorioItemId,
  busMinS: number,
  busMaxS: number,
  destPort: { gx: number; gz: number; dir: CapytorioDirection },
  reserved: Set<string>,
  softAvoid?: ReadonlySet<string>,
  fluidChaseBlocked?: ReadonlySet<string>,
  usedBusSplitterKeys?: Set<string>,
  label?: string,
  virtualDryTiles?: ReadonlySet<string>,
  laneIndex: number = 0
): CorridorBusTapOffResult {
  const laneT = getMainBusLaneTForItem(segment, itemId, laneIndex);
  if (laneT === null || busMaxS - busMinS < 2) {
    return { ok: false, tapS: -1, laneT: -1, spillT: -1, actions: [] };
  }

  const destLocal = worldToSpineLocal(segment, destPort.gx, destPort.gz);
  const targetSide: SpineSide = destLocal.t < laneT ? 'B' : 'A';
  const spillCandidates = getMainBusSpillCandidates(segment, itemId, laneIndex, targetSide);
  if (spillCandidates.length === 0) {
    return { ok: false, tapS: -1, laneT, spillT: -1, actions: [] };
  }

  const canTileFit = (gx: number, gz: number, key: string): boolean => {
    if (engine.canFootprintFit(gx, gz, 1, 1, undefined, false, false)) return true;
    return Boolean(
      virtualDryTiles?.has(key) && !engine.getMachineAt(gx, gz) && !engine.hasCliffAt(gx, gz)
    );
  };

  // Splitter branch exits at `tapS + 1`, so anchoring 1 tile upstream at `destLocal.s - 1` puts
  // `branchExitWorld` dead-straight across from `destLocal.s` (zero bends, zero U-turns!).
  // Strictly try upstream offsets (`0, -1, -2...`) BEFORE overshooting (`+1, +2...`).
  const anchorS = Math.max(busMinS + 1, Math.min(busMaxS - 1, destLocal.s - 1));
  const candidateOffsets = [
    0, -1, -2, -3, -4, -5, -6, -8, -10, -12, 1, 2, 3, -16, 4, -20, 6, -24, 8, -28, 12, 16, 20, 24,
  ];
  const destKey = tileKey(destPort.gx, destPort.gz);

  // Build candidate approach targets when `destPort` already holds a belt (e.g. half-belt T-merger):
  // prefer the corridor-side neighbor `(destLocal.s, destLocal.t +- 1)` so a tap belt flows straight
  // perpendicular off the bus directly into the merger/module with zero 180-degree overshoot,
  // falling back to the inline approach `(dest - dir)`.
  const destOccupied = Boolean(engine.getMachineAt(destPort.gx, destPort.gz) || reserved.has(destKey));
  const inlineApproach: GridCoord = {
    gx: destPort.gx - CAPYTORIO_DIR_DX[destPort.dir],
    gz: destPort.gz - CAPYTORIO_DIR_DZ[destPort.dir],
  };
  const corridorStepT = destLocal.t > laneT ? -1 : 1;
  const corridorSideApproach = spineLocalToWorld(segment, destLocal.s, destLocal.t + corridorStepT);
  const corridorSideDir: CapytorioDirection = corridorStepT < 0 ? segment.sideADir : segment.sideBDir;

  const approachGoals: Array<{ coord: GridCoord; finalDir: CapytorioDirection; isInline: boolean }> = [];
  if (destOccupied) {
    if (
      corridorSideApproach.gx !== inlineApproach.gx ||
      corridorSideApproach.gz !== inlineApproach.gz
    ) {
      approachGoals.push({
        coord: corridorSideApproach,
        finalDir: corridorSideDir,
        isInline: false,
      });
    }
    approachGoals.push({ coord: inlineApproach, finalDir: destPort.dir, isInline: true });
  } else {
    approachGoals.push({
      coord: { gx: destPort.gx, gz: destPort.gz },
      finalDir: destPort.dir,
      isInline: true,
    });
  }

  // Evaluate route straightness (penalizes U-turns, cross-axis reversals, backward -s jogs, and bends)
  const expectedCrossDir: CapytorioDirection =
    targetSide === 'B' ? segment.sideBDir : segment.sideADir;
  const reverseCrossDir: CapytorioDirection = oppositeDir(expectedCrossDir);
  const reverseSpineDir: CapytorioDirection = oppositeDir(segment.spineDir);

  const measureRouteMetrics = (
    path: readonly GridCoord[]
  ): { bends: number; reverseT: number; reverseS: number } => {
    let bends = 0;
    let reverseT = 0;
    let reverseS = 0;
    let prevDir: CapytorioDirection | -1 = -1;
    for (let i = 1; i < path.length; i++) {
      const dx = path[i].gx - path[i - 1].gx;
      const dz = path[i].gz - path[i - 1].gz;
      let stepDir: CapytorioDirection = 0;
      if (Math.abs(dx) >= Math.abs(dz)) {
        stepDir = dx > 0 ? 1 : 3;
      } else {
        stepDir = dz > 0 ? 2 : 0;
      }
      if (prevDir !== -1 && stepDir !== prevDir) bends++;
      if (stepDir === reverseCrossDir) reverseT++;
      if (stepDir === reverseSpineDir) reverseS++;
      prevDir = stepDir;
    }
    return { bends, reverseT, reverseS };
  };

  interface BestTapCandidate {
    tapS: number;
    spillT: number;
    laneKey: string;
    spillKey: string;
    splitterAction: PlannedMachineBuild;
    routed: BeltRouteWithTunnelsResult | null;
    finalDir?: CapytorioDirection;
    score: number;
  }

  let bestTap: BestTapCandidate | null = null;
  let validFound = 0;

  for (let si = 0; si < spillCandidates.length; si++) {
    const spillT = spillCandidates[si];
    const triedS = new Set<number>();

    for (let oi = 0; oi < candidateOffsets.length; oi++) {
      const tapS = anchorS + candidateOffsets[oi];
      if (tapS < busMinS + 1 || tapS > busMaxS - 1) continue;
      if (triedS.has(tapS)) continue;
      triedS.add(tapS);

      const laneWorld = spineLocalToWorld(segment, tapS, laneT);
      const spillWorld = spineLocalToWorld(segment, tapS, spillT);
      const branchExitWorld = spineLocalToWorld(segment, tapS + 1, spillT);
      const laneKey = tileKey(laneWorld.gx, laneWorld.gz);
      const spillKey = tileKey(spillWorld.gx, spillWorld.gz);
      const exitKey = tileKey(branchExitWorld.gx, branchExitWorld.gz);

      if (usedBusSplitterKeys?.has(laneKey) || usedBusSplitterKeys?.has(`tunnel:${laneKey}`)) continue;
      if (usedBusSplitterKeys?.has(spillKey) || usedBusSplitterKeys?.has(`tunnel:${spillKey}`)) continue;
      if (isSolidOreTile(laneWorld.gx, laneWorld.gz) || isSolidOreTile(spillWorld.gx, spillWorld.gz)) {
        continue;
      }

      // Lane tile must either be a live straight belt flowing along spineDir OR empty (newly planned trunk)
      const liveLaneM = engine.getMachineAt(laneWorld.gx, laneWorld.gz);
      if (liveLaneM) {
        if (liveLaneM.type !== 'belt' || liveLaneM.dir !== segment.spineDir) continue;
      } else if (!canTileFit(laneWorld.gx, laneWorld.gz, laneKey)) {
        continue;
      }

      // Spill tile must be completely free & unreserved (never colliding with a live parallel bus lane!)
      if (
        reserved.has(spillKey) ||
        fluidChaseBlocked?.has(spillKey) ||
        engine.getMachineAt(spillWorld.gx, spillWorld.gz) ||
        !canTileFit(spillWorld.gx, spillWorld.gz, spillKey)
      ) {
        continue;
      }

      // Avoid placing two splitters back-to-back on the exact same lane (keep >= 1 belt tile between)
      const prevLaneWorld = spineLocalToWorld(segment, tapS - 1, laneT);
      const nextLaneWorld = spineLocalToWorld(segment, tapS + 1, laneT);
      const prevLive = engine.getMachineAt(prevLaneWorld.gx, prevLaneWorld.gz);
      const nextLive = engine.getMachineAt(nextLaneWorld.gx, nextLaneWorld.gz);
      if (
        prevLive?.type === 'splitter' ||
        nextLive?.type === 'splitter' ||
        usedBusSplitterKeys?.has(tileKey(prevLaneWorld.gx, prevLaneWorld.gz)) ||
        usedBusSplitterKeys?.has(tileKey(nextLaneWorld.gx, nextLaneWorld.gz))
      ) {
        continue;
      }

      const splitterOriginGx = Math.min(laneWorld.gx, spillWorld.gx);
      const splitterOriginGz = Math.min(laneWorld.gz, spillWorld.gz);

      const splitterAction: PlannedMachineBuild = {
        kind: 'place_machine',
        label: label ? `${label} (Main Bus Splitter)` : `Tap ${itemId} Main Bus`,
        machineType: 'splitter',
        toolId: 'splitter',
        gx: splitterOriginGx,
        gz: splitterOriginGz,
        dir: segment.spineDir,
        thought: `Tapping ${itemId} cleanly 1 tile upstream off the Main Bus toward the factory module with zero bends or U-turns!`,
      };

      const exitIsDest = exitKey === destKey;
      if (exitIsDest) {
        reserved.add(laneKey);
        reserved.add(spillKey);
        usedBusSplitterKeys?.add(laneKey);
        return {
          ok: true,
          tapS,
          laneT,
          spillT,
          actions: [splitterAction],
        };
      }

      let bestGoalRes: {
        routed: BeltRouteWithTunnelsResult;
        finalDir: CapytorioDirection;
        cost: number;
        bends: number;
        reverseT: number;
        reverseS: number;
      } | null = null;

      for (let gi = 0; gi < approachGoals.length; gi++) {
        const ag = approachGoals[gi];
        const goalTarget = ag.coord;
        const goalTargetKey = tileKey(goalTarget.gx, goalTarget.gz);

        if (
          destOccupied &&
          !ag.isInline &&
          (reserved.has(goalTargetKey) ||
            fluidChaseBlocked?.has(goalTargetKey) ||
            engine.getMachineAt(goalTarget.gx, goalTarget.gz) ||
            !canTileFit(goalTarget.gx, goalTarget.gz, goalTargetKey))
        ) {
          continue;
        }

        const exitIsGoalTarget = exitKey === goalTargetKey;
        if (
          (!exitIsGoalTarget && reserved.has(exitKey)) ||
          fluidChaseBlocked?.has(exitKey) ||
          isSolidOreTile(branchExitWorld.gx, branchExitWorld.gz) ||
          engine.getMachineAt(branchExitWorld.gx, branchExitWorld.gz) ||
          !canTileFit(branchExitWorld.gx, branchExitWorld.gz, exitKey)
        ) {
          continue;
        }

        if (branchExitWorld.gx === goalTarget.gx && branchExitWorld.gz === goalTarget.gz) {
          bestGoalRes = {
            routed: { path: [branchExitWorld], tunnels: [] },
            finalDir: ag.finalDir,
            cost: 1,
            bends: 0,
            reverseT: 0,
            reverseS: 0,
          };
          break;
        }

        const tryReserved = new Set<string>(reserved);
        if (fluidChaseBlocked) {
          for (const fk of fluidChaseBlocked) {
            if (fk !== exitKey && fk !== goalTargetKey) tryReserved.add(fk);
          }
        }
        tryReserved.add(laneKey);
        tryReserved.add(spillKey);
        tryReserved.delete(exitKey);
        if (!destOccupied || ag.isInline) {
          tryReserved.delete(goalTargetKey);
        }

        const tapSpanDist =
          Math.abs(branchExitWorld.gx - goalTarget.gx) + Math.abs(branchExitWorld.gz - goalTarget.gz);
        const tapBudget = tapSpanDist > 50 ? 64000 : tapSpanDist > 25 ? 40000 : 20000;
        const routed = routeBeltWithTunnels(
          engine,
          branchExitWorld,
          goalTarget,
          tryReserved,
          true,
          tapBudget,
          4,
          softAvoid,
          36,
          undefined,
          undefined,
          destOccupied && ag.isInline ? ag.finalDir : undefined,
          segment.spineDir
        );
        if (!routed || routed.path.length === 0) continue;

        const m = measureRouteMetrics(routed.path);
        const cost =
          routed.path.length +
          routed.tunnels.length * 4 +
          m.bends * 6 +
          m.reverseT * 20 +
          m.reverseS * 16 +
          (ag.isInline ? 0 : 0.25);
        if (!bestGoalRes || cost < bestGoalRes.cost) {
          bestGoalRes = {
            routed,
            finalDir: ag.finalDir,
            cost,
            bends: m.bends,
            reverseT: m.reverseT,
            reverseS: m.reverseS,
          };
        }
        if (m.reverseT === 0 && m.reverseS === 0 && m.bends === 0 && routed.tunnels.length <= 1) {
          break;
        }
      }

      if (!bestGoalRes) continue;
      validFound++;

      const overshootPenalty = tapS > destLocal.s - 1 ? 18 : 0;
      const fallbackSpillPenalty = si > 0 ? 12 : 0;
      const totalScore = bestGoalRes.cost + overshootPenalty + fallbackSpillPenalty;

      if (!bestTap || totalScore < bestTap.score) {
        bestTap = {
          tapS,
          spillT,
          laneKey,
          spillKey,
          splitterAction,
          routed: bestGoalRes.routed,
          finalDir: bestGoalRes.finalDir,
          score: totalScore,
        };
      }

      // Immediate fast-exit when we have an exact 1-tile-upstream straight zero-reversal tap on the preferred spill side!
      if (
        si === 0 &&
        tapS === destLocal.s - 1 &&
        bestGoalRes.reverseT === 0 &&
        bestGoalRes.reverseS === 0 &&
        bestGoalRes.bends <= 1
      ) {
        break;
      }
      // Cap candidate search once we have 4 valid scored taps with a clean zero-reversal option
      if (validFound >= 4 && bestTap && bestTap.score < 80) {
        break;
      }
    }

    // Don't check opposite spill side if preferred side already found a clean zero-reversal tap
    if (bestTap && si === 0 && bestTap.score < 60) {
      break;
    }
  }

  if (!bestTap || !bestTap.routed) {
    return { ok: false, tapS: -1, laneT, spillT: spillCandidates[0], actions: [] };
  }

  reserved.add(bestTap.laneKey);
  reserved.add(bestTap.spillKey);
  usedBusSplitterKeys?.add(bestTap.laneKey);
  for (let p = 0; p < bestTap.routed.path.length; p++) {
    reserved.add(tileKey(bestTap.routed.path[p].gx, bestTap.routed.path[p].gz));
  }
  if (bestTap.routed.tunnels.length > 0) {
    reserveBeltTunnelSpans(reserved, bestTap.routed.tunnels);
  }

  return {
    ok: true,
    tapS: bestTap.tapS,
    laneT,
    spillT: bestTap.spillT,
    actions: [
      bestTap.splitterAction,
      {
        kind: 'drag_belt_line',
        label: label ?? `Main Bus ${itemId} -> Bay`,
        path: bestTap.routed.path,
        tunnels: bestTap.routed.tunnels.length > 0 ? bestTap.routed.tunnels : undefined,
        finalDirOverride: bestTap.finalDir,
        thought: `Straight perpendicular tap from the Main Bus directly toward the factory module!`,
      },
    ],
  };
}

export interface CorridorFluidChasePipeResult {
  ok: boolean;
  laneT: number;
  pipeDrag: PlannedPipeDrag | null;
}

/**
 * Plans a dedicated longitudinal Fluid & Molten Metal Chase pipeline along `t = 9..12`
 * (`molten_iron`, `molten_copper`, `sulfuric_acid`, `lubricant`), using continuous back-to-back
 * `pipe_to_ground` spans (`maxGap = 9`) and staggered surface tee tiles only at `tapPointsS` so
 * parallel fluids never merge orthogonally!
 */
export function planCorridorFluidChasePipe(
  engine: CapytorioFactoryEngine,
  segment: SpineSegment,
  fluidId: 'molten_iron' | 'molten_copper' | 'sulfuric_acid' | 'lubricant',
  fromS: number,
  toS: number,
  tapPointsS: readonly number[],
  reserved: Set<string>,
  label?: string
): CorridorFluidChasePipeResult {
  const chaseRange = getFluidChaseRangeT(segment);
  const rawLaneT = FLUID_CHASE_LANE_BY_FLUID[fluidId];
  if (!chaseRange || typeof rawLaneT !== 'number' || toS < fromS) {
    return { ok: false, laneT: -1, pipeDrag: null };
  }
  const offsetInChase = rawLaneT - SPINE_CORRIDOR_LANES.FLUID_CHASE_START_T;
  const laneT = chaseRange.startT + offsetInChase;
  if (laneT < chaseRange.startT || laneT > chaseRange.endT) {
    return { ok: false, laneT: -1, pipeDrag: null };
  }

  // Build ordered surface tee waypoints along [fromS .. toS]
  const teeSet = new Set<number>([fromS, toS]);
  for (let i = 0; i < tapPointsS.length; i++) {
    const ts = tapPointsS[i];
    if (ts >= fromS && ts <= toS) teeSet.add(ts);
  }
  const orderedTees = [...teeSet].sort((a, b) => a - b);

  // Verify every surface tee tile and straight path tile is clear of solid ore & existing obstacles
  const fullPath: GridCoord[] = [];
  const allTunnels: PlannedTunnelPair[] = [];
  const tryReserved = new Set<string>(reserved);

  for (let ti = 0; ti < orderedTees.length; ti++) {
    const sCur = orderedTees[ti];
    const wCur = spineLocalToWorld(segment, sCur, laneT);
    const kCur = tileKey(wCur.gx, wCur.gz);
    if (
      isSolidOreTile(wCur.gx, wCur.gz) ||
      tryReserved.has(kCur) ||
      !engine.canFootprintFit(wCur.gx, wCur.gz, 1, 1, undefined, false, false)
    ) {
      return { ok: false, laneT, pipeDrag: null };
    }

    if (ti === 0) {
      fullPath.push(wCur);
      tryReserved.add(kCur);
      continue;
    }

    const sPrev = orderedTees[ti - 1];
    const pipeDir = segment.spineDir;
    const isClearPipeTile = (sPos: number): boolean => {
      const w = spineLocalToWorld(segment, sPos, laneT);
      if (isSolidOreTile(w.gx, w.gz)) return false;
      const wk = tileKey(w.gx, w.gz);
      if (sPos !== sPrev && sPos !== sCur && tryReserved.has(wk)) return false;
      if (sPos !== sPrev && sPos !== sCur && !engine.canFootprintFit(w.gx, w.gz, 1, 1, undefined, false, false)) {
        return false;
      }
      return true;
    };

    // Walk [sPrev .. sCur] along laneT, packing long clear runs into back-to-back pipe_to_ground
    // spans (maxGap = 9) AND cleanly jumping under any perpendicular crossing surface belts!
    let cur = sPrev;
    while (cur < sCur) {
      const remaining = sCur - cur;
      // Check if an obstacle exists immediately ahead or if a long clear run can be compacted
      const nextClear = isClearPipeTile(cur + 1);
      if (!nextClear) {
        // Need an underground jump starting at `cur` (or cur if clear) over occupied tile(s)
        // Entry tile must be clear (cur is already placed/clear as previous endpoint or tee)
        // Find shortest landing tile `land` in [cur + 2 .. min(sCur, cur + 10)] that is clear
        let land = -1;
        for (let cand = cur + 2; cand <= Math.min(sCur, cur + 10); cand++) {
          if (isClearPipeTile(cand)) {
            land = cand;
            break;
          }
        }
        if (land < 0) return { ok: false, laneT, pipeDrag: null };
        // Ensure zero solid ore underneath the underground span
        for (let u = cur + 1; u < land; u++) {
          const wu = spineLocalToWorld(segment, u, laneT);
          if (isSolidOreTile(wu.gx, wu.gz)) return { ok: false, laneT, pipeDrag: null };
        }
        const entryW = spineLocalToWorld(segment, cur, laneT);
        const exitW = spineLocalToWorld(segment, land, laneT);
        allTunnels.push({ entry: entryW, exit: exitW, dir: pipeDir });
        fullPath.push(exitW);
        tryReserved.add(tileKey(exitW.gx, exitW.gz));
        cur = land;
        continue;
      }

      if (remaining >= 4) {
        // Pack straight clear spans with pipe_to_ground (entry at cur+1, exit up to min(sCur-1, cur+11))
        const entryS = cur + 1;
        let bestExitS = -1;
        const maxReach = Math.min(sCur - 1, entryS + 10);
        for (let cand = maxReach; cand >= entryS + 2; cand--) {
          if (isClearPipeTile(cand)) {
            // Check no solid ore underneath
            let oreFree = true;
            for (let u = entryS + 1; u < cand; u++) {
              const wu = spineLocalToWorld(segment, u, laneT);
              if (isSolidOreTile(wu.gx, wu.gz)) {
                oreFree = false;
                break;
              }
            }
            if (oreFree) {
              bestExitS = cand;
              break;
            }
          }
        }
        if (bestExitS > entryS + 1) {
          const entryW = spineLocalToWorld(segment, entryS, laneT);
          const exitW = spineLocalToWorld(segment, bestExitS, laneT);
          fullPath.push(entryW, exitW);
          tryReserved.add(tileKey(entryW.gx, entryW.gz));
          tryReserved.add(tileKey(exitW.gx, exitW.gz));
          allTunnels.push({ entry: entryW, exit: exitW, dir: pipeDir });
          cur = bestExitS;
          continue;
        }
      }

      // Advance 1 surface pipe tile
      const stepW = spineLocalToWorld(segment, cur + 1, laneT);
      fullPath.push(stepW);
      tryReserved.add(tileKey(stepW.gx, stepW.gz));
      cur++;
    }
  }

  reserved.clear();
  for (const k of tryReserved) reserved.add(k);

  return {
    ok: true,
    laneT,
    pipeDrag: {
      kind: 'drag_pipe_line',
      label: label ?? `${fluidId} Pipeline`,
      path: fullPath,
      tunnels: allTunnels,
      thought: `Route ${fluidId} using clean underground pipes.`,
    },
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
          label: `${itemA} Lab Belt Merge Entry`,
        });
      }
      if (includeBothEntries || choice.entry === entryB) {
        selectedTiles.push({
          coord: entryB.coord,
          dir: entryB.dir,
          label: `${itemB} Lab Belt Merge Entry`,
        });
      }
      selectedTiles.push({
        coord: mergeWorld,
        dir: mergeDir,
        label: `${itemA}+${itemB} Lab Belt Merge`,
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

