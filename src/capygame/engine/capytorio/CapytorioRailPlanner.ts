/**
 * Capytorio Milestone 2: Hybrid Smart Rail Planner.
 *
 * - Single-piece 16-direction cursor snapping within <= 3 tiles of open rail/ramp ports.
 * - Bounded state-space A* path planner over (gx, gz, dir16, elevated) supporting smooth
 *   |deltaDir| <= 1 16-direction curves, [R] end-heading matching, automatic ground ->
 *   elevated 4x16 Rail ramp overpasses over blocked terrain/water, and greedy 3x3 Rail
 *   support pier insertion enforcing the <= 14-tile elevated span limit.
 *
 * Pure simulation module (ZERO Three.js imports).
 */

import type { CapytorioItemId } from '../CapytorioData';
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
  classifyRailKind,
  getDir16GridStep,
  getDir16Vector,
  getRampElevatedTopGrid,
  isCardinalDir16,
  normalizeDir16,
  oppositeDir16,
  shortestDir16Diff,
  snapRailGridCoord,
} from './CapytorioRailNetwork';

interface PlannerNodeRecord {
  readonly key: string;
  readonly gx: number;
  readonly gz: number;
  readonly dir16: number;
  readonly elevated: boolean;
  readonly g: number;
  readonly f: number;
  readonly parentKey: string | null;
  readonly pieceFromParent: CapytorioRailPlannerPiece | null;
  readonly rampFromParent: { gx: number; gz: number; dir16: number } | null;
}

interface AnchorPoint {
  readonly gx: number;
  readonly gz: number;
}

const ELEVATED_PIECE_PENALTY = 0.15;
const RAMP_TRANSITION_PENALTY = 6.0;

function stateKey(gx: number, gz: number, dir16: number, elevated: boolean): string {
  return `${gx},${gz},${dir16},${elevated ? 1 : 0}`;
}

function hasRampAtTileInAncestors(
  node: PlannerNodeRecord,
  gx: number,
  gz: number,
  records: ReadonlyMap<string, PlannerNodeRecord>
): boolean {
  let cursor: PlannerNodeRecord | undefined = node;
  while (cursor) {
    if (cursor.rampFromParent && cursor.rampFromParent.gx === gx && cursor.rampFromParent.gz === gz) {
      return true;
    }
    cursor = cursor.parentKey !== null ? records.get(cursor.parentKey) : undefined;
  }
  return false;
}

function isGroundTileClear(
  gx: number,
  gz: number,
  ctx: CapytorioRailPlannerContext
): boolean {
  return !ctx.isTileBlockedGround(gx, gz) && !ctx.isTileWater(gx, gz);
}

function isSegmentGroundClear(
  gx0: number,
  gz0: number,
  gx1: number,
  gz1: number,
  ctx: CapytorioRailPlannerContext
): boolean {
  const midGx = Math.round((gx0 + gx1) * 0.5);
  const midGz = Math.round((gz0 + gz1) * 0.5);
  return (
    isGroundTileClear(gx0, gz0, ctx) &&
    isGroundTileClear(midGx, midGz, ctx) &&
    isGroundTileClear(gx1, gz1, ctx)
  );
}

function isRampBaseClear(
  baseGx: number,
  baseGz: number,
  dir16: number,
  ctx: CapytorioRailPlannerContext
): boolean {
  const ux = dir16 === 4 ? 1 : dir16 === 12 ? -1 : 0;
  const uz = dir16 === 8 ? 1 : dir16 === 0 ? -1 : 0;
  const rx = -uz;
  const rz = ux;

  // Verify the ground entry apron of the 4x16 ramp (first 4 tiles along ramp, width 3) is dry & unblocked
  for (let d = 0; d <= 4; d += 2) {
    for (let w = -1; w <= 1; w++) {
      if (!isGroundTileClear(baseGx + ux * d + rx * w, baseGz + uz * d + rz * w, ctx)) {
        return false;
      }
    }
  }
  return true;
}

function isSupportFootprintClear(
  cx: number,
  cz: number,
  ctx: CapytorioRailPlannerContext
): boolean {
  for (let ox = -1; ox <= 1; ox++) {
    for (let oz = -1; oz <= 1; oz++) {
      if (!isGroundTileClear(cx + ox, cz + oz, ctx)) {
        return false;
      }
    }
  }
  return true;
}

function isWithinSpanOfAnyAnchor(gx: number, gz: number, anchors: readonly AnchorPoint[], maxSpan: number): boolean {
  const maxDistSq = maxSpan * maxSpan;
  for (let i = 0; i < anchors.length; i++) {
    const dx = gx - anchors[i].gx;
    const dz = gz - anchors[i].gz;
    if (dx * dx + dz * dz <= maxDistSq + 1e-6) return true;
  }
  return false;
}

export class CapytorioRailPlanner implements CapytorioRailPlannerHandle {
  public snapSinglePiece(
    gx: number,
    gz: number,
    preferredDir16: number,
    elevated: boolean,
    network: CapytorioRailNetworkHandle
  ): CapytorioRailPlannerPiece {
    const sgx = snapRailGridCoord(gx);
    const sgz = snapRailGridCoord(gz);
    const normPref = normalizeDir16(preferredDir16);

    let bestDistSq = 9.0 + 1e-6; // <= 3 tiles snap radius
    let bestPortGx = sgx;
    let bestPortGz = sgz;
    let bestOutDir = normPref;
    let snappedToPort = false;

    const testPort = (px: number, pz: number, outDir: number) => {
      const dx = gx - px;
      const dz = gz - pz;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestPortGx = px;
        bestPortGz = pz;
        bestOutDir = outDir;
        snappedToPort = true;
      }
    };

    const segments = network.getAllSegments();
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      if (seg.elevated !== elevated) continue;
      const outDir = seg.curveEndDir16 ?? seg.dir16;
      const step = getDir16GridStep(outDir);
      // Port 1 (forward end)
      testPort(seg.gx + step.dgx, seg.gz + step.dgz, outDir);
      // Port 0 (backward end)
      testPort(seg.gx, seg.gz, oppositeDir16(seg.dir16));
    }

    const ramps = network.getAllRamps();
    for (let i = 0; i < ramps.length; i++) {
      const ramp = ramps[i];
      if (!elevated) {
        testPort(ramp.gx, ramp.gz, oppositeDir16(ramp.dir16));
      } else {
        const top = getRampElevatedTopGrid(ramp);
        testPort(top.gx, top.gz, ramp.dir16);
      }
    }

    if (!snappedToPort) {
      return {
        gx: sgx,
        gz: sgz,
        dir16: normPref,
        elevated: Boolean(elevated),
        kind: classifyRailKind(normPref),
      };
    }

    // If cursor is noticeably angled from port outDir (within 1-2 dir16 steps), gently curve by +/- 1
    let curveEndDir16: number | undefined;
    const dx = gx - bestPortGx;
    const dz = gz - bestPortGz;
    if (dx * dx + dz * dz >= 1.2) {
      const forward = getDir16Vector(bestOutDir);
      const dot = dx * forward.dx + dz * forward.dz;
      if (dot > 0.3) {
        // Cross product in XZ plane (clockwise = positive)
        const rightX = -forward.dz;
        const rightZ = forward.dx;
        const side = dx * rightX + dz * rightZ;
        if (Math.abs(side) > Math.abs(dot) * 0.25) {
          curveEndDir16 = normalizeDir16(bestOutDir + (side > 0 ? 1 : -1));
        }
      }
    }

    const kind = classifyRailKind(bestOutDir, curveEndDir16);
    return {
      gx: bestPortGx,
      gz: bestPortGz,
      dir16: bestOutDir,
      elevated: Boolean(elevated),
      kind,
      ...(curveEndDir16 !== undefined && curveEndDir16 !== bestOutDir ? { curveEndDir16 } : {}),
    };
  }

  public planSinglePiece(
    gx: number,
    gz: number,
    preferredDir16: number,
    elevated: boolean,
    ctx: CapytorioRailPlannerContext
  ): CapytorioRailPlannerPreview {
    const snapped = this.snapSinglePiece(gx, gz, preferredDir16, elevated, ctx.railNetwork);
    const outDir = snapped.curveEndDir16 ?? snapped.dir16;
    const step = getDir16GridStep(outDir);
    const endGx = snapped.gx + step.dgx;
    const endGz = snapped.gz + step.dgz;

    if (!elevated) {
      const clearGround = isSegmentGroundClear(snapped.gx, snapped.gz, endGx, endGz, ctx);
      if (!clearGround) {
        return {
          pieces: [],
          ramps: [],
          supports: [],
          missingItems: {},
          valid: false,
          reason: 'Blocked rail tile',
          startGx: snapped.gx,
          startGz: snapped.gz,
          endGx: snapped.gx,
          endGz: snapped.gz,
          startDir16: snapped.dir16,
          endDir16: outDir,
          endElevated: false,
        };
      }
      return {
        pieces: [snapped],
        ramps: [],
        supports: [],
        missingItems: {},
        valid: true,
        startGx: snapped.gx,
        startGz: snapped.gz,
        endGx: snapped.gx,
        endGz: snapped.gz,
        startDir16: snapped.dir16,
        endDir16: outDir,
        endElevated: false,
      };
    }

    if (!ctx.elevatedRailUnlocked) {
      return {
        pieces: [],
        ramps: [],
        supports: [],
        missingItems: {},
        valid: false,
        reason: 'Research Elevated Rails first',
        startGx: snapped.gx,
        startGz: snapped.gz,
        endGx: snapped.gx,
        endGz: snapped.gz,
        startDir16: snapped.dir16,
        endDir16: outDir,
        endElevated: true,
      };
    }

    const supports: Array<{ gx: number; gz: number }> = [];
    if (!ctx.railNetwork.isElevatedSpanSupported(snapped.gx, snapped.gz)) {
      if (isSupportFootprintClear(snapped.gx, snapped.gz, ctx)) {
        supports.push({ gx: snapped.gx, gz: snapped.gz });
      } else {
        return {
          pieces: [],
          ramps: [],
          supports: [],
          missingItems: {},
          valid: false,
          reason: 'Elevated rail needs a Rail support or Ramp within 14 tiles',
          startGx: snapped.gx,
          startGz: snapped.gz,
          endGx: snapped.gx,
          endGz: snapped.gz,
          startDir16: snapped.dir16,
          endDir16: outDir,
          endElevated: true,
        };
      }
    }

    return {
      pieces: [snapped],
      ramps: [],
      supports,
      missingItems: {},
      valid: true,
      startGx: snapped.gx,
      startGz: snapped.gz,
      endGx: snapped.gx,
      endGz: snapped.gz,
      startDir16: snapped.dir16,
      endDir16: outDir,
      endElevated: true,
    };
  }

  public planPath(
    start: { gx: number; gz: number; dir16: number; elevated: boolean },
    target: { gx: number; gz: number; dir16?: number; elevated?: boolean },
    ctx: CapytorioRailPlannerContext
  ): CapytorioRailPlannerPreview {
    const startGx = snapRailGridCoord(start.gx);
    const startGz = snapRailGridCoord(start.gz);
    const startElevated = Boolean(start.elevated);

    const targetGx = snapRailGridCoord(target.gx);
    const targetGz = snapRailGridCoord(target.gz);
    const targetDir = target.dir16 !== undefined ? normalizeDir16(target.dir16) : undefined;
    const targetElevated = target.elevated !== undefined ? Boolean(target.elevated) : startElevated;

    const dxTotal = targetGx - startGx;
    const dzTotal = targetGz - startGz;
    let startDir = normalizeDir16(start.dir16);
    const existingStartSeg = ctx.railNetwork.getSegmentAt(startGx, startGz, startElevated);
    if (existingStartSeg && (dxTotal !== 0 || dzTotal !== 0)) {
      const fwdDir = normalizeDir16(existingStartSeg.curveEndDir16 ?? existingStartSeg.dir16);
      const revDir = oppositeDir16(existingStartSeg.dir16);
      const fwdVec = getDir16Vector(fwdDir);
      const revVec = getDir16Vector(revDir);
      const fwdDot = dxTotal * fwdVec.dx + dzTotal * fwdVec.dz;
      const revDot = dxTotal * revVec.dx + dzTotal * revVec.dz;
      startDir = fwdDot >= revDot ? fwdDir : revDir;
    } else if (ctx.autoInferStartHeading && (dxTotal !== 0 || dzTotal !== 0)) {
      startDir = normalizeDir16(Math.round((Math.atan2(dxTotal, -dzTotal) * 8) / Math.PI));
    }

    const canElevate = Boolean(ctx.elevatedRailUnlocked || ctx.freeBuildMode);
    if ((startElevated || targetElevated) && !canElevate) {
      return {
        pieces: [],
        ramps: [],
        supports: [],
        missingItems: {},
        valid: false,
        reason: 'Elevated rails are not unlocked',
        startGx,
        startGz,
        endGx: targetGx,
        endGz: targetGz,
        startDir16: startDir,
        endDir16: targetDir ?? startDir,
        endElevated: targetElevated,
        requiredRails: 0,
        requiredRamps: 0,
        requiredSupports: 0,
        affordable: false,
        isGhostPlan: false,
      };
    }

    // Trivial zero-length path check
    if (
      startGx === targetGx &&
      startGz === targetGz &&
      startElevated === targetElevated &&
      (targetDir === undefined || targetDir === startDir)
    ) {
      return {
        pieces: [],
        ramps: [],
        supports: [],
        missingItems: {},
        valid: true,
        startGx,
        startGz,
        endGx: targetGx,
        endGz: targetGz,
        startDir16: startDir,
        endDir16: startDir,
        endElevated: startElevated,
        requiredRails: 0,
        requiredRamps: 0,
        requiredSupports: 0,
        affordable: true,
        isGhostPlan: false,
      };
    }

    const existingRamps = ctx.railNetwork.getAllRamps();
    const existingRampTiles = new Set<string>();
    for (let i = 0; i < existingRamps.length; i++) {
      existingRampTiles.add(`${existingRamps[i].gx},${existingRamps[i].gz}`);
    }

    const rawMaxSteps = typeof ctx.maxSteps === 'number' && Number.isFinite(ctx.maxSteps) ? ctx.maxSteps : 400;
    const maxExpansions = Math.max(64, Math.min(4000, rawMaxSteps * 6));
    const straightDist = Math.hypot(targetGx - startGx, targetGz - startGz);
    const maxBoundRadius = Math.max(48, straightDist * 1.9 + 44);

    const heuristic = (gx: number, gz: number, dir16: number, elevated: boolean): number => {
      const dist = Math.hypot(targetGx - gx, targetGz - gz);
      const elevPenalty = elevated !== targetElevated ? RAMP_TRANSITION_PENALTY : 0;
      const dirPenalty = targetDir !== undefined ? shortestDir16Diff(dir16, targetDir) * 1.4 : 0;
      return dist + elevPenalty + dirPenalty;
    };

    const gScores = new Map<string, number>();
    const records = new Map<string, PlannerNodeRecord>();
    const openHeap: PlannerNodeRecord[] = [];

    const pushOpen = (node: PlannerNodeRecord) => {
      openHeap.push(node);
      let idx = openHeap.length - 1;
      while (idx > 0) {
        const parent = (idx - 1) >> 1;
        if (openHeap[parent].f <= openHeap[idx].f) break;
        const tmp = openHeap[parent];
        openHeap[parent] = openHeap[idx];
        openHeap[idx] = tmp;
        idx = parent;
      }
    };

    const popOpen = (): PlannerNodeRecord | undefined => {
      if (openHeap.length === 0) return undefined;
      const top = openHeap[0];
      const last = openHeap.pop()!;
      if (openHeap.length > 0) {
        openHeap[0] = last;
        let idx = 0;
        const len = openHeap.length;
        while (true) {
          let smallest = idx;
          const l = idx * 2 + 1;
          const r = l + 1;
          if (l < len && openHeap[l].f < openHeap[smallest].f) smallest = l;
          if (r < len && openHeap[r].f < openHeap[smallest].f) smallest = r;
          if (smallest === idx) break;
          const tmp = openHeap[idx];
          openHeap[idx] = openHeap[smallest];
          openHeap[smallest] = tmp;
          idx = smallest;
        }
      }
      return top;
    };

    const startKey = stateKey(startGx, startGz, startDir, startElevated);
    const startNode: PlannerNodeRecord = {
      key: startKey,
      gx: startGx,
      gz: startGz,
      dir16: startDir,
      elevated: startElevated,
      g: 0,
      f: heuristic(startGx, startGz, startDir, startElevated),
      parentKey: null,
      pieceFromParent: null,
      rampFromParent: null,
    };
    gScores.set(startKey, 0);
    records.set(startKey, startNode);
    pushOpen(startNode);

    let goalNode: PlannerNodeRecord | null = null;
    let expansions = 0;

    while (openHeap.length > 0 && expansions < maxExpansions) {
      const curr = popOpen()!;
      expansions++;

      if (curr.g > (gScores.get(curr.key) ?? Number.POSITIVE_INFINITY) + 1e-6) {
        continue;
      }

      // Check goal match
      const distToTarget = Math.hypot(curr.gx - targetGx, curr.gz - targetGz);
      const reachedPos = curr.gx === targetGx && curr.gz === targetGz;
      const isCardinalAligned = curr.gx === targetGx || curr.gz === targetGz;
      const closeEnoughForDiag =
        distToTarget <= 0.01 ||
        (targetDir === undefined && !isCardinalAligned && distToTarget <= 2.1 && expansions > 1);
      if (
        curr.elevated === targetElevated &&
        (reachedPos || closeEnoughForDiag) &&
        (targetDir === undefined || curr.dir16 === targetDir)
      ) {
        goalNode = curr;
        break;
      }

      // Prune states wandering way outside bounding box
      if (Math.hypot(curr.gx - targetGx, curr.gz - targetGz) > maxBoundRadius) {
        continue;
      }

      // Transition 1: Smooth 16-direction rail pieces (deltaDir in {-1, 0, +1})
      for (let delta = -1; delta <= 1; delta++) {
        const outDir = normalizeDir16(curr.dir16 + delta);
        const step = getDir16GridStep(outDir);
        const nx = curr.gx + step.dgx;
        const nz = curr.gz + step.dgz;

        if (!curr.elevated && !isSegmentGroundClear(curr.gx, curr.gz, nx, nz, ctx)) {
          continue;
        }

        const stepLen = Math.hypot(step.dgx, step.dgz);
        const turnPenalty = delta === 0 ? 0 : 0.35;
        const elevPenalty = curr.elevated ? ELEVATED_PIECE_PENALTY : 0;
        const nextG = curr.g + stepLen + turnPenalty + elevPenalty;
        const nextKey = stateKey(nx, nz, outDir, curr.elevated);

        if (nextG < (gScores.get(nextKey) ?? Number.POSITIVE_INFINITY) - 1e-6) {
          const piece: CapytorioRailPlannerPiece = {
            gx: curr.gx,
            gz: curr.gz,
            dir16: curr.dir16,
            elevated: curr.elevated,
            kind: classifyRailKind(curr.dir16, delta !== 0 ? outDir : undefined),
            ...(delta !== 0 ? { curveEndDir16: outDir } : {}),
          };
          const rec: PlannerNodeRecord = {
            key: nextKey,
            gx: nx,
            gz: nz,
            dir16: outDir,
            elevated: curr.elevated,
            g: nextG,
            f: nextG + heuristic(nx, nz, outDir, curr.elevated),
            parentKey: curr.key,
            pieceFromParent: piece,
            rampFromParent: null,
          };
          gScores.set(nextKey, nextG);
          records.set(nextKey, rec);
          pushOpen(rec);
        }
      }

      // Transition 2: Ascending 4x16 Rail Ramp (ground -> elevated, cardinal only)
      if (
        canElevate &&
        !curr.elevated &&
        curr.rampFromParent === null &&
        isCardinalDir16(curr.dir16) &&
        !existingRampTiles.has(`${curr.gx},${curr.gz}`) &&
        !hasRampAtTileInAncestors(curr, curr.gx, curr.gz, records)
      ) {
        if (isRampBaseClear(curr.gx, curr.gz, curr.dir16, ctx)) {
          const top = getRampElevatedTopGrid({ gx: curr.gx, gz: curr.gz, dir16: curr.dir16 });
          const nextG = curr.g + CAPYTORIO_RAIL_RAMP_LENGTH_TILES + RAMP_TRANSITION_PENALTY;
          const nextKey = stateKey(top.gx, top.gz, curr.dir16, true);
          if (nextG < (gScores.get(nextKey) ?? Number.POSITIVE_INFINITY) - 1e-6) {
            const rec: PlannerNodeRecord = {
              key: nextKey,
              gx: top.gx,
              gz: top.gz,
              dir16: curr.dir16,
              elevated: true,
              g: nextG,
              f: nextG + heuristic(top.gx, top.gz, curr.dir16, true),
              parentKey: curr.key,
              pieceFromParent: null,
              rampFromParent: { gx: curr.gx, gz: curr.gz, dir16: curr.dir16 },
            };
            gScores.set(nextKey, nextG);
            records.set(nextKey, rec);
            pushOpen(rec);
          }
        }
      }

      // Transition 3: Descending 4x16 Rail Ramp (elevated -> ground, cardinal only)
      if (canElevate && curr.elevated && isCardinalDir16(curr.dir16)) {
        const ux = curr.dir16 === 4 ? 1 : curr.dir16 === 12 ? -1 : 0;
        const uz = curr.dir16 === 8 ? 1 : curr.dir16 === 0 ? -1 : 0;
        const landGx = curr.gx + ux * CAPYTORIO_RAIL_RAMP_LENGTH_TILES;
        const landGz = curr.gz + uz * CAPYTORIO_RAIL_RAMP_LENGTH_TILES;
        const rampDir = oppositeDir16(curr.dir16); // ground -> elevated points back toward curr
        if (
          !existingRampTiles.has(`${landGx},${landGz}`) &&
          !hasRampAtTileInAncestors(curr, landGx, landGz, records) &&
          isRampBaseClear(landGx, landGz, rampDir, ctx)
        ) {
          const nextG = curr.g + CAPYTORIO_RAIL_RAMP_LENGTH_TILES + RAMP_TRANSITION_PENALTY;
          const nextKey = stateKey(landGx, landGz, curr.dir16, false);
          if (nextG < (gScores.get(nextKey) ?? Number.POSITIVE_INFINITY) - 1e-6) {
            const rec: PlannerNodeRecord = {
              key: nextKey,
              gx: landGx,
              gz: landGz,
              dir16: curr.dir16,
              elevated: false,
              g: nextG,
              f: nextG + heuristic(landGx, landGz, curr.dir16, false),
              parentKey: curr.key,
              pieceFromParent: null,
              rampFromParent: { gx: landGx, gz: landGz, dir16: rampDir },
            };
            gScores.set(nextKey, nextG);
            records.set(nextKey, rec);
            pushOpen(rec);
          }
        }
      }
    }

    if (!goalNode) {
      return {
        pieces: [],
        ramps: [],
        supports: [],
        missingItems: {},
        valid: false,
        reason: canElevate
          ? 'No valid rail path found within planner step budget'
          : 'Ground path blocked and elevated rails are not unlocked',
        startGx,
        startGz,
        endGx: targetGx,
        endGz: targetGz,
        startDir16: startDir,
        endDir16: targetDir ?? startDir,
        endElevated: targetElevated,
        requiredRails: 0,
        requiredRamps: 0,
        requiredSupports: 0,
        affordable: false,
        isGhostPlan: false,
      };
    }

    // Reconstruct path pieces & ramps in start -> target order
    const pieces: CapytorioRailPlannerPiece[] = [];
    const ramps: Array<{ gx: number; gz: number; dir16: number }> = [];
    let cursor: PlannerNodeRecord | undefined = goalNode;
    while (cursor && cursor.parentKey !== null) {
      if (cursor.pieceFromParent) pieces.push(cursor.pieceFromParent);
      if (cursor.rampFromParent) ramps.push(cursor.rampFromParent);
      cursor = records.get(cursor.parentKey);
    }
    pieces.reverse();
    ramps.reverse();

    // Defense-in-depth: verify no duplicate or colliding ramp placements
    const plannedRampTiles = new Set<string>();
    for (let i = 0; i < ramps.length; i++) {
      const rKey = `${ramps[i].gx},${ramps[i].gz}`;
      if (plannedRampTiles.has(rKey) || existingRampTiles.has(rKey)) {
        return {
          pieces: [],
          ramps: [],
          supports: [],
          missingItems: {},
          valid: false,
          reason: 'Planned ramp collides with an existing or overlapping ramp',
        };
      }
      plannedRampTiles.add(rKey);
    }

    // Auto-insert 3x3 Rail Supports along elevated spans (strictly <= 14 tiles reach)
    const supports: Array<{ gx: number; gz: number }> = [];
    const anchors: AnchorPoint[] = [];
    const existingSupportTiles = new Set<string>();

    const existingSupports = ctx.railNetwork.getAllSupports();
    for (let i = 0; i < existingSupports.length; i++) {
      anchors.push({ gx: existingSupports[i].gx, gz: existingSupports[i].gz });
      existingSupportTiles.add(`${existingSupports[i].gx},${existingSupports[i].gz}`);
    }
    for (let i = 0; i < existingRamps.length; i++) {
      anchors.push(getRampElevatedTopGrid(existingRamps[i]));
    }
    for (let i = 0; i < ramps.length; i++) {
      anchors.push(getRampElevatedTopGrid(ramps[i]));
    }

    let supportValid = true;
    let invalidReason: string | undefined;

    for (let i = 0; i < pieces.length; i++) {
      const p = pieces[i];
      if (!p.elevated) continue;
      if (isWithinSpanOfAnyAnchor(p.gx, p.gz, anchors, CAPYTORIO_RAIL_SUPPORT_MAX_SPAN_TILES)) {
        continue;
      }

      // Greedy lookahead: pick the farthest dry 3x3 support location forward along elevated pieces
      // that is still <= 14 tiles from this uncovered piece (maximizes bridge coverage over water,
      // including unit-offset odd-coordinate 3x3 islands!)
      let chosenSupport: { gx: number; gz: number } | null = null;
      const maxSpan = CAPYTORIO_RAIL_SUPPORT_MAX_SPAN_TILES;
      const maxSpanSq = maxSpan * maxSpan;

      for (let j = pieces.length - 1; j >= i && !chosenSupport; j--) {
        const cand = pieces[j];
        if (!cand.elevated) continue;
        const offsets: ReadonlyArray<readonly [number, number]> = [
          [0, 0],
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ];
        for (let k = 0; k < offsets.length; k++) {
          const sx = cand.gx + offsets[k][0];
          const sz = cand.gz + offsets[k][1];
          const dx = sx - p.gx;
          const dz = sz - p.gz;
          if (dx * dx + dz * dz > maxSpanSq) continue;
          if (!existingSupportTiles.has(`${sx},${sz}`) && isSupportFootprintClear(sx, sz, ctx)) {
            chosenSupport = { gx: sx, gz: sz };
            break;
          }
        }
      }

      // Fallback spiral search (unit step) around the uncovered elevated piece within <= 14 tiles
      if (!chosenSupport) {
        let bestDistSq = Number.POSITIVE_INFINITY;
        for (let r = 0; r <= maxSpan && !chosenSupport; r += 1) {
          for (let ox = -r; ox <= r; ox += 1) {
            for (let oz = -r; oz <= r; oz += 1) {
              if (Math.abs(ox) !== r && Math.abs(oz) !== r) continue;
              const dSq = ox * ox + oz * oz;
              if (dSq > maxSpanSq || dSq >= bestDistSq) continue;
              const sx = p.gx + ox;
              const sz = p.gz + oz;
              if (!existingSupportTiles.has(`${sx},${sz}`) && isSupportFootprintClear(sx, sz, ctx)) {
                bestDistSq = dSq;
                chosenSupport = { gx: sx, gz: sz };
              }
            }
          }
        }
      }

      if (!chosenSupport) {
        supportValid = false;
        invalidReason = 'Elevated span exceeds 14-tile rail support reach over blocked or water terrain';
        break;
      }

      supports.push(chosenSupport);
      anchors.push(chosenSupport);
      existingSupportTiles.add(`${chosenSupport.gx},${chosenSupport.gz}`);
    }

    // Compute net new pieces/ramps/supports (never double-charging tiles already built)
    let requiredRails = 0;
    for (let i = 0; i < pieces.length; i++) {
      const p = pieces[i];
      if (!ctx.railNetwork.getSegmentAt(p.gx, p.gz, p.elevated)) {
        requiredRails++;
      }
    }
    const requiredRamps = ramps.length;
    const requiredSupports = supports.length;

    // Compute missing pocket items (zero in Free Build Mode)
    const missingItems: Partial<Record<CapytorioItemId, number>> = {};
    const missingParts: string[] = [];
    if (!ctx.freeBuildMode && ctx.getPocketItemCount) {
      const checkItem = (itemId: CapytorioItemId, required: number, label: string) => {
        if (required <= 0) return;
        const have = Math.max(0, Math.floor(ctx.getPocketItemCount!(itemId)));
        if (required > have) {
          const diff = required - have;
          missingItems[itemId] = diff;
          missingParts.push(`${diff} ${label}`);
        }
      };
      checkItem('rail', requiredRails, 'Rail');
      checkItem('rail_ramp', requiredRamps, 'Ramp');
      checkItem('rail_support', requiredSupports, 'Pier');
    }

    const affordable = missingParts.length === 0;
    const missingSummary = missingParts.length > 0 ? `Missing ${missingParts.join(', ')}` : undefined;

    return {
      pieces,
      ramps,
      supports,
      missingItems,
      valid: supportValid,
      ...(invalidReason ? { reason: invalidReason } : {}),
      startGx,
      startGz,
      endGx: goalNode.gx,
      endGz: goalNode.gz,
      startDir16: startDir,
      endDir16: goalNode.dir16,
      endElevated: goalNode.elevated,
      requiredRails,
      requiredRamps,
      requiredSupports,
      affordable,
      isGhostPlan: !affordable,
      ...(missingSummary ? { missingSummary } : {}),
    };
  }
}
