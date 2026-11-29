// Stateful Interactive Autopilot Runner for the Capytorio Smart Starter-Factory Tutorial
// Pure TypeScript (zero Three.js dependencies) — drives real hand-mining, smelting,
// pocket-crafting, smart belt dragging, and machine placement step-by-step.

import {
  CAPYTORIO_LANDING_PAD_GX,
  CAPYTORIO_LANDING_PAD_GZ,
  CAPYTORIO_MACHINE_SPECS,
  CAPYTORIO_TILE_SIZE,
  CAPYTORIO_WORLD_ORIGIN_X,
  CAPYTORIO_WORLD_ORIGIN_Z,
  isCapytorioStorageChest,
  type CapytorioDirection,
  type CapytorioItemId,
  type CapytorioMachineType,
} from '../CapytorioData';
import {
  capytorioGridToWorldX,
  capytorioGridToWorldZ,
  worldToCapytorioGridX,
  worldToCapytorioGridZ,
  type CapytorioFactoryEngine,
  type SmartBeltDragSession,
} from '../CapytorioFactoryEngine';
import {
  planStarterFactoryForEngine,
  routeWalkableHeroPath,
  type GridCoord,
  type PlannedBeltDrag,
  type PlannedMachineBuild,
  type StarterResourceType,
  type StarterTutorialAction,
  type StarterTutorialPlan,
} from './CapytorioStarterTutorialPlanner';

export type StarterTutorialSpeed = 1 | 2 | 4;

export type StarterTutorialStatus =
  | 'idle'
  | 'running'
  | 'paused'
  | 'paused_by_input'
  | 'completed'
  | 'blocked';

export type StarterTutorialBeaconKind = 'mine' | 'build' | 'smelt' | 'pad' | 'view';

export interface StarterTutorialTargetBeacon {
  gx: number;
  gz: number;
  kind: StarterTutorialBeaconKind;
}

export interface StarterTutorialProductionCounts {
  ironGear: number;
  transportBelt: number;
  inserter: number;
  stoneBrick: number;
}

export interface StarterTutorialSnapshot {
  status: StarterTutorialStatus;
  speed: StarterTutorialSpeed;
  phaseIndex: number;
  phaseCount: number;
  phaseTitle: string;
  phaseSummary: string;
  phaseTitles: string[];
  actionDetail: string;
  progress01: number;
  targetBeacon: StarterTutorialTargetBeacon | null;
  machinesCrafted: number;
  machinesPlaced: number;
  oreHandMined: number;
  production: StarterTutorialProductionCounts;
  blockedReason: string | null;
}

export interface StarterTutorialWalkTarget {
  localX: number;
  localZ: number;
  arriveRadius: number;
}

export interface StarterTutorialHost {
  getHeroLocalPos(out: { x: number; z: number }): void;
  setSelectedTool?(toolId: string): void;
  onHandMineStrike?(gx: number, gz: number, resource: CapytorioItemId): void;
  onMachinePlaced?(gx: number, gz: number, machineType: CapytorioMachineType): void;
  onPhaseAdvanced?(phaseIndex: number, phaseTitle: string): void;
  onSnapshotChanged?(snapshot: StarterTutorialSnapshot): void;
  onCompleted?(snapshot: StarterTutorialSnapshot): void;
}

interface RawMaterialRequirement {
  iron_plate: number;
  copper_plate: number;
  stone: number;
}

/**
 * Expands the exact raw materials needed to strictly pocket-craft `count` units of `machineType`
 * via Capytorio's recursive crafting queue (`iron_gear` costs 1 iron_plate per gear in pairs of 2).
 */
export function computeRawMaterialsForMachine(
  machineType: CapytorioMachineType,
  count: number = 1
): RawMaterialRequirement {
  const req: RawMaterialRequirement = { iron_plate: 0, copper_plate: 0, stone: 0 };
  if (count <= 0) return req;
  const cost = CAPYTORIO_MACHINE_SPECS[machineType].craftCost;
  for (const [itemId, amt] of Object.entries(cost) as Array<[CapytorioItemId, number]>) {
    const total = amt * count;
    if (itemId === 'iron_plate') {
      req.iron_plate += total;
    } else if (itemId === 'copper_plate') {
      req.copper_plate += total;
    } else if (itemId === 'stone') {
      req.stone += total;
    } else if (itemId === 'iron_gear') {
      // iron_gear recipe: 2 iron_plate -> 2 iron_gear (always craftable in batches of 2)
      req.iron_plate += Math.ceil(total / 2) * 2;
    } else if (itemId === 'electronic_circuit') {
      req.iron_plate += total;
      req.copper_plate += total;
    }
  }
  return req;
}

function gridToLocalX(gx: number): number {
  return capytorioGridToWorldX(gx) - CAPYTORIO_WORLD_ORIGIN_X;
}

function gridToLocalZ(gz: number): number {
  return capytorioGridToWorldZ(gz) - CAPYTORIO_WORLD_ORIGIN_Z;
}

type ResourceSubGoal =
  | { kind: 'collect_pad' }
  | {
      kind: 'collect_chest';
      item: 'iron_plate' | 'copper_plate';
      chestTile: GridCoord;
      targetPocketCount: number;
      lastChestCount: number;
      stallSec: number;
    }
  | { kind: 'mine_ore'; resource: StarterResourceType; tile: GridCoord; targetPocketCount: number }
  | {
      kind: 'smelt_plate';
      ore: 'iron_ore' | 'copper_ore';
      plate: 'iron_plate' | 'copper_plate';
      furnaceTile: GridCoord;
      targetPocketCount: number;
      loadedOnce: boolean;
      noOreWaitSec: number;
    }
  | {
      kind: 'wait_craft';
      machineType: CapytorioMachineType;
      expectedQty: number;
      pocketBefore: number;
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
  private targetBeacon: StarterTutorialTargetBeacon | null = null;

  // Strictly tracks machines newly pocket-crafted during this tutorial (never consumes free starter stock!)
  private readonly craftedBudget: Record<CapytorioMachineType, number> = {
    drill: 0,
    belt: 0,
    inserter: 0,
    furnace: 0,
    assembler: 0,
    generator: 0,
    lab: 0,
    splitter: 0,
    tunnel: 0,
    chest: 0,
  };

  private machinesCrafted = 0;
  private machinesPlaced = 0;
  private oreHandMined = 0;

  // Active sub-goal when gathering/smelting/crafting materials before placing a machine
  private subGoal: ResourceSubGoal | null = null;

  // Active belt drag progression state
  private beltDragSession: SmartBeltDragSession | null = null;
  private beltDragStepIndex = 0;

  // Hand-mining explicit action counter
  private handMineRemaining = 0;

  // Cadence & timers (zero per-frame allocations)
  private actionCooldownSec = 0;
  private verifyElapsedSec = 0;
  private snapshotEmitTimerSec = 0;
  private snapshotDirty = false;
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
  private stuckCheckTimerSec = 0;
  private lastStuckCheckX = 0;
  private lastStuckCheckZ = 0;
  private stuckRetryCount = 0;
  private currentTickDt = 0.05;

  constructor(engine: CapytorioFactoryEngine, host: StarterTutorialHost) {
    this.engine = engine;
    this.host = host;
  }

  public start(): StarterTutorialSnapshot {
    this.resetInternalState();
    const res = planStarterFactoryForEngine(this.engine);
    if (!res.ok || !res.plan) {
      this.status = 'blocked';
      this.blockedReason =
        res.reason ?? 'Unable to plan a starter factory on the current map.';
      this.actionDetail = this.blockedReason;
      this.targetBeacon = null;
      this.emitSnapshotNow();
      return this.getSnapshot();
    }

    this.plan = res.plan;
    this.totalActionCount = Math.max(
      1,
      res.plan.phases.reduce((sum, p) => sum + p.actions.length, 0)
    );
    this.status = 'running';
    this.phaseIndex = 0;
    this.actionIndex = 0;
    this.completedActionCount = 0;
    this.actionDetail = res.plan.phases[0]?.actions[0]?.label ?? 'Starting tutorial';
    this.host.onPhaseAdvanced?.(0, res.plan.phases[0]?.title ?? 'Starter Factory');
    this.emitSnapshotNow();
    return this.getSnapshot();
  }

  public pause(): void {
    if (this.status === 'running') {
      this.status = 'paused';
      this.hasWalkTarget = false;
      this.emitSnapshotNow();
    }
  }

  public pauseByManualInput(): void {
    if (this.status === 'running') {
      this.status = 'paused_by_input';
      this.hasWalkTarget = false;
      this.emitSnapshotNow();
    }
  }

  public resume(): void {
    if (this.status === 'paused' || this.status === 'paused_by_input') {
      this.status = 'running';
      this.emitSnapshotNow();
    }
  }

  public setSpeed(speed: StarterTutorialSpeed): void {
    if (speed !== 1 && speed !== 2 && speed !== 4) return;
    if (this.speed !== speed) {
      this.speed = speed;
      this.emitSnapshotNow();
    }
  }

  public stop(): void {
    this.resetInternalState();
    this.status = 'idle';
    this.emitSnapshotNow();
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
    return this.status === 'running' && this.hasWalkTarget ? this.walkTargetScratch : null;
  }

  public getTargetBeacon(): StarterTutorialTargetBeacon | null {
    return this.status === 'running' || this.status === 'paused' || this.status === 'paused_by_input'
      ? this.targetBeacon
      : null;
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
          ? 'Iron Gears, Transport Belts, Smart Inserters, Stone Bricks, and Coal Power are running live.'
          : this.status === 'blocked'
            ? (this.blockedReason ?? 'Check World Gen ore settings.')
            : (phase?.summary ?? ''),
      phaseTitles: phases.map((p) => p.title),
      actionDetail: this.actionDetail,
      progress01,
      targetBeacon: this.getTargetBeacon(),
      machinesCrafted: this.machinesCrafted,
      machinesPlaced: this.machinesPlaced,
      oreHandMined: this.oreHandMined,
      production: this.readProductionCounts(),
      blockedReason: this.blockedReason,
    };
  }

  /**
   * Advances the autopilot state machine by `dt` real seconds (internally scaled by `this.speed`
   * for mining/placement/verification cadence).
   */
  public tick(dt: number): void {
    if (this.status !== 'running' || !this.plan) {
      this.hasWalkTarget = false;
      return;
    }

    this.currentTickDt = Math.min(0.25, Math.max(0.001, dt));
    const scaledDt = this.currentTickDt * this.speed;
    if (this.actionCooldownSec > 0) {
      this.actionCooldownSec = Math.max(0, this.actionCooldownSec - scaledDt);
    }

    this.host.getHeroLocalPos(this.heroPosScratch);
    const action = this.getCurrentAction();
    if (!action) {
      this.finishTutorial();
      return;
    }

    // 1. If we have an active resource/crafting sub-goal, execute it first
    if (this.subGoal) {
      this.stepSubGoal(scaledDt);
      this.maybeEmitThrottledSnapshot(dt);
      return;
    }

    // 2. Otherwise step the primary tutorial action
    if (action.kind === 'hand_mine') {
      this.stepExplicitHandMine(action.resource, action.tile, action.amount, action.label);
    } else if (action.kind === 'place_machine') {
      this.stepPlaceMachineAction(action);
    } else if (action.kind === 'drag_belt_line') {
      this.stepBeltDragAction(action);
    } else if (action.kind === 'fuel_generator') {
      this.stepFuelGeneratorAction(action.gx, action.gz, action.amount, action.label);
    } else if (action.kind === 'verify_output') {
      this.stepVerifyOutputAction(action.standTile, scaledDt);
    }

    this.maybeEmitThrottledSnapshot(dt);
  }

  private resetInternalState(): void {
    this.plan = null;
    this.blockedReason = null;
    this.phaseIndex = 0;
    this.actionIndex = 0;
    this.totalActionCount = 1;
    this.completedActionCount = 0;
    this.actionDetail = '';
    this.targetBeacon = null;
    this.subGoal = null;
    this.beltDragSession = null;
    this.beltDragStepIndex = 0;
    this.handMineRemaining = 0;
    this.actionCooldownSec = 0;
    this.verifyElapsedSec = 0;
    this.snapshotEmitTimerSec = 0;
    this.snapshotDirty = false;
    this.hasWalkTarget = false;
    this.walkWaypoints = [];
    this.walkWaypointIndex = 0;
    this.walkGoalGx = Number.NaN;
    this.walkGoalGz = Number.NaN;
    this.walkPathTopoRev = -1;
    this.stuckCheckTimerSec = 0;
    this.lastStuckCheckX = 0;
    this.lastStuckCheckZ = 0;
    this.stuckRetryCount = 0;
    this.machinesCrafted = 0;
    this.machinesPlaced = 0;
    this.oreHandMined = 0;
    for (const k of Object.keys(this.craftedBudget) as CapytorioMachineType[]) {
      this.craftedBudget[k] = 0;
    }
  }

  private getCurrentAction(): StarterTutorialAction | null {
    if (!this.plan) return null;
    const phase = this.plan.phases[this.phaseIndex];
    if (!phase) return null;
    return phase.actions[this.actionIndex] ?? null;
  }

  private advanceToNextAction(): void {
    if (!this.plan) return;
    this.completedActionCount++;
    this.subGoal = null;
    this.beltDragSession = null;
    this.beltDragStepIndex = 0;
    this.handMineRemaining = 0;

    const curPhase = this.plan.phases[this.phaseIndex];
    if (curPhase && this.actionIndex + 1 < curPhase.actions.length) {
      this.actionIndex++;
    } else if (this.phaseIndex + 1 < this.plan.phases.length) {
      this.phaseIndex++;
      this.actionIndex = 0;
      const nextPhase = this.plan.phases[this.phaseIndex];
      this.host.onPhaseAdvanced?.(this.phaseIndex, nextPhase.title);
    } else {
      this.finishTutorial();
      return;
    }

    const nextAction = this.getCurrentAction();
    if (nextAction) {
      this.actionDetail = nextAction.label;
    }
    this.emitSnapshotNow();
  }

  private finishTutorial(customDetail?: string): void {
    this.status = 'completed';
    this.hasWalkTarget = false;
    this.targetBeacon = null;
    this.actionDetail =
      customDetail ??
      'Starter factory active — collect Gears, Belts, Inserters & Bricks from Supply Chests anytime.';
    this.host.setSelectedTool?.('inspect');
    this.emitSnapshotNow();
    this.host.onCompleted?.(this.getSnapshot());
  }

  private clearWalkPath(): void {
    this.walkWaypoints = [];
    this.walkWaypointIndex = 0;
    this.walkGoalGx = Number.NaN;
    this.walkGoalGz = Number.NaN;
    this.stuckCheckTimerSec = 0;
    this.stuckRetryCount = 0;
  }

  private setWalkGoalToGrid(
    gx: number,
    gz: number,
    arriveRadius: number,
    beaconKind: StarterTutorialBeaconKind,
    realDt: number = 0.05
  ): boolean {
    const goalLx = gridToLocalX(gx);
    const goalLz = gridToLocalZ(gz);
    this.targetBeacon = { gx, gz, kind: beaconKind };
    const directDist = Math.hypot(goalLx - this.heroPosScratch.x, goalLz - this.heroPosScratch.z);
    if (directDist <= arriveRadius) {
      this.hasWalkTarget = false;
      this.clearWalkPath();
      return true;
    }

    // Recompute obstacle-avoiding waypoint path when destination changes or factory topology updates
    const needsReplan =
      this.walkGoalGx !== gx ||
      this.walkGoalGz !== gz ||
      this.walkPathTopoRev !== this.engine.topologyRevision ||
      this.walkWaypointIndex >= this.walkWaypoints.length;

    if (needsReplan) {
      const startGx = worldToCapytorioGridX(CAPYTORIO_WORLD_ORIGIN_X + this.heroPosScratch.x);
      const startGz = worldToCapytorioGridZ(CAPYTORIO_WORLD_ORIGIN_Z + this.heroPosScratch.z);
      const arriveTiles = Math.max(1, Math.floor((arriveRadius * 0.75) / CAPYTORIO_TILE_SIZE));
      this.walkWaypoints = routeWalkableHeroPath(
        this.engine,
        { gx: startGx, gz: startGz },
        { gx, gz },
        arriveTiles
      );
      this.walkWaypointIndex = 0;
      this.walkGoalGx = gx;
      this.walkGoalGz = gz;
      this.walkPathTopoRev = this.engine.topologyRevision;
      this.stuckCheckTimerSec = 0;
      this.lastStuckCheckX = this.heroPosScratch.x;
      this.lastStuckCheckZ = this.heroPosScratch.z;
    }

    // Advance past intermediate waypoints as the Capybara reaches them
    while (this.walkWaypointIndex < this.walkWaypoints.length - 1) {
      const wp = this.walkWaypoints[this.walkWaypointIndex];
      const wpDist = Math.hypot(
        gridToLocalX(wp.gx) - this.heroPosScratch.x,
        gridToLocalZ(wp.gz) - this.heroPosScratch.z
      );
      if (wpDist <= 1.35) {
        this.walkWaypointIndex++;
      } else {
        break;
      }
    }

    // Stuck-recovery monitor: if collision stalls forward progress for >0.65s, replan from live position
    this.stuckCheckTimerSec += this.currentTickDt;
    if (this.stuckCheckTimerSec >= 0.65) {
      const moved = Math.hypot(
        this.heroPosScratch.x - this.lastStuckCheckX,
        this.heroPosScratch.z - this.lastStuckCheckZ
      );
      this.lastStuckCheckX = this.heroPosScratch.x;
      this.lastStuckCheckZ = this.heroPosScratch.z;
      this.stuckCheckTimerSec = 0;
      if (moved < 0.35) {
        this.stuckRetryCount++;
        if (this.stuckRetryCount >= 2 && directDist <= arriveRadius + 3.5) {
          // Close enough to interact across an adjacent machine boundary
          this.hasWalkTarget = false;
          this.clearWalkPath();
          return true;
        }
        // Force fresh path around current buildings
        this.walkPathTopoRev = -1;
        // Apply a small perpendicular sidestep waypoint to break head-on wall contact
        const activeWp = this.walkWaypoints[this.walkWaypointIndex];
        if (activeWp) {
          const dx = gridToLocalX(activeWp.gx) - this.heroPosScratch.x;
          const dz = gridToLocalZ(activeWp.gz) - this.heroPosScratch.z;
          const len = Math.max(0.001, Math.hypot(dx, dz));
          const sideSign = this.stuckRetryCount % 2 === 0 ? 1 : -1;
          this.walkTargetScratch.localX = this.heroPosScratch.x + (-dz / len) * 2.6 * sideSign;
          this.walkTargetScratch.localZ = this.heroPosScratch.z + (dx / len) * 2.6 * sideSign;
          this.walkTargetScratch.arriveRadius = 0.8;
          this.hasWalkTarget = true;
          return false;
        }
      } else {
        this.stuckRetryCount = 0;
      }
    }

    const activeWp = this.walkWaypoints[this.walkWaypointIndex];
    const isFinalWp = this.walkWaypointIndex >= this.walkWaypoints.length - 1;
    this.walkTargetScratch.localX = activeWp ? gridToLocalX(activeWp.gx) : goalLx;
    this.walkTargetScratch.localZ = activeWp ? gridToLocalZ(activeWp.gz) : goalLz;
    this.walkTargetScratch.arriveRadius = isFinalWp ? arriveRadius : 1.1;
    this.hasWalkTarget = true;
    return false;
  }

  private setDetail(detail: string): void {
    if (this.actionDetail !== detail) {
      this.actionDetail = detail;
      this.snapshotDirty = true;
    }
  }

  private stepExplicitHandMine(
    resource: StarterResourceType,
    tile: GridCoord,
    amount: number,
    label: string
  ): void {
    if (this.handMineRemaining <= 0) {
      this.handMineRemaining = amount;
    }
    this.host.setSelectedTool?.('mine');
    const arrived = this.setWalkGoalToGrid(tile.gx, tile.gz, 4.2, 'mine');
    if (!arrived) {
      this.setDetail(`Walking to ${resource.replace('_', ' ')} patch`);
      return;
    }
    const minedSoFar = amount - this.handMineRemaining;
    this.setDetail(`${label} (${minedSoFar}/${amount})`);
    if (this.actionCooldownSec > 0) return;

    const mined = this.engine.handMineAt(tile.gx, tile.gz, 2);
    if (mined) {
      this.oreHandMined += 2;
      this.handMineRemaining = Math.max(0, this.handMineRemaining - 2);
      this.host.onHandMineStrike?.(tile.gx, tile.gz, mined);
      this.actionCooldownSec = 0.42;
      this.snapshotDirty = true;
      if (this.handMineRemaining <= 0) {
        this.advanceToNextAction();
      }
    } else {
      // Ore tile depleted; move on gracefully
      this.advanceToNextAction();
    }
  }

  /**
   * Counts all remaining unbuilt machines of `machineType` in the active phase so the runner
   * can pocket-craft them in one clean batch instead of one machine at a time.
   * Before the Iron Plate Supply Chest is online (early Phase 2 bootstrap), only batch up to
   * the Supply Chest itself so Drill #1 + Foundry #1 automate immediately without extra hand-mining.
   */
  private countRemainingMachineInPhase(machineType: CapytorioMachineType): number {
    if (!this.plan) return 1;
    const phase = this.plan.phases[this.phaseIndex];
    if (!phase) return 1;
    // Before Drill #1 + Belt + Inserter #1 connect to Foundry #1, craft 1 at a time so automation starts ASAP
    if (!this.getActiveSupplyChestFor('iron_plate') && !this.isOrePipelineConnected('iron_ore')) {
      return 1;
    }
    const stopAfterIronChest = !this.getActiveSupplyChestFor('iron_plate');
    let total = 0;
    for (let ai = this.actionIndex; ai < phase.actions.length; ai++) {
      const act = phase.actions[ai];
      if (act.kind === 'place_machine' && act.machineType === machineType) {
        const existing = this.engine.getMachineAt(act.gx, act.gz);
        if (
          !existing ||
          existing.type !== act.machineType ||
          existing.gx !== act.gx ||
          existing.gz !== act.gz
        ) {
          total++;
        }
      } else if (act.kind === 'drag_belt_line' && machineType === 'belt') {
        const startIdx = ai === this.actionIndex ? this.beltDragStepIndex : 0;
        for (let bi = startIdx; bi < act.path.length; bi++) {
          const pt = act.path[bi];
          const existing = this.engine.getMachineAt(pt.gx, pt.gz);
          if (!existing || existing.type !== 'belt') {
            total++;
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
   * pocket-craft ALL remaining unbuilt machines in the current phase (net of `this.craftedBudget`),
   * so the capybara stocks up once per phase from Supply Chests instead of running back and forth.
   */
  private computeRemainingPhaseMaterialNeeds(): RawMaterialRequirement {
    const totalReq: RawMaterialRequirement = { iron_plate: 0, copper_plate: 0, stone: 0 };
    if (!this.plan) return totalReq;
    const phase = this.plan.phases[this.phaseIndex];
    if (!phase) return totalReq;

    // During early Phase 2 bootstrap before Drill #1 -> Foundry #1 is even wired, don't ask to
    // hand-smelt the entire phase before building Drill #1 & the Iron Ore belt!
    const ironChestOnline = Boolean(this.getActiveSupplyChestFor('iron_plate'));
    if (!ironChestOnline && !this.isOrePipelineConnected('iron_ore')) {
      return totalReq;
    }

    const neededByType: Partial<Record<CapytorioMachineType, number>> = {};
    for (let ai = this.actionIndex; ai < phase.actions.length; ai++) {
      const act = phase.actions[ai];
      if (act.kind === 'place_machine') {
        const existing = this.engine.getMachineAt(act.gx, act.gz);
        if (
          !existing ||
          existing.type !== act.machineType ||
          existing.gx !== act.gx ||
          existing.gz !== act.gz
        ) {
          neededByType[act.machineType] = (neededByType[act.machineType] ?? 0) + 1;
        }
      } else if (act.kind === 'drag_belt_line') {
        const startIdx = ai === this.actionIndex ? this.beltDragStepIndex : 0;
        let missingBelts = 0;
        for (let bi = startIdx; bi < act.path.length; bi++) {
          const pt = act.path[bi];
          const existing = this.engine.getMachineAt(pt.gx, pt.gz);
          if (!existing || existing.type !== 'belt') {
            missingBelts++;
          }
        }
        if (missingBelts > 0) {
          neededByType.belt = (neededByType.belt ?? 0) + missingBelts;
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

    for (const [mKey, rawCount] of Object.entries(neededByType) as Array<
      [CapytorioMachineType, number]
    >) {
      const uncrafted = Math.max(0, rawCount - (this.craftedBudget[mKey] ?? 0));
      if (uncrafted <= 0) continue;
      const req = computeRawMaterialsForMachine(mKey, uncrafted);
      totalReq.iron_plate += req.iron_plate;
      totalReq.copper_plate += req.copper_plate;
      totalReq.stone += req.stone;
    }

    return totalReq;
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

  private getActiveSupplyChestFor(item: 'iron_plate' | 'copper_plate'): GridCoord | null {
    if (!this.plan) return null;
    const tile =
      item === 'iron_plate'
        ? this.plan.supplyChests.ironPlate
        : this.plan.supplyChests.copperPlate;
    const m = this.engine.getMachineAt(tile.gx, tile.gz);
    if (m && isCapytorioStorageChest(m)) return tile;
    return null;
  }

  /**
   * Ensures at least `neededQty` freshly pocket-crafted machines of `machineType` exist in
   * `this.craftedBudget`. If not, collects a full phase-sized batch strictly from Supply Chests
   * (or Landing Pad / initial bootstrap foundry before chests exist — never from belts!) and
   * crafts the requested batch cleanly.
   */
  private ensureCraftedMachineBudget(
    machineType: CapytorioMachineType,
    neededQty: number
  ): boolean {
    if (!this.plan) return false;
    const haveBudget = this.craftedBudget[machineType] ?? 0;
    if (haveBudget >= neededQty) {
      return true;
    }

    const toCraft = neededQty - haveBudget;
    const maxAff = this.engine.getMaxAffordableCraftBatches('machine', machineType, toCraft);

    // 1. If we can already afford the ENTIRE requested batch right now, craft it immediately!
    if (maxAff >= toCraft) {
      const pocketBefore = this.engine.getPocketMachineCount(machineType);
      const res = this.engine.enqueueMachineCraft(machineType, toCraft);
      if (res.ok && res.queuedBatches > 0) {
        const specName = CAPYTORIO_MACHINE_SPECS[machineType].shortName;
        this.setDetail(
          toCraft > 1 ? `Pocket-crafting ${toCraft}× ${specName}` : `Pocket-crafting ${specName}`
        );
        this.subGoal = {
          kind: 'wait_craft',
          machineType,
          expectedQty: res.queuedBatches,
          pocketBefore,
        };
        this.hasWalkTarget = false;
        this.snapshotDirty = true;
        return false;
      }
    }

    // 2. Otherwise compute the FULL remaining phase material requirement so we make ONE
    //    Supply Chest / Stone trip per phase instead of running back and forth for a few plates!
    const actionReq = computeRawMaterialsForMachine(machineType, toCraft);
    const phaseReq = this.computeRemainingPhaseMaterialNeeds();
    const targetStone = Math.max(actionReq.stone, phaseReq.stone);
    const targetCopper = Math.max(actionReq.copper_plate, phaseReq.copper_plate);
    const targetIron = Math.max(actionReq.iron_plate, phaseReq.iron_plate);

    // Check Stone shortfall first (single batch trip to Stone patch for the whole phase)
    if (targetStone > 0 && this.engine.getPocketItemCount('stone') < targetStone) {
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

    // Check Copper Plate shortfall — prefer Copper Plate Supply Chest strictly over belts!
    const pocketCopper = this.engine.getPocketItemCount('copper_plate');
    if (targetCopper > 0 && pocketCopper < targetCopper) {
      const copperChestTile = this.getActiveSupplyChestFor('copper_plate');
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
        this.setDetail(`Walking to Copper Plate Supply Chest (need ${cappedTarget})`);
        this.snapshotDirty = true;
        return false;
      }
      if (this.engine.getLandingPadItemCount('copper_plate') > 0) {
        this.subGoal = { kind: 'collect_pad' };
        this.setDetail('Collecting starter Copper Plates from Landing Pad');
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
        };
        this.setDetail(`Smelting Copper Plates (need ${targetCopper})`);
        this.snapshotDirty = true;
        return false;
      }
      this.status = 'blocked';
      this.blockedReason =
        'No Copper Supply Chest or Furnace is available and no starter Copper Plates remain on the Landing Pad.';
      this.actionDetail = this.blockedReason;
      this.emitSnapshotNow();
      return false;
    }

    // Check Iron Plate shortfall — ALWAYS collect from Iron Plate Supply Chest once built!
    const pocketIron = this.engine.getPocketItemCount('iron_plate');
    if (targetIron > 0 && pocketIron < targetIron) {
      const ironChestTile = this.getActiveSupplyChestFor('iron_plate');
      if (ironChestTile) {
        const chestM = this.engine.getMachineAt(ironChestTile.gx, ironChestTile.gz)!;
        const chestCap = Math.max(10, this.engine.getEffectiveChestCapacity(chestM));
        const cappedTarget = Math.min(targetIron, pocketIron + chestCap);
        // If we already have a partial pocket stock large enough to craft part of an oversized
        // batch that exceeds one full chest load, craft what we already have first so we don't loop
        if (maxAff > 0 && targetIron - pocketIron > chestCap && pocketIron >= chestCap) {
          const pocketBefore = this.engine.getPocketMachineCount(machineType);
          const res = this.engine.enqueueMachineCraft(machineType, maxAff);
          if (res.ok && res.queuedBatches > 0) {
            const specName = CAPYTORIO_MACHINE_SPECS[machineType].shortName;
            this.setDetail(
              maxAff > 1 ? `Pocket-crafting ${maxAff}× ${specName}` : `Pocket-crafting ${specName}`
            );
            this.subGoal = {
              kind: 'wait_craft',
              machineType,
              expectedQty: res.queuedBatches,
              pocketBefore,
            };
            this.hasWalkTarget = false;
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
        this.setDetail(`Walking to Iron Plate Supply Chest (need ${cappedTarget})`);
        this.snapshotDirty = true;
        return false;
      }
      // First-furnace & early Phase 2 bootstrap before the Iron Plate Supply Chest is built:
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
        };
        this.setDetail(`Smelting Iron Plates for this step (need ${targetIron})`);
        this.snapshotDirty = true;
        return false;
      }
      this.status = 'blocked';
      this.blockedReason =
        'No Furnace exists yet and no starter Iron Plates remain on the Landing Pad to craft the first Foundry.';
      this.actionDetail = this.blockedReason;
      this.emitSnapshotNow();
      return false;
    }

    // Defensive fallback: if we can afford >= 1 unit (e.g. using pre-existing gears/circuits in pocket)
    if (maxAff > 0) {
      const batch = Math.min(toCraft, maxAff);
      const pocketBefore = this.engine.getPocketMachineCount(machineType);
      const res = this.engine.enqueueMachineCraft(machineType, batch);
      if (res.ok && res.queuedBatches > 0) {
        const specName = CAPYTORIO_MACHINE_SPECS[machineType].shortName;
        this.setDetail(
          batch > 1 ? `Pocket-crafting ${batch}× ${specName}` : `Pocket-crafting ${specName}`
        );
        this.subGoal = {
          kind: 'wait_craft',
          machineType,
          expectedQty: res.queuedBatches,
          pocketBefore,
        };
        this.hasWalkTarget = false;
        this.snapshotDirty = true;
        return false;
      }
    }

    this.status = 'blocked';
    this.blockedReason = `Unable to gather ingredients to pocket-craft ${CAPYTORIO_MACHINE_SPECS[machineType].name}.`;
    this.actionDetail = this.blockedReason;
    this.emitSnapshotNow();
    return false;
  }

  private isOrePipelineConnected(ore: 'iron_ore' | 'copper_ore'): boolean {
    if (!this.plan) return false;
    const hx = this.plan.hubOrigin.gx;
    const hz = this.plan.hubOrigin.gz;
    if (ore === 'iron_ore') {
      const drill = this.engine.getMachineAt(
        this.plan.patches.iron_ore.drillGx,
        this.plan.patches.iron_ore.drillGz
      );
      const intakeBelt = this.engine.getMachineAt(hx, hz);
      const ins1 = this.engine.getMachineAt(hx, hz + 1);
      const furn1 = this.engine.getMachineAt(hx, hz + 2);
      return Boolean(
        drill?.type === 'drill' &&
          intakeBelt?.type === 'belt' &&
          ins1?.type === 'inserter' &&
          furn1?.type === 'furnace'
      );
    }
    const drill = this.engine.getMachineAt(
      this.plan.patches.copper_ore.drillGx,
      this.plan.patches.copper_ore.drillGz
    );
    const cuIns = this.engine.getMachineAt(hx + 8, hz + 1);
    const cuFurn = this.engine.getMachineAt(hx + 8, hz + 2);
    const beltLast = this.plan.copperBeltPath[this.plan.copperBeltPath.length - 1];
    const intakeBelt = beltLast ? this.engine.getMachineAt(beltLast.gx, beltLast.gz) : undefined;
    return Boolean(
      drill?.type === 'drill' &&
        cuIns?.type === 'inserter' &&
        cuFurn?.type === 'furnace' &&
        intakeBelt?.type === 'belt'
    );
  }

  private findActiveFurnaceTileFor(plate: 'iron_plate' | 'copper_plate'): GridCoord | null {
    if (!this.plan) return null;
    if (plate === 'copper_plate') {
      const cu = this.plan.copperFurnaceTile;
      const mCu = this.engine.getMachineAt(cu.gx, cu.gz);
      if (mCu && mCu.type === 'furnace') return cu;
      return null;
    }
    for (let i = 0; i < this.plan.ironFurnaceTiles.length; i++) {
      const t = this.plan.ironFurnaceTiles[i];
      const m = this.engine.getMachineAt(t.gx, t.gz);
      if (m && m.type === 'furnace') return t;
    }
    // Check if player already had any furnace on the map
    for (const m of this.engine.machines.values()) {
      if (m.type === 'furnace') {
        return { gx: m.gx, gz: m.gz };
      }
    }
    return null;
  }

  private stepSubGoal(scaledDt: number): void {
    const goal = this.subGoal;
    if (!goal || !this.plan) return;

    if (goal.kind === 'wait_craft') {
      this.hasWalkTarget = false;
      const specName = CAPYTORIO_MACHINE_SPECS[goal.machineType].shortName;
      const qLen = this.engine.craftingQueue.length;
      if (qLen === 0) {
        // Verify actual pocket gain so cancelling a craft during pause never drains pre-existing starter stock
        const pocketAfter = this.engine.getPocketMachineCount(goal.machineType);
        const actualCrafted = Math.min(goal.expectedQty, Math.max(0, pocketAfter - goal.pocketBefore));
        if (actualCrafted > 0) {
          this.craftedBudget[goal.machineType] =
            (this.craftedBudget[goal.machineType] ?? 0) + actualCrafted;
          this.machinesCrafted += actualCrafted;
        }
        this.subGoal = null;
        this.snapshotDirty = true;
      } else {
        const cur = this.engine.craftingQueue[0];
        const pct = Math.round(Math.max(0, Math.min(1, cur.progress)) * 100);
        this.setDetail(`Pocket-crafting ${specName} (${pct}%)`);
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
        this.setDetail('Walking to Landing Pad for starter salvage plates');
        return;
      }
      if (this.actionCooldownSec > 0) return;
      this.engine.takeLandingPadItemsToPocket('iron_plate');
      this.engine.takeLandingPadItemsToPocket('copper_plate');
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
        this.subGoal = null;
        return;
      }
      const labelName = goal.item === 'iron_plate' ? 'Iron Plate' : 'Copper Plate';
      const arrived = this.setWalkGoalToGrid(goal.chestTile.gx, goal.chestTile.gz, 4.5, 'smelt');
      if (!arrived) {
        this.setDetail(`Walking to ${labelName} Supply Chest (need ${goal.targetPocketCount})`);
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

      const combined = pocketHave + chestCount;
      this.setDetail(
        `Stocking up at ${labelName} Supply Chest (${Math.min(combined, goal.targetPocketCount)}/${goal.targetPocketCount})`
      );

      // Wait until the Supply Chest holds enough for the ENTIRE phase batch (or fills to capacity)
      // before scooping in one clean motion — never grabbing 1-2 plates at a time!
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
        this.setDetail(`Walking to ${goal.resource.replace('_', ' ')} patch`);
        return;
      }
      const have = this.engine.getPocketItemCount(goal.resource);
      this.setDetail(
        `Hand-mining ${goal.resource.replace('_', ' ')} (${have}/${goal.targetPocketCount})`
      );
      if (this.actionCooldownSec > 0) return;
      const mined = this.engine.handMineAt(goal.tile.gx, goal.tile.gz, 2);
      if (mined) {
        this.oreHandMined += 2;
        this.host.onHandMineStrike?.(goal.tile.gx, goal.tile.gz, mined);
        this.actionCooldownSec = 0.36;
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

    if (goal.kind === 'smelt_plate') {
      const havePlate = this.engine.getPocketItemCount(goal.plate);
      if (havePlate >= goal.targetPocketCount) {
        this.subGoal = null;
        return;
      }

      const furnace = this.engine.getMachineAt(goal.furnaceTile.gx, goal.furnaceTile.gz);
      if (!furnace || furnace.type !== 'furnace') {
        this.subGoal = null;
        return;
      }

      const shortage = goal.targetPocketCount - havePlate;
      const inFurnaceInput = furnace.inputBuffer[goal.ore] ?? 0;
      const inFurnaceOutput = furnace.outputBuffer[goal.plate] ?? 0;
      const haveOre = this.engine.getPocketItemCount(goal.ore);

      // Only skip hand-mining if the FULL automated ore delivery pipeline (drill + belt + inserter)
      // is actually wired into this furnace AND ore hasn't stalled for >3s!
      const drillPatch =
        goal.ore === 'iron_ore' ? this.plan.patches.iron_ore : this.plan.patches.copper_ore;
      const pipelineConnected = this.isOrePipelineConnected(goal.ore);
      if (inFurnaceInput > 0 || inFurnaceOutput > 0 || haveOre > 0) {
        goal.noOreWaitSec = 0;
      } else if (pipelineConnected) {
        goal.noOreWaitSec += scaledDt;
      }
      const needsHandMinedOre =
        (!pipelineConnected || goal.noOreWaitSec >= 3.0) &&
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

      // Walk to the furnace to load ore and collect freshly smelted plates
      const arrivedFurnace = this.setWalkGoalToGrid(
        goal.furnaceTile.gx + 1,
        goal.furnaceTile.gz + 1,
        4.6,
        'smelt'
      );
      if (!arrivedFurnace) {
        this.setDetail(`Walking to Foundry to collect ${goal.plate.replace('_', ' ')}s`);
        return;
      }

      // Load hand-mined ore specifically matching this smelting target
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

      // Collect smelted plates strictly from bootstrap foundry output buffers (NEVER directly off belts!)
      this.engine.takeMachineOutputsToPocket(goal.furnaceTile.gx, goal.furnaceTile.gz);
      if (goal.plate === 'iron_plate') {
        for (let i = 0; i < this.plan.ironFurnaceTiles.length; i++) {
          const ft = this.plan.ironFurnaceTiles[i];
          this.engine.takeMachineOutputsToPocket(ft.gx, ft.gz);
        }
      }

      const nowHave = this.engine.getPocketItemCount(goal.plate);
      this.setDetail(
        `Smelting ${goal.plate.replace('_', ' ')}s (${Math.min(nowHave, goal.targetPocketCount)}/${goal.targetPocketCount})`
      );
      if (nowHave >= goal.targetPocketCount) {
        this.subGoal = null;
      }
    }
  }

  private stepPlaceMachineAction(action: PlannedMachineBuild): void {
    // Check if already placed (e.g. player placed it manually while paused)
    const existing = this.engine.getMachineAt(action.gx, action.gz);
    if (
      existing &&
      existing.type === action.machineType &&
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

    // Batch-craft all remaining machines of this type for the current phase in one clean pass
    const batchNeeded = this.countRemainingMachineInPhase(action.machineType);
    if (!this.ensureCraftedMachineBudget(action.machineType, batchNeeded)) {
      return;
    }

    // Walk within comfortable building reach of the machine anchor
    const targetX = action.machineType === 'drill' || action.machineType === 'assembler' || action.machineType === 'generator'
      ? action.gx + 1
      : action.gx;
    const targetZ = action.machineType === 'drill' || action.machineType === 'assembler' || action.machineType === 'generator'
      ? action.gz + 1
      : action.gz;

    this.host.setSelectedTool?.(action.machineType);
    const arrived = this.setWalkGoalToGrid(targetX, targetZ, 6.2, 'build');
    if (!arrived) {
      this.setDetail(`Walking to build site · ${action.label}`);
      return;
    }

    this.setDetail(action.label);
    if (this.actionCooldownSec > 0) return;

    this.engine.selectedDir = action.dir;
    const res = this.engine.placeMachine(
      action.machineType,
      action.gx,
      action.gz,
      action.dir,
      action.recipeId
    );
    if (res.ok) {
      if (action.chestSlotLimit !== undefined && action.machineType === 'chest') {
        this.engine.setChestSlotLimitAt(action.gx, action.gz, action.chestSlotLimit);
      }
      this.craftedBudget[action.machineType] = Math.max(
        0,
        (this.craftedBudget[action.machineType] ?? 1) - 1
      );
      this.machinesPlaced++;
      this.host.onMachinePlaced?.(action.gx, action.gz, action.machineType);
      this.actionCooldownSec = 0.34;
      this.advanceToNextAction();
    } else {
      // Pause with a clear explanation if a player-placed obstacle blocks a critical build tile
      this.status = 'paused';
      this.hasWalkTarget = false;
      this.actionDetail = `Build tile blocked (${res.reason ?? 'obstructed'}) — clear tile and Resume, or Take Over.`;
      this.emitSnapshotNow();
    }
  }

  private stepBeltDragAction(action: PlannedBeltDrag): void {
    const path = action.path;
    if (path.length === 0) {
      this.advanceToNextAction();
      return;
    }

    if (this.beltDragStepIndex >= path.length) {
      // Apply optional final-tile orientation override (e.g. dead-end South turn on Iron Bus)
      if (action.finalDirOverride !== undefined) {
        const last = path[path.length - 1];
        this.engine.setBeltDirectionAt(last.gx, last.gz, action.finalDirOverride);
      }
      this.beltDragSession = null;
      this.beltDragStepIndex = 0;
      this.advanceToNextAction();
      return;
    }

    // Craft ALL remaining unbuilt belts needed for this belt line in one single batch!
    const tile = path[this.beltDragStepIndex];
    const alreadyBelt = this.engine.getMachineAt(tile.gx, tile.gz)?.type === 'belt';
    if (!alreadyBelt) {
      let remainingNeeded = 0;
      for (let i = this.beltDragStepIndex; i < path.length; i++) {
        const m = this.engine.getMachineAt(path[i].gx, path[i].gz);
        if (!m || m.type !== 'belt') remainingNeeded++;
      }
      if (!this.ensureCraftedMachineBudget('belt', Math.max(1, remainingNeeded))) {
        return;
      }
    }

    this.host.setSelectedTool?.('belt');
    const arrived = this.setWalkGoalToGrid(tile.gx, tile.gz, 7.5, 'build');
    if (!arrived) {
      this.setDetail(`${action.label} (${this.beltDragStepIndex}/${path.length})`);
      return;
    }

    this.setDetail(`${action.label} (${this.beltDragStepIndex + 1}/${path.length})`);
    if (this.actionCooldownSec > 0) return;

    if (!this.beltDragSession) {
      const start = path[0];
      const next = path[1];
      let initialDir: CapytorioDirection = action.finalDirOverride ?? 1;
      if (next) {
        const dx = next.gx - start.gx;
        const dz = next.gz - start.gz;
        initialDir = dx > 0 ? 1 : dx < 0 ? 3 : dz > 0 ? 2 : 0;
      }
      this.engine.selectedDir = initialDir;

      // Place first tile cleanly (if not already a belt), then start smart belt drag session
      const existingStart = this.engine.getMachineAt(start.gx, start.gz);
      if (!existingStart) {
        const placed = this.engine.placeMachine('belt', start.gx, start.gz, initialDir);
        if (placed.ok) {
          this.craftedBudget.belt = Math.max(0, (this.craftedBudget.belt ?? 1) - 1);
          this.machinesPlaced++;
          this.host.onMachinePlaced?.(start.gx, start.gz, 'belt');
        }
      } else if (existingStart.type === 'belt') {
        this.engine.setBeltDirectionAt(start.gx, start.gz, initialDir);
      }
      this.beltDragSession = this.engine.createSmartBeltDragSession('belt', start.gx, start.gz, true);
      this.beltDragStepIndex = 1;
      this.actionCooldownSec = 0.14;
      this.snapshotDirty = true;
      return;
    }

    const stepRes = this.engine.stepSmartBeltDrag(this.beltDragSession, tile.gx, tile.gz);
    if (stepRes.placedDelta > 0) {
      this.craftedBudget.belt = Math.max(0, (this.craftedBudget.belt ?? 1) - stepRes.placedDelta);
      this.machinesPlaced += stepRes.placedDelta;
      this.host.onMachinePlaced?.(tile.gx, tile.gz, 'belt');
    }
    this.beltDragStepIndex++;
    this.actionCooldownSec = 0.14;
    this.snapshotDirty = true;
  }

  private stepFuelGeneratorAction(
    gx: number,
    gz: number,
    amount: number,
    label: string
  ): void {
    const arrived = this.setWalkGoalToGrid(gx + 1, gz + 1, 5.5, 'build');
    if (!arrived) {
      this.setDetail('Walking to Coal Steam Generator');
      return;
    }
    this.setDetail(label);
    if (this.actionCooldownSec > 0) return;

    this.engine.insertPocketFuelToGenerator(gx, gz, amount);
    this.actionCooldownSec = 0.25;
    this.advanceToNextAction();
  }

  private stepVerifyOutputAction(standTile: GridCoord, scaledDt: number): void {
    const arrived = this.setWalkGoalToGrid(standTile.gx, standTile.gz, 2.5, 'view');
    if (!arrived) {
      this.setDetail('Stepping back to inspect the running starter factory');
      return;
    }

    this.verifyElapsedSec += scaledDt;
    const prod = this.readProductionCounts();
    this.setDetail(
      `Producing live · Gears ${prod.ironGear} · Belts ${prod.transportBelt} · Inserters ${prod.inserter}`
    );

    const allThreeLive =
      prod.ironGear >= 1 && prod.transportBelt >= 1 && prod.inserter >= 1;
    // Finish once all 3 starter items have visibly reached their Supply Chests (with a truthful safety timeout)
    if (allThreeLive) {
      this.finishTutorial();
    } else if (this.verifyElapsedSec >= 65) {
      const missing: string[] = [];
      if (prod.ironGear < 1) missing.push('Gears');
      if (prod.transportBelt < 1) missing.push('Belts');
      if (prod.inserter < 1) missing.push('Inserters');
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

    const gearAsm = this.engine.getMachineAt(this.plan.hubOrigin.gx, this.plan.hubOrigin.gz + 6);
    const beltAsm = this.engine.getMachineAt(this.plan.hubOrigin.gx + 3, this.plan.hubOrigin.gz + 6);
    const insAsm = this.engine.getMachineAt(this.plan.hubOrigin.gx + 7, this.plan.hubOrigin.gz + 6);

    return {
      ironGear:
        (gearChest?.outputBuffer.iron_gear ?? 0) + (gearAsm?.outputBuffer.iron_gear ?? 0),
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
