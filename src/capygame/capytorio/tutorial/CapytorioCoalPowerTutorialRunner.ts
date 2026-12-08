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
} from './CapytorioTutorialRunnerCore';

const SALVAGE_PRIORITY_ITEMS: readonly CapytorioItemId[] = [
  'offshore_pump',
  'boiler',
  'steam_engine',
  'burner_mining_drill',
  'burner_inserter',
  'pipe',
  'pipe_to_ground',
  'transport_belt',
  'underground_belt',
  'small_electric_pole',
  'medium_electric_pole',
  'big_electric_pole',
  'substation',
  'iron_plate',
  'iron_gear_wheel',
  'electronic_circuit',
  'copper_plate',
  'copper_cable',
  'stone',
  'stone_furnace',
  'wood',
  'coal',
];

const PLACE_REACH_TILES = 7.5;
const MINE_REACH_TILES = 3.8;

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

function findRecipeProducingItem(itemId: CapytorioItemId): CapytorioRecipeId | null {
  if (RECIPE_BY_ID.has(itemId as CapytorioRecipeId)) {
    const direct = RECIPE_BY_ID.get(itemId as CapytorioRecipeId);
    if (direct && direct.result === itemId && direct.station !== 'furnace') {
      return direct.id;
    }
  }
  for (const rec of RECIPE_BY_ID.values()) {
    if (rec.result === itemId && rec.station !== 'furnace') {
      return rec.id;
    }
  }
  return null;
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

  // Temporary shortfall smelting furnace & one-trip batch-gathering state
  private tempFurnaceTile: GridCoord | null = null;
  private tempSmeltNeedCount: number = 0;
  private activeRawBatchTarget: {
    rawItem: 'iron_plate' | 'copper_plate' | 'stone' | 'wood';
    targetCount: number;
  } | null = null;
  private extraGridRelayAttempted: boolean = false;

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
    this.prepareCurrentAction(true);
    const snap = this.getSnapshot();
    this.host.onPhaseAdvanced?.(0, this.plan.phases[0]?.title ?? 'Coal Power Plant');
    this.host.onSnapshotChanged?.(snap);
    return snap;
  }

  public pause(): void {
    this.engine.commitHistoryBatch();
    if (this.status === 'running') {
      this.setStatus('paused');
      this.clearWalk();
      this.host.onSnapshotChanged?.(this.getSnapshot());
    }
  }

  public pauseByManualInput(): void {
    this.engine.commitHistoryBatch();
    if (this.status === 'running' || this.status === 'paused_by_distance') {
      this.setStatus('paused_by_input');
      this.clearWalk();
      this.host.onSnapshotChanged?.(this.getSnapshot());
    }
  }

  public pauseByDistance(): void {
    this.engine.commitHistoryBatch();
    if (this.status === 'running') {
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
      this.setStatus('running');
      this.clearWalk();
      this.host.onSnapshotChanged?.(this.getSnapshot());
    }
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
    this.cleanupTempFurnace();
    this.setStatus('idle');
    this.plan = null;
    this.targetBeacon = null;
    this.undoSteps = [];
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
    this.cleanupTempFurnace();
    this.activeRawBatchTarget = null;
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
        this.cleanupTempFurnace();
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
   * Pulls useful raw/power items from the UFO Landing Pad and any existing accessible storage chests
   * or furnace outputs into pocket inventory (never demolishing any player building).
   */
  private salvageFromUfoAndChests(targetItems?: readonly CapytorioItemId[]): number {
    let taken = 0;
    const list = targetItems ?? SALVAGE_PRIORITY_ITEMS;
    for (const id of list) {
      if (this.engine.getLandingPadItemCount(id) > 0) {
        const pulled = this.engine.takeLandingPadItemsToPocket(id);
        taken += pulled;
        this.machinesFromUfo += pulled;
      }
    }

    // Also pull needed raw materials / intermediates from existing storage chests & furnace outputs
    const wantSet = new Set<CapytorioItemId>(list);
    for (const m of this.engine.machines.values()) {
      if (isCapytorioStorageChest(m) || m.type === 'furnace') {
        let hasWanted = false;
        for (const [k, qty] of Object.entries(m.outputBuffer) as Array<[CapytorioItemId, number]>) {
          if (qty > 0 && wantSet.has(k)) {
            hasWanted = true;
            break;
          }
        }
        if (hasWanted) {
          taken += this.engine.takeMachineOutputsToPocket(m.gx, m.gz);
        }
      }
    }
    return taken;
  }

  /**
   * Attempts one recursive pocket-craft step toward producing `targetItem`.
   * Returns `'ready'` if stock >= `needCount`, `'crafted'` if an intermediate/target batch was crafted,
   * or `'need_raw'` with the missing raw material (`iron_plate`, `copper_plate`, `stone`, `wood`).
   */
  private stepRecursiveCraft(
    targetItem: CapytorioItemId,
    needCount: number
  ):
    | { state: 'ready' }
    | { state: 'crafted'; craftedItem: CapytorioItemId }
    | { state: 'need_raw'; rawItem: 'iron_plate' | 'copper_plate' | 'stone' | 'wood'; shortfall: number } {
    if (this.engine.getPocketItemCount(targetItem) >= needCount) {
      return { state: 'ready' };
    }

    const visiting = new Set<CapytorioItemId>();
    const tryCraftOne = (
      id: CapytorioItemId,
      qty: number
    ):
      | { ok: true; crafted: CapytorioItemId }
      | { ok: false; missingRaw: 'iron_plate' | 'copper_plate' | 'stone' | 'wood'; shortfall: number } => {
      if (
        id === 'iron_plate' ||
        id === 'copper_plate' ||
        id === 'stone' ||
        id === 'wood'
      ) {
        const have = this.engine.getPocketItemCount(id);
        return { ok: false, missingRaw: id, shortfall: Math.max(1, qty - have) };
      }

      if (visiting.has(id)) {
        return { ok: false, missingRaw: 'iron_plate', shortfall: 1 };
      }
      visiting.add(id);

      const recId = findRecipeProducingItem(id);
      if (!recId) {
        return { ok: false, missingRaw: 'iron_plate', shortfall: 1 };
      }
      const rec = RECIPE_BY_ID.get(recId)!;

      // Ensure each ingredient is available in pocket first
      for (const ing of rec.ingredients) {
        const have = this.engine.getPocketItemCount(ing.item);
        if (have < ing.count) {
          const sub = tryCraftOne(ing.item, ing.count - have);
          if (sub.ok) return sub;
          return sub;
        }
      }

      const desiredBatches =
        id === 'pipe' || id === 'transport_belt'
          ? Math.max(1, Math.min(20, Math.ceil(qty / Math.max(1, rec.resultCount))))
          : 1;
      if (this.engine.pocketCraftRecipe(recId, desiredBatches)) {
        return { ok: true, crafted: id };
      }

      const rawReq = computeRawMaterialsForItem(id, qty);
      if (rawReq.iron_plate > this.engine.getPocketItemCount('iron_plate')) {
        return {
          ok: false,
          missingRaw: 'iron_plate',
          shortfall: rawReq.iron_plate - this.engine.getPocketItemCount('iron_plate'),
        };
      }
      if (rawReq.copper_plate > this.engine.getPocketItemCount('copper_plate')) {
        return {
          ok: false,
          missingRaw: 'copper_plate',
          shortfall: rawReq.copper_plate - this.engine.getPocketItemCount('copper_plate'),
        };
      }
      if (rawReq.stone > this.engine.getPocketItemCount('stone')) {
        return {
          ok: false,
          missingRaw: 'stone',
          shortfall: rawReq.stone - this.engine.getPocketItemCount('stone'),
        };
      }
      return { ok: false, missingRaw: 'wood', shortfall: Math.max(1, rawReq.wood) };
    };

    const res = tryCraftOne(targetItem, needCount - this.engine.getPocketItemCount(targetItem));
    if (res.ok) {
      if (res.crafted === targetItem) {
        this.machinesCrafted++;
      }
      return { state: 'crafted', craftedItem: res.crafted };
    }
    return { state: 'need_raw', rawItem: res.missingRaw, shortfall: res.shortfall };
  }

  private findNearestResourceTile(resource: StarterResourceType, maxRadius: number = 160): GridCoord | null {
    const hero = this.getHeroGridTile();
    const isUsable = (gx: number, gz: number): boolean => {
      if (isCapytorioWaterTerrain(sampleCapytorioTerrain(gx, gz))) return false;
      const live = this.engine.getResourceAt(gx, gz);
      if (!live || live.resource !== resource || live.richness <= 0) return false;
      if (this.engine.getMachineAt(gx, gz)) return false;
      return true;
    };
    for (let r = 0; r <= maxRadius; r++) {
      const step = r > 36 ? 2 : 1;
      for (let dx = -r; dx <= r; dx += step) {
        for (const dz of r === 0 ? [0] : [-r, r]) {
          const gx = hero.gx + dx;
          const gz = hero.gz + dz;
          if (isUsable(gx, gz)) return { gx, gz };
        }
      }
      for (let dz = -r + 1; dz <= r - 1; dz += step) {
        for (const dx of [-r, r]) {
          const gx = hero.gx + dx;
          const gz = hero.gz + dz;
          if (isUsable(gx, gz)) return { gx, gz };
        }
      }
    }
    return null;
  }

  private findNearestTreeTile(maxRadius: number = 96): GridCoord | null {
    const hero = this.getHeroGridTile();
    for (let r = 1; r <= maxRadius; r++) {
      for (let dx = -r; dx <= r; dx++) {
        for (const dz of [-r, r]) {
          if (this.engine.hasTreeAt(hero.gx + dx, hero.gz + dz)) {
            return { gx: hero.gx + dx, gz: hero.gz + dz };
          }
        }
      }
      for (let dz = -r + 1; dz <= r - 1; dz++) {
        for (const dx of [-r, r]) {
          if (this.engine.hasTreeAt(hero.gx + dx, hero.gz + dz)) {
            return { gx: hero.gx + dx, gz: hero.gz + dz };
          }
        }
      }
    }
    return null;
  }

  private cleanupTempFurnace(): void {
    if (!this.tempFurnaceTile) return;
    const { gx, gz } = this.tempFurnaceTile;
    const m = this.engine.getMachineAt(gx, gz);
    if (m && m.type === 'furnace') {
      this.engine.takeMachineOutputsToPocket(gx, gz);
      this.engine.demolishAt(gx, gz);
    }
    this.tempFurnaceTile = null;
    this.tempSmeltNeedCount = 0;
  }

  /**
   * Estimates total raw material (`stone`, `wood`, `iron_plate`, `copper_plate`) still needed by
   * all remaining unexecuted actions in the active plan so shortfall gathering completes in ONE
   * visit instead of ping-ponging back and forth for one machine at a time.
   */
  private computeRemainingRawMaterialNeed(
    rawItem: 'iron_plate' | 'copper_plate' | 'stone' | 'wood'
  ): number {
    if (!this.plan) return 0;
    const itemCounts = new Map<CapytorioItemId, number>();
    const addNeed = (id: CapytorioItemId, count: number): void => {
      if (count <= 0) return;
      itemCounts.set(id, (itemCounts.get(id) ?? 0) + count);
    };

    for (let pi = this.phaseIndex; pi < this.plan.phases.length; pi++) {
      const phase = this.plan.phases[pi];
      const startAi = pi === this.phaseIndex ? this.actionIndex : 0;
      for (let ai = startAi; ai < phase.actions.length; ai++) {
        const a = phase.actions[ai];
        if (a.kind === 'place_machine') {
          addNeed(resolveToolId(a.machineType, a.toolId), 1);
        } else if (a.kind === 'drag_pipe_line') {
          const curIdx = pi === this.phaseIndex && ai === this.actionIndex ? this.dragCursorIdx : 0;
          const remainingTiles = Math.max(0, a.path.length - curIdx);
          addNeed('pipe', remainingTiles);
          addNeed('pipe_to_ground', (a.tunnels?.length ?? 0) * 2);
        } else if (a.kind === 'drag_belt_line') {
          const curIdx = pi === this.phaseIndex && ai === this.actionIndex ? this.dragCursorIdx : 0;
          const remainingTiles = Math.max(0, a.path.length - curIdx);
          addNeed('transport_belt', remainingTiles);
          addNeed('underground_belt', (a.tunnels?.length ?? 0) * 2);
        } else if (a.kind === 'place_pole_relay') {
          const curIdx = pi === this.phaseIndex && ai === this.actionIndex ? this.dragCursorIdx : 0;
          for (let k = curIdx; k < a.poles.length; k++) {
            addNeed(a.poles[k].toolId ?? 'small_electric_pole', 1);
          }
        }
      }
    }

    let totalRaw = 0;
    for (const [id, needed] of itemCounts.entries()) {
      const missing = Math.max(0, needed - this.engine.getPocketItemCount(id));
      if (missing <= 0) continue;
      const raw = computeRawMaterialsForItem(id, missing);
      totalRaw += raw[rawItem] ?? 0;
    }
    return totalRaw;
  }

  /**
   * Handles acquiring a missing raw material (`iron_plate`, `copper_plate`, `stone`, `wood`)
   * via live salvage, hand-mining, tree harvesting, or temporary Stone furnace smelting.
   * Batches remaining plan shortfalls in ONE visit to eliminate back-and-forth walking.
   * Returns `true` when ready to continue crafting.
   */
  private stepAcquireRawMaterial(
    rawItem: 'iron_plate' | 'copper_plate' | 'stone' | 'wood',
    shortfall: number
  ): boolean {
    // 1. Always try live UFO & chest salvage first
    if (this.salvageFromUfoAndChests([rawItem]) > 0 && this.engine.getPocketItemCount(rawItem) >= shortfall) {
      if (
        !this.activeRawBatchTarget ||
        this.activeRawBatchTarget.rawItem !== rawItem ||
        this.engine.getPocketItemCount(rawItem) >= this.activeRawBatchTarget.targetCount
      ) {
        this.activeRawBatchTarget = null;
        return true;
      }
    }

    // Establish a one-trip batch target covering remaining plan demand for this raw material
    const pocketHave = this.engine.getPocketItemCount(rawItem);
    const maxBatch = rawItem === 'stone' ? 120 : rawItem === 'wood' ? 12 : 48;
    const planNeed = Math.min(maxBatch, Math.max(shortfall, this.computeRemainingRawMaterialNeed(rawItem)));
    if (
      !this.activeRawBatchTarget ||
      this.activeRawBatchTarget.rawItem !== rawItem
    ) {
      if (planNeed > pocketHave) {
        this.activeRawBatchTarget = { rawItem, targetCount: planNeed };
      }
    }
    const batchTarget =
      this.activeRawBatchTarget && this.activeRawBatchTarget.rawItem === rawItem
        ? this.activeRawBatchTarget.targetCount
        : Math.max(pocketHave + shortfall, planNeed);

    if (pocketHave >= batchTarget) {
      this.activeRawBatchTarget = null;
      return true;
    }

    if (rawItem === 'stone') {
      const tile = this.findNearestResourceTile('stone');
      if (!tile) return false;
      this.actionDetail = `Hand-mining Stone batch (${pocketHave}/${batchTarget} in pocket)`;
      this.actionThought =
        'Boilers and Burner mining drills need Stone furnaces to craft, so we are gathering the full Stone batch in one stop.';
      this.setBeacon(tile.gx, tile.gz, 'mine');
      if (!this.ensureWalkNear(tile.gx, tile.gz, MINE_REACH_TILES)) return false;
      if (this.actionCooldown > 0) return false;
      const mined = this.engine.handMineAt(tile.gx, tile.gz, 2);
      if (mined) {
        this.oreHandMined += 2;
        this.host.onHandMineStrike?.(tile.gx, tile.gz, mined);
        this.actionCooldown = 0.22;
      }
      if (this.engine.getPocketItemCount('stone') >= batchTarget) {
        this.activeRawBatchTarget = null;
      }
      return false;
    }

    if (rawItem === 'wood') {
      const tree = this.findNearestTreeTile();
      if (!tree) return false;
      this.actionDetail = `Harvesting nearby tree for poles (${pocketHave}/${batchTarget} Wood)`;
      this.actionThought =
        'Small electric poles are crafted from Wood and Copper cables—chopping a nearby tree supplies the timber we need to wire the plant.';
      this.setBeacon(tree.gx, tree.gz, 'mine');
      if (!this.ensureWalkNear(tree.gx, tree.gz, MINE_REACH_TILES)) return false;
      if (this.actionCooldown > 0) return false;
      if (this.engine.harvestTreeAt(tree.gx, tree.gz)) {
        this.host.onHandMineStrike?.(tree.gx, tree.gz, 'wood');
        this.actionCooldown = 0.22;
      }
      if (this.engine.getPocketItemCount('wood') >= batchTarget) {
        this.activeRawBatchTarget = null;
      }
      return false;
    }

    // Iron plate or Copper plate: check existing idle furnace outputs first, else smelt ore
    const oreId: StarterResourceType = rawItem === 'iron_plate' ? 'iron_ore' : 'copper_ore';
    const wantBatch = Math.min(28, Math.max(4, batchTarget - pocketHave));

    // Check if an existing furnace already has plates or can smelt for us
    for (const m of this.engine.machines.values()) {
      if (m.type === 'furnace' && (m.outputBuffer[rawItem] ?? 0) > 0) {
        this.engine.takeMachineOutputsToPocket(m.gx, m.gz);
        if (this.engine.getPocketItemCount(rawItem) >= batchTarget) {
          this.activeRawBatchTarget = null;
          return true;
        }
      }
    }

    // If we already placed a temp furnace, feed/collect from it
    if (this.tempFurnaceTile) {
      const fm = this.engine.getMachineAt(this.tempFurnaceTile.gx, this.tempFurnaceTile.gz);
      if (!fm || fm.type !== 'furnace') {
        this.tempFurnaceTile = null;
      } else {
        this.setBeacon(fm.gx, fm.gz, 'smelt');
        this.engine.takeMachineOutputsToPocket(fm.gx, fm.gz);
        if (this.engine.getPocketItemCount(rawItem) >= this.tempSmeltNeedCount) {
          this.cleanupTempFurnace();
          this.activeRawBatchTarget = null;
          return true;
        }
        // Top up ore or fuel if needed
        if ((fm.inputBuffer[oreId] ?? 0) < 2 && this.engine.getPocketItemCount(oreId) > 0) {
          this.engine.insertPocketInputsForMachine(fm.gx, fm.gz, 8);
        }
        if (fm.fuelTimer < 1 && this.engine.getPocketItemCount('coal') > 0) {
          this.engine.insertPocketFuelToGenerator(fm.gx, fm.gz, 4);
        }
        this.actionDetail = `Smelting ${rawItem === 'iron_plate' ? 'Iron' : 'Copper'} plates (${this.engine.getPocketItemCount(rawItem)}/${this.tempSmeltNeedCount})`;
        this.actionThought =
          'Smelting a small batch of plates in a temporary Stone furnace so we can craft the next Steam power machines (we will pack the furnace back up afterward).';
        this.actionCooldown = 0.2;
        return false;
      }
    }

    // Need ore in pocket before smelting
    if (this.engine.getPocketItemCount(oreId) < Math.min(wantBatch, 6)) {
      const oreTile = this.findNearestResourceTile(oreId);
      if (!oreTile) return false;
      this.actionDetail = `Hand-mining ${oreId === 'iron_ore' ? 'Iron' : 'Copper'} ore shortfall`;
      this.actionThought =
        'We are short a few metal plates for crafting our Steam power hardware, so let us mine a quick scoop of ore to smelt.';
      this.setBeacon(oreTile.gx, oreTile.gz, 'mine');
      if (!this.ensureWalkNear(oreTile.gx, oreTile.gz, MINE_REACH_TILES)) return false;
      if (this.actionCooldown > 0) return false;
      const mined = this.engine.handMineAt(oreTile.gx, oreTile.gz, 2);
      if (mined) {
        this.oreHandMined += 2;
        this.host.onHandMineStrike?.(oreTile.gx, oreTile.gz, mined);
        this.actionCooldown = 0.22;
      }
      return false;
    }

    // Ensure fuel (Coal) for temporary Stone furnace
    if (this.engine.getPocketItemCount('coal') < 2 && this.engine.getPocketItemCount('wood') < 2) {
      const coalTile = this.findNearestResourceTile('coal');
      if (coalTile) {
        this.actionDetail = 'Hand-mining Coal to fuel temporary furnace';
        this.actionThought =
          'A Stone furnace burns Coal or Wood to smelt ore into plates for our upcoming power buildings.';
        this.setBeacon(coalTile.gx, coalTile.gz, 'mine');
        if (!this.ensureWalkNear(coalTile.gx, coalTile.gz, MINE_REACH_TILES)) return false;
        if (this.actionCooldown > 0) return false;
        const mined = this.engine.handMineAt(coalTile.gx, coalTile.gz, 2);
        if (mined) {
          this.oreHandMined += 2;
          this.host.onHandMineStrike?.(coalTile.gx, coalTile.gz, mined);
          this.actionCooldown = 0.22;
        }
        return false;
      }
    }

    // Ensure we have a Stone furnace (or Electric furnace) to smelt with
    const furnaceTool: CapytorioItemId =
      this.engine.getPocketItemCount('electric_furnace') > 0
        ? 'electric_furnace'
        : 'stone_furnace';
    if (furnaceTool === 'stone_furnace' && this.engine.getPocketItemCount('stone_furnace') < 1) {
      if (this.engine.getPocketItemCount('stone') < 5) {
        return this.stepAcquireRawMaterial('stone', 5);
      }
      if (this.actionCooldown > 0) return false;
      this.engine.pocketCraftRecipe('stone_furnace', 1);
      this.actionCooldown = 0.14;
      return false;
    }

    if (this.actionCooldown > 0) return false;

    // Place temporary furnace near hero on clear dry ground without overlapping planned Coal Power tiles
    const fw = furnaceTool === 'electric_furnace' ? 3 : 2;
    const overlapsPlan = (tx: number, tz: number): boolean => {
      if (!this.plan) return false;
      for (let pi = this.phaseIndex; pi < this.plan.phases.length; pi++) {
        const actions = this.plan.phases[pi].actions;
        const startAi = pi === this.phaseIndex ? this.actionIndex : 0;
        for (let ai = startAi; ai < actions.length; ai++) {
          const act = actions[ai];
          if (act.kind === 'place_machine') {
            if (tx < act.gx + 3 && tx + fw > act.gx && tz < act.gz + 3 && tz + fw > act.gz) {
              return true;
            }
          } else if (act.kind === 'drag_pipe_line' || act.kind === 'drag_belt_line') {
            for (let k = 0; k < act.path.length; k++) {
              const pt = act.path[k];
              if (tx <= pt.gx && pt.gx < tx + fw && tz <= pt.gz && pt.gz < tz + fw) {
                return true;
              }
            }
          } else if (act.kind === 'place_pole_relay') {
            for (let k = 0; k < act.poles.length; k++) {
              const pt = act.poles[k];
              if (tx <= pt.gx && pt.gx < tx + fw && tz <= pt.gz && pt.gz < tz + fw) {
                return true;
              }
            }
          }
        }
      }
      return false;
    };
    const hero = this.getHeroGridTile();
    let placed: GridCoord | null = null;
    for (let r = 1; r <= 10 && !placed; r++) {
      for (let dx = -r; dx <= r && !placed; dx++) {
        for (let dz = -r; dz <= r && !placed; dz++) {
          const gx = hero.gx + dx;
          const gz = hero.gz + dz;
          if (
            !overlapsPlan(gx, gz) &&
            this.engine.canFootprintFit(gx, gz, fw, fw, undefined, false, false)
          ) {
            const res = this.engine.placeMachine(furnaceTool, gx, gz, 0);
            if (res.ok) {
              placed = { gx, gz };
              this.engine.insertPocketInputsForMachine(gx, gz, wantBatch);
              this.engine.insertPocketFuelToGenerator(gx, gz, 4);
              this.tempFurnaceTile = placed;
              this.tempSmeltNeedCount = this.engine.getPocketItemCount(rawItem) + wantBatch;
              this.actionCooldown = 0.25;
            }
          }
        }
      }
    }
    return false;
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

  private _legacyEnsureItemInPocketUnused(
    toolId: CapytorioItemId,
    needCount: number = 1,
    craftBatchTarget: number = needCount
  ): boolean {
    if (this.engine.freeBuildMode) return true;
    // Finish an active raw-material batch right where we are standing before walking away
    if (this.activeRawBatchTarget) {
      const { rawItem, targetCount } = this.activeRawBatchTarget;
      if (this.engine.getPocketItemCount(rawItem) >= targetCount) {
        this.activeRawBatchTarget = null;
      } else {
        this.stepAcquireRawMaterial(rawItem, targetCount - this.engine.getPocketItemCount(rawItem));
        return false;
      }
    }
    if (this.engine.getPocketItemCount(toolId) >= needCount) return true;

    // Salvage directly from UFO Landing Pad first (essential for tech-locked higher-tier poles/substations)
    if (this.engine.getLandingPadItemCount(toolId) > 0) {
      this.salvageFromUfoAndChests([toolId]);
      if (this.engine.getPocketItemCount(toolId) >= needCount) return true;
    }

    if (this.actionCooldown > 0) return false;
    const step = this.stepRecursiveCraft(toolId, Math.max(needCount, craftBatchTarget));
    if (step.state === 'ready') return true;
    if (step.state === 'crafted') {
      if (this.engine.getPocketItemCount(toolId) >= needCount) {
        return true;
      }
      const niceName = toolId.replace(/_/g, ' ');
      this.actionDetail = `Pocket-crafting ${niceName}...`;
      this.actionThought =
        this.currentAction()?.thought ??
        `Crafting ${niceName} in our pocket from plates and gears so we are ready to place it carefully.`;
      this.actionCooldown = 0.12;
      return false;
    }
    // Missing raw material — salvage / mine / smelt in one batch, then craft on subsequent ticks
    this.stepAcquireRawMaterial(step.rawItem, step.shortfall);
    return this.engine.getPocketItemCount(toolId) >= needCount;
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
        this.ensureWalkNear(act.targetTile.gx, act.targetTile.gz, 18);
        if (this.verifyElapsed >= 0.45 && this.actionCooldown <= 0) {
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
      if (!this.ensureWalkNear(tunnel.entry.gx, tunnel.entry.gz, PLACE_REACH_TILES, true)) return;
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
      // Reset surface drag session after an explicit underground jump
      this.activePipeSession = null;
      this.dragCursorIdx++;
      this.actionCooldown = 0.28;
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
    this.verifyElapsed += effDt;
    this.engine.ensureFluidNetworkSynced();
    this.engine.getElectricNetworkSnapshot(1);

    const tel = this.computeCoalPowerTelemetry();

    // Only walk over to top up Boiler #1 if Coal belt is still in transit and starter fuel ran dry
    if (this.verifyElapsed > 2.5 && act.boilerTiles.length > 0) {
      const b0 = this.engine.getMachineAt(act.boilerTiles[0].gx, act.boilerTiles[0].gz);
      if (
        b0 &&
        b0.fuelTimer <= 0.2 &&
        (b0.inputBuffer.coal ?? 0) === 0
      ) {
        if (this.ensureWalkNear(b0.gx, b0.gz, PLACE_REACH_TILES)) {
          withTutorialFreeBuild(this.engine, () =>
            this.engine.insertPocketFuelToGenerator(b0.gx, b0.gz, 4)
          );
        }
      }
    }

    const steamReady = tel.steamTempC >= 165 || tel.steamPowerKw > 0;
    const drillsReady = tel.coalDrillsTotal === 0 || tel.coalDrillsActive > 0;

    if (steamReady && drillsReady && this.verifyElapsed >= 0.75) {
      this.actionDetail = `Cold-start verified: ${Math.round(tel.steamTempC)}°C Steam online with ${tel.coalDrillsActive}/${tel.coalDrillsTotal} Coal drills active!`;
      this.actionThought =
        'Our Boilers reached 165°C Steam and the blackout-proof Burner drills are feeding steadily—now it is safe to connect to the Main Grid!';
      this.advanceAction();
      return;
    }

    this.actionDetail = `Warming up Boilers (${Math.round(tel.steamTempC)}°C Steam · ${tel.coalDrillsActive}/${tel.coalDrillsTotal} Coal drills active)...`;
    if (act.thought) this.actionThought = act.thought;

    // Deterministic safety bound so a manual player edit mid-tutorial never hangs indefinitely
    if (this.verifyElapsed >= 16.0) {
      this.advanceAction();
    }
  }

  private tickVerifyCoalPowerGrid(
    act: Extract<CoalPowerTutorialAction, { kind: 'verify_coal_power_grid' }>,
    effDt: number
  ): void {
    this.verifyElapsed += effDt;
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
    const steamOk =
      updatedTel.steamTempC >= 165 || updatedTel.steamPowerKw > 0 || updatedTel.waterFlowPerSec > 0;
    const gridOk = !act.requireMainGridLink || updatedTel.gridLinked;

    if (steamOk && gridOk && this.verifyElapsed >= 0.6) {
      this.advanceAction();
      return;
    }

    this.actionDetail = `Syncing Power Grid (${(updatedTel.steamCapacityKw / 1000).toFixed(1)} MW capacity · ${updatedTel.gridLinked ? 'Grid Linked' : 'Linking...'})`;
    if (act.thought) this.actionThought = act.thought;

    if (this.verifyElapsed >= 10.0) {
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
