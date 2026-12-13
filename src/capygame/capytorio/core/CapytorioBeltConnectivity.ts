/**
 * Canonical belt-to-belt connectivity and underground tunnel-span safety predicates.
 *
 * Shared by:
 *  - `CapytorioFactoryEngine` (runtime item handoff acceptance)
 *  - `CapytorioBeltNetworkAnalyzer` (downstream/upstream graph tracing, highlights, cleanup)
 *  - `CapytorioBeltPlanner` (A* tunnel jumps & replaceExisting chain walk)
 *  - `CapytorioSmartDragController` (smart belt auto-jump & underground drag safety)
 *
 * Keeping a single source of truth eliminates analyzer-vs-engine graph drift (L-5)
 * and guarantees smart-drag underground spans match planner collision safety (L-7).
 */

import type { CapytorioDirection } from './CapytorioData';
import { resolveUndergroundVariantItemId } from './CapytorioBeltTiers';
import {
  CAPYTORIO_DIR_DX,
  CAPYTORIO_DIR_DZ,
  computeSplitterPortsInto,
  type SplitterPortCoords,
} from './CapytorioLogisticsMath';

export interface BeltConnectivityMachineView {
  readonly id: number;
  readonly type: string;
  readonly gx: number;
  readonly gz: number;
  readonly dir: CapytorioDirection;
  readonly variantItemId?: string;
}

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

export function isBeltTransportMachine(
  m: Pick<BeltConnectivityMachineView, 'type'> | undefined
): boolean {
  return Boolean(m && (m.type === 'belt' || m.type === 'tunnel' || m.type === 'splitter'));
}

/**
 * Canonical runtime predicate: can a belt/tunnel/splitter tile at `(fromGx, fromGz)`
 * physically feed items into `target`?
 *
 * Mirrors `CapytorioFactoryEngine.tryAcceptItemIntoTargetCore` for non-inserter belt transfers:
 * - `belt`: rejects head-on feed into its front exit; accepts rear inline and perpendicular side-loading.
 * - `tunnel`: accepts paired underground handoff; otherwise rejects head-on feed into its front exit
 *   AND rejects rear inline feed into the closed rear bulkhead of an `'output'` tunnel; accepts
 *   inline behind an `'input'` tunnel and perpendicular side-loading into either hood.
 * - `splitter`: rejects head-on feed into its front output ports (`leftOut` / `rightOut`);
 *   accepts rear inputs and perpendicular side approaches.
 */
export function canBeltTileAcceptFrom<T extends BeltConnectivityMachineView>(
  target: T,
  fromGx: number,
  fromGz: number,
  getTunnelRole: (m: T) => 'input' | 'output',
  isPairedTunnelHandoff: boolean = false
): boolean {
  if (target.type === 'belt') {
    const tDx = CAPYTORIO_DIR_DX[target.dir];
    const tDz = CAPYTORIO_DIR_DZ[target.dir];
    const relX = fromGx - target.gx;
    const relZ = fromGz - target.gz;
    // Reject head-on feed into the front exit of an opposing belt
    return !(relX === tDx && relZ === tDz);
  }

  if (target.type === 'tunnel') {
    if (isPairedTunnelHandoff) return true;
    const tDx = CAPYTORIO_DIR_DX[target.dir];
    const tDz = CAPYTORIO_DIR_DZ[target.dir];
    const relX = fromGx - target.gx;
    const relZ = fromGz - target.gz;
    // Reject head-on feed into the front exit of a tunnel
    if (relX === tDx && relZ === tDz) return false;
    // Reject rear inline feed through the closed bulkhead of an output tunnel
    if (getTunnelRole(target) === 'output' && relX === -tDx && relZ === -tDz) {
      return false;
    }
    return true;
  }

  if (target.type === 'splitter') {
    computeSplitterPortsInto(target.gx, target.gz, target.dir, _splitterScratch);
    // Reject head-on feed into the splitter's front exit ports
    if (
      (fromGx === _splitterScratch.leftOutGx && fromGz === _splitterScratch.leftOutGz) ||
      (fromGx === _splitterScratch.rightOutGx && fromGz === _splitterScratch.rightOutGz)
    ) {
      return false;
    }
    return true;
  }

  return false;
}

/**
 * Canonical directional feed predicate between two transport machines (`src` -> `target`)
 * exiting from tile `(fromGx, fromGz)` (for belts/tunnels this is `(src.gx, src.gz)`;
 * for splitters this is either its left or right occupied half).
 */
export function canBeltFeedTarget<T extends BeltConnectivityMachineView>(
  src: T,
  target: T,
  fromGx: number,
  fromGz: number,
  getTunnelRole: (m: T) => 'input' | 'output',
  getTunnelPartner: (m: T) => T | null
): boolean {
  if (src.id === target.id || !isBeltTransportMachine(src) || !isBeltTransportMachine(target)) {
    return false;
  }
  if (src.type === 'tunnel' && getTunnelRole(src) === 'input') {
    if (target.type !== 'tunnel' || getTunnelRole(target) !== 'output') {
      return false;
    }
    const partner = getTunnelPartner(src);
    return Boolean(partner && partner.id === target.id);
  }
  return canBeltTileAcceptFrom(target, fromGx, fromGz, getTunnelRole, false);
}

export interface TunnelSpanSafetyQuery<T extends BeltConnectivityMachineView> {
  readonly getMachineAt: (gx: number, gz: number) => T | undefined;
  readonly getTunnelRole: (m: T) => 'input' | 'output';
  readonly getTunnelPartner: (m: T) => T | null;
  readonly entryGx: number;
  readonly entryGz: number;
  readonly dir: CapytorioDirection;
  readonly span: number;
  readonly undergroundToolId: string;
  readonly maxCenterSpan: number;
  readonly replaceableIds?: ReadonlySet<number>;
  readonly requireObstacle?: boolean;
  readonly isObstacleTile?: (gx: number, gz: number) => boolean;
  readonly bounds?: {
    readonly minX: number;
    readonly maxX: number;
    readonly minZ: number;
    readonly maxZ: number;
  };
}

/**
 * Checks whether placing a matched underground belt pair from `(entryGx, entryGz)`
 * to `(entryGx + dx * span, entryGz + dz * span)` along `dir` is safe from:
 * 1. Collinear same-tier, same-direction tunnels interleaved inside `(1 .. span - 1)`.
 * 2. Unpaired collinear same-tier, same-direction `'input'` tunnels before entry or
 *    `'output'` tunnels after exit within `maxCenterSpan` that could hijack pairing.
 * 3. Optional obstacle requirement (used by A* belt planner to avoid wasting tunnels on empty grass).
 */
export function isTunnelSpanSafe<T extends BeltConnectivityMachineView>(
  query: TunnelSpanSafetyQuery<T>
): boolean {
  const {
    getMachineAt,
    getTunnelRole,
    getTunnelPartner,
    entryGx,
    entryGz,
    dir,
    span,
    undergroundToolId,
    maxCenterSpan,
    replaceableIds,
    requireObstacle = false,
    isObstacleTile,
    bounds,
  } = query;

  if (span < 2 || span > maxCenterSpan) return false;
  const dx = CAPYTORIO_DIR_DX[dir];
  const dz = CAPYTORIO_DIR_DZ[dir];

  let hasObstacle = !requireObstacle;
  for (let step = 1; step < span; step++) {
    const mx = entryGx + dx * step;
    const mz = entryGz + dz * step;
    if (bounds && (mx < bounds.minX || mx > bounds.maxX || mz < bounds.minZ || mz > bounds.maxZ)) {
      return false;
    }
    if (requireObstacle && isObstacleTile && isObstacleTile(mx, mz)) {
      hasObstacle = true;
    }
    const occ = getMachineAt(mx, mz);
    if (
      occ &&
      (!replaceableIds || !replaceableIds.has(occ.id)) &&
      occ.type === 'tunnel' &&
      occ.dir === dir &&
      resolveUndergroundVariantItemId(occ.variantItemId) === undergroundToolId
    ) {
      return false;
    }
  }
  if (!hasObstacle) return false;

  const exitGx = entryGx + dx * span;
  const exitGz = entryGz + dz * span;
  for (let step = 1; step <= maxCenterSpan; step++) {
    const pre = getMachineAt(entryGx - dx * step, entryGz - dz * step);
    if (
      pre &&
      (!replaceableIds || !replaceableIds.has(pre.id)) &&
      pre.type === 'tunnel' &&
      pre.dir === dir &&
      resolveUndergroundVariantItemId(pre.variantItemId) === undergroundToolId &&
      getTunnelRole(pre) === 'input' &&
      !getTunnelPartner(pre)
    ) {
      return false;
    }
    const post = getMachineAt(exitGx + dx * step, exitGz + dz * step);
    if (
      post &&
      (!replaceableIds || !replaceableIds.has(post.id)) &&
      post.type === 'tunnel' &&
      post.dir === dir &&
      resolveUndergroundVariantItemId(post.variantItemId) === undergroundToolId &&
      getTunnelRole(post) === 'output' &&
      !getTunnelPartner(post)
    ) {
      return false;
    }
  }

  return true;
}
