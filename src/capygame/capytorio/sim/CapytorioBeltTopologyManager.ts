import { packNumericTileKey } from '../../engine/SpatialHashGrid2D';
import {
  CAPYTORIO_TILE_SIZE,
  type CapytorioDirection,
  type CapytorioItemId,
} from '../core/CapytorioData';
import { CAPYTORIO_BELT_ITEMS_PER_LANE } from '../core/CapytorioSimConstants';
import {
  CAPYTORIO_DIR_DX,
  CAPYTORIO_DIR_DZ,
  type SplitterPortCoords,
} from '../core/CapytorioLogisticsMath';
import {
  getBeltTierMaxCenterSpan,
  resolveUndergroundVariantItemId,
} from '../core/CapytorioBeltTiers';
import {
  decodeQualityItemKey,
  type CapytorioQualityId,
} from '../networks/CapytorioQualitySystem';
import {
  BELT_SIDE_GLIDE_SEAM_DIST_M,
  CAPYTORIO_BELT_HALF_ITEM_M,
  CAPYTORIO_BELT_ITEM_SPACING_M,
  GapTransportLineState,
  getBeltLaneArcMeters,
  getBeltLaneCapacity,
  stepGapEncodedTransportLine,
  type GapBeltHeadTransferHooks,
} from './CapytorioBeltTransportLine';
import type { CapytorioBeltSlopeInfo } from '../mapgen/CapytorioTerrainRelief';
import type { CapytorioSausageDogSystemHandle } from '../dogs/CapytorioDogContracts';
import type {
  CapytorioBeltCurveShape,
  CapytorioBeltItem,
  CapytorioBeltTransportLine,
  CapytorioMachine,
} from './CapytorioFactoryEngine';

const _decodeKeyScratch: { itemId: CapytorioItemId; quality: CapytorioQualityId } = {
  itemId: '' as CapytorioItemId,
  quality: 'normal',
};

export interface TunnelParityScanResult {
  role: 'input' | 'output';
  partner: CapytorioMachine | null;
}

const _tunnelParityScratch: TunnelParityScanResult = {
  role: 'input',
  partner: null,
};

const _beltStepResultScratch = { awakeBeltTiles: 0, awakeLines: 0 };

/**
 * Canonical zero-allocation 32-hop collinear underground-belt chain parity walk.
 * Shared by tunnel topology resolution, smart-placement ghost preview, and sausage-dog tunnel traversal.
 * Even upstream collinear same-tier/same-dir tunnel count => entrance (`input`, partnered with next downstream),
 * odd upstream count => exit (`output`, partnered with nearest upstream).
 */
export function scanCollinearTunnelParity(
  getMachineAt: (gx: number, gz: number) => CapytorioMachine | undefined,
  gx: number,
  gz: number,
  dir: CapytorioDirection,
  tunnelVariant: string,
  out: TunnelParityScanResult
): TunnelParityScanResult {
  const maxSpan = getBeltTierMaxCenterSpan(tunnelVariant);
  const dx = CAPYTORIO_DIR_DX[dir];
  const dz = CAPYTORIO_DIR_DZ[dir];

  let upstreamCount = 0;
  let nearestUpstream: CapytorioMachine | null = null;
  let curGx = gx;
  let curGz = gz;
  for (let hop = 0; hop < 32; hop++) {
    let foundPrev = false;
    for (let dist = 1; dist <= maxSpan; dist++) {
      const prevM = getMachineAt(curGx - dx * dist, curGz - dz * dist);
      if (
        prevM &&
        prevM.type === 'tunnel' &&
        prevM.dir === dir &&
        resolveUndergroundVariantItemId(prevM.variantItemId) === tunnelVariant
      ) {
        if (upstreamCount === 0) nearestUpstream = prevM;
        upstreamCount++;
        curGx = prevM.gx;
        curGz = prevM.gz;
        foundPrev = true;
        break;
      }
    }
    if (!foundPrev) break;
  }

  if ((upstreamCount & 1) === 1) {
    out.role = 'output';
    out.partner = nearestUpstream;
    return out;
  }

  let exitFound: CapytorioMachine | null = null;
  for (let dist = 1; dist <= maxSpan; dist++) {
    const exitM = getMachineAt(gx + dx * dist, gz + dz * dist);
    if (
      exitM &&
      exitM.type === 'tunnel' &&
      exitM.dir === dir &&
      resolveUndergroundVariantItemId(exitM.variantItemId) === tunnelVariant
    ) {
      exitFound = exitM;
      break;
    }
  }
  out.role = 'input';
  out.partner = exitFound;
  return out;
}

export interface CapytorioBeltTopologyHost {
  readonly beltEndSpillEnabled: boolean;
  readonly beltLikeStepList: CapytorioMachine[];
  beltLinesGroundRev: number;
  beltLinesTopoRev: number;
  beltMutationRev: number;
  readonly beltSlopeScratch: CapytorioBeltSlopeInfo;
  beltTopologyFullRebuild: boolean;
  readonly beltTransportLines: CapytorioBeltTransportLine[];
  readonly dirtyBeltSeedLines: Set<CapytorioBeltTransportLine>;
  readonly dirtyBeltSeedTiles: Set<number>;
  readonly beltGlobalGroundRevision?: number;
  readonly groundHeightRevision: number;
  readonly wakeCacheEpoch?: number;
  lastBeltJamCount: number;
  readonly machineByIdMap: Map<number, CapytorioMachine>;
  readonly machineListDirty: boolean;
  nextBeltItemUid: number;
  readonly occupancyGridByNum: Map<number, CapytorioMachine>;
  readonly sausageDogSystem: CapytorioSausageDogSystemHandle | null;
  readonly simElapsedSec: number;
  readonly simTickCounter: number;
  readonly sleepWakeEnabled: boolean;
  spilledSpatialGridDirty: boolean;
  readonly topologyRevision: number;
  readonly useGapEncodedBelts: boolean;
  hasAnyCircuitWires?(): boolean;
  ensureMachineList(): void;
  getBeltTileSlopeInfo(m: CapytorioMachine, out: CapytorioBeltSlopeInfo): CapytorioBeltSlopeInfo;
  getCachedBeltCurveShape(m: CapytorioMachine, topoRev: number): CapytorioBeltCurveShape;
  getMachineAt(gx: number, gz: number): CapytorioMachine | undefined;
  getSplitterPortsScratch(m: CapytorioMachine): SplitterPortCoords;
  isMachineBeltTileJammed(m: CapytorioMachine): boolean;
  spawnSpilledItemFromBelt(
    belt: CapytorioMachine,
    curveShape: CapytorioBeltCurveShape,
    lane: 0 | 1,
    item: CapytorioItemId,
    tileBeltRate: number,
    pushedFromBehind: boolean
  ): void;
  tryAcceptItemIntoTarget(
    target: CapytorioMachine,
    item: CapytorioItemId,
    dropFromGx: number,
    dropFromGz: number,
    preferredLane?: 0 | 1,
    carryoverProgress?: number,
    isInserterDrop?: boolean,
    stackCount?: number,
    spoilage01?: number,
    initialSideRemainM?: number
  ): boolean;
  wakeMachine(m: CapytorioMachine): void;
  wakeMachineAndNeighbors(m: CapytorioMachine): void;
  wakeNeighborsAroundTile(gx: number, gz: number, radius?: number): void;
}

export class CapytorioBeltTopologyManager {
  private readonly beltLineBeltsScratch: CapytorioMachine[] = [];
  private readonly beltLineInFeedScratch = new Map<number, number>();
  private readonly beltLineSingleBackScratch = new Map<number, CapytorioMachine>();
  private readonly beltLineVisitedScratch = new Set<number>();
  private readonly beltLinePrevByHeadScratch = new Map<number, CapytorioBeltTransportLine>();
  private readonly beltLineAffectedIdxScratch = new Set<number>();
  private readonly beltLineAffectedBeltIdsScratch = new Set<number>();
  private readonly splitterTrackMaxScratch = new Float64Array(4);
  private readonly splitterInTrackMaxScratch = new Float64Array(4);
  private readonly splitterTrackCountScratch = new Int32Array(4);
  private readonly continuousHandoffScratch: {
    continuous: boolean;
    curve: CapytorioBeltCurveShape;
    splitterSide: 0 | 1;
  } = { continuous: false, curve: 'straight', splitterSide: 0 };
  private gapStepTopoRev = 0;
  private readonly boundGetMachineAt: (gx: number, gz: number) => CapytorioMachine | undefined;
  private readonly gapIsTileJammedFn: (m: CapytorioMachine) => boolean;
  private readonly gapGetCurveFn: (m: CapytorioMachine) => CapytorioBeltCurveShape;
  private readonly gapGetSlopeSpeedFn: (m: CapytorioMachine) => number;
  private readonly gapBeltHooks: GapBeltHeadTransferHooks;

  constructor(private readonly host: CapytorioBeltTopologyHost) {
    this.boundGetMachineAt = (gx, gz) => this.host.getMachineAt(gx, gz);
    this.gapIsTileJammedFn = (m) => this.host.isMachineBeltTileJammed(m);
    this.gapGetCurveFn = (m) => this.host.getCachedBeltCurveShape(m, this.gapStepTopoRev);
    this.gapGetSlopeSpeedFn = (m) => {
      const slopeRev = this.host.beltGlobalGroundRevision ?? this.host.groundHeightRevision;
      if (m._cachedBeltSlopeRev !== slopeRev) {
        const sInfo = this.host.getBeltTileSlopeInfo(m, this.host.beltSlopeScratch);
        m._cachedBeltSlopeSpeedMult = sInfo.speedMult;
        m._cachedBeltBucketGrowth01 = sInfo.bucketGrowth01;
        m._cachedBeltSlopeRev = slopeRev;
      }
      return m._cachedBeltSlopeSpeedMult ?? 1.0;
    };
    this.gapBeltHooks = {
      simTickCounter: 0,
      beltEndSpillEnabled: false,
      getFrontTarget: (headTile) => headTile._cachedFrontTarget ?? undefined,
      isContinuousFront: (headTile) => Boolean(headTile._cachedIsContinuousBeltFront),
      getFrontCurve: (headTile) => headTile._cachedFrontCurve ?? 'straight',
      getFrontSplitterSide: (headTile) => (headTile._cachedFrontSplitterSide === 1 ? 1 : 0),
      computeSideLoadFeederLaneMax: this.computeSideLoadFeederLaneMax.bind(this),
      tryAcceptItemIntoTarget: this.host.tryAcceptItemIntoTarget,
      wakeNeighborsAroundTile: this.host.wakeNeighborsAroundTile,
      wakeMachineAndNeighbors: this.host.wakeMachineAndNeighbors,
      allocBeltItemUid: () => this.host.nextBeltItemUid++,
      onSpillHeadItem: (headTile, curve, lane, item, tileBeltRate, pushedFromBehind) => {
        this.host.spawnSpilledItemFromBelt(headTile, curve, lane, item.item, tileBeltRate, pushedFromBehind);
        this.host.spilledSpatialGridDirty = true;
      },
    };
  }

  public resolveTunnelTopology(m: CapytorioMachine, topoRev: number): void {
    if (m._simTopoRev === topoRev) return;
    const tunnelVariant = resolveUndergroundVariantItemId(m.variantItemId);
    const dx = CAPYTORIO_DIR_DX[m.dir];
    const dz = CAPYTORIO_DIR_DZ[m.dir];
    const scan = scanCollinearTunnelParity(
      this.boundGetMachineAt,
      m.gx,
      m.gz,
      m.dir,
      tunnelVariant,
      _tunnelParityScratch
    );

    if (scan.role === 'output') {
      m._cachedTunnelRole = 'output';
      m._cachedTunnelPartner = scan.partner;
      m._cachedTunnelExit = null;
      m._cachedTunnelAfterExit = null;
      m._cachedFrontTarget = this.host.getMachineAt(m.gx + dx, m.gz + dz) ?? null;
      m._simTopoRev = topoRev;
      return;
    }

    const exitFound = scan.partner;
    const afterFound = exitFound
      ? (this.host.getMachineAt(exitFound.gx + dx, exitFound.gz + dz) ?? null)
      : null;
    m._cachedTunnelRole = 'input';
    m._cachedTunnelPartner = exitFound;
    m._cachedTunnelExit = exitFound;
    m._cachedTunnelAfterExit = afterFound;
    m._cachedFrontTarget = exitFound ? null : (this.host.getMachineAt(m.gx + dx, m.gz + dz) ?? null);
    m._simTopoRev = topoRev;
  }

  /** Returns the cached Factorio underground belt role (`'input'` entrance or `'output'` exit) with O(1) memoization. */
  public getTunnelRole(m: CapytorioMachine): 'input' | 'output' {
    if (m.type !== 'tunnel') return 'input';
    this.resolveTunnelTopology(m, this.host.topologyRevision);
    return m._cachedTunnelRole ?? 'input';
  }

  /** Returns the cached paired underground belt partner (exit for entrance, entrance for exit), or null if unpaired. */
  public getTunnelPartner(m: CapytorioMachine): CapytorioMachine | null {
    if (m.type !== 'tunnel') return null;
    this.resolveTunnelTopology(m, this.host.topologyRevision);
    return m._cachedTunnelPartner ?? null;
  }

  /**
   * Compiles contiguous 1-to-1 transport belt chains into downstream-to-upstream Transport Lines
   * whenever `topologyRevision` changes. Downstream-first evaluation allows items to propagate
   * seamlessly across adjacent belts in a single tick, while empty or backed-up lines sleep in O(1).
   */
  public ensureBeltTransportLines(topoRev: number): void {
    const groundRev = this.host.beltGlobalGroundRevision ?? this.host.groundHeightRevision;
    const prevGroundRev = this.host.beltLinesGroundRev;
    if (this.host.beltLinesTopoRev === topoRev && prevGroundRev === groundRev) return;
    if (this.host.machineListDirty) {
      this.host.ensureMachineList();
    }
    const groundChanged = prevGroundRev !== groundRev;
    this.host.beltLinesTopoRev = topoRev;
    this.host.beltLinesGroundRev = groundRev;
    this.host.beltMutationRev++;
    this.gapStepTopoRev = topoRev;

    const belts = this.beltLineBeltsScratch;
    const prevByHead = this.beltLinePrevByHeadScratch;
    belts.length = 0;
    prevByHead.clear();

    const canIncremental =
      !groundChanged &&
      !this.host.beltTopologyFullRebuild &&
      this.host.beltTransportLines.length > 0 &&
      (this.host.dirtyBeltSeedTiles.size > 0 || this.host.dirtyBeltSeedLines.size > 0);

    if (canIncremental) {
      const affectedIdxs = this.beltLineAffectedIdxScratch;
      const affectedBeltIds = this.beltLineAffectedBeltIdsScratch;
      affectedIdxs.clear();
      affectedBeltIds.clear();

      const markLineAffectedByIdx = (idx: number | undefined): void => {
        if (idx !== undefined && idx >= 0 && idx < this.host.beltTransportLines.length) {
          affectedIdxs.add(idx);
        }
      };

      for (const seedLine of this.host.dirtyBeltSeedLines) {
        const firstIdx = seedLine.tiles[0]?._simBeltLineIdx;
        if (firstIdx !== undefined && this.host.beltTransportLines[firstIdx] === seedLine) {
          affectedIdxs.add(firstIdx);
        } else {
          const foundIdx = this.host.beltTransportLines.indexOf(seedLine);
          if (foundIdx >= 0) affectedIdxs.add(foundIdx);
        }
      }

      for (const packedKey of this.host.dirtyBeltSeedTiles) {
        const m = this.host.occupancyGridByNum.get(packedKey);
        if (!m || m.type !== 'belt') continue;
        if (!affectedBeltIds.has(m.id)) {
          affectedBeltIds.add(m.id);
          belts.push(m);
        }
        markLineAffectedByIdx(m._simBeltLineIdx);
        // Include 1-hop cardinal neighbors so curve/continuous transitions at the dirty boundary stay exact
        for (let d = 0; d < 4; d++) {
          const nb = this.host.occupancyGridByNum.get(
            packNumericTileKey(m.gx + CAPYTORIO_DIR_DX[d], m.gz + CAPYTORIO_DIR_DZ[d])
          );
          if (!nb || nb.type !== 'belt') continue;
          if (!affectedBeltIds.has(nb.id)) {
            affectedBeltIds.add(nb.id);
            belts.push(nb);
          }
          markLineAffectedByIdx(nb._simBeltLineIdx);
        }
      }

      // Expand every affected line's still-live tiles into `belts` and index for warm GapTransportLineState reuse
      for (const lineIdx of affectedIdxs) {
        const line = this.host.beltTransportLines[lineIdx];
        if (!line) continue;
        if (line.tiles.length > 0) {
          prevByHead.set(line.tiles[0].id, line);
        }
        for (let t = 0; t < line.tiles.length; t++) {
          const tile = line.tiles[t];
          if (
            this.host.machineByIdMap.has(tile.id) &&
            this.host.occupancyGridByNum.get(packNumericTileKey(tile.gx, tile.gz)) === tile &&
            !affectedBeltIds.has(tile.id)
          ) {
            affectedBeltIds.add(tile.id);
            belts.push(tile);
          }
        }
      }

      // Compact surviving unaffected lines in-place, updating _simBeltLineIdx only on shifted lines
      let writeIdx = 0;
      for (let readIdx = 0; readIdx < this.host.beltTransportLines.length; readIdx++) {
        if (affectedIdxs.has(readIdx)) continue;
        const line = this.host.beltTransportLines[readIdx];
        if (writeIdx !== readIdx) {
          this.host.beltTransportLines[writeIdx] = line;
          for (let t = 0; t < line.tiles.length; t++) {
            line.tiles[t]._simBeltLineIdx = writeIdx;
          }
        }
        writeIdx++;
      }
      this.host.beltTransportLines.length = writeIdx;
      affectedIdxs.clear();
      affectedBeltIds.clear();
      this.host.dirtyBeltSeedTiles.clear();
      this.host.dirtyBeltSeedLines.clear();

      if (belts.length > 0) {
        this.compileBeltTransportLineSubset(belts, topoRev);
      }
      prevByHead.clear();
      return;
    }

    // Full rebuild path (initial compile, load/reset, ground height change, or tunnel edit)
    if (!groundChanged) {
      for (let i = 0; i < this.host.beltTransportLines.length; i++) {
        const line = this.host.beltTransportLines[i];
        if (line.tiles.length > 0) {
          prevByHead.set(line.tiles[0].id, line);
        }
      }
    }
    this.host.beltTransportLines.length = 0;
    this.host.beltTopologyFullRebuild = false;
    this.host.dirtyBeltSeedTiles.clear();
    this.host.dirtyBeltSeedLines.clear();

    for (let i = 0; i < this.host.beltLikeStepList.length; i++) {
      const m = this.host.beltLikeStepList[i];
      if (m.type === 'belt') {
        belts.push(m);
      }
    }
    if (belts.length > 0) {
      this.compileBeltTransportLineSubset(belts, topoRev);
    }
    prevByHead.clear();
  }

  private compileBeltTransportLineSubset(belts: CapytorioMachine[], topoRev: number): void {
    const inFeedCount = this.beltLineInFeedScratch;
    const singleBackFeeder = this.beltLineSingleBackScratch;
    const visited = this.beltLineVisitedScratch;
    inFeedCount.clear();
    singleBackFeeder.clear();
    visited.clear();

    // 1. Resolve cached front targets and in-degree for every belt tile in this subset
    for (let i = 0; i < belts.length; i++) {
      const m = belts[i];
      m._simBeltLineIdx = -1;
      m._lastWokeNeighborsTopoRev = -1;
      m._noWakeNeighborsTopoRev = -1;

      const ft = this.host.getMachineAt(m.gx + CAPYTORIO_DIR_DX[m.dir], m.gz + CAPYTORIO_DIR_DZ[m.dir]) ?? null;
      let ftCurve: CapytorioBeltCurveShape = 'straight';
      let continuous = false;
      let frontSplitterSide: 0 | 1 | undefined = undefined;
      if (ft && ft.type === 'belt') {
        ftCurve = this.host.getCachedBeltCurveShape(ft, topoRev);
        const ftDx = CAPYTORIO_DIR_DX[ft.dir];
        const ftDz = CAPYTORIO_DIR_DZ[ft.dir];
        const ftRightDx = -ftDz;
        const ftRightDz = ftDx;
        const relX = m.gx - ft.gx;
        const relZ = m.gz - ft.gz;
        continuous =
          (relX === -ftDx && relZ === -ftDz) ||
          (ftCurve === 'curve_from_left' && relX === -ftRightDx && relZ === -ftRightDz) ||
          (ftCurve === 'curve_from_right' && relX === ftRightDx && relZ === ftRightDz);
      } else if (ft && ft.type === 'tunnel' && ft.dir === m.dir) {
        this.resolveTunnelTopology(ft, topoRev);
        const ftDx = CAPYTORIO_DIR_DX[ft.dir];
        const ftDz = CAPYTORIO_DIR_DZ[ft.dir];
        if (
          m.gx - ft.gx === -ftDx &&
          m.gz - ft.gz === -ftDz &&
          ft._cachedTunnelRole !== 'output'
        ) {
          continuous = true;
        }
      } else if (ft && ft.type === 'splitter' && ft.dir === m.dir) {
        const ports = this.host.getSplitterPortsScratch(ft);
        const ftDx = CAPYTORIO_DIR_DX[ft.dir];
        const ftDz = CAPYTORIO_DIR_DZ[ft.dir];
        if (m.gx === ports.leftGx - ftDx && m.gz === ports.leftGz - ftDz) {
          continuous = true;
          frontSplitterSide = 0;
        } else if (m.gx === ports.rightGx - ftDx && m.gz === ports.rightGz - ftDz) {
          continuous = true;
          frontSplitterSide = 1;
        }
      }
      m._cachedFrontTarget = ft;
      m._cachedFrontCurve = ftCurve;
      m._cachedIsContinuousBeltFront = continuous;
      m._cachedFrontSplitterSide = frontSplitterSide;
      m._simTopoRev = topoRev;

      if (continuous && ft && ft.type === 'belt') {
        // Segment chains cleanly across belt-tier or terrain-slope speed changes while keeping
        // `_cachedIsContinuousBeltFront = true` so cross-segment handoffs remain seamless.
        const sameSpeedChain =
          Math.abs((m.tierMult ?? 1.0) - (ft.tierMult ?? 1.0)) <= 1e-4 &&
          Math.abs(this.gapGetSlopeSpeedFn(m) - this.gapGetSlopeSpeedFn(ft)) <= 1e-4;
        if (sameSpeedChain) {
          const nextCount = (inFeedCount.get(ft.id) ?? 0) + 1;
          inFeedCount.set(ft.id, nextCount);
          if (nextCount === 1) {
            singleBackFeeder.set(ft.id, m);
          } else {
            singleBackFeeder.delete(ft.id);
          }
        }
      }
    }

    // 2. Trace chains upstream from each line head (a belt whose front is not a 1-to-1 continuous belt)
    for (let i = 0; i < belts.length; i++) {
      const m = belts[i];
      const ft = m._cachedFrontTarget;
      const feedsContinuousChain =
        Boolean(m._cachedIsContinuousBeltFront) &&
        ft !== null &&
        ft !== undefined &&
        ft.type === 'belt' &&
        singleBackFeeder.get(ft.id) === m;
      if (!feedsContinuousChain) {
        this.traceBeltTransportLineChain(m, topoRev);
      }
    }
    // Handle pure closed belt loops (no head with non-chain exit)
    for (let i = 0; i < belts.length; i++) {
      const m = belts[i];
      if (!visited.has(m.id)) {
        this.traceBeltTransportLineChain(m, topoRev);
      }
    }
  }

  private traceBeltTransportLineChain(head: CapytorioMachine, topoRev: number): void {
    const visited = this.beltLineVisitedScratch;
    const singleBackFeeder = this.beltLineSingleBackScratch;
    if (visited.has(head.id)) return;
    const lineIdx = this.host.beltTransportLines.length;
    const prev = this.beltLinePrevByHeadScratch.get(head.id);
    if (
      prev &&
      prev.gap.initialized &&
      (prev.gap.uniformDir < 0 || prev.gap.uniformDir === head.dir) &&
      Math.abs(prev.gap.uniformTierMult - (head.tierMult ?? 1.0)) <= 1e-4
    ) {
      // Fast check: verify exact tile sequence, per-tile dir (curved-line safe, NEW-4), tier, & curve shapes match warm line
      const prevTiles = prev.tiles;
      const prevDirs = prev.gap.tileDirs;
      const prevCurves = prev.gap.tileCurves;
      const prevUniformTier = prev.gap.uniformTierMult;
      let cur: CapytorioMachine | undefined = head;
      let k = 0;
      let exactMatch = true;
      while (cur && !visited.has(cur.id)) {
        if (
          k >= prevTiles.length ||
          prevTiles[k] !== cur ||
          prevDirs[k] !== cur.dir ||
          Math.abs((cur.tierMult ?? 1.0) - prevUniformTier) > 1e-4
        ) {
          exactMatch = false;
          break;
        }
        const cCurve = this.host.getCachedBeltCurveShape(cur, topoRev);
        if (prevCurves[k] !== cCurve) {
          exactMatch = false;
          break;
        }
        k++;
        const back = singleBackFeeder.get(cur.id);
        if (!back || visited.has(back.id)) {
          cur = undefined;
          break;
        }
        cur = back;
      }
      if (exactMatch && k === prevTiles.length && cur === undefined) {
        for (let j = 0; j < prevTiles.length; j++) {
          const tile = prevTiles[j];
          visited.add(tile.id);
          tile._simBeltLineIdx = lineIdx;
          tile._simBeltTileIdx = j;
        }
        prev.sleeping = false;
        prev.idleTicks = 0;
        this.host.beltTransportLines.push(prev);
        return;
      }
    }

    const tiles: CapytorioMachine[] = [];
    let cur: CapytorioMachine | undefined = head;
    while (cur && !visited.has(cur.id)) {
      visited.add(cur.id);
      cur._simBeltLineIdx = lineIdx;
      cur._simBeltTileIdx = tiles.length;
      tiles.push(cur);
      const back = singleBackFeeder.get(cur.id);
      if (!back || visited.has(back.id)) break;
      cur = back;
    }
    this.host.beltTransportLines.push({
      tiles,
      sleeping: false,
      idleTicks: 0,
      gap: new GapTransportLineState(tiles),
    });
  }

  /** Returns compiled contiguous BeltTransportLines (ensuring topology sync) for GPU belt rendering & tests. */
  public getBeltTransportLines(): readonly CapytorioBeltTransportLine[] {
    this.host.ensureMachineList();
    this.ensureBeltTransportLines(this.host.topologyRevision);
    return this.host.beltTransportLines;
  }

  public stepBeltTransportLines(
    clampedDt: number,
    beltRate: number,
    hasActiveDogs: boolean,
    topoRev: number
  ): { awakeBeltTiles: number; awakeLines: number } {
    this.ensureBeltTransportLines(topoRev);
    let awakeBeltTiles = 0;
    let awakeLines = 0;
    const lines = this.host.beltTransportLines;
    this.gapStepTopoRev = topoRev;
    this.gapBeltHooks.simTickCounter = this.host.simTickCounter;
    this.gapBeltHooks.beltEndSpillEnabled = this.host.beltEndSpillEnabled;
    this.gapBeltHooks.hasCircuitWires = this.host.hasAnyCircuitWires
      ? this.host.hasAnyCircuitWires()
      : true;
    this.gapBeltHooks.wakeCacheEpoch = this.host.wakeCacheEpoch;
    this.gapBeltHooks.beltTransportLines = lines;
    this.gapBeltHooks.beltSlopeRev =
      this.host.beltGlobalGroundRevision ?? this.host.groundHeightRevision;

    // Wake all belt lines immediately whenever dog belt-jamming state changes (e.g. jam clears or Peaceful toggles)
    const dogSys = this.host.sausageDogSystem;
    const currentBeltJamCount = dogSys
      ? dogSys.getJammedBeltTileCount
        ? dogSys.getJammedBeltTileCount()
        : dogSys.getSnapshot().jammedBeltTileCount
      : 0;
    if (currentBeltJamCount !== this.host.lastBeltJamCount) {
      this.host.lastBeltJamCount = currentBeltJamCount;
      for (let li = 0; li < lines.length; li++) {
        lines[li].sleeping = false;
        lines[li].idleTicks = 0;
        lines[li].gap.markExternalMutation();
      }
    }

    for (let li = 0; li < lines.length; li++) {
      const line = lines[li];
      if (
        this.host.sleepWakeEnabled &&
        line.sleeping &&
        ((li + this.host.simTickCounter) & 31) !== 0
      ) {
        // O(1) guard: if external code pushed directly onto an empty sleeping head tile, wake immediately
        if (
          line.gap.syncedItemTotal !== 0 ||
          line.tiles.length === 0 ||
          line.tiles[0].beltItems.length === 0
        ) {
          continue;
        }
        line.sleeping = false;
        line.idleTicks = 0;
      }
      awakeLines++;

      if (this.host.useGapEncodedBelts) {
        const gapRes = stepGapEncodedTransportLine(
          line.gap,
          clampedDt,
          beltRate,
          this.host.simElapsedSec,
          hasActiveDogs,
          this.gapIsTileJammedFn,
          this.gapGetSlopeSpeedFn,
          this.gapGetCurveFn,
          this.gapBeltHooks
        );
        if (gapRes.handled) {
          awakeBeltTiles += gapRes.awakeBeltTiles;
          if (gapRes.lineActive) {
            line.sleeping = false;
            line.idleTicks = 0;
          } else if (this.host.sleepWakeEnabled) {
            line.idleTicks++;
            if (line.idleTicks >= 2) {
              line.sleeping = true;
            }
          }
          continue;
        }
      }

      const tiles = line.tiles;
      let lineActive = false;
      for (let ti = 0; ti < tiles.length; ti++) {
        const m = tiles[ti];
        if (m.beltItems.length === 0) continue;
        awakeBeltTiles++;
        if (m.circuitEnabled === false) {
          lineActive = true;
          continue;
        }
        if (hasActiveDogs && this.host.isMachineBeltTileJammed(m)) {
          lineActive = true;
          continue;
        }
        if (
          hasActiveDogs &&
          m._cachedFrontTarget &&
          this.host.isMachineBeltTileJammed(m._cachedFrontTarget)
        ) {
          lineActive = true;
        }
        const mTierMult = m.tierMult ?? 1.0;
        let slopeSpeedMult = 1.0;
        if (m.type === 'belt') {
          const slopeRev = this.host.beltGlobalGroundRevision ?? this.host.groundHeightRevision;
          if (m._cachedBeltSlopeRev !== slopeRev) {
            const sInfo = this.host.getBeltTileSlopeInfo(m, this.host.beltSlopeScratch);
            m._cachedBeltSlopeSpeedMult = sInfo.speedMult;
            m._cachedBeltBucketGrowth01 = sInfo.bucketGrowth01;
            m._cachedBeltSlopeRev = slopeRev;
          }
          slopeSpeedMult = m._cachedBeltSlopeSpeedMult ?? 1.0;
        }
        const tileBeltRate = beltRate * mTierMult * slopeSpeedMult;
        const curveShape = this.host.getCachedBeltCurveShape(m, topoRev);

        // Sort beltItems highest-progress first (<= 8 items, zero-allocation insertion sort)
        for (let a = 1; a < m.beltItems.length; a++) {
          const cur = m.beltItems[a];
          let b = a - 1;
          while (b >= 0 && m.beltItems[b].progress < cur.progress) {
            m.beltItems[b + 1] = m.beltItems[b];
            b--;
          }
          m.beltItems[b + 1] = cur;
        }

        const frontTarget = m._cachedFrontTarget ?? undefined;
        const frontCurve: CapytorioBeltCurveShape = m._cachedFrontCurve ?? 'straight';
        const isContinuousBeltFront = Boolean(m._cachedIsContinuousBeltFront);

        const arc0 = getBeltLaneArcMeters(curveShape, 0);
        const arc1 = getBeltLaneArcMeters(curveShape, 1);
        const endFlush0 = Math.max(0.5, 1.0 - CAPYTORIO_BELT_HALF_ITEM_M / arc0);
        const endFlush1 = Math.max(0.5, 1.0 - CAPYTORIO_BELT_HALF_ITEM_M / arc1);

        let lane0Max: number;
        let lane1Max: number;
        if (isContinuousBeltFront && frontTarget) {
          const isSplitterFront = frontTarget.type === 'splitter';
          const targetSplitSide: 0 | 1 = m._cachedFrontSplitterSide === 1 ? 1 : 0;
          const frontArc0 = isSplitterFront ? CAPYTORIO_TILE_SIZE : getBeltLaneArcMeters(frontCurve, 0);
          const frontArc1 = isSplitterFront ? CAPYTORIO_TILE_SIZE : getBeltLaneArcMeters(frontCurve, 1);
          const frontCap0 = isSplitterFront ? CAPYTORIO_BELT_ITEMS_PER_LANE : getBeltLaneCapacity(frontCurve, 0);
          const frontCap1 = isSplitterFront ? CAPYTORIO_BELT_ITEMS_PER_LANE : getBeltLaneCapacity(frontCurve, 1);
          let minFront0 = Infinity;
          let minFront1 = Infinity;
          let countFront0 = 0;
          let countFront1 = 0;
          for (let fi = 0; fi < frontTarget.beltItems.length; fi++) {
            const fb = frontTarget.beltItems[fi];
            if (isSplitterFront) {
              const fbSide: 0 | 1 = fb.splitterSide !== undefined ? fb.splitterSide : (fb.lane === 1 ? 1 : 0);
              if (fbSide !== targetSplitSide) continue;
            }
            if ((fb.lane ?? 0) === 0) {
              countFront0++;
              if (fb.progress < minFront0) minFront0 = fb.progress;
            } else {
              countFront1++;
              if (fb.progress < minFront1) minFront1 = fb.progress;
            }
          }
          const tailM0 = minFront0 < Infinity ? minFront0 * frontArc0 : Infinity;
          const tailM1 = minFront1 < Infinity ? minFront1 * frontArc1 : Infinity;
          lane0Max =
            tailM0 < CAPYTORIO_BELT_ITEM_SPACING_M - 1e-4 || countFront0 >= frontCap0
              ? Math.max(0, 1.0 - Math.max(0, CAPYTORIO_BELT_ITEM_SPACING_M - Math.min(tailM0, CAPYTORIO_BELT_ITEM_SPACING_M)) / arc0)
              : 1.0;
          lane1Max =
            tailM1 < CAPYTORIO_BELT_ITEM_SPACING_M - 1e-4 || countFront1 >= frontCap1
              ? Math.max(0, 1.0 - Math.max(0, CAPYTORIO_BELT_ITEM_SPACING_M - Math.min(tailM1, CAPYTORIO_BELT_ITEM_SPACING_M)) / arc1)
              : 1.0;
        } else if (frontTarget) {
          lane0Max = this.computeSideLoadFeederLaneMax(frontTarget, m.gx, m.gz, 0, arc0, endFlush0);
          lane1Max = this.computeSideLoadFeederLaneMax(frontTarget, m.gx, m.gz, 1, arc1, endFlush1);
        } else {
          lane0Max = this.host.beltEndSpillEnabled ? 1.0 : endFlush0;
          lane1Max = this.host.beltEndSpillEnabled ? 1.0 : endFlush1;
        }

        const worldStepMeters = clampedDt * tileBeltRate * CAPYTORIO_TILE_SIZE;
        let writeIdx = 0;
        let tileTransferredOut = false;
        let hadSideGlide = false;

        for (let bi = 0; bi < m.beltItems.length; bi++) {
          const bItem = m.beltItems[bi];
          if (bItem.uid === undefined) bItem.uid = this.host.nextBeltItemUid++;
          const lane: 0 | 1 = bItem.lane === 1 ? 1 : 0;
          const arcMeters = lane === 0 ? arc0 : arc1;
          const endFlush = lane === 0 ? endFlush0 : endFlush1;
          const laneAdvance = worldStepMeters / arcMeters;
          const maxAllow = lane === 0 ? lane0Max : lane1Max;

          const prevProgress = bItem.progress;
          const sameTickTransfer = bItem.sideGlideTick === this.host.simTickCounter;
          const rawNext = sameTickTransfer ? prevProgress : prevProgress + laneAdvance;
          const wasSideGliding = this.stepBeltItemSideGlide(bItem, worldStepMeters, arcMeters, maxAllow);
          if (wasSideGliding) {
            lineActive = true;
            hadSideGlide = true;
          } else {
            bItem.progress = Math.min(maxAllow, rawNext);
            if (bItem.progress > prevProgress + 1e-5) {
              lineActive = true;
            }
          }

          const stillGliding = bItem.sideGlideX !== undefined;
          if (frontTarget) {
            if (isContinuousBeltFront) {
              const canHandoffWhileGliding =
                !stillGliding ||
                (frontTarget.type === 'belt' &&
                  frontCurve === 'straight' &&
                  frontTarget.dir === m.dir);
              if (
                canHandoffWhileGliding &&
                maxAllow >= 0.999 &&
                (rawNext >= 1.0 || bItem.progress >= 0.995)
              ) {
                const frontArcMeters = getBeltLaneArcMeters(frontCurve, lane);
                const carryoverProg = Math.max(0.002, (rawNext - 1.0) * (arcMeters / frontArcMeters));
                if (
                  this.host.tryAcceptItemIntoTarget(
                    frontTarget,
                    bItem.item,
                    m.gx,
                    m.gz,
                    lane,
                    carryoverProg,
                    false,
                    bItem.stackCount,
                    bItem.spoilage01
                  )
                ) {
                  const placedItem = frontTarget.beltItems[frontTarget.beltItems.length - 1];
                  if (placedItem && stillGliding) {
                    placedItem.sideGlideX = bItem.sideGlideX;
                    if (bItem.sideGlideZ !== undefined) {
                      placedItem.sideGlideZ = bItem.sideGlideZ;
                    }
                    placedItem.sideGlideTick = this.host.simTickCounter;
                  }
                  const placedTailMeters = (placedItem ? placedItem.progress : carryoverProg) * frontArcMeters;
                  const afterSeamMax = Math.max(
                    0,
                    1.0 - Math.max(0, CAPYTORIO_BELT_ITEM_SPACING_M - placedTailMeters) / arcMeters
                  );
                  if (lane === 0) {
                    if (afterSeamMax < lane0Max) lane0Max = afterSeamMax;
                  } else {
                    if (afterSeamMax < lane1Max) lane1Max = afterSeamMax;
                  }
                  tileTransferredOut = true;
                  lineActive = true;
                  continue; // Zero-splice removal: omit from writeIdx compaction
                }
              }
            } else if (
              !stillGliding &&
              maxAllow >= endFlush - 0.005 &&
              (rawNext >= endFlush - 0.005 || bItem.progress >= endFlush - 0.005)
            ) {
              const sideRemainM = (1.0 - rawNext) * arcMeters;
              if (
                this.host.tryAcceptItemIntoTarget(
                  frontTarget,
                  bItem.item,
                  m.gx,
                  m.gz,
                  lane,
                  undefined,
                  false,
                  bItem.stackCount,
                  bItem.spoilage01,
                  sideRemainM
                )
              ) {
                const afterSideMax = this.computeSideLoadFeederLaneMax(
                  frontTarget,
                  m.gx,
                  m.gz,
                  lane,
                  arcMeters,
                  endFlush
                );
                if (lane === 0) {
                  if (afterSideMax < lane0Max) lane0Max = afterSideMax;
                } else {
                  if (afterSideMax < lane1Max) lane1Max = afterSideMax;
                }
                tileTransferredOut = true;
                lineActive = true;
                continue; // Zero-splice removal
              }
            }
          }

          // Open belt end overhang & spill-off when enabled by user option
          if (bItem.progress >= 0.99 && !frontTarget && this.host.beltEndSpillEnabled) {
            let pushedFromBehind = false;
            for (let k = bi + 1; k < m.beltItems.length; k++) {
              if ((m.beltItems[k].lane === 1 ? 1 : 0) === lane && m.beltItems[k].progress >= 0.65) {
                pushedFromBehind = true;
                break;
              }
            }
            const edgeRate = tileBeltRate * (pushedFromBehind ? 3.2 : 2.1);
            const nextEdge = (bItem.edgeProgress ?? 0) + clampedDt * edgeRate;
            bItem.edgeProgress = nextEdge;
            bItem.squish = 0;
            lineActive = true;
            if (nextEdge >= 1.0) {
              this.host.spawnSpilledItemFromBelt(m, curveShape, lane, bItem.item, tileBeltRate, pushedFromBehind);
              this.host.spilledSpatialGridDirty = true;
              tileTransferredOut = true;
              continue; // Zero-splice removal
            }
          } else {
            if ((bItem.edgeProgress ?? 0) > 0) {
              bItem.edgeProgress = Math.max(0, (bItem.edgeProgress ?? 0) - clampedDt * 6.0);
              lineActive = true;
            }
            bItem.squish = 0;
          }

          const minGapProg = CAPYTORIO_BELT_ITEM_SPACING_M / arcMeters;
          const nextLimit = Math.max(0, bItem.progress - minGapProg);
          if (lane === 0) {
            if (nextLimit < lane0Max) lane0Max = nextLimit;
          } else {
            if (nextLimit < lane1Max) lane1Max = nextLimit;
          }
          m.beltItems[writeIdx++] = bItem;
        }
        if (writeIdx !== m.beltItems.length) {
          m.beltItems.length = writeIdx;
        }
        if (tileTransferredOut || hadSideGlide) {
          // Wake upstream & side feeders (e.g. T-merges, drills, inserters) when space opens
          this.host.wakeNeighborsAroundTile(m.gx, m.gz, 1);
        }
      }

      if (lineActive) {
        line.sleeping = false;
        line.idleTicks = 0;
      } else if (this.host.sleepWakeEnabled) {
        line.idleTicks++;
        if (line.idleTicks >= 2) {
          line.sleeping = true;
        }
      }
    }
    _beltStepResultScratch.awakeBeltTiles = awakeBeltTiles;
    _beltStepResultScratch.awakeLines = awakeLines;
    return _beltStepResultScratch;
  }

  private isContinuousFrontHandoff(
    srcGx: number,
    srcGz: number,
    srcDir: CapytorioDirection,
    target: CapytorioMachine | undefined,
    topoRev: number
  ): { continuous: boolean; curve: CapytorioBeltCurveShape; splitterSide: 0 | 1 } {
    const out = this.continuousHandoffScratch;
    out.continuous = false;
    out.curve = 'straight';
    out.splitterSide = 0;
    if (!target) return out;
    if (target.type === 'belt') {
      const curve = this.host.getCachedBeltCurveShape(target, topoRev);
      const tDx = CAPYTORIO_DIR_DX[target.dir];
      const tDz = CAPYTORIO_DIR_DZ[target.dir];
      const tRightDx = -tDz;
      const tRightDz = tDx;
      const relX = srcGx - target.gx;
      const relZ = srcGz - target.gz;
      out.continuous =
        (relX === -tDx && relZ === -tDz) ||
        (curve === 'curve_from_left' && relX === -tRightDx && relZ === -tRightDz) ||
        (curve === 'curve_from_right' && relX === tRightDx && relZ === tRightDz);
      out.curve = curve;
      return out;
    }
    if (target.type === 'tunnel' && target.dir === srcDir) {
      this.resolveTunnelTopology(target, topoRev);
      const tDx = CAPYTORIO_DIR_DX[target.dir];
      const tDz = CAPYTORIO_DIR_DZ[target.dir];
      if (
        srcGx - target.gx === -tDx &&
        srcGz - target.gz === -tDz &&
        target._cachedTunnelRole !== 'output'
      ) {
        out.continuous = true;
        return out;
      }
    }
    if (target.type === 'splitter' && target.dir === srcDir) {
      const ports = this.host.getSplitterPortsScratch(target);
      const tDx = CAPYTORIO_DIR_DX[target.dir];
      const tDz = CAPYTORIO_DIR_DZ[target.dir];
      if (srcGx === ports.leftGx - tDx && srcGz === ports.leftGz - tDz) {
        out.continuous = true;
        out.splitterSide = 0;
        return out;
      }
      if (srcGx === ports.rightGx - tDx && srcGz === ports.rightGz - tDz) {
        out.continuous = true;
        out.splitterSide = 1;
        return out;
      }
    }
    return out;
  }

  private computeContinuousLaneMaxForTarget(
    target: CapytorioMachine,
    targetCurve: CapytorioBeltCurveShape,
    targetSplitSide: 0 | 1,
    lane: 0 | 1,
    srcArcMeters: number
  ): number {
    const isSplitterTarget = target.type === 'splitter';
    const frontArc = isSplitterTarget ? CAPYTORIO_TILE_SIZE : getBeltLaneArcMeters(targetCurve, lane);
    const frontCap = isSplitterTarget
      ? CAPYTORIO_BELT_ITEMS_PER_LANE
      : getBeltLaneCapacity(targetCurve, lane);
    let minFront = Infinity;
    let countFront = 0;
    for (let fi = 0; fi < target.beltItems.length; fi++) {
      const fb = target.beltItems[fi];
      if (isSplitterTarget) {
        const fbSide: 0 | 1 =
          fb.splitterSide !== undefined ? fb.splitterSide : fb.lane === 1 ? 1 : 0;
        if (fbSide !== targetSplitSide) continue;
      }
      if ((fb.lane ?? 0) !== lane) continue;
      countFront++;
      if (fb.progress < minFront) minFront = fb.progress;
    }
    const tailM = minFront < Infinity ? minFront * frontArc : Infinity;
    return tailM < CAPYTORIO_BELT_ITEM_SPACING_M - 1e-4 || countFront >= frontCap
      ? Math.max(
          0,
          1.0 -
            Math.max(0, CAPYTORIO_BELT_ITEM_SPACING_M - Math.min(tailM, CAPYTORIO_BELT_ITEM_SPACING_M)) /
              srcArcMeters
        )
      : 1.0;
  }

  /**
   * Computes the maximum safe progress on a side-loading feeder lane (`0 | 1`) so trailing items
   * stay spaced `>= CAPYTORIO_BELT_ITEM_SPACING_M` behind any lead item currently gliding across
   * the tile seam onto a perpendicular `belt` or `tunnel`. Zero heap allocations.
   */
  public computeSideLoadFeederLaneMax(
    frontTarget: CapytorioMachine,
    srcGx: number,
    srcGz: number,
    feederLane: 0 | 1,
    feederArcMeters: number,
    endFlush: number
  ): number {
    if (frontTarget.type !== 'belt' && frontTarget.type !== 'tunnel') {
      return endFlush;
    }
    const items = frontTarget.beltItems;
    if (items.length === 0) return endFlush;
    const tDx = CAPYTORIO_DIR_DX[frontTarget.dir];
    const tDz = CAPYTORIO_DIR_DZ[frontTarget.dir];
    const rightDx = -tDz;
    const rightDz = tDx;
    const relX = srcGx - frontTarget.gx;
    const relZ = srcGz - frontTarget.gz;
    const isLeftSide = relX === -rightDx && relZ === -rightDz;
    const isRightSide = relX === rightDx && relZ === rightDz;
    if (!isLeftSide && !isRightSide) {
      return endFlush;
    }
    let limit = endFlush;
    for (let i = 0; i < items.length; i++) {
      const fb = items[i];
      const gx = fb.sideGlideX;
      if (gx === undefined) continue;
      if (isLeftSide ? gx >= -1e-4 : gx <= 1e-4) continue;
      if (fb.sideGlideFromLane !== undefined && fb.sideGlideFromLane !== feederLane) continue;
      const absX = gx < 0 ? -gx : gx;
      const equivFeederMeters = feederArcMeters + (BELT_SIDE_GLIDE_SEAM_DIST_M - absX);
      const maxProg = Math.max(
        0,
        (equivFeederMeters - CAPYTORIO_BELT_ITEM_SPACING_M) / feederArcMeters
      );
      if (maxProg < limit) {
        limit = maxProg;
      }
    }
    return limit;
  }

  /**
   * Advances an item's perpendicular side-load glide smoothly at belt speed in two phases while
   * advancing `progress` at full `1.0x` belt speed so side-loading matches full straight-belt
   * single-lane throughput:
   * - Phase 1 (`absX > 0.76m`): rides straight off the feeder lip toward the tile seam (`sideGlideZ`
   *   absorbs the Phase 1 progress delta so visual Z stays locked to the feeder lane).
   * - Phase 2 (`absX <= 0.76m`): glides laterally onto the target belt lane while smoothly
   *   decaying `sideGlideZ` to `0`.
   * Returns `true` while the item had an active glide on this tick. Zero heap allocations.
   */
  private stepBeltItemSideGlide(
    bItem: CapytorioBeltItem,
    worldStepMeters: number,
    arcMeters: number,
    maxAllow: number
  ): boolean {
    const glideX = bItem.sideGlideX;
    if (glideX === undefined || (glideX <= 1e-4 && glideX >= -1e-4)) {
      return false;
    }
    if (bItem.sideGlideTick !== this.host.simTickCounter) {
      const sign = glideX < 0 ? -1 : 1;
      let absX = glideX < 0 ? -glideX : glideX;
      let remStep = worldStepMeters;

      const prevProg = bItem.progress;
      const nextProg = Math.min(maxAllow, prevProg + worldStepMeters / arcMeters);
      const actualForwardM = nextProg > prevProg ? (nextProg - prevProg) * arcMeters : 0;
      if (nextProg > prevProg) {
        bItem.progress = nextProg;
      }

      if (absX > BELT_SIDE_GLIDE_SEAM_DIST_M) {
        const toSeam = absX - BELT_SIDE_GLIDE_SEAM_DIST_M;
        const phase1Step = remStep <= toSeam ? remStep : toSeam;
        absX -= phase1Step;
        remStep -= phase1Step;
        if (actualForwardM > 0 && worldStepMeters > 1e-9) {
          const phase1ForwardM = actualForwardM * (phase1Step / worldStepMeters);
          bItem.sideGlideZ = (bItem.sideGlideZ ?? 0) + phase1ForwardM;
        }
      }
      if (remStep > 0 && absX > 0) {
        const prevPhase2AbsX = absX;
        const lateralStep = remStep < absX ? remStep : absX;
        const nextAbsX = absX - lateralStep;
        if (bItem.sideGlideZ !== undefined) {
          if (nextAbsX <= 1e-4) {
            bItem.sideGlideZ = undefined;
          } else {
            bItem.sideGlideZ *= nextAbsX / prevPhase2AbsX;
          }
        }
        absX = nextAbsX;
      }
      if (absX <= 1e-4) {
        bItem.sideGlideX = undefined;
        bItem.sideGlideZ = undefined;
        bItem.sideGlideFromLane = undefined;
        bItem.sideGlideTick = undefined;
      } else {
        bItem.sideGlideX = sign * absX;
      }
    }
    return true;
  }

  public stepSplitterMachine(
    m: CapytorioMachine,
    clampedDt: number,
    beltRate: number,
    hasActiveDogs: boolean,
    topoRev: number
  ): void {
    if (m.beltItems.length === 0) return;
    if (hasActiveDogs && this.host.isMachineBeltTileJammed(m)) return;

    if (m._simTopoRev !== topoRev) {
      const ports = this.host.getSplitterPortsScratch(m);
      const leftOutM = this.host.getMachineAt(ports.leftOutGx, ports.leftOutGz) ?? null;
      const rightOutM = this.host.getMachineAt(ports.rightOutGx, ports.rightOutGz) ?? null;
      m._cachedSplitterLeftOut = leftOutM;
      m._cachedSplitterRightOut = rightOutM;
      m._cachedSplitterLeftGx = ports.leftGx;
      m._cachedSplitterLeftGz = ports.leftGz;
      m._cachedSplitterRightGx = ports.rightGx;
      m._cachedSplitterRightGz = ports.rightGz;
      const leftHandoff = this.isContinuousFrontHandoff(
        ports.leftGx,
        ports.leftGz,
        m.dir,
        leftOutM ?? undefined,
        topoRev
      );
      m._cachedSplitterLeftOutCont = leftHandoff.continuous;
      m._cachedSplitterLeftOutSide = leftHandoff.splitterSide;
      const rightHandoff = this.isContinuousFrontHandoff(
        ports.rightGx,
        ports.rightGz,
        m.dir,
        rightOutM ?? undefined,
        topoRev
      );
      m._cachedSplitterRightOutCont = rightHandoff.continuous;
      m._cachedSplitterRightOutSide = rightHandoff.splitterSide;
      m._simTopoRev = topoRev;
    }

    const leftOut = m._cachedSplitterLeftOut ?? undefined;
    const rightOut = m._cachedSplitterRightOut ?? undefined;
    const leftGx = m._cachedSplitterLeftGx!;
    const leftGz = m._cachedSplitterLeftGz!;
    const rightGx = m._cachedSplitterRightGx!;
    const rightGz = m._cachedSplitterRightGz!;
    const leftCont = Boolean(m._cachedSplitterLeftOutCont);
    const rightCont = Boolean(m._cachedSplitterRightOutCont);
    const leftOutSide: 0 | 1 = m._cachedSplitterLeftOutSide === 1 ? 1 : 0;
    const rightOutSide: 0 | 1 = m._cachedSplitterRightOutSide === 1 ? 1 : 0;
    const leftCurve: CapytorioBeltCurveShape =
      leftCont && leftOut && leftOut.type === 'belt'
        ? this.host.getCachedBeltCurveShape(leftOut, topoRev)
        : 'straight';
    const rightCurve: CapytorioBeltCurveShape =
      rightCont && rightOut && rightOut.type === 'belt'
        ? this.host.getCachedBeltCurveShape(rightOut, topoRev)
        : 'straight';

    const mTierMult = m.tierMult ?? 1.0;
    const stepProg = clampedDt * beltRate * mTierMult;
    const minGapProg = CAPYTORIO_BELT_ITEM_SPACING_M / CAPYTORIO_TILE_SIZE;
    const endFlush = Math.max(0.5, 1.0 - CAPYTORIO_BELT_HALF_ITEM_M / CAPYTORIO_TILE_SIZE);
    const filterItem = m.splitterFilterItem ?? null;
    const filterQuality =
      m.splitterFilterQuality && m.splitterFilterQuality !== 'normal'
        ? m.splitterFilterQuality
        : null;
    const outPrio = m.splitterOutputPriority ?? 'none';
    const inPrio = m.splitterInputPriority ?? 'none';

    const trackMax = this.splitterTrackMaxScratch;
    const inTrackMax = this.splitterInTrackMaxScratch;
    const trackCount = this.splitterTrackCountScratch;

    for (let s = 0; s < 2; s++) {
      const outTgt = s === 0 ? leftOut : rightOut;
      const isCont = s === 0 ? leftCont : rightCont;
      const outCurve = s === 0 ? leftCurve : rightCurve;
      const outSplitSide: 0 | 1 = s === 0 ? leftOutSide : rightOutSide;
      const outFromGx = s === 0 ? leftGx : rightGx;
      const outFromGz = s === 0 ? leftGz : rightGz;
      for (let l = 0; l < 2; l++) {
        const idx = s * 2 + l;
        trackCount[idx] = 0;
        inTrackMax[idx] = 0.5;
        if (isCont && outTgt) {
          trackMax[idx] = this.computeContinuousLaneMaxForTarget(
            outTgt,
            outCurve,
            outSplitSide,
            l as 0 | 1,
            CAPYTORIO_TILE_SIZE
          );
        } else if (outTgt) {
          trackMax[idx] = this.computeSideLoadFeederLaneMax(
            outTgt,
            outFromGx,
            outFromGz,
            l as 0 | 1,
            CAPYTORIO_TILE_SIZE,
            endFlush
          );
        } else {
          trackMax[idx] = endFlush;
        }
      }
    }

    // Normalize legacy items (from pre-transit saves) and count current per-(side, lane) occupancy
    for (let i = 0; i < m.beltItems.length; i++) {
      const bi = m.beltItems[i];
      if (bi.uid === undefined) bi.uid = this.host.nextBeltItemUid++;
      const lane: 0 | 1 = bi.lane === 1 ? 1 : 0;
      if (bi.splitterSide === undefined) {
        bi.splitterSide = lane;
      }
      if (bi.splitterRouted === undefined) {
        bi.splitterRouted = bi.progress >= 0.5;
      }
      trackCount[bi.splitterSide * 2 + lane]++;
    }

    // Sort highest progress first (<= 16 items, zero-allocation insertion sort)
    for (let a = 1; a < m.beltItems.length; a++) {
      const cur = m.beltItems[a];
      let b = a - 1;
      while (b >= 0 && m.beltItems[b].progress < cur.progress) {
        m.beltItems[b + 1] = m.beltItems[b];
        b--;
      }
      m.beltItems[b + 1] = cur;
    }

    let transferredOut = false;
    let writeIdx = 0;

    // Pass 1: Advance already-routed items (progress >= 0.50) toward their exit port
    for (let i = 0; i < m.beltItems.length; i++) {
      const bItem = m.beltItems[i];
      if (!bItem.splitterRouted) {
        m.beltItems[writeIdx++] = bItem;
        continue;
      }
      const outSide: 0 | 1 = bItem.splitterSide === 1 ? 1 : 0;
      const lane: 0 | 1 = bItem.lane === 1 ? 1 : 0;
      const tIdx = outSide * 2 + lane;
      const outTgt = outSide === 0 ? leftOut : rightOut;
      const outFromGx = outSide === 0 ? leftGx : rightGx;
      const outFromGz = outSide === 0 ? leftGz : rightGz;
      const isCont = outSide === 0 ? leftCont : rightCont;
      const outCurve = outSide === 0 ? leftCurve : rightCurve;

      const maxAllow = trackMax[tIdx];
      const rawNext = bItem.progress + stepProg;
      bItem.progress = Math.min(maxAllow, rawNext);
      if (bItem.splitterPrevSide !== undefined && bItem.progress >= 0.64) {
        bItem.splitterPrevSide = undefined;
      }

      let exited = false;
      if (outTgt) {
        if (isCont) {
          if (maxAllow >= 0.999 && (rawNext >= 1.0 || bItem.progress >= 0.995)) {
            const frontArcMeters =
              outTgt.type === 'belt' ? getBeltLaneArcMeters(outCurve, lane) : CAPYTORIO_TILE_SIZE;
            const carryoverProg = Math.max(0.002, (rawNext - 1.0) * (CAPYTORIO_TILE_SIZE / frontArcMeters));
            if (
              this.host.tryAcceptItemIntoTarget(
                outTgt,
                bItem.item,
                outFromGx,
                outFromGz,
                lane,
                carryoverProg,
                false,
                bItem.stackCount,
                bItem.spoilage01
              )
            ) {
              const placedItem = outTgt.beltItems[outTgt.beltItems.length - 1];
              const placedTailMeters = (placedItem ? placedItem.progress : carryoverProg) * frontArcMeters;
              const afterSeamMax = Math.max(
                0,
                1.0 - Math.max(0, CAPYTORIO_BELT_ITEM_SPACING_M - placedTailMeters) / CAPYTORIO_TILE_SIZE
              );
              if (afterSeamMax < trackMax[tIdx]) trackMax[tIdx] = afterSeamMax;
              trackCount[tIdx] = Math.max(0, trackCount[tIdx] - 1);
              transferredOut = true;
              exited = true;
            }
          }
        } else if (
          maxAllow >= endFlush - 0.005 &&
          (rawNext >= endFlush - 0.005 || bItem.progress >= endFlush - 0.005)
        ) {
          const sideRemainM = (1.0 - rawNext) * CAPYTORIO_TILE_SIZE;
          if (
            this.host.tryAcceptItemIntoTarget(
              outTgt,
              bItem.item,
              outFromGx,
              outFromGz,
              lane,
              undefined,
              false,
              bItem.stackCount,
              bItem.spoilage01,
              sideRemainM
            )
          ) {
            const afterSideMax = this.computeSideLoadFeederLaneMax(
              outTgt,
              outFromGx,
              outFromGz,
              lane,
              CAPYTORIO_TILE_SIZE,
              endFlush
            );
            if (afterSideMax < trackMax[tIdx]) trackMax[tIdx] = afterSideMax;
            trackCount[tIdx] = Math.max(0, trackCount[tIdx] - 1);
            transferredOut = true;
            exited = true;
          }
        }
      }

      if (!exited) {
        const nextLimit = Math.max(0, bItem.progress - minGapProg);
        if (nextLimit < trackMax[tIdx]) trackMax[tIdx] = nextLimit;
        m.beltItems[writeIdx++] = bItem;
      }
    }
    m.beltItems.length = writeIdx;

    // Pass 2: Advance unrouted items inside the entrance half (progress 0.0 -> 0.50) and route at midpoint
    const firstInputSide: 0 | 1 =
      inPrio === 'right'
        ? 1
        : inPrio === 'left'
          ? 0
          : ((m.splitterInputToggle ?? 0) & 1) === 1
            ? 1
            : 0;
    let routedAnyFromInput = false;
    for (let sidePass = 0; sidePass < 2; sidePass++) {
      const targetInSide: 0 | 1 = sidePass === 0 ? firstInputSide : firstInputSide === 0 ? 1 : 0;
      for (let i = 0; i < m.beltItems.length; i++) {
        const bItem = m.beltItems[i];
        if (bItem.splitterRouted) continue;
        const inSide: 0 | 1 = bItem.splitterSide === 1 ? 1 : 0;
        if (inSide !== targetInSide) continue;
        const lane: 0 | 1 = bItem.lane === 1 ? 1 : 0;
        const inIdx = inSide * 2 + lane;
        const rawNext = bItem.progress + stepProg;

        if (rawNext >= 0.5 && inTrackMax[inIdx] >= 0.495) {
          let routedSide: -1 | 0 | 1 = -1;
          if (filterItem) {
            const filterSideIsRight = outPrio === 'right';
            let matchesFilter = false;
            if (filterQuality) {
              const dec = decodeQualityItemKey(bItem.item, _decodeKeyScratch);
              matchesFilter = dec.itemId === filterItem && dec.quality === filterQuality;
            } else {
              matchesFilter = bItem.item === filterItem;
            }
            const wantsRight = matchesFilter ? filterSideIsRight : !filterSideIsRight;
            const candSide: 0 | 1 = wantsRight ? 1 : 0;
            const candIdx = candSide * 2 + lane;
            const candTgt = candSide === 0 ? leftOut : rightOut;
            const roomOk =
              candTgt !== undefined &&
              trackMax[candIdx] >= 0.495 &&
              (candSide === inSide || trackCount[candIdx] < CAPYTORIO_BELT_ITEMS_PER_LANE);
            if (roomOk) {
              routedSide = candSide;
            }
          } else {
            const tryRightFirst =
              outPrio === 'right'
                ? true
                : outPrio === 'left'
                  ? false
                  : (m.splitterToggle & 1) === 1;
            for (let attempt = 0; attempt < 2; attempt++) {
              const useRight = attempt === 0 ? tryRightFirst : !tryRightFirst;
              const candSide: 0 | 1 = useRight ? 1 : 0;
              const candIdx = candSide * 2 + lane;
              const candTgt = candSide === 0 ? leftOut : rightOut;
              if (!candTgt) continue;
              const roomOk =
                trackMax[candIdx] >= 0.495 &&
                (candSide === inSide || trackCount[candIdx] < CAPYTORIO_BELT_ITEMS_PER_LANE);
              if (roomOk) {
                routedSide = candSide;
                if (outPrio === 'none') {
                  m.splitterToggle = useRight ? 0 : 1;
                }
                break;
              }
            }
          }

          if (routedSide !== -1) {
            const outIdx = routedSide * 2 + lane;
            if (routedSide !== inSide) {
              trackCount[inIdx] = Math.max(0, trackCount[inIdx] - 1);
              trackCount[outIdx]++;
              bItem.splitterPrevSide = inSide;
            } else {
              bItem.splitterPrevSide = undefined;
            }
            bItem.splitterSide = routedSide;
            bItem.splitterRouted = true;
            bItem.progress = Math.min(trackMax[outIdx], rawNext);
            const nextOutLimit = Math.max(0, bItem.progress - minGapProg);
            if (nextOutLimit < trackMax[outIdx]) trackMax[outIdx] = nextOutLimit;
            routedAnyFromInput = true;
            continue;
          }
        }

        const clampedIn = Math.min(0.495, inTrackMax[inIdx], rawNext);
        bItem.progress = clampedIn;
        const nextInLimit = Math.max(0, bItem.progress - minGapProg);
        if (nextInLimit < inTrackMax[inIdx]) inTrackMax[inIdx] = nextInLimit;
      }
    }

    if (routedAnyFromInput && inPrio === 'none') {
      m.splitterInputToggle = firstInputSide === 1 ? 0 : 1;
    }
    if (transferredOut || routedAnyFromInput) {
      this.host.wakeMachineAndNeighbors(m);
    }
  }

  public stepTunnelMachine(
    m: CapytorioMachine,
    clampedDt: number,
    beltRate: number,
    hasActiveDogs: boolean,
    topoRev: number
  ): void {
    if (m._simTunnelSteppedTick === this.host.simTickCounter) return;
    this.resolveTunnelTopology(m, topoRev);

    // Downstream-first guarantee: always step paired exit tunnel before its entrance tunnel
    const exitTunnel = m._cachedTunnelExit ?? null;
    if (exitTunnel && exitTunnel._simTunnelSteppedTick !== this.host.simTickCounter) {
      this.stepTunnelMachine(exitTunnel, clampedDt, beltRate, hasActiveDogs, topoRev);
    }
    m._simTunnelSteppedTick = this.host.simTickCounter;

    if (m.circuitEnabled === false) return;
    if (m.beltItems.length === 0) return;
    if (hasActiveDogs && this.host.isMachineBeltTileJammed(m)) return;

    const mTierMult = m.tierMult ?? 1.0;
    const stepProg = clampedDt * beltRate * mTierMult;
    const minGapProg = CAPYTORIO_BELT_ITEM_SPACING_M / CAPYTORIO_TILE_SIZE;
    const endFlush = Math.max(0.5, 1.0 - CAPYTORIO_BELT_HALF_ITEM_M / CAPYTORIO_TILE_SIZE);

    let transferTarget: CapytorioMachine | undefined;
    let isContinuousTransfer = false;
    let targetCurve: CapytorioBeltCurveShape = 'straight';
    let targetSplitSide: 0 | 1 = 0;

    if (exitTunnel) {
      transferTarget = exitTunnel;
      isContinuousTransfer = true;
    } else {
      transferTarget = m._cachedFrontTarget ?? undefined;
      if (transferTarget) {
        const handoff = this.isContinuousFrontHandoff(m.gx, m.gz, m.dir, transferTarget, topoRev);
        isContinuousTransfer = handoff.continuous;
        targetCurve = handoff.curve;
        targetSplitSide = handoff.splitterSide;
      }
    }

    let hasLane0 = false;
    let hasLane1 = false;
    const itemCount = m.beltItems.length;
    for (let bi = 0; bi < itemCount; bi++) {
      if (m.beltItems[bi].lane === 1) hasLane1 = true;
      else hasLane0 = true;
    }

    // Compute per-lane ceilings independently only for populated lanes so one blocked lane NEVER stalls the opposite lane
    let lane0Max = endFlush;
    let lane1Max = endFlush;
    if (isContinuousTransfer && transferTarget) {
      if (hasLane0) {
        lane0Max = this.computeContinuousLaneMaxForTarget(
          transferTarget,
          targetCurve,
          targetSplitSide,
          0,
          CAPYTORIO_TILE_SIZE
        );
      }
      if (hasLane1) {
        lane1Max = this.computeContinuousLaneMaxForTarget(
          transferTarget,
          targetCurve,
          targetSplitSide,
          1,
          CAPYTORIO_TILE_SIZE
        );
      }
    } else if (transferTarget) {
      if (hasLane0) {
        lane0Max = this.computeSideLoadFeederLaneMax(
          transferTarget,
          m.gx,
          m.gz,
          0,
          CAPYTORIO_TILE_SIZE,
          endFlush
        );
      }
      if (hasLane1) {
        lane1Max = this.computeSideLoadFeederLaneMax(
          transferTarget,
          m.gx,
          m.gz,
          1,
          CAPYTORIO_TILE_SIZE,
          endFlush
        );
      }
    }

    // Sort highest progress first (<= 8 items, zero-allocation insertion sort)
    if (itemCount > 1) {
      for (let a = 1; a < itemCount; a++) {
        const cur = m.beltItems[a];
        let b = a - 1;
        while (b >= 0 && m.beltItems[b].progress < cur.progress) {
          m.beltItems[b + 1] = m.beltItems[b];
          b--;
        }
        m.beltItems[b + 1] = cur;
      }
    }

    const worldStepMeters = stepProg * CAPYTORIO_TILE_SIZE;
    let writeIdx = 0;
    let transferredOut = false;
    let hadSideGlide = false;
    for (let bi = 0; bi < m.beltItems.length; bi++) {
      const bItem = m.beltItems[bi];
      if (bItem.uid === undefined) bItem.uid = this.host.nextBeltItemUid++;
      const lane: 0 | 1 = bItem.lane === 1 ? 1 : 0;
      const maxAllow = lane === 0 ? lane0Max : lane1Max;

      const prevProgress = bItem.progress;
      const sameTickTransfer = bItem.sideGlideTick === this.host.simTickCounter;
      const rawNext = sameTickTransfer ? prevProgress : prevProgress + stepProg;
      if (this.stepBeltItemSideGlide(bItem, worldStepMeters, CAPYTORIO_TILE_SIZE, maxAllow)) {
        hadSideGlide = true;
      } else {
        bItem.progress = Math.min(maxAllow, rawNext);
      }

      const stillGliding = bItem.sideGlideX !== undefined;
      if (transferTarget) {
        if (isContinuousTransfer) {
          const canHandoffWhileGliding =
            !stillGliding ||
            (transferTarget.type === 'belt' &&
              targetCurve === 'straight' &&
              transferTarget.dir === m.dir);
          if (
            canHandoffWhileGliding &&
            maxAllow >= 0.999 &&
            (rawNext >= 1.0 || bItem.progress >= 0.995)
          ) {
            const frontArcMeters =
              transferTarget.type === 'belt'
                ? getBeltLaneArcMeters(targetCurve, lane)
                : CAPYTORIO_TILE_SIZE;
            const carryoverProg = Math.max(0.002, (rawNext - 1.0) * (CAPYTORIO_TILE_SIZE / frontArcMeters));
            if (
              this.host.tryAcceptItemIntoTarget(
                transferTarget,
                bItem.item,
                m.gx,
                m.gz,
                lane,
                carryoverProg,
                false,
                bItem.stackCount,
                bItem.spoilage01
              )
            ) {
              const placedItem = transferTarget.beltItems[transferTarget.beltItems.length - 1];
              if (placedItem && stillGliding) {
                placedItem.sideGlideX = bItem.sideGlideX;
                if (bItem.sideGlideZ !== undefined) {
                  placedItem.sideGlideZ = bItem.sideGlideZ;
                }
                placedItem.sideGlideTick = this.host.simTickCounter;
              }
              const placedTailMeters = (placedItem ? placedItem.progress : carryoverProg) * frontArcMeters;
              const afterSeamMax = Math.max(
                0,
                1.0 - Math.max(0, CAPYTORIO_BELT_ITEM_SPACING_M - placedTailMeters) / CAPYTORIO_TILE_SIZE
              );
              if (lane === 0) {
                if (afterSeamMax < lane0Max) lane0Max = afterSeamMax;
              } else {
                if (afterSeamMax < lane1Max) lane1Max = afterSeamMax;
              }
              transferredOut = true;
              continue;
            }
          }
        } else if (
          !stillGliding &&
          maxAllow >= endFlush - 0.005 &&
          (rawNext >= endFlush - 0.005 || bItem.progress >= endFlush - 0.005)
        ) {
          const sideRemainM = (1.0 - rawNext) * CAPYTORIO_TILE_SIZE;
          if (
            this.host.tryAcceptItemIntoTarget(
              transferTarget,
              bItem.item,
              m.gx,
              m.gz,
              lane,
              undefined,
              false,
              bItem.stackCount,
              bItem.spoilage01,
              sideRemainM
            )
          ) {
            const afterSideMax = this.computeSideLoadFeederLaneMax(
              transferTarget,
              m.gx,
              m.gz,
              lane,
              CAPYTORIO_TILE_SIZE,
              endFlush
            );
            if (lane === 0) {
              if (afterSideMax < lane0Max) lane0Max = afterSideMax;
            } else {
              if (afterSideMax < lane1Max) lane1Max = afterSideMax;
            }
            transferredOut = true;
            continue;
          }
        }
      }

      const nextLimit = Math.max(0, bItem.progress - minGapProg);
      if (lane === 0) {
        if (nextLimit < lane0Max) lane0Max = nextLimit;
      } else {
        if (nextLimit < lane1Max) lane1Max = nextLimit;
      }
      m.beltItems[writeIdx++] = bItem;
    }
    if (writeIdx !== m.beltItems.length) {
      m.beltItems.length = writeIdx;
    }
    if (transferredOut || hadSideGlide) {
      this.host.wakeNeighborsAroundTile(m.gx, m.gz, 1);
      if (m._cachedTunnelRole === 'output' && m._cachedTunnelPartner) {
        this.host.wakeMachine(m._cachedTunnelPartner);
      }
    }
  }

}
