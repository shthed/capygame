/**
 * Pure TypeScript Belt Network Analyzer for Capytorio.
 *
 * Traces belt networks from any inspected belt / underground belt / splitter,
 * discovers carried items (with dual-lane filter support), expands optionally to
 * all belts across the map carrying the same item(s), classifies connected machines
 * into Producers (mines / suppliers), Intermediaries (smelters / assemblers), and
 * Consumers (labs / boilers / storage), and detects inline broken belt orientations.
 *
 * Zero Three.js dependencies — 100% unit-testable via node:test.
 */

import {
  RECIPE_BY_ID,
  CAPYTORIO_UNDERGROUND_BELT_MAX_SPAN,
  getCapytorioInserterReach,
  getCapytorioItemMeta,
  isCapytorioStorageChest,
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
import type {
  BeltNetworkHighlightState,
  BeltNetworkMachineRole,
  BeltNetworkRoleMachine,
  BeltNetworkScope,
  BeltNetworkTunnelLink,
  BeltPlannerEngineView,
  BeltPlannerMachineView,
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

function coordKey(gx: number, gz: number): string {
  return `${gx},${gz}`;
}

export function isBeltNetworkTransportMachine(m: BeltPlannerMachineView | undefined): boolean {
  return Boolean(m && (m.type === 'belt' || m.type === 'tunnel' || m.type === 'splitter'));
}

export function getBeltTierMaxTunnelSpan(variantItemId?: string): number {
  if (variantItemId === 'fast_underground_belt' || variantItemId === 'fast_transport_belt') {
    return CAPYTORIO_UNDERGROUND_BELT_MAX_SPAN.fast_underground_belt;
  }
  if (variantItemId === 'express_underground_belt' || variantItemId === 'express_transport_belt') {
    return CAPYTORIO_UNDERGROUND_BELT_MAX_SPAN.express_underground_belt;
  }
  if (variantItemId === 'turbo_underground_belt' || variantItemId === 'turbo_transport_belt') {
    return CAPYTORIO_UNDERGROUND_BELT_MAX_SPAN.turbo_underground_belt;
  }
  return CAPYTORIO_UNDERGROUND_BELT_MAX_SPAN.underground_belt;
}

export function isLogisticsRoleMachine(m: BeltPlannerMachineView | undefined): boolean {
  if (!m) return false;
  if (
    m.type === 'drill' ||
    m.type === 'furnace' ||
    m.type === 'assembler' ||
    m.type === 'lab' ||
    m.type === 'boiler' ||
    m.type === 'generator'
  ) {
    return true;
  }
  if (m.type === 'chest') {
    return isCapytorioStorageChest(m);
  }
  return false;
}

/**
 * Enumerates all grid tiles occupied by a belt/tunnel/splitter machine.
 */
export function getBeltMachineOccupiedTiles(
  m: BeltPlannerMachineView,
  out: Array<{ gx: number; gz: number }>
): void {
  out.length = 0;
  if (m.type === 'splitter') {
    computeSplitterPortsInto(m.gx, m.gz, m.dir, _splitterScratch);
    out.push({ gx: _splitterScratch.leftGx, gz: _splitterScratch.leftGz });
    out.push({ gx: _splitterScratch.rightGx, gz: _splitterScratch.rightGz });
    return;
  }
  out.push({ gx: m.gx, gz: m.gz });
}

/**
 * Returns downstream transport machines (`belt` / `tunnel` / `splitter`) that `m` directly feeds into.
 */
export function collectDownstreamBeltNeighbors(
  engine: BeltPlannerEngineView,
  m: BeltPlannerMachineView,
  out: BeltPlannerMachineView[]
): void {
  out.length = 0;
  if (m.type === 'belt') {
    const front = engine.getMachineAt(
      m.gx + CAPYTORIO_DIR_DX[m.dir],
      m.gz + CAPYTORIO_DIR_DZ[m.dir]
    );
    if (front && isBeltNetworkTransportMachine(front) && front.id !== m.id) {
      // Do not connect head-on into an opposite-facing belt or opposite-facing tunnel exit
      if (front.type === 'belt' && front.dir === oppositeCapytorioDir(m.dir)) return;
      if (front.type === 'tunnel' && engine.getTunnelRole(front) === 'output' && front.dir === oppositeCapytorioDir(m.dir)) {
        return;
      }
      if (front.type === 'splitter' && front.dir !== m.dir) return;
      out.push(front);
    }
    return;
  }

  if (m.type === 'tunnel') {
    const role = engine.getTunnelRole(m);
    if (role === 'input') {
      const partner = engine.getTunnelPartner(m);
      if (partner && partner.id !== m.id) {
        out.push(partner);
      }
    } else {
      const front = engine.getMachineAt(
        m.gx + CAPYTORIO_DIR_DX[m.dir],
        m.gz + CAPYTORIO_DIR_DZ[m.dir]
      );
      if (front && isBeltNetworkTransportMachine(front) && front.id !== m.id) {
        if (front.type === 'belt' && front.dir === oppositeCapytorioDir(m.dir)) return;
        if (front.type === 'splitter' && front.dir !== m.dir) return;
        out.push(front);
      }
    }
    return;
  }

  if (m.type === 'splitter') {
    computeSplitterPortsInto(m.gx, m.gz, m.dir, _splitterScratch);
    const seen = new Set<number>();
    const leftFront = engine.getMachineAt(_splitterScratch.leftOutGx, _splitterScratch.leftOutGz);
    if (leftFront && isBeltNetworkTransportMachine(leftFront) && leftFront.id !== m.id) {
      if (!(leftFront.type === 'belt' && leftFront.dir === oppositeCapytorioDir(m.dir))) {
        seen.add(leftFront.id);
        out.push(leftFront);
      }
    }
    const rightFront = engine.getMachineAt(_splitterScratch.rightOutGx, _splitterScratch.rightOutGz);
    if (
      rightFront &&
      isBeltNetworkTransportMachine(rightFront) &&
      rightFront.id !== m.id &&
      !seen.has(rightFront.id)
    ) {
      if (!(rightFront.type === 'belt' && rightFront.dir === oppositeCapytorioDir(m.dir))) {
        out.push(rightFront);
      }
    }
  }
}

/**
 * Returns upstream transport machines that directly feed into `m`.
 */
export function collectUpstreamBeltNeighbors(
  engine: BeltPlannerEngineView,
  m: BeltPlannerMachineView,
  out: BeltPlannerMachineView[]
): void {
  out.length = 0;
  const seen = new Set<number>();

  // Underground tunnel exit receives from its paired input tunnel
  if (m.type === 'tunnel' && engine.getTunnelRole(m) === 'output') {
    const partner = engine.getTunnelPartner(m);
    if (partner && partner.id !== m.id) {
      seen.add(partner.id);
      out.push(partner);
    }
  }

  const occupied: Array<{ gx: number; gz: number }> = [];
  getBeltMachineOccupiedTiles(m, occupied);
  const probeDown: BeltPlannerMachineView[] = [];

  for (let i = 0; i < occupied.length; i++) {
    const tile = occupied[i];
    for (let d = 0 as CapytorioDirection; d < 4; d = (d + 1) as CapytorioDirection) {
      const nb = engine.getMachineAt(
        tile.gx + CAPYTORIO_DIR_DX[d],
        tile.gz + CAPYTORIO_DIR_DZ[d]
      );
      if (!nb || !isBeltNetworkTransportMachine(nb) || nb.id === m.id || seen.has(nb.id)) continue;
      collectDownstreamBeltNeighbors(engine, nb, probeDown);
      for (let j = 0; j < probeDown.length; j++) {
        if (probeDown[j].id === m.id) {
          seen.add(nb.id);
          out.push(nb);
          break;
        }
      }
    }
  }
}

/**
 * Collects distinct item IDs present on a transport machine (`beltItems`, or `splitterFilterItem`).
 */
export function collectMachineBeltItems(m: BeltPlannerMachineView): CapytorioItemId[] {
  const seen = new Set<CapytorioItemId>();
  for (let i = 0; i < m.beltItems.length; i++) {
    seen.add(m.beltItems[i].item);
  }
  if (m.type === 'splitter' && m.splitterFilterItem) {
    seen.add(m.splitterFilterItem);
  }
  return Array.from(seen);
}

function machineCarriesAnyItem(
  m: BeltPlannerMachineView,
  targetItems: ReadonlySet<CapytorioItemId>
): boolean {
  if (targetItems.size === 0) return true;
  for (let i = 0; i < m.beltItems.length; i++) {
    if (targetItems.has(m.beltItems[i].item)) return true;
  }
  if (m.type === 'splitter' && m.splitterFilterItem && targetItems.has(m.splitterFilterItem)) {
    return true;
  }
  return false;
}

function getMachineDisplayLabel(m: BeltPlannerMachineView): string {
  const id = (m.variantItemId ?? m.type) as CapytorioItemId;
  const meta = getCapytorioItemMeta(id);
  if (meta?.shortName) return meta.shortName;
  if (meta?.name) return meta.name;
  return m.type;
}

function inferMachineOutputItems(
  engine: BeltPlannerEngineView,
  m: BeltPlannerMachineView
): CapytorioItemId[] {
  const items = new Set<CapytorioItemId>();
  if (m.type === 'drill') {
    const fp = engine.getMachineFootprint(m);
    for (let dx = 0; dx < fp.width; dx++) {
      for (let dz = 0; dz < fp.height; dz++) {
        const res = engine.getResourceAt(m.gx + dx, m.gz + dz);
        if (res && (res.remaining ?? 1) > 0) items.add(res.resource);
      }
    }
  }
  if (m.recipeId) {
    const recipe = RECIPE_BY_ID.get(m.recipeId);
    if (recipe) {
      if (recipe.result) items.add(recipe.result);
      if (recipe.solidResults) {
        for (let i = 0; i < recipe.solidResults.length; i++) {
          items.add(recipe.solidResults[i].item);
        }
      }
    }
  }
  for (const k of Object.keys(m.outputBuffer) as CapytorioItemId[]) {
    if ((m.outputBuffer[k] ?? 0) > 0) items.add(k);
  }
  return Array.from(items);
}

/**
 * Checks whether a single transport machine looks locally broken (head-on deadlock,
 * unpaired tunnel with an aligned partner if flipped, or mid-line sideways break).
 */
export function isBeltMachineLocallyBroken(
  engine: BeltPlannerEngineView,
  m: BeltPlannerMachineView
): boolean {
  if (m.type === 'tunnel') {
    if (engine.getTunnelPartner(m)) return false;
    const maxSpan = getBeltTierMaxTunnelSpan(m.variantItemId);
    const opp = oppositeCapytorioDir(m.dir);
    for (let step = 1; step <= maxSpan; step++) {
      const cand = engine.getMachineAt(
        m.gx + CAPYTORIO_DIR_DX[opp] * step,
        m.gz + CAPYTORIO_DIR_DZ[opp] * step
      );
      if (
        cand &&
        cand.type === 'tunnel' &&
        cand.variantItemId === m.variantItemId &&
        cand.dir === opp &&
        !engine.getTunnelPartner(cand)
      ) {
        return true;
      }
      const candFwd = engine.getMachineAt(
        m.gx + CAPYTORIO_DIR_DX[m.dir] * step,
        m.gz + CAPYTORIO_DIR_DZ[m.dir] * step
      );
      if (
        candFwd &&
        candFwd.type === 'tunnel' &&
        candFwd.variantItemId === m.variantItemId &&
        candFwd.dir === opp &&
        !engine.getTunnelPartner(candFwd)
      ) {
        return true;
      }
    }
    return false;
  }

  if (m.type !== 'belt') return false;

  const front = engine.getMachineAt(
    m.gx + CAPYTORIO_DIR_DX[m.dir],
    m.gz + CAPYTORIO_DIR_DZ[m.dir]
  );
  // Head-on collision with another belt directly facing us
  if (front && front.type === 'belt' && front.dir === oppositeCapytorioDir(m.dir)) {
    return true;
  }

  // Check if there is an upstream belt feeding us from side `inDir` and a continuing belt on another side
  // while we currently point into empty space (dead end) instead of the continuation.
  const frontIsTransport = isBeltNetworkTransportMachine(front);
  if (!frontIsTransport && !isLogisticsRoleMachine(front)) {
    let incomingCount = 0;
    let outgoingCandidateCount = 0;
    for (let d = 0 as CapytorioDirection; d < 4; d = (d + 1) as CapytorioDirection) {
      if (d === m.dir) continue;
      const nb = engine.getMachineAt(
        m.gx + CAPYTORIO_DIR_DX[d],
        m.gz + CAPYTORIO_DIR_DZ[d]
      );
      if (!nb) continue;
      if (nb.type === 'belt' && nb.dir === oppositeCapytorioDir(d)) {
        incomingCount++;
      } else if (nb.type === 'belt' && nb.dir !== oppositeCapytorioDir(d)) {
        // Adjacent belt going away or perpendicular that we could connect into
        outgoingCandidateCount++;
      } else if (nb.type === 'tunnel' && engine.getTunnelRole(nb) === 'input' && nb.dir === d) {
        outgoingCandidateCount++;
      } else if (nb.type === 'splitter' && nb.dir === d) {
        outgoingCandidateCount++;
      }
    }
    if (incomingCount >= 1 && outgoingCandidateCount === 1) {
      return true;
    }
  }

  return false;
}

export function createEmptyBeltNetworkHighlight(): BeltNetworkHighlightState {
  return {
    active: false,
    scope: 'connected',
    sourceMachineId: null,
    sourceGx: 0,
    sourceGz: 0,
    detectedItems: [],
    filterItemId: null,
    beltMachineIds: [],
    beltTiles: [],
    tunnelLinks: [],
    roleMachines: [],
    brokenMachineIds: [],
    counts: {
      belts: 0,
      tunnels: 0,
      splitters: 0,
      producers: 0,
      intermediaries: 0,
      consumers: 0,
      brokenCount: 0,
    },
  };
}

/**
 * Traces the full belt network for an inspected belt, underground belt, or splitter.
 *
 * - In `'connected'` scope: traverses the physically connected belt graph (and if
 *   `filterItemId` is selected on a dual-lane belt, focuses on segments carrying or
 *   bridging that item).
 * - In `'all_map'` scope: highlights every belt network on the surface carrying the
 *   matching item(s) and classifies all attached Producers, Intermediaries, and Consumers.
 */
export function analyzeBeltNetwork(
  engine: BeltPlannerEngineView,
  sourceMachine: BeltPlannerMachineView | undefined,
  scope: BeltNetworkScope = 'connected',
  requestedFilterItemId: CapytorioItemId | null = null
): BeltNetworkHighlightState {
  if (!sourceMachine || !isBeltNetworkTransportMachine(sourceMachine)) {
    return createEmptyBeltNetworkHighlight();
  }
  return analyzeBeltNetworkFromSeeds(engine, [sourceMachine], scope, requestedFilterItemId);
}

/**
 * Traces and merges all belt networks connected to one or more seed belts/tunnels/splitters
 * (e.g., every input and output belt connected to an inspected Furnace, Assembler, Lab, or Chest).
 */
export function analyzeBeltNetworkFromSeeds(
  engine: BeltPlannerEngineView,
  rawSeeds: ReadonlyArray<BeltPlannerMachineView>,
  scope: BeltNetworkScope = 'connected',
  requestedFilterItemId: CapytorioItemId | null = null
): BeltNetworkHighlightState {
  const seeds: BeltPlannerMachineView[] = [];
  const seenSeedIds = new Set<number>();
  for (let i = 0; i < rawSeeds.length; i++) {
    const s = rawSeeds[i];
    if (s && isBeltNetworkTransportMachine(s) && !seenSeedIds.has(s.id)) {
      seenSeedIds.add(s.id);
      seeds.push(s);
    }
  }
  if (seeds.length === 0) {
    return createEmptyBeltNetworkHighlight();
  }

  const sourceMachine = seeds[0];

  // 1. Trace the full physically connected component(s) around all seed belts first
  const connectedMap = new Map<number, BeltPlannerMachineView>();
  const queue: BeltPlannerMachineView[] = [];
  for (let i = 0; i < seeds.length; i++) {
    connectedMap.set(seeds[i].id, seeds[i]);
    queue.push(seeds[i]);
  }
  const downScratch: BeltPlannerMachineView[] = [];
  const upScratch: BeltPlannerMachineView[] = [];

  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    collectDownstreamBeltNeighbors(engine, cur, downScratch);
    for (let i = 0; i < downScratch.length; i++) {
      const nb = downScratch[i];
      if (!connectedMap.has(nb.id)) {
        connectedMap.set(nb.id, nb);
        queue.push(nb);
      }
    }
    collectUpstreamBeltNeighbors(engine, cur, upScratch);
    for (let i = 0; i < upScratch.length; i++) {
      const nb = upScratch[i];
      if (!connectedMap.has(nb.id)) {
        connectedMap.set(nb.id, nb);
        queue.push(nb);
      }
    }
  }

  // 2. Discover carried items (seeds first; for multi-seed machine traces or empty seeds, scan connected components)
  const detectedSet = new Set<CapytorioItemId>();
  for (let s = 0; s < seeds.length; s++) {
    const seedItems = collectMachineBeltItems(seeds[s]);
    for (let i = 0; i < seedItems.length; i++) detectedSet.add(seedItems[i]);
  }
  if (detectedSet.size === 0 || seeds.length > 1) {
    for (const bm of connectedMap.values()) {
      const items = collectMachineBeltItems(bm);
      for (let i = 0; i < items.length; i++) detectedSet.add(items[i]);
    }
  }

  // Index connected belt tiles for fast adjacency lookup
  const connectedTileToBelt = new Map<string, BeltPlannerMachineView>();
  const occScratch: Array<{ gx: number; gz: number }> = [];
  for (const bm of connectedMap.values()) {
    getBeltMachineOccupiedTiles(bm, occScratch);
    for (let i = 0; i < occScratch.length; i++) {
      connectedTileToBelt.set(coordKey(occScratch[i].gx, occScratch[i].gz), bm);
    }
  }

  // If the connected belt network(s) are empty (or multi-seed has empty branches), infer items from drills / output inserters
  const inferredBeltIdsByItem = new Map<CapytorioItemId, Set<number>>();
  const recordInferredBeltItem = (itemId: CapytorioItemId, beltId: number) => {
    let set = inferredBeltIdsByItem.get(itemId);
    if (!set) {
      set = new Set<number>();
      inferredBeltIdsByItem.set(itemId, set);
    }
    set.add(beltId);
  };

  if (detectedSet.size === 0 || seeds.length > 1) {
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
        const dropBelt = connectedTileToBelt.get(
          coordKey(_ejectScratch.targetGx, _ejectScratch.targetGz)
        );
        if (dropBelt) {
          const outputs = inferMachineOutputItems(engine, m);
          for (let i = 0; i < outputs.length; i++) {
            detectedSet.add(outputs[i]);
            recordInferredBeltItem(outputs[i], dropBelt.id);
          }
        }
      } else if (m.type === 'inserter') {
        const reach = getCapytorioInserterReach(m.variantItemId);
        const dropGx = m.gx + CAPYTORIO_DIR_DX[m.dir] * reach;
        const dropGz = m.gz + CAPYTORIO_DIR_DZ[m.dir] * reach;
        const dropBelt = connectedTileToBelt.get(coordKey(dropGx, dropGz));
        if (dropBelt) {
          const pickGx = m.gx - CAPYTORIO_DIR_DX[m.dir] * reach;
          const pickGz = m.gz - CAPYTORIO_DIR_DZ[m.dir] * reach;
          const src = engine.getMachineAt(pickGx, pickGz);
          if (src && isLogisticsRoleMachine(src)) {
            const outputs = inferMachineOutputItems(engine, src);
            for (let i = 0; i < outputs.length; i++) {
              detectedSet.add(outputs[i]);
              recordInferredBeltItem(outputs[i], dropBelt.id);
            }
          }
        }
      }
    }
  }

  const detectedItems = Array.from(detectedSet);
  const filterItemId =
    requestedFilterItemId && detectedSet.has(requestedFilterItemId)
      ? requestedFilterItemId
      : null;

  const targetItemSet = new Set<CapytorioItemId>();
  if (filterItemId) {
    targetItemSet.add(filterItemId);
  } else {
    for (let i = 0; i < detectedItems.length; i++) targetItemSet.add(detectedItems[i]);
  }

  // 3. Build active belt set based on scope & item filter
  const activeBelts = new Map<number, BeltPlannerMachineView>();

  if (scope === 'all_map' && targetItemSet.size > 0) {
    // Seed with every belt/tunnel/splitter on the surface carrying any target item,
    // then expand through contiguous segments that carry the target item (or empty bridge tiles between them)
    const mapQueue: BeltPlannerMachineView[] = [];
    for (const m of engine.machines.values()) {
      if (!isBeltNetworkTransportMachine(m)) continue;
      if (machineCarriesAnyItem(m, targetItemSet)) {
        if (!activeBelts.has(m.id)) {
          activeBelts.set(m.id, m);
          mapQueue.push(m);
        }
      }
    }
    const inferredForFilter = filterItemId ? inferredBeltIdsByItem.get(filterItemId) : undefined;
    // Include inferred-output belts for the active filter (or all seeds when unfiltered)
    // without force-seeding unrelated empty seeds from another branch when filterItemId is active
    for (let i = 0; i < seeds.length; i++) {
      const s = seeds[i];
      if (activeBelts.has(s.id)) continue;
      const matchesFilter =
        !filterItemId ||
        machineCarriesAnyItem(s, targetItemSet) ||
        Boolean(inferredForFilter?.has(s.id));
      if (matchesFilter) {
        activeBelts.set(s.id, s);
        mapQueue.push(s);
      }
    }
    if (mapQueue.length === 0 && inferredForFilter) {
      for (const bid of inferredForFilter) {
        const bm = connectedMap.get(bid);
        if (bm && !activeBelts.has(bm.id)) {
          activeBelts.set(bm.id, bm);
          mapQueue.push(bm);
        }
      }
    }
    // Expand across connected empty/matching belts (stop at belts exclusively carrying foreign items)
    for (let head = 0; head < mapQueue.length; head++) {
      const cur = mapQueue[head];
      collectDownstreamBeltNeighbors(engine, cur, downScratch);
      for (let i = 0; i < downScratch.length; i++) {
        const nb = downScratch[i];
        if (activeBelts.has(nb.id)) continue;
        if (nb.beltItems.length === 0 || machineCarriesAnyItem(nb, targetItemSet)) {
          activeBelts.set(nb.id, nb);
          mapQueue.push(nb);
        }
      }
      collectUpstreamBeltNeighbors(engine, cur, upScratch);
      for (let i = 0; i < upScratch.length; i++) {
        const nb = upScratch[i];
        if (activeBelts.has(nb.id)) continue;
        if (nb.beltItems.length === 0 || machineCarriesAnyItem(nb, targetItemSet)) {
          activeBelts.set(nb.id, nb);
          mapQueue.push(nb);
        }
      }
    }
  } else if (filterItemId) {
    // Filtered connected mode: seed from belts carrying filterItemId first, then inferred-output belts for filterItemId
    const filtQueue: BeltPlannerMachineView[] = [];
    for (const bm of connectedMap.values()) {
      if (machineCarriesAnyItem(bm, targetItemSet)) {
        activeBelts.set(bm.id, bm);
        filtQueue.push(bm);
      }
    }
    if (filtQueue.length === 0) {
      const inferredForFilter = inferredBeltIdsByItem.get(filterItemId);
      if (inferredForFilter) {
        for (const bid of inferredForFilter) {
          const bm = connectedMap.get(bid);
          if (bm && !activeBelts.has(bm.id)) {
            activeBelts.set(bm.id, bm);
            filtQueue.push(bm);
          }
        }
      }
    }
    if (filtQueue.length === 0) {
      for (let i = 0; i < seeds.length; i++) {
        const s = seeds[i];
        if (s.beltItems.length === 0 || machineCarriesAnyItem(s, targetItemSet)) {
          activeBelts.set(s.id, s);
          filtQueue.push(s);
        }
      }
    }
    for (let head = 0; head < filtQueue.length; head++) {
      const cur = filtQueue[head];
      collectDownstreamBeltNeighbors(engine, cur, downScratch);
      for (let i = 0; i < downScratch.length; i++) {
        const nb = downScratch[i];
        if (activeBelts.has(nb.id)) continue;
        if (nb.beltItems.length === 0 || machineCarriesAnyItem(nb, targetItemSet)) {
          activeBelts.set(nb.id, nb);
          filtQueue.push(nb);
        }
      }
      collectUpstreamBeltNeighbors(engine, cur, upScratch);
      for (let i = 0; i < upScratch.length; i++) {
        const nb = upScratch[i];
        if (activeBelts.has(nb.id)) continue;
        if (nb.beltItems.length === 0 || machineCarriesAnyItem(nb, targetItemSet)) {
          activeBelts.set(nb.id, nb);
          filtQueue.push(nb);
        }
      }
    }
  } else {
    for (const [id, bm] of connectedMap.entries()) {
      activeBelts.set(id, bm);
    }
  }

  // 4. Index active belt tiles and collect tunnel links + broken tiles
  const activeTileToBelt = new Map<string, BeltPlannerMachineView>();
  const beltMachineIds: number[] = [];
  const beltTiles: BeltNetworkHighlightState['beltTiles'] = [];
  const tunnelLinks: BeltNetworkTunnelLink[] = [];
  const brokenMachineIds: number[] = [];
  const seenTunnelPairs = new Set<string>();
  let beltsCount = 0;
  let tunnelsCount = 0;
  let splittersCount = 0;

  for (const bm of activeBelts.values()) {
    beltMachineIds.push(bm.id);
    const broken = isBeltMachineLocallyBroken(engine, bm);
    if (broken) brokenMachineIds.push(bm.id);

    if (bm.type === 'belt') beltsCount++;
    else if (bm.type === 'tunnel') tunnelsCount++;
    else if (bm.type === 'splitter') splittersCount++;

    getBeltMachineOccupiedTiles(bm, occScratch);
    for (let i = 0; i < occScratch.length; i++) {
      const tile = occScratch[i];
      activeTileToBelt.set(coordKey(tile.gx, tile.gz), bm);
      beltTiles.push({
        machineId: bm.id,
        gx: tile.gx,
        gz: tile.gz,
        dir: bm.dir,
        kind: bm.type as 'belt' | 'tunnel' | 'splitter',
        isBroken: broken || undefined,
      });
    }

    if (bm.type === 'tunnel' && engine.getTunnelRole(bm) === 'input') {
      const partner = engine.getTunnelPartner(bm);
      if (partner && activeBelts.has(partner.id)) {
        const pairKey = `${bm.id}->${partner.id}`;
        if (!seenTunnelPairs.has(pairKey)) {
          seenTunnelPairs.add(pairKey);
          tunnelLinks.push({
            fromMachineId: bm.id,
            toMachineId: partner.id,
            fromGx: bm.gx,
            fromGz: bm.gz,
            toGx: partner.gx,
            toGz: partner.gz,
            dir: bm.dir,
          });
        }
      }
    }
  }

  // 5. Discover all logistics machines touching the active belt network (via drill drop, direct feed, or inserters)
  // Track both network-touching feed/consume directions AND global input/output inserter activity
  // so smelters/assemblers with both input & output are accurately badged as Intermediaries.
  const feedsNetwork = new Set<number>();
  const consumesNetwork = new Set<number>();
  const hasAnyUpstreamFeed = new Set<number>();
  const hasAnyDownstreamOutput = new Set<number>();
  const touchedMachines = new Map<number, BeltPlannerMachineView>();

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
      const dropBelt = activeTileToBelt.get(coordKey(_ejectScratch.targetGx, _ejectScratch.targetGz));
      if (dropBelt) {
        feedsNetwork.add(m.id);
        hasAnyDownstreamOutput.add(m.id);
        touchedMachines.set(m.id, m);
      }
      continue;
    }

    if (m.type === 'inserter') {
      const reach = getCapytorioInserterReach(m.variantItemId);
      const pickGx = m.gx - CAPYTORIO_DIR_DX[m.dir] * reach;
      const pickGz = m.gz - CAPYTORIO_DIR_DZ[m.dir] * reach;
      const dropGx = m.gx + CAPYTORIO_DIR_DX[m.dir] * reach;
      const dropGz = m.gz + CAPYTORIO_DIR_DZ[m.dir] * reach;

      const pickMachine = engine.getMachineAt(pickGx, pickGz);
      const dropMachine = engine.getMachineAt(dropGx, dropGz);

      // Record global machine input/output edges for accurate intermediary classification
      if (pickMachine && isLogisticsRoleMachine(pickMachine)) {
        hasAnyDownstreamOutput.add(pickMachine.id);
      }
      if (dropMachine && isLogisticsRoleMachine(dropMachine)) {
        hasAnyUpstreamFeed.add(dropMachine.id);
      }

      const pickIsActiveBelt = activeTileToBelt.has(coordKey(pickGx, pickGz));
      const dropIsActiveBelt = activeTileToBelt.has(coordKey(dropGx, dropGz));

      if (pickIsActiveBelt && dropMachine && isLogisticsRoleMachine(dropMachine)) {
        consumesNetwork.add(dropMachine.id);
        touchedMachines.set(dropMachine.id, dropMachine);
      }
      if (dropIsActiveBelt && pickMachine && isLogisticsRoleMachine(pickMachine)) {
        feedsNetwork.add(pickMachine.id);
        touchedMachines.set(pickMachine.id, pickMachine);
      }
    }
  }

  // Also check if a drill directly outputs into a smelter/chest that touches the network
  for (const m of engine.machines.values()) {
    if (m.type !== 'drill') continue;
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
    const target = engine.getMachineAt(_ejectScratch.targetGx, _ejectScratch.targetGz);
    if (target && isLogisticsRoleMachine(target)) {
      hasAnyUpstreamFeed.add(target.id);
    }
  }

  // 6. Classify touched machines into Producer / Intermediary / Consumer
  const roleMachines: BeltNetworkRoleMachine[] = [];
  let producers = 0;
  let intermediaries = 0;
  let consumers = 0;

  for (const m of touchedMachines.values()) {
    const feeds = feedsNetwork.has(m.id);
    const consumes = consumesNetwork.has(m.id);
    const hasUp = hasAnyUpstreamFeed.has(m.id);
    const hasDown = hasAnyDownstreamOutput.has(m.id);

    let role: BeltNetworkMachineRole;
    if (m.type === 'drill') {
      role = 'producer';
    } else if (m.type === 'lab' || m.type === 'boiler' || m.type === 'generator') {
      role = 'consumer';
    } else if (m.type === 'chest') {
      if (feeds && consumes) {
        role = 'intermediary';
      } else if (feeds && hasUp) {
        role = 'intermediary';
      } else if (consumes && hasDown) {
        role = 'intermediary';
      } else if (feeds) {
        role = 'producer';
      } else {
        role = 'consumer';
      }
    } else {
      // furnace / assembler:
      // - Receives from belt & outputs downstream (or feeds belt while receiving upstream) => intermediary
      // - Only outputs onto belt with no upstream feed => producer
      // - Only consumes from belt with no downstream output => consumer
      if ((feeds && consumes) || (consumes && hasDown) || (feeds && hasUp)) {
        role = 'intermediary';
      } else if (feeds) {
        role = 'producer';
      } else {
        role = 'consumer';
      }
    }

    if (role === 'producer') producers++;
    else if (role === 'intermediary') intermediaries++;
    else consumers++;

    const fp = engine.getMachineFootprint(m);
    roleMachines.push({
      id: m.id,
      gx: m.gx,
      gz: m.gz,
      width: fp.width,
      height: fp.height,
      type: m.type,
      variantItemId: m.variantItemId,
      role,
      label: getMachineDisplayLabel(m),
    });
  }

  return {
    active: true,
    scope,
    sourceMachineId: sourceMachine.id,
    sourceGx: sourceMachine.gx,
    sourceGz: sourceMachine.gz,
    detectedItems,
    filterItemId,
    beltMachineIds,
    beltTiles,
    tunnelLinks,
    roleMachines,
    brokenMachineIds,
    counts: {
      belts: beltsCount,
      tunnels: tunnelsCount,
      splitters: splittersCount,
      producers,
      intermediaries,
      consumers,
      brokenCount: brokenMachineIds.length,
    },
  };
}

const BELT_TIER_ORDER = [
  'transport_belt',
  'fast_transport_belt',
  'express_transport_belt',
  'turbo_transport_belt',
] as const;

export type BeltBaseTierId = (typeof BELT_TIER_ORDER)[number];

export function getBeltMachineTierRank(m: BeltPlannerMachineView): number {
  const v = m.variantItemId ?? '';
  if (v === 'turbo_transport_belt' || v === 'turbo_underground_belt' || v === 'turbo_splitter') {
    return 3;
  }
  if (
    v === 'express_transport_belt' ||
    v === 'express_underground_belt' ||
    v === 'express_splitter'
  ) {
    return 2;
  }
  if (v === 'fast_transport_belt' || v === 'fast_underground_belt' || v === 'fast_splitter') {
    return 1;
  }
  return 0;
}

export function mapTransportMachineToTierTool(
  machineType: 'belt' | 'tunnel' | 'splitter',
  targetTier: BeltBaseTierId
): CapytorioItemId {
  if (machineType === 'tunnel') {
    if (targetTier === 'fast_transport_belt') return 'fast_underground_belt';
    if (targetTier === 'express_transport_belt') return 'express_underground_belt';
    if (targetTier === 'turbo_transport_belt') return 'turbo_underground_belt';
    return 'underground_belt';
  }
  if (machineType === 'splitter') {
    if (targetTier === 'fast_transport_belt') return 'fast_splitter';
    if (targetTier === 'express_transport_belt') return 'express_splitter';
    if (targetTier === 'turbo_transport_belt') return 'turbo_splitter';
    return 'splitter';
  }
  return targetTier;
}

/**
 * Resolves the target upgrade tier for a highlighted belt network:
 * - Explicit tier mode (`transport_belt`..`turbo_transport_belt`) targets that exact tier.
 * - `auto` picks one tier above the lowest tier currently present in the network (clamped to Turbo).
 */
export function resolveNetworkUpgradeTargetTier(
  engine: BeltPlannerEngineView,
  highlight: BeltNetworkHighlightState,
  tierMode: 'auto' | BeltBaseTierId
): BeltBaseTierId | null {
  if (!highlight.active || highlight.beltMachineIds.length === 0) return null;
  if (tierMode !== 'auto') return tierMode;

  const idSet = new Set<number>(highlight.beltMachineIds);
  let minRank = 3;
  let foundAny = false;
  for (const m of engine.machines.values()) {
    if (!idSet.has(m.id) || !isBeltNetworkTransportMachine(m)) continue;
    foundAny = true;
    const rank = getBeltMachineTierRank(m);
    if (rank < minRank) minRank = rank;
  }
  if (!foundAny || minRank >= 3) return null;
  return BELT_TIER_ORDER[minRank + 1];
}

/**
 * Counts how many belts, underground belts, or splitters in the active network differ from `targetTier`.
 */
export function countUpgradeableBeltsInNetwork(
  engine: BeltPlannerEngineView,
  highlight: BeltNetworkHighlightState,
  targetTier: BeltBaseTierId | null
): number {
  if (!highlight.active || !targetTier || highlight.beltMachineIds.length === 0) return 0;
  const idSet = new Set<number>(highlight.beltMachineIds);
  let count = 0;
  for (const m of engine.machines.values()) {
    if (!idSet.has(m.id) || !isBeltNetworkTransportMachine(m)) continue;
    const desired = mapTransportMachineToTierTool(
      m.type as 'belt' | 'tunnel' | 'splitter',
      targetTier
    );
    const current = (m.variantItemId ??
      (m.type === 'tunnel'
        ? 'underground_belt'
        : m.type === 'splitter'
          ? 'splitter'
          : 'transport_belt')) as CapytorioItemId;
    if (current !== desired) count++;
  }
  return count;
}

/**
 * Finds EVERY connected input and output belt, underground belt, or splitter linked to a
 * logistics machine (drill eject tile, all inserters picking from or dropping into the machine,
 * or perimeter fallback when no inserter/eject belt exists) so inspecting a Furnace, Assembler,
 * Drill, Lab, Chest, or Inserter and tapping Belts highlights both input and output networks.
 */
export function findAllConnectedBeltsForMachine(
  engine: BeltPlannerEngineView,
  machine: BeltPlannerMachineView
): BeltPlannerMachineView[] {
  if (isBeltNetworkTransportMachine(machine)) return [machine];
  if (!isLogisticsRoleMachine(machine) && machine.type !== 'inserter') return [];

  const results: BeltPlannerMachineView[] = [];
  const seenIds = new Set<number>();
  const addBelt = (cand: BeltPlannerMachineView | undefined) => {
    if (cand && isBeltNetworkTransportMachine(cand) && !seenIds.has(cand.id)) {
      seenIds.add(cand.id);
      results.push(cand);
    }
  };

  // 1. Inserter: include BOTH pickup (input) and drop (output) belts
  if (machine.type === 'inserter') {
    const reach = getCapytorioInserterReach(machine.variantItemId);
    addBelt(
      engine.getMachineAt(
        machine.gx + CAPYTORIO_DIR_DX[machine.dir] * reach,
        machine.gz + CAPYTORIO_DIR_DZ[machine.dir] * reach
      )
    );
    addBelt(
      engine.getMachineAt(
        machine.gx - CAPYTORIO_DIR_DX[machine.dir] * reach,
        machine.gz - CAPYTORIO_DIR_DZ[machine.dir] * reach
      )
    );
    return results;
  }

  const fp = engine.getMachineFootprint(machine);

  // 2. Drill direct front-eject output belt
  if (machine.type === 'drill') {
    computeMachineFrontEjectTileInto(
      machine.gx,
      machine.gz,
      fp.width,
      fp.height,
      machine.dir,
      _ejectScratch,
      Boolean(machine.flipped)
    );
    addBelt(engine.getMachineAt(_ejectScratch.targetGx, _ejectScratch.targetGz));
  }

  // 3. ALL inserters picking up from (output belts) OR dropping into (input belts) this machine
  const minX = machine.gx;
  const maxX = machine.gx + fp.width - 1;
  const minZ = machine.gz;
  const maxZ = machine.gz + fp.height - 1;

  for (const ins of engine.machines.values()) {
    if (ins.type !== 'inserter') continue;
    const reach = getCapytorioInserterReach(ins.variantItemId);
    const pickGx = ins.gx - CAPYTORIO_DIR_DX[ins.dir] * reach;
    const pickGz = ins.gz - CAPYTORIO_DIR_DZ[ins.dir] * reach;
    const dropGx = ins.gx + CAPYTORIO_DIR_DX[ins.dir] * reach;
    const dropGz = ins.gz + CAPYTORIO_DIR_DZ[ins.dir] * reach;

    const picksFromMachine =
      pickGx >= minX && pickGx <= maxX && pickGz >= minZ && pickGz <= maxZ;
    if (picksFromMachine) {
      addBelt(engine.getMachineAt(dropGx, dropGz));
    }

    const dropsIntoMachine =
      dropGx >= minX && dropGx <= maxX && dropGz >= minZ && dropGz <= maxZ;
    if (dropsIntoMachine) {
      addBelt(engine.getMachineAt(pickGx, pickGz));
    }
  }

  // 4. Perimeter fallback (only if no direct eject or inserter-linked belts were found)
  if (results.length === 0) {
    for (let gx = minX - 1; gx <= maxX + 1; gx++) {
      for (let gz = minZ - 1; gz <= maxZ + 1; gz++) {
        if (gx >= minX && gx <= maxX && gz >= minZ && gz <= maxZ) continue;
        if ((gx === minX - 1 || gx === maxX + 1) && (gz === minZ - 1 || gz === maxZ + 1)) continue;
        addBelt(engine.getMachineAt(gx, gz));
      }
    }
  }

  return results;
}

export function findConnectedBeltForMachine(
  engine: BeltPlannerEngineView,
  machine: BeltPlannerMachineView
): BeltPlannerMachineView | null {
  return findAllConnectedBeltsForMachine(engine, machine)[0] ?? null;
}

