import { tileKey } from './CapytorioSimConstants';
import type {
  CapytorioDirection,
  CapytorioItemId,
  CapytorioMachineType,
  CapytorioRecipeId,
} from './CapytorioData';
import {
  CAPYTORIO_DIR_DX as DIR_DX,
  CAPYTORIO_DIR_DZ as DIR_DZ,
  computeSmartBeltDragSteps,
  oppositeCapytorioDir,
  resolveSmartBeltDragFlowMode,
  resolveSmartBeltStepTargetDir,
} from './CapytorioLogisticsMath';
import {
  evaluateUndergroundObstacleJump,
  resolveSmartDragUndergroundMapping,
  type SmartPipeDragSession,
} from './CapytorioSmartDragPlanner';
import { isCapytorioWaterTerrain, sampleCapytorioTerrain } from '../mapgen/CapytorioTerrainGen';
import { isTunnelSpanSafe } from './CapytorioBeltConnectivity';
import type { CapytorioFluidNetwork } from '../networks/CapytorioFluidNetwork';
import type {
  CapytorioMachine,
  CapytorioMachineUndoSnapshot,
  SmartBeltDragSession,
  SmartBeltDragStepResult,
  SmartUndergroundBeltDragSession,
  SmartUndergroundPipeDragSession,
} from '../sim/CapytorioFactoryEngine';

export interface CapytorioSmartDragHost {
  selectedDir: CapytorioDirection;
  topologyRevision: number;
  readonly freeBuildMode: boolean;
  readonly fluidNetwork: CapytorioFluidNetwork;
  getMachineAt(gx: number, gz: number): CapytorioMachine | undefined;
  getTunnelRole(m: CapytorioMachine): 'input' | 'output';
  getTunnelPartner(m: CapytorioMachine): CapytorioMachine | null;
  getPocketItemCount(id: CapytorioItemId): number;
  canAutoCraftSmartDragStock(itemId: CapytorioItemId, minRequired?: number): boolean;
  ensureAutoCraftSmartDragStock(itemId: CapytorioItemId, minRequired?: number): number;
  canFootprintFit(
    gx: number,
    gz: number,
    width: number,
    height: number,
    ignoreMachine?: CapytorioMachine,
    allowWater?: boolean,
    allowReplaceBelts?: boolean,
    allowReplacePipes?: boolean,
    variantItemId?: string
  ): boolean;
  hasCliffAt(gx: number, gz: number): boolean;
  placeMachine(
    toolOrType: string,
    gx: number,
    gz: number,
    dir?: CapytorioDirection,
    recipeId?: CapytorioRecipeId
  ): { ok: boolean; machine?: CapytorioMachine; reason?: string };
  demolishAt(gx: number, gz: number, skipRefund?: boolean): CapytorioMachineType | null;
  setBeltDirectionAt(gx: number, gz: number, targetDir: CapytorioDirection): boolean;
  snapshotMachineForUndo(m: CapytorioMachine): CapytorioMachineUndoSnapshot;
  recordHistoryDelta(
    label: string,
    gx: number,
    gz: number,
    before: CapytorioMachineUndoSnapshot | null,
    after: CapytorioMachineUndoSnapshot | null
  ): void;
  ensureFluidNetworkSynced(): void;
}

/**
 * Aligns an underground belt hood's direction while recording an undo history delta (L-17).
 */
function alignUndergroundDirWithUndo(
  host: CapytorioSmartDragHost,
  machine: CapytorioMachine,
  flowDir: CapytorioDirection
): void {
  if (machine.dir === flowDir) return;
  const beforeSnap = host.snapshotMachineForUndo(machine);
  machine.dir = flowDir;
  host.topologyRevision++;
  host.recordHistoryDelta(
    'Align Underground Belt',
    machine.gx,
    machine.gz,
    beforeSnap,
    host.snapshotMachineForUndo(machine)
  );
}

export function stepSmartBeltDragInHost(
  host: CapytorioSmartDragHost,
  session: SmartBeltDragSession,
  targetGx: number,
  targetGz: number
): SmartBeltDragStepResult {
  const changedTiles: Array<{ gx: number; gz: number; kind: 'place' | 'reorient' }> = [];
  if (targetGx === session.cursorGx && targetGz === session.cursorGz) {
    return {
      changed: false,
      placedDelta: 0,
      reorientedDelta: 0,
      appliedDir: host.selectedDir,
      changedTiles,
    };
  }

  if (!session.touchedKeys) {
    session.touchedKeys = new Set<string>();
  }

  const steps = computeSmartBeltDragSteps(
    session.cursorGx,
    session.cursorGz,
    targetGx,
    targetGz,
    session.lastTravelDir
  );
  if (steps.length === 0) {
    return {
      changed: false,
      placedDelta: 0,
      reorientedDelta: 0,
      appliedDir: host.selectedDir,
      changedTiles,
    };
  }

  let placedDelta = 0;
  let reorientedDelta = 0;
  const allowAutoCraft = session.autoCraft !== false;

  if (!session.originHandled) {
    const firstStep = steps[0];
    const nextM = host.getMachineAt(firstStep.gx, firstStep.gz);
    const nextBeltDir = nextM && nextM.type === 'belt' ? nextM.dir : null;
    const resolvedMode = resolveSmartBeltDragFlowMode(
      session.startBeltDir,
      firstStep.travelDir,
      nextBeltDir
    );
    session.flowMode = resolvedMode;
    const originTargetDir = resolveSmartBeltStepTargetDir(resolvedMode, firstStep.travelDir);
    host.selectedDir = originTargetDir;

    const originM = host.getMachineAt(session.startGx, session.startGz);
    if (originM && originM.type === 'belt') {
      session.touchedKeys.add(tileKey(session.startGx, session.startGz));
      session.lastStepHadBelt = true;
      if (resolvedMode === 'forward') {
        if (host.setBeltDirectionAt(session.startGx, session.startGz, originTargetDir)) {
          reorientedDelta++;
          session.reorientedCount++;
          changedTiles.push({ gx: session.startGx, gz: session.startGz, kind: 'reorient' });
        }
      }
    } else if (!originM && session.allowPlace) {
      if (allowAutoCraft && host.canFootprintFit(session.startGx, session.startGz, 1, 1)) {
        host.ensureAutoCraftSmartDragStock(session.toolId, 1);
      }
      const res = host.placeMachine(
        session.toolId,
        session.startGx,
        session.startGz,
        originTargetDir
      );
      if (res.ok) {
        placedDelta++;
        session.placedCount++;
        session.touchedKeys.add(tileKey(session.startGx, session.startGz));
        session.lastStepHadBelt = true;
        changedTiles.push({ gx: session.startGx, gz: session.startGz, kind: 'place' });
      }
    }
    session.originHandled = true;
  }

  const activeFlowMode: 'forward' | 'reverse_pull' =
    session.flowMode === 'reverse_pull' ? 'reverse_pull' : 'forward';
  const beltJumpMap = resolveSmartDragUndergroundMapping(session.toolId);

  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    const prevGx = session.cursorGx;
    const prevGz = session.cursorGz;
    const targetDir = resolveSmartBeltStepTargetDir(activeFlowMode, step.travelDir);

    const existingM = host.getMachineAt(step.gx, step.gz);
    const stepKey = tileKey(step.gx, step.gz);
    let stepHasBelt = false;
    let jumpedUnderground = false;
    let skippedBacktrack = false;

    if (existingM) {
      if (existingM.type === 'belt') {
        // Protect belts just laid during this same forward build drag from accidental
        // 1-tile pointer/touch jitter backtracking 180 degrees onto our own fresh belt line.
        const isSelfBacktrack =
          session.allowPlace &&
          activeFlowMode === 'forward' &&
          session.touchedKeys.has(stepKey) &&
          existingM.dir === oppositeCapytorioDir(targetDir);
        const isPerpendicularCrossingBelt =
          session.allowPlace &&
          activeFlowMode === 'forward' &&
          session.autoUnderground !== false &&
          beltJumpMap !== null &&
          existingM.dir !== targetDir &&
          existingM.dir !== oppositeCapytorioDir(targetDir);
        if (isSelfBacktrack) {
          skippedBacktrack = true;
        } else if (!isPerpendicularCrossingBelt) {
          stepHasBelt = true;
          session.touchedKeys.add(stepKey);
          host.selectedDir = targetDir;
          if (host.setBeltDirectionAt(step.gx, step.gz, targetDir)) {
            reorientedDelta++;
            session.reorientedCount++;
            changedTiles.push({ gx: step.gx, gz: step.gz, kind: 'reorient' });
          }
        }
      }
    } else if (session.allowPlace) {
      host.selectedDir = targetDir;
      // Check if we crossed one or more obstacle tiles (buildings, water, cliffs, or
      // perpendicular belts/tunnels) along this axis and can auto-jump with Underground belts!
      if (
        session.autoUnderground !== false &&
        activeFlowMode === 'forward' &&
        beltJumpMap &&
        host.canFootprintFit(step.gx, step.gz, 1, 1)
      ) {
        const backDx = -DIR_DX[step.travelDir];
        const backDz = -DIR_DZ[step.travelDir];
        const behindGx = step.gx + backDx;
        const behindGz = step.gz + backDz;
        const behindM = host.getMachineAt(behindGx, behindGz);
        const behindIsWater = isCapytorioWaterTerrain(
          sampleCapytorioTerrain(behindGx, behindGz)
        );
        const behindIsCliff = host.hasCliffAt(behindGx, behindGz);
        const behindIsObstacle =
          behindIsWater ||
          behindIsCliff ||
          Boolean(behindM && behindM.type !== 'belt' && behindM.type !== 'tunnel') ||
          Boolean(
            behindM &&
              (behindM.type === 'belt' || behindM.type === 'tunnel') &&
              behindM.dir !== targetDir &&
              behindM.dir !== oppositeCapytorioDir(targetDir)
          );
        if (behindIsObstacle) {
          // Walk back along -travelDir to find the entry belt immediately before the obstacle
          for (let span = 2; span <= beltJumpMap.maxCenterSpan; span++) {
            const candEx = step.gx + backDx * span;
            const candEz = step.gz + backDz * span;
            const candM = host.getMachineAt(candEx, candEz);
            if (candM && candM.type === 'belt' && candM.dir === targetDir) {
              // Never convert a curved corner belt (fed perpendicularly) into an underground
              // tunnel entrance, and never place an exit hood with a perpendicular side-feeder.
              const leftDir = ((targetDir + 3) & 3) as CapytorioDirection;
              const rightDir = ((targetDir + 1) & 3) as CapytorioDirection;
              const hasPerpFeederAt = (gx: number, gz: number): boolean => {
                const lM = host.getMachineAt(
                  gx + DIR_DX[leftDir],
                  gz + DIR_DZ[leftDir]
                );
                if (
                  lM &&
                  lM.dir === rightDir &&
                  (lM.type === 'belt' ||
                    lM.type === 'splitter' ||
                    (lM.type === 'tunnel' && host.getTunnelRole(lM) === 'output'))
                ) {
                  return true;
                }
                const rM = host.getMachineAt(
                  gx + DIR_DX[rightDir],
                  gz + DIR_DZ[rightDir]
                );
                if (
                  rM &&
                  rM.dir === leftDir &&
                  (rM.type === 'belt' ||
                    rM.type === 'splitter' ||
                    (rM.type === 'tunnel' && host.getTunnelRole(rM) === 'output'))
                ) {
                  return true;
                }
                return false;
              };
              if (hasPerpFeederAt(candEx, candEz) || hasPerpFeederAt(step.gx, step.gz)) {
                break;
              }
              const ugStock = host.freeBuildMode
                ? 999
                : host.getPocketItemCount(beltJumpMap.undergroundToolId);
              const ugAvailable =
                ugStock >= 2
                  ? ugStock
                  : allowAutoCraft &&
                      host.canAutoCraftSmartDragStock(beltJumpMap.undergroundToolId, 2)
                    ? 2
                    : ugStock;
              const jump = evaluateUndergroundObstacleJump({
                mapping: beltJumpMap,
                entryGx: candEx,
                entryGz: candEz,
                exitGx: step.gx,
                exitGz: step.gz,
                travelDir: step.travelDir,
                undergroundAvailableCount: ugAvailable,
                canPlaceEntry: (ex, ez) =>
                  host.canFootprintFit(ex, ez, 1, 1, undefined, false, true),
                canPlaceExit: (ex, ez) => host.canFootprintFit(ex, ez, 1, 1),
              });
              if (
                jump &&
                isTunnelSpanSafe({
                  getMachineAt: (gx, gz) => host.getMachineAt(gx, gz),
                  getTunnelRole: (m) => host.getTunnelRole(m),
                  getTunnelPartner: (m) => host.getTunnelPartner(m),
                  entryGx: jump.entryGx,
                  entryGz: jump.entryGz,
                  dir: jump.entryDir,
                  span,
                  undergroundToolId: jump.undergroundToolId,
                  maxCenterSpan: beltJumpMap.maxCenterSpan,
                })
              ) {
                // Demolish the pre-obstacle straight belt (100% refund) and install matched entry+exit tunnels
                const savedEntryToolId = candM.variantItemId ?? session.toolId;
                const savedEntryDir = candM.dir;
                host.demolishAt(jump.entryGx, jump.entryGz);
                if (allowAutoCraft) {
                  host.ensureAutoCraftSmartDragStock(jump.undergroundToolId, 2);
                }
                const rEntry = host.placeMachine(
                  jump.undergroundToolId,
                  jump.entryGx,
                  jump.entryGz,
                  jump.entryDir
                );
                const rExit = rEntry.ok
                  ? host.placeMachine(
                      jump.undergroundToolId,
                      jump.exitGx,
                      jump.exitGz,
                      jump.exitDir
                    )
                  : { ok: false };
                if (rEntry.ok && rExit.ok) {
                  stepHasBelt = true;
                  jumpedUnderground = true;
                  placedDelta += 2;
                  session.placedCount += 2;
                  session.touchedKeys.add(tileKey(jump.entryGx, jump.entryGz));
                  session.touchedKeys.add(stepKey);
                  changedTiles.push(
                    { gx: jump.entryGx, gz: jump.entryGz, kind: 'place' },
                    { gx: jump.exitGx, gz: jump.exitGz, kind: 'place' }
                  );
                } else {
                  // Roll back partial failure so the original pre-obstacle belt stays intact
                  if (rEntry.ok) host.demolishAt(jump.entryGx, jump.entryGz);
                  host.placeMachine(savedEntryToolId, jump.entryGx, jump.entryGz, savedEntryDir);
                }
              }
              break;
            }
          }
        }
      }

      if (!jumpedUnderground) {
        if (allowAutoCraft && host.canFootprintFit(step.gx, step.gz, 1, 1)) {
          host.ensureAutoCraftSmartDragStock(session.toolId, 1);
        }
        const placedRes = host.placeMachine(session.toolId, step.gx, step.gz, targetDir);
        if (placedRes.ok) {
          stepHasBelt = true;
          placedDelta++;
          session.placedCount++;
          session.touchedKeys.add(stepKey);
          changedTiles.push({ gx: step.gx, gz: step.gz, kind: 'place' });
        }
      }
    }

    if (
      stepHasBelt &&
      !jumpedUnderground &&
      !skippedBacktrack &&
      activeFlowMode === 'forward' &&
      session.lastTravelDir !== null &&
      step.travelDir !== session.lastTravelDir &&
      step.travelDir !== oppositeCapytorioDir(session.lastTravelDir)
    ) {
      // Only pivot the corner tile if we actually placed/touched it in this drag or it was
      // aligned with our prior travel leg — never corrupt an untouched perpendicular belt we hopped!
      const prevKey = tileKey(prevGx, prevGz);
      const prevM = host.getMachineAt(prevGx, prevGz);
      const prevOwnedOrAligned = Boolean(
        prevM &&
          prevM.type === 'belt' &&
          (session.touchedKeys.has(prevKey) ||
            prevM.dir === session.lastTravelDir ||
            session.lastStepHadBelt)
      );
      if (prevOwnedOrAligned && host.setBeltDirectionAt(prevGx, prevGz, targetDir)) {
        reorientedDelta++;
        session.reorientedCount++;
        changedTiles.push({ gx: prevGx, gz: prevGz, kind: 'reorient' });
      }
    }

    session.cursorGx = step.gx;
    session.cursorGz = step.gz;
    if (!skippedBacktrack) {
      session.lastTravelDir = step.travelDir;
    }
    session.lastStepHadBelt = stepHasBelt;
  }

  return {
    changed: placedDelta > 0 || reorientedDelta > 0,
    placedDelta,
    reorientedDelta,
    appliedDir: host.selectedDir,
    changedTiles,
  };
}

export function stepSmartUndergroundBeltDragInHost(
  host: CapytorioSmartDragHost,
  session: SmartUndergroundBeltDragSession,
  cursorGx: number,
  cursorGz: number
): {
  changed: boolean;
  placedDelta: number;
  appliedDir: CapytorioDirection;
  placedTiles: Array<{ gx: number; gz: number }>;
} {
  const placedTiles: Array<{ gx: number; gz: number }> = [];
  let placedDelta = 0;

  let dx = cursorGx - session.anchorEntryGx;
  let dz = cursorGz - session.anchorEntryGz;
  if (dx === 0 && dz === 0) {
    return { changed: false, placedDelta: 0, appliedDir: session.flowDir, placedTiles };
  }

  const pickAxis = (
    ddx: number,
    ddz: number
  ): { travelDir: CapytorioDirection; spanDist: number } => {
    if (Math.abs(ddx) >= Math.abs(ddz)) {
      return { travelDir: ddx > 0 ? 1 : 3, spanDist: Math.abs(ddx) };
    }
    return { travelDir: ddz > 0 ? 2 : 0, spanDist: Math.abs(ddz) };
  };

  let { travelDir, spanDist } = pickAxis(dx, dz);
  const resolveFlowDir = (tDir: CapytorioDirection): CapytorioDirection => {
    if (
      session.startBeltDir !== null &&
      (tDir === session.startBeltDir || tDir === oppositeCapytorioDir(session.startBeltDir))
    ) {
      return session.startBeltDir;
    }
    return tDir;
  };
  let flowDir = resolveFlowDir(travelDir);

  const ensureStock = (): boolean => {
    if (host.freeBuildMode) return true;
    if (host.getPocketItemCount(session.toolId) > 0) return true;
    if (!session.autoCraft) return false;
    return host.ensureAutoCraftSmartDragStock(session.toolId, 1) > 0;
  };

  // 1. Place entry hood on first drag step
  if (!session.entryPlaced) {
    if (
      !host.canFootprintFit(
        session.anchorEntryGx,
        session.anchorEntryGz,
        1,
        1,
        undefined,
        false,
        true
      )
    ) {
      return { changed: false, placedDelta: 0, appliedDir: flowDir, placedTiles };
    }
    if (!ensureStock()) {
      return { changed: false, placedDelta: 0, appliedDir: flowDir, placedTiles };
    }
    const entryRes = host.placeMachine(
      session.toolId,
      session.anchorEntryGx,
      session.anchorEntryGz,
      flowDir
    );
    if (!entryRes.ok || !entryRes.machine) {
      return { changed: false, placedDelta: 0, appliedDir: flowDir, placedTiles };
    }
    alignUndergroundDirWithUndo(host, entryRes.machine, flowDir);
    session.entryPlaced = true;
    session.flowDir = flowDir;
    session.travelDir = travelDir;
    session.placedCount++;
    placedDelta++;
    placedTiles.push({ gx: session.anchorEntryGx, gz: session.anchorEntryGz });
    host.selectedDir = flowDir;
  }

  // 2. Chain to a fresh underground pair if dragging straight past maxSpan
  if (
    session.travelDir !== null &&
    travelDir === session.travelDir &&
    spanDist > session.maxSpan &&
    session.currentExitGx !== null &&
    session.currentExitGz !== null
  ) {
    const nextEntryGx = session.currentExitGx + DIR_DX[travelDir];
    const nextEntryGz = session.currentExitGz + DIR_DZ[travelDir];
    if (
      host.canFootprintFit(nextEntryGx, nextEntryGz, 1, 1, undefined, false, true) &&
      ensureStock()
    ) {
      const nextM = host.getMachineAt(nextEntryGx, nextEntryGz);
      const nextBeltDir = nextM && nextM.type === 'belt' ? nextM.dir : null;
      const nextRes = host.placeMachine(session.toolId, nextEntryGx, nextEntryGz, flowDir);
      if (nextRes.ok && nextRes.machine) {
        alignUndergroundDirWithUndo(host, nextRes.machine, flowDir);
        session.anchorEntryGx = nextEntryGx;
        session.anchorEntryGz = nextEntryGz;
        session.startBeltDir = nextBeltDir ?? session.startBeltDir;
        session.currentExitGx = null;
        session.currentExitGz = null;
        session.currentExitReplacedBelt = null;
        session.removedIntermediates = [];
        session.placedCount++;
        placedDelta++;
        placedTiles.push({ gx: nextEntryGx, gz: nextEntryGz });
        dx = cursorGx - session.anchorEntryGx;
        dz = cursorGz - session.anchorEntryGz;
        if (dx === 0 && dz === 0) {
          return { changed: true, placedDelta, appliedDir: flowDir, placedTiles };
        }
        const nextAxis = pickAxis(dx, dz);
        travelDir = nextAxis.travelDir;
        spanDist = nextAxis.spanDist;
        flowDir = resolveFlowDir(travelDir);
      }
    }
  }

  // 3. Slide exit hood to targetDist along straight axis (clamped strictly to maxSpan so resolveTunnelTopology pairs!)
  const targetDist = Math.min(spanDist, session.maxSpan);
  const tDx = DIR_DX[travelDir];
  const tDz = DIR_DZ[travelDir];
  const targetExitGx = session.anchorEntryGx + tDx * targetDist;
  const targetExitGz = session.anchorEntryGz + tDz * targetDist;

  if (
    targetExitGx === session.currentExitGx &&
    targetExitGz === session.currentExitGz &&
    flowDir === session.flowDir
  ) {
    return {
      changed: placedDelta > 0,
      placedDelta,
      appliedDir: session.flowDir,
      placedTiles,
    };
  }

  // Validate target exit tile (must be empty dry land or fast-replaceable regular belt, or our current exit)
  const isCurrentExitTile =
    targetExitGx === session.currentExitGx && targetExitGz === session.currentExitGz;
  if (
    !isCurrentExitTile &&
    !host.canFootprintFit(targetExitGx, targetExitGz, 1, 1, undefined, false, true)
  ) {
    return {
      changed: placedDelta > 0,
      placedDelta,
      appliedDir: session.flowDir,
      placedTiles,
    };
  }

  // Guard against collinear same-tier underground interleaving or pairing hijacks (L-7)
  if (targetDist >= 2) {
    const spanEntryGx = flowDir === travelDir ? session.anchorEntryGx : targetExitGx;
    const spanEntryGz = flowDir === travelDir ? session.anchorEntryGz : targetExitGz;
    const sessionReplaceableIds = new Set<number>();
    const existingAnchor = host.getMachineAt(session.anchorEntryGx, session.anchorEntryGz);
    if (existingAnchor) sessionReplaceableIds.add(existingAnchor.id);
    if (session.currentExitGx !== null && session.currentExitGz !== null) {
      const existingCurExit = host.getMachineAt(session.currentExitGx, session.currentExitGz);
      if (existingCurExit) sessionReplaceableIds.add(existingCurExit.id);
    }
    const spanSafe = isTunnelSpanSafe({
      getMachineAt: (gx, gz) => host.getMachineAt(gx, gz),
      getTunnelRole: (m) => host.getTunnelRole(m),
      getTunnelPartner: (m) => host.getTunnelPartner(m),
      entryGx: spanEntryGx,
      entryGz: spanEntryGz,
      dir: flowDir,
      span: targetDist,
      undergroundToolId: session.toolId,
      maxCenterSpan: session.maxSpan,
      replaceableIds: sessionReplaceableIds,
    });
    if (!spanSafe) {
      return {
        changed: placedDelta > 0,
        placedDelta,
        appliedDir: session.flowDir,
        placedTiles,
      };
    }
  }

  // Align entry hood if direction changed before locking span
  const entryM = host.getMachineAt(session.anchorEntryGx, session.anchorEntryGz);
  if (entryM && entryM.type === 'tunnel' && entryM.dir !== flowDir) {
    alignUndergroundDirWithUndo(host, entryM, flowDir);
  }

  // Helper: checks if a tile (gx, gz) sits strictly inside or on the new span [1..targetDist]
  const isInsideNewSpan = (gx: number, gz: number): boolean => {
    const rdx = gx - session.anchorEntryGx;
    const rdz = gz - session.anchorEntryGz;
    if (tDx !== 0) {
      if (rdz !== 0) return false;
      const proj = rdx * tDx;
      return proj >= 1 && proj <= targetDist;
    }
    if (rdx !== 0) return false;
    const proj = rdz * tDz;
    return proj >= 1 && proj <= targetDist;
  };

  // Remove previous sliding exit hood so we can relocate cleanly (and restore replaced belt if pulled back)
  const prevExitGx = session.currentExitGx;
  const prevExitGz = session.currentExitGz;
  const prevExitReplaced = session.currentExitReplacedBelt;
  if (prevExitGx !== null && prevExitGz !== null) {
    const prevM = host.getMachineAt(prevExitGx, prevExitGz);
    if (prevM && prevM.type === 'tunnel') {
      host.demolishAt(prevExitGx, prevExitGz);
    }
    if (prevExitReplaced) {
      if (isInsideNewSpan(prevExitGx, prevExitGz)) {
        // Still strictly inside the new span (user extended further): remember as removed intermediate
        if (!session.removedIntermediates.some((r) => r.gx === prevExitGx && r.gz === prevExitGz)) {
          session.removedIntermediates.push({
            gx: prevExitGx,
            gz: prevExitGz,
            toolId: prevExitReplaced.toolId,
            dir: prevExitReplaced.dir,
          });
        }
      } else if (host.canFootprintFit(prevExitGx, prevExitGz, 1, 1)) {
        // User pulled back shorter or switched axis: restore the regular belt!
        host.placeMachine(prevExitReplaced.toolId, prevExitGx, prevExitGz, prevExitReplaced.dir);
      }
    }
    session.currentExitGx = null;
    session.currentExitGz = null;
    session.currentExitReplacedBelt = null;
  }

  // Restore any previously removed intermediate belts that now lie outside the shortened span
  if (session.removedIntermediates.length > 0) {
    const stillRemoved: typeof session.removedIntermediates = [];
    for (const rem of session.removedIntermediates) {
      if (isInsideNewSpan(rem.gx, rem.gz)) {
        stillRemoved.push(rem);
      } else if (host.canFootprintFit(rem.gx, rem.gz, 1, 1)) {
        host.placeMachine(rem.toolId, rem.gx, rem.gz, rem.dir);
      }
    }
    session.removedIntermediates = stillRemoved;
  }

  // Save any regular belt currently at targetExit or strictly along the span (for clean pull-back restore)
  const targetOcc = host.getMachineAt(targetExitGx, targetExitGz);
  let savedTargetBelt: { toolId: string; dir: CapytorioDirection } | null = null;
  if (targetOcc && targetOcc.type === 'belt') {
    savedTargetBelt = {
      toolId: targetOcc.variantItemId ?? 'transport_belt',
      dir: targetOcc.dir,
    };
  } else {
    const remIdx = session.removedIntermediates.findIndex(
      (r) => r.gx === targetExitGx && r.gz === targetExitGz
    );
    if (remIdx >= 0) {
      const pulled = session.removedIntermediates.splice(remIdx, 1)[0];
      savedTargetBelt = { toolId: pulled.toolId, dir: pulled.dir };
    }
  }

  for (let k = 1; k < targetDist; k++) {
    const mx = session.anchorEntryGx + tDx * k;
    const mz = session.anchorEntryGz + tDz * k;
    const mid = host.getMachineAt(mx, mz);
    if (mid && mid.type === 'belt' && mid.dir === flowDir) {
      if (!session.removedIntermediates.some((r) => r.gx === mx && r.gz === mz)) {
        session.removedIntermediates.push({
          gx: mx,
          gz: mz,
          toolId: mid.variantItemId ?? 'transport_belt',
          dir: mid.dir,
        });
      }
    }
  }

  if (!ensureStock()) {
    return {
      changed: placedDelta > 0,
      placedDelta,
      appliedDir: flowDir,
      placedTiles,
    };
  }

  const exitRes = host.placeMachine(session.toolId, targetExitGx, targetExitGz, flowDir);
  if (exitRes.ok && exitRes.machine) {
    alignUndergroundDirWithUndo(host, exitRes.machine, flowDir);
    // Also clear any remaining straight same-direction regular belts strictly between entry & exit
    // (covers cases where the exit hood landed on an empty tile beyond the belt line)
    for (let k = 1; k < targetDist; k++) {
      const mx = session.anchorEntryGx + tDx * k;
      const mz = session.anchorEntryGz + tDz * k;
      const mid = host.getMachineAt(mx, mz);
      if (mid && mid.type === 'belt' && mid.dir === flowDir) {
        host.demolishAt(mx, mz);
      }
    }
    session.currentExitGx = targetExitGx;
    session.currentExitGz = targetExitGz;
    session.currentExitReplacedBelt = savedTargetBelt;
    session.travelDir = travelDir;
    session.flowDir = flowDir;
    session.placedCount++;
    placedDelta++;
    placedTiles.push({ gx: targetExitGx, gz: targetExitGz });
    host.selectedDir = flowDir;
    return { changed: true, placedDelta, appliedDir: flowDir, placedTiles };
  }

  return {
    changed: placedDelta > 0,
    placedDelta,
    appliedDir: flowDir,
    placedTiles,
  };
}

export function stepSmartUndergroundPipeDragInHost(
  host: CapytorioSmartDragHost,
  session: SmartUndergroundPipeDragSession,
  cursorGx: number,
  cursorGz: number
): {
  changed: boolean;
  placedDelta: number;
  appliedDir: CapytorioDirection;
  placedTiles: Array<{ gx: number; gz: number }>;
} {
  const placedTiles: Array<{ gx: number; gz: number }> = [];
  let placedDelta = 0;

  let dx = cursorGx - session.anchorEntryGx;
  let dz = cursorGz - session.anchorEntryGz;
  if (dx === 0 && dz === 0) {
    return {
      changed: false,
      placedDelta: 0,
      appliedDir: oppositeCapytorioDir(session.entryDir),
      placedTiles,
    };
  }

  const pickAxis = (
    ddx: number,
    ddz: number
  ): { travelDir: CapytorioDirection; spanDist: number } => {
    if (Math.abs(ddx) >= Math.abs(ddz)) {
      return { travelDir: ddx > 0 ? 1 : 3, spanDist: Math.abs(ddx) };
    }
    return { travelDir: ddz > 0 ? 2 : 0, spanDist: Math.abs(ddz) };
  };

  let { travelDir, spanDist } = pickAxis(dx, dz);

  // If anchored on an existing connected/paired underground pipe, only drag forward along its tunnel axis
  if (session.anchoredOnExistingEntry && session.existingEntryLocked && travelDir !== session.entryDir) {
    return {
      changed: false,
      placedDelta: 0,
      appliedDir: oppositeCapytorioDir(session.entryDir),
      placedTiles,
    };
  }

  let entryDir: CapytorioDirection = travelDir;
  let exitDir: CapytorioDirection = oppositeCapytorioDir(travelDir);

  const ensureStock = (): boolean => {
    if (host.freeBuildMode) return true;
    if (host.getPocketItemCount(session.toolId) > 0) return true;
    if (!session.autoCraft) return false;
    return host.ensureAutoCraftSmartDragStock(session.toolId, 1) > 0;
  };

  // 1. Place entry pipe_to_ground on first drag step (facing travelDir)
  if (!session.entryPlaced) {
    if (
      !host.canFootprintFit(
        session.anchorEntryGx,
        session.anchorEntryGz,
        1,
        1,
        undefined,
        false,
        false,
        true
      )
    ) {
      return { changed: false, placedDelta: 0, appliedDir: exitDir, placedTiles };
    }
    if (!ensureStock()) {
      return { changed: false, placedDelta: 0, appliedDir: exitDir, placedTiles };
    }
    const entryRes = host.placeMachine(
      session.toolId,
      session.anchorEntryGx,
      session.anchorEntryGz,
      entryDir
    );
    if (!entryRes.ok || !entryRes.machine) {
      return { changed: false, placedDelta: 0, appliedDir: exitDir, placedTiles };
    }
    session.entryPlaced = true;
    session.entryDir = entryDir;
    session.travelDir = travelDir;
    session.placedCount++;
    placedDelta++;
    placedTiles.push({ gx: session.anchorEntryGx, gz: session.anchorEntryGz });
    host.selectedDir = exitDir;
  }

  // 2. Chain seamlessly past maxSpan (10 tiles) by placing the next entry right after currentExit
  if (
    session.travelDir !== null &&
    travelDir === session.travelDir &&
    spanDist > session.maxSpan &&
    session.currentExitGx !== null &&
    session.currentExitGz !== null
  ) {
    const nextEntryGx = session.currentExitGx + DIR_DX[travelDir];
    const nextEntryGz = session.currentExitGz + DIR_DZ[travelDir];
    if (
      host.canFootprintFit(nextEntryGx, nextEntryGz, 1, 1, undefined, false, false, true) &&
      ensureStock()
    ) {
      const nextRes = host.placeMachine(session.toolId, nextEntryGx, nextEntryGz, entryDir);
      if (nextRes.ok && nextRes.machine) {
        session.anchorEntryGx = nextEntryGx;
        session.anchorEntryGz = nextEntryGz;
        session.anchoredOnExistingEntry = false;
        session.existingEntryLocked = false;
        session.entryDir = entryDir;
        session.currentExitGx = null;
        session.currentExitGz = null;
        session.currentExitReplacedPipe = false;
        session.removedIntermediatePipes = [];
        session.placedCount++;
        placedDelta++;
        placedTiles.push({ gx: nextEntryGx, gz: nextEntryGz });
        dx = cursorGx - session.anchorEntryGx;
        dz = cursorGz - session.anchorEntryGz;
        if (dx === 0 && dz === 0) {
          host.selectedDir = exitDir;
          return { changed: true, placedDelta, appliedDir: exitDir, placedTiles };
        }
        const nextAxis = pickAxis(dx, dz);
        travelDir = nextAxis.travelDir;
        spanDist = nextAxis.spanDist;
        entryDir = travelDir;
        exitDir = oppositeCapytorioDir(travelDir);
      }
    }
  }

  // 3. Slide exit pipe_to_ground to targetDist along straight axis (clamped to maxSpan = 10)
  const targetDist = Math.min(spanDist, session.maxSpan);
  const tDx = DIR_DX[travelDir];
  const tDz = DIR_DZ[travelDir];
  const targetExitGx = session.anchorEntryGx + tDx * targetDist;
  const targetExitGz = session.anchorEntryGz + tDz * targetDist;

  if (
    targetExitGx === session.currentExitGx &&
    targetExitGz === session.currentExitGz &&
    entryDir === session.entryDir
  ) {
    return {
      changed: placedDelta > 0,
      placedDelta,
      appliedDir: exitDir,
      placedTiles,
    };
  }

  // Validate target exit tile (empty dry land, regular pipe, or our current sliding exit)
  const isCurrentExitTile =
    targetExitGx === session.currentExitGx && targetExitGz === session.currentExitGz;
  if (
    !isCurrentExitTile &&
    !host.canFootprintFit(targetExitGx, targetExitGz, 1, 1, undefined, false, false, true)
  ) {
    return {
      changed: placedDelta > 0,
      placedDelta,
      appliedDir: exitDir,
      placedTiles,
    };
  }

  // Pre-check fluid mixing at target exit before tearing down the previous sliding exit
  host.ensureFluidNetworkSynced();
  const targetOccPre = host.getMachineAt(targetExitGx, targetExitGz);
  const ignoreTargetId =
    targetOccPre && (targetOccPre.variantItemId === 'pipe' || isCurrentExitTile)
      ? targetOccPre.id
      : undefined;
  const exitMixCheck = host.fluidNetwork.checkFluidMixingForPlacement(
    'chest',
    'pipe_to_ground',
    targetExitGx,
    targetExitGz,
    exitDir,
    undefined,
    ignoreTargetId
  );
  if (!exitMixCheck.ok) {
    return {
      changed: placedDelta > 0,
      placedDelta,
      appliedDir: exitDir,
      placedTiles,
    };
  }

  // Auto-align entry pipe_to_ground if drag swung to another cardinal axis (when not locked)
  const entryM = host.getMachineAt(session.anchorEntryGx, session.anchorEntryGz);
  if (
    entryM &&
    entryM.variantItemId === 'pipe_to_ground' &&
    !session.existingEntryLocked &&
    entryM.dir !== entryDir
  ) {
    const entryMix = host.fluidNetwork.checkFluidMixingForPlacement(
      'chest',
      'pipe_to_ground',
      entryM.gx,
      entryM.gz,
      entryDir,
      undefined,
      entryM.id
    );
    if (!entryMix.ok) {
      return {
        changed: placedDelta > 0,
        placedDelta,
        appliedDir: oppositeCapytorioDir(session.entryDir),
        placedTiles,
      };
    }
    const beforeSnap = host.snapshotMachineForUndo(entryM);
    entryM.dir = entryDir;
    host.topologyRevision++;
    host.fluidNetwork.markDirty();
    host.ensureFluidNetworkSynced();
    host.recordHistoryDelta(
      'Align Pipe to ground',
      entryM.gx,
      entryM.gz,
      beforeSnap,
      host.snapshotMachineForUndo(entryM)
    );
  }

  // Helper: checks if a tile (gx, gz) sits strictly inside or on the new span [1..targetDist]
  const isInsideNewSpan = (gx: number, gz: number): boolean => {
    const rdx = gx - session.anchorEntryGx;
    const rdz = gz - session.anchorEntryGz;
    if (tDx !== 0) {
      if (rdz !== 0) return false;
      const proj = rdx * tDx;
      return proj >= 1 && proj <= targetDist;
    }
    if (rdx !== 0) return false;
    const proj = rdz * tDz;
    return proj >= 1 && proj <= targetDist;
  };

  // Remove previous sliding exit pipe_to_ground so we can relocate cleanly
  const prevExitGx = session.currentExitGx;
  const prevExitGz = session.currentExitGz;
  const prevExitReplaced = session.currentExitReplacedPipe;
  const axisMask = (1 << travelDir) | (1 << exitDir);
  if (prevExitGx !== null && prevExitGz !== null) {
    const prevM = host.getMachineAt(prevExitGx, prevExitGz);
    if (prevM && prevM.variantItemId === 'pipe_to_ground') {
      host.demolishAt(prevExitGx, prevExitGz);
    }
    if (prevExitReplaced) {
      host.ensureFluidNetworkSynced();
      const hasPerpBranch =
        (host.fluidNetwork.computePipePreviewNeighborMask(prevExitGx, prevExitGz) & ~axisMask) !==
        0;
      if (isInsideNewSpan(prevExitGx, prevExitGz) && !hasPerpBranch) {
        if (
          !session.removedIntermediatePipes.some(
            (r) => r.gx === prevExitGx && r.gz === prevExitGz
          )
        ) {
          session.removedIntermediatePipes.push({ gx: prevExitGx, gz: prevExitGz });
        }
      } else if (host.canFootprintFit(prevExitGx, prevExitGz, 1, 1)) {
        host.placeMachine('pipe', prevExitGx, prevExitGz, 0);
      }
    }
    session.currentExitGx = null;
    session.currentExitGz = null;
    session.currentExitReplacedPipe = false;
  }

  // Restore any previously cleared intermediate regular pipes now outside the shortened span
  if (session.removedIntermediatePipes.length > 0) {
    const stillRemoved: Array<{ gx: number; gz: number }> = [];
    for (const rem of session.removedIntermediatePipes) {
      if (isInsideNewSpan(rem.gx, rem.gz)) {
        stillRemoved.push(rem);
      } else if (host.canFootprintFit(rem.gx, rem.gz, 1, 1)) {
        host.placeMachine('pipe', rem.gx, rem.gz, 0);
      }
    }
    session.removedIntermediatePipes = stillRemoved;
  }

  // Remember if targetExit currently holds a regular pipe (for clean pull-back restore)
  const targetOcc = host.getMachineAt(targetExitGx, targetExitGz);
  let savedTargetPipe = false;
  if (targetOcc && targetOcc.variantItemId === 'pipe') {
    savedTargetPipe = true;
  } else {
    const remIdx = session.removedIntermediatePipes.findIndex(
      (r) => r.gx === targetExitGx && r.gz === targetExitGz
    );
    if (remIdx >= 0) {
      session.removedIntermediatePipes.splice(remIdx, 1);
      savedTargetPipe = true;
    }
  }

  // Identify straight-through regular pipes strictly between entry and exit (preserve T-branches!)
  host.ensureFluidNetworkSynced();
  const intermediatesToClear: Array<{ gx: number; gz: number }> = [];
  for (let k = 1; k < targetDist; k++) {
    const mx = session.anchorEntryGx + tDx * k;
    const mz = session.anchorEntryGz + tDz * k;
    const mid = host.getMachineAt(mx, mz);
    if (mid && mid.variantItemId === 'pipe') {
      const mask = host.fluidNetwork.getPipeNeighborMask(mid.id);
      if ((mask & ~axisMask) === 0) {
        intermediatesToClear.push({ gx: mx, gz: mz });
        if (!session.removedIntermediatePipes.some((r) => r.gx === mx && r.gz === mz)) {
          session.removedIntermediatePipes.push({ gx: mx, gz: mz });
        }
      }
    }
  }

  if (!ensureStock()) {
    return {
      changed: placedDelta > 0,
      placedDelta,
      appliedDir: exitDir,
      placedTiles,
    };
  }

  // Place sliding exit pipe_to_ground automatically rotated to opposite(travelDir)!
  const exitRes = host.placeMachine(session.toolId, targetExitGx, targetExitGz, exitDir);
  if (exitRes.ok && exitRes.machine) {
    for (let i = 0; i < intermediatesToClear.length; i++) {
      const pt = intermediatesToClear[i];
      const mid = host.getMachineAt(pt.gx, pt.gz);
      if (mid && mid.variantItemId === 'pipe') {
        host.demolishAt(pt.gx, pt.gz);
      }
    }
    host.ensureFluidNetworkSynced();
    session.currentExitGx = targetExitGx;
    session.currentExitGz = targetExitGz;
    session.currentExitReplacedPipe = savedTargetPipe;
    session.travelDir = travelDir;
    session.entryDir = entryDir;
    session.placedCount++;
    placedDelta++;
    placedTiles.push({ gx: targetExitGx, gz: targetExitGz });
    host.selectedDir = exitDir;
    return { changed: true, placedDelta, appliedDir: exitDir, placedTiles };
  }

  return {
    changed: placedDelta > 0,
    placedDelta,
    appliedDir: exitDir,
    placedTiles,
  };
}

export function stepSmartPipeDragInHost(
  host: CapytorioSmartDragHost,
  session: SmartPipeDragSession,
  targetGx: number,
  targetGz: number
): {
  changed: boolean;
  placedDelta: number;
  jumpedDelta: number;
  placedTiles: Array<{ gx: number; gz: number; toolId: CapytorioItemId }>;
} {
  const placedTiles: Array<{ gx: number; gz: number; toolId: CapytorioItemId }> = [];
  if (targetGx === session.lastGx && targetGz === session.lastGz) {
    return { changed: false, placedDelta: 0, jumpedDelta: 0, placedTiles };
  }
  const isHeatPipe = session.toolId === 'heat_pipe';
  const mapping = isHeatPipe ? null : resolveSmartDragUndergroundMapping(session.toolId);
  if (!isHeatPipe && !mapping) {
    return { changed: false, placedDelta: 0, jumpedDelta: 0, placedTiles };
  }

  const steps = computeSmartBeltDragSteps(
    session.lastGx,
    session.lastGz,
    targetGx,
    targetGz,
    session.preferredAxisDir
  );
  let placedDelta = 0;
  let jumpedDelta = 0;

  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    session.preferredAxisDir = step.travelDir;
    const existing = host.getMachineAt(step.gx, step.gz);
    const tileWater = isCapytorioWaterTerrain(sampleCapytorioTerrain(step.gx, step.gz));

    // Check whether this tile is blocked (non-empty, water, or fluid-mix conflict for fluid pipes)
    let isBlocked = Boolean(existing) || tileWater;
    if (!isBlocked && !isHeatPipe) {
      host.ensureFluidNetworkSynced();
      const mix = host.fluidNetwork.checkFluidMixingForPlacement(
        'chest',
        'pipe',
        step.gx,
        step.gz,
        0
      );
      if (!mix.ok) isBlocked = true;
    }

    if (isBlocked) {
      if (!isHeatPipe) {
        // Track straight obstacle run from last placed fluid pipe
        if (
          session.pendingObstacleStartGx === null &&
          session.lastPlacedGx !== null &&
          session.lastPlacedGz !== null
        ) {
          session.pendingObstacleStartGx = session.lastPlacedGx;
          session.pendingObstacleStartGz = session.lastPlacedGz;
          session.pendingObstacleDir = step.travelDir;
          session.pendingObstacleLength = 1;
        } else if (session.pendingObstacleDir === step.travelDir) {
          session.pendingObstacleLength++;
        } else {
          // Turned while inside an obstacle — cancel pending straight jump
          session.pendingObstacleStartGx = null;
          session.pendingObstacleStartGz = null;
          session.pendingObstacleDir = null;
          session.pendingObstacleLength = 0;
        }
      }
      session.lastGx = step.gx;
      session.lastGz = step.gz;
      continue;
    }

    // Tile is clear! Check if we just exited an obstacle and can jump with Pipe to ground
    let didJump = false;
    if (
      !isHeatPipe &&
      mapping &&
      session.pendingObstacleStartGx !== null &&
      session.pendingObstacleStartGz !== null &&
      session.pendingObstacleDir === step.travelDir
    ) {
      const entryGx = session.pendingObstacleStartGx;
      const entryGz = session.pendingObstacleStartGz;
      const entryExisting = host.getMachineAt(entryGx, entryGz);
      if (entryExisting && entryExisting.variantItemId === 'pipe') {
        host.ensureFluidNetworkSynced();
        const ugStock = host.freeBuildMode
          ? 999
          : host.getPocketItemCount(mapping.undergroundToolId);
        const ugAvailable =
          ugStock >= 2
            ? ugStock
            : host.canAutoCraftSmartDragStock(mapping.undergroundToolId, 2)
              ? 2
              : ugStock;
        const jump = evaluateUndergroundObstacleJump({
          mapping,
          entryGx,
          entryGz,
          exitGx: step.gx,
          exitGz: step.gz,
          travelDir: step.travelDir,
          undergroundAvailableCount: ugAvailable,
          canPlaceEntry: (ex, ez, eDir) =>
            host.fluidNetwork.checkFluidMixingForPlacement(
              'chest',
              'pipe_to_ground',
              ex,
              ez,
              eDir,
              undefined,
              entryExisting.id
            ).ok,
          canPlaceExit: (xx, xz, xDir) =>
            host.canFootprintFit(xx, xz, 1, 1) &&
            host.fluidNetwork.checkFluidMixingForPlacement(
              'chest',
              'pipe_to_ground',
              xx,
              xz,
              xDir
            ).ok,
        });
        if (jump) {
          host.demolishAt(jump.entryGx, jump.entryGz);
          host.ensureAutoCraftSmartDragStock(jump.undergroundToolId, 2);
          const rEntry = host.placeMachine(
            jump.undergroundToolId,
            jump.entryGx,
            jump.entryGz,
            jump.entryDir
          );
          const rExit = host.placeMachine(
            jump.undergroundToolId,
            jump.exitGx,
            jump.exitGz,
            jump.exitDir
          );
          if (rEntry.ok && rExit.ok) {
            didJump = true;
            placedDelta += 2;
            jumpedDelta++;
            session.placedCount += 2;
            session.jumpedCount++;
            session.lastPlacedGx = jump.exitGx;
            session.lastPlacedGz = jump.exitGz;
            session.lastPlacedWasThisDrag = true;
            session.placedTileKeys.add(tileKey(jump.exitGx, jump.exitGz));
            placedTiles.push(
              { gx: jump.entryGx, gz: jump.entryGz, toolId: jump.undergroundToolId },
              { gx: jump.exitGx, gz: jump.exitGz, toolId: jump.undergroundToolId }
            );
          }
        }
      }
      session.pendingObstacleStartGx = null;
      session.pendingObstacleStartGz = null;
      session.pendingObstacleDir = null;
      session.pendingObstacleLength = 0;
    }

    if (!didJump) {
      if (host.canFootprintFit(step.gx, step.gz, 1, 1)) {
        host.ensureAutoCraftSmartDragStock(session.toolId, 1);
      }
      const res = host.placeMachine(session.toolId, step.gx, step.gz, step.travelDir);
      if (res.ok) {
        placedDelta++;
        session.placedCount++;
        session.lastPlacedGx = step.gx;
        session.lastPlacedGz = step.gz;
        session.lastPlacedWasThisDrag = true;
        session.placedTileKeys.add(tileKey(step.gx, step.gz));
        placedTiles.push({ gx: step.gx, gz: step.gz, toolId: session.toolId });
      }
    }

    session.lastGx = step.gx;
    session.lastGz = step.gz;
  }

  return {
    changed: placedDelta > 0,
    placedDelta,
    jumpedDelta,
    placedTiles,
  };
}
