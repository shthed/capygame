import { CAPYTORIO_DIR_DX, CAPYTORIO_DIR_DZ } from '../core/CapytorioLogisticsMath';
import {
  CAPYTORIO_LANDING_PAD_GX,
  CAPYTORIO_LANDING_PAD_GZ,
  type CapytorioDirection,
} from '../core/CapytorioData';
import {
  findNearestCapytorioResourceTiles,
  sampleCapytorioBaseResource,
} from '../mapgen/CapytorioTerrainGen';
import type { CapytorioFactoryEngine } from '../sim/CapytorioFactoryEngine';
import {
  isRectAvailable,
  isTileAvailable,
  manhattan,
  reserveRect,
  tileKey,
  type GridCoord,
  type StarterResourceType,
} from './CapytorioTutorialSpatialCore';

/** Yellow transport belt capacity: 1.65 tiles/s x 8 items/tile = 13.2 items/s. */
export const STARTER_FULL_BELT_ITEMS_PER_SEC = 13.2;
/** Electric mining drill output rate (~0.55 ore/s); 24 drills saturate one full yellow belt. */
export const STARTER_ELECTRIC_DRILL_ORE_PER_SEC = 0.55;
export const STARTER_FULL_BELT_TARGET_DRILLS = 24;
/** Electric furnace plate throughput (craftingSpeed 2.0 / 3.2s craft time = 0.625 plates/s). */
export const STARTER_ELECTRIC_FURNACE_PLATES_PER_SEC = 0.625;

/**
 * Computes an even double-row Electric furnace count that processes the full ore output of
 * `drillCount` Electric mining drills (capped at 24 furnaces = 12 pairs for a full yellow belt).
 */
export function computeMatchedSmelterFurnaceCount(drillCount: number): number {
  const needed =
    (Math.max(1, drillCount) * STARTER_ELECTRIC_DRILL_ORE_PER_SEC) /
    STARTER_ELECTRIC_FURNACE_PLATES_PER_SEC;
  const evenCount = Math.ceil(needed / 2) * 2;
  return Math.min(24, Math.max(4, evenCount));
}

export interface IronMiningDrillPlan {
  gx: number;
  gz: number;
  dir: CapytorioDirection;
  ejectTile: GridCoord;
  side: 'left' | 'right';
}

export interface ScalableIronMiningArrayCandidate {
  drills: IronMiningDrillPlan[];
  oreBelt: GridCoord[];
  /** Parallel auxiliary mining-column belts that side-load cleanly onto the primary `oreBelt` */
  auxBelts?: Array<{ path: GridCoord[]; finalDir: CapytorioDirection }>;
  exitTile: GridCoord;
  beltDir: CapytorioDirection;
  symmetric: boolean;
  score: number;
  expansionClearanceTiles: GridCoord[];
}

/**
 * Picks up to `maxCount` highest-scoring candidates while ensuring directional diversity first
 * (best candidate per distinct `beltDir` before filling remaining slots by score) so downstream
 * fallback loops try genuinely distinct ore-patch exit sides.
 */
export function pickDirectionallyDiverseCandidates<T extends { beltDir: CapytorioDirection }>(
  scoredSortedDesc: readonly { item: T; score: number }[],
  maxCount: number
): T[] {
  const picked: T[] = [];
  const seenDirs = new Set<number>();
  for (let i = 0; i < scoredSortedDesc.length && picked.length < maxCount; i++) {
    const cand = scoredSortedDesc[i].item;
    if (seenDirs.has(cand.beltDir)) continue;
    seenDirs.add(cand.beltDir);
    picked.push(cand);
  }
  for (let i = 0; i < scoredSortedDesc.length && picked.length < maxCount; i++) {
    const cand = scoredSortedDesc[i].item;
    if (picked.includes(cand)) continue;
    picked.push(cand);
  }
  return picked;
}

/**
 * Collects the full contiguous resource patch tiles around the nearest matching tile to `nearTarget`
 * so `findScalableMiningArrayCandidates` packs Iron, Copper, and Coal patches identically.
 */
export function collectContiguousResourcePatchTiles(
  resource: 'iron_ore' | 'copper_ore' | 'coal' | 'stone',
  nearTarget: GridCoord,
  maxRadius: number = 360,
  maxPatchTiles: number = 1600
): GridCoord[] {
  let seeds = findNearestCapytorioResourceTiles(resource, nearTarget.gx, nearTarget.gz, maxRadius, 12);
  if (seeds.length === 0) {
    seeds = findNearestCapytorioResourceTiles(
      resource,
      CAPYTORIO_LANDING_PAD_GX,
      CAPYTORIO_LANDING_PAD_GZ,
      maxRadius,
      12
    );
  }
  if (seeds.length === 0) return [];

  const anchor = seeds[0];
  const patch: GridCoord[] = [];
  const visited = new Set<string>();
  const queue: GridCoord[] = [anchor];
  visited.add(tileKey(anchor.gx, anchor.gz));
  let head = 0;
  while (head < queue.length && patch.length < maxPatchTiles) {
    const cur = queue[head++];
    patch.push(cur);
    for (let dz = -2; dz <= 2; dz++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (dx === 0 && dz === 0) continue;
        const nx = cur.gx + dx;
        const nz = cur.gz + dz;
        const k = tileKey(nx, nz);
        if (visited.has(k)) continue;
        if (sampleCapytorioBaseResource(nx, nz)?.resource === resource) {
          visited.add(k);
          queue.push({ gx: nx, gz: nz });
        }
      }
    }
  }
  return patch;
}

/**
 * Checks whether a 3x3 drill placed at (gx, gz) will extract `targetResource` first
 * (matching CapytorioFactoryEngine.findFirstOreInFootprint scan order) and counts matching ore tiles.
 */
export function evaluateDrillOreMatch(
  engine: CapytorioFactoryEngine,
  gx: number,
  gz: number,
  targetResource: StarterResourceType,
  allowMixed: boolean = false
): { valid: boolean; matchingTiles: number; totalRichness: number } {
  const firstSolid = engine.findFirstOreInFootprint(gx, gz, 3, 3, 'solid')?.resource ?? null;
  if (firstSolid !== targetResource) {
    return { valid: false, matchingTiles: 0, totalRichness: 0 };
  }
  let matchingTiles = 0;
  let otherSolidTiles = 0;
  let totalRichness = 0;
  for (let dx = 0; dx < 3; dx++) {
    for (let dz = 0; dz < 3; dz++) {
      const res = engine.getResourceAt(gx + dx, gz + dz);
      if (!res || res.resource === 'crude_oil') continue;
      if (res.resource === targetResource) {
        matchingTiles++;
        totalRichness += res.richness;
      } else {
        otherSolidTiles++;
      }
    }
  }
  return {
    valid: matchingTiles > 0 && (allowMixed || otherSolidTiles === 0),
    matchingTiles: Math.max(1, matchingTiles - otherSolidTiles * 3),
    totalRichness,
  };
}

/**
 * Computes the 3-tile open expansion tail behind a mining array along `-beltDir`.
 */
export function computeMiningTailClearance(
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  beltDir: CapytorioDirection
): GridCoord[] {
  const tiles: GridCoord[] = [];
  if (beltDir === 2) {
    for (let z = minZ - 3; z < minZ; z++) {
      for (let x = minX; x <= maxX; x++) tiles.push({ gx: x, gz: z });
    }
  } else if (beltDir === 0) {
    for (let z = maxZ + 1; z <= maxZ + 3; z++) {
      for (let x = minX; x <= maxX; x++) tiles.push({ gx: x, gz: z });
    }
  } else if (beltDir === 1) {
    for (let x = minX - 3; x < minX; x++) {
      for (let z = minZ; z <= maxZ; z++) tiles.push({ gx: x, gz: z });
    }
  } else {
    for (let x = maxX + 1; x <= maxX + 3; x++) {
      for (let z = minZ; z <= maxZ; z++) tiles.push({ gx: x, gz: z });
    }
  }
  return tiles;
}

/**
 * Given a single-spine mining drill array and a chosen consumer intake `target`,
 * flips the center ore belt direction (`beltDir -> opposite`) whenever the opposite exit tile
 * is clear and strictly closer to `target` -- eliminating U-turn belts looping back across drills.
 */
export function orientMiningArrayTowardTarget(
  engine: CapytorioFactoryEngine,
  mine: ScalableIronMiningArrayCandidate,
  reserved: ReadonlySet<string>,
  target: GridCoord
): ScalableIronMiningArrayCandidate {
  if ((mine.auxBelts && mine.auxBelts.length > 0) || mine.oreBelt.length < 2) {
    return mine;
  }
  const revDir = ((mine.beltDir + 2) & 3) as CapytorioDirection;
  const revDx = CAPYTORIO_DIR_DX[revDir];
  const revDz = CAPYTORIO_DIR_DZ[revDir];
  const backTile = mine.oreBelt[0];
  const revExit: GridCoord = { gx: backTile.gx + revDx, gz: backTile.gz + revDz };

  const curDist = manhattan(mine.exitTile, target);
  const revDist = manhattan(revExit, target);
  if (revDist >= curDist) {
    return mine;
  }

  if (!isTileAvailable(engine, reserved, revExit.gx, revExit.gz)) {
    return mine;
  }
  let minX = revExit.gx;
  let maxX = revExit.gx;
  let minZ = revExit.gz;
  let maxZ = revExit.gz;
  const oldExit = mine.oreBelt[mine.oreBelt.length - 1];
  let oldExitIsEjectTile = false;
  for (let i = 0; i < mine.drills.length; i++) {
    const d = mine.drills[i];
    if (revExit.gx >= d.gx && revExit.gx <= d.gx + 2 && revExit.gz >= d.gz && revExit.gz <= d.gz + 2) {
      return mine;
    }
    if (d.ejectTile.gx === oldExit.gx && d.ejectTile.gz === oldExit.gz) {
      oldExitIsEjectTile = true;
    }
    if (d.gx < minX) minX = d.gx;
    if (d.gx + 2 > maxX) maxX = d.gx + 2;
    if (d.gz < minZ) minZ = d.gz;
    if (d.gz + 2 > maxZ) maxZ = d.gz + 2;
  }

  const coreEnd = oldExitIsEjectTile ? mine.oreBelt.length : mine.oreBelt.length - 1;
  const newBelt: GridCoord[] = [];
  for (let i = coreEnd - 1; i >= 0; i--) {
    const pt = mine.oreBelt[i];
    newBelt.push(pt);
    if (pt.gx < minX) minX = pt.gx;
    if (pt.gx > maxX) maxX = pt.gx;
    if (pt.gz < minZ) minZ = pt.gz;
    if (pt.gz > maxZ) maxZ = pt.gz;
  }
  newBelt.push(revExit);

  return {
    ...mine,
    drills: mine.drills.slice().reverse(),
    oreBelt: newBelt,
    exitTile: revExit,
    beltDir: revDir,
    expansionClearanceTiles: computeMiningTailClearance(minX, maxX, minZ, maxZ, revDir),
  };
}

export interface ContiguousMiningColumnRun {
  drills: IronMiningDrillPlan[];
  oreBelt: GridCoord[];
  exitTile: GridCoord;
  frontRowEdge: number;
  backEjectAlong: number;
  rowPhase: number;
  potentialDrills: number;
  potentialPairedRows: number;
  pairedRows: number;
  leftCount: number;
  rightCount: number;
  totalMatchTiles: number;
  exitEdgeDistance: number;
}

export function extractBestContiguousMiningColumn(
  engine: CapytorioFactoryEngine,
  targetResource: 'iron_ore' | 'copper_ore' | 'coal',
  reserved: ReadonlySet<string>,
  isVert: boolean,
  fwd: 1 | -1,
  colCross: number,
  phase: number,
  patchMinAlong: number,
  patchMaxAlong: number,
  maxDrills: number
): ContiguousMiningColumnRun | null {
  if (maxDrills <= 0) return null;
  const toWorld = (along: number, cross: number): GridCoord =>
    isVert ? { gx: cross, gz: along } : { gx: along, gz: cross };
  const leftDir: CapytorioDirection = isVert ? 1 : 2;
  const rightDir: CapytorioDirection = isVert ? 3 : 0;

  const tryDrill = (
    rowAlong: number,
    side: 'left' | 'right'
  ): { drill: IronMiningDrillPlan; matchTiles: number } | null => {
    const origin = toWorld(rowAlong, side === 'left' ? colCross - 3 : colCross + 1);
    if (!isRectAvailable(engine, reserved, origin.gx, origin.gz, 3, 3)) return null;
    const match = evaluateDrillOreMatch(engine, origin.gx, origin.gz, targetResource);
    if (!match.valid) return null;
    return {
      drill: {
        gx: origin.gx,
        gz: origin.gz,
        dir: side === 'left' ? leftDir : rightDir,
        ejectTile: toWorld(rowAlong + 1, colCross),
        side,
      },
      matchTiles: match.matchingTiles,
    };
  };

  interface RowSlot {
    r: number;
    left: { drill: IronMiningDrillPlan; matchTiles: number } | null;
    right: { drill: IronMiningDrillPlan; matchTiles: number } | null;
  }

  const segments: RowSlot[][] = [];
  let currentSeg: RowSlot[] = [];

  const startRow = (() => {
    if (fwd > 0) {
      let r = patchMaxAlong;
      while (((r % 3) + 3) % 3 !== phase) r--;
      return r;
    }
    let r = patchMinAlong - 2;
    while (((r % 3) + 3) % 3 !== phase) r++;
    return r;
  })();

  for (
    let r = startRow;
    fwd > 0 ? r >= patchMinAlong - 2 : r <= patchMaxAlong;
    r -= fwd * 3
  ) {
    const ejectPt = toWorld(r + 1, colCross);
    const spineOk = isTileAvailable(engine, reserved, ejectPt.gx, ejectPt.gz);
    const left = spineOk ? tryDrill(r, 'left') : null;
    const right = spineOk ? tryDrill(r, 'right') : null;
    if (left || right) {
      currentSeg.push({ r, left, right });
    } else if (currentSeg.length > 0) {
      segments.push(currentSeg);
      currentSeg = [];
    }
  }
  if (currentSeg.length > 0) segments.push(currentSeg);
  if (segments.length === 0) return null;

  let bestRun: ContiguousMiningColumnRun | null = null;
  let bestScore = -Infinity;

  for (let si = 0; si < segments.length; si++) {
    const seg = segments[si];
    let potentialDrills = 0;
    let potentialPairedRows = 0;
    for (let i = 0; i < seg.length; i++) {
      const hasL = Boolean(seg[i].left);
      const hasR = Boolean(seg[i].right);
      potentialDrills += (hasL ? 1 : 0) + (hasR ? 1 : 0);
      if (hasL && hasR) potentialPairedRows++;
    }

    const drills: IronMiningDrillPlan[] = [];
    let leftCount = 0;
    let rightCount = 0;
    let pairedRows = 0;
    let totalMatchTiles = 0;
    let usedRows = 0;

    for (let i = 0; i < seg.length && drills.length < maxDrills; i++) {
      const row = seg[i];
      const rem = maxDrills - drills.length;
      if (rem >= 2 && row.left && row.right) {
        drills.push(row.left.drill, row.right.drill);
        leftCount++;
        rightCount++;
        pairedRows++;
        totalMatchTiles += row.left.matchTiles + row.right.matchTiles;
        usedRows = i + 1;
      } else if (row.left && (!row.right || leftCount <= rightCount)) {
        drills.push(row.left.drill);
        leftCount++;
        totalMatchTiles += row.left.matchTiles;
        usedRows = i + 1;
      } else if (row.right) {
        drills.push(row.right.drill);
        rightCount++;
        totalMatchTiles += row.right.matchTiles;
        usedRows = i + 1;
      }
    }
    if (drills.length === 0 || usedRows === 0) continue;

    const frontRow = seg[0].r;
    const backRow = seg[usedRows - 1].r;
    const frontRowEdge = fwd > 0 ? frontRow + 2 : frontRow;
    const backEjectAlong = backRow + 1;
    const exitAlong = frontRowEdge + fwd;

    const oreBelt: GridCoord[] = [];
    let beltOk = true;
    for (let a = backEjectAlong; fwd > 0 ? a <= exitAlong : a >= exitAlong; a += fwd) {
      const pt = toWorld(a, colCross);
      if (!isTileAvailable(engine, reserved, pt.gx, pt.gz)) {
        beltOk = false;
        break;
      }
      oreBelt.push(pt);
    }
    if (!beltOk || oreBelt.length < 2) continue;

    const exitTile = oreBelt[oreBelt.length - 1];
    const exitEdgeDistance =
      fwd > 0
        ? Math.max(0, patchMaxAlong - frontRowEdge)
        : Math.max(0, frontRowEdge - patchMinAlong);

    const runScore =
      drills.length * 140 +
      potentialDrills * 50 +
      pairedRows * 45 +
      potentialPairedRows * 25 +
      totalMatchTiles * 2 -
      exitEdgeDistance * 8;

    if (runScore > bestScore) {
      bestScore = runScore;
      bestRun = {
        drills,
        oreBelt,
        exitTile,
        frontRowEdge,
        backEjectAlong,
        rowPhase: phase,
        potentialDrills,
        potentialPairedRows,
        pairedRows,
        leftCount,
        rightCount,
        totalMatchTiles,
        exitEdgeDistance,
      };
    }
  }

  return bestRun;
}

function expandMiningArrayToFullBelt(
  engine: CapytorioFactoryEngine,
  base: ScalableIronMiningArrayCandidate,
  oreTiles: readonly GridCoord[],
  targetResource: 'iron_ore' | 'copper_ore' | 'coal',
  reserved: ReadonlySet<string>,
  targetDrills: number
): ScalableIronMiningArrayCandidate {
  if (base.drills.length === 0 || base.oreBelt.length === 0 || base.drills.length >= targetDrills) {
    return base;
  }

  const isVert = base.beltDir === 0 || base.beltDir === 2;
  const fwd: 1 | -1 = base.beltDir === 2 || base.beltDir === 1 ? 1 : -1;
  const primaryCross = isVert ? base.exitTile.gx : base.exitTile.gz;
  const toWorld = (along: number, cross: number): GridCoord =>
    isVert ? { gx: cross, gz: along } : { gx: along, gz: cross };

  let patchMinAlong = Infinity;
  let patchMaxAlong = -Infinity;
  let patchMinCross = Infinity;
  let patchMaxCross = -Infinity;
  for (let i = 0; i < oreTiles.length; i++) {
    const t = oreTiles[i];
    const a = isVert ? t.gz : t.gx;
    const c = isVert ? t.gx : t.gz;
    if (a < patchMinAlong) patchMinAlong = a;
    if (a > patchMaxAlong) patchMaxAlong = a;
    if (c < patchMinCross) patchMinCross = c;
    if (c > patchMaxCross) patchMaxCross = c;
  }

  const localRes = new Set<string>(reserved);
  const drills: IronMiningDrillPlan[] = base.drills.slice();
  const oreBelt: GridCoord[] = base.oreBelt.slice();
  const auxBelts: Array<{ path: GridCoord[]; finalDir: CapytorioDirection }> = [];

  for (let i = 0; i < drills.length; i++) {
    reserveRect(localRes, drills[i].gx, drills[i].gz, 3, 3);
  }
  for (let i = 0; i < oreBelt.length; i++) {
    localRes.add(tileKey(oreBelt[i].gx, oreBelt[i].gz));
  }

  let minDrillAlong = Infinity;
  let maxDrillAlong = -Infinity;
  for (let i = 0; i < drills.length; i++) {
    const a = isVert ? drills[i].gz : drills[i].gx;
    if (a < minDrillAlong) minDrillAlong = a;
    if (a > maxDrillAlong) maxDrillAlong = a;
  }
  const rowPhase = ((minDrillAlong % 3) + 3) % 3;
  let beltEndAlong = isVert ? oreBelt[oreBelt.length - 1].gz : oreBelt[oreBelt.length - 1].gx;
  let frontMostDrillEdge = fwd > 0 ? maxDrillAlong + 2 : minDrillAlong;

  const allColOffsets = [8, -8, 16, -16, 24, -24, 32, -32];
  const usedOffsets = new Set<number>();

  interface ParallelColumnCandidate {
    colOffset: number;
    run: ContiguousMiningColumnRun;
    primaryExt: GridCoord[];
    auxPath: GridCoord[];
    turnDir: CapytorioDirection;
    needPrimaryFront: number;
    combinedFrontEdge: number;
    rankScore: number;
  }

  while (drills.length < targetDrills) {
    const remainingBudget = targetDrills - drills.length;
    let bestParallel: ParallelColumnCandidate | null = null;

    for (let oi = 0; oi < allColOffsets.length; oi++) {
      const colOffset = allColOffsets[oi];
      if (usedOffsets.has(colOffset)) continue;
      const auxCross = primaryCross + colOffset;
      if (auxCross + 3 < patchMinCross || auxCross - 3 > patchMaxCross) continue;

      let run = extractBestContiguousMiningColumn(
        engine,
        targetResource,
        localRes,
        isVert,
        fwd,
        auxCross,
        rowPhase,
        patchMinAlong,
        patchMaxAlong,
        remainingBudget
      );
      if (!run) {
        for (let altPhase = 0; altPhase < 3; altPhase++) {
          if (altPhase === rowPhase) continue;
          const altRun = extractBestContiguousMiningColumn(
            engine,
            targetResource,
            localRes,
            isVert,
            fwd,
            auxCross,
            altPhase,
            patchMinAlong,
            patchMaxAlong,
            remainingBudget
          );
          if (altRun && (!run || altRun.potentialDrills > run.potentialDrills)) {
            run = altRun;
          }
        }
      }
      if (!run || run.drills.length === 0) continue;

      const colRes = new Set<string>(localRes);
      for (let i = 0; i < run.drills.length; i++) {
        reserveRect(colRes, run.drills[i].gx, run.drills[i].gz, 3, 3);
      }

      const combinedFrontEdge =
        fwd > 0
          ? Math.max(frontMostDrillEdge, run.frontRowEdge)
          : Math.min(frontMostDrillEdge, run.frontRowEdge);
      const crossStep = colOffset > 0 ? -1 : 1;
      const turnDir: CapytorioDirection = isVert
        ? crossStep < 0
          ? 3
          : 1
        : crossStep < 0
          ? 0
          : 2;

      let chosenMerge: {
        primaryExt: GridCoord[];
        auxPath: GridCoord[];
        needPrimaryFront: number;
      } | null = null;

      for (let ahead = 1; ahead <= 5 && !chosenMerge; ahead++) {
        const mergeAlong = combinedFrontEdge + fwd * ahead;
        const needPrimaryFront =
          fwd > 0
            ? Math.max(beltEndAlong, mergeAlong + fwd)
            : Math.min(beltEndAlong, mergeAlong + fwd);

        const primaryExt: GridCoord[] = [];
        let ok = true;
        for (
          let a = beltEndAlong + fwd;
          fwd > 0 ? a <= needPrimaryFront : a >= needPrimaryFront;
          a += fwd
        ) {
          const pt = toWorld(a, primaryCross);
          if (!isTileAvailable(engine, colRes, pt.gx, pt.gz)) {
            ok = false;
            break;
          }
          primaryExt.push(pt);
        }
        if (!ok) continue;

        const auxPath: GridCoord[] = [];
        for (let a = run.backEjectAlong; fwd > 0 ? a <= mergeAlong : a >= mergeAlong; a += fwd) {
          const pt = toWorld(a, auxCross);
          if (!isTileAvailable(engine, colRes, pt.gx, pt.gz)) {
            ok = false;
            break;
          }
          auxPath.push(pt);
        }
        if (!ok) continue;

        for (let c = auxCross + crossStep; c !== primaryCross; c += crossStep) {
          const pt = toWorld(mergeAlong, c);
          if (!isTileAvailable(engine, colRes, pt.gx, pt.gz)) {
            ok = false;
            break;
          }
          auxPath.push(pt);
        }
        if (!ok || auxPath.length < 2) continue;

        chosenMerge = { primaryExt, auxPath, needPrimaryFront };
      }

      if (!chosenMerge) continue;

      const isSingleSidedOnly = run.pairedRows === 0;
      const isShortPatchy = run.potentialDrills <= 2;
      const rankScore =
        run.potentialPairedRows * 160 +
        run.potentialDrills * 100 +
        run.drills.length * 45 +
        run.totalMatchTiles * 1.5 -
        (isSingleSidedOnly ? 320 : 0) -
        (isShortPatchy ? 200 : 0) -
        Math.abs(colOffset) * 2.5 -
        run.exitEdgeDistance * 4;

      if (!bestParallel || rankScore > bestParallel.rankScore) {
        bestParallel = {
          colOffset,
          run,
          primaryExt: chosenMerge.primaryExt,
          auxPath: chosenMerge.auxPath,
          turnDir,
          needPrimaryFront: chosenMerge.needPrimaryFront,
          combinedFrontEdge,
          rankScore,
        };
      }
    }

    if (!bestParallel) break;
    usedOffsets.add(bestParallel.colOffset);

    for (let i = 0; i < bestParallel.run.drills.length; i++) {
      drills.push(bestParallel.run.drills[i]);
      reserveRect(
        localRes,
        bestParallel.run.drills[i].gx,
        bestParallel.run.drills[i].gz,
        3,
        3
      );
    }
    for (let i = 0; i < bestParallel.primaryExt.length; i++) {
      oreBelt.push(bestParallel.primaryExt[i]);
      localRes.add(tileKey(bestParallel.primaryExt[i].gx, bestParallel.primaryExt[i].gz));
    }
    for (let i = 0; i < bestParallel.auxPath.length; i++) {
      localRes.add(tileKey(bestParallel.auxPath[i].gx, bestParallel.auxPath[i].gz));
    }
    auxBelts.push({ path: bestParallel.auxPath, finalDir: bestParallel.turnDir });
    beltEndAlong = bestParallel.needPrimaryFront;
    frontMostDrillEdge = bestParallel.combinedFrontEdge;
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < drills.length; i++) {
    const d = drills[i];
    if (d.gx < minX) minX = d.gx;
    if (d.gx + 2 > maxX) maxX = d.gx + 2;
    if (d.gz < minZ) minZ = d.gz;
    if (d.gz + 2 > maxZ) maxZ = d.gz + 2;
  }

  return {
    drills,
    oreBelt,
    auxBelts: auxBelts.length > 0 ? auxBelts : undefined,
    exitTile: oreBelt[oreBelt.length - 1],
    beltDir: base.beltDir,
    symmetric: base.symmetric,
    score: base.score + (drills.length - base.drills.length) * 140 - auxBelts.length * 40,
    expansionClearanceTiles: computeMiningTailClearance(minX, maxX, minZ, maxZ, base.beltDir),
  };
}

/**
 * Finds middle-edge, longest-contiguous-line-first full-belt Electric mining array candidates
 * across all 4 cardinal belt exit directions for Iron Ore, Copper Ore, and Coal patches.
 */
export function findScalableMiningArrayCandidates(
  engine: CapytorioFactoryEngine,
  oreTiles: readonly GridCoord[],
  targetResource: 'iron_ore' | 'copper_ore' | 'coal',
  reserved: ReadonlySet<string>,
  targetDrills: number,
  minDrills: number,
  maxCandidates: number
): ScalableIronMiningArrayCandidate[] {
  if (oreTiles.length === 0) return [];

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let sumX = 0;
  let sumZ = 0;
  for (let i = 0; i < oreTiles.length; i++) {
    const t = oreTiles[i];
    if (t.gx < minX) minX = t.gx;
    if (t.gx > maxX) maxX = t.gx;
    if (t.gz < minZ) minZ = t.gz;
    if (t.gz > maxZ) maxZ = t.gz;
    sumX += t.gx;
    sumZ += t.gz;
  }
  const centerX = sumX / oreTiles.length;
  const centerZ = sumZ / oreTiles.length;

  const diversePrimary: ScalableIronMiningArrayCandidate[] = [];
  const quotaPerDir = Math.max(4, Math.floor(maxCandidates / 4));

  for (let dirIdx = 0; dirIdx < 4; dirIdx++) {
    const beltDir = dirIdx as CapytorioDirection;
    const isVert = beltDir === 0 || beltDir === 2;
    const fwd: 1 | -1 = beltDir === 2 || beltDir === 1 ? 1 : -1;
    const crossCenter = isVert ? centerX : centerZ;
    const patchMinCross = isVert ? minX : minZ;
    const patchMaxCross = isVert ? maxX : maxZ;
    const patchMinAlong = isVert ? minZ : minX;
    const patchMaxAlong = isVert ? maxZ : maxX;

    const dirCandidates: Array<{ cand: ScalableIronMiningArrayCandidate; colCross: number }> = [];

    for (let colCross = patchMinCross - 1; colCross <= patchMaxCross + 1; colCross++) {
      let bestColCand: ScalableIronMiningArrayCandidate | null = null;
      for (let phase = 0; phase < 3; phase++) {
        const run = extractBestContiguousMiningColumn(
          engine,
          targetResource,
          reserved,
          isVert,
          fwd,
          colCross,
          phase,
          patchMinAlong,
          patchMaxAlong,
          targetDrills
        );
        if (!run || run.drills.length < minDrills) continue;

        const exitOffOre =
          sampleCapytorioBaseResource(run.exitTile.gx, run.exitTile.gz)?.resource !== targetResource
            ? 28
            : 0;
        const crossDistFromMid = Math.abs(colCross - crossCenter);
        const symmetric = run.leftCount > 0 && run.rightCount > 0;
        const balancedPairs = Math.min(run.leftCount, run.rightCount);

        const score =
          run.drills.length * 185 +
          run.pairedRows * 55 +
          balancedPairs * 22 +
          (symmetric ? 120 : 0) +
          exitOffOre +
          run.totalMatchTiles * 1.8 -
          crossDistFromMid * 42 -
          run.exitEdgeDistance * 12;

        if (!bestColCand || score > bestColCand.score) {
          let dMinX = Infinity;
          let dMaxX = -Infinity;
          let dMinZ = Infinity;
          let dMaxZ = -Infinity;
          for (let i = 0; i < run.drills.length; i++) {
            const d = run.drills[i];
            if (d.gx < dMinX) dMinX = d.gx;
            if (d.gx + 2 > dMaxX) dMaxX = d.gx + 2;
            if (d.gz < dMinZ) dMinZ = d.gz;
            if (d.gz + 2 > dMaxZ) dMaxZ = d.gz + 2;
          }
          bestColCand = {
            drills: run.drills,
            oreBelt: run.oreBelt,
            exitTile: run.exitTile,
            beltDir,
            symmetric,
            score,
            expansionClearanceTiles: computeMiningTailClearance(
              dMinX,
              dMaxX,
              dMinZ,
              dMaxZ,
              beltDir
            ),
          };
        }
      }
      if (bestColCand) {
        dirCandidates.push({ cand: bestColCand, colCross });
      }
    }

    dirCandidates.sort((a, b) => b.cand.score - a.cand.score);
    const pickedCross: number[] = [];
    for (let i = 0; i < dirCandidates.length && pickedCross.length < quotaPerDir; i++) {
      const item = dirCandidates[i];
      if (pickedCross.length > 0 && pickedCross.some((c) => Math.abs(c - item.colCross) < 2)) {
        continue;
      }
      pickedCross.push(item.colCross);
      diversePrimary.push(item.cand);
    }
    if (pickedCross.length < quotaPerDir) {
      for (let i = 0; i < dirCandidates.length && pickedCross.length < quotaPerDir; i++) {
        const item = dirCandidates[i];
        if (pickedCross.includes(item.colCross)) continue;
        pickedCross.push(item.colCross);
        diversePrimary.push(item.cand);
      }
    }
  }

  if (diversePrimary.length === 0) {
    return [];
  }

  const expanded =
    targetDrills > 4
      ? diversePrimary.map((cand) =>
          expandMiningArrayToFullBelt(engine, cand, oreTiles, targetResource, reserved, targetDrills)
        )
      : diversePrimary;

  expanded.sort((a, b) => {
    if (b.drills.length !== a.drills.length) return b.drills.length - a.drills.length;
    const auxA = a.auxBelts?.length ?? 0;
    const auxB = b.auxBelts?.length ?? 0;
    if (auxA !== auxB) return auxA - auxB;
    return b.score - a.score;
  });
  return expanded.slice(0, maxCandidates);
}
