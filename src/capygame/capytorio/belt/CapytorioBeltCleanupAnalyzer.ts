/**
 * Pure TypeScript Area Belt Cleanup & Auto-Repair Analyzer.
 *
 * Scans any Box or Lasso polygon selection and identifies:
 * 1. Unused / disconnected belt clusters (zero attached producers, consumers, or inserters
 *    anywhere on their full connected component, plus empty dead-end spurs inside the selection).
 * 2. Broken belt networks:
 *    - `wrong_direction`: mid-line belt facing backwards (head-on) or sideways off a straight run
 *    - `broken_turn`: corner belt facing into empty space instead of turning into the continuation
 *    - `reversed_flow`: contiguous chain pointing into a producer away from a consumer
 *    - `unpaired_tunnel`: underground belt hood facing away from a collinear unpaired same-tier hood
 *
 * Zero Three.js dependencies — 100% unit-testable via node:test.
 */

import {
  getCapytorioInserterReach,
  type CapytorioDirection,
} from '../core/CapytorioData';
import {
  CAPYTORIO_DIR_DX,
  CAPYTORIO_DIR_DZ,
  computeMachineFrontEjectTileInto,
  oppositeCapytorioDir,
  type MachineFrontEjectCoords,
} from '../core/CapytorioLogisticsMath';
import {
  collectDownstreamBeltNeighbors,
  collectUpstreamBeltNeighbors,
  getBeltMachineOccupiedTiles,
  getBeltTierMaxTunnelSpan,
  isBeltNetworkTransportMachine,
  isLogisticsRoleMachine,
} from './CapytorioBeltNetworkAnalyzer';
import type {
  BeltCleanupFinding,
  BeltCleanupPreview,
  BeltCleanupSelectionArea,
  BeltCleanupSummary,
  BeltPlannerEngineView,
  BeltPlannerMachineView,
} from './CapytorioBeltPlannerContracts';

const _ejectScratch: MachineFrontEjectCoords = {
  targetGx: 0,
  targetGz: 0,
  edgeGx: 0,
  edgeGz: 0,
};

function coordKey(gx: number, gz: number): string {
  return `${gx},${gz}`;
}

function isPointInPolygon(
  gx: number,
  gz: number,
  points: ReadonlyArray<{ gx: number; gz: number }>
): boolean {
  if (points.length < 3) return false;
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const xi = points[i].gx;
    const zi = points[i].gz;
    const xj = points[j].gx;
    const zj = points[j].gz;
    const intersect =
      zi > gz !== zj > gz && gx < ((xj - xi) * (gz - zi)) / (zj - zi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function isTileInSelection(gx: number, gz: number, area: BeltCleanupSelectionArea): boolean {
  if (area.kind === 'box') {
    return gx >= area.minGx && gx <= area.maxGx && gz >= area.minGz && gz <= area.maxGz;
  }
  return isPointInPolygon(gx + 0.5, gz + 0.5, area.points);
}

function computeSelectionBounds(area: BeltCleanupSelectionArea): {
  minGx: number;
  maxGx: number;
  minGz: number;
  maxGz: number;
} {
  if (area.kind === 'box') {
    return {
      minGx: Math.min(area.minGx, area.maxGx),
      maxGx: Math.max(area.minGx, area.maxGx),
      minGz: Math.min(area.minGz, area.maxGz),
      maxGz: Math.max(area.minGz, area.maxGz),
    };
  }
  let minGx = Infinity;
  let maxGx = -Infinity;
  let minGz = Infinity;
  let maxGz = -Infinity;
  for (let i = 0; i < area.points.length; i++) {
    const p = area.points[i];
    if (p.gx < minGx) minGx = Math.floor(p.gx);
    if (p.gx > maxGx) maxGx = Math.ceil(p.gx);
    if (p.gz < minGz) minGz = Math.floor(p.gz);
    if (p.gz > maxGz) maxGz = Math.ceil(p.gz);
  }
  if (!Number.isFinite(minGx)) return { minGx: 0, maxGx: 0, minGz: 0, maxGz: 0 };
  return { minGx, maxGx, minGz, maxGz };
}

export function isUnusedCleanupFindingKind(kind: BeltCleanupFinding['kind']): boolean {
  return kind === 'unused_disconnected' || kind === 'unused_spur';
}

export function recomputeBeltCleanupSummary(
  findings: readonly BeltCleanupFinding[],
  fixBroken: boolean,
  removeUnused: boolean,
  keepBeltsWithItems: boolean
): BeltCleanupSummary {
  let totalBroken = 0;
  let totalUnused = 0;
  let actionableFixes = 0;
  let actionableRemovals = 0;
  let protectedWithItems = 0;

  for (let i = 0; i < findings.length; i++) {
    const f = findings[i];
    if (isUnusedCleanupFindingKind(f.kind)) {
      totalUnused++;
      if (keepBeltsWithItems && f.hasItems) {
        protectedWithItems++;
      } else if (removeUnused) {
        actionableRemovals++;
      }
    } else {
      totalBroken++;
      if (fixBroken && f.suggestedDir !== undefined) {
        actionableFixes++;
      }
    }
  }

  return {
    totalBroken,
    totalUnused,
    actionableFixes,
    actionableRemovals,
    protectedWithItems,
  };
}

export function isCleanupFindingActionable(
  finding: BeltCleanupFinding,
  preview: Pick<BeltCleanupPreview, 'fixBroken' | 'removeUnused' | 'keepBeltsWithItems'>
): boolean {
  if (isUnusedCleanupFindingKind(finding.kind)) {
    if (!preview.removeUnused) return false;
    if (preview.keepBeltsWithItems && finding.hasItems) return false;
    return true;
  }
  return preview.fixBroken && finding.suggestedDir !== undefined;
}

/**
 * Analyzes all belts/tunnels/splitters inside `area` and returns an interactive preview
 * containing both unused/disconnected belts (and optional dead-end spurs) and broken-orientation repairs.
 */
export function analyzeBeltCleanupArea(
  engine: BeltPlannerEngineView,
  rawArea: BeltCleanupSelectionArea,
  options: {
    fixBroken?: boolean;
    removeUnused?: boolean;
    keepBeltsWithItems?: boolean;
    pruneDeadEndSpurs?: boolean;
  } = {}
): BeltCleanupPreview {
  const fixBroken = options.fixBroken ?? true;
  const removeUnused = options.removeUnused ?? true;
  const keepBeltsWithItems = options.keepBeltsWithItems ?? true;
  const pruneDeadEndSpurs = options.pruneDeadEndSpurs ?? false;

  const bounds = computeSelectionBounds(rawArea);
  const area: BeltCleanupSelectionArea =
    rawArea.kind === 'box'
      ? {
          kind: 'box',
          minGx: bounds.minGx,
          maxGx: bounds.maxGx,
          minGz: bounds.minGz,
          maxGz: bounds.maxGz,
        }
      : rawArea;

  // 1. Collect all transport machines inside selection
  const selectedBelts = new Map<number, BeltPlannerMachineView>();
  const occScratch: Array<{ gx: number; gz: number }> = [];
  for (const m of engine.machines.values()) {
    if (!isBeltNetworkTransportMachine(m)) continue;
    getBeltMachineOccupiedTiles(m, occScratch);
    let inside = false;
    for (let i = 0; i < occScratch.length; i++) {
      if (isTileInSelection(occScratch[i].gx, occScratch[i].gz, area)) {
        inside = true;
        break;
      }
    }
    if (inside) {
      selectedBelts.set(m.id, m);
    }
  }

  if (selectedBelts.size === 0) {
    return {
      active: true,
      area,
      bounds,
      findings: [],
      fixBroken,
      removeUnused,
      keepBeltsWithItems,
      pruneDeadEndSpurs,
      summary: recomputeBeltCleanupSummary([], fixBroken, removeUnused, keepBeltsWithItems),
    };
  }

  // 2. Index every tile on the surface that is touched by a drill output or inserter pickup/drop
  const producerDropTiles = new Set<string>();
  const consumerPickupTiles = new Set<string>();
  const machineTouchedTiles = new Set<string>();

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
      const k = coordKey(_ejectScratch.targetGx, _ejectScratch.targetGz);
      producerDropTiles.add(k);
      machineTouchedTiles.add(k);
    } else if (m.type === 'inserter') {
      const reach = getCapytorioInserterReach(m.variantItemId);
      const pickGx = m.gx - CAPYTORIO_DIR_DX[m.dir] * reach;
      const pickGz = m.gz - CAPYTORIO_DIR_DZ[m.dir] * reach;
      const dropGx = m.gx + CAPYTORIO_DIR_DX[m.dir] * reach;
      const dropGz = m.gz + CAPYTORIO_DIR_DZ[m.dir] * reach;
      const pickM = engine.getMachineAt(pickGx, pickGz);
      const dropM = engine.getMachineAt(dropGx, dropGz);

      if (pickM && isLogisticsRoleMachine(pickM)) {
        const dk = coordKey(dropGx, dropGz);
        producerDropTiles.add(dk);
        machineTouchedTiles.add(dk);
      }
      if (dropM && isLogisticsRoleMachine(dropM)) {
        const pk = coordKey(pickGx, pickGz);
        consumerPickupTiles.add(pk);
        machineTouchedTiles.add(pk);
      }
      // Even if one side is empty, any inserter sitting directly next to a belt counts as connected intent
      machineTouchedTiles.add(coordKey(pickGx, pickGz));
      machineTouchedTiles.add(coordKey(dropGx, dropGz));
    }
  }

  const findingsByMachine = new Map<number, BeltCleanupFinding>();
  const handledTunnelPairIds = new Set<number>();
  const downScratch: BeltPlannerMachineView[] = [];
  const upScratch: BeltPlannerMachineView[] = [];

  // 3. Pass A — Detect broken orientations, broken turns, and unpaired backwards tunnels FIRST
  //    (so a broken working line is repaired rather than misclassified as disconnected!)
  for (const m of selectedBelts.values()) {
    const itemCount = m.beltItems.length;
    const hasItems = itemCount > 0;

    // Case 1: Unpaired / backwards underground belt hood
    if (m.type === 'tunnel' && !engine.getTunnelPartner(m)) {
      if (handledTunnelPairIds.has(m.id)) continue;
      const maxSpan = getBeltTierMaxTunnelSpan(m.variantItemId);
      let partnerCand: BeltPlannerMachineView | null = null;
      let suggestedDir: CapytorioDirection | undefined;
      let reason = '';

      // Check all 4 directions for an unpaired same-tier tunnel aligned with us
      for (let d = 0 as CapytorioDirection; d < 4; d = (d + 1) as CapytorioDirection) {
        if (d === m.dir) continue;
        // Could we be the EXIT for an upstream input facing `d`?
        for (let step = 1; step <= maxSpan; step++) {
          const up = engine.getMachineAt(
            m.gx - CAPYTORIO_DIR_DX[d] * step,
            m.gz - CAPYTORIO_DIR_DZ[d] * step
          );
          if (
            up &&
            up.type === 'tunnel' &&
            up.variantItemId === m.variantItemId &&
            up.dir === d &&
            !engine.getTunnelPartner(up) &&
            !handledTunnelPairIds.has(up.id)
          ) {
            partnerCand = up;
            suggestedDir = d;
            reason = 'Rotate underground exit to pair with incoming tunnel';
            break;
          }
          // Or could we be the INPUT feeding a downstream exit facing `d`?
          const dn = engine.getMachineAt(
            m.gx + CAPYTORIO_DIR_DX[d] * step,
            m.gz + CAPYTORIO_DIR_DZ[d] * step
          );
          if (
            dn &&
            dn.type === 'tunnel' &&
            dn.variantItemId === m.variantItemId &&
            dn.dir === d &&
            !engine.getTunnelPartner(dn) &&
            !handledTunnelPairIds.has(dn.id)
          ) {
            partnerCand = dn;
            suggestedDir = d;
            reason = 'Rotate underground entrance to pair with exit tunnel';
            break;
          }
        }
        if (suggestedDir !== undefined) break;
      }

      if (partnerCand && suggestedDir !== undefined) {
        // Reserve BOTH tunnels in this pair so we rotate strictly ONE hood, never swapping both!
        // Prefer rotating whichever hood is NOT already fed from behind by a belt/producer.
        const mRear = engine.getMachineAt(
          m.gx - CAPYTORIO_DIR_DX[m.dir],
          m.gz - CAPYTORIO_DIR_DZ[m.dir]
        );
        const mHasRearFeed = Boolean(
          (mRear && isBeltNetworkTransportMachine(mRear) && mRear.dir === m.dir) ||
            producerDropTiles.has(coordKey(m.gx, m.gz))
        );
        const pRear = engine.getMachineAt(
          partnerCand.gx - CAPYTORIO_DIR_DX[partnerCand.dir],
          partnerCand.gz - CAPYTORIO_DIR_DZ[partnerCand.dir]
        );
        const pHasRearFeed = Boolean(
          (pRear && isBeltNetworkTransportMachine(pRear) && pRear.dir === partnerCand.dir) ||
            producerDropTiles.has(coordKey(partnerCand.gx, partnerCand.gz))
        );

        handledTunnelPairIds.add(m.id);
        handledTunnelPairIds.add(partnerCand.id);

        // If `m` is fed from behind (or neither is fed and `m` is the upstream one along `m.dir`), rotate `partnerCand` instead!
        const mPointsTowardPartner =
          Math.sign(partnerCand.gx - m.gx) === CAPYTORIO_DIR_DX[m.dir] &&
          Math.sign(partnerCand.gz - m.gz) === CAPYTORIO_DIR_DZ[m.dir];

        if (
          selectedBelts.has(partnerCand.id) &&
          ((mHasRearFeed && !pHasRearFeed) || (!pHasRearFeed && mPointsTowardPartner))
        ) {
          findingsByMachine.set(partnerCand.id, {
            machineId: partnerCand.id,
            gx: partnerCand.gx,
            gz: partnerCand.gz,
            kind: 'unpaired_tunnel',
            currentDir: partnerCand.dir,
            suggestedDir: m.dir,
            hasItems: partnerCand.beltItems.length > 0,
            itemCount: partnerCand.beltItems.length,
            reason: 'Rotate underground exit to pair with incoming tunnel',
          });
        } else {
          findingsByMachine.set(m.id, {
            machineId: m.id,
            gx: m.gx,
            gz: m.gz,
            kind: 'unpaired_tunnel',
            currentDir: m.dir,
            suggestedDir,
            hasItems,
            itemCount,
            reason,
          });
        }
      }
      continue;
    }

    if (m.type !== 'belt') continue;

    // Inspect all 4 orthogonal neighbors to detect mid-line wrong direction or broken corner turns
    const incomingFrom: CapytorioDirection[] = [];
    const outgoingTo: CapytorioDirection[] = [];
    let currentFrontConnects = false;

    for (let d = 0 as CapytorioDirection; d < 4; d = (d + 1) as CapytorioDirection) {
      const nx = m.gx + CAPYTORIO_DIR_DX[d];
      const nz = m.gz + CAPYTORIO_DIR_DZ[d];
      const nb = engine.getMachineAt(nx, nz);
      const nbKey = coordKey(nx, nz);

      if (!nb) continue;

      if (nb.type === 'belt') {
        if (nb.dir === oppositeCapytorioDir(d)) {
          // `nb` points directly INTO `m`
          incomingFrom.push(d);
        } else {
          // `nb` points away or perpendicular -> valid continuation target
          outgoingTo.push(d);
          if (d === m.dir) currentFrontConnects = true;
        }
      } else if (nb.type === 'tunnel') {
        const tRole = engine.getTunnelRole(nb);
        if (tRole === 'output' && nb.dir === oppositeCapytorioDir(d)) {
          incomingFrom.push(d);
        } else if (tRole === 'input' && nb.dir === d) {
          outgoingTo.push(d);
          if (d === m.dir) currentFrontConnects = true;
        }
      } else if (nb.type === 'splitter') {
        if (nb.dir === oppositeCapytorioDir(d)) {
          incomingFrom.push(d);
        } else if (nb.dir === d) {
          outgoingTo.push(d);
          if (d === m.dir) currentFrontConnects = true;
        }
      } else if (nb.type === 'drill') {
        const fp = engine.getMachineFootprint(nb);
        computeMachineFrontEjectTileInto(
          nb.gx,
          nb.gz,
          fp.width,
          fp.height,
          nb.dir,
          _ejectScratch,
          Boolean(nb.flipped)
        );
        if (_ejectScratch.targetGx === m.gx && _ejectScratch.targetGz === m.gz) {
          incomingFrom.push(d);
        }
      } else if (nb.type === 'inserter') {
        if (consumerPickupTiles.has(nbKey) && d === m.dir) {
          currentFrontConnects = true;
        }
      }
    }

    // If our front tile is a consumer pickup tile, consider it connected
    if (consumerPickupTiles.has(coordKey(m.gx, m.gz))) {
      // A belt sitting right on a consumer pickup tile shouldn't be rotated away from its flow unless head-on
    }

    // Case 2: Straight-through or corner fix when we have >= 1 incoming feed and exactly 1 clear outgoing continuation
    // while our current direction either collides head-on with an incoming belt or points into empty dead space!
    const pointingIntoIncoming = incomingFrom.includes(m.dir);
    if (
      incomingFrom.length >= 1 &&
      outgoingTo.length === 1 &&
      (!currentFrontConnects || pointingIntoIncoming)
    ) {
      const targetDir = outgoingTo[0];
      if (targetDir !== m.dir) {
        const isStraight = incomingFrom.includes(oppositeCapytorioDir(targetDir));
        findingsByMachine.set(m.id, {
          machineId: m.id,
          gx: m.gx,
          gz: m.gz,
          kind: isStraight ? 'wrong_direction' : 'broken_turn',
          currentDir: m.dir,
          suggestedDir: targetDir,
          hasItems,
          itemCount,
          reason: isStraight
            ? pointingIntoIncoming
              ? 'Head-on belt collision — flip to continue flow'
              : 'Misoriented belt in straight line'
            : 'Broken corner turn — rotate to connect turn',
        });
      }
    } else if (
      incomingFrom.length === 1 &&
      outgoingTo.length === 0 &&
      pointingIntoIncoming
    ) {
      // Head-on collision at an endpoint (e.g. drill or upstream belt feeding straight into a reversed end belt)
      const targetDir = oppositeCapytorioDir(incomingFrom[0]);
      findingsByMachine.set(m.id, {
        machineId: m.id,
        gx: m.gx,
        gz: m.gz,
        kind: 'wrong_direction',
        currentDir: m.dir,
        suggestedDir: targetDir,
        hasItems,
        itemCount,
        reason: 'Reversed belt facing head-on into upstream feed',
      });
    }
  }

  // 4. Pass B — Detect reversed-flow linear chains (pointing FROM a consumer INTO a producer)
  const visitedReverse = new Set<number>();
  for (const m of selectedBelts.values()) {
    if (m.type !== 'belt' || visitedReverse.has(m.id) || findingsByMachine.has(m.id)) continue;

    // Follow connected belt chain inside selection
    const chain: BeltPlannerMachineView[] = [m];
    visitedReverse.add(m.id);

    // Walk downstream
    let cur = m;
    while (true) {
      collectDownstreamBeltNeighbors(engine, cur, downScratch);
      if (downScratch.length !== 1) break;
      const next = downScratch[0];
      if (next.type !== 'belt' || !selectedBelts.has(next.id) || visitedReverse.has(next.id)) break;
      collectUpstreamBeltNeighbors(engine, next, upScratch);
      if (upScratch.length !== 1) break;
      visitedReverse.add(next.id);
      chain.push(next);
      cur = next;
    }

    // Walk upstream
    cur = m;
    while (true) {
      collectUpstreamBeltNeighbors(engine, cur, upScratch);
      if (upScratch.length !== 1) break;
      const prev = upScratch[0];
      if (prev.type !== 'belt' || !selectedBelts.has(prev.id) || visitedReverse.has(prev.id)) break;
      collectDownstreamBeltNeighbors(engine, prev, downScratch);
      if (downScratch.length !== 1) break;
      visitedReverse.add(prev.id);
      chain.unshift(prev);
      cur = prev;
    }

    if (chain.length < 2) continue;
    const headTile = chain[0];
    const tailTile = chain[chain.length - 1];
    const headKey = coordKey(headTile.gx, headTile.gz);
    const tailKey = coordKey(tailTile.gx, tailTile.gz);

    // Check if the chain currently runs FROM a consumer pickup tile TOWARD a producer drop tile
    // (or starts empty and runs backwards directly into a producer drop tile with no consumer at tail)
    const tailIsProducer = producerDropTiles.has(tailKey) && !consumerPickupTiles.has(tailKey);
    const headIsConsumer = consumerPickupTiles.has(headKey) && !producerDropTiles.has(headKey);
    const headHasProducer = producerDropTiles.has(headKey);

    if (tailIsProducer && !headHasProducer && (headIsConsumer || !consumerPickupTiles.has(tailKey))) {
      for (let i = 0; i < chain.length; i++) {
        const cm = chain[i];
        if (findingsByMachine.has(cm.id)) continue;
        // Reverse direction: point toward the previous tile in the chain (or opposite at the very start)
        let newDir: CapytorioDirection = oppositeCapytorioDir(cm.dir);
        if (i > 0) {
          const prev = chain[i - 1];
          const dx = prev.gx - cm.gx;
          const dz = prev.gz - cm.gz;
          if (dx === 1) newDir = 1;
          else if (dx === -1) newDir = 3;
          else if (dz === 1) newDir = 2;
          else if (dz === -1) newDir = 0;
        }
        findingsByMachine.set(cm.id, {
          machineId: cm.id,
          gx: cm.gx,
          gz: cm.gz,
          kind: 'reversed_flow',
          currentDir: cm.dir,
          suggestedDir: newDir,
          hasItems: cm.beltItems.length > 0,
          itemCount: cm.beltItems.length,
          reason: 'Chain runs backwards into producer — reverse flow',
        });
      }
    }
  }

  // 5. Pass C — Detect unused / disconnected belt clusters (checking FULL connected component
  //    even beyond the selection box so we never delete the middle of a working trunk!)
  const visitedComponent = new Set<number>();
  for (const m of selectedBelts.values()) {
    if (visitedComponent.has(m.id)) continue;

    // BFS full undirected belt component across the surface (including adjacent orthogonally touching belts)
    const component: BeltPlannerMachineView[] = [m];
    visitedComponent.add(m.id);
    let touchesAnyMachine = false;
    let hasAnyRepairInComponent = false;

    for (let head = 0; head < component.length; head++) {
      const cur = component[head];
      if (findingsByMachine.has(cur.id) || handledTunnelPairIds.has(cur.id)) {
        hasAnyRepairInComponent = true;
      }

      getBeltMachineOccupiedTiles(cur, occScratch);
      for (let i = 0; i < occScratch.length; i++) {
        if (machineTouchedTiles.has(coordKey(occScratch[i].gx, occScratch[i].gz))) {
          touchesAnyMachine = true;
        }
      }

      collectDownstreamBeltNeighbors(engine, cur, downScratch);
      for (let i = 0; i < downScratch.length; i++) {
        const nb = downScratch[i];
        if (!visitedComponent.has(nb.id)) {
          visitedComponent.add(nb.id);
          component.push(nb);
        }
      }
      collectUpstreamBeltNeighbors(engine, cur, upScratch);
      for (let i = 0; i < upScratch.length; i++) {
        const nb = upScratch[i];
        if (!visitedComponent.has(nb.id)) {
          visitedComponent.add(nb.id);
          component.push(nb);
        }
      }
      // Also bridge orthogonally adjacent belts so a misoriented belt inside an active line
      // still sees the connected producers/consumers on the other side!
      for (let i = 0; i < occScratch.length; i++) {
        const t = occScratch[i];
        for (let d = 0 as CapytorioDirection; d < 4; d = (d + 1) as CapytorioDirection) {
          const nb = engine.getMachineAt(t.gx + CAPYTORIO_DIR_DX[d], t.gz + CAPYTORIO_DIR_DZ[d]);
          if (nb && isBeltNetworkTransportMachine(nb) && !visitedComponent.has(nb.id)) {
            visitedComponent.add(nb.id);
            component.push(nb);
          }
        }
      }
    }

    if (!touchesAnyMachine && !hasAnyRepairInComponent) {
      for (let i = 0; i < component.length; i++) {
        const cm = component[i];
        if (!selectedBelts.has(cm.id) || findingsByMachine.has(cm.id)) continue;
        findingsByMachine.set(cm.id, {
          machineId: cm.id,
          gx: cm.gx,
          gz: cm.gz,
          kind: 'unused_disconnected',
          currentDir: cm.dir,
          hasItems: cm.beltItems.length > 0,
          itemCount: cm.beltItems.length,
          reason: 'Disconnected belt with no producers, consumers, or inserters',
        });
      }
    }
  }

  // 6. Pass D (optional) — Prune dead-end belt spurs attached to live lines
  //    Iteratively peels selected plain belts that are NOT touched by any machine/inserter
  //    and have zero remaining downstream belt feeds (or zero remaining upstream feeds) using
  //    post-repair directions so a broken belt inside a live trunk is repaired rather than peeled.
  if (pruneDeadEndSpurs) {
    const isRemovedByFinding = (id: number): boolean => {
      const f = findingsByMachine.get(id);
      return Boolean(f && isUnusedCleanupFindingKind(f.kind));
    };
    const getEffectiveDir = (bm: BeltPlannerMachineView): CapytorioDirection =>
      findingsByMachine.get(bm.id)?.suggestedDir ?? bm.dir;

    const prunedIds = new Set<number>();
    let changed = true;
    let safetyIter = 0;
    while (changed && safetyIter < 128) {
      changed = false;
      safetyIter++;
      for (const m of selectedBelts.values()) {
        if (m.type !== 'belt') continue;
        if (findingsByMachine.has(m.id) || prunedIds.has(m.id)) continue;
        if (machineTouchedTiles.has(coordKey(m.gx, m.gz))) continue;

        // Count active downstream neighbors (respecting repaired directions on neighbors)
        const downIds = new Set<number>();
        collectDownstreamBeltNeighbors(engine, m, downScratch);
        for (let i = 0; i < downScratch.length; i++) {
          const nb = downScratch[i];
          if (!prunedIds.has(nb.id) && !isRemovedByFinding(nb.id)) downIds.add(nb.id);
        }
        const fwdNb = engine.getMachineAt(
          m.gx + CAPYTORIO_DIR_DX[m.dir],
          m.gz + CAPYTORIO_DIR_DZ[m.dir]
        );
        if (
          fwdNb &&
          isBeltNetworkTransportMachine(fwdNb) &&
          !prunedIds.has(fwdNb.id) &&
          !isRemovedByFinding(fwdNb.id) &&
          (fwdNb.type !== 'belt' || getEffectiveDir(fwdNb) !== oppositeCapytorioDir(m.dir))
        ) {
          downIds.add(fwdNb.id);
        }

        // Count active upstream neighbors (respecting repaired directions on neighbors)
        const upIds = new Set<number>();
        collectUpstreamBeltNeighbors(engine, m, upScratch);
        for (let i = 0; i < upScratch.length; i++) {
          const nb = upScratch[i];
          if (!prunedIds.has(nb.id) && !isRemovedByFinding(nb.id)) upIds.add(nb.id);
        }
        for (let d = 0 as CapytorioDirection; d < 4; d = (d + 1) as CapytorioDirection) {
          const nb = engine.getMachineAt(m.gx + CAPYTORIO_DIR_DX[d], m.gz + CAPYTORIO_DIR_DZ[d]);
          if (
            nb &&
            nb.type === 'belt' &&
            !prunedIds.has(nb.id) &&
            !isRemovedByFinding(nb.id) &&
            getEffectiveDir(nb) === oppositeCapytorioDir(d)
          ) {
            upIds.add(nb.id);
          }
        }

        const activeDown = downIds.size;
        const activeUp = upIds.size;
        const isDeadEndTail = activeDown === 0 && activeUp <= 1;
        const isUnfedStub = activeUp === 0 && activeDown <= 1;
        if (isDeadEndTail || isUnfedStub) {
          const hasItems = m.beltItems.length > 0;
          // Do not cascade-peel upstream belts feeding into a belt protected by Keep w/ Items
          if (!(keepBeltsWithItems && hasItems)) {
            prunedIds.add(m.id);
            changed = true;
          }
          findingsByMachine.set(m.id, {
            machineId: m.id,
            gx: m.gx,
            gz: m.gz,
            kind: 'unused_spur',
            currentDir: m.dir,
            hasItems,
            itemCount: m.beltItems.length,
            reason: isDeadEndTail
              ? 'Dead-end belt spur with no downstream machine or belt'
              : 'Unfed belt spur with no upstream producer or belt',
          });
        }
      }
    }
  }

  const findings = Array.from(findingsByMachine.values()).sort((a, b) =>
    a.gz !== b.gz ? a.gz - b.gz : a.gx - b.gx
  );

  return {
    active: true,
    area,
    bounds,
    findings,
    fixBroken,
    removeUnused,
    keepBeltsWithItems,
    pruneDeadEndSpurs,
    summary: recomputeBeltCleanupSummary(findings, fixBroken, removeUnused, keepBeltsWithItems),
  };
}
