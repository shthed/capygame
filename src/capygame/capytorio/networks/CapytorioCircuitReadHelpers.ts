import type { CapytorioDirection, CapytorioItemId } from '../core/CapytorioData';
import { encodeQualityItemKey, type CapytorioQualityId } from './CapytorioQualitySystem';

const DIR_DX: readonly number[] = [0, 1, 0, -1];
const DIR_DZ: readonly number[] = [-1, 0, 1, 0];

export interface WholeBeltMachineLike {
  id: number;
  type: string;
  gx: number;
  gz: number;
  dir: CapytorioDirection;
  beltItems?: ReadonlyArray<{
    item: CapytorioItemId;
    quality?: CapytorioQualityId;
    stackCount?: number;
  }>;
  _cachedFrontTarget?: WholeBeltMachineLike | null;
  _cachedIsContinuousBeltFront?: boolean;
  _cachedTunnelRole?: 'input' | 'output';
  _cachedTunnelPartner?: WholeBeltMachineLike | null;
}

/**
 * Factorio 2.0 Whole-Belt cached segment resolver.
 *
 * Groups contiguous 1-to-1 transport belt chains AND paired underground belt spans
 * (`tunnel` input <-> `tunnel` output) into cached segments invalidated ONLY on
 * `topologyRevision` changes. Stops cleanly at splitters and multi-feeder / side-load merges
 * so 60 UPS whole-belt circuit readouts are O(1) segment lookup with zero per-tick allocations.
 */
export class CapytorioWholeBeltCache {
  private cachedTopoRev = -1;
  private readonly segmentByMachineId = new Map<number, WholeBeltMachineLike[]>();
  private readonly totalsScratch = new Map<string, number>();

  public invalidate(): void {
    this.cachedTopoRev = -1;
  }

  public ensureBuilt(
    beltLikeMachines: ReadonlyArray<WholeBeltMachineLike>,
    getMachineAt: (gx: number, gz: number) => WholeBeltMachineLike | undefined,
    resolveTunnelTopology: (m: WholeBeltMachineLike, topoRev: number) => void,
    topoRev: number
  ): void {
    if (this.cachedTopoRev === topoRev) return;
    this.cachedTopoRev = topoRev;
    this.segmentByMachineId.clear();

    if (beltLikeMachines.length === 0) return;

    // 1. Collect candidate forward links (1-to-1 belt -> belt, belt -> tunnel input,
    //    tunnel input -> paired tunnel output, tunnel output -> continuous front belt/tunnel)
    //    while counting incoming feed edges per node so multi-feeder merges & side-loads split segments.
    const nextById = new Map<number, WholeBeltMachineLike>();
    const inFeedCount = new Map<number, number>();
    const prevById = new Map<number, WholeBeltMachineLike>();

    const recordLink = (from: WholeBeltMachineLike, to: WholeBeltMachineLike) => {
      nextById.set(from.id, to);
      const count = (inFeedCount.get(to.id) ?? 0) + 1;
      inFeedCount.set(to.id, count);
      if (count === 1) {
        prevById.set(to.id, from);
      } else {
        prevById.delete(to.id);
      }
    };

    for (let i = 0; i < beltLikeMachines.length; i++) {
      const m = beltLikeMachines[i];
      if (m.type === 'belt') {
        const ft = m._cachedFrontTarget;
        if (!ft) continue;
        if (ft.type === 'belt') {
          if (m._cachedIsContinuousBeltFront) {
            recordLink(m, ft);
          } else {
            // Side-loading belt feeding perpendicular into ft splits the whole-belt segment at ft
            inFeedCount.set(ft.id, (inFeedCount.get(ft.id) ?? 0) + 2);
            prevById.delete(ft.id);
          }
        } else if (m._cachedIsContinuousBeltFront && ft.type === 'tunnel' && ft.dir === m.dir) {
          resolveTunnelTopology(ft, topoRev);
          if (ft._cachedTunnelRole !== 'output') {
            recordLink(m, ft);
          }
        }
      } else if (m.type === 'tunnel') {
        resolveTunnelTopology(m, topoRev);
        if (m._cachedTunnelRole !== 'output') {
          const partner = m._cachedTunnelPartner;
          if (partner && partner.type === 'tunnel') {
            resolveTunnelTopology(partner, topoRev);
            if (partner._cachedTunnelRole === 'output') {
              recordLink(m, partner);
            }
          }
        } else {
          // Output tunnel exits straight forward into the next belt or input tunnel
          const nx = m.gx + DIR_DX[m.dir];
          const nz = m.gz + DIR_DZ[m.dir];
          const ft = getMachineAt(nx, nz);
          if (ft && ft.type === 'belt') {
            // Only continuous if the belt accepts straight-ahead from this tunnel; perpendicular exit is a side-load split
            const ftDx = DIR_DX[ft.dir];
            const ftDz = DIR_DZ[ft.dir];
            const relX = m.gx - ft.gx;
            const relZ = m.gz - ft.gz;
            if (relX === -ftDx && relZ === -ftDz) {
              recordLink(m, ft);
            } else {
              inFeedCount.set(ft.id, (inFeedCount.get(ft.id) ?? 0) + 2);
              prevById.delete(ft.id);
            }
          } else if (ft && ft.type === 'tunnel' && ft.dir === m.dir) {
            resolveTunnelTopology(ft, topoRev);
            if (ft._cachedTunnelRole !== 'output') {
              recordLink(m, ft);
            }
          }
        }
      }
    }

    // Remove any forward link pointing into a multi-feeder merge (side-load / T-junction)
    for (const [fromId, toNode] of nextById) {
      if ((inFeedCount.get(toNode.id) ?? 0) > 1) {
        nextById.delete(fromId);
      }
    }

    // 2. Build contiguous segments by walking upstream from each segment tail/head
    const visited = new Set<number>();
    const buildSegmentFrom = (start: WholeBeltMachineLike) => {
      // Walk upstream to true segment start (breaking on cycle)
      let head = start;
      let guard = 0;
      while (guard < 4096) {
        const prev = prevById.get(head.id);
        if (!prev || visited.has(prev.id) || prev.id === start.id) break;
        head = prev;
        guard++;
      }
      const members: WholeBeltMachineLike[] = [];
      let cur: WholeBeltMachineLike | undefined = head;
      while (cur && !visited.has(cur.id)) {
        visited.add(cur.id);
        members.push(cur);
        cur = nextById.get(cur.id);
      }
      for (let i = 0; i < members.length; i++) {
        this.segmentByMachineId.set(members[i].id, members);
      }
    };

    for (let i = 0; i < beltLikeMachines.length; i++) {
      const m = beltLikeMachines[i];
      if (m.type !== 'belt' && m.type !== 'tunnel') continue;
      if (!visited.has(m.id)) {
        buildSegmentFrom(m);
      }
    }
  }

  public getSegmentMembers(machineId: number): ReadonlyArray<WholeBeltMachineLike> | undefined {
    return this.segmentByMachineId.get(machineId);
  }

  /**
   * Zero-allocation readout summing all items across the cached whole-belt segment
   * containing `machineId`.
   */
  public forEachWholeBeltItem(
    machineId: number,
    emitCb: (signalKey: string, count: number) => void
  ): void {
    const members = this.segmentByMachineId.get(machineId);
    if (!members || members.length === 0) return;
    const totals = this.totalsScratch;
    totals.clear();
    for (let i = 0; i < members.length; i++) {
      const items = members[i].beltItems;
      if (!items || items.length === 0) continue;
      for (let b = 0; b < items.length; b++) {
        const bi = items[b];
        const key = encodeQualityItemKey(bi.item, bi.quality);
        totals.set(key, (totals.get(key) ?? 0) + (bi.stackCount ?? 1));
      }
    }
    for (const [sigKey, count] of totals) {
      if (count > 0) emitCb(sigKey, count);
    }
  }
}

export interface ResourceTileSample {
  resource: CapytorioItemId;
  richness: number;
}

export interface DrillResourceEntry {
  resource: CapytorioItemId;
  amount: number;
}

const MAX_PATCH_BFS_TILES = 4096;

function packTileCoord(gx: number, gz: number): number {
  return ((gx + 32768) << 16) | ((gz + 32768) & 0xffff);
}

function isFluidResourceId(resource: CapytorioItemId): boolean {
  return (
    resource === 'crude_oil' ||
    resource === 'sulfuric_acid' ||
    resource === 'lithium_brine' ||
    resource === 'fluorine'
  );
}

/**
 * Cached Mining Drill & Pumpjack resource readout helper supporting Factorio 2.0's
 * `this_miner` (tiles beneath footprint) and `entire_patch` (contiguous flood-fill patch).
 *
 * Invalidated only on `topologyRevision` or `oreDepletionRevision`, keeping 60 UPS readouts O(1)
 * with strictly zero per-tick allocations via integer cache keys.
 */
export class CapytorioDrillResourceCache {
  private cachedTopoRev = -1;
  private cachedDepletionRev = -1;
  private readonly cache = new Map<number, DrillResourceEntry[]>();
  private readonly visitedScratch = new Set<number>();
  private readonly queueGx: number[] = [];
  private readonly queueGz: number[] = [];
  private readonly sumByResourceScratch = new Map<CapytorioItemId, number>();

  public invalidate(): void {
    this.cachedTopoRev = -1;
    this.cachedDepletionRev = -1;
    this.cache.clear();
  }

  public getResourcesForDrill(
    machineId: number,
    gx: number,
    gz: number,
    width: number,
    height: number,
    mode: 'this_miner' | 'entire_patch',
    isPumpjack: boolean,
    getResourceAt: (tx: number, tz: number) => ResourceTileSample | null,
    samplePumpjackFluid: (tx: number, tz: number) => CapytorioItemId | null,
    topoRev: number,
    depletionRev: number
  ): ReadonlyArray<DrillResourceEntry> {
    if (this.cachedTopoRev !== topoRev || this.cachedDepletionRev !== depletionRev) {
      this.cachedTopoRev = topoRev;
      this.cachedDepletionRev = depletionRev;
      this.cache.clear();
    }

    const cacheKey = machineId * 2 + (mode === 'entire_patch' ? 1 : 0);
    const existing = this.cache.get(cacheKey);
    if (existing) return existing;

    const sums = this.sumByResourceScratch;
    sums.clear();

    if (isPumpjack) {
      // Pumpjack sits strictly over a fluid geyser tile (crude_oil, sulfuric_acid, lithium_brine, fluorine)
      let foundFluid: CapytorioItemId | null = null;
      let totalYield = 0;
      for (let dz = 0; dz < height; dz++) {
        for (let dx = 0; dx < width; dx++) {
          const sample = getResourceAt(gx + dx, gz + dz);
          if (!sample || sample.richness <= 0 || !isFluidResourceId(sample.resource)) continue;
          const fluidId = samplePumpjackFluid(gx + dx, gz + dz) ?? sample.resource;
          if (fluidId) {
            foundFluid = fluidId;
            totalYield += Math.max(1, Math.floor(sample.richness));
          }
        }
      }
      if (foundFluid && totalYield > 0) {
        if (mode === 'entire_patch') {
          // Include nearby fluid geyser tiles of the same fluid in a 16-tile radius (never solid ores)
          const visited = this.visitedScratch;
          visited.clear();
          totalYield = 0;
          for (let dz = -16; dz <= height + 15; dz++) {
            for (let dx = -16; dx <= width + 15; dx++) {
              const tx = gx + dx;
              const tz = gz + dz;
              const sample = getResourceAt(tx, tz);
              if (!sample || sample.richness <= 0 || !isFluidResourceId(sample.resource)) continue;
              const tileFluid = samplePumpjackFluid(tx, tz) ?? sample.resource;
              if (tileFluid === foundFluid) {
                const pk = packTileCoord(tx, tz);
                if (!visited.has(pk)) {
                  visited.add(pk);
                  totalYield += Math.max(1, Math.floor(sample.richness));
                }
              }
            }
          }
        }
        sums.set(foundFluid, totalYield);
      }
    } else if (mode === 'this_miner') {
      for (let dz = 0; dz < height; dz++) {
        for (let dx = 0; dx < width; dx++) {
          const sample = getResourceAt(gx + dx, gz + dz);
          if (sample && sample.richness > 0 && !isFluidResourceId(sample.resource)) {
            sums.set(
              sample.resource,
              (sums.get(sample.resource) ?? 0) + Math.floor(sample.richness)
            );
          }
        }
      }
    } else {
      // Contiguous 8-neighbor BFS flood-fill starting from every distinct solid ore beneath this drill
      const visited = this.visitedScratch;
      visited.clear();
      const qx = this.queueGx;
      const qz = this.queueGz;

      for (let dz = 0; dz < height; dz++) {
        for (let dx = 0; dx < width; dx++) {
          const sx = gx + dx;
          const sz = gz + dz;
          const seed = getResourceAt(sx, sz);
          if (!seed || seed.richness <= 0 || isFluidResourceId(seed.resource)) continue;
          const targetRes = seed.resource;
          const seedKey = packTileCoord(sx, sz);
          if (visited.has(seedKey)) continue;

          visited.add(seedKey);
          qx.length = 0;
          qz.length = 0;
          qx.push(sx);
          qz.push(sz);
          let head = 0;
          let count = 0;
          let patchSum = 0;

          while (head < qx.length && count < MAX_PATCH_BFS_TILES) {
            const cx = qx[head];
            const cz = qz[head];
            head++;
            const cur = getResourceAt(cx, cz);
            if (!cur || cur.richness <= 0 || cur.resource !== targetRes) continue;
            patchSum += Math.floor(cur.richness);
            count++;

            for (let oz = -1; oz <= 1; oz++) {
              for (let ox = -1; ox <= 1; ox++) {
                if (ox === 0 && oz === 0) continue;
                const nx = cx + ox;
                const nz = cz + oz;
                const nk = packTileCoord(nx, nz);
                if (visited.has(nk)) continue;
                const neighbor = getResourceAt(nx, nz);
                if (neighbor && neighbor.richness > 0 && neighbor.resource === targetRes) {
                  visited.add(nk);
                  qx.push(nx);
                  qz.push(nz);
                }
              }
            }
          }

          if (patchSum > 0) {
            sums.set(targetRes, (sums.get(targetRes) ?? 0) + patchSum);
          }
        }
      }
    }

    const result: DrillResourceEntry[] = [];
    for (const [resource, amount] of sums) {
      if (amount > 0) result.push({ resource, amount });
    }
    this.cache.set(cacheKey, result);
    return result;
  }
}
