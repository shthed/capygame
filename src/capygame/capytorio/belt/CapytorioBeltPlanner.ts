/**
 * Pure TypeScript Intelligent Belt Planner & Optimal Network Ghost Suggester.
 *
 * Features:
 * - Smart tile / belt / machine endpoint snapping (`resolveBeltEndpointSnap`)
 * - Deterministic typed-array A* pathfinding over `(gx, gz, dir)` with:
 *   - Minimal-turn bus-friendly heuristics + parallel belt alignment bonus
 *   - Automatic tier-matched underground belt jumping (`5 / 7 / 9 / 11` max center span)
 *   - Collinear same-direction tunnel non-interleaving safety
 *   - Foreign-belt ejector contamination avoidance
 *   - Replace-existing path detection & 100% refund net-cost accounting
 * - Optional Suggested Optimal Ghosts (`suggestOptimalBeltNetworkGhosts`) for
 *   straightening/repairing inefficient or broken sections of an inspected belt network.
 *
 * Zero Three.js dependencies — 100% unit-testable via node:test.
 */

import {
  CAPYTORIO_UNDERGROUND_BELT_MAX_SPAN,
  getCapytorioInserterReach,
  getCapytorioItemMeta,
  type CapytorioDirection,
  type CapytorioItemId,
} from '../core/CapytorioData';
import {
  CAPYTORIO_DIR_DX,
  CAPYTORIO_DIR_DZ,
  computeMachineFrontEjectTileInto,
  computeSplitterPortsInto,
  oppositeCapytorioDir,
  type MachineFrontEjectCoords,
  type SplitterPortCoords,
} from '../core/CapytorioLogisticsMath';
import {
  collectDownstreamBeltNeighbors,
  collectUpstreamBeltNeighbors,
  getBeltMachineOccupiedTiles,
  isBeltMachineLocallyBroken,
  isBeltNetworkTransportMachine,
  isLogisticsRoleMachine,
} from './CapytorioBeltNetworkAnalyzer';
import { isTunnelSpanSafe as checkTunnelSpanSafe } from '../core/CapytorioBeltConnectivity';
import type {
  BeltEndpointSnap,
  BeltNetworkHighlightState,
  BeltPlannedPiece,
  BeltPlannerElbowBias,
  BeltPlannerEngineView,
  BeltPlannerMachineView,
  BeltPlannerTierMode,
  BeltRoutePreview,
} from './CapytorioBeltPlannerContracts';

const _ejectScratch: MachineFrontEjectCoords = {
  targetGx: 0,
  targetGz: 0,
  edgeGx: 0,
  edgeGz: 0,
};

const _splitterScratch: SplitterPortCoords = {
  leftGx: 0,
  leftGz: 0,
  rightGx: 0,
  rightGz: 0,
  leftOutGx: 0,
  leftOutGz: 0,
  rightOutGx: 0,
  rightOutGz: 0,
};

const BELT_TIERS_DESC: readonly CapytorioItemId[] = [
  'turbo_transport_belt',
  'express_transport_belt',
  'fast_transport_belt',
  'transport_belt',
];

export interface BeltTierSpec {
  beltToolId: CapytorioItemId;
  undergroundToolId: CapytorioItemId;
  maxCenterSpan: number; // 5 / 7 / 9 / 11
}

export function resolveBeltTierSpec(
  tierMode: BeltPlannerTierMode,
  engine: BeltPlannerEngineView,
  hintToolId?: CapytorioItemId
): BeltTierSpec {
  const fromId = (id?: string): BeltTierSpec | null => {
    if (id === 'turbo_transport_belt' || id === 'turbo_underground_belt' || id === 'turbo_splitter') {
      return {
        beltToolId: 'turbo_transport_belt',
        undergroundToolId: 'turbo_underground_belt',
        maxCenterSpan: CAPYTORIO_UNDERGROUND_BELT_MAX_SPAN.turbo_underground_belt,
      };
    }
    if (
      id === 'express_transport_belt' ||
      id === 'express_underground_belt' ||
      id === 'express_splitter'
    ) {
      return {
        beltToolId: 'express_transport_belt',
        undergroundToolId: 'express_underground_belt',
        maxCenterSpan: CAPYTORIO_UNDERGROUND_BELT_MAX_SPAN.express_underground_belt,
      };
    }
    if (id === 'fast_transport_belt' || id === 'fast_underground_belt' || id === 'fast_splitter') {
      return {
        beltToolId: 'fast_transport_belt',
        undergroundToolId: 'fast_underground_belt',
        maxCenterSpan: CAPYTORIO_UNDERGROUND_BELT_MAX_SPAN.fast_underground_belt,
      };
    }
    if (id === 'transport_belt' || id === 'underground_belt' || id === 'splitter' || id === 'belt') {
      return {
        beltToolId: 'transport_belt',
        undergroundToolId: 'underground_belt',
        maxCenterSpan: CAPYTORIO_UNDERGROUND_BELT_MAX_SPAN.underground_belt,
      };
    }
    return null;
  };

  if (tierMode !== 'auto') {
    const explicit = fromId(tierMode);
    if (explicit) return explicit;
  }

  const hinted = fromId(hintToolId);
  if (hinted) return hinted;

  for (let i = 0; i < BELT_TIERS_DESC.length; i++) {
    const tid = BELT_TIERS_DESC[i];
    if (engine.getPocketItemCount(tid) > 0) {
      return fromId(tid)!;
    }
  }

  return fromId('transport_belt')!;
}

function coordKey(gx: number, gz: number): string {
  return `${gx},${gz}`;
}

function getLabelForMachine(m: BeltPlannerMachineView): string {
  const meta = getCapytorioItemMeta((m.variantItemId ?? m.type) as CapytorioItemId);
  return meta?.shortName ?? meta?.name ?? m.type;
}

/**
 * Smart endpoint snapping for Start / End clicks:
 * - Existing belt / tunnel / splitter -> anchor directly at tile & adopt tier/heading
 * - Mining drill -> snap to drill's front eject drop tile
 * - Furnace / Assembler / Lab / Chest / Boiler -> prefer existing adjacent inserter drop/pickup tile,
 *   else pick the cleanest open perimeter tile closest to `counterpart`
 * - Open ground tile -> anchor directly at `(gx, gz)`
 */
export function resolveBeltEndpointSnap(
  engine: BeltPlannerEngineView,
  gx: number,
  gz: number,
  role: 'start' | 'end',
  counterpart?: { gx: number; gz: number } | null
): BeltEndpointSnap {
  const rx = Math.round(gx);
  const rz = Math.round(gz);
  const m = engine.getMachineAt(rx, rz);

  if (!m) {
    return {
      gx: rx,
      gz: rz,
      dir: null,
      sourceKind: 'tile',
      label: `Tile (${rx}, ${rz})`,
    };
  }

  if (isBeltNetworkTransportMachine(m)) {
    return {
      gx: rx,
      gz: rz,
      dir: m.dir,
      sourceKind: 'belt',
      sourceMachineId: m.id,
      tierToolId: m.variantItemId,
      label: `${getLabelForMachine(m)} (${rx}, ${rz})`,
    };
  }

  if (m.type === 'drill') {
    const fp = engine.getMachineFootprint(m);
    computeMachineFrontEjectTileInto(
      m.gx,
      m.gz,
      fp.width,
      fp.height,
      m.dir,
      _ejectScratch,
      Boolean(m.flipped)
    );
    const dropMachine = engine.getMachineAt(_ejectScratch.targetGx, _ejectScratch.targetGz);
    return {
      gx: _ejectScratch.targetGx,
      gz: _ejectScratch.targetGz,
      dir: dropMachine && isBeltNetworkTransportMachine(dropMachine) ? dropMachine.dir : m.dir,
      sourceKind: 'machine',
      sourceMachineId: m.id,
      tierToolId: dropMachine?.variantItemId,
      label: `${getLabelForMachine(m)} drop`,
    };
  }

  if (m.type === 'inserter') {
    const reach = getCapytorioInserterReach(m.variantItemId);
    const targetGx =
      role === 'start'
        ? m.gx + CAPYTORIO_DIR_DX[m.dir] * reach
        : m.gx - CAPYTORIO_DIR_DX[m.dir] * reach;
    const targetGz =
      role === 'start'
        ? m.gz + CAPYTORIO_DIR_DZ[m.dir] * reach
        : m.gz - CAPYTORIO_DIR_DZ[m.dir] * reach;
    return {
      gx: targetGx,
      gz: targetGz,
      dir: null,
      sourceKind: 'machine',
      sourceMachineId: m.id,
      label: `${getLabelForMachine(m)} ${role === 'start' ? 'drop' : 'pickup'}`,
    };
  }

  if (isLogisticsRoleMachine(m)) {
    const fp = engine.getMachineFootprint(m);
    const refX = counterpart ? counterpart.gx : m.gx + fp.width * 0.5;
    const refZ = counterpart ? counterpart.gz : m.gz + fp.height * 0.5;

    // 1. Prefer an existing adjacent inserter already wired to this machine in the right direction
    let bestInserterTile: { gx: number; gz: number; dist: number; tierToolId?: CapytorioItemId } | null =
      null;
    for (const cand of engine.machines.values()) {
      if (cand.type !== 'inserter') continue;
      const reach = getCapytorioInserterReach(cand.variantItemId);
      const pickGx = cand.gx - CAPYTORIO_DIR_DX[cand.dir] * reach;
      const pickGz = cand.gz - CAPYTORIO_DIR_DZ[cand.dir] * reach;
      const dropGx = cand.gx + CAPYTORIO_DIR_DX[cand.dir] * reach;
      const dropGz = cand.gz + CAPYTORIO_DIR_DZ[cand.dir] * reach;

      if (role === 'start') {
        const picked = engine.getMachineAt(pickGx, pickGz);
        if (picked && picked.id === m.id) {
          const dist = Math.abs(dropGx - refX) + Math.abs(dropGz - refZ);
          const atDrop = engine.getMachineAt(dropGx, dropGz);
          if (!bestInserterTile || dist < bestInserterTile.dist) {
            bestInserterTile = {
              gx: dropGx,
              gz: dropGz,
              dist,
              tierToolId: atDrop && isBeltNetworkTransportMachine(atDrop) ? atDrop.variantItemId : undefined,
            };
          }
        }
      } else {
        const dropped = engine.getMachineAt(dropGx, dropGz);
        if (dropped && dropped.id === m.id) {
          const dist = Math.abs(pickGx - refX) + Math.abs(pickGz - refZ);
          const atPick = engine.getMachineAt(pickGx, pickGz);
          if (!bestInserterTile || dist < bestInserterTile.dist) {
            bestInserterTile = {
              gx: pickGx,
              gz: pickGz,
              dist,
              tierToolId: atPick && isBeltNetworkTransportMachine(atPick) ? atPick.variantItemId : undefined,
            };
          }
        }
      }
    }

    if (bestInserterTile) {
      return {
        gx: bestInserterTile.gx,
        gz: bestInserterTile.gz,
        dir: null,
        sourceKind: 'machine',
        sourceMachineId: m.id,
        tierToolId: bestInserterTile.tierToolId,
        label: `${getLabelForMachine(m)} ${role === 'start' ? 'output' : 'input'}`,
      };
    }

    // 2. Otherwise pick the cleanest open perimeter tile (1 tile out, or 2 tiles out leaving room for an inserter)
    let bestPerim: { gx: number; gz: number; score: number } | null = null;
    const minX = m.gx - 1;
    const maxX = m.gx + fp.width;
    const minZ = m.gz - 1;
    const maxZ = m.gz + fp.height;

    for (let x = minX; x <= maxX; x++) {
      for (let z = minZ; z <= maxZ; z++) {
        // Strictly on the orthogonal perimeter (no diagonal corners)
        const onTopOrBot = (z === minZ || z === maxZ) && x >= m.gx && x < m.gx + fp.width;
        const onLeftOrRight = (x === minX || x === maxX) && z >= m.gz && z < m.gz + fp.height;
        if (!onTopOrBot && !onLeftOrRight) continue;
        const occ = engine.getMachineAt(x, z);
        if (occ && !isBeltNetworkTransportMachine(occ)) continue;
        if (!occ && !engine.canFootprintFit(x, z, 1, 1)) continue;
        const dist = Math.abs(x - refX) + Math.abs(z - refZ);
        const beltBonus = occ && isBeltNetworkTransportMachine(occ) ? -0.5 : 0;
        const score = dist + beltBonus;
        if (!bestPerim || score < bestPerim.score) {
          bestPerim = { gx: x, gz: z, score };
        }
      }
    }

    if (bestPerim) {
      return {
        gx: bestPerim.gx,
        gz: bestPerim.gz,
        dir: null,
        sourceKind: 'machine',
        sourceMachineId: m.id,
        label: `${getLabelForMachine(m)} edge`,
      };
    }
  }

  return {
    gx: rx,
    gz: rz,
    dir: null,
    sourceKind: 'tile',
    label: `Tile (${rx}, ${rz})`,
  };
}

function findDirectedBeltChain(
  engine: BeltPlannerEngineView,
  fromM: BeltPlannerMachineView,
  toM: BeltPlannerMachineView,
  maxHops: number
): BeltPlannerMachineView[] {
  const parent = new Map<number, number | null>();
  const machineById = new Map<number, BeltPlannerMachineView>();
  const depth = new Map<number, number>();
  const queue: BeltPlannerMachineView[] = [fromM];
  parent.set(fromM.id, null);
  machineById.set(fromM.id, fromM);
  depth.set(fromM.id, 0);

  const downScratch: BeltPlannerMachineView[] = [];

  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    const curDepth = depth.get(cur.id) ?? 0;
    if (cur.id === toM.id) break;
    if (curDepth >= maxHops) continue;

    // Strictly follow directed downstream belt/tunnel connections (L-1: never hop onto adjacent parallel bus lanes)
    collectDownstreamBeltNeighbors(engine, cur, downScratch);
    for (let i = 0; i < downScratch.length; i++) {
      const nb = downScratch[i];
      if (nb.type === 'splitter') continue; // Never silently destroy splitters during section replacement
      if (parent.has(nb.id)) continue;
      parent.set(nb.id, cur.id);
      machineById.set(nb.id, nb);
      depth.set(nb.id, curDepth + 1);
      queue.push(nb);
    }
  }

  if (!parent.has(toM.id)) return [];

  const chain: BeltPlannerMachineView[] = [];
  let curId: number | null = toM.id;
  while (curId !== null) {
    const m = machineById.get(curId);
    if (m) chain.push(m);
    curId = parent.get(curId) ?? null;
  }
  chain.reverse();
  return chain;
}

/**
 * Finds the shortest connected existing belt/tunnel chain between two belt anchors (if any),
 * so `replaceExisting` mode can treat only that connected chain as replaceable without ever
 * crossing onto neighboring parallel bus lanes (L-1).
 */
function findExistingBeltChainBetween(
  engine: BeltPlannerEngineView,
  startGx: number,
  startGz: number,
  endGx: number,
  endGz: number,
  maxHops: number = 96
): BeltPlannerMachineView[] {
  const startM = engine.getMachineAt(startGx, startGz);
  const endM = engine.getMachineAt(endGx, endGz);
  if (
    !startM ||
    !endM ||
    (startM.type !== 'belt' && startM.type !== 'tunnel') ||
    (endM.type !== 'belt' && endM.type !== 'tunnel') ||
    startM.id === endM.id
  ) {
    return [];
  }

  const forward = findDirectedBeltChain(engine, startM, endM, maxHops);
  if (forward.length > 0) return forward;
  return findDirectedBeltChain(engine, endM, startM, maxHops);
}

function countTurnsInMachineChain(chain: readonly BeltPlannerMachineView[]): number {
  let turns = 0;
  for (let i = 1; i < chain.length; i++) {
    if (chain[i].dir !== chain[i - 1].dir) turns++;
  }
  return turns;
}

function countTurnsInPlannedPieces(pieces: readonly BeltPlannedPiece[]): number {
  let turns = 0;
  for (let i = 1; i < pieces.length; i++) {
    if (pieces[i].dir !== pieces[i - 1].dir) turns++;
  }
  return turns;
}

/**
 * Compact binary min-heap for deterministic typed-array A* pathfinding.
 */
class AStarMinHeap {
  private readonly nodes: number[] = [];
  private readonly scores: number[] = [];

  public get size(): number {
    return this.nodes.length;
  }

  public push(nodeIdx: number, fScore: number): void {
    let i = this.nodes.length;
    this.nodes.push(nodeIdx);
    this.scores.push(fScore);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.scores[p] <= fScore) break;
      this.nodes[i] = this.nodes[p];
      this.scores[i] = this.scores[p];
      i = p;
    }
    this.nodes[i] = nodeIdx;
    this.scores[i] = fScore;
  }

  public reset(): void {
    this.nodes.length = 0;
    this.scores.length = 0;
  }

  public pop(): number {
    const top = this.nodes[0];
    const lastNode = this.nodes.pop()!;
    const lastScore = this.scores.pop()!;
    const len = this.nodes.length;
    if (len > 0) {
      let i = 0;
      while (true) {
        const left = (i << 1) + 1;
        const right = left + 1;
        let smallest = i;
        let smallestScore = lastScore;
        if (left < len && this.scores[left] < smallestScore) {
          smallest = left;
          smallestScore = this.scores[left];
        }
        if (right < len && this.scores[right] < smallestScore) {
          smallest = right;
        }
        if (smallest === i) break;
        this.nodes[i] = this.nodes[smallest];
        this.scores[i] = this.scores[smallest];
        i = smallest;
      }
      this.nodes[i] = lastNode;
      this.scores[i] = lastScore;
    }
    return top;
  }
}

// Reusable module-scoped scratch buffers for zero-allocation hover A* route planning (L-11)
let _scratchTileStatus = new Int8Array(0);
let _scratchParallelX = new Int8Array(0);
let _scratchParallelZ = new Int8Array(0);
let _scratchBestG = new Float64Array(0);
let _scratchClosed = new Uint8Array(0);
let _scratchParentState = new Int32Array(0);
let _scratchParentEdgeSpan = new Int8Array(0);
const _scratchAStarHeap = new AStarMinHeap();
const _scratchReplaceableIds = new Set<number>();
const _scratchForeignEjectorTiles = new Set<number>();

function packPlannerTileKey(gx: number, gz: number): number {
  return (gx + 32768) * 65536 + (gz + 32768);
}

function ensurePlannerCellBuffers(cellCount: number): void {
  if (_scratchTileStatus.length < cellCount) {
    const cap = Math.max(cellCount, 4096);
    _scratchTileStatus = new Int8Array(cap);
    _scratchParallelX = new Int8Array(cap);
    _scratchParallelZ = new Int8Array(cap);
  } else {
    _scratchTileStatus.fill(0, 0, cellCount);
    _scratchParallelX.fill(0, 0, cellCount);
    _scratchParallelZ.fill(0, 0, cellCount);
  }
}

function ensurePlannerStateBuffers(stateCount: number): void {
  if (_scratchBestG.length < stateCount) {
    const cap = Math.max(stateCount, 16384);
    _scratchBestG = new Float64Array(cap);
    _scratchClosed = new Uint8Array(cap);
    _scratchParentState = new Int32Array(cap);
    _scratchParentEdgeSpan = new Int8Array(cap);
  }
  _scratchBestG.fill(Infinity, 0, stateCount);
  _scratchClosed.fill(0, 0, stateCount);
  _scratchParentState.fill(-1, 0, stateCount);
  _scratchParentEdgeSpan.fill(0, 0, stateCount);
}

export interface PlanBeltRouteOptions {
  tierMode?: BeltPlannerTierMode;
  replaceExisting?: boolean;
  forceGhost?: boolean;
  elbowBias?: BeltPlannerElbowBias;
  locked?: boolean;
  allowTunnels?: boolean;
  extraReplaceableIds?: ReadonlySet<number>;
  extraBlockedTiles?: ReadonlySet<string>;
  targetItemId?: CapytorioItemId | null;
  maxExpansions?: number;
}

/**
 * Computes an optimal, bus-friendly belt route (with automatic tier-matched underground
 * belt obstacle jumping, contamination guards, and optional existing-belt replacement).
 */
export function planBeltRoute(
  engine: BeltPlannerEngineView,
  startSnap: BeltEndpointSnap,
  endSnap: BeltEndpointSnap,
  options: PlanBeltRouteOptions = {}
): BeltRoutePreview {
  const tierSpec = resolveBeltTierSpec(
    options.tierMode ?? 'auto',
    engine,
    startSnap.tierToolId ?? endSnap.tierToolId
  );
  const replaceExisting = options.replaceExisting ?? true;
  const forceGhost = options.forceGhost ?? false;
  const elbowBias = options.elbowBias ?? 'auto';
  const allowTunnels = options.allowTunnels ?? true;
  const locked = options.locked ?? false;
  const maxExpansions = options.maxExpansions ?? 24000;

  const startGx = Math.round(startSnap.gx);
  const startGz = Math.round(startSnap.gz);
  const endGx = Math.round(endSnap.gx);
  const endGz = Math.round(endSnap.gz);

  const emptyFailure = (reason: string): BeltRoutePreview => ({
    kind: 'route',
    valid: false,
    reason,
    locked,
    startSnap,
    endSnap,
    tierToolId: tierSpec.beltToolId,
    undergroundToolId: tierSpec.undergroundToolId,
    replaceExisting,
    forceGhost,
    pieces: [],
    removeMachineIds: [],
    removeTiles: [],
    requiredBelts: 0,
    requiredUndergrounds: 0,
    refundedBelts: 0,
    refundedUndergrounds: 0,
    netBelts: 0,
    netUndergrounds: 0,
    missingBelts: 0,
    missingUndergrounds: 0,
    affordable: false,
    isGhostPlan: forceGhost,
    savingsTiles: 0,
    savingsTurns: 0,
    fixedBrokenCount: 0,
    targetItemId: options.targetItemId ?? null,
  });

  if (startGx === endGx && startGz === endGz) {
    return emptyFailure('Start and End are the same tile');
  }

  const manhattan = Math.abs(endGx - startGx) + Math.abs(endGz - startGz);
  if (manhattan > 120) {
    return emptyFailure('Route exceeds 120-tile planner range');
  }

  // Determine existing belt chain that can be replaced (reusing module-scoped Set, L-11)
  const replaceableIds = _scratchReplaceableIds;
  replaceableIds.clear();
  if (options.extraReplaceableIds) {
    for (const id of options.extraReplaceableIds) {
      replaceableIds.add(id);
    }
  }
  const existingChain = replaceExisting
    ? findExistingBeltChainBetween(engine, startGx, startGz, endGx, endGz)
    : [];
  for (let i = 0; i < existingChain.length; i++) {
    replaceableIds.add(existingChain[i].id);
  }

  // Also allow replacing a belt directly on start or end if replaceExisting is on
  const startExisting = engine.getMachineAt(startGx, startGz);
  if (
    replaceExisting &&
    startExisting &&
    (startExisting.type === 'belt' || startExisting.type === 'tunnel')
  ) {
    replaceableIds.add(startExisting.id);
  }
  const endExisting = engine.getMachineAt(endGx, endGz);
  if (
    replaceExisting &&
    endExisting &&
    (endExisting.type === 'belt' || endExisting.type === 'tunnel')
  ) {
    replaceableIds.add(endExisting.id);
  }

  // Bounding search grid with generous margin for clean detours
  const margin = Math.min(28, Math.max(12, Math.ceil(manhattan * 0.45)));
  const minX = Math.min(startGx, endGx) - margin;
  const maxX = Math.max(startGx, endGx) + margin;
  const minZ = Math.min(startGz, endGz) - margin;
  const maxZ = Math.max(startGz, endGz) + margin;
  const width = maxX - minX + 1;
  const height = maxZ - minZ + 1;
  const cellCount = width * height;

  // Build foreign-ejector hazard set using packed numeric keys (zero string allocs, L-11)
  const foreignEjectorTiles = _scratchForeignEjectorTiles;
  foreignEjectorTiles.clear();
  const targetItem = options.targetItemId ?? null;
  for (const m of engine.machines.values()) {
    if (replaceableIds.has(m.id)) continue;
    if (m.gx < minX - 3 || m.gx > maxX + 3 || m.gz < minZ - 3 || m.gz > maxZ + 3) continue;

    if (m.type === 'belt' || (m.type === 'tunnel' && engine.getTunnelRole(m) === 'output')) {
      const fx = m.gx + CAPYTORIO_DIR_DX[m.dir];
      const fz = m.gz + CAPYTORIO_DIR_DZ[m.dir];
      if ((fx === startGx && fz === startGz) || (fx === endGx && fz === endGz)) continue;
      if (!engine.getMachineAt(fx, fz)) {
        const sameItem =
          targetItem !== null &&
          m.beltItems.length > 0 &&
          m.beltItems.every((bi) => bi.item === targetItem);
        if (!sameItem) {
          foreignEjectorTiles.add(packPlannerTileKey(fx, fz));
        }
      }
    } else if (m.type === 'splitter') {
      computeSplitterPortsInto(m.gx, m.gz, m.dir, _splitterScratch);
      const lox = _splitterScratch.leftOutGx;
      const loz = _splitterScratch.leftOutGz;
      if (!((lox === startGx && loz === startGz) || (lox === endGx && loz === endGz))) {
        if (!engine.getMachineAt(lox, loz)) {
          foreignEjectorTiles.add(packPlannerTileKey(lox, loz));
        }
      }
      const rox = _splitterScratch.rightOutGx;
      const roz = _splitterScratch.rightOutGz;
      if (!((rox === startGx && roz === startGz) || (rox === endGx && roz === endGz))) {
        if (!engine.getMachineAt(rox, roz)) {
          foreignEjectorTiles.add(packPlannerTileKey(rox, roz));
        }
      }
    }
  }

  // Precompute tile passability and parallel-bus bonus mask (reusable scratch typed arrays, L-11)
  // 0 = blocked, 1 = clear surface, 2 = foreign-ejector (avoid on surface, jumpable via tunnel)
  ensurePlannerCellBuffers(cellCount);
  const tileStatus = _scratchTileStatus;
  const parallelBonusX = _scratchParallelX;
  const parallelBonusZ = _scratchParallelZ;
  const extraBlocked =
    options.extraBlockedTiles && options.extraBlockedTiles.size > 0
      ? options.extraBlockedTiles
      : null;

  for (let z = minZ; z <= maxZ; z++) {
    for (let x = minX; x <= maxX; x++) {
      const idx = (z - minZ) * width + (x - minX);
      if (extraBlocked && extraBlocked.has(coordKey(x, z))) {
        tileStatus[idx] = 0;
        continue;
      }
      const existing = engine.getMachineAt(x, z);
      const isEndpoint = (x === startGx && z === startGz) || (x === endGx && z === endGz);

      if (existing) {
        if (replaceableIds.has(existing.id)) {
          tileStatus[idx] = 1;
        } else if (isEndpoint && (existing.type === 'belt' || existing.type === 'tunnel')) {
          tileStatus[idx] = 1;
        } else {
          tileStatus[idx] = 0;
        }
      } else {
        if (!engine.canFootprintFit(x, z, 1, 1, replaceableIds)) {
          tileStatus[idx] = 0;
        } else if (!isEndpoint && foreignEjectorTiles.has(packPlannerTileKey(x, z))) {
          tileStatus[idx] = 2;
        } else {
          tileStatus[idx] = 1;
        }
      }

      if (tileStatus[idx] === 1) {
        // Check orthogonal neighbors for tidy parallel bus alignment
        const north = engine.getMachineAt(x, z - 1);
        const south = engine.getMachineAt(x, z + 1);
        if (
          (north && north.type === 'belt' && !replaceableIds.has(north.id) && (north.dir === 1 || north.dir === 3)) ||
          (south && south.type === 'belt' && !replaceableIds.has(south.id) && (south.dir === 1 || south.dir === 3))
        ) {
          parallelBonusX[idx] = 1;
        }
        const east = engine.getMachineAt(x + 1, z);
        const west = engine.getMachineAt(x - 1, z);
        if (
          (east && east.type === 'belt' && !replaceableIds.has(east.id) && (east.dir === 0 || east.dir === 2)) ||
          (west && west.type === 'belt' && !replaceableIds.has(west.id) && (west.dir === 0 || west.dir === 2))
        ) {
          parallelBonusZ[idx] = 1;
        }
      }
    }
  }

  const startCellIdx = (startGz - minZ) * width + (startGx - minX);
  const endCellIdx = (endGz - minZ) * width + (endGx - minX);
  if (tileStatus[startCellIdx] === 0) {
    return emptyFailure('Start tile is blocked');
  }
  if (tileStatus[endCellIdx] === 0) {
    return emptyFailure('End tile is blocked');
  }

  // Helper: delegate collinear same-direction underground belt safety to shared predicate (L-7)
  const searchBounds = { minX, maxX, minZ, maxZ };
  const isObstacleAt = (mx: number, mz: number): boolean =>
    tileStatus[(mz - minZ) * width + (mx - minX)] !== 1;
  const getRole = (m: BeltPlannerMachineView) => engine.getTunnelRole(m);
  const getPartner = (m: BeltPlannerMachineView) => engine.getTunnelPartner(m);
  const isTunnelSpanSafe = (
    entryGx: number,
    entryGz: number,
    dir: CapytorioDirection,
    span: number
  ): boolean =>
    checkTunnelSpanSafe({
      getMachineAt: (gx, gz) => engine.getMachineAt(gx, gz),
      getTunnelRole: getRole,
      getTunnelPartner: getPartner,
      entryGx,
      entryGz,
      dir,
      span,
      undergroundToolId: tierSpec.undergroundToolId,
      maxCenterSpan: tierSpec.maxCenterSpan,
      replaceableIds,
      requireObstacle: true,
      isObstacleTile: isObstacleAt,
      bounds: searchBounds,
    });

  // Directional state space: `stateIdx = (cellIdx << 2) | dir` (reusable scratch buffers, L-11)
  const stateCount = cellCount * 4;
  ensurePlannerStateBuffers(stateCount);
  const bestG = _scratchBestG;
  const closed = _scratchClosed;
  const parentState = _scratchParentState;
  // parentEdgeKind: 0 = root, 1 = surface step, 2..15 = underground tunnel jump of `span = parentEdgeKind`
  const parentEdgeSpan = _scratchParentEdgeSpan;

  const heap = _scratchAStarHeap;
  heap.reset();
  // Admissible & consistent heuristic factor matching minimum per-tile stepCost (0.75) (L-16)
  const MIN_STEP_COST = 0.75;

  // Seed initial directions at start tile
  const dxTotal = endGx - startGx;
  const dzTotal = endGz - startGz;
  for (let d = 0 as CapytorioDirection; d < 4; d = (d + 1) as CapytorioDirection) {
    let initCost = 0;
    if (elbowBias === 'x' && (d === 0 || d === 2)) initCost += 1.6;
    if (elbowBias === 'z' && (d === 1 || d === 3)) initCost += 1.6;
    if (startSnap.dir !== null && d !== startSnap.dir) initCost += 0.35;
    // Slight preference for heading toward end
    if (CAPYTORIO_DIR_DX[d] * dxTotal + CAPYTORIO_DIR_DZ[d] * dzTotal < 0) initCost += 0.4;

    const sIdx = (startCellIdx << 2) | d;
    bestG[sIdx] = initCost;
    parentState[sIdx] = -1;
    parentEdgeSpan[sIdx] = 0;
    heap.push(sIdx, initCost + manhattan * MIN_STEP_COST);
  }

  let goalState = -1;
  let expansions = 0;
  const TURN_COST = 3.2;
  const TUNNEL_OVERHEAD = 4.2;

  while (heap.size > 0 && expansions < maxExpansions) {
    const curState = heap.pop();
    // Skip stale duplicate heap entries without charging maxExpansions (L-16)
    if (closed[curState]) continue;
    closed[curState] = 1;
    const curG = bestG[curState];
    const curCell = curState >> 2;
    const curDir = (curState & 3) as CapytorioDirection;

    if (curCell === endCellIdx) {
      goalState = curState;
      break;
    }

    expansions++;
    const curX = minX + (curCell % width);
    const curZ = minZ + Math.floor(curCell / width);
    const oppDir = oppositeCapytorioDir(curDir);
    const curCameFromTunnel = parentEdgeSpan[curState] >= 2;

    // Try 3 forward/turn directions (never 180-degree U-turn)
    for (let nextDir = 0 as CapytorioDirection; nextDir < 4; nextDir = (nextDir + 1) as CapytorioDirection) {
      if (nextDir === oppDir) continue;
      // After exiting an underground belt, enforce continuing straight 1 tile before turning (keeps tunnel exits tidy)
      if (curCameFromTunnel && nextDir !== curDir) continue;

      const stepDx = CAPYTORIO_DIR_DX[nextDir];
      const stepDz = CAPYTORIO_DIR_DZ[nextDir];
      const nx = curX + stepDx;
      const nz = curZ + stepDz;
      if (nx < minX || nx > maxX || nz < minZ || nz > maxZ) continue;

      const nCell = (nz - minZ) * width + (nx - minX);
      const isTurn = nextDir !== curDir;
      let turnPenalty = isTurn ? TURN_COST : 0;
      if (isTurn && elbowBias === 'x' && (nextDir === 0 || nextDir === 2)) turnPenalty += 0.25;
      if (isTurn && elbowBias === 'z' && (nextDir === 1 || nextDir === 3)) turnPenalty += 0.25;

      // Option A: Surface belt step
      if (tileStatus[nCell] === 1) {
        const parallelDiscount =
          (nextDir === 1 || nextDir === 3) && parallelBonusX[nCell]
            ? -0.12
            : (nextDir === 0 || nextDir === 2) && parallelBonusZ[nCell]
              ? -0.12
              : 0;
        const stepCost = Math.max(MIN_STEP_COST, 1.0 + turnPenalty + parallelDiscount);
        const ng = curG + stepCost;
        const nState = (nCell << 2) | nextDir;
        if (ng < bestG[nState]) {
          bestG[nState] = ng;
          parentState[nState] = curState;
          parentEdgeSpan[nState] = 1;
          const h = (Math.abs(endGx - nx) + Math.abs(endGz - nz)) * MIN_STEP_COST;
          heap.push(nState, ng + h);
        }
      } else if (
        allowTunnels &&
        !curCameFromTunnel &&
        tileStatus[curCell] === 1 &&
        (nextDir === curDir || curCell === startCellIdx)
      ) {
        // Option B: Underground belt jump starting on `curCell` (becomes input tunnel) and landing on `exitCell` (output tunnel).
        // L-4: Require straight approach (`nextDir === curDir`) unless starting at `startCellIdx`, so we never turn
        // directly into an underground entrance and accidentally side-load onto a single belt lane!
        for (let span = 2; span <= tierSpec.maxCenterSpan; span++) {
          const ex = curX + stepDx * span;
          const ez = curZ + stepDz * span;
          if (ex < minX || ex > maxX || ez < minZ || ez > maxZ) break;
          const eCell = (ez - minZ) * width + (ex - minX);
          if (tileStatus[eCell] !== 1) continue;
          if (!isTunnelSpanSafe(curX, curZ, nextDir, span)) continue;

          const ng = curG + span + TUNNEL_OVERHEAD + turnPenalty;
          const eState = (eCell << 2) | nextDir;
          if (ng < bestG[eState]) {
            bestG[eState] = ng;
            parentState[eState] = curState;
            parentEdgeSpan[eState] = span;
            const h = (Math.abs(endGx - ex) + Math.abs(endGz - ez)) * MIN_STEP_COST;
            heap.push(eState, ng + h);
          }
          // Shortest clean landing span is almost always optimal; keep searching only if next tile is blocked
          break;
        }
      }
    }
  }

  if (goalState === -1) {
    return emptyFailure('No valid path found between Start and End');
  }

  // Reconstruct path from `goalState` back to `startCellIdx`
  const chainStates: Array<{ gx: number; gz: number; dir: CapytorioDirection; edgeSpan: number }> = [];
  let cursor = goalState;
  while (cursor !== -1) {
    const cell = cursor >> 2;
    const dir = (cursor & 3) as CapytorioDirection;
    const x = minX + (cell % width);
    const z = minZ + Math.floor(cell / width);
    chainStates.push({ gx: x, gz: z, dir, edgeSpan: parentEdgeSpan[cursor] });
    cursor = parentState[cursor];
  }
  chainStates.reverse();

  // Convert reconstructed nodes into `BeltPlannedPiece[]`
  // Each belt's facing `dir` should point toward the NEXT node in the path!
  const pieces: BeltPlannedPiece[] = [];
  for (let i = 0; i < chainStates.length; i++) {
    const node = chainStates[i];
    const next = i + 1 < chainStates.length ? chainStates[i + 1] : null;
    const prevEdgeIsTunnel = node.edgeSpan >= 2;
    const nextEdgeIsTunnel = Boolean(next && next.edgeSpan >= 2);

    // Direction of tile i:
    // - If tile i starts a tunnel jump to `next`, it faces `next.dir` (entry hood)
    // - If tile i lands from a tunnel jump (`prevEdgeIsTunnel`), it faces `node.dir` (exit hood)
    // - Otherwise, if `next` exists, it faces toward `next` (`next.dir`), else keeps arrival `node.dir` (or endSnap.dir if valid)
    let pieceDir: CapytorioDirection = next ? next.dir : node.dir;
    if (prevEdgeIsTunnel) {
      pieceDir = node.dir;
    } else if (!next && endSnap.dir !== null && endSnap.dir !== oppositeCapytorioDir(node.dir)) {
      pieceDir = endSnap.dir;
    }

    if (nextEdgeIsTunnel) {
      pieces.push({
        gx: node.gx,
        gz: node.gz,
        toolId: tierSpec.undergroundToolId,
        dir: next!.dir,
        isTunnel: true,
        tunnelRole: 'input',
      });
    } else if (prevEdgeIsTunnel) {
      pieces.push({
        gx: node.gx,
        gz: node.gz,
        toolId: tierSpec.undergroundToolId,
        dir: node.dir,
        isTunnel: true,
        tunnelRole: 'output',
      });
    } else {
      pieces.push({
        gx: node.gx,
        gz: node.gz,
        toolId: tierSpec.beltToolId,
        dir: pieceDir,
        isTunnel: false,
      });
    }
  }

  // Compute superseded machines to remove & exact refunds / net stock / savings
  const plannedTileMap = new Map<string, BeltPlannedPiece>();
  for (let i = 0; i < pieces.length; i++) {
    plannedTileMap.set(coordKey(pieces[i].gx, pieces[i].gz), pieces[i]);
  }

  const removeMachinesMap = new Map<number, BeltPlannerMachineView>();
  if (replaceExisting) {
    // 1. Any machine in `existingChain` that is either NOT at its exact same tool+dir in the new plan,
    //    or is no longer on the new path at all, gets removed & refunded!
    for (let i = 0; i < existingChain.length; i++) {
      const oldM = existingChain[i];
      const plannedAtOld = plannedTileMap.get(coordKey(oldM.gx, oldM.gz));
      const oldTool = (oldM.variantItemId ?? (oldM.type === 'tunnel' ? 'underground_belt' : 'transport_belt')) as CapytorioItemId;
      if (!plannedAtOld || plannedAtOld.toolId !== oldTool || plannedAtOld.dir !== oldM.dir) {
        removeMachinesMap.set(oldM.id, oldM);
      }
    }
    // 2. Also check any replaceable machine sitting under a planned tile
    for (let i = 0; i < pieces.length; i++) {
      const p = pieces[i];
      const occ = engine.getMachineAt(p.gx, p.gz);
      if (!occ || !replaceableIds.has(occ.id)) continue;
      const oldTool = (occ.variantItemId ?? (occ.type === 'tunnel' ? 'underground_belt' : 'transport_belt')) as CapytorioItemId;
      if (oldTool !== p.toolId || occ.dir !== p.dir) {
        removeMachinesMap.set(occ.id, occ);
      }
    }
  }

  const removeMachineIds: number[] = [];
  const removeTiles: Array<{ machineId: number; gx: number; gz: number }> = [];
  let refundedBelts = 0;
  let refundedUndergrounds = 0;
  let fixedBrokenCount = 0;

  for (const rm of removeMachinesMap.values()) {
    removeMachineIds.push(rm.id);
    removeTiles.push({ machineId: rm.id, gx: rm.gx, gz: rm.gz });
    if (isBeltMachineLocallyBroken(engine, rm)) fixedBrokenCount++;
    const oldTool = (rm.variantItemId ?? (rm.type === 'tunnel' ? 'underground_belt' : 'transport_belt')) as CapytorioItemId;
    if (oldTool === tierSpec.beltToolId) refundedBelts++;
    else if (oldTool === tierSpec.undergroundToolId) refundedUndergrounds++;
  }

  // Count required new placements (skipping pieces that already match an unremoved existing machine)
  let requiredBelts = 0;
  let requiredUndergrounds = 0;
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    const occ = engine.getMachineAt(p.gx, p.gz);
    if (occ && !removeMachinesMap.has(occ.id)) {
      const oldTool = (occ.variantItemId ?? (occ.type === 'tunnel' ? 'underground_belt' : 'transport_belt')) as CapytorioItemId;
      if (oldTool === p.toolId && occ.dir === p.dir) continue;
    }
    if (p.isTunnel) requiredUndergrounds++;
    else requiredBelts++;
  }

  const netBelts = requiredBelts - refundedBelts;
  const netUndergrounds = requiredUndergrounds - refundedUndergrounds;

  const availBelts = engine.freeBuildMode
    ? Infinity
    : engine.getPocketItemCount(tierSpec.beltToolId) + refundedBelts;
  const availUndergrounds = engine.freeBuildMode
    ? Infinity
    : engine.getPocketItemCount(tierSpec.undergroundToolId) + refundedUndergrounds;

  const missingBelts = Math.max(0, requiredBelts - availBelts);
  const missingUndergrounds = Math.max(0, requiredUndergrounds - availUndergrounds);
  const affordable = missingBelts === 0 && missingUndergrounds === 0;
  const isGhostPlan = forceGhost || !affordable;

  const oldTurns = existingChain.length > 1 ? countTurnsInMachineChain(existingChain) : 0;
  const newTurns = countTurnsInPlannedPieces(pieces);
  const savingsTiles =
    existingChain.length > 0 ? Math.max(0, existingChain.length - pieces.length) : 0;
  const savingsTurns = existingChain.length > 0 ? Math.max(0, oldTurns - newTurns) : 0;

  return {
    kind: 'route',
    valid: true,
    locked,
    startSnap,
    endSnap,
    tierToolId: tierSpec.beltToolId,
    undergroundToolId: tierSpec.undergroundToolId,
    replaceExisting,
    forceGhost,
    pieces,
    removeMachineIds,
    removeTiles,
    requiredBelts,
    requiredUndergrounds,
    refundedBelts,
    refundedUndergrounds,
    netBelts,
    netUndergrounds,
    missingBelts,
    missingUndergrounds,
    affordable,
    isGhostPlan,
    savingsTiles,
    savingsTurns,
    fixedBrokenCount,
    targetItemId: options.targetItemId ?? null,
  };
}

/**
 * Analyzes an inspected belt network and generates optional suggested optimal ghosts
 * for any winding/spaghetti or broken linear belt sections between stable anchors
 * (machine endpoints, junctions, or splitters), never moving splitters or machines.
 */
export function suggestOptimalBeltNetworkGhosts(
  engine: BeltPlannerEngineView,
  highlight: BeltNetworkHighlightState,
  options: {
    tierMode?: BeltPlannerTierMode;
    forceGhost?: boolean;
  } = {}
): BeltRoutePreview | null {
  if (!highlight.active || highlight.beltMachineIds.length < 3) {
    return null;
  }

  // Gather all belt/tunnel machines in the highlighted network
  const networkSet = new Set<number>(highlight.beltMachineIds);
  const beltMachines = new Map<number, BeltPlannerMachineView>();
  for (const m of engine.machines.values()) {
    if (networkSet.has(m.id) && (m.type === 'belt' || m.type === 'tunnel')) {
      beltMachines.set(m.id, m);
    }
  }
  if (beltMachines.size < 3) return null;

  // Mark tiles touched by inserters or drill drops as pinned anchors so we never delete machine feeders
  const pinnedMachineIds = new Set<number>();
  const tileToBeltId = new Map<string, number>();
  for (const bm of beltMachines.values()) {
    tileToBeltId.set(coordKey(bm.gx, bm.gz), bm.id);
  }

  for (const m of engine.machines.values()) {
    if (m.type === 'drill') {
      const fp = engine.getMachineFootprint(m);
      computeMachineFrontEjectTileInto(
        m.gx,
        m.gz,
        fp.width,
        fp.height,
        m.dir,
        _ejectScratch,
        Boolean(m.flipped)
      );
      const bid = tileToBeltId.get(coordKey(_ejectScratch.targetGx, _ejectScratch.targetGz));
      if (bid !== undefined) pinnedMachineIds.add(bid);
    } else if (m.type === 'inserter') {
      const reach = getCapytorioInserterReach(m.variantItemId);
      const pickBid = tileToBeltId.get(
        coordKey(m.gx - CAPYTORIO_DIR_DX[m.dir] * reach, m.gz - CAPYTORIO_DIR_DZ[m.dir] * reach)
      );
      const dropBid = tileToBeltId.get(
        coordKey(m.gx + CAPYTORIO_DIR_DX[m.dir] * reach, m.gz + CAPYTORIO_DIR_DZ[m.dir] * reach)
      );
      if (pickBid !== undefined) pinnedMachineIds.add(pickBid);
      if (dropBid !== undefined) pinnedMachineIds.add(dropBid);
    } else if (m.type === 'splitter') {
      const occ: Array<{ gx: number; gz: number }> = [];
      getBeltMachineOccupiedTiles(m, occ);
      for (let i = 0; i < occ.length; i++) {
        for (let d = 0 as CapytorioDirection; d < 4; d = (d + 1) as CapytorioDirection) {
          const bid = tileToBeltId.get(
            coordKey(occ[i].gx + CAPYTORIO_DIR_DX[d], occ[i].gz + CAPYTORIO_DIR_DZ[d])
          );
          if (bid !== undefined) pinnedMachineIds.add(bid);
        }
      }
    }
  }

  // Build adjacency within the network (both directed + orthogonal belt neighbors to capture broken middle tiles)
  const inDeg = new Map<number, number>();
  const outDeg = new Map<number, number>();
  const adj = new Map<number, number[]>();
  const downScratch: BeltPlannerMachineView[] = [];
  const upScratch: BeltPlannerMachineView[] = [];

  for (const bm of beltMachines.values()) {
    collectDownstreamBeltNeighbors(engine, bm, downScratch);
    collectUpstreamBeltNeighbors(engine, bm, upScratch);
    const downs = downScratch.filter((n) => beltMachines.has(n.id));
    const ups = upScratch.filter((n) => beltMachines.has(n.id));
    outDeg.set(bm.id, downs.length);
    inDeg.set(bm.id, ups.length);

    const neighbors = new Set<number>();
    for (let i = 0; i < downs.length; i++) neighbors.add(downs[i].id);
    for (let i = 0; i < ups.length; i++) neighbors.add(ups[i].id);
    // Include orthogonally touching broken belts
    if (isBeltMachineLocallyBroken(engine, bm)) {
      for (let d = 0 as CapytorioDirection; d < 4; d = (d + 1) as CapytorioDirection) {
        const nb = engine.getMachineAt(
          bm.gx + CAPYTORIO_DIR_DX[d],
          bm.gz + CAPYTORIO_DIR_DZ[d]
        );
        if (nb && beltMachines.has(nb.id)) neighbors.add(nb.id);
      }
    }
    adj.set(bm.id, Array.from(neighbors));
  }

  // Nodes that are anchors (endpoints, junctions, or machine-feeder pinned tiles)
  const isAnchor = (id: number): boolean => {
    if (pinnedMachineIds.has(id)) return true;
    const iDeg = inDeg.get(id) ?? 0;
    const oDeg = outDeg.get(id) ?? 0;
    const degree = (adj.get(id) ?? []).length;
    return degree !== 2 || iDeg > 1 || oDeg > 1;
  };

  // Extract maximal non-branching chains between pairs of anchors
  const visitedEdge = new Set<string>();
  const chains: BeltPlannerMachineView[][] = [];

  for (const anchor of beltMachines.values()) {
    if (!isAnchor(anchor.id)) continue;
    const nbs = adj.get(anchor.id) ?? [];
    for (let i = 0; i < nbs.length; i++) {
      const nextId = nbs[i];
      const eKey = anchor.id < nextId ? `${anchor.id}-${nextId}` : `${nextId}-${anchor.id}`;
      if (visitedEdge.has(eKey)) continue;

      const chain: BeltPlannerMachineView[] = [anchor];
      let prevId = anchor.id;
      let curId = nextId;
      visitedEdge.add(eKey);

      while (true) {
        const curM = beltMachines.get(curId);
        if (!curM) break;
        chain.push(curM);
        if (isAnchor(curId)) break;
        const curNbs = adj.get(curId) ?? [];
        const forward = curNbs.find((nid) => nid !== prevId);
        if (forward === undefined) break;
        const stepKey = curId < forward ? `${curId}-${forward}` : `${forward}-${curId}`;
        if (visitedEdge.has(stepKey)) break;
        visitedEdge.add(stepKey);
        prevId = curId;
        curId = forward;
      }

      if (chain.length >= 3) {
        // Orient chain upstream -> downstream when possible
        const first = chain[0];
        const second = chain[1];
        collectDownstreamBeltNeighbors(engine, first, downScratch);
        if (!downScratch.some((d) => d.id === second.id)) {
          const last = chain[chain.length - 1];
          const prevLast = chain[chain.length - 2];
          collectDownstreamBeltNeighbors(engine, last, downScratch);
          if (downScratch.some((d) => d.id === prevLast.id)) {
            chain.reverse();
          }
        }
        chains.push(chain);
      }
    }
  }

  // Optimize each suboptimal or broken chain
  const mergedPieces: BeltPlannedPiece[] = [];
  const mergedRemoveIds = new Set<number>();
  const mergedRemoveTiles: Array<{ machineId: number; gx: number; gz: number }> = [];
  const usedPlannedTiles = new Set<string>();
  let totalSavingsTiles = 0;
  let totalSavingsTurns = 0;
  let totalFixedBroken = 0;
  let primaryStart: BeltEndpointSnap | null = null;
  let primaryEnd: BeltEndpointSnap | null = null;
  let primaryTierSpec: BeltTierSpec | null = null;

  for (let cIdx = 0; cIdx < chains.length; cIdx++) {
    const chain = chains[cIdx];
    const startM = chain[0];
    const endM = chain[chain.length - 1];
    const manhattan = Math.abs(endM.gx - startM.gx) + Math.abs(endM.gz - startM.gz) + 1;
    const oldTurns = countTurnsInMachineChain(chain);
    const hasBroken = chain.some((m) => isBeltMachineLocallyBroken(engine, m));

    // Skip already-optimal straight/single-elbow chains with zero broken belts
    if (!hasBroken && chain.length <= manhattan && oldTurns <= 1) {
      continue;
    }

    const replaceableIds = new Set<number>(chain.map((m) => m.id));
    const startSnap: BeltEndpointSnap = {
      gx: startM.gx,
      gz: startM.gz,
      dir: startM.dir,
      sourceKind: 'belt',
      sourceMachineId: startM.id,
      tierToolId: startM.variantItemId,
      label: `Start (${startM.gx}, ${startM.gz})`,
    };
    const endSnap: BeltEndpointSnap = {
      gx: endM.gx,
      gz: endM.gz,
      dir: endM.dir,
      sourceKind: 'belt',
      sourceMachineId: endM.id,
      tierToolId: endM.variantItemId,
      label: `End (${endM.gx}, ${endM.gz})`,
    };

    const route = planBeltRoute(engine, startSnap, endSnap, {
      tierMode: options.tierMode ?? 'auto',
      replaceExisting: true,
      forceGhost: options.forceGhost ?? false,
      extraReplaceableIds: replaceableIds,
      extraBlockedTiles: usedPlannedTiles,
      targetItemId: highlight.filterItemId ?? highlight.detectedItems[0] ?? null,
    });

    if (!route.valid) continue;

    const newTurns = countTurnsInPlannedPieces(route.pieces);
    const savedTiles = Math.max(0, chain.length - route.pieces.length);
    const savedTurns = Math.max(0, oldTurns - newTurns);
    const isMeaningfulImprovement =
      hasBroken ||
      savedTiles >= 2 ||
      (savedTurns >= 2 && route.pieces.length <= chain.length);

    if (!isMeaningfulImprovement) continue;

    if (!primaryStart) {
      primaryStart = startSnap;
      primaryEnd = endSnap;
      primaryTierSpec = resolveBeltTierSpec(
        options.tierMode ?? 'auto',
        engine,
        route.tierToolId
      );
    }

    for (let i = 0; i < route.pieces.length; i++) {
      const p = route.pieces[i];
      const key = coordKey(p.gx, p.gz);
      if (usedPlannedTiles.has(key)) continue;
      usedPlannedTiles.add(key);
      mergedPieces.push(p);
    }
    for (let i = 0; i < route.removeTiles.length; i++) {
      const rt = route.removeTiles[i];
      if (!mergedRemoveIds.has(rt.machineId)) {
        mergedRemoveIds.add(rt.machineId);
        mergedRemoveTiles.push(rt);
      }
    }

    totalSavingsTiles += savedTiles;
    totalSavingsTurns += savedTurns;
    totalFixedBroken += route.fixedBrokenCount > 0 ? route.fixedBrokenCount : hasBroken ? 1 : 0;
  }

  if (mergedPieces.length === 0 || !primaryTierSpec) {
    return null;
  }

  // Tally exact merged costs and refunds
  let requiredBelts = 0;
  let requiredUndergrounds = 0;
  let refundedBelts = 0;
  let refundedUndergrounds = 0;

  for (const rmId of mergedRemoveIds) {
    const rm = beltMachines.get(rmId);
    if (!rm) continue;
    const oldTool = (rm.variantItemId ?? (rm.type === 'tunnel' ? 'underground_belt' : 'transport_belt')) as CapytorioItemId;
    if (oldTool === primaryTierSpec.beltToolId) refundedBelts++;
    else if (oldTool === primaryTierSpec.undergroundToolId) refundedUndergrounds++;
  }

  for (let i = 0; i < mergedPieces.length; i++) {
    const p = mergedPieces[i];
    const occ = engine.getMachineAt(p.gx, p.gz);
    if (occ && !mergedRemoveIds.has(occ.id)) {
      const oldTool = (occ.variantItemId ?? (occ.type === 'tunnel' ? 'underground_belt' : 'transport_belt')) as CapytorioItemId;
      if (oldTool === p.toolId && occ.dir === p.dir) continue;
    }
    if (p.isTunnel) requiredUndergrounds++;
    else requiredBelts++;
  }

  const availBelts = engine.freeBuildMode
    ? Infinity
    : engine.getPocketItemCount(primaryTierSpec.beltToolId) + refundedBelts;
  const availUndergrounds = engine.freeBuildMode
    ? Infinity
    : engine.getPocketItemCount(primaryTierSpec.undergroundToolId) + refundedUndergrounds;

  const missingBelts = Math.max(0, requiredBelts - availBelts);
  const missingUndergrounds = Math.max(0, requiredUndergrounds - availUndergrounds);
  const affordable = missingBelts === 0 && missingUndergrounds === 0;
  const forceGhost = options.forceGhost ?? false;

  return {
    kind: 'optimize',
    valid: true,
    locked: true,
    startSnap: primaryStart,
    endSnap: primaryEnd,
    tierToolId: primaryTierSpec.beltToolId,
    undergroundToolId: primaryTierSpec.undergroundToolId,
    replaceExisting: true,
    forceGhost,
    pieces: mergedPieces,
    removeMachineIds: Array.from(mergedRemoveIds),
    removeTiles: mergedRemoveTiles,
    requiredBelts,
    requiredUndergrounds,
    refundedBelts,
    refundedUndergrounds,
    netBelts: requiredBelts - refundedBelts,
    netUndergrounds: requiredUndergrounds - refundedUndergrounds,
    missingBelts,
    missingUndergrounds,
    affordable,
    isGhostPlan: forceGhost || !affordable,
    savingsTiles: totalSavingsTiles,
    savingsTurns: totalSavingsTurns,
    fixedBrokenCount: totalFixedBroken,
    targetItemId: highlight.filterItemId ?? highlight.detectedItems[0] ?? null,
  };
}
