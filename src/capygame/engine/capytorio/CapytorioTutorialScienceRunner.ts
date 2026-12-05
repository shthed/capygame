// Stateful Interactive Autopilot Runner for the Capytorio Science & Labs Tutorial
// Expands an existing Starter Factory (or delegates to Starter Factory bootstrap if missing)
// to automate Red (Automation), Green (Logistic), and Military science packs into a 4-Lab array.
// Feeds Labs cleanly while respecting player research choice (never overwrites activeTechId).
// Zero Three.js dependencies — 100% unit-testable via node:test.

import {
  CAPYTORIO_LANDING_PAD_GX,
  CAPYTORIO_LANDING_PAD_GZ,
  CAPYTORIO_TILE_SIZE,
  CAPYTORIO_WORLD_ORIGIN_X,
  CAPYTORIO_WORLD_ORIGIN_Z,
  RECIPE_BY_ID,
  isCapytorioStorageChest,
  type CapytorioDirection,
  type CapytorioItemId,
  type CapytorioMachineType,
  type CapytorioRecipeId,
  type CapytorioTechId,
} from '../CapytorioData';
import {
  capytorioGridToWorldX,
  capytorioGridToWorldZ,
  worldToCapytorioGridX,
  worldToCapytorioGridZ,
  type CapytorioFactoryEngine,
  type SmartBeltDragSession,
} from '../CapytorioFactoryEngine';
import { isCapytorioWaterTerrain, sampleCapytorioTerrain } from './CapytorioTerrainGen';
import {
  findNearestWalkableHeroTile,
  hasClearHeroLineOfSight,
  routeBeltWithTunnels,
  routeWalkableHeroPath,
  tileKey,
  type GridCoord,
  type PlannedBeltDrag,
  type PlannedMachineBuild,
  type PlannedTunnelPair,
  type StarterResourceType,
} from './CapytorioStarterTutorialPlanner';
import {
  CapytorioStarterTutorialRunner,
  computeRawMaterialsForItem,
  computeTutorialActionCooldownDt,
  computeTutorialBeltStepCooldownSec,
  computeTutorialReadingHoldSec,
  findStraightBeltRunEndIndex,
  isComplexTutorialMachineType,
  isStraightBeltDragStep,
  isValidStarterTutorialSpeed,
  type CapytorioAutopilotRunner,
  type StarterTutorialBeaconKind,
  type StarterTutorialHost,
  type StarterTutorialSciencePrereqItem,
  type StarterTutorialScienceTelemetry,
  type StarterTutorialSnapshot,
  type StarterTutorialSpeed,
  type StarterTutorialStatus,
  type StarterTutorialTargetBeacon,
  type StarterTutorialWalkTarget,
} from './CapytorioStarterTutorialRunner';
import {
  MILITARY_SCIENCE_PREREQ_TECHS,
  inspectScienceFactoryReadiness,
  planMilitaryScienceWingForEngine,
  planRedGreenScienceForEngine,
  resolveScienceToolId,
  type ScienceTutorialAction,
  type ScienceTutorialPlan,
  type ScienceVerifyLabsAction,
} from './CapytorioTutorialSciencePlanner';
import type { ResolvedStampPort } from './CapytorioTutorialStampEngine';

const PLACE_REACH_TILES = 7.5;
const MINE_REACH_TILES = 3.8;

const MILITARY_PREREQ_LABELS: Readonly<Record<string, string>> = {
  stone_wall: 'Wall (3R)',
  military: 'Military (4R)',
  steel_processing: 'Steel (5R)',
  military_2: 'Military 2 (5R 4G)',
};

const SALVAGE_ITEMS: readonly CapytorioItemId[] = [
  'lab',
  'assembling_machine_1',
  'long_handed_inserter',
  'inserter',
  'transport_belt',
  'underground_belt',
  'electric_mining_drill',
  'stone_furnace',
  'small_electric_pole',
  'medium_electric_pole',
  'big_electric_pole',
  'substation',
  'iron_plate',
  'copper_plate',
  'iron_gear_wheel',
  'electronic_circuit',
  'copper_cable',
  'stone_brick',
  'stone',
  'wood',
  'coal',
];

function gridToHeroLocalX(gx: number): number {
  return capytorioGridToWorldX(gx) - CAPYTORIO_WORLD_ORIGIN_X;
}

function gridToHeroLocalZ(gz: number): number {
  return capytorioGridToWorldZ(gz) - CAPYTORIO_WORLD_ORIGIN_Z;
}

function findRecipeProducingItem(itemId: CapytorioItemId): CapytorioRecipeId | null {
  const direct = RECIPE_BY_ID.get(itemId);
  if (direct && direct.result === itemId && direct.pocketCraftable) {
    return direct.id;
  }
  for (const rec of RECIPE_BY_ID.values()) {
    if (rec.result === itemId && rec.pocketCraftable) return rec.id;
  }
  return null;
}

type RunnerStage =
  | 'idle'
  | 'bootstrap_starter'
  | 'red_green_labs'
  | 'await_military_tech'
  | 'military_wing'
  | 'complete';

interface ExecutedStepRecord {
  phaseIndex: number;
  actionIndex: number;
  label: string;
  historyCountBefore: number;
}

export class CapytorioTutorialScienceRunner implements CapytorioAutopilotRunner {
  private readonly engine: CapytorioFactoryEngine;
  private readonly host: StarterTutorialHost;

  private status: StarterTutorialStatus = 'idle';
  private speed: StarterTutorialSpeed = 1;
  private stage: RunnerStage = 'idle';
  private adoptedStarter: boolean = false;

  // Optional composed Starter Factory sub-runner when bootstrapping from an empty map
  private starterBootstrapRunner: CapytorioStarterTutorialRunner | null = null;
  private starterPhaseOffset: number = 0;

  // Active Science stage plan & cursor
  private plan: ScienceTutorialPlan | null = null;
  private phaseIndex: number = 0;
  private actionIndex: number = 0;
  private labAnchors: GridCoord[] = [];
  private labMilitaryPort: ResolvedStampPort | null = null;

  // Military tech gate state (strictly opt-in: never overrides activeTechId unless player clicks Queue Prereqs)
  private autoQueuePrereqsRequested: boolean = false;
  private lastQueuedMilitaryPrereqId: CapytorioTechId | null = null;

  // Walk, beacon, craft & drag state
  private readonly heroPosScratch = { x: 0, z: 0 };
  private readonly walkTargetScratch: StarterTutorialWalkTarget = {
    localX: 0,
    localZ: 0,
    arriveRadius: 1.0,
    remainingMeters: 0,
  };
  private walkWaypoints: GridCoord[] = [];
  private walkWaypointIdx: number = 0;
  private walkGoalTile: GridCoord | null = null;
  private settledBuildGoalGx: number = Number.NaN;
  private settledBuildGoalGz: number = Number.NaN;
  private targetBeacon: StarterTutorialTargetBeacon | null = null;

  private dragCursorIdx: number = 0;
  private activeBeltSession: SmartBeltDragSession | null = null;
  private readonly tunnelEntryMap = new Map<string, PlannedTunnelPair>();
  private readonly tunnelExitSet = new Set<string>();
  private verifyElapsed: number = 0;
  private rawWaitElapsedSec: number = 0;
  private actionCooldown: number = 0;
  private readHoldSec: number = 0;
  private activeRawBatchTarget: {
    rawItem: 'iron_plate' | 'copper_plate' | 'stone' | 'wood';
    targetCount: number;
  } | null = null;

  // Counters & UI captions
  private actionDetail: string = '';
  private actionThought: string = '';
  private blockedReason: string | null = null;
  private machinesCrafted: number = 0;
  private machinesFromUfo: number = 0;
  private machinesPlaced: number = 0;
  private oreHandMined: number = 0;
  private snapshotEmitTimer: number = 0;
  private observedRedDelivered: boolean = false;
  private observedGreenDelivered: boolean = false;
  private observedMilitaryDelivered: boolean = false;
  private lastVerifyUnlockedCount: number = 0;
  private lastVerifyTechProgress: number = 0;

  // Step undo stack
  private executedSteps: ExecutedStepRecord[] = [];
  private currentActionHistoryStart: number = 0;

  // All phase titles for the Director Bar checklist
  private readonly sciencePhaseTitles: string[] = [
    'Survey & Adopt Starter Factory',
    'Build 4-Lab Research Array',
    'Automate Red Science',
    'Automate Green Science',
    'Unlock Military Science Techs',
    'Build Steel & Piercing Rounds Cell',
    'Build Grenade & Stone Wall Cell',
    'Automate Military Science & Link Labs',
  ];

  constructor(engine: CapytorioFactoryEngine, host: StarterTutorialHost) {
    this.engine = engine;
    this.host = host;
  }

  public start(): StarterTutorialSnapshot {
    this.status = 'running';
    this.blockedReason = null;
    this.autoQueuePrereqsRequested = false;
    this.lastQueuedMilitaryPrereqId = null;
    this.rawWaitElapsedSec = 0;
    this.executedSteps = [];
    this.machinesCrafted = 0;
    this.machinesFromUfo = 0;
    this.machinesPlaced = 0;
    this.oreHandMined = 0;
    this.starterBootstrapRunner = null;
    this.starterPhaseOffset = 0;
    this.plan = null;
    this.phaseIndex = 0;
    this.actionIndex = 0;
    this.labAnchors = [];
    this.labMilitaryPort = null;
    this.observedRedDelivered = false;
    this.observedGreenDelivered = false;
    this.observedMilitaryDelivered = false;
    const initUi = this.engine.getUiSnapshot();
    this.lastVerifyUnlockedCount = initUi.unlockedTechs.length;
    this.lastVerifyTechProgress = initUi.activeTechProgress;
    this.clearWalk();

    this.engine.sausageDogSystem?.setAutopilotTutorialActive(true);
    this.host.setSelectedTool?.('inspect');

    const readiness = inspectScienceFactoryReadiness(this.engine);

    if (!readiness.starterReady) {
      // Compose existing Starter Factory runner seamlessly so fresh worlds auto-bootstrap first!
      this.adoptedStarter = false;
      this.stage = 'bootstrap_starter';
      this.actionDetail = 'Bootstrapping Starter Factory before expanding into Science...';
      this.actionThought =
        'No full Starter Factory detected yet — building automated smelting and Starter Mall first so Science can tap straight into live plates, bricks, gears, belts, and inserters.';

      const subHost: StarterTutorialHost = {
        getHeroLocalPos: (out) => this.host.getHeroLocalPos(out),
        setSelectedTool: (toolId) => this.host.setSelectedTool?.(toolId),
        onHandMineStrike: (gx, gz, res) => {
          this.oreHandMined += 1;
          this.host.onHandMineStrike?.(gx, gz, res);
        },
        onMachinePlaced: (gx, gz, mt) => {
          this.machinesPlaced += 1;
          this.host.onMachinePlaced?.(gx, gz, mt);
        },
        onPhaseAdvanced: (idx, title) => {
          this.host.onPhaseAdvanced?.(idx, `Starter: ${title}`);
        },
        onSnapshotChanged: () => {
          this.emitSnapshot();
        },
        onCompleted: () => {
          // Handled inside tick() so we transition smoothly into Stage 1 Science
        },
      };

      const sub = new CapytorioStarterTutorialRunner(this.engine, subHost);
      sub.setSpeed(this.speed);
      const subSnap = sub.start();
      if (subSnap.status === 'blocked') {
        this.status = 'blocked';
        this.blockedReason =
          subSnap.blockedReason ??
          'Starter Factory bootstrap could not find required ore patches on this map.';
        this.starterBootstrapRunner = null;
        this.engine.sausageDogSystem?.setAutopilotTutorialActive(false);
        return this.emitSnapshot();
      }
      this.starterBootstrapRunner = sub;
      this.starterPhaseOffset = Math.max(1, subSnap.phaseCount);
      return this.emitSnapshot();
    }

    // Existing Starter Factory detected -> adopt directly!
    this.adoptedStarter = true;

    // If Red + Green + 4 Labs are already built on a re-run, jump straight to Military Tech Gate / Military Wing!
    if (
      readiness.existingLabCount >= 4 &&
      readiness.existingRedAssemblerCount >= 2 &&
      readiness.existingGreenAssemblerCount >= 2
    ) {
      if (readiness.existingMilitaryAssemblerCount >= 2) {
        this.stage = 'complete';
        this.status = 'completed';
        this.actionDetail =
          'Science & Labs complex already online — Red, Green & Military packs are feeding your Labs!';
        this.actionThought =
          'All three Science wings and 4 Labs are already built. Pick any technology in the Tech Drawer (T) to research!';
        this.engine.sausageDogSystem?.setAutopilotTutorialActive(false);
        const snap = this.emitSnapshot();
        this.host.onCompleted?.(snap);
        return snap;
      }
      if (readiness.militaryTechReady) {
        this.beginMilitaryStage();
        return this.emitSnapshot();
      }
      // Red + Green + Labs exist, waiting on Military 2 unlock
      this.enterMilitaryTechGateOnly();
      return this.emitSnapshot();
    }

    this.beginRedGreenStage();
    return this.emitSnapshot();
  }

  private beginRedGreenStage(): void {
    const res = planRedGreenScienceForEngine(this.engine);
    if (!res.ok || !res.plan) {
      this.status = 'blocked';
      this.blockedReason =
        res.blockedReason ?? 'Could not plan Red & Green Science expansion on this map.';
      this.engine.sausageDogSystem?.setAutopilotTutorialActive(false);
      return;
    }
    this.stage = 'red_green_labs';
    this.plan = res.plan;
    this.labAnchors = res.plan.labAnchors;
    this.labMilitaryPort = res.plan.labMilitaryPort;
    this.phaseIndex = 0;
    this.actionIndex = 0;
    this.prepareCurrentAction(true);
  }

  private collectExistingLabAnchors(): GridCoord[] {
    const anchors: GridCoord[] = [];
    for (const m of this.engine.machines.values()) {
      if (m.type === 'lab') {
        anchors.push({ gx: m.gx, gz: m.gz });
      }
    }
    return anchors;
  }

  private enterMilitaryTechGateOnly(): void {
    if (this.labAnchors.length === 0) {
      this.labAnchors = this.collectExistingLabAnchors();
    }
    this.stage = 'await_military_tech';
    this.executedSteps = [];
    this.plan = {
      stage: 'red_green_labs',
      phases: [
        {
          id: 'science_military_gate',
          title: 'Unlock Military Science Techs',
          summary:
            'Research Stone Wall, Military, Steel Processing, and Military 2 at your own pace before building the Military Science wing.',
          actions: [
            {
              kind: 'await_military_tech',
              label: 'Awaiting Military 2 unlock to build Military Science wing',
              requiredTechs: MILITARY_SCIENCE_PREREQ_TECHS,
              thought:
                'Red & Green Science are already feeding your Labs. Research the 4 Military prerequisites in Tech (T) or click Queue Prereqs to auto-step through them.',
            },
          ],
        },
      ],
      labAnchors: this.labAnchors,
      labStampBounds: null,
      labMilitaryPort: this.labMilitaryPort,
      powerNodes: [],
      targetRatesPerMin: { red: 12, green: 10, military: 12 },
    };
    this.phaseIndex = 0;
    this.actionIndex = 0;
    this.prepareCurrentAction(true);
  }

  private beginMilitaryStage(): void {
    if (this.labAnchors.length === 0) {
      this.labAnchors = this.collectExistingLabAnchors();
    }
    const res = planMilitaryScienceWingForEngine(
      this.engine,
      this.labMilitaryPort,
      this.labAnchors
    );
    if (!res.ok || !res.plan) {
      this.status = 'blocked';
      this.blockedReason =
        res.blockedReason ?? 'Could not plan Military Science wing on this map.';
      this.engine.sausageDogSystem?.setAutopilotTutorialActive(false);
      return;
    }
    this.stage = 'military_wing';
    this.executedSteps = [];
    this.plan = res.plan;
    if (res.plan.labAnchors.length > 0) {
      this.labAnchors = res.plan.labAnchors;
    }
    this.phaseIndex = 0;
    this.actionIndex = 0;
    this.prepareCurrentAction(true);
    this.host.onPhaseAdvanced?.(
      this.computeGlobalPhaseIndex(),
      res.plan.phases[0]?.title ?? 'Build Steel & Piercing Rounds Cell'
    );
  }

  /**
   * Optional user-triggered convenience action from the Director Bar:
   * queues the next unresearched Military prerequisite (`stone_wall -> military -> steel_processing -> military_2`)
   * and advances automatically as each prerequisite finishes, while yielding immediately if the player
   * manually switches to another technology mid-research.
   */
  public queueMilitaryPrereqs(): boolean {
    this.autoQueuePrereqsRequested = true;
    const queued = this.tryQueueNextMilitaryPrereqIfIdle(true);
    this.emitSnapshot();
    return queued;
  }

  private tryQueueNextMilitaryPrereqIfIdle(explicitUserTrigger: boolean = false): boolean {
    if (!this.autoQueuePrereqsRequested) return false;
    const uiSnap = this.engine.getUiSnapshot();
    const unlockedSet = new Set(uiSnap.unlockedTechs);
    if (
      uiSnap.activeTechId !== null &&
      MILITARY_SCIENCE_PREREQ_TECHS.includes(uiSnap.activeTechId) &&
      !unlockedSet.has(uiSnap.activeTechId)
    ) {
      // A Military prerequisite is already actively researching; adopt it and let it finish.
      this.lastQueuedMilitaryPrereqId = uiSnap.activeTechId;
      return false;
    }
    if (!explicitUserTrigger) {
      if (
        this.lastQueuedMilitaryPrereqId &&
        !unlockedSet.has(this.lastQueuedMilitaryPrereqId)
      ) {
        if (uiSnap.activeTechId !== null && !unlockedSet.has(uiSnap.activeTechId)) {
          // Player manually switched away to a different technology mid-research; respect their choice!
          this.autoQueuePrereqsRequested = false;
          this.lastQueuedMilitaryPrereqId = null;
          return false;
        }
      } else if (
        uiSnap.activeTechId !== null &&
        !unlockedSet.has(uiSnap.activeTechId) &&
        (!this.lastQueuedMilitaryPrereqId || uiSnap.activeTechProgress > 1e-4)
      ) {
        // Either we never queued a prereq, or our last prereq already finished and the player
        // has active non-Military research underway — disarm rather than overriding it.
        this.autoQueuePrereqsRequested = false;
        this.lastQueuedMilitaryPrereqId = null;
        return false;
      }
    }
    for (let i = 0; i < MILITARY_SCIENCE_PREREQ_TECHS.length; i++) {
      const tid = MILITARY_SCIENCE_PREREQ_TECHS[i];
      if (!unlockedSet.has(tid) && this.engine.isTechAvailable(tid)) {
        if (this.engine.selectActiveTech(tid)) {
          this.lastQueuedMilitaryPrereqId = tid;
          return true;
        }
      }
    }
    this.lastQueuedMilitaryPrereqId = null;
    return false;
  }

  public pause(): void {
    if (this.starterBootstrapRunner) {
      this.starterBootstrapRunner.pause();
    }
    if (this.status === 'running' || this.status === 'paused_by_distance') {
      this.status = 'paused';
      this.clearWalk();
      this.emitSnapshot();
    }
  }

  public pauseByManualInput(): void {
    if (this.starterBootstrapRunner) {
      this.starterBootstrapRunner.pauseByManualInput();
    }
    if (this.status === 'running' || this.status === 'paused_by_distance') {
      this.status = 'paused_by_input';
      this.clearWalk();
      this.emitSnapshot();
    }
  }

  public pauseByDistance(): void {
    if (this.starterBootstrapRunner) {
      this.starterBootstrapRunner.pauseByDistance();
    }
    if (this.status === 'running') {
      this.status = 'paused_by_distance';
      this.clearWalk();
      this.emitSnapshot();
    }
  }

  public resume(): void {
    if (this.starterBootstrapRunner) {
      this.starterBootstrapRunner.resume();
    }
    if (
      this.status === 'paused' ||
      this.status === 'paused_by_input' ||
      this.status === 'paused_by_distance'
    ) {
      this.status = 'running';
      this.engine.sausageDogSystem?.setAutopilotTutorialActive(true);
      this.emitSnapshot();
    }
  }

  public setSpeed(speed: StarterTutorialSpeed): void {
    if (!isValidStarterTutorialSpeed(speed)) return;
    this.speed = speed;
    this.starterBootstrapRunner?.setSpeed(speed);
    this.emitSnapshot();
  }

  public stop(): void {
    this.starterBootstrapRunner?.stop();
    this.starterBootstrapRunner = null;
    this.engine.commitHistoryBatch();
    this.activeBeltSession = null;
    this.status = 'idle';
    this.stage = 'idle';
    this.autoQueuePrereqsRequested = false;
    this.lastQueuedMilitaryPrereqId = null;
    this.rawWaitElapsedSec = 0;
    this.clearWalk();
    this.targetBeacon = null;
    this.engine.sausageDogSystem?.setAutopilotTutorialActive(false);
    this.emitSnapshot();
  }

  public getStatus(): StarterTutorialStatus {
    return this.status;
  }

  public isRunning(): boolean {
    return this.status === 'running';
  }

  public getSpeed(): StarterTutorialSpeed {
    return this.speed;
  }

  public getTargetBeacon(): StarterTutorialTargetBeacon | null {
    if (this.starterBootstrapRunner && this.stage === 'bootstrap_starter') {
      return this.starterBootstrapRunner.getTargetBeacon();
    }
    return this.targetBeacon;
  }

  public canUndoStep(): boolean {
    if (this.starterBootstrapRunner && this.stage === 'bootstrap_starter') {
      return this.starterBootstrapRunner.canUndoStep();
    }
    return this.executedSteps.length > 0;
  }

  public getNextUndoStepLabel(): string | null {
    if (this.starterBootstrapRunner && this.stage === 'bootstrap_starter') {
      return this.starterBootstrapRunner.getNextUndoStepLabel();
    }
    const last = this.executedSteps[this.executedSteps.length - 1];
    return last ? last.label : null;
  }

  public undoLastStep(): { ok: boolean; label: string; changedCount: number } {
    if (this.starterBootstrapRunner && this.stage === 'bootstrap_starter') {
      const r = this.starterBootstrapRunner.undoLastStep();
      this.emitSnapshot();
      return r;
    }
    const rec = this.executedSteps.pop();
    if (!rec) return { ok: false, label: '', changedCount: 0 };
    this.engine.commitHistoryBatch();
    this.activeBeltSession = null;
    let changed = 0;
    while (this.engine.getUndoCount() > rec.historyCountBefore) {
      const res = this.engine.undoLastAction();
      if (!res || !res.ok) break;
      changed++;
    }
    this.phaseIndex = rec.phaseIndex;
    this.actionIndex = rec.actionIndex;
    this.status = 'paused';
    this.prepareCurrentAction(false);
    this.emitSnapshot();
    return { ok: true, label: rec.label, changedCount: changed };
  }

  public getWalkTarget(): StarterTutorialWalkTarget | null {
    if (this.status !== 'running') return null;
    if (this.starterBootstrapRunner && this.stage === 'bootstrap_starter') {
      return this.starterBootstrapRunner.getWalkTarget();
    }
    if (this.walkWaypoints.length === 0 || this.walkWaypointIdx >= this.walkWaypoints.length) {
      return null;
    }
    const wp = this.walkWaypoints[this.walkWaypointIdx];
    const isFinal = this.walkWaypointIdx >= this.walkWaypoints.length - 1;
    let remainingMeters = 0;
    this.host.getHeroLocalPos(this.heroPosScratch);
    let prevX = this.heroPosScratch.x;
    let prevZ = this.heroPosScratch.z;
    for (let i = this.walkWaypointIdx; i < this.walkWaypoints.length; i++) {
      const nx = gridToHeroLocalX(this.walkWaypoints[i].gx);
      const nz = gridToHeroLocalZ(this.walkWaypoints[i].gz);
      remainingMeters += Math.hypot(nx - prevX, nz - prevZ);
      prevX = nx;
      prevZ = nz;
    }
    this.walkTargetScratch.localX = gridToHeroLocalX(wp.gx);
    this.walkTargetScratch.localZ = gridToHeroLocalZ(wp.gz);
    this.walkTargetScratch.arriveRadius = isFinal ? 1.0 : 1.35;
    this.walkTargetScratch.remainingMeters = remainingMeters;
    return this.walkTargetScratch;
  }

  private clearWalk(): void {
    this.walkWaypoints = [];
    this.walkWaypointIdx = 0;
    this.walkGoalTile = null;
  }

  private getHeroGridTile(): GridCoord {
    this.host.getHeroLocalPos(this.heroPosScratch);
    return {
      gx: worldToCapytorioGridX(this.heroPosScratch.x + CAPYTORIO_WORLD_ORIGIN_X),
      gz: worldToCapytorioGridZ(this.heroPosScratch.z + CAPYTORIO_WORLD_ORIGIN_Z),
    };
  }

  private distHeroToTile(gx: number, gz: number): number {
    this.host.getHeroLocalPos(this.heroPosScratch);
    const tx = gridToHeroLocalX(gx);
    const tz = gridToHeroLocalZ(gz);
    return Math.hypot(tx - this.heroPosScratch.x, tz - this.heroPosScratch.z) / CAPYTORIO_TILE_SIZE;
  }

  private ensureWalkNear(
    targetGx: number,
    targetGz: number,
    reachTiles: number,
    settleToTarget: boolean = false
  ): boolean {
    const dist = this.distHeroToTile(targetGx, targetGz);
    if (dist <= reachTiles) {
      if (
        !settleToTarget ||
        (this.settledBuildGoalGx === targetGx && this.settledBuildGoalGz === targetGz)
      ) {
        this.clearWalk();
        this.settledBuildGoalGx = targetGx;
        this.settledBuildGoalGz = targetGz;
        return true;
      }
      this.settledBuildGoalGx = targetGx;
      this.settledBuildGoalGz = targetGz;
      this.clearWalk();
      return true;
    }

    // Advance waypoints if hero reached current waypoint
    if (this.walkWaypoints.length > 0 && this.walkWaypointIdx < this.walkWaypoints.length) {
      const wp = this.walkWaypoints[this.walkWaypointIdx];
      if (this.distHeroToTile(wp.gx, wp.gz) <= 1.25) {
        this.walkWaypointIdx++;
      }
    }

    if (
      this.walkGoalTile &&
      Math.abs(this.walkGoalTile.gx - targetGx) <= 2 &&
      Math.abs(this.walkGoalTile.gz - targetGz) <= 2 &&
      this.walkWaypointIdx < this.walkWaypoints.length
    ) {
      return false;
    }

    const heroTile = this.getHeroGridTile();
    const stand =
      findNearestWalkableHeroTile(this.engine, targetGx, targetGz, 0, 0, 8) ?? {
        gx: targetGx,
        gz: targetGz,
      };
    if (hasClearHeroLineOfSight(this.engine, heroTile.gx, heroTile.gz, stand.gx, stand.gz, 0.42)) {
      this.walkWaypoints = [stand];
      this.walkWaypointIdx = 0;
      this.walkGoalTile = stand;
      return false;
    }
    const path = routeWalkableHeroPath(this.engine, heroTile, stand, 1, 1800);
    this.walkWaypoints = path && path.length > 0 ? path : [stand];
    this.walkWaypointIdx = 0;
    this.walkGoalTile = stand;
    return false;
  }

  private currentAction(): ScienceTutorialAction | null {
    if (!this.plan) return null;
    const phase = this.plan.phases[this.phaseIndex];
    if (!phase) return null;
    return phase.actions[this.actionIndex] ?? null;
  }

  private prepareCurrentAction(enteredNewPhase: boolean = false): void {
    this.dragCursorIdx = 0;
    this.activeBeltSession = null;
    this.tunnelEntryMap.clear();
    this.tunnelExitSet.clear();
    this.verifyElapsed = 0;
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
      act.kind === 'drag_belt_line' ||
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

    if (act.kind === 'drag_belt_line') {
      this.engine.beginHistoryBatch(`Tutorial: ${act.label}`);
      const tunnels = act.tunnels ?? [];
      for (let i = 0; i < tunnels.length; i++) {
        const t = tunnels[i];
        this.tunnelEntryMap.set(tileKey(t.entry.gx, t.entry.gz), t);
        this.tunnelExitSet.add(tileKey(t.exit.gx, t.exit.gz));
      }
      if (act.path.length > 0) {
        this.targetBeacon = { gx: act.path[0].gx, gz: act.path[0].gz, kind: 'build' };
      }
    } else if (act.kind === 'place_machine') {
      this.targetBeacon = { gx: act.gx, gz: act.gz, kind: 'build' };
    } else if (act.kind === 'adopt_existing') {
      this.targetBeacon = { gx: act.targetTile.gx, gz: act.targetTile.gz, kind: 'view' };
    } else if (act.kind === 'verify_science_labs') {
      const lab = act.labAnchors[0];
      if (lab) this.targetBeacon = { gx: lab.gx, gz: lab.gz, kind: 'view' };
    } else if (act.kind === 'await_military_tech') {
      this.stage = 'await_military_tech';
      const lab = this.labAnchors[0];
      this.targetBeacon = lab ? { gx: lab.gx, gz: lab.gz, kind: 'view' } : null;
    }
  }

  private advanceAction(): void {
    if (!this.plan) return;
    this.engine.commitHistoryBatch();
    this.activeBeltSession = null;

    const finished = this.currentAction();
    if (
      finished &&
      (finished.kind === 'place_machine' || finished.kind === 'drag_belt_line') &&
      this.engine.getUndoCount() > this.currentActionHistoryStart
    ) {
      this.executedSteps.push({
        phaseIndex: this.phaseIndex,
        actionIndex: this.actionIndex,
        label: finished.label,
        historyCountBefore: this.currentActionHistoryStart,
      });
    }

    const phase = this.plan.phases[this.phaseIndex];
    if (!phase) {
      this.handleStageCompleted();
      return;
    }

    this.actionIndex++;
    if (this.actionIndex < phase.actions.length) {
      this.prepareCurrentAction(false);
      this.emitSnapshot();
      return;
    }

    this.phaseIndex++;
    this.actionIndex = 0;
    if (this.phaseIndex < this.plan.phases.length) {
      const nextPhase = this.plan.phases[this.phaseIndex];
      this.prepareCurrentAction(true);
      this.host.onPhaseAdvanced?.(this.computeGlobalPhaseIndex(), nextPhase.title);
      this.emitSnapshot();
      return;
    }

    this.handleStageCompleted();
  }

  private handleStageCompleted(): void {
    if (this.stage === 'red_green_labs' || this.stage === 'await_military_tech') {
      this.beginMilitaryStage();
      this.emitSnapshot();
      return;
    }

    // Military wing completed!
    this.stage = 'complete';
    this.status = 'completed';
    this.clearWalk();
    this.targetBeacon = null;
    this.actionDetail =
      'Science & Labs Online — Red, Green & Military packs are feeding your 4 Labs!';
    this.actionThought =
      'All three science packs are now flowing into powered Labs on separate belts. Open Tech (T) anytime to choose what your factory researches next!';
    this.engine.sausageDogSystem?.setAutopilotTutorialActive(false);
    const snap = this.emitSnapshot();
    this.host.onCompleted?.(snap);
  }

  // ============================================================================
  // Salvage, Recursive Pocket-Crafting & Raw Material Acquisition
  // ============================================================================

  private salvageFromUfoAndChests(priorityItems: readonly CapytorioItemId[] = SALVAGE_ITEMS): number {
    let gained = 0;
    for (let i = 0; i < priorityItems.length; i++) {
      const id = priorityItems[i];
      const taken = this.engine.takeLandingPadItemsToPocket(id);
      if (taken > 0) {
        gained += taken;
        this.machinesFromUfo += taken;
      }
    }
    // Also draw surplus supplies from existing Starter Factory chests (leaving a small buffer so the Starter Mall keeps running)
    for (const m of this.engine.machines.values()) {
      if (!isCapytorioStorageChest(m)) continue;
      for (let j = 0; j < priorityItems.length; j++) {
        const id = priorityItems[j];
        const avail = m.outputBuffer[id] ?? 0;
        const keepBuffer =
          id === 'iron_gear_wheel' || id === 'transport_belt' || id === 'inserter' ? 4 : 2;
        if (avail > keepBuffer && this.engine.getPocketItemCount(id) < 32) {
          const take = Math.min(avail - keepBuffer, 16);
          m.outputBuffer[id] = avail - take;
          if (m.outputBuffer[id]! <= 0) delete m.outputBuffer[id];
          this.engine.addPocketItem(id, take);
          gained += take;
        }
      }
    }
    return gained;
  }

  private stepEnsurePocketItem(targetItem: CapytorioItemId, needCount: number = 1): boolean {
    if (this.engine.freeBuildMode) return true;
    if (this.engine.getPocketItemCount(targetItem) >= needCount) return true;

    // 1. Salvage target item + intermediates from UFO & Starter chests
    this.salvageFromUfoAndChests([
      targetItem,
      'iron_plate',
      'copper_plate',
      'iron_gear_wheel',
      'electronic_circuit',
      'copper_cable',
      'transport_belt',
      'inserter',
      'stone',
      'wood',
    ]);
    if (this.engine.getPocketItemCount(targetItem) >= needCount) return true;

    // 2. Recursive pocket craft
    const visiting = new Set<CapytorioItemId>();
    const tryCraft = (
      id: CapytorioItemId,
      qty: number
    ):
      | { ok: true; crafted: CapytorioItemId }
      | { ok: false; uncraftableItem: CapytorioItemId }
      | { ok: false; missingRaw: 'iron_plate' | 'copper_plate' | 'stone' | 'wood'; shortfall: number } => {
      if (
        id === 'iron_plate' ||
        id === 'copper_plate' ||
        id === 'stone' ||
        id === 'wood'
      ) {
        return {
          ok: false,
          missingRaw: id,
          shortfall: Math.max(1, qty - this.engine.getPocketItemCount(id)),
        };
      }
      if (visiting.has(id)) {
        return { ok: false, uncraftableItem: id };
      }
      visiting.add(id);

      const recId = findRecipeProducingItem(id);
      if (!recId) {
        return { ok: false, uncraftableItem: id };
      }
      const rec = RECIPE_BY_ID.get(recId)!;
      for (let i = 0; i < rec.ingredients.length; i++) {
        const ing = rec.ingredients[i];
        const have = this.engine.getPocketItemCount(ing.item);
        if (have < ing.count) {
          return tryCraft(ing.item, ing.count - have);
        }
      }
      const batches =
        id === 'transport_belt'
          ? Math.max(1, Math.min(12, Math.ceil(qty / Math.max(1, rec.resultCount))))
          : 1;
      if (this.engine.pocketCraftRecipe(recId, batches)) {
        return { ok: true, crafted: id };
      }
      const raw = computeRawMaterialsForItem(id, qty);
      if (raw.iron_plate > this.engine.getPocketItemCount('iron_plate')) {
        return { ok: false, missingRaw: 'iron_plate', shortfall: raw.iron_plate };
      }
      if (raw.copper_plate > this.engine.getPocketItemCount('copper_plate')) {
        return { ok: false, missingRaw: 'copper_plate', shortfall: raw.copper_plate };
      }
      if (raw.stone > this.engine.getPocketItemCount('stone')) {
        return { ok: false, missingRaw: 'stone', shortfall: raw.stone };
      }
      return { ok: false, missingRaw: 'wood', shortfall: Math.max(1, raw.wood) };
    };

    const res = tryCraft(targetItem, needCount - this.engine.getPocketItemCount(targetItem));
    if (res.ok) {
      this.rawWaitElapsedSec = 0;
      if (res.crafted === targetItem) {
        this.machinesCrafted++;
      }
      this.actionCooldown = 0.08;
      return this.engine.getPocketItemCount(targetItem) >= needCount;
    }

    if ('uncraftableItem' in res) {
      this.status = 'blocked';
      this.blockedReason = `Cannot pocket-craft ${res.uncraftableItem.replace(/_/g, ' ')}; supply it to your pocket or enable Free Build Mode to continue.`;
      this.engine.sausageDogSystem?.setAutopilotTutorialActive(false);
      this.emitSnapshot();
      return false;
    }

    // 3. Acquire missing raw material (from existing furnaces/chests, tree chop, or hand-mine)
    this.stepAcquireRaw(res.missingRaw, res.shortfall);
    return this.engine.getPocketItemCount(targetItem) >= needCount;
  }

  private findNearestResourceTile(resource: StarterResourceType, maxRadius: number = 140): GridCoord | null {
    const hero = this.getHeroGridTile();
    for (let r = 0; r <= maxRadius; r++) {
      const step = r > 32 ? 2 : 1;
      for (let dx = -r; dx <= r; dx += step) {
        for (const dz of r === 0 ? [0] : [-r, r]) {
          const gx = hero.gx + dx;
          const gz = hero.gz + dz;
          if (isCapytorioWaterTerrain(sampleCapytorioTerrain(gx, gz))) continue;
          const live = this.engine.getResourceAt(gx, gz);
          if (live && live.resource === resource && live.richness > 0 && !this.engine.getMachineAt(gx, gz)) {
            return { gx, gz };
          }
        }
      }
      for (let dz = -r + 1; dz <= r - 1; dz += step) {
        for (const dx of [-r, r]) {
          const gx = hero.gx + dx;
          const gz = hero.gz + dz;
          if (isCapytorioWaterTerrain(sampleCapytorioTerrain(gx, gz))) continue;
          const live = this.engine.getResourceAt(gx, gz);
          if (live && live.resource === resource && live.richness > 0 && !this.engine.getMachineAt(gx, gz)) {
            return { gx, gz };
          }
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

  private stepAcquireRaw(
    rawItem: 'iron_plate' | 'copper_plate' | 'stone' | 'wood',
    shortfall: number
  ): boolean {
    const pocketHave = this.engine.getPocketItemCount(rawItem);
    const targetCount = Math.min(
      rawItem === 'wood' ? 12 : 40,
      Math.max(pocketHave + shortfall, rawItem === 'wood' ? 8 : 24)
    );
    if (!this.activeRawBatchTarget || this.activeRawBatchTarget.rawItem !== rawItem) {
      this.activeRawBatchTarget = { rawItem, targetCount };
    }

    if (rawItem === 'iron_plate' || rawItem === 'copper_plate') {
      // Pull directly from live Starter furnaces!
      for (const m of this.engine.machines.values()) {
        if (m.type === 'furnace' && (m.outputBuffer[rawItem] ?? 0) > 0) {
          this.engine.takeMachineOutputsToPocket(m.gx, m.gz);
          this.rawWaitElapsedSec = 0;
          if (this.engine.getPocketItemCount(rawItem) >= shortfall) {
            this.activeRawBatchTarget = null;
            return true;
          }
        }
      }
      // Pull at most excess items from belts so Starter Mall lanes never run completely dry
      for (const m of this.engine.machines.values()) {
        if (m.type !== 'belt' && m.type !== 'splitter' && m.type !== 'tunnel') continue;
        if (m.beltItems.length <= 1) continue;
        for (let bi = m.beltItems.length - 1; bi >= 1; bi--) {
          if (m.beltItems[bi].item === rawItem) {
            m.beltItems.splice(bi, 1);
            this.engine.addPocketItem(rawItem, 1);
            this.rawWaitElapsedSec = 0;
            if (this.engine.getPocketItemCount(rawItem) >= shortfall) {
              this.activeRawBatchTarget = null;
              return true;
            }
          }
        }
      }
      // Wait briefly for live Starter furnaces to smelt the next plate, with bounded stall detection
      this.rawWaitElapsedSec += 1 / 60;
      if (this.rawWaitElapsedSec >= 30) {
        this.status = 'blocked';
        this.blockedReason = `No ${rawItem === 'iron_plate' ? 'Iron' : 'Copper'} plates available from Starter smelters. Check furnace power/ore or enable Free Build Mode to resume.`;
        this.engine.sausageDogSystem?.setAutopilotTutorialActive(false);
        this.emitSnapshot();
        return false;
      }
      this.actionDetail = `Waiting for Starter smelters to output ${rawItem === 'iron_plate' ? 'Iron' : 'Copper'} plates...`;
      return false;
    }

    if (rawItem === 'wood') {
      const tree = this.findNearestTreeTile();
      if (!tree) {
        this.status = 'blocked';
        this.blockedReason =
          'No reachable trees found for Wood. Supply Wood/Electric poles or enable Free Build Mode to continue.';
        this.engine.sausageDogSystem?.setAutopilotTutorialActive(false);
        this.emitSnapshot();
        return false;
      }
      this.rawWaitElapsedSec = 0;
      this.actionDetail = `Chopping tree for electric poles (${pocketHave}/${targetCount} Wood)`;
      this.targetBeacon = { gx: tree.gx, gz: tree.gz, kind: 'mine' };
      if (!this.ensureWalkNear(tree.gx, tree.gz, MINE_REACH_TILES)) return false;
      if (this.actionCooldown > 0) return false;
      if (this.engine.harvestTreeAt(tree.gx, tree.gz)) {
        this.host.onHandMineStrike?.(tree.gx, tree.gz, 'wood');
        this.actionCooldown = 0.2;
      }
      return this.engine.getPocketItemCount('wood') >= shortfall;
    }

    // Stone
    const stoneTile = this.findNearestResourceTile('stone');
    if (!stoneTile) {
      this.status = 'blocked';
      this.blockedReason =
        'No reachable Stone deposit found. Supply Stone or enable Free Build Mode to continue.';
      this.engine.sausageDogSystem?.setAutopilotTutorialActive(false);
      this.emitSnapshot();
      return false;
    }
    this.rawWaitElapsedSec = 0;
    this.actionDetail = `Hand-mining Stone (${pocketHave}/${targetCount})`;
    this.targetBeacon = { gx: stoneTile.gx, gz: stoneTile.gz, kind: 'mine' };
    if (!this.ensureWalkNear(stoneTile.gx, stoneTile.gz, MINE_REACH_TILES)) return false;
    if (this.actionCooldown > 0) return false;
    const mined = this.engine.handMineAt(stoneTile.gx, stoneTile.gz, 2);
    if (mined) {
      this.oreHandMined += 2;
      this.host.onHandMineStrike?.(stoneTile.gx, stoneTile.gz, mined);
      this.actionCooldown = 0.2;
    }
    return this.engine.getPocketItemCount('stone') >= shortfall;
  }

  // ============================================================================
  // Action Execution (Place Machine, Smart Belt Drag, Verify Labs, Tech Gate)
  // ============================================================================

  private tickPlaceMachine(act: PlannedMachineBuild): void {
    const toolId = resolveScienceToolId(act.machineType, act.toolId);

    // Check if an identical machine is already present (idempotent resume/repair)
    const existing = this.engine.getMachineAt(act.gx, act.gz);
    if (
      existing &&
      existing.type === act.machineType &&
      existing.gx === act.gx &&
      existing.gz === act.gz
    ) {
      if (act.recipeId && existing.type === 'assembler' && existing.recipeId !== act.recipeId) {
        this.engine.setAssemblerRecipeAt(act.gx, act.gz, act.recipeId);
      }
      this.advanceAction();
      return;
    }

    if (!this.stepEnsurePocketItem(toolId, 1)) return;

    this.targetBeacon = { gx: act.gx, gz: act.gz, kind: 'build' };
    if (!this.ensureWalkNear(act.gx, act.gz, PLACE_REACH_TILES, true)) return;
    if (this.actionCooldown > 0) return;

    // Clear trees blocking the exact placement footprint first
    let fpW = 1;
    let fpH = 1;
    if (act.machineType === 'assembler' || act.machineType === 'lab' || act.machineType === 'drill') {
      fpW = 3;
      fpH = 3;
    } else if (act.machineType === 'furnace') {
      fpW = toolId === 'electric_furnace' ? 3 : 2;
      fpH = fpW;
    } else if (act.machineType === 'splitter') {
      fpW = act.dir % 2 === 0 ? 2 : 1;
      fpH = act.dir % 2 === 0 ? 1 : 2;
    }
    for (let dx = 0; dx < fpW; dx++) {
      for (let dz = 0; dz < fpH; dz++) {
        if (this.engine.hasTreeAt(act.gx + dx, act.gz + dz)) {
          this.engine.harvestTreeAt(act.gx + dx, act.gz + dz);
        }
      }
    }

    const placed = this.engine.placeMachine(
      toolId,
      act.gx,
      act.gz,
      act.dir,
      act.recipeId,
      act.flipped
    );

    if (placed.ok) {
      if (act.recipeId && placed.machine?.type === 'assembler') {
        this.engine.setAssemblerRecipeAt(act.gx, act.gz, act.recipeId);
      }
      this.machinesPlaced++;
      this.host.onMachinePlaced?.(act.gx, act.gz, act.machineType);
      this.actionCooldown = act.machineType === 'belt' ? 0.04 : 0.16;
      this.advanceAction();
      return;
    }

    // If pocket item ran out mid-step, retry crafting rather than skipping the machine
    if (!this.engine.freeBuildMode && this.engine.getPocketItemCount(toolId) < 1) {
      return;
    }
    // If placement failed due to an unexpected terrain/machine obstacle, skip cleanly rather than stalling forever
    this.advanceAction();
  }

  private tickDragBeltLine(act: PlannedBeltDrag): void {
    const path = act.path;
    if (this.dragCursorIdx >= path.length) {
      this.activeBeltSession = null;
      this.advanceAction();
      return;
    }

    const cur = path[this.dragCursorIdx];
    const key = tileKey(cur.gx, cur.gz);

    // Underground tunnel entry pair
    const tunnelPair = this.tunnelEntryMap.get(key);
    if (tunnelPair) {
      if (!this.stepEnsurePocketItem('underground_belt', 2)) return;
      this.targetBeacon = { gx: tunnelPair.entry.gx, gz: tunnelPair.entry.gz, kind: 'build' };
      if (!this.ensureWalkNear(tunnelPair.entry.gx, tunnelPair.entry.gz, PLACE_REACH_TILES)) return;
      if (this.actionCooldown > 0) return;

      this.activeBeltSession = null;
      if (this.engine.hasTreeAt(tunnelPair.entry.gx, tunnelPair.entry.gz)) {
        this.engine.harvestTreeAt(tunnelPair.entry.gx, tunnelPair.entry.gz);
      }
      if (this.engine.hasTreeAt(tunnelPair.exit.gx, tunnelPair.exit.gz)) {
        this.engine.harvestTreeAt(tunnelPair.exit.gx, tunnelPair.exit.gz);
      }
      const pEntry = this.engine.placeMachine(
        'underground_belt',
        tunnelPair.entry.gx,
        tunnelPair.entry.gz,
        tunnelPair.dir
      );
      const pExit = this.engine.placeMachine(
        'underground_belt',
        tunnelPair.exit.gx,
        tunnelPair.exit.gz,
        tunnelPair.dir
      );
      if (pEntry.ok) {
        this.machinesPlaced++;
        this.host.onMachinePlaced?.(tunnelPair.entry.gx, tunnelPair.entry.gz, 'tunnel');
      }
      if (pExit.ok) {
        this.machinesPlaced++;
        this.host.onMachinePlaced?.(tunnelPair.exit.gx, tunnelPair.exit.gz, 'tunnel');
      }
      // Advance cursor past exit tile
      let nextIdx = this.dragCursorIdx + 1;
      while (
        nextIdx < path.length &&
        !(path[nextIdx].gx === tunnelPair.exit.gx && path[nextIdx].gz === tunnelPair.exit.gz)
      ) {
        nextIdx++;
      }
      this.dragCursorIdx = Math.min(path.length, nextIdx + 1);
      this.actionCooldown = 0.14;
      return;
    }

    if (this.tunnelExitSet.has(key)) {
      this.dragCursorIdx++;
      return;
    }

    // Standard surface belt tile
    const straightEnd = findStraightBeltRunEndIndex(path, this.dragCursorIdx, this.tunnelEntryMap);
    const isStraight = isStraightBeltDragStep(
      path,
      this.dragCursorIdx,
      straightEnd,
      this.tunnelEntryMap
    );

    if (!this.stepEnsurePocketItem('transport_belt', 1)) return;

    this.targetBeacon = { gx: cur.gx, gz: cur.gz, kind: 'build' };
    if (!this.ensureWalkNear(cur.gx, cur.gz, PLACE_REACH_TILES)) return;
    if (this.actionCooldown > 0) return;

    if (this.engine.hasTreeAt(cur.gx, cur.gz)) {
      this.engine.harvestTreeAt(cur.gx, cur.gz);
    }

    let tileDir: CapytorioDirection = act.finalDirOverride ?? 1;
    if (this.dragCursorIdx + 1 < path.length) {
      const nxt = path[this.dragCursorIdx + 1];
      const dx = nxt.gx - cur.gx;
      const dz = nxt.gz - cur.gz;
      if (dx === 1) tileDir = 1;
      else if (dx === -1) tileDir = 3;
      else if (dz === 1) tileDir = 2;
      else if (dz === -1) tileDir = 0;
    }

    const existing = this.engine.getMachineAt(cur.gx, cur.gz);
    if (existing && existing.type === 'belt') {
      existing.dir = tileDir;
    } else if (!existing) {
      const placed = this.engine.placeMachine(
        'transport_belt',
        cur.gx,
        cur.gz,
        tileDir
      );
      if (placed.ok) {
        this.machinesPlaced++;
        this.host.onMachinePlaced?.(cur.gx, cur.gz, 'belt');
      } else if (this.dragCursorIdx + 1 < path.length) {
        // Dynamic re-route fallback if a tile became unexpectedly occupied
        const goal = path[path.length - 1];
        const rerouted = routeBeltWithTunnels(
          this.engine,
          cur,
          goal,
          new Set<string>(),
          true,
          2500,
          4
        );
        if (rerouted && rerouted.path.length > 0) {
          act.path = [...path.slice(0, this.dragCursorIdx), ...rerouted.path];
          act.tunnels = [...(act.tunnels ?? []), ...rerouted.tunnels];
          for (let ti = 0; ti < rerouted.tunnels.length; ti++) {
            const tp = rerouted.tunnels[ti];
            this.tunnelEntryMap.set(tileKey(tp.entry.gx, tp.entry.gz), tp);
            this.tunnelExitSet.add(tileKey(tp.exit.gx, tp.exit.gz));
          }
          return;
        }
      }
    }

    this.dragCursorIdx++;
    this.actionCooldown = computeTutorialBeltStepCooldownSec(isStraight, this.speed);
  }

  private tickVerifyScienceLabs(act: ScienceVerifyLabsAction, effDt: number): void {
    this.verifyElapsed += effDt;
    const tel = this.computeScienceTelemetry();

    // Active research consumes Red (and Green/Military) packs immediately upon arrival in powered Labs:
    // detect both buffered packs AND active research consumption so Labs never look "empty" while working!
    const uiSnap = this.engine.getUiSnapshot();
    const researchAdvanced =
      tel.poweredLabs > 0 &&
      (uiSnap.unlockedTechs.length > this.lastVerifyUnlockedCount ||
        uiSnap.activeTechProgress > this.lastVerifyTechProgress + 1e-4);
    this.lastVerifyUnlockedCount = uiSnap.unlockedTechs.length;
    this.lastVerifyTechProgress = uiSnap.activeTechProgress;

    if (tel.redInLabs > 0 || researchAdvanced) this.observedRedDelivered = true;
    if (tel.greenInLabs > 0) this.observedGreenDelivered = true;
    if (tel.militaryInLabs > 0) this.observedMilitaryDelivered = true;

    const redOk = tel.redInLabs > 0 || this.observedRedDelivered;
    const greenOk = tel.greenInLabs > 0 || this.observedGreenDelivered;
    const milOk = tel.militaryInLabs > 0 || this.observedMilitaryDelivered;

    const allReady =
      act.stage === 'red_green'
        ? redOk && greenOk
        : redOk && greenOk && milOk;

    if (allReady) {
      this.actionDetail =
        act.stage === 'red_green'
          ? `Red & Green Science flowing into ${tel.poweredLabs} powered Labs!`
          : `All 3 Science Packs online in ${tel.poweredLabs} powered Labs (Red · Green · Military)!`;
      this.advanceAction();
      return;
    }

    // Generous safety timeout (220 sim-sec) so slow starter ramp-up still delivers full packs cleanly
    if (this.verifyElapsed >= 220) {
      this.advanceAction();
      return;
    }

    this.actionDetail =
      act.stage === 'red_green'
        ? `Watching Red (${tel.redInLabs}) & Green (${tel.greenInLabs}) packs reach Labs...`
        : `Watching Red (${tel.redInLabs}), Green (${tel.greenInLabs}) & Military (${tel.militaryInLabs}) packs reach Labs...`;
  }

  private tickMilitaryTechGate(): void {
    this.stage = 'await_military_tech';
    this.clearWalk();

    // Only auto-select the next prerequisite if the user explicitly clicked "Queue Prereqs" AND no tech is active
    this.tryQueueNextMilitaryPrereqIfIdle();

    const readiness = inspectScienceFactoryReadiness(this.engine);
    if (readiness.militaryTechReady) {
      this.actionDetail = 'Military 2 unlocked — building Military Science wing!';
      this.advanceAction();
      return;
    }

    const uiSnap = this.engine.getUiSnapshot();
    const remaining = readiness.missingMilitaryTechs.length;
    this.actionDetail =
      uiSnap.activeTechId
        ? `Researching (${remaining} Military prereq${remaining === 1 ? '' : 's'} remaining) — Military wing builds automatically once Military 2 unlocks`
        : `Choose research in Tech (T) — ${remaining} prereq${remaining === 1 ? '' : 's'} left before Military Science wing builds`;
  }

  public tick(dtSeconds: number): StarterTutorialSnapshot {
    if (this.status !== 'running') {
      return this.getSnapshot();
    }

    // Stage 0: Composed Starter Factory auto-bootstrap
    if (this.stage === 'bootstrap_starter' && this.starterBootstrapRunner) {
      this.starterBootstrapRunner.tick(dtSeconds);
      const subSnap = this.starterBootstrapRunner.getSnapshot();
      if (subSnap.status === 'blocked') {
        this.status = 'blocked';
        this.blockedReason =
          subSnap.blockedReason ?? 'Starter Factory bootstrap blocked on this map.';
        this.starterBootstrapRunner = null;
        this.engine.sausageDogSystem?.setAutopilotTutorialActive(false);
        return this.emitSnapshot();
      }
      if (
        subSnap.status === 'completed' ||
        this.starterBootstrapRunner.getStatus() === 'completed'
      ) {
        this.starterBootstrapRunner = null;
        this.beginRedGreenStage();
        return this.emitSnapshot();
      }
      this.snapshotEmitTimer += dtSeconds;
      if (this.snapshotEmitTimer >= 0.25) {
        this.snapshotEmitTimer = 0;
        return this.emitSnapshot();
      }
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

    switch (act.kind) {
      case 'adopt_existing': {
        this.verifyElapsed += effDt;
        this.ensureWalkNear(act.targetTile.gx, act.targetTile.gz, 18);
        if (this.verifyElapsed >= 0.35 && this.actionCooldown <= 0) {
          this.advanceAction();
        }
        break;
      }
      case 'place_machine': {
        this.tickPlaceMachine(act);
        break;
      }
      case 'drag_belt_line': {
        this.tickDragBeltLine(act);
        break;
      }
      case 'verify_science_labs': {
        this.tickVerifyScienceLabs(act, effDt);
        break;
      }
      case 'await_military_tech': {
        this.tickMilitaryTechGate();
        break;
      }
      case 'verify_output': {
        this.advanceAction();
        break;
      }
    }

    this.snapshotEmitTimer += clampedDt;
    if (this.snapshotEmitTimer >= 0.25) {
      this.snapshotEmitTimer = 0;
      return this.emitSnapshot();
    }
    return this.getSnapshot();
  }

  // ============================================================================
  // Live Science Telemetry & Snapshot Construction
  // ============================================================================

  private computeScienceTelemetry(): StarterTutorialScienceTelemetry {
    let redInLabs = 0;
    let greenInLabs = 0;
    let militaryInLabs = 0;
    let poweredLabs = 0;
    let totalLabs = 0;

    for (const m of this.engine.machines.values()) {
      if (m.type === 'lab' && (m.variantItemId ?? 'lab') === 'lab') {
        totalLabs++;
        if ((m.powerSatisfaction01 ?? 0) > 0.01) poweredLabs++;
        redInLabs += m.inputBuffer.automation_science_pack ?? 0;
        greenInLabs += m.inputBuffer.logistic_science_pack ?? 0;
        militaryInLabs += m.inputBuffer.military_science_pack ?? 0;
      }
    }

    const uiSnap = this.engine.getUiSnapshot();
    const unlockedSet = new Set(uiSnap.unlockedTechs);
    const militaryPrereqs: StarterTutorialSciencePrereqItem[] = [];
    for (let i = 0; i < MILITARY_SCIENCE_PREREQ_TECHS.length; i++) {
      const tid = MILITARY_SCIENCE_PREREQ_TECHS[i];
      militaryPrereqs.push({
        techId: tid,
        label: MILITARY_PREREQ_LABELS[tid] ?? tid,
        unlocked: unlockedSet.has(tid),
        active: uiSnap.activeTechId === tid,
      });
    }

    return {
      stage: this.stage === 'idle' ? 'red_green_labs' : this.stage,
      adoptedStarter: this.adoptedStarter,
      redInLabs,
      greenInLabs,
      militaryInLabs,
      poweredLabs,
      totalLabs,
      awaitingMilitaryTech: this.stage === 'await_military_tech',
      autoQueuePrereqsActive: this.autoQueuePrereqsRequested,
      militaryPrereqs,
    };
  }

  private computeGlobalPhaseIndex(): number {
    if (this.stage === 'bootstrap_starter' && this.starterBootstrapRunner) {
      return this.starterBootstrapRunner.getSnapshot().phaseIndex;
    }
    const baseOffset = this.starterPhaseOffset;
    if (this.stage === 'military_wing') {
      return baseOffset + 5 + this.phaseIndex;
    }
    if (this.stage === 'complete') {
      return baseOffset + this.sciencePhaseTitles.length - 1;
    }
    return baseOffset + this.phaseIndex;
  }

  public getSnapshot(): StarterTutorialSnapshot {
    const science = this.computeScienceTelemetry();

    if (this.stage === 'bootstrap_starter' && this.starterBootstrapRunner) {
      const sub = this.starterBootstrapRunner.getSnapshot();
      const allTitles = [...sub.phaseTitles, ...this.sciencePhaseTitles];
      const totalCount = allTitles.length;
      const progress01 = Math.min(0.45, (sub.progress01 * sub.phaseCount) / Math.max(1, totalCount));
      return {
        ...sub,
        tutorialId: 'science_factory',
        status: this.status,
        speed: this.speed,
        phaseCount: totalCount,
        phaseTitle: `Starter Bootstrap · ${sub.phaseTitle}`,
        phaseTitles: allTitles,
        progress01,
        science,
      };
    }

    const totalPhases = this.starterPhaseOffset + this.sciencePhaseTitles.length;
    const globalPhaseIdx = Math.min(totalPhases - 1, this.computeGlobalPhaseIndex());
    const phase = this.plan?.phases[this.phaseIndex];
    const phaseActionCount = Math.max(1, phase?.actions.length ?? 1);
    const subProgress = Math.min(1, this.actionIndex / phaseActionCount);
    const progress01 =
      this.status === 'completed'
        ? 1
        : Math.max(0.02, Math.min(0.99, (globalPhaseIdx + subProgress) / Math.max(1, totalPhases)));

    const phaseTitles =
      this.starterPhaseOffset > 0
        ? [
            ...Array.from(
              { length: this.starterPhaseOffset },
              (_, i) => `Starter Bootstrap #${i + 1}`
            ),
            ...this.sciencePhaseTitles,
          ]
        : [...this.sciencePhaseTitles];

    return {
      tutorialId: 'science_factory',
      status: this.status,
      speed: this.speed,
      phaseIndex: globalPhaseIdx,
      phaseCount: totalPhases,
      phaseTitle:
        this.status === 'completed'
          ? 'Science & Labs Complete'
          : phase?.title ?? 'Science & Labs',
      phaseSummary:
        phase?.summary ??
        'Automate Red, Green, and Military science packs feeding 4 powered Labs.',
      phaseTitles,
      actionDetail: this.actionDetail || 'Preparing Science & Labs expansion...',
      actionThought: this.actionThought,
      progress01,
      targetBeacon: this.getTargetBeacon(),
      machinesCrafted: this.machinesCrafted,
      machinesFromUfo: this.machinesFromUfo,
      machinesPlaced: this.machinesPlaced,
      oreHandMined: this.oreHandMined,
      production: {
        ironGear: science.redInLabs,
        transportBelt: science.greenInLabs,
        inserter: science.militaryInLabs,
        stoneBrick: science.poweredLabs,
      },
      coalPower: null,
      science,
      blockedReason: this.blockedReason,
      canUndoStep: this.canUndoStep(),
      nextUndoStepLabel: this.getNextUndoStepLabel(),
    };
  }

  private emitSnapshot(): StarterTutorialSnapshot {
    const snap = this.getSnapshot();
    this.host.onSnapshotChanged?.(snap);
    return snap;
  }
}
