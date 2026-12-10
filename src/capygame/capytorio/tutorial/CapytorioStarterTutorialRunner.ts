// Stateful Interactive Autopilot Runner for the Capytorio Smart Starter-Factory Tutorial
// Pure TypeScript (zero Three.js dependencies) — drives real UFO salvage, hand-mining, smelting,
// pocket-crafting (while walking!), smart belt/tunnel dragging with dynamic re-routing,
// empty-chest upstream self-repair, reactive power monitoring, and machine placement.

import {
  CAPYTORIO_LANDING_PAD_GX,
  CAPYTORIO_LANDING_PAD_GZ,
  CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE,
  CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE,
  CAPYTORIO_TILE_SIZE,
  CAPYTORIO_WORLD_ORIGIN_X,
  CAPYTORIO_WORLD_ORIGIN_Z,
  RECIPE_BY_ID,
  getCapytorioFootprint,
  getCapytorioItemMeta,
  isCapytorioElectricPoleVariant,
  isCapytorioStorageChest,
  type CapytorioDirection,
  type CapytorioItemId,
  type CapytorioMachineType,
} from '../core/CapytorioData';
import {
  capytorioGridToWorldX,
  capytorioGridToWorldZ,
  worldToCapytorioGridX,
  worldToCapytorioGridZ,
  type CapytorioFactoryEngine,
  type SmartBeltDragSession,
} from '../sim/CapytorioFactoryEngine';
import {
  findNearestWalkableHeroTile,
  hasClearHeroLineOfSight,
  planStarterFactoryForEngine,
  routeBeltWithTunnels,
  routeWalkableHeroPath,
  tileKey,
  type GridCoord,
  type PlannedBeltDrag,
  type PlannedCopyPasteModule,
  type PlannedMachineBuild,
  type PlannedTunnelPair,
  type StarterResourceType,
  type StarterTutorialAction,
  type StarterTutorialPlan,
} from './CapytorioStarterTutorialPlanner';
import { isCapytorioMachineSolid } from '../../engine/SurfaceCollisionMath';
import {
  findSafeTutorialStandTile,
  isHeroInFootprintOrPlannedSolid,
} from './CapytorioTutorialRouters';
import { withTutorialFreeBuild } from './CapytorioTutorialSpatialCore';
import { CAPYTORIO_DIR_DX, CAPYTORIO_DIR_DZ } from '../core/CapytorioLogisticsMath';
import { isCapytorioWaterTerrain, sampleCapytorioTerrain } from '../mapgen/CapytorioTerrainGen';

import {
  STARTER_TUTORIAL_SPEEDS,
  collectUpcomingPlannedSolidKeys,
  computeRawMaterialsForItem,
  computeTutorialActionCooldownDt,
  computeTutorialAutopilotWalkSpeed,
  computeTutorialBeltStepCooldownSec,
  type TutorialBuildFootprint,
  computeTutorialReadingHoldSec,
  createTutorialInteractiveProximityState,
  findStraightBeltRunEndIndex,
  isComplexTutorialMachineType,
  isStraightBeltDragStep,
  isValidStarterTutorialSpeed,
  resetTutorialInteractiveProximityState,
  resolveTutorialToolId,
  stepTutorialInteractiveProximity,
  stepTutorialTravelZoomAndWalkSpeed,
  syncTutorialAutopilotEngineState,
  TutorialBeltOrangeCleaner,
  TUTORIAL_BUILD_ZOOM_MAX_DIST,
  TUTORIAL_BUILD_ZOOM_MIN_DIST,
  TUTORIAL_IDLE_RESUME_DELAY_SEC,
  TUTORIAL_NEARBY_IDLE_HANDOFF_SEC,
  TUTORIAL_PROXIMITY_PAUSE_DIST_M,
  TUTORIAL_PROXIMITY_RESUME_DIST_M,
  TUTORIAL_TRAVEL_ZOOM_MAX_DIST,
  TUTORIAL_TRAVEL_ZOOM_TRIGGER_M,
  type CapytorioAutopilotRunner,
  type CapytorioAutopilotTutorialKind,
  type RawMaterialRequirement,
  type StarterTutorialBeaconKind,
  type StarterTutorialCoalPowerTelemetry,
  type StarterTutorialHost,
  type StarterTutorialProductionCounts,
  type StarterTutorialSciencePrereqItem,
  type StarterTutorialScienceTelemetry,
  type StarterTutorialSnapshot,
  type StarterTutorialSpeed,
  type StarterTutorialStatus,
  type StarterTutorialTargetBeacon,
  type StarterTutorialWalkTarget,
  type TutorialInteractiveProximityState,
  type TutorialInteractiveStepAction,
  type TutorialTravelZoomResult,
} from './CapytorioTutorialRunnerCore';

export {
  STARTER_TUTORIAL_SPEEDS,
  computeRawMaterialsForItem,
  computeTutorialActionCooldownDt,
  computeTutorialAutopilotWalkSpeed,
  computeTutorialBeltStepCooldownSec,
  computeTutorialReadingHoldSec,
  createTutorialInteractiveProximityState,
  findStraightBeltRunEndIndex,
  isComplexTutorialMachineType,
  isStraightBeltDragStep,
  isValidStarterTutorialSpeed,
  resetTutorialInteractiveProximityState,
  stepTutorialInteractiveProximity,
  stepTutorialTravelZoomAndWalkSpeed,
  TUTORIAL_BUILD_ZOOM_MAX_DIST,
  TUTORIAL_BUILD_ZOOM_MIN_DIST,
  TUTORIAL_IDLE_RESUME_DELAY_SEC,
  TUTORIAL_NEARBY_IDLE_HANDOFF_SEC,
  TUTORIAL_PROXIMITY_PAUSE_DIST_M,
  TUTORIAL_PROXIMITY_RESUME_DIST_M,
  TUTORIAL_TRAVEL_ZOOM_MAX_DIST,
  TUTORIAL_TRAVEL_ZOOM_TRIGGER_M,
  type CapytorioAutopilotRunner,
  type CapytorioAutopilotTutorialKind,
  type StarterTutorialBeaconKind,
  type StarterTutorialCoalPowerTelemetry,
  type StarterTutorialHost,
  type StarterTutorialProductionCounts,
  type StarterTutorialSciencePrereqItem,
  type StarterTutorialScienceTelemetry,
  type StarterTutorialSnapshot,
  type StarterTutorialSpeed,
  type StarterTutorialStatus,
  type StarterTutorialTargetBeacon,
  type StarterTutorialWalkTarget,
  type TutorialInteractiveProximityState,
  type TutorialInteractiveStepAction,
  type TutorialTravelZoomResult,
};

function gridToLocalX(gx: number): number {
  return capytorioGridToWorldX(gx) - CAPYTORIO_WORLD_ORIGIN_X;
}

function gridToLocalZ(gz: number): number {
  return capytorioGridToWorldZ(gz) - CAPYTORIO_WORLD_ORIGIN_Z;
}

function dirBetweenAdjacent(from: GridCoord, to: GridCoord): CapytorioDirection {
  const dx = to.gx - from.gx;
  const dz = to.gz - from.gz;
  if (dx > 0) return 1;
  if (dx < 0) return 3;
  if (dz > 0) return 2;
  return 0;
}

type ResourceSubGoal =
  | { kind: 'collect_pad' }
  | {
      kind: 'collect_chest';
      item: 'iron_plate' | 'copper_plate' | 'stone';
      chestTile: GridCoord;
      targetPocketCount: number;
      lastChestCount: number;
      stallSec: number;
    }
  | { kind: 'mine_ore'; resource: StarterResourceType; tile: GridCoord; targetPocketCount: number }
  | { kind: 'harvest_wood'; tile: GridCoord; targetPocketCount: number }
  | {
      kind: 'smelt_plate';
      ore: 'iron_ore' | 'copper_ore';
      plate: 'iron_plate' | 'copper_plate';
      furnaceTile: GridCoord;
      targetPocketCount: number;
      loadedOnce: boolean;
      noOreWaitSec: number;
      plateStallSec: number;
      lastPocketPlate: number;
    }
  | {
      kind: 'wait_craft';
      toolId: CapytorioItemId;
      expectedQty: number;
      pocketBefore: number;
    };

type ReactiveTask =
  | {
      kind: 'repair_machine';
      build: PlannedMachineBuild;
      reason: string;
      skipChestItem?: 'iron_plate' | 'copper_plate';
    }
  | {
      kind: 'refuel_generator';
      gx: number;
      gz: number;
      amount: number;
      reason: string;
    };

export class CapytorioStarterTutorialRunner {
  private readonly engine: CapytorioFactoryEngine;
  private readonly host: StarterTutorialHost;

  private status: StarterTutorialStatus = 'idle';
  private speed: StarterTutorialSpeed = 1;
  private plan: StarterTutorialPlan | null = null;
  private blockedReason: string | null = null;

  private phaseIndex = 0;
  private actionIndex = 0;
  private totalActionCount = 1;
  private completedActionCount = 0;

  private actionDetail = 'Surveying starter ore patches';
  private actionThought =
    'Let us inspect nearby Stone, Iron, and Copper patches so we can plan a tidy, easy-to-expand Starter Factory.';
  private targetBeacon: StarterTutorialTargetBeacon | null = null;

  // Strictly tracks buildings newly pocket-crafted or salvaged from the UFO Landing Pad during this tutorial
  private readonly acquiredBudget: Partial<Record<CapytorioItemId, number>> = {};

  private machinesCrafted = 0;
  private machinesFromUfo = 0;
  private machinesPlaced = 0;
  private oreHandMined = 0;
  private upstreamRepairsCompleted = 0;
  private dynamicBeltReroutes = 0;
  private reactivePowerInterventions = 0;

  // Active sub-goal when gathering/smelting/crafting materials before placing a machine
  private subGoal: ResourceSubGoal | null = null;
  // Priority reactive queue for upstream self-repair and reactive power recovery
  private reactiveQueue: ReactiveTask[] = [];
  private repairAttemptsByTile = new Map<string, number>();
  private extraGeneratorsBuilt = 0;
  private lowPowerSec = 0;
  private powerCheckCooldownSec = 0;

  // Active mutable belt drag progression state (supports Underground belts & mid-run dynamic re-routing!)
  private beltDragSession: SmartBeltDragSession | null = null;
  private beltDragStepIndex = 0;
  private activeBeltActionRef: PlannedBeltDrag | null = null;
  private activeBeltPath: GridCoord[] = [];
  private activeBeltTunnels: PlannedTunnelPair[] = [];
  private activeTunnelByTile = new Map<string, { role: 'entry' | 'exit'; pair: PlannedTunnelPair }>();
  private streamingBeltPocketBaseline: number | null = null;
  private streamingBeltCraftedExpected = 0;
  private streamingBeltCraftedCredited = 0;

  // Active Copy (Ctrl+C) / Paste (Ctrl+V) factory expansion state
  private copyPasteActionRef: PlannedCopyPasteModule | null = null;
  private copyPasteStage: 'idle' | 'copy_preview' | 'paste_preview' = 'idle';
  private copyPasteStampIndex = 0;
  private copyPasteBaseAnchorGx = 0;
  private copyPasteBaseAnchorGz = 0;
  private copyPasteOwnsClipboard = false;

  // Hand-mining explicit action counter
  private handMineRemaining = 0;

  // Cadence, reading pauses, and step-undo checkpoints (zero per-frame allocations)
  private actionCooldownSec = 0;
  private readHoldSec = 0;
  private verifyElapsedSec = 0;
  private snapshotEmitTimerSec = 0;
  private snapshotDirty = false;
  private currentActionHistoryStart = 0;
  private undoSteps: Array<{
    phaseIndex: number;
    actionIndex: number;
    completedActionCount: number;
    machinesPlaced: number;
    actionLabel: string;
    historyCountBefore: number;
  }> = [];
  private readonly heroPosScratch = { x: 0, z: 0 };
  private readonly walkTargetScratch: StarterTutorialWalkTarget = {
    localX: 0,
    localZ: 0,
    arriveRadius: 2.2,
  };
  private hasWalkTarget = false;

  // Obstacle-avoiding waypoint path cache & stuck-recovery state (zero per-frame allocations)
  private walkWaypoints: GridCoord[] = [];
  private walkWaypointIndex = 0;
  private walkGoalGx = Number.NaN;
  private walkGoalGz = Number.NaN;
  private walkPathTopoRev = -1;
  // LOS lookahead memo: the result depends only on hero tile, path ref/index and topology revision.
  private losMemoGx = Number.NaN;
  private losMemoGz = Number.NaN;
  private losMemoIdx = -1;
  private losMemoTopoRev = -1;
  private losMemoPath: GridCoord[] | null = null;
  private stuckCheckTimerSec = 0;
  private lastStuckCheckX = 0;
  private lastStuckCheckZ = 0;
  private stuckRetryCount = 0;
  private bestGoalDistM = Infinity;
  private stuckDetourTimerSec = 0;
  private stuckDetourX = 0;
  private stuckDetourZ = 0;
  private settledBuildGoalGx = Number.NaN;
  private settledBuildGoalGz = Number.NaN;
  private currentTickDt = 0.05;
  private readonly beltOrangeCleaner: TutorialBeltOrangeCleaner;
  private readonly beltOrangeCleanerCallbacks: {
    ensureHeroNear(gx: number, gz: number, reachTiles: number): boolean;
    onBeacon(gx: number, gz: number, kind: StarterTutorialBeaconKind): void;
    onDetail(detail: string): void;
  };

  constructor(engine: CapytorioFactoryEngine, host: StarterTutorialHost) {
    this.engine = engine;
    this.host = host;
    this.beltOrangeCleaner = new TutorialBeltOrangeCleaner(engine);
    this.beltOrangeCleanerCallbacks = {
      ensureHeroNear: (gx, gz, reachTiles) =>
        this.setWalkGoalToGrid(gx, gz, reachTiles * CAPYTORIO_TILE_SIZE, 'mine', true),
      onBeacon: (gx, gz, kind) => {
        this.targetBeacon = { gx, gz, kind };
      },
      onDetail: (detail) => {
        this.setDetail(detail);
      },
    };
  }

  private setStatus(next: StarterTutorialStatus): void {
    this.status = next;
    syncTutorialAutopilotEngineState(this.engine, next === 'running');
  }

  public start(): StarterTutorialSnapshot {
    this.resetInternalState();
    const res = planStarterFactoryForEngine(this.engine);
    if (!res.ok || !res.plan) {
      this.setStatus('blocked');
      this.blockedReason =
        res.reason ?? 'Unable to plan a starter factory on the current map.';
      this.actionDetail = this.blockedReason;
      this.actionThought =
        'Starter factories need Iron, Copper, and Stone nearby. Try adjusting World Gen ore sliders or starting a fresh map.';
      this.targetBeacon = null;
      this.emitSnapshotNow();
      return this.getSnapshot();
    }

    this.plan = res.plan;
    this.totalActionCount = Math.max(
      1,
      res.plan.phases.reduce((sum, p) => sum + p.actions.length, 0)
    );
    this.setStatus('running');
    this.phaseIndex = 0;
    this.actionIndex = 0;
    this.completedActionCount = 0;
    this.currentActionHistoryStart = this.engine.getUndoCount();
    this.readHoldSec = computeTutorialReadingHoldSec('new_phase', this.speed);
    const firstAction = res.plan.phases[0]?.actions[0];
    this.actionDetail = firstAction?.label ?? 'Starting tutorial';
    this.actionThought =
      firstAction?.thought ??
      res.plan.phases[0]?.summary ??
      'We will build each station step by step so you can follow along and learn every layout pattern.';
    this.host.onPhaseAdvanced?.(0, res.plan.phases[0]?.title ?? 'Starter Factory');
    this.emitSnapshotNow();
    return this.getSnapshot();
  }

  public pause(): void {
    this.engine.commitHistoryBatch();
    if (this.status === 'running') {
      this.setStatus('paused');
      this.hasWalkTarget = false;
      this.emitSnapshotNow();
    }
  }

  public pauseByManualInput(): void {
    this.engine.commitHistoryBatch();
    if (this.status === 'running' || this.status === 'paused_by_distance') {
      this.setStatus('paused_by_input');
      this.hasWalkTarget = false;
      this.emitSnapshotNow();
    }
  }

  public pauseByDistance(): void {
    this.engine.commitHistoryBatch();
    if (this.status === 'running') {
      this.setStatus('paused_by_distance');
      this.hasWalkTarget = false;
      this.emitSnapshotNow();
    }
  }

  public resume(): void {
    if (
      this.status === 'paused' ||
      this.status === 'paused_by_input' ||
      this.status === 'paused_by_distance'
    ) {
      this.setStatus('running');
      this.emitSnapshotNow();
    }
  }

  public setSpeed(speed: StarterTutorialSpeed): void {
    if (!isValidStarterTutorialSpeed(speed)) return;
    if (this.speed !== speed) {
      this.speed = speed;
      if (speed >= 4) {
        this.readHoldSec = 0;
      }
      this.emitSnapshotNow();
    }
  }

  public stop(): void {
    this.engine.commitHistoryBatch();
    this.resetInternalState();
    this.setStatus('idle');
    this.emitSnapshotNow();
  }

  public canUndoStep(): boolean {
    if (this.status === 'idle' || !this.plan) return false;
    return (
      this.undoSteps.length > 0 ||
      this.engine.getUndoCount() > this.currentActionHistoryStart
    );
  }

  public getNextUndoStepLabel(): string | null {
    if (!this.canUndoStep()) return null;
    if (this.engine.getUndoCount() > this.currentActionHistoryStart) {
      return this.getCurrentAction()?.label ?? 'Tutorial Step';
    }
    return this.undoSteps[this.undoSteps.length - 1]?.actionLabel ?? null;
  }

  public undoLastStep(): { ok: boolean; label: string; changedCount: number } {
    if (this.status === 'idle' || !this.plan) {
      return { ok: false, label: '', changedCount: 0 };
    }
    this.engine.commitHistoryBatch();

    // If the currently executing action already placed tiles/machines, undo its partial work first
    if (this.engine.getUndoCount() > this.currentActionHistoryStart) {
      const curAction = this.getCurrentAction();
      let changedCount = 0;
      while (this.engine.getUndoCount() > this.currentActionHistoryStart) {
        const res = this.engine.undoLastAction();
        if (!res.ok) break;
        changedCount += res.changedCount;
      }
      this.subGoal = null;
      this.beltDragSession = null;
      this.beltDragStepIndex = 0;
      this.activeBeltActionRef = null;
      this.activeBeltPath = [];
      this.activeBeltTunnels = [];
      this.activeTunnelByTile.clear();
      this.resetCopyPasteState();
      this.handMineRemaining = 0;
      this.actionCooldownSec = 0;
      this.readHoldSec = 0;
      this.hasWalkTarget = false;
      this.settledBuildGoalGx = Number.NaN;
      this.settledBuildGoalGz = Number.NaN;
      this.setStatus('paused');
      const label = curAction?.label ?? 'Current Tutorial Step';
      this.actionDetail = `Undid: ${label} · Press Resume to replay or Undo again.`;
      this.actionThought =
        curAction?.thought ??
        'Stepping back lets you watch that placement again at your own pace—or try placing it yourself!';
      this.emitSnapshotNow();
      return { ok: true, label, changedCount };
    }

    const rec = this.undoSteps.pop();
    if (!rec) {
      return { ok: false, label: '', changedCount: 0 };
    }

    let changedCount = 0;
    while (this.engine.getUndoCount() > rec.historyCountBefore) {
      const res = this.engine.undoLastAction();
      if (!res.ok) break;
      changedCount += res.changedCount;
    }

    this.phaseIndex = rec.phaseIndex;
    this.actionIndex = rec.actionIndex;
    this.completedActionCount = rec.completedActionCount;
    this.machinesPlaced = rec.machinesPlaced;
    this.currentActionHistoryStart = Math.min(rec.historyCountBefore, this.engine.getUndoCount());
    this.subGoal = null;
    this.reactiveQueue = [];
    this.beltDragSession = null;
    this.beltDragStepIndex = 0;
    this.activeBeltActionRef = null;
    this.activeBeltPath = [];
    this.activeBeltTunnels = [];
    this.activeTunnelByTile.clear();
    this.handMineRemaining = 0;
    this.actionCooldownSec = 0;
    this.readHoldSec = 0;
    this.verifyElapsedSec = 0;
    this.hasWalkTarget = false;
    this.settledBuildGoalGx = Number.NaN;
    this.settledBuildGoalGz = Number.NaN;
    this.setStatus('paused');
    this.actionDetail = `Undid: ${rec.actionLabel} · Press Resume to replay or Undo again.`;
    const rewoundAction = this.getCurrentAction();
    this.actionThought =
      rewoundAction?.thought ??
      'We rewound the previous build step. Press Resume whenever you want to watch it again slowly!';
    this.emitSnapshotNow();
    return { ok: true, label: rec.actionLabel, changedCount };
  }

  public getStatus(): StarterTutorialStatus {
    return this.status;
  }

  public getSpeed(): StarterTutorialSpeed {
    return this.speed;
  }

  public isRunning(): boolean {
    return this.status === 'running';
  }

  public isVerifyingOutput(): boolean {
    if (this.status !== 'running' || !this.plan) return false;
    const action = this.getCurrentAction();
    return action?.kind === 'verify_output';
  }

  public getPlan(): StarterTutorialPlan | null {
    return this.plan;
  }

  public getWalkTarget(): StarterTutorialWalkTarget | null {
    return this.status === 'running' && this.readHoldSec <= 0 && this.hasWalkTarget
      ? this.walkTargetScratch
      : null;
  }

  public getTargetBeacon(): StarterTutorialTargetBeacon | null {
    return this.status === 'running' ||
      this.status === 'paused' ||
      this.status === 'paused_by_input' ||
      this.status === 'paused_by_distance'
      ? this.targetBeacon
      : null;
  }

  public getDiagnostics(): {
    upstreamRepairsCompleted: number;
    dynamicBeltReroutes: number;
    reactivePowerInterventions: number;
    extraGeneratorsBuilt: number;
  } {
    return {
      upstreamRepairsCompleted: this.upstreamRepairsCompleted,
      dynamicBeltReroutes: this.dynamicBeltReroutes,
      reactivePowerInterventions: this.reactivePowerInterventions,
      extraGeneratorsBuilt: this.extraGeneratorsBuilt,
    };
  }

  public getSnapshot(): StarterTutorialSnapshot {
    const phases = this.plan?.phases ?? [];
    const safePhaseIdx = Math.min(this.phaseIndex, Math.max(0, phases.length - 1));
    const phase = phases[safePhaseIdx];
    const progress01 =
      this.status === 'completed'
        ? 1
        : Math.min(0.99, this.completedActionCount / Math.max(1, this.totalActionCount));

    return {
      status: this.status,
      speed: this.speed,
      phaseIndex: safePhaseIdx,
      phaseCount: phases.length,
      phaseTitle:
        this.status === 'completed'
          ? 'Starter Factory Online'
          : this.status === 'blocked'
            ? 'Starter Patches Unavailable'
            : (phase?.title ?? 'Smart Starter Factory'),
      phaseSummary:
        this.status === 'completed'
          ? 'Goal Complete: Iron gear wheels, Transport belts, Inserters, and Stone bricks are all running live on UFO starter power.'
          : this.status === 'blocked'
            ? (this.blockedReason ?? 'Check World Gen ore settings.')
            : (phase?.summary ?? ''),
      phaseTitles: phases.map((p) => p.title),
      actionDetail: this.actionDetail,
      actionThought:
        this.actionThought ||
        this.getCurrentAction()?.thought ||
        phase?.summary ||
        '',
      progress01,
      targetBeacon: this.getTargetBeacon(),
      machinesCrafted: this.machinesCrafted,
      machinesFromUfo: this.machinesFromUfo,
      machinesPlaced: this.machinesPlaced,
      oreHandMined: this.oreHandMined,
      production: this.readProductionCounts(),
      blockedReason: this.blockedReason,
      canUndoStep: this.canUndoStep(),
      nextUndoStepLabel: this.getNextUndoStepLabel(),
    };
  }

  /**
   * Advances the autopilot state machine by `dt` real seconds (internally scaled by `this.speed`
   * with calm readable 1x cadence and automatic reading pauses on new phases & complex steps).
   */
  public tick(dt: number): void {
    if (this.status !== 'running' || !this.plan) {
      this.hasWalkTarget = false;
      return;
    }

    this.currentTickDt = Math.min(0.25, Math.max(0.001, dt));
    const scaledDt = this.currentTickDt * this.speed;

    // Brief automatic reading pause when starting a new phase or complex building/routing step
    if (this.readHoldSec > 0) {
      this.readHoldSec = Math.max(
        0,
        this.readHoldSec - this.currentTickDt * Math.max(0.45, this.speed)
      );
      this.hasWalkTarget = false;
      this.maybeEmitThrottledSnapshot(dt);
      return;
    }

    if (this.actionCooldownSec > 0) {
      this.actionCooldownSec = Math.max(
        0,
        this.actionCooldownSec - computeTutorialActionCooldownDt(this.currentTickDt, this.speed)
      );
    }

    this.host.getHeroLocalPos(this.heroPosScratch);
    this.syncStreamingBeltCraftProgress();

    // 0. Continuous reactive power monitoring (`powerSatisfaction < 0.85`)
    this.monitorPowerSatisfaction(scaledDt);

    // 0.5 Smart fallen-orange belt hygiene (scoops nearby belt oranges & detours to clear jams)
    const curActionForOrange = this.getCurrentAction();
    const allowOrangeDetour =
      !this.subGoal &&
      this.reactiveQueue.length === 0 &&
      (this.beltOrangeCleaner.isDetourActive() ||
        curActionForOrange === null ||
        curActionForOrange.kind !== 'drag_belt_line' ||
        this.beltDragStepIndex === 0);
    const heroGx = worldToCapytorioGridX(this.heroPosScratch.x + CAPYTORIO_WORLD_ORIGIN_X);
    const heroGz = worldToCapytorioGridZ(this.heroPosScratch.z + CAPYTORIO_WORLD_ORIGIN_Z);
    if (
      this.beltOrangeCleaner.step(
        heroGx,
        heroGz,
        7.5,
        scaledDt,
        allowOrangeDetour,
        this.beltOrangeCleanerCallbacks
      )
    ) {
      this.maybeEmitThrottledSnapshot(dt);
      return;
    }

    // 1. Active resource/crafting sub-goal executes first
    if (this.subGoal) {
      this.stepSubGoal(scaledDt);
      this.maybeEmitThrottledSnapshot(dt);
      return;
    }

    // 2. Reactive self-repair / power-recovery tasks execute before primary actions
    if (this.reactiveQueue.length > 0) {
      this.stepReactiveTask(this.reactiveQueue[0]);
      this.maybeEmitThrottledSnapshot(dt);
      return;
    }

    // 3. Otherwise step the primary tutorial action
    const action = this.getCurrentAction();
    if (!action) {
      this.finishTutorial();
      return;
    }

    if (action.kind === 'collect_ufo') {
      this.stepCollectUfoAction(action.label);
    } else if (action.kind === 'adopt_existing') {
      this.setDetail(action.label);
      this.advanceToNextAction();
    } else if (action.kind === 'hand_mine') {
      this.stepExplicitHandMine(action.resource, action.tile, action.amount, action.label);
    } else if (action.kind === 'place_machine') {
      this.stepPlaceMachineAction(action);
    } else if (action.kind === 'drag_belt_line') {
      this.stepBeltDragAction(action);
    } else if (action.kind === 'copy_paste_module') {
      this.stepCopyPasteModuleAction(action);
    } else if (action.kind === 'fuel_generator') {
      this.stepFuelGeneratorAction(action.gx, action.gz, action.amount, action.label);
    } else if (action.kind === 'verify_output') {
      this.stepVerifyOutputAction(action.standTile, scaledDt);
    }

    this.maybeEmitThrottledSnapshot(dt);
  }

  private resetCopyPasteState(): void {
    if (this.copyPasteActionRef !== null || this.copyPasteStage !== 'idle') {
      this.engine.previewSelectedKeys.clear();
      this.engine.clearBlueprintAnchor();
      if (this.copyPasteOwnsClipboard) {
        this.engine.clearClipboard();
      }
    }
    this.copyPasteActionRef = null;
    this.copyPasteStage = 'idle';
    this.copyPasteStampIndex = 0;
    this.copyPasteBaseAnchorGx = 0;
    this.copyPasteBaseAnchorGz = 0;
    this.copyPasteOwnsClipboard = false;
  }

  private resetInternalState(): void {
    this.plan = null;
    this.beltOrangeCleaner.reset();
    this.blockedReason = null;
    this.phaseIndex = 0;
    this.actionIndex = 0;
    this.totalActionCount = 1;
    this.completedActionCount = 0;
    this.actionDetail = '';
    this.actionThought = '';
    this.targetBeacon = null;
    this.subGoal = null;
    this.reactiveQueue = [];
    this.repairAttemptsByTile.clear();
    this.extraGeneratorsBuilt = 0;
    this.lowPowerSec = 0;
    this.powerCheckCooldownSec = 0;
    this.beltDragSession = null;
    this.beltDragStepIndex = 0;
    this.activeBeltActionRef = null;
    this.activeBeltPath = [];
    this.activeBeltTunnels = [];
    this.activeTunnelByTile.clear();
    this.resetCopyPasteState();
    this.streamingBeltPocketBaseline = null;
    this.streamingBeltCraftedExpected = 0;
    this.streamingBeltCraftedCredited = 0;
    this.handMineRemaining = 0;
    this.actionCooldownSec = 0;
    this.readHoldSec = 0;
    this.verifyElapsedSec = 0;
    this.snapshotEmitTimerSec = 0;
    this.snapshotDirty = false;
    this.currentActionHistoryStart = 0;
    this.undoSteps = [];
    this.hasWalkTarget = false;
    this.walkWaypoints = [];
    this.walkWaypointIndex = 0;
    this.walkGoalGx = Number.NaN;
    this.walkGoalGz = Number.NaN;
    this.settledBuildGoalGx = Number.NaN;
    this.settledBuildGoalGz = Number.NaN;
    this.walkPathTopoRev = -1;
    this.stuckCheckTimerSec = 0;
    this.lastStuckCheckX = 0;
    this.lastStuckCheckZ = 0;
    this.stuckRetryCount = 0;
    this.bestGoalDistM = Infinity;
    this.machinesCrafted = 0;
    this.machinesFromUfo = 0;
    this.machinesPlaced = 0;
    this.oreHandMined = 0;
    this.upstreamRepairsCompleted = 0;
    this.dynamicBeltReroutes = 0;
    this.reactivePowerInterventions = 0;
    for (const k of Object.keys(this.acquiredBudget) as CapytorioItemId[]) {
      delete this.acquiredBudget[k];
    }
  }

  private getCurrentAction(): StarterTutorialAction | null {
    if (!this.plan) return null;
    while (this.phaseIndex < this.plan.phases.length) {
      const phase = this.plan.phases[this.phaseIndex];
      if (phase && this.actionIndex < phase.actions.length) {
        return phase.actions[this.actionIndex];
      }
      this.phaseIndex++;
      this.actionIndex = 0;
    }
    return null;
  }

  private advanceToNextAction(): void {
    if (!this.plan) return;
    this.engine.commitHistoryBatch();
    const finishedAction = this.getCurrentAction();
    if (finishedAction) {
      this.undoSteps.push({
        phaseIndex: this.phaseIndex,
        actionIndex: this.actionIndex,
        completedActionCount: this.completedActionCount,
        machinesPlaced: this.machinesPlaced,
        actionLabel: finishedAction.label,
        historyCountBefore: Math.min(this.currentActionHistoryStart, this.engine.getUndoCount()),
      });
    }

    this.completedActionCount++;
    this.subGoal = null;
    this.beltDragSession = null;
    this.beltDragStepIndex = 0;
    this.activeBeltActionRef = null;
    this.activeBeltPath = [];
    this.activeBeltTunnels = [];
    this.activeTunnelByTile.clear();
    this.resetCopyPasteState();
    this.handMineRemaining = 0;
    this.settledBuildGoalGx = Number.NaN;
    this.settledBuildGoalGz = Number.NaN;

    let enteredNewPhase = false;
    const curPhase = this.plan.phases[this.phaseIndex];
    if (curPhase && this.actionIndex + 1 < curPhase.actions.length) {
      this.actionIndex++;
    } else if (this.phaseIndex + 1 < this.plan.phases.length) {
      this.phaseIndex++;
      this.actionIndex = 0;
      enteredNewPhase = true;
      const nextPhase = this.plan.phases[this.phaseIndex];
      this.host.onPhaseAdvanced?.(this.phaseIndex, nextPhase.title);
    } else {
      this.finishTutorial();
      return;
    }

    this.currentActionHistoryStart = this.engine.getUndoCount();
    const nextAction = this.getCurrentAction();
    if (nextAction) {
      this.actionDetail = nextAction.label;
      this.actionThought =
        nextAction.thought ??
        this.plan.phases[this.phaseIndex]?.summary ??
        this.actionThought;
      const isComplex =
        nextAction.kind === 'drag_belt_line' ||
        nextAction.kind === 'copy_paste_module' ||
        nextAction.kind === 'fuel_generator' ||
        (nextAction.kind === 'place_machine' &&
          (isComplexTutorialMachineType(nextAction.machineType) ||
            (nextAction.toolId !== undefined && isComplexTutorialMachineType(nextAction.toolId))));
      if (enteredNewPhase) {
        this.readHoldSec = computeTutorialReadingHoldSec('new_phase', this.speed);
      } else if (isComplex) {
        this.readHoldSec = computeTutorialReadingHoldSec('complex_step', this.speed);
      }
    }
    this.emitSnapshotNow();
  }

  private finishTutorial(customDetail?: string): void {
    this.engine.commitHistoryBatch();
    this.setStatus('completed');
    this.hasWalkTarget = false;
    this.targetBeacon = null;
    this.actionDetail =
      customDetail ??
      'Starter factory active — collect Iron gear wheels, Transport belts, Inserters & Stone bricks from Iron chests anytime.';
    this.actionThought =
      'Your Starter Factory is self-running! Walk over to any Iron chest to grab Gears, Belts, Inserters, or Bricks, or try extending the Gear row and building a Coal Power Plant next.';
    this.host.setSelectedTool?.('inspect');
    this.emitSnapshotNow();
    this.host.onCompleted?.(this.getSnapshot());
  }

  private clearWalkPath(): void {
    this.walkWaypoints = [];
    this.losMemoPath = null;
    this.walkWaypointIndex = 0;
    this.walkGoalGx = Number.NaN;
    this.walkGoalGz = Number.NaN;
    this.stuckCheckTimerSec = 0;
    this.stuckRetryCount = 0;
    this.bestGoalDistM = Infinity;
    this.stuckDetourTimerSec = 0;
  }

  private readonly upcomingSolidKeysScratch = new Set<string>();
  private upcomingSolidCachePlan: unknown = null;
  private upcomingSolidCachePhase: number = -1;
  private upcomingSolidCacheAction: number = -1;
  private readonly startFloatScratch = { x: 0, z: 0 };
  private readonly buildFootprintScratch: TutorialBuildFootprint = {
    gx: 0,
    gz: 0,
    w: 1,
    h: 1,
    isSolid: true,
  };

  private getUpcomingSolidKeys(): ReadonlySet<string> {
    if (
      this.upcomingSolidCachePlan === this.plan &&
      this.upcomingSolidCachePhase === this.phaseIndex &&
      this.upcomingSolidCacheAction === this.actionIndex
    ) {
      return this.upcomingSolidKeysScratch;
    }
    this.upcomingSolidCachePlan = this.plan;
    this.upcomingSolidCachePhase = this.phaseIndex;
    this.upcomingSolidCacheAction = this.actionIndex;
    const phase = this.plan?.phases[this.phaseIndex];
    if (!phase) {
      this.upcomingSolidKeysScratch.clear();
      return this.upcomingSolidKeysScratch;
    }
    return collectUpcomingPlannedSolidKeys(
      phase.actions,
      this.actionIndex + 1,
      this.upcomingSolidKeysScratch
    );
  }

  private setWalkGoalToGrid(
    gx: number,
    gz: number,
    arriveRadius: number,
    beaconKind: StarterTutorialBeaconKind,
    skipSettleBeat: boolean = false,
    buildFootprint?: TutorialBuildFootprint | null
  ): boolean {
    const fpGx = buildFootprint ? buildFootprint.gx : gx;
    const fpGz = buildFootprint ? buildFootprint.gz : gz;
    const fpW = buildFootprint ? buildFootprint.w : 1;
    const fpH = buildFootprint ? buildFootprint.h : 1;
    // Measure arrival against the exact floating footprint center (matching findSafeTutorialStandTile
    // and CapytorioCoalPowerTutorialRunner) so even-sized 2x2/4x4 footprints cannot pick a stand tile
    // slightly outside arriveRadius of a floored integer anchor.
    const fpCenterGx = buildFootprint ? fpGx + (fpW - 1) * 0.5 : gx;
    const fpCenterGz = buildFootprint ? fpGz + (fpH - 1) * 0.5 : gz;
    const goalLx = gridToLocalX(fpCenterGx);
    const goalLz = gridToLocalZ(fpCenterGz);
    this.targetBeacon = { gx, gz, kind: beaconKind };
    const floatGx = this.heroPosScratch.x / CAPYTORIO_TILE_SIZE;
    const floatGz = this.heroPosScratch.z / CAPYTORIO_TILE_SIZE;
    const isSolidBuild = buildFootprint ? buildFootprint.isSolid !== false : false;
    const upcomingSolid = buildFootprint ? this.getUpcomingSolidKeys() : undefined;
    const inCurrentFootprint =
      buildFootprint != null &&
      isSolidBuild &&
      isHeroInFootprintOrPlannedSolid(floatGx, floatGz, fpGx, fpGz, fpW, fpH, 0.55);
    const inUpcomingSolid =
      !inCurrentFootprint &&
      buildFootprint != null &&
      isSolidBuild &&
      upcomingSolid != null &&
      upcomingSolid.size > 0 &&
      isHeroInFootprintOrPlannedSolid(
        floatGx,
        floatGz,
        fpGx,
        fpGz,
        fpW,
        fpH,
        0.55,
        upcomingSolid
      );

    const sameBuildTarget = this.walkGoalGx === gx && this.walkGoalGz === gz;
    const atChosenStand =
      sameBuildTarget &&
      this.walkWaypoints.length > 0 &&
      Math.hypot(
        floatGx - this.walkWaypoints[this.walkWaypoints.length - 1].gx,
        floatGz - this.walkWaypoints[this.walkWaypoints.length - 1].gz
      ) <= 0.85;

    const directDist = Math.hypot(goalLx - this.heroPosScratch.x, goalLz - this.heroPosScratch.z);
    if (!sameBuildTarget) {
      this.bestGoalDistM = directDist;
      this.stuckRetryCount = 0;
    }
    if (directDist <= arriveRadius && !inCurrentFootprint && (!inUpcomingSolid || atChosenStand)) {
      const wasWalking = this.hasWalkTarget;
      this.hasWalkTarget = false;
      this.clearWalkPath();
      if (
        wasWalking &&
        !skipSettleBeat &&
        beaconKind === 'build' &&
        this.speed < 4 &&
        (this.settledBuildGoalGx !== gx || this.settledBuildGoalGz !== gz)
      ) {
        // Brief one-shot aim-and-settle beat upon arriving at a new build spot so placements feel deliberate
        this.settledBuildGoalGx = gx;
        this.settledBuildGoalGz = gz;
        this.actionCooldownSec = Math.max(this.actionCooldownSec, 0.16);
      }
      return true;
    }

    // If executing an active stuck-escape detour, commit to reaching the clear escape tile
    // before replanning so the sidestep isn't overwritten on the very next frame.
    if (this.stuckDetourTimerSec > 0) {
      const detourDist = Math.hypot(
        this.stuckDetourX - this.heroPosScratch.x,
        this.stuckDetourZ - this.heroPosScratch.z
      );
      this.stuckDetourTimerSec -= this.currentTickDt;
      if (detourDist > 0.85 && this.stuckDetourTimerSec > 0) {
        this.walkTargetScratch.localX = this.stuckDetourX;
        this.walkTargetScratch.localZ = this.stuckDetourZ;
        this.walkTargetScratch.arriveRadius = 0.75;
        this.hasWalkTarget = true;
        return false;
      }
      this.stuckDetourTimerSec = 0;
      this.walkPathTopoRev = -1;
      this.stuckCheckTimerSec = 0;
      this.lastStuckCheckX = this.heroPosScratch.x;
      this.lastStuckCheckZ = this.heroPosScratch.z;
    }

    const startGx = Math.round(floatGx);
    const startGz = Math.round(floatGz);

    const needsReplan =
      !sameBuildTarget ||
      this.walkPathTopoRev !== this.engine.topologyRevision ||
      this.walkWaypointIndex >= this.walkWaypoints.length;

    if (needsReplan) {
      // Choose a safe exterior stand tile strictly within arriveRadius outside current & upcoming solid footprints
      const reachTiles = Math.max(2.2, arriveRadius / CAPYTORIO_TILE_SIZE);
      const safeStand =
        buildFootprint != null
          ? findSafeTutorialStandTile(
              this.engine,
              fpGx,
              fpGz,
              fpW,
              fpH,
              floatGx,
              floatGz,
              reachTiles,
              upcomingSolid,
              isSolidBuild
            )
          : null;
      const navGoalGx = safeStand ? safeStand.gx : gx;
      const navGoalGz = safeStand ? safeStand.gz : gz;

      if (
        directDist <= arriveRadius &&
        !inCurrentFootprint &&
        safeStand != null &&
        Math.hypot(floatGx - safeStand.gx, floatGz - safeStand.gz) <= 0.85
      ) {
        this.hasWalkTarget = false;
        this.clearWalkPath();
        return true;
      }

      const arriveTiles = safeStand
        ? 0
        : Math.max(1, Math.floor((arriveRadius * 0.75) / CAPYTORIO_TILE_SIZE));
      this.startFloatScratch.x = floatGx;
      this.startFloatScratch.z = floatGz;
      this.walkWaypoints = routeWalkableHeroPath(
        this.engine,
        { gx: startGx, gz: startGz },
        { gx: navGoalGx, gz: navGoalGz },
        arriveTiles,
        6500,
        this.startFloatScratch
      );
      this.walkWaypointIndex = 0;
      this.walkGoalGx = gx;
      this.walkGoalGz = gz;
      this.walkPathTopoRev = this.engine.topologyRevision;
      this.stuckCheckTimerSec = 0;
      this.lastStuckCheckX = this.heroPosScratch.x;
      this.lastStuckCheckZ = this.heroPosScratch.z;
    }

    // Advance past reached waypoints and smoothly look ahead to the farthest visible waypoint
    while (this.walkWaypointIndex < this.walkWaypoints.length - 1) {
      const wp = this.walkWaypoints[this.walkWaypointIndex];
      const wpDist = Math.hypot(
        gridToLocalX(wp.gx) - this.heroPosScratch.x,
        gridToLocalZ(wp.gz) - this.heroPosScratch.z
      );
      if (wpDist <= 1.25) {
        this.walkWaypointIndex++;
      } else {
        break;
      }
    }
    if (this.walkWaypointIndex < this.walkWaypoints.length - 1) {
      const topoRev = this.engine.topologyRevision;
      if (
        startGx !== this.losMemoGx ||
        startGz !== this.losMemoGz ||
        this.walkWaypointIndex !== this.losMemoIdx ||
        this.walkWaypoints !== this.losMemoPath ||
        topoRev !== this.losMemoTopoRev
      ) {
        for (let j = this.walkWaypoints.length - 1; j > this.walkWaypointIndex; j--) {
          const cand = this.walkWaypoints[j];
          if (hasClearHeroLineOfSight(this.engine, floatGx, floatGz, cand.gx, cand.gz, 0.44)) {
            this.walkWaypointIndex = j;
            break;
          }
        }
        this.losMemoGx = startGx;
        this.losMemoGz = startGz;
        this.losMemoIdx = this.walkWaypointIndex;
        this.losMemoPath = this.walkWaypoints;
        this.losMemoTopoRev = topoRev;
      }
    }

    this.stuckCheckTimerSec += this.currentTickDt;
    if (this.stuckCheckTimerSec >= 0.25) {
      const moved = Math.hypot(
        this.heroPosScratch.x - this.lastStuckCheckX,
        this.heroPosScratch.z - this.lastStuckCheckZ
      );
      this.lastStuckCheckX = this.heroPosScratch.x;
      this.lastStuckCheckZ = this.heroPosScratch.z;
      this.stuckCheckTimerSec = 0;
      if (moved < 0.16) {
        this.stuckRetryCount++;
        if (this.stuckRetryCount >= 2 && directDist <= arriveRadius + 3.5 && !inCurrentFootprint) {
          this.hasWalkTarget = false;
          this.clearWalkPath();
          return true;
        }
        const activeWp = this.walkWaypoints[this.walkWaypointIndex];
        const targetLx = activeWp ? gridToLocalX(activeWp.gx) : goalLx;
        const targetLz = activeWp ? gridToLocalZ(activeWp.gz) : goalLz;
        const dx = targetLx - this.heroPosScratch.x;
        const dz = targetLz - this.heroPosScratch.z;
        const len = Math.max(0.001, Math.hypot(dx, dz));
        const sideSign = this.stuckRetryCount % 2 === 0 ? 1 : -1;
        // Prefer a verified dry, non-solid escape tile perpendicular to the blocked direction
        const perpDx = (-dz / len) * sideSign;
        const perpDz = (dx / len) * sideSign;
        const escapeTile = findNearestWalkableHeroTile(
          this.engine,
          startGx,
          startGz,
          perpDx,
          perpDz,
          Math.min(5, 2 + this.stuckRetryCount)
        );
        if (escapeTile) {
          this.stuckDetourX = gridToLocalX(escapeTile.gx);
          this.stuckDetourZ = gridToLocalZ(escapeTile.gz);
        } else {
          this.stuckDetourX = this.heroPosScratch.x + perpDx * 2.8;
          this.stuckDetourZ = this.heroPosScratch.z + perpDz * 2.8;
        }
        this.stuckDetourTimerSec = 0.35;
        this.walkTargetScratch.localX = this.stuckDetourX;
        this.walkTargetScratch.localZ = this.stuckDetourZ;
        this.walkTargetScratch.arriveRadius = 0.75;
        this.walkTargetScratch.remainingMeters = Math.hypot(
          this.stuckDetourX - this.heroPosScratch.x,
          this.stuckDetourZ - this.heroPosScratch.z
        );
        this.hasWalkTarget = true;
        return false;
      } else if (directDist + 0.5 < this.bestGoalDistM) {
        this.bestGoalDistM = directDist;
        this.stuckRetryCount = 0;
      }
    }

    const activeWp = this.walkWaypoints[this.walkWaypointIndex];
    const isFinalWp = this.walkWaypointIndex >= this.walkWaypoints.length - 1;
    const nextX = activeWp ? gridToLocalX(activeWp.gx) : goalLx;
    const nextZ = activeWp ? gridToLocalZ(activeWp.gz) : goalLz;
    let rem = Math.hypot(nextX - this.heroPosScratch.x, nextZ - this.heroPosScratch.z);
    if (activeWp) {
      let prevX = nextX;
      let prevZ = nextZ;
      for (let i = this.walkWaypointIndex + 1; i < this.walkWaypoints.length; i++) {
        const w = this.walkWaypoints[i];
        const wx = gridToLocalX(w.gx);
        const wz = gridToLocalZ(w.gz);
        rem += Math.hypot(wx - prevX, wz - prevZ);
        prevX = wx;
        prevZ = wz;
      }
    }
    this.walkTargetScratch.localX = nextX;
    this.walkTargetScratch.localZ = nextZ;
    this.walkTargetScratch.arriveRadius = isFinalWp ? arriveRadius : 1.1;
    this.walkTargetScratch.remainingMeters = rem;
    this.hasWalkTarget = true;
    return false;
  }

  private setDetail(detail: string, thought?: string): void {
    if (this.actionDetail !== detail) {
      this.actionDetail = detail;
      this.snapshotDirty = true;
    }
    if (thought !== undefined && this.actionThought !== thought) {
      this.actionThought = thought;
      this.snapshotDirty = true;
    }
  }

  /**
   * Computes the next planned build / belt-drag / repair site so the Capybara keeps walking
   * toward its work site while pocket-crafting completes in the background!
   */
  private getNextPlannedWalkGoal(): { gx: number; gz: number; radius: number } | null {
    if (this.reactiveQueue.length > 0) {
      const task = this.reactiveQueue[0];
      if (task.kind === 'repair_machine') {
        const isLarge =
          task.build.machineType === 'drill' ||
          task.build.machineType === 'furnace' ||
          task.build.machineType === 'assembler' ||
          task.build.machineType === 'generator';
        return {
          gx: isLarge ? task.build.gx + 1 : task.build.gx,
          gz: isLarge ? task.build.gz + 1 : task.build.gz,
          radius: 6.0,
        };
      }
      return { gx: task.gx + 1, gz: task.gz + 1, radius: 5.5 };
    }

    const action = this.getCurrentAction();
    if (!action) return null;
    if (action.kind === 'place_machine') {
      const isLarge =
        action.machineType === 'drill' ||
        action.machineType === 'furnace' ||
        action.machineType === 'assembler' ||
        action.machineType === 'generator';
      return {
        gx: isLarge ? action.gx + 1 : action.gx,
        gz: isLarge ? action.gz + 1 : action.gz,
        radius: 6.0,
      };
    }
    if (action.kind === 'drag_belt_line') {
      const path =
        this.activeBeltActionRef === action && this.activeBeltPath.length > 0
          ? this.activeBeltPath
          : action.path;
      const idx = Math.min(this.beltDragStepIndex, Math.max(0, path.length - 1));
      const pt = path[idx];
      if (pt) return { gx: pt.gx, gz: pt.gz, radius: 7.0 };
    }
    if (action.kind === 'fuel_generator') {
      return { gx: action.gx + 1, gz: action.gz + 1, radius: 5.5 };
    }
    if (action.kind === 'hand_mine') {
      return { gx: action.tile.gx, gz: action.tile.gz, radius: 4.2 };
    }
    if (action.kind === 'collect_ufo') {
      return { gx: CAPYTORIO_LANDING_PAD_GX, gz: CAPYTORIO_LANDING_PAD_GZ + 2, radius: 4.5 };
    }
    return null;
  }

  /**
   * Collects all starter supplies from the UFO Landing Pad and credits any salvaged placeable
   * buildings (such as 16× Electric furnace) into `acquiredBudget` and `machinesFromUfo`.
   */
  private collectLandingPadAndCreditSalvage(): void {
    const beforePlaceables: Partial<Record<CapytorioItemId, number>> = {};
    for (const itemId of Object.keys(CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE)) {
      const qty = this.engine.getPocketItemCount(itemId);
      if (qty > 0) beforePlaceables[itemId] = qty;
    }
    this.engine.takeLandingPadItemsToPocket();
    for (const itemId of Object.keys(CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE)) {
      const after = this.engine.getPocketItemCount(itemId);
      const delta = Math.max(0, after - (beforePlaceables[itemId] ?? 0));
      if (delta > 0) {
        this.acquiredBudget[itemId] = (this.acquiredBudget[itemId] ?? 0) + delta;
        this.machinesFromUfo += delta;
      }
    }
  }

  /**
   * Tutorials always execute in scoped Free Build Mode and never rely on UFO starter items.
   */
  private stepCollectUfoAction(_label: string): void {
    this.setDetail('Tutorial Free Build Mode — skipping UFO salvage');
    this.advanceToNextAction();
  }

  private stepExplicitHandMine(
    _resource: StarterResourceType,
    _tile: GridCoord,
    _amount: number,
    _label: string
  ): void {
    this.advanceToNextAction();
  }

  /**
   * Reactive power grid monitor: continuously watches `engine.powerEfficiency < 0.85` and
   * prioritizes refueling an unlit Steam engine or recovering grid supply if demand exceeds supply.
   */
  private monitorPowerSatisfaction(scaledDt: number): void {
    if (!this.plan) return;
    // Wait until UFO salvage is collected (Phase 1 Action 0) before attempting power builds
    if (this.phaseIndex === 0 && this.actionIndex === 0) return;

    if (this.powerCheckCooldownSec > 0) {
      this.powerCheckCooldownSec = Math.max(0, this.powerCheckCooldownSec - scaledDt);
      return;
    }

    if (this.engine.powerEfficiency >= 0.85) {
      this.lowPowerSec = 0;
      return;
    }

    this.lowPowerSec += scaledDt;
    if (this.lowPowerSec < 0.6) return;
    if (this.reactiveQueue.length > 0) return;

    this.trySchedulePowerRecovery(false);
  }

  private trySchedulePowerRecovery(forceImmediate: boolean): boolean {
    if (!this.plan) return false;
    if (!forceImmediate && this.reactiveQueue.length > 0) return false;

    // Tutorial runs entirely on the UFO Landing Pad's 40 MW fuel-free starter power core
    // and intentionally skips building coal miners or steam engines.
    this.lowPowerSec = 0;
    this.powerCheckCooldownSec = 8.0;
    return false;
  }

  private findOpenExtraGeneratorSpot(): GridCoord | null {
    if (!this.plan) return null;
    const anchor = this.plan.coalGeneratorTile;
    for (let r = 3; r <= 18; r++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
          const gx = anchor.gx + dx;
          const gz = anchor.gz + dz;
          let ok = true;
          for (let ox = 0; ox < 3 && ok; ox++) {
            for (let oz = 0; oz < 3 && ok; oz++) {
              const tx = gx + ox;
              const tz = gz + oz;
              if (
                Math.abs(tx - CAPYTORIO_LANDING_PAD_GX) <= 2 &&
                Math.abs(tz - CAPYTORIO_LANDING_PAD_GZ) <= 2
              ) {
                ok = false;
                break;
              }
              if (isCapytorioWaterTerrain(sampleCapytorioTerrain(tx, tz))) {
                ok = false;
                break;
              }
              if (this.engine.getMachineAt(tx, tz)) {
                ok = false;
                break;
              }
            }
          }
          if (ok) return { gx, gz };
        }
      }
    }
    return null;
  }

  /**
   * Diagnoses the upstream smelting/belt/inserter chain when an Iron chest stalls empty (`>= 10s`),
   * scheduling targeted self-repair of missing/broken links (drills, electric furnaces, belts/underground belts,
   * splitter, chest inserter, or chest) or power recovery before falling back to smelting.
   */
  private diagnoseAndRepairUpstream(item: 'iron_plate' | 'copper_plate'): boolean {
    if (!this.plan) return false;

    // 1. Check grid power first
    if (this.engine.powerEfficiency < 0.85 && this.trySchedulePowerRecovery(true)) {
      return true;
    }

    const builds =
      item === 'iron_plate' ? this.plan.upstreamIronBuilds : this.plan.upstreamCopperBuilds;

    // 2. Verify every upstream machine (Drills, Electric furnaces, Splitter, Chest Inserter, Iron chest)
    for (let i = 0; i < builds.length; i++) {
      const b = builds[i];
      const existing = this.engine.getMachineAt(b.gx, b.gz);
      if (
        !existing ||
        existing.type !== b.machineType ||
        existing.gx !== b.gx ||
        existing.gz !== b.gz
      ) {
        const k = `m:${b.machineType}:${b.gx},${b.gz}`;
        const attempts = this.repairAttemptsByTile.get(k) ?? 0;
        if (attempts >= 3) continue;
        // Never attempt a repair if another unrelated obstacle occupies the footprint
        if (existing) continue;
        this.repairAttemptsByTile.set(k, attempts + 1);
        this.reactiveQueue.unshift({
          kind: 'repair_machine',
          build: b,
          reason: `Upstream self-repair · replacing missing ${b.label}`,
          skipChestItem: item,
        });
        return true;
      }
    }

    // 3. Verify every surface belt / underground belt tile on upstream ore & plate belt lines
    const beltLinesToVerify: Array<{
      path: readonly GridCoord[];
      tunnels: readonly PlannedTunnelPair[];
      finalDirOverride?: CapytorioDirection;
    }> = [];
    if (item === 'iron_plate') {
      if (this.plan.ironOreBeltPath.length > 0) {
        beltLinesToVerify.push({
          path: this.plan.ironOreBeltPath,
          tunnels: this.plan.ironOreBeltTunnels,
          finalDirOverride: this.plan.ironSmelterArray?.intakeDir,
        });
      }
      if (this.plan.ironSmelterArray) {
        for (let bi = 0; bi < this.plan.ironSmelterArray.oreBelts.length; bi++) {
          const ob = this.plan.ironSmelterArray.oreBelts[bi];
          beltLinesToVerify.push({
            path: ob.path,
            tunnels: [],
            finalDirOverride: ob.finalDir,
          });
        }
        beltLinesToVerify.push({
          path: this.plan.ironSmelterArray.plateBelt,
          tunnels: this.plan.ironSmelterArray.plateBeltTunnels,
        });
      }
      beltLinesToVerify.push({
        path: this.plan.ironBeltPath,
        tunnels: this.plan.ironBeltTunnels,
      });
    } else {
      if (this.plan.copperOreBeltPath.length > 0) {
        beltLinesToVerify.push({
          path: this.plan.copperOreBeltPath,
          tunnels: this.plan.copperOreBeltTunnels,
          finalDirOverride: this.plan.copperSmelterArray?.intakeDir,
        });
      }
      if (this.plan.copperSmelterArray) {
        for (let bi = 0; bi < this.plan.copperSmelterArray.oreBelts.length; bi++) {
          const ob = this.plan.copperSmelterArray.oreBelts[bi];
          beltLinesToVerify.push({
            path: ob.path,
            tunnels: [],
            finalDirOverride: ob.finalDir,
          });
        }
        beltLinesToVerify.push({
          path: this.plan.copperSmelterArray.plateBelt,
          tunnels: this.plan.copperSmelterArray.plateBeltTunnels,
        });
      }
      beltLinesToVerify.push({
        path: this.plan.copperBeltPath,
        tunnels: this.plan.copperBeltTunnels,
      });
    }

    for (let li = 0; li < beltLinesToVerify.length; li++) {
      const line = beltLinesToVerify[li];
      const beltPath = line.path;
      const tunnels = line.tunnels;
      const tunnelMap = new Map<string, CapytorioDirection>();
      for (let i = 0; i < tunnels.length; i++) {
        tunnelMap.set(tileKey(tunnels[i].entry.gx, tunnels[i].entry.gz), tunnels[i].dir);
        tunnelMap.set(tileKey(tunnels[i].exit.gx, tunnels[i].exit.gz), tunnels[i].dir);
      }

      for (let i = 0; i < beltPath.length; i++) {
        const pt = beltPath[i];
        const existing = this.engine.getMachineAt(pt.gx, pt.gz);
        const tDir = tunnelMap.get(tileKey(pt.gx, pt.gz));
        const expectedType: CapytorioMachineType = tDir !== undefined ? 'tunnel' : 'belt';
        if (!existing || existing.type !== expectedType) {
          if (existing) continue;
          const k = `b:${expectedType}:${pt.gx},${pt.gz}`;
          const attempts = this.repairAttemptsByTile.get(k) ?? 0;
          if (attempts >= 3) continue;
          this.repairAttemptsByTile.set(k, attempts + 1);
          let dir: CapytorioDirection = tDir ?? 1;
          if (tDir === undefined) {
            const next = beltPath[i + 1];
            const prev = beltPath[i - 1];
            if (next && Math.abs(next.gx - pt.gx) + Math.abs(next.gz - pt.gz) === 1) {
              dir = dirBetweenAdjacent(pt, next);
            } else if (line.finalDirOverride !== undefined && i === beltPath.length - 1) {
              dir = line.finalDirOverride;
            } else if (prev && Math.abs(pt.gx - prev.gx) + Math.abs(pt.gz - prev.gz) === 1) {
              dir = dirBetweenAdjacent(prev, pt);
            }
          }
          this.reactiveQueue.unshift({
            kind: 'repair_machine',
            build: {
              kind: 'place_machine',
              label: expectedType === 'tunnel' ? 'Underground belt' : 'Transport belt',
              machineType: expectedType,
              toolId: CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[expectedType],
              gx: pt.gx,
              gz: pt.gz,
              dir,
            },
            reason: `Upstream self-repair · patching broken ${expectedType === 'tunnel' ? 'underground belt' : 'transport belt'} at (${pt.gx}, ${pt.gz})`,
            skipChestItem: item,
          });
          return true;
        }
      }
    }

    return false;
  }

  private stepReactiveTask(task: ReactiveTask): void {
    if (!this.plan) {
      this.reactiveQueue.shift();
      return;
    }

    if (task.kind === 'refuel_generator') {
      const gen = this.engine.getMachineAt(task.gx, task.gz);
      if (!gen || (gen.type !== 'generator' && gen.type !== 'boiler')) {
        this.reactiveQueue.shift();
        return;
      }
      if (gen.fuelTimer > 2.0) {
        this.reactiveQueue.shift();
        return;
      }
      const arrived = this.setWalkGoalToGrid(task.gx + 1, task.gz + 1, 5.5, 'build');
      if (!arrived) {
        this.setDetail(task.reason);
        return;
      }
      this.setDetail(task.reason);
      if (this.actionCooldownSec > 0) return;
      withTutorialFreeBuild(this.engine, () =>
        this.engine.insertPocketFuelToGenerator(task.gx, task.gz, task.amount)
      );
      this.actionCooldownSec = 0.25;
      this.reactiveQueue.shift();
      this.snapshotDirty = true;
      return;
    }

    // `repair_machine` task
    const b = task.build;
    const toolId = resolveTutorialToolId(b.machineType, b.toolId);
    const existing = this.engine.getMachineAt(b.gx, b.gz);
    const existingToolId = existing
      ? (existing.variantItemId ?? CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[existing.type])
      : null;
    if (
      existing &&
      existing.type === b.machineType &&
      existingToolId === toolId &&
      existing.gx === b.gx &&
      existing.gz === b.gz
    ) {
      this.reactiveQueue.shift();
      return;
    }
    if (existing) {
      // Occupied by something else; drop this repair cleanly so we don't spin
      this.reactiveQueue.shift();
      return;
    }

    if (!this.ensureAcquiredBuildingBudget(toolId, 1, task.skipChestItem)) {
      return;
    }

    const { width: bw, height: bh } = getCapytorioFootprint(b.machineType, toolId, b.dir);
    const arrived = this.setWalkGoalToGrid(
      b.gx + Math.floor((bw - 1) * 0.5),
      b.gz + Math.floor((bh - 1) * 0.5),
      6.2,
      'build'
    );
    if (!arrived) {
      this.setDetail(task.reason);
      return;
    }

    this.setDetail(task.reason);
    if (this.actionCooldownSec > 0) return;

    this.engine.selectedDir = b.dir;
    const res = withTutorialFreeBuild(this.engine, () =>
      this.engine.placeMachine(toolId, b.gx, b.gz, b.dir, b.recipeId)
    );
    if (res.ok) {
      if (b.chestSlotLimit !== undefined && b.machineType === 'chest') {
        this.engine.setChestSlotLimitAt(b.gx, b.gz, b.chestSlotLimit);
      }
      this.acquiredBudget[toolId] = Math.max(0, (this.acquiredBudget[toolId] ?? 1) - 1);
      this.machinesPlaced++;
      this.upstreamRepairsCompleted++;
      this.host.onMachinePlaced?.(b.gx, b.gz, b.machineType);
      this.actionCooldownSec = 0.3;
    }
    this.reactiveQueue.shift();
    this.snapshotDirty = true;
  }

  /**
   * Counts all remaining unbuilt machines of `machineType` (filtered by exact `toolId` variant
   * so iron chests and each electric pole tier are counted independently) in the active phase
   * so the runner can pocket-craft them in one clean batch instead of one machine at a time.
   */
  private countRemainingMachineInPhase(
    machineType: CapytorioMachineType,
    toolId?: CapytorioItemId
  ): number {
    if (!this.plan) return 1;
    const phase = this.plan.phases[this.phaseIndex];
    if (!phase) return 1;

    if (!this.getActiveSupplyChestFor('iron_plate') && !this.isOrePipelineConnected('iron_ore')) {
      return 1;
    }
    const targetToolId = resolveTutorialToolId(machineType, toolId);
    const stopAfterIronChest = !this.getActiveSupplyChestFor('iron_plate');
    let total = 0;
    for (let ai = this.actionIndex; ai < phase.actions.length; ai++) {
      const act = phase.actions[ai];
      if (
        act.kind === 'place_machine' &&
        act.machineType === machineType &&
        resolveTutorialToolId(act.machineType, act.toolId) === targetToolId
      ) {
        const existing = this.engine.getMachineAt(act.gx, act.gz);
        const existingToolId = existing
          ? (existing.variantItemId ?? CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[existing.type])
          : null;
        if (
          !existing ||
          existing.type !== act.machineType ||
          existingToolId !== targetToolId ||
          existing.gx !== act.gx ||
          existing.gz !== act.gz
        ) {
          total++;
        }
      } else if (act.kind === 'drag_belt_line') {
        const path =
          ai === this.actionIndex && this.activeBeltActionRef === act && this.activeBeltPath.length > 0
            ? this.activeBeltPath
            : act.path;
        const tunnels =
          ai === this.actionIndex && this.activeBeltActionRef === act
            ? this.activeBeltTunnels
            : (act.tunnels ?? []);
        const tSet = new Set<string>();
        for (let ti = 0; ti < tunnels.length; ti++) {
          tSet.add(tileKey(tunnels[ti].entry.gx, tunnels[ti].entry.gz));
          tSet.add(tileKey(tunnels[ti].exit.gx, tunnels[ti].exit.gz));
        }
        const startIdx = ai === this.actionIndex ? this.beltDragStepIndex : 0;
        for (let bi = startIdx; bi < path.length; bi++) {
          const pt = path[bi];
          const isTun = tSet.has(tileKey(pt.gx, pt.gz));
          if (machineType === 'tunnel' && isTun) {
            const existing = this.engine.getMachineAt(pt.gx, pt.gz);
            if (!existing || existing.type !== 'tunnel') total++;
          } else if (machineType === 'belt' && !isTun) {
            const existing = this.engine.getMachineAt(pt.gx, pt.gz);
            if (!existing || existing.type !== 'belt') total++;
          }
        }
      }
      if (
        stopAfterIronChest &&
        act.kind === 'place_machine' &&
        act.machineType === 'chest' &&
        act.gx === this.plan.supplyChests.ironPlate.gx &&
        act.gz === this.plan.supplyChests.ironPlate.gz
      ) {
        break;
      }
    }
    return Math.max(1, total);
  }

  /**
   * Computes the total raw materials (`iron_plate`, `copper_plate`, `stone`) required to
   * pocket-craft ALL remaining unbuilt machines (including belts & underground belts) in the current phase,
   * so the Capybara stocks up once per phase from Iron chests instead of ping-ponging!
   */
  private computeRemainingPhaseMaterialNeeds(): RawMaterialRequirement {
    const totalReq: RawMaterialRequirement = { iron_plate: 0, copper_plate: 0, stone: 0, wood: 0 };
    if (!this.plan) return totalReq;
    const phase = this.plan.phases[this.phaseIndex];
    if (!phase) return totalReq;

    const ironChestOnline = Boolean(this.getActiveSupplyChestFor('iron_plate'));
    if (!ironChestOnline && !this.isOrePipelineConnected('iron_ore')) {
      return totalReq;
    }

    const neededByTool: Partial<Record<CapytorioItemId, number>> = {};
    for (let ai = this.actionIndex; ai < phase.actions.length; ai++) {
      const act = phase.actions[ai];
      if (act.kind === 'place_machine') {
        const tId = resolveTutorialToolId(act.machineType, act.toolId);
        const existing = this.engine.getMachineAt(act.gx, act.gz);
        const existingToolId = existing
          ? (existing.variantItemId ?? CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[existing.type])
          : null;
        if (
          !existing ||
          existing.type !== act.machineType ||
          existingToolId !== tId ||
          existing.gx !== act.gx ||
          existing.gz !== act.gz
        ) {
          neededByTool[tId] = (neededByTool[tId] ?? 0) + 1;
        }
      } else if (act.kind === 'drag_belt_line') {
        const path =
          ai === this.actionIndex && this.activeBeltActionRef === act && this.activeBeltPath.length > 0
            ? this.activeBeltPath
            : act.path;
        const tunnels =
          ai === this.actionIndex && this.activeBeltActionRef === act
            ? this.activeBeltTunnels
            : (act.tunnels ?? []);
        const tSet = new Set<string>();
        for (let ti = 0; ti < tunnels.length; ti++) {
          tSet.add(tileKey(tunnels[ti].entry.gx, tunnels[ti].entry.gz));
          tSet.add(tileKey(tunnels[ti].exit.gx, tunnels[ti].exit.gz));
        }
        const startIdx = ai === this.actionIndex ? this.beltDragStepIndex : 0;
        let missingBelts = 0;
        let missingTunnels = 0;
        for (let bi = startIdx; bi < path.length; bi++) {
          const pt = path[bi];
          const isTun = tSet.has(tileKey(pt.gx, pt.gz));
          const existing = this.engine.getMachineAt(pt.gx, pt.gz);
          if (isTun) {
            if (!existing || existing.type !== 'tunnel') missingTunnels++;
          } else if (!existing || existing.type !== 'belt') {
            missingBelts++;
          }
        }
        if (missingBelts > 0) {
          neededByTool.transport_belt = (neededByTool.transport_belt ?? 0) + missingBelts;
        }
        if (missingTunnels > 0) {
          neededByTool.underground_belt = (neededByTool.underground_belt ?? 0) + missingTunnels;
        }
      }
      if (
        !ironChestOnline &&
        act.kind === 'place_machine' &&
        act.machineType === 'chest' &&
        act.gx === this.plan.supplyChests.ironPlate.gx &&
        act.gz === this.plan.supplyChests.ironPlate.gz
      ) {
        break;
      }
    }

    for (const [toolId, rawCount] of Object.entries(neededByTool) as Array<
      [CapytorioItemId, number]
    >) {
      const unacquired = Math.max(0, rawCount - (this.acquiredBudget[toolId] ?? 0));
      if (unacquired <= 0) continue;
      if (!this.engine.isRecipeUnlocked(toolId)) continue;
      const req = computeRawMaterialsForItem(toolId, unacquired);
      totalReq.iron_plate += req.iron_plate;
      totalReq.copper_plate += req.copper_plate;
      totalReq.stone += req.stone;
      totalReq.wood += req.wood;
    }

    return totalReq;
  }

  private findNearestTreeTile(originGx: number, originGz: number, maxRadius: number = 80): GridCoord | null {
    if (this.engine.hasTreeAt(originGx, originGz)) {
      return { gx: originGx, gz: originGz };
    }
    for (let r = 1; r <= maxRadius; r++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
          const gx = originGx + dx;
          const gz = originGz + dz;
          if (this.engine.hasTreeAt(gx, gz)) {
            return { gx, gz };
          }
        }
      }
    }
    return null;
  }

  private findNearbyOreTile(resource: StarterResourceType, origin: GridCoord): GridCoord | null {
    const cur = this.engine.getResourceAt(origin.gx, origin.gz);
    if (cur && cur.resource === resource) return origin;
    for (let r = 1; r <= 12; r++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
          const gx = origin.gx + dx;
          const gz = origin.gz + dz;
          const res = this.engine.getResourceAt(gx, gz);
          if (res && res.resource === resource) {
            return { gx, gz };
          }
        }
      }
    }
    return null;
  }

  private getActiveSupplyChestFor(item: 'iron_plate' | 'copper_plate' | 'stone'): GridCoord | null {
    if (!this.plan) return null;
    const tile =
      item === 'stone'
        ? this.plan.supplyChests.stone
        : item === 'iron_plate'
          ? this.plan.supplyChests.ironPlate
          : this.plan.supplyChests.copperPlate;
    const m = this.engine.getMachineAt(tile.gx, tile.gz);
    if (m && isCapytorioStorageChest(m)) return tile;

    // Also adopt any pre-existing player Storage Chest already stocked with `item`
    for (const pm of this.engine.machines.values()) {
      if (isCapytorioStorageChest(pm) && (pm.outputBuffer[item] ?? 0) > 0) {
        return { gx: pm.gx, gz: pm.gz };
      }
    }
    return null;
  }

  /**
   * Tutorials always execute placements in scoped Free Build Mode (`withTutorialFreeBuild`),
   * so they never wait for UFO salvage, pocket-crafting, or starter items.
   */
  private ensureAcquiredBuildingBudget(
    _toolId: CapytorioItemId,
    _neededQty: number,
    _skipSupplyChestItem?: 'iron_plate' | 'copper_plate'
  ): boolean {
    if (!this.plan) return false;
    return true;
  }

  private _legacyEnsureAcquiredBuildingBudgetUnused(
    toolId: CapytorioItemId,
    neededQty: number,
    skipSupplyChestItem?: 'iron_plate' | 'copper_plate'
  ): boolean {
    if (!this.plan) return false;
    if (this.engine.freeBuildMode) return true;
    let haveBudget = this.acquiredBudget[toolId] ?? 0;
    if (haveBudget >= neededQty) {
      return true;
    }

    // Pre-looted UFO fallback for tech-locked or UFO-stocked buildings (Electric furnace, electric poles & substations):
    // Collect UFO stock or adopt pocket stock first; if Small electric poles still run out on a sprawling seed,
    // fall through seamlessly to harvest Wood from nearby grove trees and pocket-craft extra poles.
    if (!this.engine.isRecipeUnlocked(toolId) || isCapytorioElectricPoleVariant(toolId)) {
      if (this.engine.getLandingPadItemCount(toolId) > 0) {
        this.subGoal = { kind: 'collect_pad' };
        this.setDetail(`Collecting ${getCapytorioItemMeta(toolId).name} from UFO Landing Pad`);
        this.snapshotDirty = true;
        return false;
      }
      const inPocket = this.engine.getPocketItemCount(toolId);
      if (inPocket > haveBudget) {
        const adoptDelta = Math.min(neededQty - haveBudget, inPocket - haveBudget);
        if (adoptDelta > 0) {
          this.acquiredBudget[toolId] = haveBudget + adoptDelta;
          this.machinesFromUfo += adoptDelta;
          haveBudget += adoptDelta;
          this.snapshotDirty = true;
        }
      }
      if (haveBudget >= neededQty) {
        return true;
      }
      if (!this.engine.isRecipeUnlocked(toolId)) {
        this.setStatus('blocked');
        this.blockedReason = `No ${getCapytorioItemMeta(toolId).name} available in pocket or UFO Landing Pad.`;
        this.actionDetail = this.blockedReason;
        this.emitSnapshotNow();
        return false;
      }
    }

    const shortfallUnits = neededQty - haveBudget;
    const rec = RECIPE_BY_ID.get(toolId);
    const resultCount = Math.max(1, rec?.resultCount ?? 1);
    const batchesNeeded = Math.ceil(shortfallUnits / resultCount);
    const itemMeta = getCapytorioItemMeta(toolId);

    // Protect pre-existing player starter building stock (e.g. 24 starter transport_belt) when
    // crafting buildings whose Factorio 2.1.26 recipes consume another placeable building
    // (`splitter` requires 4 transport_belt, `underground_belt` requires 5 transport_belt).
    if (rec) {
      for (let i = 0; i < rec.ingredients.length; i++) {
        const ing = rec.ingredients[i];
        if (CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE[ing.item]) {
          const ingNeeded = ing.count * batchesNeeded;
          if ((this.acquiredBudget[ing.item] ?? 0) < ingNeeded) {
            if (!this.ensureAcquiredBuildingBudget(ing.item, ingNeeded, skipSupplyChestItem)) {
              return false;
            }
          }
        }
      }
    }

    const maxAffBatches = this.engine.getMaxAffordableCraftBatches(toolId, batchesNeeded);

    // 1. If we can already afford the ENTIRE requested batch right now, enqueue craft & keep walking!
    if (maxAffBatches >= batchesNeeded) {
      const pocketBefore = this.engine.getPocketItemCount(toolId);
      const res = this.engine.enqueuePocketCraft(toolId, batchesNeeded);
      if (res.ok && res.queuedBatches > 0) {
        if (rec) {
          for (let i = 0; i < rec.ingredients.length; i++) {
            const ing = rec.ingredients[i];
            if (CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE[ing.item]) {
              const curIngBudget = this.acquiredBudget[ing.item] ?? 0;
              this.acquiredBudget[ing.item] = Math.max(
                0,
                curIngBudget - ing.count * res.queuedBatches
              );
            }
          }
        }
        const expectedUnits = res.queuedBatches * resultCount;
        this.setDetail(
          expectedUnits > 1
            ? `Pocket-crafting ${expectedUnits}× ${itemMeta.shortName}`
            : `Pocket-crafting ${itemMeta.shortName}`
        );
        this.subGoal = {
          kind: 'wait_craft',
          toolId,
          expectedQty: expectedUnits,
          pocketBefore,
        };
        // Walk while pocket-crafting: immediately start heading toward the next work site!
        this.walkTowardNextBuildTargetWhileCrafting();
        this.snapshotDirty = true;
        return false;
      }
    }

    // 2. Otherwise compute the FULL remaining phase material requirement (or single-unit for repairs)
    const actionReq = computeRawMaterialsForItem(toolId, shortfallUnits);
    const phaseReq =
      skipSupplyChestItem !== undefined || this.reactiveQueue.length > 0
        ? actionReq
        : this.computeRemainingPhaseMaterialNeeds();
    const targetWood = Math.max(actionReq.wood, phaseReq.wood);
    const targetStone = Math.max(actionReq.stone, phaseReq.stone);
    const targetCopper = Math.max(actionReq.copper_plate, phaseReq.copper_plate);
    const targetIron = Math.max(actionReq.iron_plate, phaseReq.iron_plate);

    // Check Wood shortfall first (for extra Small electric poles on sprawling Capys World seeds)
    const pocketWood = this.engine.getPocketItemCount('wood');
    if (targetWood > 0 && pocketWood < targetWood) {
      this.host.getHeroLocalPos(this.heroPosScratch);
      const heroGx = worldToCapytorioGridX(CAPYTORIO_WORLD_ORIGIN_X + this.heroPosScratch.x);
      const heroGz = worldToCapytorioGridZ(CAPYTORIO_WORLD_ORIGIN_Z + this.heroPosScratch.z);
      const treeTile = this.findNearestTreeTile(heroGx, heroGz, 96);
      if (treeTile) {
        this.subGoal = {
          kind: 'harvest_wood',
          tile: treeTile,
          targetPocketCount: targetWood,
        };
        this.setDetail(`Harvesting Wood from nearby grove tree (need ${targetWood})`);
        this.snapshotDirty = true;
        return false;
      }
    }

    // Check Stone shortfall first — collect from our 2-drill Stone Iron chest once built!
    const pocketStone = this.engine.getPocketItemCount('stone');
    if (targetStone > 0 && pocketStone < targetStone) {
      const stoneChestTile = this.getActiveSupplyChestFor('stone');
      if (stoneChestTile) {
        const chestM = this.engine.getMachineAt(stoneChestTile.gx, stoneChestTile.gz)!;
        const chestCap = Math.max(10, this.engine.getEffectiveChestCapacity(chestM));
        const cappedTarget = Math.min(targetStone, pocketStone + chestCap);
        const curChestCount = chestM.outputBuffer.stone ?? 0;
        this.subGoal = {
          kind: 'collect_chest',
          item: 'stone',
          chestTile: stoneChestTile,
          targetPocketCount: cappedTarget,
          lastChestCount: curChestCount,
          stallSec: 0,
        };
        this.setDetail(`Walking to Stone Iron chest (need ${cappedTarget})`);
        this.snapshotDirty = true;
        return false;
      }
      this.subGoal = {
        kind: 'mine_ore',
        resource: 'stone',
        tile: this.plan.patches.stone.mineTile,
        targetPocketCount: targetStone,
      };
      this.setDetail(`Walking to Stone patch (need ${targetStone} stone for this step)`);
      this.snapshotDirty = true;
      return false;
    }

    // Check Copper plate shortfall — prefer Copper plate Iron chest strictly over belts!
    const pocketCopper = this.engine.getPocketItemCount('copper_plate');
    if (targetCopper > 0 && pocketCopper < targetCopper) {
      const copperChestTile =
        skipSupplyChestItem === 'copper_plate'
          ? null
          : this.getActiveSupplyChestFor('copper_plate');
      if (copperChestTile) {
        const chestM = this.engine.getMachineAt(copperChestTile.gx, copperChestTile.gz)!;
        const chestCap = Math.max(10, this.engine.getEffectiveChestCapacity(chestM));
        const cappedTarget = Math.min(targetCopper, pocketCopper + chestCap);
        const curChestCount = chestM.outputBuffer.copper_plate ?? 0;
        this.subGoal = {
          kind: 'collect_chest',
          item: 'copper_plate',
          chestTile: copperChestTile,
          targetPocketCount: cappedTarget,
          lastChestCount: curChestCount,
          stallSec: 0,
        };
        this.setDetail(`Walking to Copper plate Iron chest (need ${cappedTarget})`);
        this.snapshotDirty = true;
        return false;
      }
      if (this.engine.getLandingPadItemCount('copper_plate') > 0) {
        this.subGoal = { kind: 'collect_pad' };
        this.setDetail('Collecting starter Copper plates from Landing Pad');
        this.snapshotDirty = true;
        return false;
      }
      const furnaceTile =
        this.findActiveFurnaceTileFor('copper_plate') ??
        this.findActiveFurnaceTileFor('iron_plate');
      if (furnaceTile) {
        this.subGoal = {
          kind: 'smelt_plate',
          ore: 'copper_ore',
          plate: 'copper_plate',
          furnaceTile,
          targetPocketCount: targetCopper,
          loadedOnce: false,
          noOreWaitSec: 0,
          plateStallSec: 0,
          lastPocketPlate: pocketCopper,
        };
        this.setDetail(`Smelting Copper plates (need ${targetCopper})`);
        this.snapshotDirty = true;
        return false;
      }
      this.setStatus('blocked');
      this.blockedReason =
        'No Copper Iron chest or Electric furnace is available and no starter Copper plates remain on the Landing Pad.';
      this.actionDetail = this.blockedReason;
      this.emitSnapshotNow();
      return false;
    }

    // Check Iron plate shortfall — ALWAYS collect from Iron plate Iron chest once built!
    const pocketIron = this.engine.getPocketItemCount('iron_plate');
    if (targetIron > 0 && pocketIron < targetIron) {
      const ironChestTile =
        skipSupplyChestItem === 'iron_plate' ? null : this.getActiveSupplyChestFor('iron_plate');
      if (ironChestTile) {
        const chestM = this.engine.getMachineAt(ironChestTile.gx, ironChestTile.gz)!;
        const chestCap = Math.max(10, this.engine.getEffectiveChestCapacity(chestM));
        const cappedTarget = Math.min(targetIron, pocketIron + chestCap);
        if (maxAffBatches > 0 && targetIron - pocketIron > chestCap && pocketIron >= chestCap) {
          const pocketBefore = this.engine.getPocketItemCount(toolId);
          const res = this.engine.enqueuePocketCraft(toolId, maxAffBatches);
          if (res.ok && res.queuedBatches > 0) {
            if (rec) {
              for (let i = 0; i < rec.ingredients.length; i++) {
                const ing = rec.ingredients[i];
                if (CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE[ing.item]) {
                  const curIngBudget = this.acquiredBudget[ing.item] ?? 0;
                  this.acquiredBudget[ing.item] = Math.max(
                    0,
                    curIngBudget - ing.count * res.queuedBatches
                  );
                }
              }
            }
            const expectedUnits = res.queuedBatches * resultCount;
            this.setDetail(
              expectedUnits > 1
                ? `Pocket-crafting ${expectedUnits}× ${itemMeta.shortName}`
                : `Pocket-crafting ${itemMeta.shortName}`
            );
            this.subGoal = {
              kind: 'wait_craft',
              toolId,
              expectedQty: expectedUnits,
              pocketBefore,
            };
            this.walkTowardNextBuildTargetWhileCrafting();
            this.snapshotDirty = true;
            return false;
          }
        }
        const curChestCount = chestM.outputBuffer.iron_plate ?? 0;
        this.subGoal = {
          kind: 'collect_chest',
          item: 'iron_plate',
          chestTile: ironChestTile,
          targetPocketCount: cappedTarget,
          lastChestCount: curChestCount,
          stallSec: 0,
        };
        this.setDetail(`Walking to Iron plate Iron chest (need ${cappedTarget})`);
        this.snapshotDirty = true;
        return false;
      }
      if (this.engine.getLandingPadItemCount('iron_plate') > 0) {
        this.subGoal = { kind: 'collect_pad' };
        this.setDetail('Collecting crash-site plates from Landing Pad');
        this.snapshotDirty = true;
        return false;
      }
      const furnaceTile = this.findActiveFurnaceTileFor('iron_plate');
      if (furnaceTile) {
        this.subGoal = {
          kind: 'smelt_plate',
          ore: 'iron_ore',
          plate: 'iron_plate',
          furnaceTile,
          targetPocketCount: targetIron,
          loadedOnce: false,
          noOreWaitSec: 0,
          plateStallSec: 0,
          lastPocketPlate: pocketIron,
        };
        this.setDetail(`Smelting Iron plates for this step (need ${targetIron})`);
        this.snapshotDirty = true;
        return false;
      }
      this.setStatus('blocked');
      this.blockedReason =
        'No Electric furnace exists yet and no starter Iron plates remain on the Landing Pad.';
      this.actionDetail = this.blockedReason;
      this.emitSnapshotNow();
      return false;
    }

    // Defensive fallback: if we can afford >= 1 batch (e.g. using pre-existing gears/circuits in pocket)
    if (maxAffBatches > 0) {
      const batch = Math.min(batchesNeeded, maxAffBatches);
      const pocketBefore = this.engine.getPocketItemCount(toolId);
      const res = this.engine.enqueuePocketCraft(toolId, batch);
      if (res.ok && res.queuedBatches > 0) {
        if (rec) {
          for (let i = 0; i < rec.ingredients.length; i++) {
            const ing = rec.ingredients[i];
            if (CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE[ing.item]) {
              const curIngBudget = this.acquiredBudget[ing.item] ?? 0;
              this.acquiredBudget[ing.item] = Math.max(
                0,
                curIngBudget - ing.count * res.queuedBatches
              );
            }
          }
        }
        const expectedUnits = res.queuedBatches * resultCount;
        this.setDetail(
          expectedUnits > 1
            ? `Pocket-crafting ${expectedUnits}× ${itemMeta.shortName}`
            : `Pocket-crafting ${itemMeta.shortName}`
        );
        this.subGoal = {
          kind: 'wait_craft',
          toolId,
          expectedQty: expectedUnits,
          pocketBefore,
        };
        this.walkTowardNextBuildTargetWhileCrafting();
        this.snapshotDirty = true;
        return false;
      }
    }

    this.setStatus('blocked');
    this.blockedReason = `Unable to gather ingredients to pocket-craft ${itemMeta.name}.`;
    this.actionDetail = this.blockedReason;
    this.emitSnapshotNow();
    return false;
  }

  private walkTowardNextBuildTargetWhileCrafting(): void {
    const nextGoal = this.getNextPlannedWalkGoal();
    if (nextGoal) {
      this.setWalkGoalToGrid(nextGoal.gx, nextGoal.gz, nextGoal.radius, 'build');
    }
  }

  private isOrePipelineConnected(ore: 'iron_ore' | 'copper_ore'): boolean {
    if (!this.plan) return false;
    const drills = ore === 'iron_ore' ? this.plan.ironMiningDrills : this.plan.copperMiningDrills;
    const furnaces = ore === 'iron_ore' ? this.plan.ironFurnaceTiles : this.plan.copperFurnaceTiles;
    if (drills.length > 0 && furnaces.length > 0) {
      let hasDrill = false;
      for (let i = 0; i < drills.length; i++) {
        const d = drills[i];
        if (this.engine.getMachineAt(d.gx, d.gz)?.type === 'drill') {
          hasDrill = true;
          break;
        }
      }
      if (hasDrill) {
        for (let i = 0; i < furnaces.length; i++) {
          const f = furnaces[i];
          if (this.engine.getMachineAt(f.gx, f.gz)?.type === 'furnace') {
            return true;
          }
        }
      }
    }
    const pairs =
      ore === 'iron_ore' ? this.plan.ironSmelterPairs : this.plan.copperSmelterPairs;
    for (let i = 0; i < pairs.length; i++) {
      const p = pairs[i];
      const drill = this.engine.getMachineAt(p.drillGx, p.drillGz);
      const furn = this.engine.getMachineAt(p.furnaceGx, p.furnaceGz);
      if (drill?.type === 'drill' && furn?.type === 'furnace') {
        return true;
      }
    }
    return false;
  }

  private findFurnaceOutputBeltTile(gx: number, gz: number): GridCoord | null {
    const m = this.engine.getMachineAt(gx, gz);
    if (!m || m.type !== 'furnace') return null;
    const eject = this.engine.getMachineFrontEjectTile(m);
    const target = this.engine.getMachineAt(eject.targetGx, eject.targetGz);
    if (
      target &&
      (target.type === 'belt' || target.type === 'splitter' || target.type === 'tunnel')
    ) {
      return { gx: target.gx, gz: target.gz };
    }
    // Check perimeter for an output Inserter unloading this furnace onto a belt/splitter/tunnel
    const fp = this.engine.getMachineFootprint(m);
    for (let dx = -1; dx <= fp.width; dx++) {
      for (let dz = -1; dz <= fp.height; dz++) {
        const onEdge =
          (dx === -1 || dx === fp.width) !== (dz === -1 || dz === fp.height);
        if (!onEdge) continue;
        const ix = m.gx + dx;
        const iz = m.gz + dz;
        const ins = this.engine.getMachineAt(ix, iz);
        if (!ins || ins.type !== 'inserter') continue;
        const srcGx = ins.gx - CAPYTORIO_DIR_DX[ins.dir];
        const srcGz = ins.gz - CAPYTORIO_DIR_DZ[ins.dir];
        if (
          srcGx >= m.gx &&
          srcGx < m.gx + fp.width &&
          srcGz >= m.gz &&
          srcGz < m.gz + fp.height
        ) {
          const dstGx = ins.gx + CAPYTORIO_DIR_DX[ins.dir];
          const dstGz = ins.gz + CAPYTORIO_DIR_DZ[ins.dir];
          const dst = this.engine.getMachineAt(dstGx, dstGz);
          if (
            dst &&
            (dst.type === 'belt' || dst.type === 'splitter' || dst.type === 'tunnel')
          ) {
            return { gx: dst.gx, gz: dst.gz };
          }
        }
      }
    }
    return null;
  }

  private isFurnaceDrainedToBelt(gx: number, gz: number): boolean {
    return this.findFurnaceOutputBeltTile(gx, gz) !== null;
  }

  private findActiveFurnaceTileFor(plate: 'iron_plate' | 'copper_plate'): GridCoord | null {
    if (!this.plan) return null;
    const candidates: GridCoord[] = [];
    if (plate === 'copper_plate') {
      for (let i = 0; i < this.plan.copperFurnaceTiles.length; i++) {
        const t = this.plan.copperFurnaceTiles[i];
        const m = this.engine.getMachineAt(t.gx, t.gz);
        if (m && m.type === 'furnace') candidates.push(t);
      }
    } else {
      for (let i = 0; i < this.plan.ironFurnaceTiles.length; i++) {
        const t = this.plan.ironFurnaceTiles[i];
        const m = this.engine.getMachineAt(t.gx, t.gz);
        if (m && m.type === 'furnace') candidates.push(t);
      }
      for (const m of this.engine.machines.values()) {
        if (m.type === 'furnace') {
          candidates.push({ gx: m.gx, gz: m.gz });
        }
      }
    }
    if (candidates.length === 0) return null;

    const isPoweredFurnace = (gx: number, gz: number): boolean => {
      const m = this.engine.getMachineAt(gx, gz);
      if (!m) return false;
      if (m.variantItemId === 'stone_furnace' || m.variantItemId === 'steel_furnace') return true;
      return (m.powerSatisfaction01 ?? 0) > 0.01;
    };

    // Pass 1: Powered furnace with plates already buffered or NOT draining directly onto a belt
    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i];
      if (!isPoweredFurnace(c.gx, c.gz)) continue;
      const m = this.engine.getMachineAt(c.gx, c.gz);
      if (m && ((m.outputBuffer[plate] ?? 0) > 0 || !this.isFurnaceDrainedToBelt(c.gx, c.gz))) {
        return c;
      }
    }
    // Pass 2: Any powered furnace
    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i];
      if (isPoweredFurnace(c.gx, c.gz)) return c;
    }
    // Pass 3: Fallback to any furnace with buffered output or non-belt-draining
    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i];
      const m = this.engine.getMachineAt(c.gx, c.gz);
      if (m && ((m.outputBuffer[plate] ?? 0) > 0 || !this.isFurnaceDrainedToBelt(c.gx, c.gz))) {
        return c;
      }
    }
    return candidates[0];
  }

  private stepSubGoal(scaledDt: number): void {
    const goal = this.subGoal;
    if (!goal || !this.plan) return;

    if (goal.kind === 'wait_craft') {
      // Walk continuously toward the next planned build/drag site while pocket-crafting!
      this.walkTowardNextBuildTargetWhileCrafting();

      const itemShortName = getCapytorioItemMeta(goal.toolId).shortName;
      const qLen = this.engine.craftingQueue.length;
      if (qLen === 0) {
        const pocketAfter = this.engine.getPocketItemCount(goal.toolId);
        const actualCrafted = Math.min(goal.expectedQty, Math.max(0, pocketAfter - goal.pocketBefore));
        if (actualCrafted > 0) {
          this.acquiredBudget[goal.toolId] =
            (this.acquiredBudget[goal.toolId] ?? 0) + actualCrafted;
          this.machinesCrafted += actualCrafted;
        }
        this.subGoal = null;
        this.snapshotDirty = true;
      } else {
        const cur = this.engine.craftingQueue[0];
        const pct = Math.round(Math.max(0, Math.min(1, cur.progress)) * 100);
        this.setDetail(
          `Pocket-crafting ${itemShortName} while walking (${pct}%)`,
          `Hand-crafting ${itemShortName} in your pocket while walking saves travel time—you do not have to stand still while crafting!`
        );
      }
      return;
    }

    if (goal.kind === 'collect_pad') {
      const arrived = this.setWalkGoalToGrid(
        CAPYTORIO_LANDING_PAD_GX,
        CAPYTORIO_LANDING_PAD_GZ + 2,
        4.5,
        'pad'
      );
      if (!arrived) {
        this.setDetail(
          'Walking to Landing Pad for starter salvage items',
          'The UFO Landing Pad holds starter supplies—reusing salvaged parts is much faster than crafting them from raw ore.'
        );
        return;
      }
      if (this.actionCooldownSec > 0) return;
      this.collectLandingPadAndCreditSalvage();
      this.actionCooldownSec = 0.25;
      this.subGoal = null;
      this.snapshotDirty = true;
      return;
    }

    if (goal.kind === 'collect_chest') {
      const pocketHave = this.engine.getPocketItemCount(goal.item);
      if (pocketHave >= goal.targetPocketCount) {
        this.subGoal = null;
        return;
      }
      const chest = this.engine.getMachineAt(goal.chestTile.gx, goal.chestTile.gz);
      if (!chest || !isCapytorioStorageChest(chest)) {
        // Chest itself was removed — fall back to hand-mining Stone or trigger upstream repair for plates!
        this.subGoal = null;
        if (goal.item === 'stone') {
          this.subGoal = {
            kind: 'mine_ore',
            resource: 'stone',
            tile: this.plan.patches.stone.mineTile,
            targetPocketCount: goal.targetPocketCount,
          };
        } else {
          this.diagnoseAndRepairUpstream(goal.item);
        }
        return;
      }
      const labelName =
        goal.item === 'stone'
          ? 'Stone'
          : goal.item === 'iron_plate'
            ? 'Iron plate'
            : 'Copper plate';
      const arrived = this.setWalkGoalToGrid(goal.chestTile.gx, goal.chestTile.gz, 4.5, 'smelt');
      if (!arrived) {
        this.setDetail(
          `Walking to ${labelName} Iron chest (need ${goal.targetPocketCount})`,
          `Walking to our automated ${labelName} pickup chest so we can grab ready-made materials for the next machines instead of mining by hand.`
        );
        return;
      }

      const chestCount = chest.outputBuffer[goal.item] ?? 0;
      let chestTotal = 0;
      for (const k in chest.outputBuffer) {
        chestTotal += chest.outputBuffer[k as CapytorioItemId] ?? 0;
      }
      const chestCap = Math.max(10, this.engine.getEffectiveChestCapacity(chest));

      if (chestCount > goal.lastChestCount) {
        goal.lastChestCount = chestCount;
        goal.stallSec = 0;
      } else {
        goal.stallSec += scaledDt;
      }

      // Empty-chest stall recovery & upstream self-repair: if chestCount === 0 for >= 10s,
      // diagnose power & upstream chain (drills, electric furnaces, belts/underground belts, splitter, inserters)
      // and repair broken links or fall back to direct electric furnace smelting/hand-mining!
      if (chestCount === 0 && goal.stallSec >= 10) {
        this.subGoal = null;
        if (goal.item === 'stone') {
          this.subGoal = {
            kind: 'mine_ore',
            resource: 'stone',
            tile: this.plan.patches.stone.mineTile,
            targetPocketCount: goal.targetPocketCount,
          };
          this.setDetail(
            'Empty Stone chest fallback — hand-mining Stone directly',
            'The Stone chest is empty right now, so I will hand-mine a few rocks directly to keep the build going.'
          );
          this.snapshotDirty = true;
          return;
        }
        const repaired = this.diagnoseAndRepairUpstream(goal.item);
        if (repaired) {
          this.setDetail(
            `Empty ${labelName} chest stall — repairing upstream chain`,
            `Our ${labelName} chest ran dry, so I traced the belt upstream and spotted a missing machine or link to fix!`
          );
          this.snapshotDirty = true;
          return;
        }
        // Fallback: if all links look present or unrepairable without plates, smelt directly!
        const fallbackFurnace =
          this.findActiveFurnaceTileFor(goal.item) ??
          this.findActiveFurnaceTileFor('iron_plate');
        if (fallbackFurnace) {
          this.subGoal = {
            kind: 'smelt_plate',
            ore: goal.item === 'iron_plate' ? 'iron_ore' : 'copper_ore',
            plate: goal.item,
            furnaceTile: fallbackFurnace,
            targetPocketCount: goal.targetPocketCount,
            loadedOnce: false,
            noOreWaitSec: 3.0, // Immediately trigger hand-mining if furnace is dry
            plateStallSec: 0,
            lastPocketPlate: pocketHave,
          };
          this.setDetail(
            `Empty ${labelName} chest fallback — smelting plates directly`,
            `Smelting a quick batch of ${labelName}s right at the furnace gets us the materials we need for the next step.`
          );
          this.snapshotDirty = true;
          return;
        }
        return;
      }

      const combined = pocketHave + chestCount;
      this.setDetail(
        `Stocking up at ${labelName} Iron chest (${Math.min(combined, goal.targetPocketCount)}/${goal.targetPocketCount})`,
        `Collecting ${labelName}s from our buffer chest—this is why placing early supply chests saves so much time later!`
      );

      const readyForBatchScoop =
        combined >= goal.targetPocketCount ||
        (chestCount > 0 && chestTotal >= chestCap) ||
        (chestCount > 0 && goal.stallSec >= 18);

      if (readyForBatchScoop) {
        if (this.actionCooldownSec > 0) return;
        this.engine.takeMachineOutputsToPocket(chest.gx, chest.gz);
        goal.lastChestCount = 0;
        goal.stallSec = 0;
        this.actionCooldownSec = 0.25;
        this.snapshotDirty = true;
        if (this.engine.getPocketItemCount(goal.item) >= goal.targetPocketCount) {
          this.subGoal = null;
        }
      }
      return;
    }

    if (goal.kind === 'mine_ore') {
      if (this.engine.getPocketItemCount(goal.resource) >= goal.targetPocketCount) {
        this.subGoal = null;
        return;
      }
      const liveTile = this.findNearbyOreTile(goal.resource, goal.tile);
      if (!liveTile) {
        this.subGoal = null;
        return;
      }
      goal.tile = liveTile;
      this.host.setSelectedTool?.('mine');
      const arrived = this.setWalkGoalToGrid(goal.tile.gx, goal.tile.gz, 4.2, 'mine');
      if (!arrived) {
        this.setDetail(
          `Walking to ${goal.resource.replace('_', ' ')} patch`,
          `We need a little extra ${goal.resource.replace('_', ' ')} to craft our next machines, so let us walk over to the ore patch.`
        );
        return;
      }
      const have = this.engine.getPocketItemCount(goal.resource);
      this.setDetail(
        `Hand-mining ${goal.resource.replace('_', ' ')} (${have}/${goal.targetPocketCount})`,
        `Mining just enough ${goal.resource.replace('_', ' ')} by hand to finish crafting the next building—once drills are placed, automation takes over!`
      );
      if (this.actionCooldownSec > 0) return;
      const mined = this.engine.handMineAt(goal.tile.gx, goal.tile.gz, 2);
      if (mined) {
        this.oreHandMined += 2;
        this.host.onHandMineStrike?.(goal.tile.gx, goal.tile.gz, mined);
        this.actionCooldownSec = 0.24;
        this.snapshotDirty = true;
      } else {
        const nextTile = this.findNearbyOreTile(goal.resource, goal.tile);
        if (nextTile) {
          goal.tile = nextTile;
        } else {
          this.subGoal = null;
        }
      }
      return;
    }

    if (goal.kind === 'harvest_wood') {
      const haveWood = this.engine.getPocketItemCount('wood');
      if (haveWood >= goal.targetPocketCount) {
        this.subGoal = null;
        return;
      }
      if (!this.engine.hasTreeAt(goal.tile.gx, goal.tile.gz)) {
        const nextTree = this.findNearestTreeTile(goal.tile.gx, goal.tile.gz, 96);
        if (!nextTree) {
          this.subGoal = null;
          return;
        }
        goal.tile = nextTree;
      }
      this.host.setSelectedTool?.('mine');
      const arrived = this.setWalkGoalToGrid(goal.tile.gx, goal.tile.gz, 4.2, 'mine');
      if (!arrived) {
        this.setDetail(
          `Walking to grove tree for Wood (${haveWood}/${goal.targetPocketCount})`,
          'Small electric poles are crafted from Wood and Copper cables, so chopping a nearby tree gives us timber for wiring.'
        );
        return;
      }
      this.setDetail(
        `Harvesting Wood (${haveWood}/${goal.targetPocketCount})`,
        'Collecting timber to craft more Small electric poles so every new machine stays powered.'
      );
      if (this.actionCooldownSec > 0) return;
      const mined = this.engine.handMineAt(goal.tile.gx, goal.tile.gz, 2);
      if (mined) {
        this.oreHandMined += 2;
        this.host.onHandMineStrike?.(goal.tile.gx, goal.tile.gz, mined);
        this.actionCooldownSec = 0.24;
        this.snapshotDirty = true;
      } else {
        const nextTree = this.findNearestTreeTile(goal.tile.gx, goal.tile.gz, 96);
        if (nextTree) {
          goal.tile = nextTree;
        } else {
          this.subGoal = null;
        }
      }
      return;
    }

    if (goal.kind === 'smelt_plate') {
      const havePlate = this.engine.getPocketItemCount(goal.plate);
      if (havePlate >= goal.targetPocketCount) {
        this.subGoal = null;
        return;
      }

      // If an active Iron chest for this plate now exists (e.g. player-built or 4-smelter chest), collect from it!
      const livePlateChest = this.getActiveSupplyChestFor(goal.plate);
      if (livePlateChest) {
        const cm = this.engine.getMachineAt(livePlateChest.gx, livePlateChest.gz);
        if (cm && isCapytorioStorageChest(cm) && (cm.outputBuffer[goal.plate] ?? 0) > 0) {
          this.subGoal = {
            kind: 'collect_chest',
            item: goal.plate,
            chestTile: livePlateChest,
            targetPocketCount: goal.targetPocketCount,
            lastChestCount: cm.outputBuffer[goal.plate] ?? 0,
            stallSec: 0,
          };
          return;
        }
      }

      const furnace = this.engine.getMachineAt(goal.furnaceTile.gx, goal.furnaceTile.gz);
      if (!furnace || furnace.type !== 'furnace') {
        this.subGoal = null;
        return;
      }

      if (
        (furnace.variantItemId === 'stone_furnace' || furnace.variantItemId === 'steel_furnace') &&
        furnace.fuelTimer <= 0.5 &&
        (furnace.inputBuffer.coal ?? 0) + (furnace.inputBuffer.wood ?? 0) === 0
      ) {
        this.engine.insertPocketFuelToGenerator(furnace.gx, furnace.gz, 4);
      }

      // If borrowing an unpowered pre-existing Electric furnace, wire Small electric poles to power it
      if (
        furnace.variantItemId !== 'stone_furnace' &&
        furnace.variantItemId !== 'steel_furnace' &&
        (furnace.powerSatisfaction01 ?? 0) <= 0.01 &&
        this.engine.getPocketItemCount('small_electric_pole') > 0
      ) {
        const net = this.engine.electricNetwork;
        const fCx = furnace.gx + 1;
        const fCz = furnace.gz + 1;
        let bestNode = net.nodes[0];
        let bestDist = Infinity;
        for (let ni = 0; ni < net.nodes.length; ni++) {
          const nd = net.nodes[ni];
          if (nd.networkId !== 1) continue;
          const d = Math.hypot(fCx - nd.cx, fCz - nd.cz);
          if (d < bestDist) {
            bestDist = d;
            bestNode = nd;
          }
        }
        if (bestNode) {
          const reach = bestNode.nodeId < 0 ? bestNode.maxWireDistance : Math.min(bestNode.maxWireDistance, 7.5);
          const dist = Math.hypot(fCx - bestNode.cx, fCz - bestNode.cz);
          const stepDist = Math.min(Math.max(1, dist - 2.0), reach - 0.35);
          const targetGx = Math.round(bestNode.cx + ((fCx - bestNode.cx) / Math.max(0.01, dist)) * stepDist);
          const targetGz = Math.round(bestNode.cz + ((fCz - bestNode.cz) / Math.max(0.01, dist)) * stepDist);
          const plannedOccupied = new Set<string>();
          for (let pi = 0; pi < this.plan.phases.length; pi++) {
            const acts = this.plan.phases[pi].actions;
            for (let ai = 0; ai < acts.length; ai++) {
              const a = acts[ai];
              if (a.kind === 'place_machine') {
                const fp = getCapytorioFootprint(a.machineType, a.toolId, a.dir);
                for (let fdx = 0; fdx < fp.width; fdx++) {
                  for (let fdz = 0; fdz < fp.height; fdz++) {
                    plannedOccupied.add(tileKey(a.gx + fdx, a.gz + fdz));
                  }
                }
              } else if (a.kind === 'drag_belt_line') {
                for (let bi = 0; bi < a.path.length; bi++) {
                  plannedOccupied.add(tileKey(a.path[bi].gx, a.path[bi].gz));
                }
              }
            }
          }
          let placed = false;
          for (let rad = 0; rad <= 4 && !placed; rad++) {
            for (let dx = -rad; dx <= rad && !placed; dx++) {
              for (let dz = -rad; dz <= rad && !placed; dz++) {
                const px = targetGx + dx;
                const pz = targetGz + dz;
                if (this.engine.getMachineAt(px, pz) || plannedOccupied.has(tileKey(px, pz))) continue;
                if (Math.hypot(px - bestNode.cx, pz - bestNode.cz) > reach - 0.1) continue;
                if (Math.hypot(px - fCx, pz - fCz) >= dist - 0.5 && dist > 3.5) continue;
                const res = this.engine.placeMachine('small_electric_pole', px, pz, 0);
                if (res.ok) {
                  placed = true;
                  this.acquiredBudget.small_electric_pole = Math.max(
                    0,
                    (this.acquiredBudget.small_electric_pole ?? 1) - 1
                  );
                }
              }
            }
          }
          if (placed) return;
        }
      }

      const shortage = goal.targetPocketCount - havePlate;
      const inFurnaceInput = furnace.inputBuffer[goal.ore] ?? 0;
      const inFurnaceOutput = furnace.outputBuffer[goal.plate] ?? 0;
      const haveOre = this.engine.getPocketItemCount(goal.ore);

      const drillPatch =
        goal.ore === 'iron_ore' ? this.plan.patches.iron_ore : this.plan.patches.copper_ore;
      const pipelineConnected = this.isOrePipelineConnected(goal.ore);
      const furnaceHasLiveFeed =
        inFurnaceInput > 0 ||
        inFurnaceOutput > 0 ||
        haveOre > 0 ||
        (pipelineConnected && furnace.craftProgress > 0);
      if (furnaceHasLiveFeed) {
        goal.noOreWaitSec = 0;
      } else if (pipelineConnected) {
        goal.noOreWaitSec += scaledDt;
      }
      const needsHandMinedOre =
        (!pipelineConnected || goal.noOreWaitSec >= 3.0) &&
        !furnaceHasLiveFeed &&
        inFurnaceInput + inFurnaceOutput + haveOre < shortage;

      if (needsHandMinedOre) {
        const oreNeeded = Math.max(4, shortage - inFurnaceInput - inFurnaceOutput);
        const liveOreTile = this.findNearbyOreTile(goal.ore, drillPatch.mineTile);
        if (liveOreTile) {
          drillPatch.mineTile = liveOreTile;
          const arrivedMine = this.setWalkGoalToGrid(
            liveOreTile.gx,
            liveOreTile.gz,
            4.2,
            'mine'
          );
          if (!arrivedMine) {
            this.setDetail(`Walking to ${goal.ore.replace('_', ' ')} patch to mine ore for smelting`);
            return;
          }
          this.host.setSelectedTool?.('mine');
          this.setDetail(`Hand-mining ${goal.ore.replace('_', ' ')} (${haveOre}/${oreNeeded})`);
          if (this.actionCooldownSec > 0) return;
          const mined = this.engine.handMineAt(liveOreTile.gx, liveOreTile.gz, 2);
          if (mined) {
            this.oreHandMined += 2;
            goal.noOreWaitSec = 0;
            this.host.onHandMineStrike?.(liveOreTile.gx, liveOreTile.gz, mined);
            this.actionCooldownSec = 0.36;
            this.snapshotDirty = true;
          }
          return;
        }
      }

      const arrivedFurnace = this.setWalkGoalToGrid(
        goal.furnaceTile.gx + 1,
        goal.furnaceTile.gz + 1,
        6.2,
        'smelt'
      );
      if (!arrivedFurnace) {
        this.setDetail(`Walking to Electric furnace to collect ${goal.plate.replace('_', ' ')}s`);
        return;
      }

      if (haveOre > 0 && inFurnaceInput < 8) {
        const loaded = this.engine.insertPocketInputsForMachine(
          goal.furnaceTile.gx,
          goal.furnaceTile.gz,
          Math.min(haveOre, 12),
          goal.ore
        );
        if (loaded > 0) {
          goal.loadedOnce = true;
          this.snapshotDirty = true;
        }
      }
      // If we borrowed a furnace that is continuously fed another ore (e.g. an Iron drill feeding
      // iron_ore while we hand-loaded copper_ore), move goal.ore to the front of inputBuffer so it smelts first.
      if (!pipelineConnected && (furnace.inputBuffer[goal.ore] ?? 0) > 0) {
        let firstKey: CapytorioItemId | null = null;
        let hasMultipleKeys = false;
        for (const k in furnace.inputBuffer) {
          if (firstKey === null) {
            firstKey = k as CapytorioItemId;
          } else {
            hasMultipleKeys = true;
            break;
          }
        }
        if (hasMultipleKeys && firstKey !== goal.ore) {
          const reordered: Partial<Record<CapytorioItemId, number>> = {
            [goal.ore]: furnace.inputBuffer[goal.ore],
          };
          for (const k in furnace.inputBuffer) {
            const key = k as CapytorioItemId;
            if (key !== goal.ore) reordered[key] = furnace.inputBuffer[key];
          }
          furnace.inputBuffer = reordered;
        }
      }

      // Collect smelted plates from furnace output buffers (and any direct-eject Storage Chest in front!)
      this.engine.takeMachineOutputsToPocket(goal.furnaceTile.gx, goal.furnaceTile.gz);
      const eject = this.engine.getMachineFrontEjectTile(furnace);
      const ejectTarget = this.engine.getMachineAt(eject.targetGx, eject.targetGz);
      if (ejectTarget && isCapytorioStorageChest(ejectTarget)) {
        this.engine.takeMachineOutputsToPocket(ejectTarget.gx, ejectTarget.gz);
      }
      if (goal.plate === 'iron_plate') {
        for (let i = 0; i < this.plan.ironFurnaceTiles.length; i++) {
          const ft = this.plan.ironFurnaceTiles[i];
          this.engine.takeMachineOutputsToPocket(ft.gx, ft.gz);
        }
      } else {
        for (let i = 0; i < this.plan.copperFurnaceTiles.length; i++) {
          const ft = this.plan.copperFurnaceTiles[i];
          this.engine.takeMachineOutputsToPocket(ft.gx, ft.gz);
        }
      }

      let nowHave = this.engine.getPocketItemCount(goal.plate);
      if (nowHave > goal.lastPocketPlate) {
        goal.lastPocketPlate = nowHave;
        goal.plateStallSec = 0;
      } else {
        goal.plateStallSec += scaledDt;
      }

      // Anti-stall recovery for belt-draining furnaces (direct-eject or output-inserter): if a furnace
      // immediately empties every smelted plate onto a belt (leaving furnace outputBuffer at 0),
      // collect the freshly smelted plates along its immediate output belt instead of freezing at 0/N!
      const drainBeltStart =
        goal.plateStallSec >= 2.5 && (furnace.outputBuffer[goal.plate] ?? 0) === 0
          ? this.findFurnaceOutputBeltTile(furnace.gx, furnace.gz)
          : null;
      if (drainBeltStart) {
        let curGx = drainBeltStart.gx;
        let curGz = drainBeltStart.gz;
        const visited = new Set<string>();
        for (let step = 0; step < 10 && nowHave < goal.targetPocketCount; step++) {
          const k = tileKey(curGx, curGz);
          if (visited.has(k)) break;
          visited.add(k);
          const bm = this.engine.getMachineAt(curGx, curGz);
          if (!bm) break;
          if (isCapytorioStorageChest(bm)) {
            this.engine.takeMachineOutputsToPocket(bm.gx, bm.gz);
            nowHave = this.engine.getPocketItemCount(goal.plate);
            break;
          }
          if (bm.beltItems.some((bi) => bi.item === goal.plate)) {
            this.engine.pickupItemsAtTile(bm.gx, bm.gz);
            nowHave = this.engine.getPocketItemCount(goal.plate);
          }
          if (bm.type !== 'belt' && bm.type !== 'splitter' && bm.type !== 'tunnel') break;
          curGx = bm.gx + CAPYTORIO_DIR_DX[bm.dir];
          curGz = bm.gz + CAPYTORIO_DIR_DZ[bm.dir];
        }
        if (nowHave > goal.lastPocketPlate) {
          goal.lastPocketPlate = nowHave;
          goal.plateStallSec = 0;
        }
      }

      this.setDetail(
        `Smelting ${goal.plate.replace('_', ' ')}s (${Math.min(nowHave, goal.targetPocketCount)}/${goal.targetPocketCount})`
      );
      if (nowHave >= goal.targetPocketCount) {
        this.subGoal = null;
      }
    }
  }

  private stepPlaceMachineAction(action: PlannedMachineBuild): void {
    const toolId = resolveTutorialToolId(action.machineType, action.toolId);
    const existing = this.engine.getMachineAt(action.gx, action.gz);
    const existingToolId = existing
      ? (existing.variantItemId ?? CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[existing.type])
      : null;
    if (
      existing &&
      existing.type === action.machineType &&
      existingToolId === toolId &&
      existing.gx === action.gx &&
      existing.gz === action.gz
    ) {
      if (action.recipeId && existing.type === 'assembler' && existing.recipeId !== action.recipeId) {
        this.engine.setAssemblerRecipeAt(action.gx, action.gz, action.recipeId);
      }
      if (
        action.chestSlotLimit !== undefined &&
        action.machineType === 'chest' &&
        existing.chestSlotLimit !== action.chestSlotLimit
      ) {
        this.engine.setChestSlotLimitAt(action.gx, action.gz, action.chestSlotLimit);
      }
      this.advanceToNextAction();
      return;
    }

    const batchNeeded = this.countRemainingMachineInPhase(action.machineType, toolId);
    if (!this.ensureAcquiredBuildingBudget(toolId, batchNeeded)) {
      return;
    }

    const { width: w, height: h } = getCapytorioFootprint(action.machineType, toolId, action.dir);
    const targetX = action.gx + Math.floor((w - 1) * 0.5);
    const targetZ = action.gz + Math.floor((h - 1) * 0.5);

    this.host.setSelectedTool?.(toolId);
    this.buildFootprintScratch.gx = action.gx;
    this.buildFootprintScratch.gz = action.gz;
    this.buildFootprintScratch.w = w;
    this.buildFootprintScratch.h = h;
    this.buildFootprintScratch.isSolid = isCapytorioMachineSolid(action.machineType, toolId);
    const arrived = this.setWalkGoalToGrid(
      targetX,
      targetZ,
      15.0,
      'build',
      false,
      this.buildFootprintScratch
    );
    if (!arrived) {
      this.setDetail(`Walking to build site · ${action.label}`, action.thought);
      return;
    }

    this.setDetail(action.label, action.thought);
    if (this.actionCooldownSec > 0) return;

    this.engine.selectedDir = action.dir;
    const res = withTutorialFreeBuild(this.engine, () =>
      this.engine.placeMachine(
        toolId,
        action.gx,
        action.gz,
        action.dir,
        action.recipeId
      )
    );
    if (res.ok) {
      if (action.chestSlotLimit !== undefined && action.machineType === 'chest') {
        this.engine.setChestSlotLimitAt(action.gx, action.gz, action.chestSlotLimit);
      }
      this.acquiredBudget[toolId] = Math.max(
        0,
        (this.acquiredBudget[toolId] ?? 1) - 1
      );
      this.machinesPlaced++;
      this.host.onMachinePlaced?.(action.gx, action.gz, action.machineType);
      this.actionCooldownSec = 0.4;
      this.advanceToNextAction();
    } else {
      this.setStatus('paused');
      this.hasWalkTarget = false;
      this.actionDetail = `Build tile blocked (${res.reason ?? 'obstructed'}) — clear tile and Resume, or Take Over.`;
      this.actionThought =
        'Something is sitting on our planned build tile. Clear that obstacle and hit Resume, or click Take Over to build your own layout!';
      this.emitSnapshotNow();
    }
  }

  private stepCopyPasteModuleAction(action: PlannedCopyPasteModule): void {
    if (action.stamps.length === 0) {
      this.advanceToNextAction();
      return;
    }

    if (this.copyPasteActionRef !== action) {
      this.copyPasteActionRef = action;
      this.copyPasteStage = 'copy_preview';
      this.copyPasteStampIndex = 0;
      this.engine.beginHistoryBatch(`Tutorial: ${action.label}`);
    }

    const r = action.sourceRect;
    if (this.copyPasteStage === 'copy_preview') {
      const srcCenterGx = Math.round((r.minGx + r.maxGx) * 0.5);
      const srcCenterGz = Math.round((r.minGz + r.maxGz) * 0.5);
      const arrived = this.setWalkGoalToGrid(srcCenterGx, srcCenterGz, 18.0, 'build', false);
      if (!arrived) {
        this.setDetail(`Walking to starter block · ${action.label}`, action.thought);
        return;
      }

      const selected = this.engine.selectMachinesInBox(r.minGx, r.minGz, r.maxGx, r.maxGz);
      this.engine.previewSelectedKeys.clear();
      let minGx = Infinity;
      let maxGx = -Infinity;
      let minGz = Infinity;
      let maxGz = -Infinity;
      for (let i = 0; i < selected.length; i++) {
        const m = selected[i];
        this.engine.previewSelectedKeys.add(tileKey(m.gx, m.gz));
        const fp = this.engine.getMachineFootprint(m);
        if (m.gx < minGx) minGx = m.gx;
        if (m.gx + fp.width - 1 > maxGx) maxGx = m.gx + fp.width - 1;
        if (m.gz < minGz) minGz = m.gz;
        if (m.gz + fp.height - 1 > maxGz) maxGz = m.gz + fp.height - 1;
      }

      this.setDetail(
        `Copy (Ctrl+C): Selecting starter block (${selected.length} entities)`,
        action.thought
      );
      if (this.actionCooldownSec > 0) return;

      if (selected.length > 0) {
        this.copyPasteBaseAnchorGx = Math.round((minGx + maxGx) * 0.5);
        this.copyPasteBaseAnchorGz = Math.round((minGz + maxGz) * 0.5);
        this.engine.captureBlueprint(selected, 'copy');
        this.copyPasteOwnsClipboard = true;
        this.host.onBlueprintAction?.('copy', this.copyPasteBaseAnchorGx, this.copyPasteBaseAnchorGz);
      } else {
        this.copyPasteBaseAnchorGx = srcCenterGx;
        this.copyPasteBaseAnchorGz = srcCenterGz;
      }
      this.copyPasteStage = 'paste_preview';
      this.actionCooldownSec = 0.5;
      this.emitSnapshotNow();
      return;
    }

    if (this.copyPasteStampIndex >= action.stamps.length) {
      this.advanceToNextAction();
      return;
    }

    const stamp = action.stamps[this.copyPasteStampIndex];
    const destAnchorGx = this.copyPasteBaseAnchorGx + stamp.offsetGx;
    const destAnchorGz = this.copyPasteBaseAnchorGz + stamp.offsetGz;

    let stampMinGx = destAnchorGx;
    let stampMaxGx = destAnchorGx;
    let stampMinGz = destAnchorGz;
    let stampMaxGz = destAnchorGz;
    if (stamp.machines.length > 0) {
      stampMinGx = Infinity;
      stampMaxGx = -Infinity;
      stampMinGz = Infinity;
      stampMaxGz = -Infinity;
      for (let i = 0; i < stamp.machines.length; i++) {
        const m = stamp.machines[i];
        const fp = getCapytorioFootprint(m.machineType, m.toolId, m.dir);
        if (m.gx < stampMinGx) stampMinGx = m.gx;
        if (m.gx + fp.width - 1 > stampMaxGx) stampMaxGx = m.gx + fp.width - 1;
        if (m.gz < stampMinGz) stampMinGz = m.gz;
        if (m.gz + fp.height - 1 > stampMaxGz) stampMaxGz = m.gz + fp.height - 1;
      }
    }

    // Show live blueprint ghost preview at the exact paste offset before stamping
    if (this.engine.clipboard) {
      this.engine.setBlueprintAnchor(destAnchorGx, destAnchorGz);
    }

    this.buildFootprintScratch.gx = stampMinGx;
    this.buildFootprintScratch.gz = stampMinGz;
    this.buildFootprintScratch.w = Math.max(1, stampMaxGx - stampMinGx + 1);
    this.buildFootprintScratch.h = Math.max(1, stampMaxGz - stampMinGz + 1);
    this.buildFootprintScratch.isSolid = true;
    const arrived = this.setWalkGoalToGrid(
      destAnchorGx,
      destAnchorGz,
      20.0,
      'build',
      false,
      this.buildFootprintScratch
    );
    if (!arrived) {
      this.setDetail(`Moving blueprint ghost · ${stamp.label}`, stamp.thought);
      return;
    }

    this.setDetail(stamp.label, stamp.thought);
    if (this.actionCooldownSec > 0) return;

    let pastedCount = 0;
    withTutorialFreeBuild(this.engine, () => {
      if (this.engine.clipboard) {
        const res = this.engine.pasteBlueprintAt(destAnchorGx, destAnchorGz);
        pastedCount += res.placedCount;
      }
      // Guarantee every planned tile in the stamped block is present (e.g., if a tree/rock or manual edit skipped one)
      for (let i = 0; i < stamp.machines.length; i++) {
        const m = stamp.machines[i];
        const toolId = resolveTutorialToolId(m.machineType, m.toolId);
        const existing = this.engine.getMachineAt(m.gx, m.gz);
        const existingToolId = existing
          ? (existing.variantItemId ?? CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[existing.type])
          : null;
        if (
          existing &&
          existing.type === m.machineType &&
          existingToolId === toolId &&
          existing.gx === m.gx &&
          existing.gz === m.gz
        ) {
          if (m.recipeId && existing.type === 'assembler' && existing.recipeId !== m.recipeId) {
            this.engine.setAssemblerRecipeAt(m.gx, m.gz, m.recipeId);
          }
          if (m.chestSlotLimit !== undefined && m.machineType === 'chest' && existing.chestSlotLimit !== m.chestSlotLimit) {
            this.engine.setChestSlotLimitAt(m.gx, m.gz, m.chestSlotLimit);
          }
          continue;
        }
        const placed = this.engine.placeMachine(toolId, m.gx, m.gz, m.dir, m.recipeId);
        if (placed.ok) {
          pastedCount++;
          if (m.chestSlotLimit !== undefined && m.machineType === 'chest') {
            this.engine.setChestSlotLimitAt(m.gx, m.gz, m.chestSlotLimit);
          }
        }
      }
    });

    this.machinesPlaced += pastedCount;
    this.host.onBlueprintAction?.('paste', destAnchorGx, destAnchorGz);
    this.host.onMachinePlaced?.(
      destAnchorGx,
      destAnchorGz,
      stamp.machines[0]?.machineType ?? 'furnace'
    );
    this.copyPasteStampIndex++;
    this.actionCooldownSec = 0.45;
    if (this.copyPasteStampIndex >= action.stamps.length) {
      this.advanceToNextAction();
    } else {
      this.emitSnapshotNow();
    }
  }

  private initActiveBeltDrag(action: PlannedBeltDrag): void {
    if (this.activeBeltActionRef === action) return;
    this.activeBeltActionRef = action;
    this.engine.beginHistoryBatch(`Tutorial: ${action.label}`);
    this.activeBeltPath = action.path.map((p) => ({ gx: p.gx, gz: p.gz }));
    this.activeBeltTunnels = (action.tunnels ?? []).map((t) => ({
      entry: { gx: t.entry.gx, gz: t.entry.gz },
      exit: { gx: t.exit.gx, gz: t.exit.gz },
      dir: t.dir,
    }));
    this.rebuildActiveTunnelMap();
    this.beltDragSession = null;
    this.beltDragStepIndex = 0;
  }

  private rebuildActiveTunnelMap(): void {
    this.activeTunnelByTile.clear();
    for (let i = 0; i < this.activeBeltTunnels.length; i++) {
      const pair = this.activeBeltTunnels[i];
      this.activeTunnelByTile.set(tileKey(pair.entry.gx, pair.entry.gz), {
        role: 'entry',
        pair,
      });
      this.activeTunnelByTile.set(tileKey(pair.exit.gx, pair.exit.gz), {
        role: 'exit',
        pair,
      });
    }
  }

  /**
   * Dynamically re-routes the remaining belt path around a player-placed obstacle mid-run using
   * Underground belt-capable A* routing, splicing the new path seamlessly without pausing!
   */
  private tryDynamicBeltReroute(action: PlannedBeltDrag): boolean {
    if (this.activeBeltPath.length === 0) return false;
    const goalTile = this.activeBeltPath[this.activeBeltPath.length - 1];
    const startIdx = Math.max(0, this.beltDragStepIndex - 1);
    const startTile = this.activeBeltPath[startIdx];
    if (!startTile || !goalTile) return false;

    const blocked = new Set<string>();
    // Preserve already-placed prefix tiles (except startTile itself) so the detour never loops back over itself
    for (let i = 0; i < startIdx; i++) {
      blocked.add(tileKey(this.activeBeltPath[i].gx, this.activeBeltPath[i].gz));
    }

    const rerouted = routeBeltWithTunnels(this.engine, startTile, goalTile, blocked, true, 16000);
    if (!rerouted || rerouted.path.length < 2) {
      return false;
    }

    const prefix = this.activeBeltPath.slice(0, startIdx);
    this.activeBeltPath = [...prefix, ...rerouted.path];

    // Keep tunnels strictly before startIdx and add newly routed tunnels
    const prefixSet = new Set(prefix.map((p) => tileKey(p.gx, p.gz)));
    const keptTunnels = this.activeBeltTunnels.filter(
      (t) =>
        prefixSet.has(tileKey(t.entry.gx, t.entry.gz)) &&
        prefixSet.has(tileKey(t.exit.gx, t.exit.gz))
    );
    this.activeBeltTunnels = [...keptTunnels, ...rerouted.tunnels];
    this.rebuildActiveTunnelMap();

    // Update plan's iron/copper belt path references if this drag matches them (for future self-repair)
    if (this.plan) {
      const lastOrig = action.path[action.path.length - 1];
      const lastIron = this.plan.ironBeltPath[this.plan.ironBeltPath.length - 1];
      const lastCu = this.plan.copperBeltPath[this.plan.copperBeltPath.length - 1];
      const lastIronOre = this.plan.ironOreBeltPath[this.plan.ironOreBeltPath.length - 1];
      const lastCuOre = this.plan.copperOreBeltPath[this.plan.copperOreBeltPath.length - 1];
      if (lastOrig && lastIron && lastOrig.gx === lastIron.gx && lastOrig.gz === lastIron.gz) {
        this.plan.ironBeltPath = [...this.activeBeltPath];
        this.plan.ironBeltTunnels = [...this.activeBeltTunnels];
      } else if (lastOrig && lastCu && lastOrig.gx === lastCu.gx && lastOrig.gz === lastCu.gz) {
        this.plan.copperBeltPath = [...this.activeBeltPath];
        this.plan.copperBeltTunnels = [...this.activeBeltTunnels];
      } else if (
        lastOrig &&
        lastIronOre &&
        lastOrig.gx === lastIronOre.gx &&
        lastOrig.gz === lastIronOre.gz
      ) {
        this.plan.ironOreBeltPath = [...this.activeBeltPath];
        this.plan.ironOreBeltTunnels = [...this.activeBeltTunnels];
      } else if (
        lastOrig &&
        lastCuOre &&
        lastOrig.gx === lastCuOre.gx &&
        lastOrig.gz === lastCuOre.gz
      ) {
        this.plan.copperOreBeltPath = [...this.activeBeltPath];
        this.plan.copperOreBeltTunnels = [...this.activeBeltTunnels];
      }
    }

    this.beltDragSession = null;
    // Resume from the first tile after startTile (startTile is already placed)
    this.beltDragStepIndex = startIdx + 1;
    this.dynamicBeltReroutes++;
    this.setDetail(
      `Re-routing belt around obstacle · ${action.label}`,
      'Something is in the way of this belt line, so I am weaving cleanly around it or jumping underneath with an Underground belt without demolishing anything.'
    );
    this.snapshotDirty = true;
    return true;
  }

  private stepBeltDragAction(action: PlannedBeltDrag): void {
    this.initActiveBeltDrag(action);
    const path = this.activeBeltPath;
    if (path.length === 0) {
      this.advanceToNextAction();
      return;
    }

    if (this.beltDragStepIndex >= path.length) {
      if (action.finalDirOverride !== undefined) {
        const last = path[path.length - 1];
        const lastM = this.engine.getMachineAt(last.gx, last.gz);
        if (lastM && lastM.type === 'belt') {
          this.engine.setBeltDirectionAt(last.gx, last.gz, action.finalDirOverride);
        }
      }
      this.beltDragSession = null;
      this.beltDragStepIndex = 0;
      this.advanceToNextAction();
      return;
    }

    const tile = path[this.beltDragStepIndex];
    const tunInfo = this.activeTunnelByTile.get(tileKey(tile.gx, tile.gz));

    // --- Underground belt entry / exit tile ---
    if (tunInfo) {
      const existing = this.engine.getMachineAt(tile.gx, tile.gz);
      if (existing && existing.type === 'tunnel' && existing.dir === tunInfo.pair.dir) {
        this.beltDragSession = null;
        this.beltDragStepIndex++;
        return;
      }
      if (existing && existing.type !== 'tunnel') {
        if (this.tryDynamicBeltReroute(action)) return;
        this.setStatus('paused');
        this.hasWalkTarget = false;
        this.actionDetail = `Underground belt tile blocked at (${tile.gx}, ${tile.gz}) — clear obstacle and Resume, or Take Over.`;
        this.actionThought =
          'This Underground belt spot is blocked. Clear the tile and Resume, or click Take Over to route it your way.';
        this.emitSnapshotNow();
        return;
      }

      // Batch-craft all remaining unbuilt underground belts in this belt line
      let remainingTunnels = 0;
      for (let i = this.beltDragStepIndex; i < path.length; i++) {
        const pt = path[i];
        if (this.activeTunnelByTile.has(tileKey(pt.gx, pt.gz))) {
          const m = this.engine.getMachineAt(pt.gx, pt.gz);
          if (!m || m.type !== 'tunnel') remainingTunnels++;
        }
      }
      if (!this.ensureAcquiredBuildingBudget('underground_belt', Math.max(1, remainingTunnels))) {
        return;
      }

      this.host.setSelectedTool?.('underground_belt');
      const arrived = this.setWalkGoalToGrid(tile.gx, tile.gz, 7.0, 'build');
      const tunnelThought =
        'Underground belts let items dive beneath crossing belts, pipes, or buildings and pop back up on the other side without mixing lanes!';
      if (!arrived) {
        this.setDetail(
          `${action.label} · Underground belt (${this.beltDragStepIndex}/${path.length})`,
          tunnelThought
        );
        return;
      }

      this.setDetail(
        `${action.label} · placing Underground belt (${this.beltDragStepIndex + 1}/${path.length})`,
        tunnelThought
      );
      if (this.actionCooldownSec > 0) return;

      // Ensure the surface belt immediately feeding a tunnel entry faces straight into the entry hood!
      if (tunInfo.role === 'entry' && this.beltDragStepIndex > 0) {
        const prev = path[this.beltDragStepIndex - 1];
        const prevM = this.engine.getMachineAt(prev.gx, prev.gz);
        if (
          prevM &&
          prevM.type === 'belt' &&
          Math.abs(tile.gx - prev.gx) + Math.abs(tile.gz - prev.gz) === 1
        ) {
          this.engine.setBeltDirectionAt(prev.gx, prev.gz, dirBetweenAdjacent(prev, tile));
        }
      }

      this.engine.selectedDir = tunInfo.pair.dir;
      const placed = withTutorialFreeBuild(this.engine, () =>
        this.engine.placeMachine('underground_belt', tile.gx, tile.gz, tunInfo.pair.dir)
      );
      if (placed.ok) {
        this.acquiredBudget.underground_belt = Math.max(
          0,
          (this.acquiredBudget.underground_belt ?? 1) - 1
        );
        this.machinesPlaced++;
        this.host.onMachinePlaced?.(tile.gx, tile.gz, 'tunnel');
        this.beltDragSession = null; // Fresh surface drag resumes cleanly after underground belt exit
        this.beltDragStepIndex++;
        this.actionCooldownSec = 0.28;
        this.snapshotDirty = true;
      } else if (!this.tryDynamicBeltReroute(action)) {
        this.setStatus('paused');
        this.hasWalkTarget = false;
        this.actionDetail = `Underground belt blocked (${placed.reason ?? 'obstructed'}) — clear tile and Resume.`;
        this.emitSnapshotNow();
      }
      return;
    }

    // --- Standard surface belt tile ---
    const existingTile = this.engine.getMachineAt(tile.gx, tile.gz);
    if (existingTile && existingTile.type !== 'belt') {
      // Player-placed obstacle mid-run: dynamically re-route around it via A* + Underground belts!
      if (this.tryDynamicBeltReroute(action)) {
        return;
      }
      this.setStatus('paused');
      this.hasWalkTarget = false;
      this.actionDetail = `Belt tile blocked at (${tile.gx}, ${tile.gz}) — clear obstacle and Resume, or Take Over.`;
      this.emitSnapshotNow();
      return;
    }

    // Scoped Tutorial Free Build Mode: surface transport belts place directly without pocket-crafting waits.

    const straightEndIdx = findStraightBeltRunEndIndex(
      path,
      this.beltDragStepIndex,
      this.activeTunnelByTile
    );
    const isStraightRun = isStraightBeltDragStep(
      path,
      this.beltDragStepIndex,
      straightEndIdx,
      this.activeTunnelByTile
    );

    this.host.setSelectedTool?.('transport_belt');
    const tileDist = Math.hypot(
      gridToLocalX(tile.gx) - this.heroPosScratch.x,
      gridToLocalZ(tile.gz) - this.heroPosScratch.z
    );
    if (tileDist > 7.5) {
      this.setWalkGoalToGrid(tile.gx, tile.gz, 7.5, 'build', true);
      this.setDetail(`${action.label} (${this.beltDragStepIndex}/${path.length})`, action.thought);
      return;
    }

    // On straight belt runs, keep running smoothly ahead toward the end of the straight segment
    // so belts snap down continuously as fast as the Capybara runs instead of stopping every tile.
    if (straightEndIdx > this.beltDragStepIndex) {
      const endTile = path[straightEndIdx];
      this.setWalkGoalToGrid(endTile.gx, endTile.gz, 3.5, 'build', true);
      this.targetBeacon = { gx: tile.gx, gz: tile.gz, kind: 'build' };
    } else {
      this.setWalkGoalToGrid(tile.gx, tile.gz, 7.5, 'build', true);
    }

    this.setDetail(`${action.label} (${this.beltDragStepIndex + 1}/${path.length})`, action.thought);
    if (this.actionCooldownSec > 0) return;

    const beltStepCooldown = computeTutorialBeltStepCooldownSec(isStraightRun, this.speed);

    // Check if the previous tile is adjacent & was a surface belt; if not (e.g. just exited a tunnel or rerouted), start a fresh drag segment!
    const prevTile = this.beltDragStepIndex > 0 ? path[this.beltDragStepIndex - 1] : null;
    const isAdjacentToPrev =
      prevTile !== null &&
      Math.abs(tile.gx - prevTile.gx) + Math.abs(tile.gz - prevTile.gz) === 1;

    if (!this.beltDragSession || !isAdjacentToPrev) {
      const next = path[this.beltDragStepIndex + 1];
      let segDir: CapytorioDirection = action.finalDirOverride ?? 1;
      if (next && Math.abs(next.gx - tile.gx) + Math.abs(next.gz - tile.gz) === 1) {
        segDir = dirBetweenAdjacent(tile, next);
      } else if (prevTile && isAdjacentToPrev) {
        segDir = dirBetweenAdjacent(prevTile, tile);
      }
      this.engine.selectedDir = segDir;

      // Orient adjacent predecessor belt toward this tile if we just re-routed from a previously placed belt
      if (prevTile && isAdjacentToPrev) {
        const prevM = this.engine.getMachineAt(prevTile.gx, prevTile.gz);
        if (prevM && prevM.type === 'belt') {
          this.engine.setBeltDirectionAt(prevTile.gx, prevTile.gz, dirBetweenAdjacent(prevTile, tile));
        }
      }

      if (!existingTile) {
        const placed = withTutorialFreeBuild(this.engine, () =>
          this.engine.placeMachine('transport_belt', tile.gx, tile.gz, segDir)
        );
        if (placed.ok) {
          this.acquiredBudget.transport_belt = Math.max(
            0,
            (this.acquiredBudget.transport_belt ?? 1) - 1
          );
          this.noteStreamingBeltsPlaced(1);
          this.machinesPlaced++;
          this.host.onMachinePlaced?.(tile.gx, tile.gz, 'belt');
        }
      } else if (existingTile.type === 'belt') {
        this.engine.setBeltDirectionAt(tile.gx, tile.gz, segDir);
      }
      this.beltDragSession = withTutorialFreeBuild(this.engine, () =>
        this.engine.createSmartBeltDragSession(
          'transport_belt',
          tile.gx,
          tile.gz,
          true,
          false,
          false
        )
      );
      this.beltDragStepIndex++;
      this.actionCooldownSec = beltStepCooldown;
      this.snapshotDirty = true;
      return;
    }

    const stepRes = withTutorialFreeBuild(this.engine, () =>
      this.engine.stepSmartBeltDrag(this.beltDragSession!, tile.gx, tile.gz)
    );
    if (stepRes.placedDelta > 0) {
      this.acquiredBudget.transport_belt = Math.max(
        0,
        (this.acquiredBudget.transport_belt ?? 1) - stepRes.placedDelta
      );
      this.noteStreamingBeltsPlaced(stepRes.placedDelta);
      this.machinesPlaced += stepRes.placedDelta;
      this.host.onMachinePlaced?.(tile.gx, tile.gz, 'belt');
    }
    this.beltDragStepIndex++;
    this.actionCooldownSec = beltStepCooldown;
    this.snapshotDirty = true;
  }

  private getQueuedBeltCraftCount(): number {
    let total = 0;
    for (let i = 0; i < this.engine.craftingQueue.length; i++) {
      const q = this.engine.craftingQueue[i];
      if (!q.isIntermediate && q.resultId === 'transport_belt') {
        total += q.batchesRemaining * q.resultCountPerBatch;
      }
    }
    return total;
  }

  private syncStreamingBeltCraftProgress(): void {
    if (this.streamingBeltPocketBaseline === null) return;
    const pocketNow = this.engine.getPocketItemCount('transport_belt');
    const remainingExpected = Math.max(
      0,
      this.streamingBeltCraftedExpected - this.streamingBeltCraftedCredited
    );
    const delta = Math.min(remainingExpected, Math.max(0, pocketNow - this.streamingBeltPocketBaseline));
    if (delta > 0) {
      this.acquiredBudget.transport_belt = (this.acquiredBudget.transport_belt ?? 0) + delta;
      this.machinesCrafted += delta;
      this.streamingBeltCraftedCredited += delta;
      this.streamingBeltPocketBaseline += delta;
      this.snapshotDirty = true;
    }
    if (this.getQueuedBeltCraftCount() === 0) {
      this.streamingBeltPocketBaseline = null;
      this.streamingBeltCraftedExpected = 0;
      this.streamingBeltCraftedCredited = 0;
    }
  }

  private noteStreamingBeltsPlaced(count: number): void {
    if (this.streamingBeltPocketBaseline !== null && count > 0) {
      this.streamingBeltPocketBaseline = Math.max(0, this.streamingBeltPocketBaseline - count);
    }
  }

  private stepFuelGeneratorAction(
    gx: number,
    gz: number,
    amount: number,
    label: string
  ): void {
    const gen = this.engine.getMachineAt(gx, gz);
    if (gen && (gen.type === 'generator' || gen.type === 'boiler') && gen.fuelTimer > 2.0) {
      this.advanceToNextAction();
      return;
    }
    const arrived = this.setWalkGoalToGrid(gx + 1, gz + 1, 5.5, 'build');
    if (!arrived) {
      this.setDetail(
        'Walking to Steam engine',
        'Heading over to drop starter Coal into the generator so power stays strong.'
      );
      return;
    }
    this.setDetail(
      label,
      'Loading Coal gets the generator spinning right away so every machine stays at 100% power.'
    );
    if (this.actionCooldownSec > 0) return;

    withTutorialFreeBuild(this.engine, () =>
      this.engine.insertPocketFuelToGenerator(gx, gz, amount)
    );
    this.actionCooldownSec = 0.28;
    this.advanceToNextAction();
  }

  private stepVerifyOutputAction(standTile: GridCoord, scaledDt: number): void {
    const verifyThought =
      'Every station is wired and running! Watch ore travel from drills to furnaces and through the Hub until Gears, Transport belts, Inserters, and Stone bricks fill their Iron chests.';
    const arrived = this.setWalkGoalToGrid(standTile.gx, standTile.gz, 2.5, 'view');
    if (!arrived) {
      this.setDetail('Stepping back to inspect the running starter factory', verifyThought);
      return;
    }

    this.verifyElapsedSec += scaledDt;
    const prod = this.readProductionCounts();
    this.setDetail(
      `Producing live · Gears ${prod.ironGear} · Belts ${prod.transportBelt} · Inserters ${prod.inserter}`,
      verifyThought
    );

    const chests = this.plan?.outputChests;
    const gearChestCount = chests
      ? (this.engine.getMachineAt(chests.ironGear.gx, chests.ironGear.gz)?.outputBuffer.iron_gear_wheel ?? 0)
      : prod.ironGear;
    const beltChestCount = chests
      ? (this.engine.getMachineAt(chests.transportBelt.gx, chests.transportBelt.gz)?.outputBuffer.transport_belt ?? 0)
      : prod.transportBelt;
    const insChestCount = chests
      ? (this.engine.getMachineAt(chests.inserter.gx, chests.inserter.gz)?.outputBuffer.inserter ?? 0)
      : prod.inserter;

    const longestBeltRun = Math.max(
      (this.plan?.ironOreBeltPath.length ?? 0) + (this.plan?.ironBeltPath.length ?? 0),
      (this.plan?.copperOreBeltPath.length ?? 0) + (this.plan?.copperBeltPath.length ?? 0)
    );
    const verifyTimeoutSec = Math.max(95, Math.min(180, Math.ceil(longestBeltRun / 1.55) + 25));

    const allThreeLive =
      gearChestCount >= 1 && beltChestCount >= 1 && insChestCount >= 1;
    if (allThreeLive) {
      this.finishTutorial();
    } else if (this.verifyElapsedSec >= verifyTimeoutSec) {
      const missing: string[] = [];
      if (gearChestCount < 1) missing.push('Gears');
      if (beltChestCount < 1) missing.push('Belts');
      if (insChestCount < 1) missing.push('Inserters');
      this.finishTutorial(
        `Starter factory built — ${missing.join(', ')} still warming up. Take over and inspect the belts anytime.`
      );
    }
  }

  private readProductionCounts(): StarterTutorialProductionCounts {
    if (!this.plan) {
      return { ironGear: 0, transportBelt: 0, inserter: 0, stoneBrick: 0 };
    }
    const c = this.plan.outputChests;
    const gearChest = this.engine.getMachineAt(c.ironGear.gx, c.ironGear.gz);
    const beltChest = this.engine.getMachineAt(c.transportBelt.gx, c.transportBelt.gz);
    const insChest = this.engine.getMachineAt(c.inserter.gx, c.inserter.gz);
    const stoneChest = this.engine.getMachineAt(c.stoneBrick.gx, c.stoneBrick.gz);

    let gearAsmOut = 0;
    for (let i = 0; i < this.plan.assemblerTiles.ironGear.length; i++) {
      const pt = this.plan.assemblerTiles.ironGear[i];
      const m = this.engine.getMachineAt(pt.gx, pt.gz);
      gearAsmOut += m?.outputBuffer.iron_gear_wheel ?? 0;
    }
    const beltAsm = this.engine.getMachineAt(
      this.plan.assemblerTiles.transportBelt.gx,
      this.plan.assemblerTiles.transportBelt.gz
    );
    const insAsm = this.engine.getMachineAt(
      this.plan.assemblerTiles.inserter.gx,
      this.plan.assemblerTiles.inserter.gz
    );

    return {
      ironGear: (gearChest?.outputBuffer.iron_gear_wheel ?? 0) + gearAsmOut,
      transportBelt:
        (beltChest?.outputBuffer.transport_belt ?? 0) +
        (beltAsm?.outputBuffer.transport_belt ?? 0),
      inserter:
        (insChest?.outputBuffer.inserter ?? 0) + (insAsm?.outputBuffer.inserter ?? 0),
      stoneBrick: stoneChest?.outputBuffer.stone_brick ?? 0,
    };
  }

  private maybeEmitThrottledSnapshot(realDt: number): void {
    this.snapshotEmitTimerSec += realDt;
    if (this.snapshotDirty || this.snapshotEmitTimerSec >= 0.25) {
      this.snapshotDirty = false;
      this.snapshotEmitTimerSec = 0;
      this.host.onSnapshotChanged?.(this.getSnapshot());
    }
  }

  private emitSnapshotNow(): void {
    this.snapshotDirty = false;
    this.snapshotEmitTimerSec = 0;
    this.host.onSnapshotChanged?.(this.getSnapshot());
  }
}
