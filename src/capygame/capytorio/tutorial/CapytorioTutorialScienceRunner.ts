// Stateful Interactive Autopilot Runner for the Capytorio Science & Labs Tutorial
// Expands an existing Starter Factory (or delegates to Starter Factory bootstrap if missing)
// to automate Red (Automation), Green (Logistic), Military, and Chemical (Blue) science packs
// feeding an infinitely expandable 4-color Research Lab array, with lazy Coal Power headroom
// auditing and in-place re-run Lab/Wing scaling.
// Feeds Labs cleanly while respecting player research choice (never overwrites activeTechId).
// Zero Three.js dependencies — 100% unit-testable via node:test.

import {
  CAPYTORIO_LANDING_PAD_GX,
  CAPYTORIO_LANDING_PAD_GZ,
  RECIPE_BY_ID,
  isCapytorioStorageChest,
  type CapytorioItemId,
  type CapytorioRecipeId,
  type CapytorioTechId,
} from '../core/CapytorioData';
import type { CapytorioFactoryEngine } from '../sim/CapytorioFactoryEngine';
import { isCapytorioWaterTerrain, sampleCapytorioTerrain } from '../mapgen/CapytorioTerrainGen';
import {
  isRectAvailable,
  tileKey,
  type GridCoord,
  type PlannedBeltDrag,
  type PlannedMachineBuild,
  type PlannedPipeDrag,
  type StarterResourceType,
} from './CapytorioTutorialSpatialCore';
import {
  TutorialBeltOrangeCleaner,
  TutorialHeroNavigator,
  TutorialSmartBeltExecutor,
  TutorialSmartPipeExecutor,
  TutorialUndoJournal,
  computeRawMaterialsForItem,
  computeTutorialActionCooldownDt,
  computeTutorialReadingHoldSec,
  findPocketCraftRecipe,
  isComplexTutorialMachineType,
  isValidStarterTutorialSpeed,
  placePlannedMachineOnEngine,
  syncTutorialAutopilotEngineState,
  type BeltDragStepCallbacks,
  type BeltOrangeCleanerCallbacks,
  type CapytorioAutopilotRunner,
  type StarterTutorialHost,
  type StarterTutorialSciencePrereqItem,
  type StarterTutorialScienceTelemetry,
  type StarterTutorialSnapshot,
  type StarterTutorialSpeed,
  type StarterTutorialStatus,
  type StarterTutorialTargetBeacon,
  type StarterTutorialWalkTarget,
} from './CapytorioTutorialRunnerCore';
import {
  BLUE_OIL_GATHERING_PREREQ_TECHS,
  BLUE_SCIENCE_PREREQ_TECHS,
  MILITARY_SCIENCE_PREREQ_TECHS,
  evaluateSciencePowerHeadroom,
  inspectScienceFactoryReadiness,
  planMilitaryScienceWingForEngine,
  planRedGreenScienceForEngine,
  resolveScienceToolId,
  type ScienceTechGateAction,
  type ScienceTutorialAction,
  type ScienceTutorialPlan,
  type ScienceVerifyLabsAction,
  type ScienceVerifyOilTriggerAction,
} from './CapytorioTutorialSciencePlanner';
import {
  planChemicalScienceWingForEngine,
  planOilGatheringPumpjackForEngine,
  planScienceInPlaceExpansionForEngine,
} from './CapytorioTutorialScienceStage3Planner';
import type { ResolvedStampPort } from './CapytorioTutorialStampEngine';

const PLACE_REACH_TILES = 7.5;
const MINE_REACH_TILES = 3.8;

const SCIENCE_PREREQ_LABELS: Readonly<Record<string, string>> = {
  stone_wall: 'Wall (3R)',
  military: 'Military (4R)',
  steel_processing: 'Steel (5R)',
  military_2: 'Military 2 (1R 1G)',
  military_science_pack: 'Mil Sci (30R 30G)',
  automation_2: 'Auto 2 (R+G)',
  engine: 'Engine (R+G)',
  fluid_handling: 'Fluids (R+G)',
  oil_gathering: 'Oil Gather (R+G)',
  oil_processing: 'Oil Proc (Mine Oil)',
  sulfur_processing: 'Sulfur (R+G)',
  plastics: 'Plastics (R+G)',
  advanced_circuit: 'Red Circ (R+G)',
  chemical_science_pack: 'Blue Sci (R+G)',
};

const SALVAGE_ITEMS: readonly CapytorioItemId[] = [
  'lab',
  'assembling_machine_1',
  'assembling_machine_2',
  'oil_refinery',
  'chemical_plant',
  'pumpjack',
  'offshore_pump',
  'pipe',
  'pipe_to_ground',
  'long_handed_inserter',
  'inserter',
  'transport_belt',
  'underground_belt',
  'electric_mining_drill',
  'stone_furnace',
  'electric_furnace',
  'small_electric_pole',
  'medium_electric_pole',
  'big_electric_pole',
  'substation',
  'iron_plate',
  'copper_plate',
  'steel_plate',
  'iron_gear_wheel',
  'electronic_circuit',
  'copper_cable',
  'stone_brick',
  'stone',
  'wood',
  'coal',
];

function findRecipeProducingItem(itemId: CapytorioItemId): CapytorioRecipeId | null {
  return findPocketCraftRecipe(itemId);
}

type RunnerStage =
  | 'idle'
  | 'bootstrap_starter'
  | 'bootstrap_power'
  | 'red_green_labs'
  | 'await_military_tech'
  | 'military_wing'
  | 'await_oil_gathering_tech'
  | 'oil_gathering_pumpjack'
  | 'await_blue_science_tech'
  | 'blue_science_wing'
  | 'expand_in_place'
  | 'complete';

type PowerAuditNextTarget = 'red_green_labs' | 'blue_science_wing' | 'expand_in_place';

export interface ScienceTutorialRunnerOptions {
  /** Optional synchronous Starter runner factory (used by tests & preloaded controllers without pulling Starter into the Science chunk). */
  createStarterRunner?: (
    engine: CapytorioFactoryEngine,
    host: StarterTutorialHost
  ) => CapytorioAutopilotRunner;
  /** Optional synchronous Coal Power runner factory (used by tests when exercising the lazy power headroom audit). */
  createCoalPowerRunner?: (
    engine: CapytorioFactoryEngine,
    host: StarterTutorialHost
  ) => CapytorioAutopilotRunner;
  /** Optional stage cap: `'chemical'` (default full Red+Green+Mil+Blue pipeline) or `'military'` (stop after Military). */
  maxStage?: 'military' | 'chemical';
}

export class CapytorioTutorialScienceRunner implements CapytorioAutopilotRunner {
  private readonly engine: CapytorioFactoryEngine;
  private readonly host: StarterTutorialHost;
  private readonly options: ScienceTutorialRunnerOptions;
  private readonly nav: TutorialHeroNavigator;
  private readonly undoJournal: TutorialUndoJournal;
  private readonly beltExecutor: TutorialSmartBeltExecutor;
  private readonly pipeExecutor: TutorialSmartPipeExecutor;

  private status: StarterTutorialStatus = 'idle';
  private speed: StarterTutorialSpeed = 1;
  private stage: RunnerStage = 'idle';
  private adoptedStarter: boolean = false;

  // Optional composed Starter Factory / Coal Power sub-runners (loaded lazily on demand!)
  private starterBootstrapRunner: CapytorioAutopilotRunner | null = null;
  private starterBootstrapLoading: boolean = false;
  private starterPhaseOffset: number = 0;

  private powerBootstrapRunner: CapytorioAutopilotRunner | null = null;
  private powerBootstrapLoading: boolean = false;
  private powerAuditNextTarget: PowerAuditNextTarget = 'red_green_labs';
  private powerAuditAttempts: number = 0;

  // Active Science stage plan & cursor
  private plan: ScienceTutorialPlan | null = null;
  private phaseIndex: number = 0;
  private actionIndex: number = 0;
  private labAnchors: GridCoord[] = [];
  private labMilitaryPort: ResolvedStampPort | null = null;
  private labBluePort: ResolvedStampPort | null = null;

  // Respectful tech gate state (strictly opt-in: never overrides activeTechId unless player clicks Queue Prereqs)
  private autoQueuePrereqsRequested: boolean = false;
  private lastQueuedPrereqId: CapytorioTechId | null = null;

  private targetBeacon: StarterTutorialTargetBeacon | null = null;

  private verifyElapsed: number = 0;
  private rawWaitElapsedSec: number = 0;
  private actionCooldown: number = 0;
  private readHoldSec: number = 0;
  private activeRawBatchTarget: {
    rawItem: 'iron_plate' | 'copper_plate' | 'stone' | 'wood' | 'steel_plate' | 'stone_brick';
    targetCount: number;
  } | null = null;
  private helperSteelFurnacesPlaced: number = 0;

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
  private observedBlueDelivered: boolean = false;
  private lastVerifyUnlockedCount: number = 0;
  private lastVerifyTechProgress: number = 0;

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
    'Unlock Oil Gathering Techs',
    'Tap Crude Oil & Trigger Oil Processing',
    'Unlock Chemical Science Techs',
    'Build Oil Refinery, Sulfur & Plastic',
    'Build Advanced (Red) Circuit Cell',
    'Build Steel, Pipe & Engine Unit Cell',
    'Automate Chemical (Blue) Science & Link Labs',
  ];

  private readonly beltOrangeCleaner: TutorialBeltOrangeCleaner;
  private readonly beltExecutorCallbacks: BeltDragStepCallbacks;
  private readonly beltOrangeCleanerCallbacks: BeltOrangeCleanerCallbacks;
  private bootstrapLoadSeq: number = 0;

  constructor(
    engine: CapytorioFactoryEngine,
    host: StarterTutorialHost,
    options: ScienceTutorialRunnerOptions = {}
  ) {
    this.engine = engine;
    this.host = host;
    this.options = options;
    this.nav = new TutorialHeroNavigator(engine, host);
    this.undoJournal = new TutorialUndoJournal(engine);
    this.beltExecutor = new TutorialSmartBeltExecutor(engine, host, this.nav);
    this.pipeExecutor = new TutorialSmartPipeExecutor(engine, host, this.nav);
    this.beltOrangeCleaner = new TutorialBeltOrangeCleaner(engine);
    this.beltExecutorCallbacks = {
      ensurePocketItem: (itemId) => this.stepEnsurePocketItem(itemId, 1),
      onPlacedCount: (delta) => {
        this.machinesPlaced += delta;
      },
      onBeacon: (gx, gz, kind) => {
        this.targetBeacon = { gx, gz, kind };
      },
      onActionDetail: (detail) => {
        this.actionDetail = detail;
      },
    };
    this.beltOrangeCleanerCallbacks = {
      ensureHeroNear: (gx, gz, reachTiles) => this.ensureWalkNear(gx, gz, reachTiles),
      onBeacon: (gx, gz, kind) => {
        this.targetBeacon = { gx, gz, kind };
      },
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
    const loadSeq = ++this.bootstrapLoadSeq;
    this.setStatus('running');
    this.blockedReason = null;
    this.autoQueuePrereqsRequested = false;
    this.lastQueuedPrereqId = null;
    this.rawWaitElapsedSec = 0;
    this.helperSteelFurnacesPlaced = 0;
    this.undoJournal.reset();
    this.beltExecutor.reset();
    this.pipeExecutor.reset();
    this.beltOrangeCleaner.reset();
    this.machinesCrafted = 0;
    this.machinesFromUfo = 0;
    this.machinesPlaced = 0;
    this.oreHandMined = 0;
    this.starterBootstrapRunner = null;
    this.starterBootstrapLoading = false;
    this.starterPhaseOffset = 0;
    this.powerBootstrapRunner = null;
    this.powerBootstrapLoading = false;
    this.powerAuditAttempts = 0;
    this.plan = null;
    this.phaseIndex = 0;
    this.actionIndex = 0;
    this.labAnchors = [];
    this.labMilitaryPort = null;
    this.labBluePort = null;
    this.observedRedDelivered = false;
    this.observedGreenDelivered = false;
    this.observedMilitaryDelivered = false;
    this.observedBlueDelivered = false;
    const initUi = this.engine.getUiSnapshot();
    this.lastVerifyUnlockedCount = initUi.unlockedTechs.length;
    this.lastVerifyTechProgress = initUi.activeTechProgress;
    this.clearWalk();

    this.host.setSelectedTool?.('inspect');

    const readiness = inspectScienceFactoryReadiness(this.engine);

    if (!readiness.starterReady) {
      // Compose Starter Factory runner seamlessly (lazily loaded so Science chunk never pulls in Starter!)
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

      const startSubRunner = (sub: CapytorioAutopilotRunner): void => {
        sub.setSpeed(this.speed);
        const subSnap = sub.start();
        if (subSnap.status === 'blocked') {
          this.setStatus('blocked');
          this.blockedReason =
            subSnap.blockedReason ??
            'Starter Factory bootstrap could not find required ore patches on this map.';
          this.starterBootstrapRunner = null;
          this.emitSnapshot();
          return;
        }
        this.starterBootstrapRunner = sub;
        this.starterPhaseOffset = Math.max(1, subSnap.phaseCount);
        this.emitSnapshot();
      };

      if (this.options.createStarterRunner) {
        startSubRunner(this.options.createStarterRunner(this.engine, subHost));
        return this.getSnapshot();
      }

      // Lazy dynamic import keeps feature-capytorio-tutorial-science cleanly separated from Starter
      this.starterBootstrapLoading = true;
      void import('./CapytorioStarterTutorialRunner')
        .then((mod) => {
          if (loadSeq !== this.bootstrapLoadSeq) return;
          this.starterBootstrapLoading = false;
          if (this.stage !== 'bootstrap_starter' || this.status === 'idle') return;
          startSubRunner(new mod.CapytorioStarterTutorialRunner(this.engine, subHost));
        })
        .catch(() => {
          if (loadSeq !== this.bootstrapLoadSeq) return;
          this.starterBootstrapLoading = false;
          if (this.stage !== 'bootstrap_starter') return;
          this.setStatus('blocked');
          this.blockedReason = 'Failed to load Starter Factory bootstrap module.';
          this.emitSnapshot();
        });
      return this.emitSnapshot();
    }

    // Existing Starter Factory detected -> adopt directly!
    this.adoptedStarter = true;

    const maxStage = this.options.maxStage ?? 'chemical';

    // If Red + Green + 4 Labs are already built on a re-run, advance directly to the next incomplete stage
    // or perform in-place Lab + Wing scaling once all 4 science colors are already online!
    if (
      readiness.existingLabCount >= 4 &&
      readiness.existingRedAssemblerCount >= 2 &&
      readiness.existingGreenAssemblerCount >= 2
    ) {
      if (readiness.existingMilitaryAssemblerCount >= 2) {
        if (maxStage === 'military') {
          this.finishCompleted(
            'Science & Labs complex already online — Red, Green & Military packs are feeding your Labs!',
            'All three Science wings and 4 Labs are already built. Pick any technology in the Tech Drawer (T) to research!'
          );
          return this.getSnapshot();
        }
        if (readiness.existingBlueAssemblerCount >= 2) {
          // All 4 Science colors + 4+ Labs already exist -> In-place Lab & bottlenecked wing scaling!
          if (this.maybeRunPowerAuditBefore('expand_in_place', 2.0)) {
            return this.emitSnapshot();
          }
          this.beginInPlaceExpansionStage();
          return this.emitSnapshot();
        }
        if (readiness.blueScienceTechReady) {
          if (this.maybeRunPowerAuditBefore('blue_science_wing', 2.2)) {
            return this.emitSnapshot();
          }
          this.beginBlueScienceStage();
          return this.emitSnapshot();
        }
        if (readiness.oilProcessingUnlocked) {
          this.enterBlueScienceTechGate();
          return this.emitSnapshot();
        }
        if (readiness.oilGatheringTechReady) {
          this.beginOilGatheringStage();
          return this.emitSnapshot();
        }
        this.enterOilGatheringTechGate();
        return this.emitSnapshot();
      }
      if (readiness.militaryTechReady) {
        this.beginMilitaryStage();
        return this.emitSnapshot();
      }
      // Red + Green + Labs exist, waiting on Military unlock
      this.enterMilitaryTechGateOnly();
      return this.emitSnapshot();
    }

    if (this.maybeRunPowerAuditBefore('red_green_labs', 1.4)) {
      return this.emitSnapshot();
    }
    this.beginRedGreenStage();
    return this.emitSnapshot();
  }

  private createSubRunnerHost(prefix: string): StarterTutorialHost {
    return {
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
        this.host.onPhaseAdvanced?.(idx, `${prefix}: ${title}`);
      },
      onSnapshotChanged: () => {
        this.emitSnapshot();
      },
      onCompleted: () => {
        // Handled inside tick() so we transition smoothly into the next Science stage
      },
    };
  }

  /**
   * Checks live electric grid headroom before heavy Science stages; if satisfaction is low or
   * available capacity is tight, lazily imports and runs `CapytorioCoalPowerTutorialRunner`
   * (either building a new 3.6 MW station or doubling an existing station along its protected runway!).
   */
  private maybeRunPowerAuditBefore(
    nextTarget: PowerAuditNextTarget,
    projectedAddedMw: number
  ): boolean {
    if (this.powerAuditAttempts >= 2) return false;
    const audit = evaluateSciencePowerHeadroom(this.engine, projectedAddedMw);
    if (!audit.needsPowerExpansion) return false;

    this.powerAuditAttempts++;
    this.powerAuditNextTarget = nextTarget;
    this.stage = 'bootstrap_power';
    this.actionDetail = 'Auditing electric grid — expanding Coal Power before continuing Science...';
    this.actionThought = audit.reason;

    const loadSeq = this.bootstrapLoadSeq;
    const subHost = this.createSubRunnerHost('Coal Power');
    const startPowerRunner = (sub: CapytorioAutopilotRunner): void => {
      sub.setSpeed(this.speed);
      const subSnap = sub.start();
      if (subSnap.status === 'blocked' || subSnap.status === 'completed') {
        // If Coal Power is already healthy or cannot expand on this terrain, proceed cleanly to Science
        this.powerBootstrapRunner = null;
        this.resumeAfterPowerAudit();
        this.emitSnapshot();
        return;
      }
      this.powerBootstrapRunner = sub;
      this.emitSnapshot();
    };

    if (this.options.createCoalPowerRunner) {
      startPowerRunner(this.options.createCoalPowerRunner(this.engine, subHost));
      return true;
    }

    this.powerBootstrapLoading = true;
    void import('./CapytorioCoalPowerTutorialRunner')
      .then((mod) => {
        if (loadSeq !== this.bootstrapLoadSeq) return;
        this.powerBootstrapLoading = false;
        if (this.stage !== 'bootstrap_power' || this.status === 'idle') return;
        startPowerRunner(new mod.CapytorioCoalPowerTutorialRunner(this.engine, subHost));
      })
      .catch(() => {
        if (loadSeq !== this.bootstrapLoadSeq) return;
        this.powerBootstrapLoading = false;
        if (this.stage !== 'bootstrap_power') return;
        this.resumeAfterPowerAudit();
        this.emitSnapshot();
      });
    return true;
  }

  private resumeAfterPowerAudit(): void {
    this.powerBootstrapRunner = null;
    this.powerBootstrapLoading = false;
    if (this.powerAuditNextTarget === 'red_green_labs') {
      this.beginRedGreenStage();
    } else if (this.powerAuditNextTarget === 'blue_science_wing') {
      this.beginBlueScienceStage();
    } else {
      this.beginInPlaceExpansionStage();
    }
  }

  private beginRedGreenStage(): void {
    const res = planRedGreenScienceForEngine(this.engine);
    if (!res.ok || !res.plan) {
      this.setStatus('blocked');
      this.blockedReason =
        res.blockedReason ?? 'Could not plan Red & Green Science expansion on this map.';
      return;
    }
    this.stage = 'red_green_labs';
    this.plan = res.plan;
    this.labAnchors = res.plan.labAnchors;
    this.labMilitaryPort = res.plan.labMilitaryPort;
    this.labBluePort = res.plan.labBluePort;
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
    this.autoQueuePrereqsRequested = false;
    this.lastQueuedPrereqId = null;
    this.undoJournal.reset();
    this.plan = {
      stage: 'red_green_labs',
      phases: [
        {
          id: 'science_military_gate',
          title: 'Unlock Military Science Techs',
          summary:
            'Research Stone Wall, Military, Steel Processing, Military 2, and Military Science Pack at your own pace before building the Military Science wing.',
          actions: [
            {
              kind: 'await_military_tech',
              label: 'Awaiting Military Science unlock to build Military Science wing',
              requiredTechs: MILITARY_SCIENCE_PREREQ_TECHS,
              thought:
                'Red & Green Science are already feeding your Labs. Research the Military prerequisites in Tech (T) or click Queue Prereqs to auto-step through them.',
            },
          ],
        },
      ],
      labAnchors: this.labAnchors,
      labStampBounds: null,
      labMilitaryPort: this.labMilitaryPort,
      labBluePort: this.labBluePort,
      powerNodes: [],
      targetRatesPerMin: { red: 12, green: 10, military: 12, blue: 5 },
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
      this.setStatus('blocked');
      this.blockedReason =
        res.blockedReason ?? 'Could not plan Military Science wing on this map.';
      return;
    }
    this.stage = 'military_wing';
    this.autoQueuePrereqsRequested = false;
    this.lastQueuedPrereqId = null;
    this.undoJournal.reset();
    this.plan = res.plan;
    if (res.plan.labAnchors.length > 0) {
      this.labAnchors = res.plan.labAnchors;
    }
    if (res.plan.labBluePort) {
      this.labBluePort = res.plan.labBluePort;
    }
    this.phaseIndex = 0;
    this.actionIndex = 0;
    this.prepareCurrentAction(true);
    this.host.onPhaseAdvanced?.(
      this.computeGlobalPhaseIndex(),
      res.plan.phases[0]?.title ?? 'Build Steel & Piercing Rounds Cell'
    );
  }

  private enterOilGatheringTechGate(): void {
    if (this.labAnchors.length === 0) {
      this.labAnchors = this.collectExistingLabAnchors();
    }
    this.stage = 'await_oil_gathering_tech';
    this.autoQueuePrereqsRequested = false;
    this.lastQueuedPrereqId = null;
    this.undoJournal.reset();
    this.plan = {
      stage: 'oil_gathering_pumpjack',
      phases: [
        {
          id: 'science_oil_gathering_gate',
          title: 'Unlock Oil Gathering Techs',
          summary:
            'Research Automation 2, Engine, Fluid Handling, and Oil Gathering to unlock the Pumpjack for Crude Oil extraction.',
          actions: [
            {
              kind: 'await_oil_gathering_tech',
              gateStage: 'oil_gathering',
              label: 'Awaiting Oil Gathering unlock to place Crude Oil Pumpjack',
              requiredTechs: BLUE_OIL_GATHERING_PREREQ_TECHS,
              thought:
                'Oil Gathering unlocks Pumpjacks — pumping Crude Oil will automatically trigger Factorio 2.1 Oil Processing. Research at your own pace in Tech (T) or click Queue Prereqs.',
            },
          ],
        },
      ],
      labAnchors: this.labAnchors,
      labStampBounds: null,
      labMilitaryPort: this.labMilitaryPort,
      labBluePort: this.labBluePort,
      powerNodes: [],
      targetRatesPerMin: { red: 12, green: 10, military: 12, blue: 5 },
    };
    this.phaseIndex = 0;
    this.actionIndex = 0;
    this.prepareCurrentAction(true);
  }

  private beginOilGatheringStage(): void {
    if (this.labAnchors.length === 0) {
      this.labAnchors = this.collectExistingLabAnchors();
    }
    const res = planOilGatheringPumpjackForEngine(this.engine, this.labAnchors);
    if (!res.ok || !res.plan) {
      this.setStatus('blocked');
      this.blockedReason =
        res.blockedReason ?? 'Could not locate an accessible Crude Oil well on this map.';
      return;
    }
    this.stage = 'oil_gathering_pumpjack';
    this.autoQueuePrereqsRequested = false;
    this.lastQueuedPrereqId = null;
    this.undoJournal.reset();
    this.plan = res.plan;
    if (res.plan.labBluePort) this.labBluePort = res.plan.labBluePort;
    this.phaseIndex = 0;
    this.actionIndex = 0;
    this.prepareCurrentAction(true);
    this.host.onPhaseAdvanced?.(
      this.computeGlobalPhaseIndex(),
      res.plan.phases[0]?.title ?? 'Tap Crude Oil & Trigger Oil Processing'
    );
  }

  private enterBlueScienceTechGate(): void {
    if (this.labAnchors.length === 0) {
      this.labAnchors = this.collectExistingLabAnchors();
    }
    this.stage = 'await_blue_science_tech';
    this.autoQueuePrereqsRequested = false;
    this.lastQueuedPrereqId = null;
    this.undoJournal.reset();
    this.plan = {
      stage: 'blue_science_wing',
      phases: [
        {
          id: 'science_blue_tech_gate',
          title: 'Unlock Chemical Science Techs',
          summary:
            'Research Sulfur Processing, Plastics, Advanced Circuits, and Chemical Science Pack before automating Blue Science.',
          actions: [
            {
              kind: 'await_blue_science_tech',
              gateStage: 'chemical_science',
              label: 'Awaiting Chemical Science unlock to build Oil Refinery & Blue Science wing',
              requiredTechs: BLUE_SCIENCE_PREREQ_TECHS,
              thought:
                'Oil Processing is unlocked! Research Sulfur, Plastics, Advanced Circuits, and Chemical Science in Tech (T) or click Queue Prereqs.',
            },
          ],
        },
      ],
      labAnchors: this.labAnchors,
      labStampBounds: null,
      labMilitaryPort: this.labMilitaryPort,
      labBluePort: this.labBluePort,
      powerNodes: [],
      targetRatesPerMin: { red: 12, green: 10, military: 12, blue: 5 },
    };
    this.phaseIndex = 0;
    this.actionIndex = 0;
    this.prepareCurrentAction(true);
  }

  private beginBlueScienceStage(): void {
    if (this.labAnchors.length === 0) {
      this.labAnchors = this.collectExistingLabAnchors();
    }
    const res = planChemicalScienceWingForEngine(this.engine, this.labBluePort, this.labAnchors);
    if (!res.ok || !res.plan) {
      this.setStatus('blocked');
      this.blockedReason =
        res.blockedReason ?? 'Could not plan Oil Refinery & Chemical (Blue) Science wing on this map.';
      return;
    }
    this.stage = 'blue_science_wing';
    this.autoQueuePrereqsRequested = false;
    this.lastQueuedPrereqId = null;
    this.undoJournal.reset();
    this.plan = res.plan;
    if (res.plan.labAnchors.length > 0) this.labAnchors = res.plan.labAnchors;
    if (res.plan.labBluePort) this.labBluePort = res.plan.labBluePort;
    this.phaseIndex = 0;
    this.actionIndex = 0;
    this.prepareCurrentAction(true);
    this.host.onPhaseAdvanced?.(
      this.computeGlobalPhaseIndex(),
      res.plan.phases[0]?.title ?? 'Build Oil Refinery, Sulfur & Plastic'
    );
  }

  private beginInPlaceExpansionStage(): void {
    const res = planScienceInPlaceExpansionForEngine(this.engine);
    if (!res.ok || !res.plan) {
      this.finishCompleted(
        'Science & Labs complex already online — all 4 science packs are feeding your Labs!',
        res.blockedReason ??
          'All four Science wings and Labs are already online. Clear extra space past the Lab tail to expand further.'
      );
      return;
    }
    this.stage = 'expand_in_place';
    this.autoQueuePrereqsRequested = false;
    this.lastQueuedPrereqId = null;
    this.undoJournal.reset();
    this.plan = res.plan;
    if (res.plan.labAnchors.length > 0) this.labAnchors = res.plan.labAnchors;
    this.phaseIndex = 0;
    this.actionIndex = 0;
    this.prepareCurrentAction(true);
    this.host.onPhaseAdvanced?.(
      this.computeGlobalPhaseIndex(),
      res.plan.phases[0]?.title ?? 'Expand Research Labs'
    );
  }

  private finishCompleted(detail: string, thought: string): void {
    this.stage = 'complete';
    this.setStatus('completed');
    this.clearWalk();
    this.targetBeacon = null;
    this.actionDetail = detail;
    this.actionThought = thought;
    const snap = this.emitSnapshot();
    this.host.onCompleted?.(snap);
  }

  private getActiveTechGatePrereqs(): readonly CapytorioTechId[] {
    if (this.stage === 'await_oil_gathering_tech') return BLUE_OIL_GATHERING_PREREQ_TECHS;
    if (this.stage === 'await_blue_science_tech') return BLUE_SCIENCE_PREREQ_TECHS;
    return MILITARY_SCIENCE_PREREQ_TECHS;
  }

  /**
   * Optional user-triggered convenience action from the Director Bar:
   * queues the next unresearched prerequisite for the active Science gate (Military, Oil Gathering,
   * or Chemical Science) and advances automatically as each prerequisite finishes, while yielding
   * immediately if the player manually switches to another technology mid-research.
   */
  public queueSciencePrereqs(): boolean {
    this.autoQueuePrereqsRequested = true;
    const queued = this.tryQueueNextPrereqIfIdle(true);
    this.emitSnapshot();
    return queued;
  }

  public queueMilitaryPrereqs(): boolean {
    return this.queueSciencePrereqs();
  }

  private tryQueueNextPrereqIfIdle(explicitUserTrigger: boolean = false): boolean {
    if (!this.autoQueuePrereqsRequested) return false;
    const prereqs = this.getActiveTechGatePrereqs();
    const uiSnap = this.engine.getUiSnapshot();
    const unlockedSet = new Set(uiSnap.unlockedTechs);
    if (
      uiSnap.activeTechId !== null &&
      prereqs.includes(uiSnap.activeTechId) &&
      !unlockedSet.has(uiSnap.activeTechId)
    ) {
      // A gate prerequisite is already actively researching; adopt it and let it finish.
      this.lastQueuedPrereqId = uiSnap.activeTechId;
      return false;
    }
    if (!explicitUserTrigger) {
      if (this.lastQueuedPrereqId && !unlockedSet.has(this.lastQueuedPrereqId)) {
        if (uiSnap.activeTechId !== null && !unlockedSet.has(uiSnap.activeTechId)) {
          // Player manually switched away to a different technology mid-research; respect their choice!
          this.autoQueuePrereqsRequested = false;
          this.lastQueuedPrereqId = null;
          return false;
        }
      } else if (
        uiSnap.activeTechId !== null &&
        !unlockedSet.has(uiSnap.activeTechId) &&
        (!this.lastQueuedPrereqId || uiSnap.activeTechProgress > 1e-4)
      ) {
        // Player has active non-gate research underway — disarm rather than overriding it.
        this.autoQueuePrereqsRequested = false;
        this.lastQueuedPrereqId = null;
        return false;
      }
    }
    for (let i = 0; i < prereqs.length; i++) {
      const tid = prereqs[i];
      if (!unlockedSet.has(tid) && this.engine.isTechAvailable(tid)) {
        if (this.engine.selectActiveTech(tid)) {
          this.lastQueuedPrereqId = tid;
          return true;
        }
      }
    }
    this.lastQueuedPrereqId = null;
    return false;
  }

  private getActiveSubRunner(): CapytorioAutopilotRunner | null {
    if (this.stage === 'bootstrap_starter') return this.starterBootstrapRunner;
    if (this.stage === 'bootstrap_power') return this.powerBootstrapRunner;
    return null;
  }

  public pause(): void {
    this.getActiveSubRunner()?.pause();
    if (this.status === 'running' || this.status === 'paused_by_distance') {
      this.setStatus('paused');
      this.clearWalk();
      this.emitSnapshot();
    }
  }

  public pauseByManualInput(): void {
    this.getActiveSubRunner()?.pauseByManualInput();
    if (this.status === 'running' || this.status === 'paused_by_distance') {
      this.setStatus('paused_by_input');
      this.clearWalk();
      this.emitSnapshot();
    }
  }

  public pauseByDistance(): void {
    this.getActiveSubRunner()?.pauseByDistance();
    if (this.status === 'running') {
      this.setStatus('paused_by_distance');
      this.clearWalk();
      this.emitSnapshot();
    }
  }

  public resume(): void {
    this.getActiveSubRunner()?.resume();
    if (
      this.status === 'paused' ||
      this.status === 'paused_by_input' ||
      this.status === 'paused_by_distance'
    ) {
      this.setStatus('running');
      this.emitSnapshot();
    }
  }

  public setSpeed(speed: StarterTutorialSpeed): void {
    if (!isValidStarterTutorialSpeed(speed)) return;
    this.speed = speed;
    this.starterBootstrapRunner?.setSpeed(speed);
    this.powerBootstrapRunner?.setSpeed(speed);
    this.emitSnapshot();
  }

  public stop(): void {
    this.bootstrapLoadSeq++;
    this.starterBootstrapRunner?.stop();
    this.starterBootstrapRunner = null;
    this.starterBootstrapLoading = false;
    this.powerBootstrapRunner?.stop();
    this.powerBootstrapRunner = null;
    this.powerBootstrapLoading = false;
    this.engine.commitHistoryBatch();
    this.beltExecutor.reset();
    this.pipeExecutor.reset();
    this.beltOrangeCleaner.reset();
    this.setStatus('idle');
    this.stage = 'idle';
    this.autoQueuePrereqsRequested = false;
    this.lastQueuedPrereqId = null;
    this.rawWaitElapsedSec = 0;
    this.clearWalk();
    this.targetBeacon = null;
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
    const sub = this.getActiveSubRunner();
    if (sub) return sub.getTargetBeacon();
    return this.targetBeacon;
  }

  public canUndoStep(): boolean {
    const sub = this.getActiveSubRunner();
    if (sub) return sub.canUndoStep();
    return this.undoJournal.canUndoStep();
  }

  public getNextUndoStepLabel(): string | null {
    const sub = this.getActiveSubRunner();
    if (sub) return sub.getNextUndoStepLabel();
    return this.undoJournal.getNextUndoStepLabel(this.currentAction()?.label);
  }

  public undoLastStep(): { ok: boolean; label: string; changedCount: number } {
    const sub = this.getActiveSubRunner();
    if (sub) {
      const r = sub.undoLastStep();
      this.emitSnapshot();
      return r;
    }
    this.engine.commitHistoryBatch();
    this.beltExecutor.reset();
    this.pipeExecutor.reset();
    const res = this.undoJournal.undoLastStep(
      this.phaseIndex,
      this.actionIndex,
      this.currentAction()?.label
    );
    if (!res.ok) return { ok: false, label: '', changedCount: 0 };
    this.phaseIndex = res.restorePhaseIndex;
    this.actionIndex = res.restoreActionIndex;
    this.setStatus('paused');
    this.prepareCurrentAction(false);
    this.emitSnapshot();
    return { ok: true, label: res.label, changedCount: res.changedCount };
  }

  public getWalkTarget(): StarterTutorialWalkTarget | null {
    if (this.status !== 'running') return null;
    const sub = this.getActiveSubRunner();
    if (sub) return sub.getWalkTarget();
    return this.nav.getWalkTarget(true);
  }

  private clearWalk(): void {
    this.nav.reset();
  }

  private getHeroGridTile(): GridCoord {
    const h = this.nav.getHeroGrid();
    return { gx: h.gx, gz: h.gz };
  }

  private distHeroToTile(gx: number, gz: number): number {
    return this.nav.distHeroToTile(gx, gz);
  }

  private ensureWalkNear(
    targetGx: number,
    targetGz: number,
    reachTiles: number
  ): boolean {
    return this.nav.ensureHeroNear(targetGx, targetGz, reachTiles);
  }

  private currentAction(): ScienceTutorialAction | null {
    if (!this.plan) return null;
    const phase = this.plan.phases[this.phaseIndex];
    if (!phase) return null;
    return phase.actions[this.actionIndex] ?? null;
  }

  private prepareCurrentAction(enteredNewPhase: boolean = false): void {
    this.beltExecutor.reset();
    this.pipeExecutor.reset();
    this.verifyElapsed = 0;
    this.clearWalk();
    this.undoJournal.beginActionBatch();

    const act = this.currentAction();
    if (!act) return;

    this.actionDetail = act.label;
    this.actionThought =
      act.thought ??
      this.plan?.phases[this.phaseIndex]?.summary ??
      this.actionThought;

    const isComplexStep =
      act.kind === 'drag_belt_line' ||
      act.kind === 'drag_pipe_line' ||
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

    if (act.kind === 'drag_belt_line' || act.kind === 'drag_pipe_line') {
      this.engine.beginHistoryBatch(`Tutorial: ${act.label}`);
      if (act.path.length > 0) {
        this.targetBeacon = { gx: act.path[0].gx, gz: act.path[0].gz, kind: 'build' };
      }
    } else if (act.kind === 'place_machine') {
      this.targetBeacon = { gx: act.gx, gz: act.gz, kind: 'build' };
    } else if (act.kind === 'adopt_existing') {
      this.targetBeacon = { gx: act.targetTile.gx, gz: act.targetTile.gz, kind: 'view' };
    } else if (act.kind === 'verify_oil_trigger') {
      this.targetBeacon = { gx: act.pumpjackTile.gx, gz: act.pumpjackTile.gz, kind: 'view' };
    } else if (act.kind === 'verify_science_labs') {
      const lab = act.labAnchors[0];
      if (lab) this.targetBeacon = { gx: lab.gx, gz: lab.gz, kind: 'view' };
    } else if (act.kind === 'await_military_tech') {
      this.stage = 'await_military_tech';
      const lab = this.labAnchors[0];
      this.targetBeacon = lab ? { gx: lab.gx, gz: lab.gz, kind: 'view' } : null;
    } else if (act.kind === 'await_oil_gathering_tech') {
      this.stage = 'await_oil_gathering_tech';
      const lab = this.labAnchors[0];
      this.targetBeacon = lab ? { gx: lab.gx, gz: lab.gz, kind: 'view' } : null;
    } else if (act.kind === 'await_blue_science_tech') {
      this.stage = 'await_blue_science_tech';
      const lab = this.labAnchors[0];
      this.targetBeacon = lab ? { gx: lab.gx, gz: lab.gz, kind: 'view' } : null;
    }
  }

  private advanceAction(): void {
    if (!this.plan) return;
    this.engine.commitHistoryBatch();
    this.beltExecutor.reset();
    this.pipeExecutor.reset();

    const finished = this.currentAction();
    if (
      finished &&
      (finished.kind === 'place_machine' ||
        finished.kind === 'drag_belt_line' ||
        finished.kind === 'drag_pipe_line')
    ) {
      this.undoJournal.commitCompletedStep(this.phaseIndex, this.actionIndex, finished.label);
    } else {
      this.undoJournal.clearActiveActionBatch();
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

    if (this.stage === 'military_wing') {
      if ((this.options.maxStage ?? 'chemical') === 'military') {
        this.finishCompleted(
          'Science & Labs Online — Red, Green & Military packs are feeding your 4 Labs!',
          'All three science packs are now flowing into powered Labs on separate belts. Open Tech (T) anytime to choose what your factory researches next!'
        );
        return;
      }
      const readiness = inspectScienceFactoryReadiness(this.engine);
      if (readiness.blueScienceTechReady) {
        if (!this.maybeRunPowerAuditBefore('blue_science_wing', 2.2)) {
          this.beginBlueScienceStage();
        }
      } else if (readiness.oilProcessingUnlocked) {
        this.enterBlueScienceTechGate();
      } else if (readiness.oilGatheringTechReady) {
        this.beginOilGatheringStage();
      } else {
        this.enterOilGatheringTechGate();
      }
      this.emitSnapshot();
      return;
    }

    if (this.stage === 'await_oil_gathering_tech') {
      this.beginOilGatheringStage();
      this.emitSnapshot();
      return;
    }

    if (this.stage === 'oil_gathering_pumpjack') {
      const readiness = inspectScienceFactoryReadiness(this.engine);
      if (readiness.blueScienceTechReady) {
        if (!this.maybeRunPowerAuditBefore('blue_science_wing', 2.2)) {
          this.beginBlueScienceStage();
        }
      } else {
        this.enterBlueScienceTechGate();
      }
      this.emitSnapshot();
      return;
    }

    if (this.stage === 'await_blue_science_tech') {
      if (!this.maybeRunPowerAuditBefore('blue_science_wing', 2.2)) {
        this.beginBlueScienceStage();
      }
      this.emitSnapshot();
      return;
    }

    if (this.stage === 'expand_in_place') {
      this.finishCompleted(
        `Science & Labs Expanded In-Place — ${this.labAnchors.length} Labs & scaled wings online!`,
        'Your protected expansion runways allowed Labs and bottlenecked wings to grow cleanly without laying any redundant trunk belts!'
      );
      return;
    }

    // Chemical (Blue) Science wing completed!
    this.finishCompleted(
      'Science & Labs Online — Red, Green, Military & Chemical (Blue) packs are feeding your Labs!',
      'All four science packs are flowing into powered Labs on separate belts. Re-run Science anytime to expand Labs and bottlenecked wings in-place!'
    );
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
      'steel_plate',
      'stone_brick',
      'iron_gear_wheel',
      'electronic_circuit',
      'copper_cable',
      'pipe',
      'pipe_to_ground',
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
      | {
          ok: false;
          missingRaw: 'iron_plate' | 'copper_plate' | 'stone' | 'wood' | 'steel_plate' | 'stone_brick';
          shortfall: number;
        } => {
      if (
        id === 'iron_plate' ||
        id === 'copper_plate' ||
        id === 'stone' ||
        id === 'wood' ||
        id === 'steel_plate' ||
        id === 'stone_brick'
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
        id === 'transport_belt' || id === 'pipe' || id === 'pipe_to_ground'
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
      this.setStatus('blocked');
      this.blockedReason = `Cannot pocket-craft ${res.uncraftableItem.replace(/_/g, ' ')}; supply it to your pocket or enable Free Build Mode to continue.`;
      this.emitSnapshot();
      return false;
    }

    // 3. Acquire missing raw/smelted material (from existing furnaces/chests, helper steel smelting, tree chop, or hand-mine)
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

  private tryPlaceHelperSteelFurnace(): boolean {
    if (this.helperSteelFurnacesPlaced >= 2) return false;
    this.salvageFromUfoAndChests(['electric_furnace', 'stone_furnace']);
    const useElectric = this.engine.getPocketItemCount('electric_furnace') >= 1;
    const toolId: CapytorioItemId = useElectric ? 'electric_furnace' : 'stone_furnace';
    if (this.engine.getPocketItemCount(toolId) < 1) return false;
    const size = useElectric ? 3 : 2;
    const emptyRes = new Set<string>();
    const originGx = CAPYTORIO_LANDING_PAD_GX;
    const originGz = CAPYTORIO_LANDING_PAD_GZ;

    for (let r = 4; r <= 24; r++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
          const gx = originGx + dx;
          const gz = originGz + dz;
          if (!isRectAvailable(this.engine, emptyRes, gx, gz, size, size)) continue;
          // Prefer tiles inside the Landing Pad's 17x17 power zone when placing an electric furnace
          if (useElectric && (Math.abs(dx) > 7 || Math.abs(dz) > 7)) continue;
          if (!this.ensureWalkNear(gx, gz, PLACE_REACH_TILES)) return true;
          const placed = placePlannedMachineOnEngine(
            this.engine,
            {
              kind: 'place_machine',
              label: 'Helper Steel Smelting Furnace',
              machineType: 'furnace',
              toolId,
              gx,
              gz,
              dir: 0,
            },
            this.host
          );
          if (placed.ok) {
            this.helperSteelFurnacesPlaced++;
            this.machinesPlaced++;
            return true;
          }
        }
      }
    }
    return false;
  }

  private stepAcquireRaw(
    rawItem: 'iron_plate' | 'copper_plate' | 'stone' | 'wood' | 'steel_plate' | 'stone_brick',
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

    if (rawItem === 'stone_brick') {
      // Pull directly from live Starter stone brick chests, furnaces, or belts
      for (const m of this.engine.machines.values()) {
        if (m.type === 'furnace' && (m.outputBuffer.stone_brick ?? 0) > 0) {
          this.engine.takeMachineOutputsToPocket(m.gx, m.gz);
          this.rawWaitElapsedSec = 0;
          if (this.engine.getPocketItemCount('stone_brick') >= shortfall) {
            this.activeRawBatchTarget = null;
            return true;
          }
        }
      }
      for (const m of this.engine.machines.values()) {
        if (isCapytorioStorageChest(m) && (m.outputBuffer.stone_brick ?? 0) > 1) {
          const take = Math.min((m.outputBuffer.stone_brick ?? 0) - 1, Math.max(1, shortfall));
          m.outputBuffer.stone_brick = (m.outputBuffer.stone_brick ?? 0) - take;
          this.engine.addPocketItem('stone_brick', take);
          this.rawWaitElapsedSec = 0;
          if (this.engine.getPocketItemCount('stone_brick') >= shortfall) {
            this.activeRawBatchTarget = null;
            return true;
          }
        }
      }
      this.rawWaitElapsedSec += 1 / 60;
      if (this.rawWaitElapsedSec >= 35) {
        this.setStatus('blocked');
        this.blockedReason =
          'No Stone Bricks available from Starter smelters. Check Stone furnace power/ore or enable Free Build Mode to resume.';
        this.emitSnapshot();
        return false;
      }
      this.actionDetail = 'Waiting for Starter smelters to output Stone Bricks...';
      return false;
    }

    if (rawItem === 'steel_plate') {
      // 1. Collect any ready steel_plate from furnaces or chests
      for (const m of this.engine.machines.values()) {
        if (m.type === 'furnace' && (m.outputBuffer.steel_plate ?? 0) > 0) {
          this.engine.takeMachineOutputsToPocket(m.gx, m.gz);
          this.rawWaitElapsedSec = 0;
          if (this.engine.getPocketItemCount('steel_plate') >= shortfall) {
            this.activeRawBatchTarget = null;
            return true;
          }
        }
      }
      // 2. Find furnaces already smelting iron_plate -> steel_plate (or idle electric furnaces) and keep them loaded!
      let activeSteelFurnaces = 0;
      for (const m of this.engine.machines.values()) {
        if (m.type !== 'furnace') continue;
        const hasIronIn = (m.inputBuffer.iron_plate ?? 0) > 0;
        const hasSteelOut = (m.outputBuffer.steel_plate ?? 0) > 0;
        const isIdleElectric =
          m.variantItemId === 'electric_furnace' &&
          Object.keys(m.inputBuffer).length === 0 &&
          Object.keys(m.outputBuffer).length === 0 &&
          (m.powerSatisfaction01 ?? 0) > 0.5;
        if (!hasIronIn && !hasSteelOut && !isIdleElectric) continue;
        activeSteelFurnaces++;
        if ((m.inputBuffer.iron_plate ?? 0) < 25) {
          if (this.engine.getPocketItemCount('iron_plate') < 10) {
            this.stepAcquireRaw('iron_plate', 25);
          }
          if (this.engine.getPocketItemCount('iron_plate') >= 5) {
            this.engine.insertPocketInputsForMachine(m.gx, m.gz, 5, 'iron_plate');
          }
        }
      }
      // 3. If fewer than 2 dedicated steel furnaces are running, place up to 2 spare UFO electric furnaces near the Landing Pad!
      if (activeSteelFurnaces < 2 && this.helperSteelFurnacesPlaced < 2) {
        this.tryPlaceHelperSteelFurnace();
      }
      this.rawWaitElapsedSec += 1 / 60;
      if (this.rawWaitElapsedSec >= 90) {
        this.setStatus('blocked');
        this.blockedReason =
          'Steel smelting is taking too long — supply Steel Plates to your pocket or enable Free Build Mode to resume.';
        this.emitSnapshot();
        return false;
      }
      this.actionDetail = `Smelting Steel Plates for Oil & Chemical equipment (${pocketHave}/${pocketHave + shortfall})...`;
      return false;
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
        this.setStatus('blocked');
        this.blockedReason = `No ${rawItem === 'iron_plate' ? 'Iron' : 'Copper'} plates available from Starter smelters. Check furnace power/ore or enable Free Build Mode to resume.`;
        this.emitSnapshot();
        return false;
      }
      this.actionDetail = `Waiting for Starter smelters to output ${rawItem === 'iron_plate' ? 'Iron' : 'Copper'} plates...`;
      return false;
    }

    if (rawItem === 'wood') {
      const tree = this.findNearestTreeTile();
      if (!tree) {
        this.setStatus('blocked');
        this.blockedReason =
          'No reachable trees found for Wood. Supply Wood/Electric poles or enable Free Build Mode to continue.';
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
      this.setStatus('blocked');
      this.blockedReason =
        'No reachable Stone deposit found. Supply Stone or enable Free Build Mode to continue.';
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
    if (!this.ensureWalkNear(act.gx, act.gz, PLACE_REACH_TILES)) return;
    if (this.actionCooldown > 0) return;

    const placed = placePlannedMachineOnEngine(
      this.engine,
      { ...act, toolId },
      this.host
    );

    if (placed.ok) {
      if (!placed.alreadyMatched) {
        this.machinesPlaced++;
      }
      this.actionCooldown = act.machineType === 'belt' ? 0.04 : 0.16;
      this.advanceAction();
      return;
    }

    // If pocket item ran out mid-step, retry crafting rather than skipping the machine
    if (!this.engine.freeBuildMode && this.engine.getPocketItemCount(toolId) < 1) {
      return;
    }
    this.advanceAction();
  }

  private tickDragBeltLine(act: PlannedBeltDrag): void {
    if (this.actionCooldown > 0) return;
    const res = this.beltExecutor.step(
      act,
      this.speed,
      PLACE_REACH_TILES,
      this.beltExecutorCallbacks
    );
    if (res.cooldownSec > 0) {
      this.actionCooldown = res.cooldownSec;
    }
    if (res.done) {
      this.advanceAction();
    }
  }

  private tickDragPipeLine(act: PlannedPipeDrag): void {
    if (this.actionCooldown > 0) return;
    const res = this.pipeExecutor.step(
      act,
      this.speed,
      PLACE_REACH_TILES,
      this.beltExecutorCallbacks
    );
    if (res.cooldownSec > 0) {
      this.actionCooldown = res.cooldownSec;
    }
    if (res.done) {
      this.advanceAction();
    }
  }

  private tickVerifyOilTrigger(act: ScienceVerifyOilTriggerAction, effDt: number): void {
    this.verifyElapsed += effDt;
    const readiness = inspectScienceFactoryReadiness(this.engine);
    if (readiness.oilProcessingUnlocked) {
      this.actionDetail = 'Crude Oil extracted — Oil Processing technology unlocked automatically!';
      this.advanceAction();
      return;
    }
    this.ensureWalkNear(act.pumpjackTile.gx, act.pumpjackTile.gz, 12);
    if (this.verifyElapsed >= 90) {
      this.advanceAction();
      return;
    }
    this.actionDetail = 'Pumping Crude Oil to trigger Oil Processing technology...';
  }

  private tickVerifyScienceLabs(act: ScienceVerifyLabsAction, effDt: number): void {
    this.verifyElapsed += effDt;
    const tel = this.computeScienceTelemetry();

    // Active research consumes Science packs immediately upon arrival in powered Labs:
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
    if ((tel.blueInLabs ?? 0) > 0) this.observedBlueDelivered = true;

    const redOk = tel.redInLabs > 0 || this.observedRedDelivered;
    const greenOk = tel.greenInLabs > 0 || this.observedGreenDelivered;
    const milOk = tel.militaryInLabs > 0 || this.observedMilitaryDelivered;
    const blueOk = (tel.blueInLabs ?? 0) > 0 || this.observedBlueDelivered;

    const allReady =
      act.stage === 'red_green'
        ? redOk && greenOk
        : act.stage === 'all_three'
          ? redOk && greenOk && milOk
          : redOk && greenOk && milOk && blueOk;

    if (allReady) {
      this.actionDetail =
        act.stage === 'red_green'
          ? `Red & Green Science flowing into ${tel.poweredLabs} powered Labs!`
          : act.stage === 'all_three'
            ? `Red, Green & Military Science online in ${tel.poweredLabs} powered Labs!`
            : `All 4 Science Packs online in ${tel.poweredLabs} powered Labs (Red · Green · Mil · Blue)!`;
      this.advanceAction();
      return;
    }

    // Generous safety timeout so spaced (>= 12-tile) multi-stage chains (including far-oil Stage 3B) finish ramp-up cleanly
    const verifyTimeoutSec = act.stage === 'all_four' ? 1500 : act.stage === 'all_three' ? 540 : 220;
    if (this.verifyElapsed >= verifyTimeoutSec) {
      this.advanceAction();
      return;
    }

    this.actionDetail =
      act.stage === 'red_green'
        ? `Watching Red (${tel.redInLabs}) & Green (${tel.greenInLabs}) packs reach Labs...`
        : act.stage === 'all_three'
          ? `Watching Red (${tel.redInLabs}), Green (${tel.greenInLabs}) & Military (${tel.militaryInLabs}) packs reach Labs...`
          : `Watching Red (${tel.redInLabs}), Green (${tel.greenInLabs}), Mil (${tel.militaryInLabs}) & Blue (${tel.blueInLabs ?? 0}) packs reach Labs...`;
  }

  private tickMilitaryTechGate(): void {
    this.stage = 'await_military_tech';
    this.clearWalk();

    // Only auto-select the next prerequisite if the user explicitly clicked "Queue Prereqs" AND no tech is active
    this.tryQueueNextPrereqIfIdle();

    const readiness = inspectScienceFactoryReadiness(this.engine);
    if (readiness.militaryTechReady) {
      this.actionDetail = 'Military Science techs unlocked — building Military Science wing!';
      this.advanceAction();
      return;
    }

    const uiSnap = this.engine.getUiSnapshot();
    const remaining = readiness.missingMilitaryTechs.length;
    this.actionDetail = uiSnap.activeTechId
      ? `Researching (${remaining} Military prereq${remaining === 1 ? '' : 's'} remaining) — Military wing builds automatically once ready`
      : `Choose research in Tech (T) — ${remaining} prereq${remaining === 1 ? '' : 's'} left before Military Science wing builds`;
  }

  private tickScienceTechGate(act: ScienceTechGateAction): void {
    this.stage =
      act.gateStage === 'oil_gathering' ? 'await_oil_gathering_tech' : 'await_blue_science_tech';
    this.clearWalk();

    this.tryQueueNextPrereqIfIdle();

    const readiness = inspectScienceFactoryReadiness(this.engine);
    const gateUnlocked =
      act.gateStage === 'oil_gathering'
        ? readiness.oilGatheringTechReady
        : readiness.blueScienceTechReady;
    if (gateUnlocked) {
      this.actionDetail =
        act.gateStage === 'oil_gathering'
          ? 'Oil Gathering unlocked — heading to nearest Crude Oil well to place Pumpjack!'
          : 'Chemical Science techs unlocked — building Oil Refinery & Blue Science complex!';
      this.advanceAction();
      return;
    }

    const uiSnap = this.engine.getUiSnapshot();
    const remaining =
      act.gateStage === 'oil_gathering'
        ? readiness.missingOilGatheringTechs.length
        : readiness.missingBlueScienceTechs.length;
    const gateLabel = act.gateStage === 'oil_gathering' ? 'Oil Gathering' : 'Chemical Science';
    this.actionDetail = uiSnap.activeTechId
      ? `Researching (${remaining} ${gateLabel} prereq${remaining === 1 ? '' : 's'} remaining) — next stage builds automatically once ready`
      : `Choose research in Tech (T) — ${remaining} ${gateLabel} prereq${remaining === 1 ? '' : 's'} remaining (or tap Queue Prereqs)`;
  }

  public tick(dtSeconds: number): StarterTutorialSnapshot {
    if (this.status !== 'running') {
      return this.getSnapshot();
    }

    // Stage 0: Composed Starter Factory auto-bootstrap (lazily loaded)
    if (this.stage === 'bootstrap_starter') {
      if (this.starterBootstrapLoading || !this.starterBootstrapRunner) {
        return this.getSnapshot();
      }
      this.starterBootstrapRunner.tick(dtSeconds);
      const subSnap = this.starterBootstrapRunner.getSnapshot();
      if (subSnap.status === 'blocked') {
        this.setStatus('blocked');
        this.blockedReason =
          subSnap.blockedReason ?? 'Starter Factory bootstrap blocked on this map.';
        this.starterBootstrapRunner = null;
        return this.emitSnapshot();
      }
      if (
        subSnap.status === 'completed' ||
        this.starterBootstrapRunner.getStatus() === 'completed'
      ) {
        this.starterBootstrapRunner = null;
        if (!this.maybeRunPowerAuditBefore('red_green_labs', 1.4)) {
          this.beginRedGreenStage();
        }
        return this.emitSnapshot();
      }
      this.snapshotEmitTimer += dtSeconds;
      if (this.snapshotEmitTimer >= 0.25) {
        this.snapshotEmitTimer = 0;
        return this.emitSnapshot();
      }
      return this.getSnapshot();
    }

    // Optional Power Audit Stage: lazily invoke Coal Power bootstrap/expansion when grid headroom is tight
    if (this.stage === 'bootstrap_power') {
      if (this.powerBootstrapLoading || !this.powerBootstrapRunner) {
        return this.getSnapshot();
      }
      this.powerBootstrapRunner.tick(dtSeconds);
      const subSnap = this.powerBootstrapRunner.getSnapshot();
      if (
        subSnap.status === 'completed' ||
        subSnap.status === 'blocked' ||
        this.powerBootstrapRunner.getStatus() === 'completed'
      ) {
        this.resumeAfterPowerAudit();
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

    const heroGrid = this.nav.getHeroGrid();
    const allowOrangeDetour =
      this.beltOrangeCleaner.isDetourActive() ||
      (act.kind !== 'drag_belt_line' && act.kind !== 'drag_pipe_line') ||
      (act.kind === 'drag_belt_line' && !this.beltExecutor.isActiveFor(act));
    if (
      this.beltOrangeCleaner.step(
        heroGrid.floatGx,
        heroGrid.floatGz,
        PLACE_REACH_TILES,
        effDt,
        allowOrangeDetour,
        this.beltOrangeCleanerCallbacks
      )
    ) {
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
      case 'drag_pipe_line': {
        this.tickDragPipeLine(act);
        break;
      }
      case 'verify_oil_trigger': {
        this.tickVerifyOilTrigger(act, effDt);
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
      case 'await_oil_gathering_tech':
      case 'await_blue_science_tech': {
        this.tickScienceTechGate(act);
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
    let blueInLabs = 0;
    let poweredLabs = 0;
    let totalLabs = 0;

    for (const m of this.engine.machines.values()) {
      if (m.type === 'lab' && (m.variantItemId ?? 'lab') === 'lab') {
        totalLabs++;
        if ((m.powerSatisfaction01 ?? 0) > 0.01) poweredLabs++;
        redInLabs += m.inputBuffer.automation_science_pack ?? 0;
        greenInLabs += m.inputBuffer.logistic_science_pack ?? 0;
        militaryInLabs += m.inputBuffer.military_science_pack ?? 0;
        blueInLabs += m.inputBuffer.chemical_science_pack ?? 0;
      }
    }

    const uiSnap = this.engine.getUiSnapshot();
    const unlockedSet = new Set(uiSnap.unlockedTechs);
    const activeTechGateStage: 'none' | 'military' | 'oil_gathering' | 'chemical_science' =
      this.stage === 'await_military_tech'
        ? 'military'
        : this.stage === 'await_oil_gathering_tech'
          ? 'oil_gathering'
          : this.stage === 'await_blue_science_tech'
            ? 'chemical_science'
            : 'none';
    const activeTechGateTitle =
      activeTechGateStage === 'oil_gathering'
        ? 'Oil Gathering'
        : activeTechGateStage === 'chemical_science'
          ? 'Chemical Science'
          : 'Military Science';

    const activePrereqList =
      activeTechGateStage === 'oil_gathering'
        ? BLUE_OIL_GATHERING_PREREQ_TECHS
        : activeTechGateStage === 'chemical_science'
          ? BLUE_SCIENCE_PREREQ_TECHS
          : MILITARY_SCIENCE_PREREQ_TECHS;

    const pendingPrereqs: StarterTutorialSciencePrereqItem[] = [];
    for (let i = 0; i < activePrereqList.length; i++) {
      const tid = activePrereqList[i];
      pendingPrereqs.push({
        techId: tid,
        label: SCIENCE_PREREQ_LABELS[tid] ?? tid,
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
      blueInLabs,
      poweredLabs,
      totalLabs,
      awaitingMilitaryTech: activeTechGateStage !== 'none',
      activeTechGateStage,
      activeTechGateTitle,
      autoQueuePrereqsActive: this.autoQueuePrereqsRequested,
      militaryPrereqs: pendingPrereqs,
      pendingPrereqs,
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
    if (this.stage === 'await_oil_gathering_tech') {
      return baseOffset + 8;
    }
    if (this.stage === 'oil_gathering_pumpjack') {
      return baseOffset + 9;
    }
    if (this.stage === 'await_blue_science_tech') {
      return baseOffset + 10;
    }
    if (this.stage === 'blue_science_wing') {
      return baseOffset + 11 + this.phaseIndex;
    }
    if (this.stage === 'expand_in_place') {
      return Math.min(this.sciencePhaseTitles.length - 1, baseOffset + this.phaseIndex);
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
      const progress01 = Math.min(0.35, (sub.progress01 * sub.phaseCount) / Math.max(1, totalCount));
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

    if (this.stage === 'bootstrap_power' && this.powerBootstrapRunner) {
      const sub = this.powerBootstrapRunner.getSnapshot();
      return {
        ...sub,
        tutorialId: 'science_factory',
        status: this.status,
        speed: this.speed,
        phaseTitle: `Coal Power Audit · ${sub.phaseTitle}`,
        science,
      };
    }

    const isExpandMode = this.stage === 'expand_in_place' && this.plan !== null;
    const activePhaseTitles = isExpandMode
      ? this.plan!.phases.map((p) => p.title)
      : this.sciencePhaseTitles;
    const totalPhases = isExpandMode
      ? activePhaseTitles.length
      : this.starterPhaseOffset + activePhaseTitles.length;
    const globalPhaseIdx = isExpandMode
      ? Math.min(totalPhases - 1, this.phaseIndex)
      : Math.min(totalPhases - 1, this.computeGlobalPhaseIndex());
    const phase = this.plan?.phases[this.phaseIndex];
    const phaseActionCount = Math.max(1, phase?.actions.length ?? 1);
    const subProgress = Math.min(1, this.actionIndex / phaseActionCount);
    const progress01 =
      this.status === 'completed'
        ? 1
        : Math.max(0.02, Math.min(0.99, (globalPhaseIdx + subProgress) / Math.max(1, totalPhases)));

    const phaseTitles =
      !isExpandMode && this.starterPhaseOffset > 0
        ? [
            ...Array.from(
              { length: this.starterPhaseOffset },
              (_, i) => `Starter Bootstrap #${i + 1}`
            ),
            ...activePhaseTitles,
          ]
        : [...activePhaseTitles];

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
        'Automate Red, Green, Military, and Chemical (Blue) science packs feeding expandable powered Labs.',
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
        stoneBrick: science.blueInLabs ?? 0,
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
