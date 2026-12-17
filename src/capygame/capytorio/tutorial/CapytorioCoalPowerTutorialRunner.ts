// Stateful Interactive Autopilot Runner for the Stage 3 Coal Power Plant Tutorial
// Pure TypeScript (zero Three.js dependencies) — drives existing station adoption/repair,
// starter-lake water network tapping, real UFO & chest salvage, shortfall hand-mining/smelting,
// recursive pocket-crafting, smart Pipe + Pipe-to-ground dragging, smart Belt dragging,
// local pole cold-start verification (165 C Steam), and Main-Grid pole relay linking.

import {
  CAPYTORIO_LANDING_PAD_GX,
  CAPYTORIO_LANDING_PAD_GZ,
  CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE,
  CAPYTORIO_TILE_SIZE,
  CAPYTORIO_WORLD_ORIGIN_X,
  CAPYTORIO_WORLD_ORIGIN_Z,
  RECIPE_BY_ID,
  doesCapytorioMachineRequireElectricPower,
  getCapytorioFootprint,
  isCapytorioElectricPoleVariant,
  isCapytorioStorageChest,
  type CapytorioDirection,
  type CapytorioItemId,
  type CapytorioMachineType,
  type CapytorioRecipeId,
} from '../core/CapytorioData';
import {
  capytorioGridToWorldX,
  capytorioGridToWorldZ,
  worldToCapytorioGridX,
  worldToCapytorioGridZ,
  type CapytorioFactoryEngine,
  type SmartBeltDragSession,
} from '../sim/CapytorioFactoryEngine';
import type { SmartPipeDragSession } from '../core/CapytorioSmartDragPlanner';
import {
  CAPYTORIO_BOILER_WATER_RATE_PER_SEC,
  CAPYTORIO_STEAM_ENGINE_MAX_POWER_MW,
  oppositeFluidDir,
} from '../networks/CapytorioFluidNetwork';
import { isCapytorioWaterTerrain, sampleCapytorioBaseResource, sampleCapytorioTerrain } from '../mapgen/CapytorioTerrainGen';
import {
  tileKey,
  withTutorialFreeBuild,
  type GridCoord,
  type PlannedBeltDrag,
  type PlannedMachineBuild,
  type PlannedTunnelPair,
  type StarterResourceType,
} from './CapytorioTutorialSpatialCore';
import { isCapytorioMachineSolid } from '../../engine/SurfaceCollisionMath';
import {
  findNearestWalkableHeroTile,
  findSafeTutorialStandTile,
  hasClearHeroLineOfSight,
  isHeroInFootprintOrPlannedSolid,
  routeWalkableHeroPath,
} from './CapytorioTutorialRouters';
import {
  planCoalPowerTutorialForEngine,
  planPoleRelayChain,
  type CoalPowerTutorialAction,
  type CoalPowerTutorialPlan,
  type PlannedPipeDrag,
  type PlannedPoleRelay,
} from './CapytorioCoalPowerTutorialPlanner';
import type { TutorialElectricPoleId } from './CapytorioTutorialPowerRouter';
import {
  collectUpcomingPlannedSolidKeys,
  computeRawMaterialsForItem,
  computeTutorialActionCooldownDt,
  computeTutorialBeltStepCooldownSec,
  computeTutorialReadingHoldSec,
  findStraightBeltRunEndIndex,
  isComplexTutorialMachineType,
  isStraightBeltDragStep,
  isValidStarterTutorialSpeed,
  syncTutorialAutopilotEngineState,
  TutorialBeltOrangeCleaner,
  type CapytorioAutopilotRunner,
  type StarterTutorialBeaconKind,
  type StarterTutorialCoalPowerTelemetry,
  type StarterTutorialHost,
  type StarterTutorialSnapshot,
  type StarterTutorialSpeed,
  type StarterTutorialStatus,
  type StarterTutorialTargetBeacon,
  type StarterTutorialWalkTarget,
  type TutorialBuildFootprint,
  type TutorialZoneOverlayRect,
} from './CapytorioTutorialRunnerCore';
import { buildTutorialArchitecturalZoneOverlay } from './CapytorioTutorialSpinePlanner';

const PLACE_REACH_TILES = 7.5;

function gridToHeroLocalX(gx: number): number {
  return capytorioGridToWorldX(gx) - CAPYTORIO_WORLD_ORIGIN_X;
}

function gridToHeroLocalZ(gz: number): number {
  return capytorioGridToWorldZ(gz) - CAPYTORIO_WORLD_ORIGIN_Z;
}

function resolveToolId(
  machineType: CapytorioMachineType,
  explicitToolId?: CapytorioItemId
): CapytorioItemId {
  return explicitToolId ?? CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[machineType];
}

export class CapytorioCoalPowerTutorialRunner implements CapytorioAutopilotRunner {
  private readonly engine: CapytorioFactoryEngine;
  private readonly host: StarterTutorialHost;

  private plan: CoalPowerTutorialPlan | null = null;
  private status: StarterTutorialStatus = 'idle';
  private speed: StarterTutorialSpeed = 1;
  private phaseIndex: number = 0;
  private actionIndex: number = 0;
  private actionDetail: string = 'Ready to build Coal Power Plant';
  private actionThought: string =
    'A Coal Power Plant turns shoreline Water and Coal into 3.6 MW of reliable 165°C Steam power.';
  private targetBeacon: StarterTutorialTargetBeacon | null = null;
  private blockedReason: string | null = null;

  private machinesCrafted: number = 0;
  private machinesFromUfo: number = 0;
  private machinesPlaced: number = 0;
  private oreHandMined: number = 0;

  // Walk path, action pacing, reading pauses & step undo checkpoints
  private walkWaypoints: GridCoord[] = [];
  private walkWaypointIdx: number = 0;
  // LOS lookahead memo: the result depends only on hero tile, path ref/index and topology revision.
  private losMemoGx = Number.NaN;
  private losMemoGz = Number.NaN;
  private losMemoIdx = -1;
  private losMemoTopoRev = -1;
  private losMemoPath: GridCoord[] | null = null;
  private walkGoalTile: GridCoord | null = null;
  private settledBuildGoalGx: number = Number.NaN;
  private settledBuildGoalGz: number = Number.NaN;
  private actionCooldown: number = 0;
  private readHoldSec: number = 0;
  private verifyElapsed: number = 0;
  private handMineDone: number = 0;
  private currentActionHistoryStart: number = 0;
  private undoSteps: Array<{
    phaseIndex: number;
    actionIndex: number;
    machinesPlaced: number;
    actionLabel: string;
    historyCountBefore: number;
  }> = [];

  // Active drag state
  private dragCursorIdx: number = 0;
  private activePipeSession: SmartPipeDragSession | null = null;
  private activeBeltSession: SmartBeltDragSession | null = null;
  private tunnelEntryMap = new Map<string, PlannedTunnelPair>();
  private tunnelExitSet = new Set<string>();

  private extraGridRelayAttempted: boolean = false;
  private pausedAtTopologyRevision: number | null = null;
  private cachedZoneOverlayRev = -1;
  private cachedZoneOverlay: readonly TutorialZoneOverlayRect[] | null = null;

  // Reusable zero-allocation scratch structs & shared belt orange hygiene
  private readonly heroPosScratch = { x: 0, z: 0 };
  private readonly walkTargetScratch: StarterTutorialWalkTarget = {
    localX: 0,
    localZ: 0,
    arriveRadius: 0.75,
  };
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
      ensureHeroNear: (gx, gz, reachTiles) => this.ensureWalkNear(gx, gz, reachTiles),
      onBeacon: (gx, gz, kind) => this.setBeacon(gx, gz, kind),
      onDetail: (detail) => {
        this.actionDetail = detail;
      },
    };
  }

  private setStatus(next: StarterTutorialStatus): void {
    this.status = next;
    syncTutorialAutopilotEngineState(this.engine, next === 'running');
  }

  public start(): StarterTutorialSnapshot {
    this.resetRuntimeState();
    this.beltOrangeCleaner.reset();
    const planned = planCoalPowerTutorialForEngine(this.engine);
    if (!planned.ok) {
      this.plan = null;
      this.setStatus('blocked');
      this.blockedReason = planned.reason;
      this.actionDetail = planned.reason;
      this.actionThought =
        'Steam power needs reachable shoreline Water and a Coal patch. Try opening World Gen to adjust Water or Coal settings.';
      const snap = this.getSnapshot();
      this.host.onSnapshotChanged?.(snap);
      return snap;
    }

    this.plan = planned.plan;
    this.setStatus('running');
    this.phaseIndex = 0;
    this.actionIndex = 0;
    this.blockedReason = null;
    this.pausedAtTopologyRevision = null;
    this.cachedZoneOverlayRev = -1;
    this.cachedZoneOverlay = null;
    this.prepareCurrentAction(true);
    const snap = this.getSnapshot();
    this.host.onPhaseAdvanced?.(0, this.plan.phases[0]?.title ?? 'Coal Power Plant');
    this.host.onSnapshotChanged?.(snap);
    return snap;
  }

  public pause(): void {
    this.engine.commitHistoryBatch();
    if (this.status === 'running') {
      if (this.pausedAtTopologyRevision === null) {
        this.pausedAtTopologyRevision = this.engine.topologyRevision;
      }
      this.setStatus('paused');
      this.clearWalk();
      this.host.onSnapshotChanged?.(this.getSnapshot());
    }
  }

  public pauseByManualInput(): void {
    this.engine.commitHistoryBatch();
    if (this.status === 'running' || this.status === 'paused_by_distance') {
      if (this.pausedAtTopologyRevision === null) {
        this.pausedAtTopologyRevision = this.engine.topologyRevision;
      }
      this.setStatus('paused_by_input');
      this.clearWalk();
      this.host.onSnapshotChanged?.(this.getSnapshot());
    }
  }

  public pauseByDistance(): void {
    this.engine.commitHistoryBatch();
    if (this.status === 'running') {
      if (this.pausedAtTopologyRevision === null) {
        this.pausedAtTopologyRevision = this.engine.topologyRevision;
      }
      this.setStatus('paused_by_distance');
      this.clearWalk();
      this.host.onSnapshotChanged?.(this.getSnapshot());
    }
  }

  public resume(): void {
    if (
      this.status === 'paused' ||
      this.status === 'paused_by_input' ||
      this.status === 'paused_by_distance'
    ) {
      const editDetected =
        this.pausedAtTopologyRevision !== null &&
        this.engine.topologyRevision !== this.pausedAtTopologyRevision;
      this.pausedAtTopologyRevision = null;
      if (editDetected) {
        this.replanAfterManualEdit();
        return;
      }
      this.setStatus('running');
      this.clearWalk();
      this.host.onSnapshotChanged?.(this.getSnapshot());
    }
  }

  private replanAfterManualEdit(): void {
    this.clearWalk();
    this.beltOrangeCleaner.reset();
    this.undoSteps = [];
    this.activePipeSession = null;
    this.activeBeltSession = null;
    this.dragCursorIdx = 0;
    this.tunnelEntryMap.clear();
    this.tunnelExitSet.clear();
    this.handMineDone = 0;
    this.actionCooldown = 0;
    this.readHoldSec = 0;
    this.verifyElapsed = 0;
    this.cachedZoneOverlayRev = -1;
    const planned = planCoalPowerTutorialForEngine(this.engine);
    if (!planned.ok) {
      this.plan = null;
      this.setStatus('blocked');
      this.blockedReason = planned.reason;
      this.actionDetail = planned.reason;
      this.targetBeacon = null;
      this.host.onSnapshotChanged?.(this.getSnapshot());
      return;
    }
    this.plan = planned.plan;
    this.phaseIndex = 0;
    this.actionIndex = 0;
    this.blockedReason = null;
    this.setStatus('running');
    this.prepareCurrentAction(true);
    this.actionDetail = 'Factory edited while paused — replanned remaining Coal Power steps.';
    this.host.onSnapshotChanged?.(this.getSnapshot());
  }

  public getArchitecturalZoneOverlay(): readonly TutorialZoneOverlayRect[] | null {
    if (this.status === 'idle' || this.status === 'completed') return null;
    const rev = this.engine.topologyRevision;
    if (rev !== this.cachedZoneOverlayRev) {
      this.cachedZoneOverlayRev = rev;
      this.cachedZoneOverlay = buildTutorialArchitecturalZoneOverlay(this.engine);
    }
    return this.cachedZoneOverlay;
  }

  public setSpeed(speed: StarterTutorialSpeed): void {
    if (!isValidStarterTutorialSpeed(speed)) return;
    this.speed = speed;
    if (speed >= 4) {
      this.readHoldSec = 0;
    }
    this.host.onSnapshotChanged?.(this.getSnapshot());
  }

  public stop(): void {
    this.engine.commitHistoryBatch();
    this.setStatus('idle');
    this.plan = null;
    this.targetBeacon = null;
    this.undoSteps = [];
    this.pausedAtTopologyRevision = null;
    this.cachedZoneOverlayRev = -1;
    this.cachedZoneOverlay = null;
    this.clearWalk();
    this.host.onSnapshotChanged?.(this.getSnapshot());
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
      return this.currentAction()?.label ?? 'Coal Power Step';
    }
    return this.undoSteps[this.undoSteps.length - 1]?.actionLabel ?? null;
  }

  public undoLastStep(): { ok: boolean; label: string; changedCount: number } {
    if (this.status === 'idle' || !this.plan) {
      return { ok: false, label: '', changedCount: 0 };
    }
    this.engine.commitHistoryBatch();

    if (this.engine.getUndoCount() > this.currentActionHistoryStart) {
      const cur = this.currentAction();
      let changedCount = 0;
      while (this.engine.getUndoCount() > this.currentActionHistoryStart) {
        const res = this.engine.undoLastAction();
        if (!res.ok) break;
        changedCount += res.changedCount;
      }
      this.actionCooldown = 0;
      this.readHoldSec = 0;
      this.setStatus('paused');
      this.pausedAtTopologyRevision = this.engine.topologyRevision;
      this.prepareCurrentAction(false);
      const label = cur?.label ?? 'Current Coal Power Step';
      this.actionDetail = `Undid: ${label} · Press Resume to replay or Undo again.`;
      this.actionThought =
        cur?.thought ??
        'Stepping back lets you watch that placement again slowly, or try placing it yourself!';
      this.host.onSnapshotChanged?.(this.getSnapshot());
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
    this.machinesPlaced = rec.machinesPlaced;
    this.actionCooldown = 0;
    this.readHoldSec = 0;
    this.setStatus('paused');
    this.pausedAtTopologyRevision = this.engine.topologyRevision;
    this.prepareCurrentAction(false);
    this.currentActionHistoryStart = Math.min(rec.historyCountBefore, this.engine.getUndoCount());
    this.actionDetail = `Undid: ${rec.actionLabel} · Press Resume to replay or Undo again.`;
    const rewound = this.currentAction();
    this.actionThought =
      rewound?.thought ??
      'We rewound the previous build step. Press Resume whenever you want to watch it replay!';
    this.host.onSnapshotChanged?.(this.getSnapshot());
    return { ok: true, label: rec.actionLabel, changedCount };
  }

  public getStatus(): StarterTutorialStatus {
    return this.status;
  }

  public getPlan(): CoalPowerTutorialPlan | null {
    return this.plan;
  }

  public isRunning(): boolean {
    return this.status === 'running';
  }

  public getSpeed(): StarterTutorialSpeed {
    return this.speed;
  }

  public isAwaitingLiveSimulation(): boolean {
    if (this.status !== 'running' || !this.plan) return true;
    const act = this.currentAction();
    if (!act) return false;
    return act.kind === 'hand_mine' || act.kind === 'collect_ufo';
  }

  public getTargetBeacon(): StarterTutorialTargetBeacon | null {
    return this.targetBeacon;
  }

  private computeActiveStraightRunRemainingMeters(): number {
    const act = this.currentAction();
    if (!act || (act.kind !== 'drag_pipe_line' && act.kind !== 'drag_belt_line')) return 0;
    if (this.dragCursorIdx >= act.path.length) return 0;
    const straightEndIdx = findStraightBeltRunEndIndex(
      act.path,
      this.dragCursorIdx,
      this.tunnelEntryMap
    );
    if (straightEndIdx <= this.dragCursorIdx) return 0;
    const endPt = act.path[straightEndIdx];
    const ex = gridToHeroLocalX(endPt.gx);
    const ez = gridToHeroLocalZ(endPt.gz);
    return Math.hypot(ex - this.heroPosScratch.x, ez - this.heroPosScratch.z);
  }

  public getWalkTarget(): StarterTutorialWalkTarget | null {
    if (this.status !== 'running' || this.readHoldSec > 0) return null;
    this.host.getHeroLocalPos(this.heroPosScratch);
    const straightRem = this.computeActiveStraightRunRemainingMeters();
    if (this.walkWaypointIdx < this.walkWaypoints.length) {
      const wp = this.walkWaypoints[this.walkWaypointIdx];
      const nextX = gridToHeroLocalX(wp.gx);
      const nextZ = gridToHeroLocalZ(wp.gz);
      let rem = Math.hypot(nextX - this.heroPosScratch.x, nextZ - this.heroPosScratch.z);
      let prevX = nextX;
      let prevZ = nextZ;
      for (let i = this.walkWaypointIdx + 1; i < this.walkWaypoints.length; i++) {
        const w = this.walkWaypoints[i];
        const wx = gridToHeroLocalX(w.gx);
        const wz = gridToHeroLocalZ(w.gz);
        rem += Math.hypot(wx - prevX, wz - prevZ);
        prevX = wx;
        prevZ = wz;
      }
      this.walkTargetScratch.localX = nextX;
      this.walkTargetScratch.localZ = nextZ;
      this.walkTargetScratch.arriveRadius =
        this.walkWaypointIdx === this.walkWaypoints.length - 1 ? 0.85 : 1.05;
      this.walkTargetScratch.remainingMeters = Math.max(rem, straightRem);
      return this.walkTargetScratch;
    }
    if (this.walkGoalTile) {
      const gx = gridToHeroLocalX(this.walkGoalTile.gx);
      const gz = gridToHeroLocalZ(this.walkGoalTile.gz);
      this.walkTargetScratch.localX = gx;
      this.walkTargetScratch.localZ = gz;
      this.walkTargetScratch.arriveRadius = 0.95;
      this.walkTargetScratch.remainingMeters = Math.max(
        Math.hypot(gx - this.heroPosScratch.x, gz - this.heroPosScratch.z),
        straightRem
      );
      return this.walkTargetScratch;
    }
    return null;
  }

  private resetRuntimeState(): void {
    this.phaseIndex = 0;
    this.actionIndex = 0;
    this.machinesCrafted = 0;
    this.machinesFromUfo = 0;
    this.machinesPlaced = 0;
    this.oreHandMined = 0;
    this.actionCooldown = 0;
    this.readHoldSec = 0;
    this.verifyElapsed = 0;
    this.handMineDone = 0;
    this.currentActionHistoryStart = 0;
    this.undoSteps = [];
    this.dragCursorIdx = 0;
    this.activePipeSession = null;
    this.activeBeltSession = null;
    this.tunnelEntryMap.clear();
    this.tunnelExitSet.clear();
    this.extraGridRelayAttempted = false;
    this.settledBuildGoalGx = Number.NaN;
    this.settledBuildGoalGz = Number.NaN;
    this.clearWalk();
  }

  private clearWalk(): void {
    this.walkWaypoints = [];
    this.losMemoPath = null;
    this.walkWaypointIdx = 0;
    this.walkGoalTile = null;
  }

  private getHeroGridTile(): GridCoord {
    this.host.getHeroLocalPos(this.heroPosScratch);
    return {
      gx: worldToCapytorioGridX(CAPYTORIO_WORLD_ORIGIN_X + this.heroPosScratch.x),
      gz: worldToCapytorioGridZ(CAPYTORIO_WORLD_ORIGIN_Z + this.heroPosScratch.z),
    };
  }

  private distHeroToTile(gx: number, gz: number): number {
    this.host.getHeroLocalPos(this.heroPosScratch);
    const tx = gridToHeroLocalX(gx);
    const tz = gridToHeroLocalZ(gz);
    return Math.hypot(tx - this.heroPosScratch.x, tz - this.heroPosScratch.z) / CAPYTORIO_TILE_SIZE;
  }

  private advanceWalkProgress(): void {
    if (this.walkWaypointIdx >= this.walkWaypoints.length) return;
    this.host.getHeroLocalPos(this.heroPosScratch);
    while (this.walkWaypointIdx < this.walkWaypoints.length) {
      const wp = this.walkWaypoints[this.walkWaypointIdx];
      const wx = gridToHeroLocalX(wp.gx);
      const wz = gridToHeroLocalZ(wp.gz);
      const dist = Math.hypot(wx - this.heroPosScratch.x, wz - this.heroPosScratch.z);
      const threshold =
        this.walkWaypointIdx === this.walkWaypoints.length - 1 ? 1.25 : 1.55;
      if (dist <= threshold) {
        this.walkWaypointIdx++;
      } else {
        break;
      }
    }
    // Use true continuous hero coordinates for LOS shortcut checks
    const floatGx = this.heroPosScratch.x / CAPYTORIO_TILE_SIZE;
    const floatGz = this.heroPosScratch.z / CAPYTORIO_TILE_SIZE;
    const hgx = Math.round(floatGx);
    const hgz = Math.round(floatGz);
    if (this.walkWaypointIdx < this.walkWaypoints.length - 1) {
      const topoRev = this.engine.topologyRevision;
      if (
        hgx !== this.losMemoGx ||
        hgz !== this.losMemoGz ||
        this.walkWaypointIdx !== this.losMemoIdx ||
        this.walkWaypoints !== this.losMemoPath ||
        topoRev !== this.losMemoTopoRev
      ) {
        for (let j = this.walkWaypoints.length - 1; j > this.walkWaypointIdx; j--) {
          const cand = this.walkWaypoints[j];
          if (hasClearHeroLineOfSight(this.engine, floatGx, floatGz, cand.gx, cand.gz, 0.44)) {
            this.walkWaypointIdx = j;
            break;
          }
        }
        this.losMemoGx = hgx;
        this.losMemoGz = hgz;
        this.losMemoIdx = this.walkWaypointIdx;
        this.losMemoPath = this.walkWaypoints;
        this.losMemoTopoRev = topoRev;
      }
    }
  }

  private readonly upcomingSolidKeysScratch = new Set<string>();
  private upcomingSolidCachePlan: unknown = null;
  private upcomingSolidCachePhase: number = -1;
  private upcomingSolidCacheAction: number = -1;
  private walkPathTopoRev: number = -1;
  private walkStuckCalls: number = 0;
  private walkLastX: number = Number.NaN;
  private walkLastZ: number = Number.NaN;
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

  private ensureWalkNear(
    targetGx: number,
    targetGz: number,
    reachTiles: number,
    settleBuildAim: boolean = false,
    buildFootprint?: TutorialBuildFootprint | null
  ): boolean {
    this.advanceWalkProgress();
    this.host.getHeroLocalPos(this.heroPosScratch);
    const floatGx = this.heroPosScratch.x / CAPYTORIO_TILE_SIZE;
    const floatGz = this.heroPosScratch.z / CAPYTORIO_TILE_SIZE;
    const fpGx = buildFootprint ? buildFootprint.gx : targetGx;
    const fpGz = buildFootprint ? buildFootprint.gz : targetGz;
    const fpW = buildFootprint ? buildFootprint.w : 1;
    const fpH = buildFootprint ? buildFootprint.h : 1;
    const isSolidBuild = buildFootprint ? buildFootprint.isSolid !== false : false;
    const targetCx = fpGx + (fpW - 1) * 0.5;
    const targetCz = fpGz + (fpH - 1) * 0.5;
    const dist = Math.hypot(floatGx - targetCx, floatGz - targetCz);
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

    const atChosenStand =
      this.walkGoalTile != null &&
      Math.hypot(floatGx - this.walkGoalTile.gx, floatGz - this.walkGoalTile.gz) <= 0.85;

    if (dist <= reachTiles && !inCurrentFootprint && (!inUpcomingSolid || atChosenStand)) {
      const wasWalking = this.walkGoalTile !== null || this.walkWaypointIdx < this.walkWaypoints.length;
      this.clearWalk();
      this.walkStuckCalls = 0;
      if (
        wasWalking &&
        settleBuildAim &&
        this.speed < 4 &&
        (this.settledBuildGoalGx !== targetGx || this.settledBuildGoalGz !== targetGz)
      ) {
        // Gentle one-shot aim-and-settle beat when arriving at a build site so placements feel deliberate
        this.settledBuildGoalGx = targetGx;
        this.settledBuildGoalGz = targetGz;
        this.actionCooldown = Math.max(this.actionCooldown, 0.16);
      }
      return true;
    }

    const topoRev = this.engine.topologyRevision;
    let stalled = false;
    if (this.walkWaypointIdx < this.walkWaypoints.length) {
      if (!Number.isFinite(this.walkLastX)) {
        this.walkLastX = this.heroPosScratch.x;
        this.walkLastZ = this.heroPosScratch.z;
        this.walkStuckCalls = 0;
      } else {
        this.walkStuckCalls++;
        if (this.walkStuckCalls >= 12) {
          const movedM = Math.hypot(
            this.heroPosScratch.x - this.walkLastX,
            this.heroPosScratch.z - this.walkLastZ
          );
          this.walkLastX = this.heroPosScratch.x;
          this.walkLastZ = this.heroPosScratch.z;
          this.walkStuckCalls = 0;
          if (movedM < 0.18) stalled = true;
        }
      }
    }

    if (
      !stalled &&
      this.walkPathTopoRev === topoRev &&
      this.walkGoalTile &&
      Math.hypot(this.walkGoalTile.gx - targetCx, this.walkGoalTile.gz - targetCz) <= reachTiles + 0.5 &&
      this.walkWaypointIdx < this.walkWaypoints.length
    ) {
      return false;
    }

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

    if (
      dist <= reachTiles &&
      !inCurrentFootprint &&
      safeStand != null &&
      Math.hypot(floatGx - safeStand.gx, floatGz - safeStand.gz) <= 0.85
    ) {
      this.clearWalk();
      return true;
    }

    const heroTile = this.getHeroGridTile();
    const stand =
      safeStand ??
      findNearestWalkableHeroTile(
        this.engine,
        targetGx,
        targetGz,
        heroTile.gx - targetGx,
        heroTile.gz - targetGz,
        6
      ) ?? {
        gx: targetGx,
        gz: targetGz,
      };
    this.startFloatScratch.x = floatGx;
    this.startFloatScratch.z = floatGz;
    const path = routeWalkableHeroPath(
      this.engine,
      heroTile,
      stand,
      safeStand ? 0 : 1,
      6500,
      this.startFloatScratch
    );
    this.walkPathTopoRev = topoRev;
    this.walkLastX = this.heroPosScratch.x;
    this.walkLastZ = this.heroPosScratch.z;
    this.walkStuckCalls = 0;
    if (path && path.length > 0) {
      this.walkWaypoints = path;
      this.walkWaypointIdx = 0;
      this.walkGoalTile = stand;
    } else {
      this.walkWaypoints = [stand];
      this.walkWaypointIdx = 0;
      this.walkGoalTile = stand;
    }
    return false;
  }

  private setBeacon(gx: number, gz: number, kind: StarterTutorialBeaconKind): void {
    this.targetBeacon = { gx, gz, kind };
  }

  private currentAction(): CoalPowerTutorialAction | null {
    if (!this.plan) return null;
    const phase = this.plan.phases[this.phaseIndex];
    if (!phase) return null;
    return phase.actions[this.actionIndex] ?? null;
  }

  private prepareCurrentAction(enteredNewPhase: boolean = false): void {
    this.dragCursorIdx = 0;
    this.activePipeSession = null;
    this.activeBeltSession = null;
    this.tunnelEntryMap.clear();
    this.tunnelExitSet.clear();
    this.verifyElapsed = 0;
    this.handMineDone = 0;
    this.settledBuildGoalGx = Number.NaN;
    this.settledBuildGoalGz = Number.NaN;
    this.clearWalk();
    this.currentActionHistoryStart = this.engine.getUndoCount();

    const act = this.currentAction();
    if (!act) return;

    this.actionDetail = act.label;
    this.actionThought =
      act.thought ??
      this.plan?.phases[this.phaseIndex]?.summary ??
      this.actionThought;
    const isComplexStep =
      act.kind === 'drag_pipe_line' ||
      act.kind === 'drag_belt_line' ||
      act.kind === 'place_pole_relay' ||
      act.kind === 'fuel_generator' ||
      (act.kind === 'place_machine' &&
        (isComplexTutorialMachineType(act.machineType) ||
          (act.toolId !== undefined && isComplexTutorialMachineType(act.toolId))));

    if (this.status === 'running') {
      if (enteredNewPhase) {
        this.readHoldSec = computeTutorialReadingHoldSec('new_phase', this.speed);
      } else if (isComplexStep) {
        this.readHoldSec = computeTutorialReadingHoldSec('complex_step', this.speed);
      }
    }

    if (act.kind === 'drag_pipe_line' || act.kind === 'drag_belt_line') {
      this.engine.beginHistoryBatch(`Tutorial: ${act.label}`);
      const tunnels = act.tunnels ?? [];
      for (const t of tunnels) {
        this.tunnelEntryMap.set(tileKey(t.entry.gx, t.entry.gz), t);
        this.tunnelExitSet.add(tileKey(t.exit.gx, t.exit.gz));
      }
      if (act.path.length > 0) {
        this.setBeacon(act.path[0].gx, act.path[0].gz, 'build');
      }
    } else if (act.kind === 'place_machine') {
      this.setBeacon(act.gx, act.gz, 'build');
    } else if (act.kind === 'place_pole_relay') {
      this.engine.beginHistoryBatch(`Tutorial: ${act.label}`);
      if (act.poles.length > 0) this.setBeacon(act.poles[0].gx, act.poles[0].gz, 'build');
    } else if (act.kind === 'hand_mine') {
      this.setBeacon(act.tile.gx, act.tile.gz, 'mine');
    } else if (act.kind === 'fuel_generator') {
      this.setBeacon(act.gx, act.gz, 'smelt');
    } else if (act.kind === 'collect_ufo') {
      this.setBeacon(CAPYTORIO_LANDING_PAD_GX, CAPYTORIO_LANDING_PAD_GZ, 'pad');
    } else if (act.kind === 'survey_note') {
      this.setBeacon(act.targetTile.gx, act.targetTile.gz, 'view');
    } else if (act.kind === 'verify_cold_start' || act.kind === 'verify_coal_power_grid') {
      this.setBeacon(act.standTile.gx, act.standTile.gz, 'view');
    }
  }

  private advanceAction(): void {
    if (!this.plan) return;
    this.engine.commitHistoryBatch();
    const finished = this.currentAction();
    if (finished) {
      this.undoSteps.push({
        phaseIndex: this.phaseIndex,
        actionIndex: this.actionIndex,
        machinesPlaced: this.machinesPlaced,
        actionLabel: finished.label,
        historyCountBefore: Math.min(this.currentActionHistoryStart, this.engine.getUndoCount()),
      });
    }

    this.actionIndex++;
    let enteredNewPhase = false;
    const curPhase = this.plan.phases[this.phaseIndex];
    if (!curPhase || this.actionIndex >= curPhase.actions.length) {
      this.phaseIndex++;
      this.actionIndex = 0;
      enteredNewPhase = true;
      if (this.phaseIndex >= this.plan.phases.length) {
        this.setStatus('completed');
        this.targetBeacon = null;
        this.clearWalk();
        const totalMw = (
          this.plan.steamEngineTiles.length * CAPYTORIO_STEAM_ENGINE_MAX_POWER_MW
        ).toFixed(1);
        this.actionDetail =
          this.plan.mode === 'already_healthy'
            ? 'Existing Coal Power Station verified — online & linked to Main Grid!'
            : this.plan.mode === 'expand_existing'
              ? `Coal Power Plant expanded — ${this.plan.boilerTiles.length} Boilers & ${this.plan.steamEngineTiles.length} Steam engines (${totalMw} MW) online!`
              : this.plan.mode === 'repair_existing'
                ? 'Existing Coal Power Station repaired — Steam power online & linked!'
                : `Coal Power Plant online — ${totalMw} MW Steam power synced to Main Grid!`;
        this.actionThought =
          `Your Coal Power Plant is self-sustaining: zero-electricity Offshore water + self-powering Burner Coal mine + ${this.plan.boilerTiles.length}:${this.plan.steamEngineTiles.length} Boilers-to-Steam engines = ${totalMw} MW of steady factory power!`;
        const snap = this.getSnapshot();
        this.host.onSnapshotChanged?.(snap);
        this.host.onCompleted?.(snap);
        return;
      }
      const nextPhase = this.plan.phases[this.phaseIndex];
      this.host.onPhaseAdvanced?.(this.phaseIndex, nextPhase.title);
    }
    this.prepareCurrentAction(enteredNewPhase);
    this.host.onSnapshotChanged?.(this.getSnapshot());
  }

  /**
   * Tutorials always execute placements in scoped Free Build Mode (`withTutorialFreeBuild`),
   * so they never wait for pocket-crafting or depend on starter/UFO items.
   */
  private ensureItemInPocket(
    _toolId: CapytorioItemId,
    _needCount: number = 1,
    _craftBatchTarget: number = 1
  ): boolean {
    return true;
  }

  public tick(dtSeconds: number): StarterTutorialSnapshot {
    if (this.status !== 'running' || !this.plan) {
      return this.getSnapshot();
    }

    const clampedDt = Math.max(0.001, Math.min(0.25, dtSeconds));
    const effDt = clampedDt * this.speed;

    if (this.readHoldSec > 0) {
      this.readHoldSec = Math.max(
        0,
        this.readHoldSec - clampedDt * Math.max(0.45, this.speed)
      );
      return this.getSnapshot();
    }

    if (this.actionCooldown > 0) {
      this.actionCooldown = Math.max(
        0,
        this.actionCooldown - computeTutorialActionCooldownDt(clampedDt, this.speed)
      );
    }

    const act = this.currentAction();
    if (!act) {
      this.advanceAction();
      return this.getSnapshot();
    }

    this.host.getHeroLocalPos(this.heroPosScratch);
    const heroGx = worldToCapytorioGridX(this.heroPosScratch.x + CAPYTORIO_WORLD_ORIGIN_X);
    const heroGz = worldToCapytorioGridZ(this.heroPosScratch.z + CAPYTORIO_WORLD_ORIGIN_Z);
    const allowOrangeDetour =
      this.beltOrangeCleaner.isDetourActive() ||
      (act.kind !== 'drag_belt_line' && act.kind !== 'drag_pipe_line') ||
      this.dragCursorIdx === 0;
    if (
      this.beltOrangeCleaner.step(
        heroGx,
        heroGz,
        PLACE_REACH_TILES,
        effDt,
        allowOrangeDetour,
        this.beltOrangeCleanerCallbacks
      )
    ) {
      return this.getSnapshot();
    }

    switch (act.kind) {
      case 'survey_note': {
        this.verifyElapsed += effDt;
        const noteDelay = computeTutorialReadingHoldSec('complex_step', this.speed) > 0 ? 0.45 : 0;
        if (noteDelay > 0) this.ensureWalkNear(act.targetTile.gx, act.targetTile.gz, 18);
        if (this.verifyElapsed >= noteDelay && this.actionCooldown <= 0) {
          this.advanceAction();
        }
        break;
      }

      case 'collect_ufo': {
        this.actionDetail = 'Tutorial Free Build Mode — skipping UFO salvage';
        this.advanceAction();
        break;
      }

      case 'place_machine': {
        this.tickPlaceMachine(act);
        break;
      }

      case 'drag_pipe_line': {
        this.tickDragPipeLine(act);
        break;
      }

      case 'drag_belt_line': {
        this.tickDragBeltLine(act);
        break;
      }

      case 'place_pole_relay': {
        this.tickPlacePoleRelay(act);
        break;
      }

      case 'hand_mine': {
        this.actionDetail = `Tutorial Free Build Mode — skipping ${act.resource} hand-mining`;
        this.advanceAction();
        break;
      }

      case 'fuel_generator': {
        this.setBeacon(act.gx, act.gz, 'smelt');
        if (!this.ensureWalkNear(act.gx, act.gz, PLACE_REACH_TILES, true)) break;
        if (this.actionCooldown > 0) break;
        const targetMachine = this.engine.getMachineAt(act.gx, act.gz);
        const inserted = withTutorialFreeBuild(this.engine, () =>
          this.engine.insertPocketFuelToGenerator(act.gx, act.gz, act.amount)
        );
        if (inserted > 0) {
          this.actionDetail =
            targetMachine?.type === 'drill'
              ? `Seeded Burner mining drill with ${inserted} Coal!`
              : `Loaded ${inserted} Coal into Boiler!`;
          if (act.thought) this.actionThought = act.thought;
        }
        this.actionCooldown = 0.28;
        this.advanceAction();
        break;
      }

      case 'verify_cold_start': {
        this.tickVerifyColdStart(act, effDt);
        break;
      }

      case 'verify_coal_power_grid': {
        this.tickVerifyCoalPowerGrid(act, effDt);
        break;
      }
    }

    const snap = this.getSnapshot();
    this.host.onSnapshotChanged?.(snap);
    return snap;
  }

  private tickPlaceMachine(act: PlannedMachineBuild): void {
    const toolId = resolveToolId(act.machineType, act.toolId);

    // If identical machine already sits at target tile, adopt and advance!
    const existing = this.engine.getMachineAt(act.gx, act.gz);
    if (
      existing &&
      existing.gx === act.gx &&
      existing.gz === act.gz &&
      (existing.variantItemId ?? CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[existing.type]) === toolId
    ) {
      this.advanceAction();
      return;
    }

    if (!this.ensureItemInPocket(toolId, 1)) return;

    this.setBeacon(act.gx, act.gz, 'build');
    this.actionDetail = act.label;
    if (act.thought) this.actionThought = act.thought;
    const placeFp = getCapytorioFootprint(act.machineType, toolId, act.dir);
    this.buildFootprintScratch.gx = act.gx;
    this.buildFootprintScratch.gz = act.gz;
    this.buildFootprintScratch.w = placeFp.width;
    this.buildFootprintScratch.h = placeFp.height;
    this.buildFootprintScratch.isSolid = isCapytorioMachineSolid(act.machineType, toolId);
    if (!this.ensureWalkNear(act.gx, act.gz, PLACE_REACH_TILES, true, this.buildFootprintScratch)) {
      return;
    }
    if (this.actionCooldown > 0) return;

    this.host.setSelectedTool?.(toolId);
    const res = withTutorialFreeBuild(this.engine, () =>
      this.engine.placeMachine(toolId, act.gx, act.gz, act.dir, undefined, act.flipped)
    );
    if (res.ok) {
      this.machinesPlaced++;
      this.host.onMachinePlaced?.(act.gx, act.gz, act.machineType);
      this.actionCooldown = 0.4;
      this.advanceAction();
    } else {
      // Clear any tree or retry once; if permanently occupied by a player machine, don't overwrite
      const fp = getCapytorioFootprint(act.machineType, toolId, act.dir);
      for (let dx = 0; dx < fp.width; dx++) {
        for (let dz = 0; dz < fp.height; dz++) {
          this.engine.harvestTreeAt(act.gx + dx, act.gz + dz);
        }
      }
      const retry = withTutorialFreeBuild(this.engine, () =>
        this.engine.placeMachine(toolId, act.gx, act.gz, act.dir, undefined, act.flipped)
      );
      if (retry.ok) {
        this.machinesPlaced++;
        this.host.onMachinePlaced?.(act.gx, act.gz, act.machineType);
      }
      this.actionCooldown = 0.4;
      this.advanceAction();
    }
  }

  private tickDragPipeLine(act: PlannedPipeDrag): void {
    if (this.dragCursorIdx >= act.path.length) {
      this.activePipeSession = null;
      this.advanceAction();
      return;
    }

    const pt = act.path[this.dragCursorIdx];
    const key = tileKey(pt.gx, pt.gz);

    // Exit tiles were already placed together with their matching entry tile
    if (this.tunnelExitSet.has(key)) {
      this.dragCursorIdx++;
      return;
    }

    const tunnel = this.tunnelEntryMap.get(key);
    if (tunnel) {
      if (!this.ensureItemInPocket('pipe_to_ground', 2)) return;
      this.setBeacon(tunnel.entry.gx, tunnel.entry.gz, 'build');
      this.actionDetail = `${act.label} · placing Pipe to ground (${this.dragCursorIdx + 1}/${act.path.length})`;
      this.actionThought =
        'Pipe to ground plunges Water up to 10 tiles underground so you can walk right across and leap past obstacles cleanly!';
      if (this.distHeroToTile(tunnel.entry.gx, tunnel.entry.gz) > PLACE_REACH_TILES) {
        this.ensureWalkNear(tunnel.entry.gx, tunnel.entry.gz, PLACE_REACH_TILES, false);
        return;
      }
      // Look ahead past this underground pair along the pipeline so the hero sprints continuously
      // instead of braking to a dead stop at every back-to-back Pipe to ground pair.
      const nextStepIdx =
        this.dragCursorIdx + 1 < act.path.length &&
        this.tunnelExitSet.has(tileKey(act.path[this.dragCursorIdx + 1].gx, act.path[this.dragCursorIdx + 1].gz))
          ? this.dragCursorIdx + 2
          : this.dragCursorIdx + 1;
      const walkTarget =
        nextStepIdx < act.path.length ? act.path[nextStepIdx] : tunnel.exit;
      this.ensureWalkNear(walkTarget.gx, walkTarget.gz, 2.0, false);
      if (this.actionCooldown > 0) return;

      this.host.setSelectedTool?.('pipe_to_ground');
      const [r1, r2] = withTutorialFreeBuild(this.engine, () => [
        this.engine.placeMachine('pipe_to_ground', tunnel.entry.gx, tunnel.entry.gz, tunnel.dir),
        this.engine.placeMachine(
          'pipe_to_ground',
          tunnel.exit.gx,
          tunnel.exit.gz,
          oppositeFluidDir(tunnel.dir)
        ),
      ]);
      if (r1.ok) {
        this.machinesPlaced++;
        this.host.onMachinePlaced?.(tunnel.entry.gx, tunnel.entry.gz, 'chest');
      }
      if (r2.ok) {
        this.machinesPlaced++;
        this.host.onMachinePlaced?.(tunnel.exit.gx, tunnel.exit.gz, 'chest');
      }
      // Reset surface drag session after an explicit underground jump and advance past the placed exit.
      this.activePipeSession = null;
      this.dragCursorIdx = nextStepIdx;
      this.actionCooldown = nextStepIdx < act.path.length ? 0.12 : 0.2;
      return;
    }

    // Surface Pipe tile via real SmartPipeDragSession — run straight pipe segments out continuously
    // at running speed (matching straight belt dragging) instead of stopping one tile at a time.
    const straightEndIdx = findStraightBeltRunEndIndex(
      act.path,
      this.dragCursorIdx,
      this.tunnelEntryMap
    );
    const isStraightRun = isStraightBeltDragStep(
      act.path,
      this.dragCursorIdx,
      straightEndIdx,
      this.tunnelEntryMap
    );
    const remainingStraightCount = Math.max(1, straightEndIdx - this.dragCursorIdx + 1);
    if (!this.ensureItemInPocket('pipe', 1, Math.min(20, remainingStraightCount))) return;

    this.setBeacon(pt.gx, pt.gz, 'build');
    this.actionDetail = `${act.label} (${this.dragCursorIdx + 1}/${act.path.length})`;
    if (act.thought) this.actionThought = act.thought;
    if (this.distHeroToTile(pt.gx, pt.gz) > PLACE_REACH_TILES) {
      this.ensureWalkNear(pt.gx, pt.gz, PLACE_REACH_TILES, false);
      return;
    }
    if (straightEndIdx > this.dragCursorIdx) {
      const endPt = act.path[straightEndIdx];
      // Pipes are solid obstacles, so sprint smoothly along the hero's clear 1-tile flank
      // parallel to the straight pipe run whenever dry ground is available.
      const segDx = Math.sign(endPt.gx - pt.gx);
      const segDz = Math.sign(endPt.gz - pt.gz);
      const heroTile = this.getHeroGridTile();
      let walkGx = endPt.gx;
      let walkGz = endPt.gz;
      if (segDx !== 0 && segDz === 0) {
        const prefSign = heroTile.gz >= pt.gz ? 1 : -1;
        if (!isCapytorioWaterTerrain(sampleCapytorioTerrain(endPt.gx, endPt.gz + prefSign))) {
          walkGz = endPt.gz + prefSign;
        } else if (!isCapytorioWaterTerrain(sampleCapytorioTerrain(endPt.gx, endPt.gz - prefSign))) {
          walkGz = endPt.gz - prefSign;
        }
      } else if (segDz !== 0 && segDx === 0) {
        const prefSign = heroTile.gx >= pt.gx ? 1 : -1;
        if (!isCapytorioWaterTerrain(sampleCapytorioTerrain(endPt.gx + prefSign, endPt.gz))) {
          walkGx = endPt.gx + prefSign;
        } else if (!isCapytorioWaterTerrain(sampleCapytorioTerrain(endPt.gx - prefSign, endPt.gz))) {
          walkGx = endPt.gx - prefSign;
        }
      }
      this.ensureWalkNear(walkGx, walkGz, 2.0, false);
    } else {
      this.ensureWalkNear(pt.gx, pt.gz, PLACE_REACH_TILES, false);
    }
    if (this.actionCooldown > 0) return;

    this.host.setSelectedTool?.('pipe');
    if (!this.activePipeSession) {
      const sess = withTutorialFreeBuild(this.engine, () =>
        this.engine.createSmartPipeDragSession('pipe', pt.gx, pt.gz)
      );
      if (sess) {
        this.activePipeSession = sess;
        if (sess.placedCount > 0) {
          this.machinesPlaced += sess.placedCount;
          this.host.onMachinePlaced?.(pt.gx, pt.gz, 'chest');
        }
      } else {
        const direct = withTutorialFreeBuild(this.engine, () =>
          this.engine.placeMachine('pipe', pt.gx, pt.gz, 0)
        );
        if (direct.ok) {
          this.machinesPlaced++;
          this.host.onMachinePlaced?.(pt.gx, pt.gz, 'chest');
        }
      }
    } else {
      const stepRes = withTutorialFreeBuild(this.engine, () =>
        this.engine.stepSmartPipeDrag(this.activePipeSession!, pt.gx, pt.gz)
      );
      if (stepRes.placedDelta > 0) {
        this.machinesPlaced += stepRes.placedDelta;
        this.host.onMachinePlaced?.(pt.gx, pt.gz, 'chest');
      } else if (!this.engine.getMachineAt(pt.gx, pt.gz)) {
        const direct = withTutorialFreeBuild(this.engine, () =>
          this.engine.placeMachine('pipe', pt.gx, pt.gz, 0)
        );
        if (direct.ok) {
          this.machinesPlaced++;
          this.host.onMachinePlaced?.(pt.gx, pt.gz, 'chest');
        }
      }
    }

    this.dragCursorIdx++;
    this.actionCooldown = computeTutorialBeltStepCooldownSec(isStraightRun, this.speed);
  }

  private tickDragBeltLine(act: PlannedBeltDrag): void {
    if (this.dragCursorIdx >= act.path.length) {
      // Apply optional finalDirOverride (e.g., side-loading Drill #2 onto Drill #1's belt)
      if (act.finalDirOverride !== undefined && act.path.length > 0) {
        const last = act.path[act.path.length - 1];
        this.engine.setBeltDirectionAt(last.gx, last.gz, act.finalDirOverride);
      }
      this.activeBeltSession = null;
      this.advanceAction();
      return;
    }

    const pt = act.path[this.dragCursorIdx];
    const key = tileKey(pt.gx, pt.gz);

    if (this.tunnelExitSet.has(key)) {
      this.dragCursorIdx++;
      return;
    }

    const tunnel = this.tunnelEntryMap.get(key);
    if (tunnel) {
      if (!this.ensureItemInPocket('underground_belt', 2)) return;
      this.setBeacon(tunnel.entry.gx, tunnel.entry.gz, 'build');
      this.actionDetail = `${act.label} · placing Underground belt (${this.dragCursorIdx + 1}/${act.path.length})`;
      this.actionThought =
        'Underground belts let our Coal line duck neatly underneath pipes or crossing belts without blocking them.';
      if (!this.ensureWalkNear(tunnel.entry.gx, tunnel.entry.gz, PLACE_REACH_TILES, true)) return;
      if (this.actionCooldown > 0) return;

      this.host.setSelectedTool?.('underground_belt');
      const [r1, r2] = withTutorialFreeBuild(this.engine, () => [
        this.engine.placeMachine('underground_belt', tunnel.entry.gx, tunnel.entry.gz, tunnel.dir),
        this.engine.placeMachine('underground_belt', tunnel.exit.gx, tunnel.exit.gz, tunnel.dir),
      ]);
      if (r1.ok) {
        this.machinesPlaced++;
        this.host.onMachinePlaced?.(tunnel.entry.gx, tunnel.entry.gz, 'tunnel');
      }
      if (r2.ok) {
        this.machinesPlaced++;
        this.host.onMachinePlaced?.(tunnel.exit.gx, tunnel.exit.gz, 'tunnel');
      }
      this.activeBeltSession = null;
      this.dragCursorIdx++;
      this.actionCooldown = 0.28;
      return;
    }

    // Surface transport belt
    const straightEndIdx = findStraightBeltRunEndIndex(
      act.path,
      this.dragCursorIdx,
      this.tunnelEntryMap
    );
    const isStraightRun = isStraightBeltDragStep(
      act.path,
      this.dragCursorIdx,
      straightEndIdx,
      this.tunnelEntryMap
    );
    const remainingStraightCount = Math.max(1, straightEndIdx - this.dragCursorIdx + 1);
    if (!this.ensureItemInPocket('transport_belt', 1, Math.min(20, remainingStraightCount))) return;

    this.setBeacon(pt.gx, pt.gz, 'build');
    this.actionDetail = `${act.label} (${this.dragCursorIdx + 1}/${act.path.length})`;
    if (act.thought) this.actionThought = act.thought;
    if (this.distHeroToTile(pt.gx, pt.gz) > PLACE_REACH_TILES) {
      this.ensureWalkNear(pt.gx, pt.gz, PLACE_REACH_TILES, false);
      return;
    }
    if (straightEndIdx > this.dragCursorIdx) {
      const endPt = act.path[straightEndIdx];
      this.ensureWalkNear(endPt.gx, endPt.gz, 2.0, false);
    } else {
      this.ensureWalkNear(pt.gx, pt.gz, PLACE_REACH_TILES, false);
    }
    if (this.actionCooldown > 0) return;

    // Infer clean forward belt direction from adjacent path tiles
    let beltDir: CapytorioDirection = 0;
    const nextPt = act.path[this.dragCursorIdx + 1];
    const prevPt = act.path[this.dragCursorIdx - 1];
    if (!nextPt && !prevPt && act.finalDirOverride !== undefined) {
      beltDir = act.finalDirOverride;
    } else {
      const dx = nextPt ? nextPt.gx - pt.gx : prevPt ? pt.gx - prevPt.gx : 0;
      const dz = nextPt ? nextPt.gz - pt.gz : prevPt ? pt.gz - prevPt.gz : -1;
      if (Math.abs(dx) >= Math.abs(dz)) {
        beltDir = dx >= 0 ? 1 : 3;
      } else {
        beltDir = dz >= 0 ? 2 : 0;
      }
    }

    const nextIsTunnelEntry = Boolean(nextPt && this.tunnelEntryMap.has(tileKey(nextPt.gx, nextPt.gz)));
    const isSingleSurfaceSegment = !this.activeBeltSession && (!nextPt || nextIsTunnelEntry);

    this.host.setSelectedTool?.('transport_belt');
    this.engine.selectedDir = beltDir;
    if (isSingleSurfaceSegment) {
      const direct = withTutorialFreeBuild(this.engine, () =>
        this.engine.placeMachine('transport_belt', pt.gx, pt.gz, beltDir)
      );
      if (direct.ok) {
        this.machinesPlaced++;
        this.host.onMachinePlaced?.(pt.gx, pt.gz, 'belt');
      }
    } else if (!this.activeBeltSession) {
      const sess = withTutorialFreeBuild(this.engine, () =>
        this.engine.createSmartBeltDragSession('transport_belt', pt.gx, pt.gz, true, true, false)
      );
      if (sess) {
        this.activeBeltSession = sess;
        if (sess.placedCount > 0) {
          this.machinesPlaced += sess.placedCount;
          this.host.onMachinePlaced?.(pt.gx, pt.gz, 'belt');
        }
      } else {
        const direct = withTutorialFreeBuild(this.engine, () =>
          this.engine.placeMachine('transport_belt', pt.gx, pt.gz, beltDir)
        );
        if (direct.ok) {
          this.machinesPlaced++;
          this.host.onMachinePlaced?.(pt.gx, pt.gz, 'belt');
        }
      }
    } else {
      const stepRes = withTutorialFreeBuild(this.engine, () =>
        this.engine.stepSmartBeltDrag(this.activeBeltSession!, pt.gx, pt.gz)
      );
      if (stepRes.placedDelta > 0) {
        this.machinesPlaced += stepRes.placedDelta;
        this.host.onMachinePlaced?.(pt.gx, pt.gz, 'belt');
      } else if (!this.engine.getMachineAt(pt.gx, pt.gz)) {
        const direct = withTutorialFreeBuild(this.engine, () =>
          this.engine.placeMachine('transport_belt', pt.gx, pt.gz, beltDir)
        );
        if (direct.ok) {
          this.machinesPlaced++;
          this.host.onMachinePlaced?.(pt.gx, pt.gz, 'belt');
        }
      }
    }

    this.dragCursorIdx++;
    this.actionCooldown = computeTutorialBeltStepCooldownSec(isStraightRun, this.speed);
  }

  private tickPlacePoleRelay(act: PlannedPoleRelay): void {
    if (this.dragCursorIdx >= act.poles.length) {
      this.advanceAction();
      return;
    }

    const pt = act.poles[this.dragCursorIdx];
    const toolId: TutorialElectricPoleId = pt.toolId ?? 'small_electric_pole';
    const existing = this.engine.getMachineAt(pt.gx, pt.gz);
    if (existing && isCapytorioElectricPoleVariant(existing.variantItemId)) {
      this.dragCursorIdx++;
      return;
    }

    if (!this.ensureItemInPocket(toolId, 1)) return;
    this.setBeacon(pt.gx, pt.gz, 'build');
    this.actionDetail = `${act.label} (${this.dragCursorIdx + 1}/${act.poles.length})`;
    if (act.thought) this.actionThought = act.thought;
    if (!this.ensureWalkNear(pt.gx, pt.gz, PLACE_REACH_TILES, true)) return;
    if (this.actionCooldown > 0) return;

    this.host.setSelectedTool?.(toolId);
    let res = withTutorialFreeBuild(this.engine, () =>
      this.engine.placeMachine(toolId, pt.gx, pt.gz, 0)
    );
    if (!res.ok) {
      const fp = getCapytorioFootprint('chest', toolId, 0);
      for (let dx = 0; dx < fp.width; dx++) {
        for (let dz = 0; dz < fp.height; dz++) {
          this.engine.harvestTreeAt(pt.gx + dx, pt.gz + dz);
        }
      }
      res = withTutorialFreeBuild(this.engine, () =>
        this.engine.placeMachine(toolId, pt.gx, pt.gz, 0)
      );
    }
    if (res.ok) {
      this.machinesPlaced++;
      this.host.onMachinePlaced?.(pt.gx, pt.gz, 'chest');
    }
    this.dragCursorIdx++;
    this.actionCooldown = 0.34;
  }

  private tickVerifyColdStart(
    act: Extract<CoalPowerTutorialAction, { kind: 'verify_cold_start' }>,
    effDt: number
  ): void {
    this.verifyElapsed += effDt / Math.max(0.1, this.speed);
    this.engine.ensureFluidNetworkSynced();
    this.engine.getElectricNetworkSnapshot(1);

    const tel = this.computeCoalPowerTelemetry();
    this.actionDetail = `Steam power plant wired (${tel.coalDrillsTotal} Coal drills · Boilers & Water connected)`;
    this.actionThought =
      act.thought ??
      'Boilers, Steam engines, Coal drills, and the Water pipeline are all connected — ready to link to the Main Grid.';

    const holdSec = computeTutorialReadingHoldSec('complex_step', this.speed);
    if (this.verifyElapsed >= holdSec) {
      this.advanceAction();
    }
  }

  private tickVerifyCoalPowerGrid(
    act: Extract<CoalPowerTutorialAction, { kind: 'verify_coal_power_grid' }>,
    effDt: number
  ): void {
    this.verifyElapsed += effDt / Math.max(0.1, this.speed);
    // Verify global electric & fluid telemetry right where the hero finished placing the pole relay (zero walk-back!)
    this.engine.ensureFluidNetworkSynced();
    this.engine.getElectricNetworkSnapshot(1);

    const tel = this.computeCoalPowerTelemetry();

    // Dynamic last-mile pole relay self-heal ONLY when requireMainGridLink is true (never reconnect already-connected stations!)
    if (act.requireMainGridLink && !tel.gridLinked && !this.extraGridRelayAttempted) {
      this.extraGridRelayAttempted = true;
      const seMachine = act.steamEngineTiles
        .map((t) => this.engine.getMachineAt(t.gx, t.gz))
        .find((m) => m !== null);
      if (seMachine) {
        const stationNode = this.engine.electricNetwork.nodes.find(
          (n) => n.networkId === seMachine.powerNetworkId && n.networkId !== 1
        );
        const mainNodes = this.engine.electricNetwork.nodes
          .filter((n) => n.networkId === 1)
          .map((n) => ({
            cx: n.cx,
            cz: n.cz,
            maxWireDistance: n.maxWireDistance,
            isHub: n.nodeId < 0,
            toolId: isCapytorioElectricPoleVariant(n.variantId)
              ? (n.variantId as TutorialElectricPoleId)
              : undefined,
          }));
        if (stationNode && mainNodes.length > 0) {
          const extraPoles = planPoleRelayChain(
            this.engine,
            {
              gx: stationNode.gx,
              gz: stationNode.gz,
              toolId: isCapytorioElectricPoleVariant(stationNode.variantId)
                ? (stationNode.variantId as TutorialElectricPoleId)
                : 'small_electric_pole',
            },
            mainNodes,
            new Set<string>()
          );
          for (const ep of extraPoles) {
            const epTool: TutorialElectricPoleId = ep.toolId ?? 'small_electric_pole';
            if (this.ensureItemInPocket(epTool, 1)) {
              let r = withTutorialFreeBuild(this.engine, () =>
                this.engine.placeMachine(epTool, ep.gx, ep.gz, 0)
              );
              if (!r.ok) {
                const fp = getCapytorioFootprint('chest', epTool, 0);
                for (let dx = 0; dx < fp.width; dx++) {
                  for (let dz = 0; dz < fp.height; dz++) {
                    this.engine.harvestTreeAt(ep.gx + dx, ep.gz + dz);
                  }
                }
                r = withTutorialFreeBuild(this.engine, () =>
                  this.engine.placeMachine(epTool, ep.gx, ep.gz, 0)
                );
              }
              if (r.ok) {
                this.machinesPlaced++;
                this.host.onMachinePlaced?.(ep.gx, ep.gz, 'chest');
              }
            }
          }
          this.engine.getElectricNetworkSnapshot(1);
        }
      }
    }

    const updatedTel = this.computeCoalPowerTelemetry();
    this.actionDetail = `Power plant linked (${(updatedTel.steamCapacityKw / 1000).toFixed(1)} MW capacity)`;
    if (act.thought) this.actionThought = act.thought;

    const holdSec = computeTutorialReadingHoldSec('complex_step', this.speed);
    if (this.verifyElapsed >= holdSec) {
      this.advanceAction();
    }
  }

  public computeCoalPowerTelemetry(): StarterTutorialCoalPowerTelemetry {
    const plan = this.plan;
    const boilerTiles = plan?.boilerTiles ?? [];
    const steamEngineTiles = plan?.steamEngineTiles ?? [];
    const coalDrillTiles = plan?.coalDrillTiles ?? [];

    let activeBoilersWithWater = 0;
    let maxSteamTempC = 0;

    for (const bt of boilerTiles) {
      const b = this.engine.getMachineAt(bt.gx, bt.gz);
      if (!b) continue;
      const snaps = this.engine.fluidNetwork.getMachineFluidSnapshots(b.id);
      const waterBox = snaps[0];
      const steamBox = snaps[1];
      if (waterBox && waterBox.fluidId === 'water' && waterBox.segmentAmount > 0.1) {
        activeBoilersWithWater++;
      }
      if (steamBox && steamBox.fluidId === 'steam' && steamBox.segmentAmount > 0.05) {
        maxSteamTempC = Math.max(maxSteamTempC, steamBox.temperature);
      }
    }

    let steamEngineCount = 0;
    let linkedCount = 0;
    let liveSteamPowerKw = 0;

    for (const st of steamEngineTiles) {
      const se = this.engine.getMachineAt(st.gx, st.gz);
      if (!se) continue;
      steamEngineCount++;
      const netId = se.powerNetworkId ?? 0;
      if (netId === 1) {
        linkedCount++;
      } else if (plan?.adoptedExistingStation && netId > 0) {
        const rt = this.engine.electricNetwork.getNetworkById(netId);
        if (rt && (rt.hasLandingPad || rt.totalDemandMw > 0.001 || rt.connectedMachineCount > rt.generatorMachines.length)) {
          linkedCount++;
        }
      }
      const snaps = this.engine.fluidNetwork.getMachineFluidSnapshots(se.id);
      const sBox = snaps[0];
      if (sBox && sBox.fluidId === 'steam' && sBox.segmentAmount > 0.05) {
        maxSteamTempC = Math.max(maxSteamTempC, sBox.temperature);
        liveSteamPowerKw += CAPYTORIO_STEAM_ENGINE_MAX_POWER_MW * 1000;
      }
    }

    let coalDrillsActive = 0;
    for (const dt of coalDrillTiles) {
      const d = this.engine.getMachineAt(dt.gx, dt.gz);
      const hasBurnerFuel =
        d &&
        (d.fuelTimer > 0 ||
          (d.inputBuffer.coal ?? 0) > 0 ||
          (d.inputBuffer.wood ?? 0) > 0 ||
          (d.inputBuffer.solid_fuel ?? 0) > 0);
      if (
        d &&
        (doesCapytorioMachineRequireElectricPower(d)
          ? (d.powerSatisfaction01 ?? 0) > 0.05
          : hasBurnerFuel)
      ) {
        coalDrillsActive++;
      }
    }

    return {
      mode: plan?.mode ?? 'build_new',
      waterFlowPerSec: activeBoilersWithWater * CAPYTORIO_BOILER_WATER_RATE_PER_SEC,
      steamTempC: maxSteamTempC,
      steamPowerKw: liveSteamPowerKw,
      steamCapacityKw: steamEngineCount * CAPYTORIO_STEAM_ENGINE_MAX_POWER_MW * 1000,
      coalDrillsActive,
      coalDrillsTotal: coalDrillTiles.length,
      gridLinked: steamEngineCount > 0 && linkedCount === steamEngineCount,
      adoptedWaterNetwork: Boolean(plan?.adoptedWaterNetwork),
    };
  }

  public getSnapshot(): StarterTutorialSnapshot {
    const phases = this.plan?.phases ?? [];
    const phaseCount = phases.length;
    const clampedIdx = Math.min(this.phaseIndex, Math.max(0, phaseCount - 1));
    const curPhase = phases[clampedIdx];

    let totalActions = 0;
    let doneActions = 0;
    for (let i = 0; i < phases.length; i++) {
      const len = phases[i].actions.length;
      totalActions += len;
      if (i < this.phaseIndex) doneActions += len;
      else if (i === this.phaseIndex) doneActions += Math.min(this.actionIndex, len);
    }

    const progress01 =
      this.status === 'completed'
        ? 1
        : totalActions > 0
          ? Math.max(0.02, Math.min(0.99, doneActions / totalActions))
          : 0;

    return {
      tutorialId: 'coal_power',
      status: this.status,
      speed: this.speed,
      phaseIndex: clampedIdx,
      phaseCount,
      phaseTitle:
        this.status === 'completed'
          ? 'Coal Power Plant Online'
          : curPhase?.title ?? 'Coal Power Plant',
      phaseSummary:
        this.status === 'completed'
          ? 'Goal Complete: 165°C Steam power is running on blackout-proof Burner Coal feed and synced to the Main Grid.'
          : curPhase?.summary ?? '',
      phaseTitles: phases.map((p) => p.title),
      actionDetail: this.actionDetail,
      actionThought:
        this.actionThought ||
        this.currentAction()?.thought ||
        curPhase?.summary ||
        '',
      progress01,
      targetBeacon: this.targetBeacon,
      machinesCrafted: this.machinesCrafted,
      machinesFromUfo: this.machinesFromUfo,
      machinesPlaced: this.machinesPlaced,
      oreHandMined: this.oreHandMined,
      production: {
        ironGear: 0,
        transportBelt: 0,
        inserter: 0,
        stoneBrick: 0,
      },
      coalPower: this.plan ? this.computeCoalPowerTelemetry() : null,
      blockedReason: this.blockedReason,
      canUndoStep: this.canUndoStep(),
      nextUndoStepLabel: this.getNextUndoStepLabel(),
    };
  }
}
