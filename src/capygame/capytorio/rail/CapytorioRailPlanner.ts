/**
 * Capytorio Factorio 2.1 (FFF-377) Curved & Elevated Rail Planner.
 *
 * Implements authentic Radius-13 piece-transition A* pathfinding across:
 *   - straight-rail (cardinal, 2 tiles, cost 1)
 *   - diagonal straight-rail (45°, 2x2 tiles, cost 1)
 *   - half-diagonal-rail (1:2 / 2:1 slope, 2x4 tiles, cost 2)
 *   - curved-rail-a (cardinal <-> half-diagonal, (1,5)/(5,1), R=13, cost 3)
 *   - curved-rail-b (half-diagonal <-> diagonal, (3,4)/(4,3), R=13, cost 3)
 *   - 4x16 elevated rail ramps & 3x3 rail supports (ground & elevated curves)
 *
 * Pure simulation module (ZERO Three.js imports).
 */

import type { CapytorioItemId } from '../core/CapytorioData';
import type {
  CapytorioRailNetworkHandle,
  CapytorioRailPlannerContext,
  CapytorioRailPlannerHandle,
  CapytorioRailPlannerPiece,
  CapytorioRailPlannerPreview,
} from './CapytorioRailContracts';
import {
  CAPYTORIO_RAIL_RAMP_LENGTH_TILES,
  CAPYTORIO_RAIL_SUPPORT_MAX_SPAN_TILES,
} from './CapytorioRailNetwork';
import {
  classifyRailPieceKind,
  DIR16_UNIT_VECTORS,
  getFactorio21PortParity,
  getRailPieceItemCost,
  getRailPieceTemplate,
  isCardinalDir16,
  normalizeDir16,
  oppositeDir16,
  shortestDir16Diff,
  snapToFactorio21Parity,
} from './CapytorioRailGeometry';

const DEFAULT_MAX_STEPS = 4500;
const SINGLE_SNAP_RADIUS_TILES = 3.2;

interface AStarNode {
  readonly key: string;
  readonly gx: number;
  readonly gz: number;
  readonly dir16: number;
  readonly elevated: boolean;
  readonly g: number;
  readonly f: number;
  readonly parent: AStarNode | null;
  readonly viaPiece: CapytorioRailPlannerPiece | null;
  readonly viaRamp: { gx: number; gz: number; dir16: number } | null;
}

class MinHeap {
  private readonly items: AStarNode[] = [];

  public get size(): number {
    return this.items.length;
  }

  public push(node: AStarNode): void {
    const arr = this.items;
    arr.push(node);
    let idx = arr.length - 1;
    while (idx > 0) {
      const parentIdx = (idx - 1) >> 1;
      if (arr[parentIdx].f <= arr[idx].f) break;
      const tmp = arr[parentIdx];
      arr[parentIdx] = arr[idx];
      arr[idx] = tmp;
      idx = parentIdx;
    }
  }

  public pop(): AStarNode | undefined {
    const arr = this.items;
    if (arr.length === 0) return undefined;
    const top = arr[0];
    const last = arr.pop()!;
    if (arr.length > 0) {
      arr[0] = last;
      let idx = 0;
      const len = arr.length;
      while (true) {
        const left = (idx << 1) + 1;
        const right = left + 1;
        let smallest = idx;
        if (left < len && arr[left].f < arr[smallest].f) smallest = left;
        if (right < len && arr[right].f < arr[smallest].f) smallest = right;
        if (smallest === idx) break;
        const tmp = arr[idx];
        arr[idx] = arr[smallest];
        arr[smallest] = tmp;
        idx = smallest;
      }
    }
    return top;
  }
}

function stateKey(gx: number, gz: number, dir16: number, elevated: boolean): string {
  return `${gx},${gz},${dir16},${elevated ? 1 : 0}`;
}

function snapCoordToTargetParity(v: number, parity: 0 | 1): number {
  const s = Math.round((v - parity) / 2) * 2 + parity;
  return s === 0 ? 0 : s;
}

function getCardinalUnit(dir16: number): { ux: number; uz: number } {
  switch (normalizeDir16(dir16)) {
    case 0:
      return { ux: 0, uz: -1 };
    case 4:
      return { ux: 1, uz: 0 };
    case 8:
      return { ux: 0, uz: 1 };
    case 12:
      return { ux: -1, uz: 0 };
    default:
      return { ux: 0, uz: 0 };
  }
}

function vectorToNearestDir16(dx: number, dz: number): number {
  let bestDir = 0;
  let bestDot = -Infinity;
  for (let d = 0; d < 16; d++) {
    const v = DIR16_UNIT_VECTORS[d];
    const dot = dx * v.dx + dz * v.dz;
    if (dot > bestDot) {
      bestDot = dot;
      bestDir = d;
    }
  }
  return bestDir;
}

function isPieceFootprintBlockedGround(
  gx: number,
  gz: number,
  dir16: number,
  curveEndDir16: number | undefined,
  ctx: CapytorioRailPlannerContext
): boolean {
  const tpl = getRailPieceTemplate(dir16, curveEndDir16);
  const offsets = tpl.footprintOffsets;
  for (let i = 0; i < offsets.length; i++) {
    const tx = gx + offsets[i].dgx;
    const tz = gz + offsets[i].dgz;
    if (ctx.isTileWater(tx, tz) || ctx.isTileBlockedGround(tx, tz)) {
      return true;
    }
  }
  return false;
}

function isRampFootprintBlocked(
  gx: number,
  gz: number,
  dir16: number,
  ctx: CapytorioRailPlannerContext
): boolean {
  const { ux, uz } = getCardinalUnit(dir16);
  // Ground entry foot of the 16-tile ramp requires dry, unobstructed ground while the elevated top can span water
  for (let step = 0; step <= 4; step += 2) {
    const tx = gx + ux * step;
    const tz = gz + uz * step;
    if (ctx.isTileWater(tx, tz) || ctx.isTileBlockedGround(tx, tz)) {
      return true;
    }
  }
  return false;
}

function isSupport3x3Dry(gx: number, gz: number, ctx: CapytorioRailPlannerContext): boolean {
  for (let ox = -1; ox <= 1; ox++) {
    for (let oz = -1; oz <= 1; oz++) {
      if (ctx.isTileWater(gx + ox, gz + oz) || ctx.isTileBlockedGround(gx + ox, gz + oz)) {
        return false;
      }
    }
  }
  return true;
}

function findDrySupportNear(
  gx: number,
  gz: number,
  ctx: CapytorioRailPlannerContext
): { gx: number; gz: number } | null {
  const baseGx = Math.round(gx);
  const baseGz = Math.round(gz);
  const maxR = CAPYTORIO_RAIL_SUPPORT_MAX_SPAN_TILES;
  const maxRSq = maxR * maxR;

  let best3x3: { gx: number; gz: number } | null = null;
  let best3x3DistSq = Infinity;
  let bestSingle: { gx: number; gz: number } | null = null;
  let bestSingleDistSq = Infinity;

  for (let dx = -maxR; dx <= maxR; dx++) {
    for (let dz = -maxR; dz <= maxR; dz++) {
      const tx = baseGx + dx;
      const tz = baseGz + dz;
      const fdx = tx - gx;
      const fdz = tz - gz;
      const dSq = fdx * fdx + fdz * fdz;
      if (dSq > maxRSq) continue;
      if (ctx.isTileWater(tx, tz) || ctx.isTileBlockedGround(tx, tz)) continue;

      if (dSq < bestSingleDistSq) {
        bestSingleDistSq = dSq;
        bestSingle = { gx: tx, gz: tz };
      }
      if (dSq < best3x3DistSq && isSupport3x3Dry(tx, tz, ctx)) {
        best3x3DistSq = dSq;
        best3x3 = { gx: tx, gz: tz };
      }
    }
  }
  return best3x3 ?? bestSingle;
}

export class CapytorioRailPlanner implements CapytorioRailPlannerHandle {
  /**
   * Snaps a single rail piece to the nearest compatible existing rail port (<= 3.2 tiles),
   * generating an authentic Factorio 2.1 straight, diagonal, half-diagonal, curved_a, or
   * curved_b piece; otherwise aligns to the canonical Factorio 2.1 parity lattice.
   */
  public snapSinglePiece(
    gx: number,
    gz: number,
    preferredDir16: number,
    elevated: boolean,
    network: CapytorioRailNetworkHandle
  ): CapytorioRailPlannerPiece {
    const prefDir = normalizeDir16(preferredDir16);
    const isElev = Boolean(elevated);

    const nearPort = network.findNearestBuildArrowPort(gx, gz, isElev, SINGLE_SNAP_RADIUS_TILES);
    if (nearPort && nearPort.elevated === isElev) {
      const diff = shortestDir16Diff(nearPort.dir16, prefDir);
      if (diff === 1) {
        const kind = classifyRailPieceKind(nearPort.dir16, prefDir);
        return {
          gx: nearPort.gx,
          gz: nearPort.gz,
          dir16: nearPort.dir16,
          elevated: isElev,
          kind,
          curveEndDir16: prefDir,
          railCost: getRailPieceItemCost(kind),
        };
      }
      const kind = classifyRailPieceKind(nearPort.dir16, undefined);
      return {
        gx: nearPort.gx,
        gz: nearPort.gz,
        dir16: nearPort.dir16,
        elevated: isElev,
        kind,
        railCost: getRailPieceItemCost(kind),
      };
    }

    const aligned = snapToFactorio21Parity(gx, gz, prefDir);
    const kind = classifyRailPieceKind(prefDir, undefined);
    return {
      gx: aligned.gx === 0 ? 0 : aligned.gx,
      gz: aligned.gz === 0 ? 0 : aligned.gz,
      dir16: prefDir,
      elevated: isElev,
      kind,
      railCost: getRailPieceItemCost(kind),
    };
  }

  /**
   * Plans and validates a single rail piece at the cursor, checking all footprint tiles
   * against water/buildings and auto-computing elevated support placement + Factorio 2.1 rail cost.
   */
  public planSinglePiece(
    gx: number,
    gz: number,
    preferredDir16: number,
    elevated: boolean,
    ctx: CapytorioRailPlannerContext
  ): CapytorioRailPlannerPreview {
    const piece = this.snapSinglePiece(gx, gz, preferredDir16, elevated, ctx.railNetwork);
    const tpl = getRailPieceTemplate(piece.dir16, piece.curveEndDir16);
    const endGx = piece.gx + tpl.dgx;
    const endGz = piece.gz + tpl.dgz;
    const endDir16 = tpl.curveEndDir16 ?? tpl.dir16;

    if (piece.elevated && !ctx.elevatedRailUnlocked) {
      return {
        pieces: [],
        ramps: [],
        supports: [],
        missingItems: {},
        valid: false,
        reason: 'Research Elevated rail technology first',
        startGx: piece.gx,
        startGz: piece.gz,
        endGx,
        endGz,
        startDir16: piece.dir16,
        endDir16,
        endElevated: true,
      };
    }

    if (!piece.elevated && isPieceFootprintBlockedGround(piece.gx, piece.gz, piece.dir16, piece.curveEndDir16, ctx)) {
      return {
        pieces: [],
        ramps: [],
        supports: [],
        missingItems: {},
        valid: false,
        reason: 'Ground rail blocked by obstacle or water',
        startGx: piece.gx,
        startGz: piece.gz,
        endGx,
        endGz,
        startDir16: piece.dir16,
        endDir16,
        endElevated: false,
      };
    }

    const supports: Array<{ gx: number; gz: number }> = [];
    if (piece.elevated) {
      const midGx = piece.gx + tpl.dgx * 0.5;
      const midGz = piece.gz + tpl.dgz * 0.5;
      const alreadySupported =
        ctx.railNetwork.isElevatedSpanSupported(piece.gx, piece.gz) ||
        ctx.railNetwork.isElevatedSpanSupported(endGx, endGz) ||
        ctx.railNetwork.isElevatedSpanSupported(midGx, midGz);
      if (!alreadySupported) {
        const drySup =
          !ctx.isTileWater(piece.gx, piece.gz) && !ctx.isTileBlockedGround(piece.gx, piece.gz)
            ? { gx: piece.gx, gz: piece.gz }
            : findDrySupportNear(midGx, midGz, ctx);
        if (!drySup) {
          return {
            pieces: [],
            ramps: [],
            supports: [],
            missingItems: {},
            valid: false,
            reason: 'Elevated rail needs a Rail support or Ramp within 14 tiles',
            startGx: piece.gx,
            startGz: piece.gz,
            endGx,
            endGz,
            startDir16: piece.dir16,
            endDir16,
            endElevated: true,
          };
        }
        supports.push(drySup);
      }
    }

    const requiredRails = ctx.railNetwork.hasEquivalentSegment(
      piece.gx,
      piece.gz,
      piece.dir16,
      piece.elevated,
      piece.curveEndDir16
    )
      ? 0
      : tpl.itemCost;

    const missingItems = this.computeMissingItems(requiredRails, 0, supports.length, ctx);
    return {
      pieces: [piece],
      ramps: [],
      supports,
      missingItems,
      valid: true,
      startGx: piece.gx,
      startGz: piece.gz,
      endGx,
      endGz,
      startDir16: piece.dir16,
      endDir16,
      endElevated: piece.elevated,
      requiredRails,
      requiredRamps: 0,
      requiredSupports: supports.length,
    };
  }

  /**
   * Plans a Factorio 2.1 Radius-13 curved & elevated railway route from `start` to `target`
   * using weighted A* over canonical straight, diagonal, half-diagonal, curved-rail-a,
   * curved-rail-b, and ramp transitions.
   */
  public planPath(
    start: { gx: number; gz: number; dir16: number; elevated: boolean },
    target: { gx: number; gz: number; dir16?: number; elevated?: boolean },
    ctx: CapytorioRailPlannerContext
  ): CapytorioRailPlannerPreview {
    const startElev = Boolean(start.elevated);
    const targetElev = target.elevated !== undefined ? Boolean(target.elevated) : startElev;

    if ((startElev || targetElev) && !ctx.elevatedRailUnlocked) {
      return {
        pieces: [],
        ramps: [],
        supports: [],
        missingItems: {},
        valid: false,
        reason: 'Research Elevated rail technology first',
        startGx: Math.round(start.gx),
        startGz: Math.round(start.gz),
        endGx: Math.round(target.gx),
        endGz: Math.round(target.gz),
        startDir16: normalizeDir16(start.dir16),
        endDir16: target.dir16 !== undefined ? normalizeDir16(target.dir16) : normalizeDir16(start.dir16),
        endElevated: targetElev,
      };
    }

    let rawStartGx = Math.round(start.gx) === 0 ? 0 : Math.round(start.gx);
    let rawStartGz = Math.round(start.gz) === 0 ? 0 : Math.round(start.gz);
    const rawTargetGx = Math.round(target.gx) === 0 ? 0 : Math.round(target.gx);
    const rawTargetGz = Math.round(target.gz) === 0 ? 0 : Math.round(target.gz);

    let startDir = normalizeDir16(start.dir16);
    if (ctx.autoInferStartHeading) {
      const dx = rawTargetGx - rawStartGx;
      const dz = rawTargetGz - rawStartGz;
      const existingAtStart =
        ctx.railNetwork.getSegmentAt(rawStartGx, rawStartGz, startElev) ??
        ctx.railNetwork.findSegmentNear(rawStartGx, rawStartGz, startElev, 1.8);
      if (existingAtStart) {
        const fwdDir = normalizeDir16(existingAtStart.curveEndDir16 ?? existingAtStart.dir16);
        const revDir = oppositeDir16(existingAtStart.dir16);
        const fv = DIR16_UNIT_VECTORS[fwdDir];
        const rv = DIR16_UNIT_VECTORS[revDir];
        const useFwd = dx * fv.dx + dz * fv.dz >= dx * rv.dx + dz * rv.dz;
        startDir = useFwd ? fwdDir : revDir;
        rawStartGx = existingAtStart.gx;
        rawStartGz = existingAtStart.gz;
      } else if (dx * dx + dz * dz >= 4) {
        startDir = vectorToNearestDir16(dx, dz);
      }
    }

    // Check if the cursor is hovering right over an existing rail port for seamless merge/loop snapping
    let goalGx = rawTargetGx;
    let goalGz = rawTargetGz;
    let desiredEndDir: number | undefined =
      target.dir16 !== undefined ? normalizeDir16(target.dir16) : undefined;

    if (desiredEndDir === undefined) {
      const mergePort = ctx.railNetwork.findNearestBuildArrowPort(
        rawTargetGx,
        rawTargetGz,
        targetElev,
        2.6
      );
      if (
        mergePort &&
        mergePort.elevated === targetElev &&
        (mergePort.gx !== rawStartGx || mergePort.gz !== rawStartGz)
      ) {
        // Enter the existing rail port opposite its outward build arrow so tracks connect smoothly
        goalGx = mergePort.gx;
        goalGz = mergePort.gz;
        desiredEndDir = oppositeDir16(mergePort.dir16);
      }
    }

    // Align target coordinate onto the exact reachable Factorio 2.1 parity from `start`
    const startCanonParity = getFactorio21PortParity(startDir);
    const shiftPx = ((rawStartGx & 1) ^ startCanonParity.px) & 1;
    const shiftPz = ((rawStartGz & 1) ^ startCanonParity.pz) & 1;

    if (desiredEndDir !== undefined) {
      const endCanon = getFactorio21PortParity(desiredEndDir);
      const reachPx = ((endCanon.px ^ shiftPx) & 1) as 0 | 1;
      const reachPz = ((endCanon.pz ^ shiftPz) & 1) as 0 | 1;
      goalGx = snapCoordToTargetParity(goalGx, reachPx);
      goalGz = snapCoordToTargetParity(goalGz, reachPz);
    }

    // Quick exit if start === goal and heading already matches
    if (
      rawStartGx === goalGx &&
      rawStartGz === goalGz &&
      startElev === targetElev &&
      (desiredEndDir === undefined || desiredEndDir === startDir)
    ) {
      return {
        pieces: [],
        ramps: [],
        supports: [],
        missingItems: {},
        valid: true,
        startGx: rawStartGx,
        startGz: rawStartGz,
        endGx: goalGx,
        endGz: goalGz,
        startDir16: startDir,
        endDir16: startDir,
        endElevated: startElev,
        requiredRails: 0,
        requiredRamps: 0,
        requiredSupports: 0,
      };
    }

    // Bound search box generously so wide R=13 U-turns and obstacle detours always have room
    const spanDist = Math.hypot(goalGx - rawStartGx, goalGz - rawStartGz);
    const margin = Math.max(36, Math.min(84, Math.ceil(spanDist * 0.45) + 32));
    const minX = Math.min(rawStartGx, goalGx) - margin;
    const maxX = Math.max(rawStartGx, goalGx) + margin;
    const minZ = Math.min(rawStartGz, goalGz) - margin;
    const maxZ = Math.max(rawStartGz, goalGz) + margin;

    const maxSteps =
      typeof ctx.maxSteps === 'number' && Number.isFinite(ctx.maxSteps) && ctx.maxSteps > 0
        ? Math.min(20000, Math.floor(ctx.maxSteps))
        : DEFAULT_MAX_STEPS;

    const open = new MinHeap();
    const bestG = new Map<string, number>();

    const heuristic = (nx: number, nz: number, ndir: number, nelev: boolean): number => {
      const dist = Math.hypot(goalGx - nx, goalGz - nz);
      let turnEst = 0;
      if (desiredEndDir !== undefined) {
        turnEst = shortestDir16Diff(ndir, desiredEndDir) * 4.4;
      } else if (dist > 4) {
        const toward = vectorToNearestDir16(goalGx - nx, goalGz - nz);
        turnEst = shortestDir16Diff(ndir, toward) * 2.2;
      }
      const elevEst = nelev !== targetElev ? CAPYTORIO_RAIL_RAMP_LENGTH_TILES : 0;
      return dist * 1.18 + turnEst + elevEst;
    };

    const startNode: AStarNode = {
      key: stateKey(rawStartGx, rawStartGz, startDir, startElev),
      gx: rawStartGx,
      gz: rawStartGz,
      dir16: startDir,
      elevated: startElev,
      g: 0,
      f: heuristic(rawStartGx, rawStartGz, startDir, startElev),
      parent: null,
      viaPiece: null,
      viaRamp: null,
    };
    open.push(startNode);
    bestG.set(startNode.key, 0);

    let goalNode: AStarNode | null = null;
    let bestFallbackNode: AStarNode | null = null;
    let bestFallbackDistSq = Infinity;
    let expanded = 0;

    // Exact arrival tolerance: exact port (0) when heading is fixed, or <= 1.5 tiles when free-heading
    // (< 2 tiles so straight 2-tile runs always hit the exact target tile while curved free-heading allows 1-tile parity)
    const exactGoalDistSq = desiredEndDir !== undefined ? 0.01 : 2.25;

    while (open.size > 0 && expanded < maxSteps) {
      const curr = open.pop()!;
      const knownG = bestG.get(curr.key);
      if (knownG !== undefined && curr.g > knownG + 1e-6) continue;
      expanded++;

      const dgxGoal = goalGx - curr.gx;
      const dgzGoal = goalGz - curr.gz;
      const distSq = dgxGoal * dgxGoal + dgzGoal * dgzGoal;
      const headingOk = desiredEndDir === undefined || curr.dir16 === desiredEndDir;

      if (curr.elevated === targetElev && headingOk && distSq <= exactGoalDistSq) {
        goalNode = curr;
        break;
      }

      if (curr.elevated === targetElev && headingOk && distSq < bestFallbackDistSq && curr.parent !== null) {
        bestFallbackDistSq = distSq;
        bestFallbackNode = curr;
      }

      // Generate Factorio 2.1 piece transitions: Straight, Curve Right (+1), Curve Left (-1)
      const transitions: Array<number | undefined> = [
        undefined,
        (curr.dir16 + 1) & 15,
        (curr.dir16 + 15) & 15,
      ];

      for (let t = 0; t < 3; t++) {
        const endDirOpt = transitions[t];
        const tpl = getRailPieceTemplate(curr.dir16, endDirOpt);
        const nx = curr.gx + tpl.dgx;
        const nz = curr.gz + tpl.dgz;
        if (nx < minX || nx > maxX || nz < minZ || nz > maxZ) continue;

        const outDir = tpl.curveEndDir16 ?? tpl.dir16;
        if (!curr.elevated && isPieceFootprintBlockedGround(curr.gx, curr.gz, curr.dir16, endDirOpt, ctx)) {
          continue;
        }

        const nKey = stateKey(nx, nz, outDir, curr.elevated);
        const alreadyExists = ctx.railNetwork.hasEquivalentSegment(
          curr.gx,
          curr.gz,
          curr.dir16,
          curr.elevated,
          endDirOpt
        );
        // Gentle smoothness weighting: prefer straight runs when aligned, smooth R=13 curves when turning
        const turnPenalty = endDirOpt !== undefined ? 0.35 : tpl.kind === 'half_diagonal' ? 0.2 : 0;
        const elevPenalty = curr.elevated && !targetElev ? 0.45 : 0;
        const stepCost = alreadyExists
          ? tpl.arcLengthTiles * 0.5
          : tpl.arcLengthTiles + turnPenalty + elevPenalty;
        const ng = curr.g + stepCost;
        const prevBest = bestG.get(nKey);
        if (prevBest !== undefined && ng >= prevBest - 1e-6) continue;

        bestG.set(nKey, ng);
        const piece: CapytorioRailPlannerPiece = {
          gx: curr.gx,
          gz: curr.gz,
          dir16: curr.dir16,
          elevated: curr.elevated,
          kind: tpl.kind,
          ...(tpl.curveEndDir16 !== undefined ? { curveEndDir16: tpl.curveEndDir16 } : {}),
          railCost: tpl.itemCost,
        };
        open.push({
          key: nKey,
          gx: nx,
          gz: nz,
          dir16: outDir,
          elevated: curr.elevated,
          g: ng,
          f: ng + heuristic(nx, nz, outDir, curr.elevated),
          parent: curr,
          viaPiece: piece,
          viaRamp: null,
        });
      }

      // 4x16 Ramp transition (ground <-> elevated on cardinal headings)
      if (ctx.elevatedRailUnlocked && isCardinalDir16(curr.dir16)) {
        const { ux, uz } = getCardinalUnit(curr.dir16);
        const nx = curr.gx + ux * CAPYTORIO_RAIL_RAMP_LENGTH_TILES;
        const nz = curr.gz + uz * CAPYTORIO_RAIL_RAMP_LENGTH_TILES;
        if (nx >= minX && nx <= maxX && nz >= minZ && nz <= maxZ) {
          const nextElev = !curr.elevated;
          // Ramp entity always stores its ground port & ground->elevated heading
          const rampGx = curr.elevated ? nx : curr.gx;
          const rampGz = curr.elevated ? nz : curr.gz;
          const rampDir = curr.elevated ? oppositeDir16(curr.dir16) : curr.dir16;

          const overlapsParentRamp =
            curr.viaRamp !== null && curr.viaRamp.gx === rampGx && curr.viaRamp.gz === rampGz;
          if (!overlapsParentRamp && !isRampFootprintBlocked(rampGx, rampGz, rampDir, ctx)) {
            const nKey = stateKey(nx, nz, curr.dir16, nextElev);
            const rampCost = CAPYTORIO_RAIL_RAMP_LENGTH_TILES + 2.5;
            const ng = curr.g + rampCost;
            const prevBest = bestG.get(nKey);
            if (prevBest === undefined || ng < prevBest - 1e-6) {
              bestG.set(nKey, ng);
              open.push({
                key: nKey,
                gx: nx,
                gz: nz,
                dir16: curr.dir16,
                elevated: nextElev,
                g: ng,
                f: ng + heuristic(nx, nz, curr.dir16, nextElev),
                parent: curr,
                viaPiece: null,
                viaRamp: { gx: rampGx, gz: rampGz, dir16: rampDir },
              });
            }
          }
        }
      }
    }

    // Allow close fallback within 2.5 tiles only when exact tile couldn't be hit within budget
    if (!goalNode && bestFallbackNode && bestFallbackDistSq <= 6.25) {
      goalNode = bestFallbackNode;
    }

    if (!goalNode) {
      return {
        pieces: [],
        ramps: [],
        supports: [],
        missingItems: {},
        valid: false,
        reason: 'No valid Factorio 2.1 curved rail path found — try rotating [R] or moving farther',
        startGx: rawStartGx,
        startGz: rawStartGz,
        endGx: goalGx,
        endGz: goalGz,
        startDir16: startDir,
        endDir16: desiredEndDir ?? startDir,
        endElevated: targetElev,
      };
    }

    // Reconstruct path from start to goal
    const pieces: CapytorioRailPlannerPiece[] = [];
    const ramps: Array<{ gx: number; gz: number; dir16: number }> = [];
    let walk: AStarNode | null = goalNode;
    while (walk && walk.parent) {
      if (walk.viaPiece) pieces.push(walk.viaPiece);
      if (walk.viaRamp) ramps.push(walk.viaRamp);
      walk = walk.parent;
    }
    pieces.reverse();
    ramps.reverse();

    // Auto-place 3x3 Rail Supports along elevated spans (including elevated curves!)
    const supports: Array<{ gx: number; gz: number }> = [];
    const supportPoints: Array<{ gx: number; gz: number }> = [];

    // Seed with existing supports, existing ramp tops, and planned ramp tops
    const existingSupports = ctx.railNetwork.getAllSupports();
    for (let i = 0; i < existingSupports.length; i++) {
      supportPoints.push({ gx: existingSupports[i].gx, gz: existingSupports[i].gz });
    }
    const existingRamps = ctx.railNetwork.getAllRamps();
    for (let i = 0; i < existingRamps.length; i++) {
      const r = existingRamps[i];
      const { ux, uz } = getCardinalUnit(r.dir16);
      supportPoints.push({
        gx: r.gx + ux * CAPYTORIO_RAIL_RAMP_LENGTH_TILES,
        gz: r.gz + uz * CAPYTORIO_RAIL_RAMP_LENGTH_TILES,
      });
    }
    for (let i = 0; i < ramps.length; i++) {
      const r = ramps[i];
      const { ux, uz } = getCardinalUnit(r.dir16);
      supportPoints.push({
        gx: r.gx + ux * CAPYTORIO_RAIL_RAMP_LENGTH_TILES,
        gz: r.gz + uz * CAPYTORIO_RAIL_RAMP_LENGTH_TILES,
      });
    }

    const maxSpanSq = CAPYTORIO_RAIL_SUPPORT_MAX_SPAN_TILES * CAPYTORIO_RAIL_SUPPORT_MAX_SPAN_TILES;
    const isCoveredBySupports = (px: number, pz: number): boolean => {
      for (let i = 0; i < supportPoints.length; i++) {
        const dx = px - supportPoints[i].gx;
        const dz = pz - supportPoints[i].gz;
        if (dx * dx + dz * dz <= maxSpanSq) return true;
      }
      return false;
    };

    for (let i = 0; i < pieces.length; i++) {
      const p = pieces[i];
      if (!p.elevated) continue;
      const tpl = getRailPieceTemplate(p.dir16, p.curveEndDir16);
      const midGx = p.gx + tpl.dgx * 0.5;
      const midGz = p.gz + tpl.dgz * 0.5;
      const endGx = p.gx + tpl.dgx;
      const endGz = p.gz + tpl.dgz;
      if (isCoveredBySupports(p.gx, p.gz) || isCoveredBySupports(midGx, midGz) || isCoveredBySupports(endGx, endGz)) {
        continue;
      }
      const dry = findDrySupportNear(midGx, midGz, ctx);
      if (!dry) {
        return {
          pieces: [],
          ramps: [],
          supports: [],
          missingItems: {},
          valid: false,
          reason: 'Elevated span exceeds 14-tile max pier gap over deep water or obstacles',
          startGx: rawStartGx,
          startGz: rawStartGz,
          endGx: goalNode.gx,
          endGz: goalNode.gz,
          startDir16: startDir,
          endDir16: goalNode.dir16,
          endElevated: goalNode.elevated,
        };
      }
      supports.push(dry);
      supportPoints.push(dry);
    }

    // Authentic Factorio 2.1 item cost tallying (1 straight/diag, 2 half-diag, 3 curved_a/curved_b)
    let requiredRails = 0;
    for (let i = 0; i < pieces.length; i++) {
      const p = pieces[i];
      if (
        !ctx.railNetwork.hasEquivalentSegment(
          p.gx,
          p.gz,
          p.dir16,
          p.elevated,
          p.curveEndDir16
        )
      ) {
        requiredRails += p.railCost ?? getRailPieceItemCost(p.kind);
      }
    }

    const missingItems = this.computeMissingItems(requiredRails, ramps.length, supports.length, ctx);

    return {
      pieces,
      ramps,
      supports,
      missingItems,
      valid: true,
      startGx: rawStartGx,
      startGz: rawStartGz,
      endGx: goalNode.gx,
      endGz: goalNode.gz,
      startDir16: startDir,
      endDir16: goalNode.dir16,
      endElevated: goalNode.elevated,
      requiredRails,
      requiredRamps: ramps.length,
      requiredSupports: supports.length,
    };
  }

  private computeMissingItems(
    requiredRails: number,
    requiredRamps: number,
    requiredSupports: number,
    ctx: CapytorioRailPlannerContext
  ): Partial<Record<CapytorioItemId, number>> {
    const missing: Partial<Record<CapytorioItemId, number>> = {};
    if (ctx.freeBuildMode || !ctx.getPocketItemCount) return missing;

    if (requiredRails > 0) {
      const have = ctx.getPocketItemCount('rail');
      if (requiredRails > have) missing.rail = requiredRails - have;
    }
    if (requiredRamps > 0) {
      const have = ctx.getPocketItemCount('rail_ramp');
      if (requiredRamps > have) missing.rail_ramp = requiredRamps - have;
    }
    if (requiredSupports > 0) {
      const have = ctx.getPocketItemCount('rail_support');
      if (requiredSupports > have) missing.rail_support = requiredSupports - have;
    }
    return missing;
  }
}
