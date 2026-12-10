// Unified Autopilot Runner for Capytorio Systems Tutorials:
//   - Beeport Logistics Network (`logistics_network`)
//   - Trains & 16-Direction Rail (`rail_network`)
//   - Twin-Reactor Nuclear Power (`nuclear_power`)
// STRICT CHUNK BOUNDARY: Uses `import type` ONLY from `CapytorioRailContracts.ts`
// (ZERO runtime imports from `feature-capytorio-rails`, `feature-capytorio-space`,
// or `feature-capytorio-planet-*`). Zero Three.js dependencies.

import {
  TECH_BY_ID,
  type CapytorioItemId,
  type CapytorioResearchTrigger,
} from '../../core/CapytorioData';
import type {
  CapytorioRailNetworkHandle,
  CapytorioTrainState,
} from '../../rail/CapytorioRailContracts';
import type { CapytorioFactoryEngine, CapytorioMachine } from '../../sim/CapytorioFactoryEngine';
import {
  TutorialHeroNavigator,
  TutorialUndoJournal,
  computeTutorialActionCooldownDt,
  placePlannedMachineOnEngine,
  syncTutorialAutopilotEngineState,
  type CapytorioAutopilotRunner,
  type CapytorioSystemsAutopilotTutorialKind,
  type StarterTutorialHost,
  type StarterTutorialSciencePrereqItem,
  type StarterTutorialSnapshot,
  type StarterTutorialSpeed,
  type StarterTutorialStatus,
  type StarterTutorialSystemsTelemetry,
  type StarterTutorialTargetBeacon,
  type StarterTutorialWalkTarget,
  type SystemsTutorialRailHost,
} from '../CapytorioTutorialRunnerCore';
import {
  withTutorialFreeBuild,
  type PlannedMachineBuild,
} from '../CapytorioTutorialSpatialCore';
import {
  LOGISTICS_TUTORIAL_REQUEST_ITEM,
  LOGISTICS_TUTORIAL_REQUIRED_TECHS,
  LOGISTICS_TUTORIAL_TARGET_FORAGER_BEES,
  LOGISTICS_TUTORIAL_TARGET_WORKER_BEES,
  planCapytorioLogisticsTutorial,
  type LogisticsTutorialPlan,
} from './CapytorioLogisticsTutorialPlanner';
import {
  RAIL_TUTORIAL_ORE_ITEM,
  RAIL_TUTORIAL_REQUIRED_TECHS,
  planCapytorioRailTutorial,
  type PlannedRailSegment,
  type PlannedRailSignal,
  type PlannedTrainStop,
  type RailTutorialPlan,
} from './CapytorioRailTutorialPlanner';
import {
  NUCLEAR_TUTORIAL_REQUIRED_TECHS,
  planCapytorioNuclearTutorial,
  type NuclearTutorialPlan,
} from './CapytorioNuclearTutorialPlanner';

export type SystemsTutorialKindInput =
  | CapytorioSystemsAutopilotTutorialKind
  | 'logistics'
  | 'rail'
  | 'nuclear';

export interface CapytorioSystemsTutorialRunnerOptions {
  kind: SystemsTutorialKindInput;
  railHost?: SystemsTutorialRailHost;
}

function normalizeSystemsKind(kind: SystemsTutorialKindInput): CapytorioSystemsAutopilotTutorialKind {
  if (kind === 'logistics' || kind === 'logistics_network') return 'logistics_network';
  if (kind === 'rail' || kind === 'rail_network') return 'rail_network';
  return 'nuclear_power';
}

interface SystemsStepAction {
  phaseIndex: number;
  label: string;
  thought: string;
  targetGx: number;
  targetGz: number;
  kind:
    | 'place_machine'
    | 'configure_logistics'
    | 'deploy_bees'
    | 'place_rail'
    | 'place_stop'
    | 'place_signal'
    | 'seed_rail_chests'
    | 'spawn_and_schedule_train'
    | 'seed_nuclear_chests';
  build?: PlannedMachineBuild;
  railSeg?: PlannedRailSegment;
  stop?: PlannedTrainStop;
  signal?: PlannedRailSignal;
}

const PHASE_TITLES_BY_KIND: Record<CapytorioSystemsAutopilotTutorialKind, string[]> = {
  logistics_network: [
    'Power & Beeport Hub',
    'Logistic Chests & Requests',
    'Deploy Forager & Worker Bees',
    'Verify Automated Bee Delivery',
  ],
  rail_network: [
    '16-Direction Closed Rail Loop',
    'Train Stops & Rail Signals',
    'Powered Ore Stations & Refueling',
    'Couple Train & Automatic Schedule',
    'Verify Automatic Ore Shuttle',
  ],
  nuclear_power: [
    'Shoreline Water & Grid Tie-In',
    'Flush Twin 5x5 Reactors & Heat Bus',
    '500°C Heat Exchangers & Steam Turbines',
    'Uranium Fuel Wing & Spent-Cell Extraction',
    '500°C Warmup & Megawatt Output',
  ],
};

const PHASE_SUMMARIES_BY_KIND: Record<CapytorioSystemsAutopilotTutorialKind, string[]> = {
  logistics_network: [
    'Anchor a powered Substation + Solar grid and place a 4x4 Beeport on open dry terrain clear of ore patches.',
    'Place Passive Provider, Active Provider, Storage, Buffer, and Requester chests inside the 50x50 Beeport logistic zone.',
    'Deploy Forager Bees and Worker Bees into the powered Beeport.',
    'Confirm Forager Bees automatically carry requested Iron Plates from Provider to Requester chest.',
  ],
  rail_network: [
    'Lay a smooth one-way Factorio 2.1 Radius-13 oval loop on dry, cliff-free ground.',
    'Bind right-hand Ore Load and Ore Unload stops and split the loop into multi-block Rail Signal sections.',
    'Build powered loading, unloading, and refueling inserters aligned precisely to the parked Cargo Wagon.',
    'Couple a Locomotive + Cargo Wagon, load Coal, and engage a 2-stop automatic schedule.',
    'Confirm the automatic shuttle loads Iron Ore at Ore Load and unloads at Ore Unload.',
  ],
  nuclear_power: [
    'Place a shoreline Offshore Pump for 1200/s cooling Water and power the Nuclear plant substations.',
    'Align twin 5x5 Nuclear Reactors strictly flush for +100% neighbor bonus (160 MW thermal) and wire the Heat Pipe bus.',
    'Couple 500°C Heat Exchangers and Steam Turbines with segregated Water and Steam lines.',
    'Set up Uranium Processing, Uranium Fuel Cell assembly, fuel loaders, and spent-cell extractors.',
    'Warm the twin reactors past 500°C and verify > 5 MW live Steam Turbine output.',
  ],
};

function getRequiredTechsForKind(kind: CapytorioSystemsAutopilotTutorialKind): readonly string[] {
  if (kind === 'logistics_network') return LOGISTICS_TUTORIAL_REQUIRED_TECHS;
  if (kind === 'rail_network') return RAIL_TUTORIAL_REQUIRED_TECHS;
  return NUCLEAR_TUTORIAL_REQUIRED_TECHS;
}

function getTechGateTitleForKind(kind: CapytorioSystemsAutopilotTutorialKind): string {
  if (kind === 'logistics_network') return 'Beeport Logistics';
  if (kind === 'rail_network') return 'Automated Railways';
  return 'Nuclear Power';
}

function humanizeTriggerTarget(raw: string | undefined): string {
  if (!raw) return 'target';
  const clean = raw.replace(/[_-]+/g, ' ').trim();
  return clean.length > 0 ? clean.charAt(0).toUpperCase() + clean.slice(1) : 'target';
}

function formatTriggerRequirement(trigger: CapytorioResearchTrigger): string {
  const count = Math.max(1, Math.floor(trigger.count ?? 1));
  switch (trigger.type) {
    case 'mine-entity':
      return `Mine ${count} ${humanizeTriggerTarget(trigger.entity)}`;
    case 'craft-item':
      return `Craft ${count} ${humanizeTriggerTarget(trigger.item)}`;
    case 'build-entity':
      return count > 1
        ? `Build ${count} ${humanizeTriggerTarget(trigger.entity)}`
        : `Build ${humanizeTriggerTarget(trigger.entity)}`;
    case 'craft-fluid':
      return `Craft ${count} ${humanizeTriggerTarget(trigger.fluid)}`;
    case 'capture-spawner':
      return count > 1
        ? `Capture ${count} ${humanizeTriggerTarget(trigger.entity || 'spawner')}`
        : `Capture ${humanizeTriggerTarget(trigger.entity || 'spawner')}`;
    case 'send-item-to-orbit':
      return `Send ${count} ${humanizeTriggerTarget(trigger.item)} to orbit`;
    case 'create-space-platform':
      return 'Launch a Space platform starter pack';
    default:
      return `${humanizeTriggerTarget(trigger.type)} (${count})`;
  }
}

export class CapytorioSystemsTutorialRunner implements CapytorioAutopilotRunner {
  private readonly engine: CapytorioFactoryEngine;
  private readonly host: StarterTutorialHost;
  private readonly kind: CapytorioSystemsAutopilotTutorialKind;
  private readonly railHost?: SystemsTutorialRailHost;
  private readonly navigator: TutorialHeroNavigator;
  private readonly undoJournal: TutorialUndoJournal;

  private status: StarterTutorialStatus = 'idle';
  private speed: StarterTutorialSpeed = 1;
  private phaseIndex = 0;
  private actionIndex = 0;
  private actionCooldownSec = 0;
  private verifyElapsedSec = 0;
  private actionDetail = '';
  private actionThought = '';
  private blockedReason: string | null = null;
  private targetBeacon: StarterTutorialTargetBeacon | null = null;
  private machinesPlaced = 0;

  private awaitingTech = false;
  private autoQueuePrereqsActive = false;

  private actions: SystemsStepAction[] = [];
  private logisticsPlan: LogisticsTutorialPlan | null = null;
  private railPlan: RailTutorialPlan | null = null;
  private nuclearPlan: NuclearTutorialPlan | null = null;

  constructor(
    engine: CapytorioFactoryEngine,
    host: StarterTutorialHost,
    options: CapytorioSystemsTutorialRunnerOptions
  ) {
    this.engine = engine;
    this.host = host;
    this.kind = normalizeSystemsKind(options.kind);
    this.railHost = options.railHost;
    this.navigator = new TutorialHeroNavigator(engine, host);
    this.undoJournal = new TutorialUndoJournal(engine);
  }

  private getRailNetwork(): CapytorioRailNetworkHandle | null {
    return this.railHost?.getRailNetwork?.() ?? this.engine.railNetwork ?? null;
  }

  private getMissingRequiredTechs(): string[] {
    if (this.engine.freeBuildMode) return [];
    const reqs = getRequiredTechsForKind(this.kind);
    const missing: string[] = [];
    for (const techId of reqs) {
      if (!this.engine.unlockedTechs.has(techId)) {
        missing.push(techId);
      }
    }
    return missing;
  }

  private buildPrereqItems(): StarterTutorialSciencePrereqItem[] {
    const reqs = getRequiredTechsForKind(this.kind);
    const activeTechId = this.engine.getActiveTechId();
    return reqs.map((techId) => ({
      techId,
      label: TECH_BY_ID.get(techId)?.name ?? techId.replace(/_/g, ' '),
      unlocked: this.engine.freeBuildMode || this.engine.unlockedTechs.has(techId),
      active: activeTechId === techId,
    }));
  }

  private resolveNextPrereqResearch(targetTechIds: readonly string[]): {
    researchableTechId: string | null;
    triggerBlockedTechId: string | null;
  } {
    const visited = new Set<string>();
    let triggerBlockedTechId: string | null = null;

    const findResearchable = (techId: string): string | null => {
      if (visited.has(techId)) return null;
      visited.add(techId);
      if (this.engine.unlockedTechs.has(techId)) return null;
      const tech = TECH_BY_ID.get(techId);
      if (!tech) return null;

      let hasUnmetPrereq = false;
      for (const prereq of tech.prerequisites) {
        if (!this.engine.unlockedTechs.has(prereq)) {
          hasUnmetPrereq = true;
          const deeper = findResearchable(prereq);
          if (deeper) return deeper;
        }
      }

      // If any prerequisite remains unmet (e.g. blocked behind a trigger tech),
      // this tech cannot be queued in Labs until that trigger branch is unlocked.
      if (hasUnmetPrereq) {
        return null;
      }

      if (tech.researchTrigger) {
        if (!triggerBlockedTechId) {
          triggerBlockedTechId = techId;
        }
        return null;
      }

      return techId;
    };

    for (const t of targetTechIds) {
      const next = findResearchable(t);
      if (next) {
        return { researchableTechId: next, triggerBlockedTechId };
      }
    }
    return { researchableTechId: null, triggerBlockedTechId };
  }

  public queueSciencePrereqs(): boolean {
    const prevAutoQueue = this.autoQueuePrereqsActive;
    const prevDetail = this.actionDetail;
    const prevThought = this.actionThought;
    const prevActiveTech = this.engine.getActiveTechId();
    const prevQueueLen = this.engine.researchQueue.length;

    const emitIfChanged = (): void => {
      if (
        this.autoQueuePrereqsActive !== prevAutoQueue ||
        this.actionDetail !== prevDetail ||
        this.actionThought !== prevThought ||
        this.engine.getActiveTechId() !== prevActiveTech ||
        this.engine.researchQueue.length !== prevQueueLen
      ) {
        this.emitSnapshot();
      }
    };

    const missing = this.getMissingRequiredTechs();
    if (missing.length === 0) {
      this.autoQueuePrereqsActive = false;
      emitIfChanged();
      return false;
    }

    const { researchableTechId, triggerBlockedTechId } = this.resolveNextPrereqResearch(missing);
    if (!researchableTechId) {
      this.autoQueuePrereqsActive = false;
      if (triggerBlockedTechId) {
        const triggerTech = TECH_BY_ID.get(triggerBlockedTechId);
        const techName = triggerTech?.name ?? triggerBlockedTechId.replace(/_/g, ' ');
        const reqText = triggerTech?.researchTrigger
          ? formatTriggerRequirement(triggerTech.researchTrigger)
          : 'complete its gameplay trigger';
        this.actionDetail = `Unlock ${techName} via gameplay trigger (${reqText}) — labs cannot queue trigger technologies.`;
        this.actionThought = `${techName} unlocks automatically when you ${reqText.toLowerCase()} instead of researching in Labs.`;
      }
      emitIfChanged();
      return false;
    }

    if (this.engine.getActiveTechId() === researchableTechId) {
      this.autoQueuePrereqsActive = true;
      emitIfChanged();
      return true;
    }

    const res = this.engine.enqueueResearch(researchableTechId);
    if (res?.ok) {
      this.autoQueuePrereqsActive = true;
      emitIfChanged();
      return true;
    }

    this.autoQueuePrereqsActive = false;
    if (res?.reason) {
      const techName = TECH_BY_ID.get(researchableTechId)?.name ?? researchableTechId.replace(/_/g, ' ');
      this.actionDetail = `Cannot queue ${techName}: ${res.reason}.`;
    }
    emitIfChanged();
    return false;
  }

  public queueMilitaryPrereqs(): boolean {
    return this.queueSciencePrereqs();
  }

  public start(): StarterTutorialSnapshot {
    this.navigator.reset();
    this.undoJournal.reset();
    this.actions = [];
    this.logisticsPlan = null;
    this.railPlan = null;
    this.nuclearPlan = null;
    this.phaseIndex = 0;
    this.actionIndex = 0;
    this.actionCooldownSec = 0;
    this.verifyElapsedSec = 0;
    this.machinesPlaced = 0;
    this.blockedReason = null;
    this.targetBeacon = null;
    this.awaitingTech = false;
    this.autoQueuePrereqsActive = false;

    // 1. Rail tier check FIRST for rail_network so missing rail tier blocks cleanly with zero TypeError
    if (this.kind === 'rail_network' && !this.getRailNetwork()) {
      this.status = 'blocked';
      this.blockedReason =
        'Railway subsystem is not attached — enable Railways and retry the Trains & Rail tutorial.';
      this.actionDetail = this.blockedReason;
      this.actionThought =
        '16-direction rails, train stops, signals, and rolling stock run on the lazy Railways subsystem.';
      syncTutorialAutopilotEngineState(this.engine, false);
      const snap = this.getSnapshot();
      this.host.onSnapshotChanged?.(snap);
      return snap;
    }

    // 2. Strict Tech-Gate check BEFORE planning/building any locked structures
    const missingTechs = this.getMissingRequiredTechs();
    if (missingTechs.length > 0) {
      this.awaitingTech = true;
      this.status = 'running';
      const missingLabels = missingTechs
        .map((id) => TECH_BY_ID.get(id)?.name ?? id.replace(/_/g, ' '))
        .join(', ');
      this.actionDetail = `Research required technologies (${missingLabels}) or enable Free Build to begin.`;
      this.actionThought = `Unlocking ${missingLabels} keeps your survival tech progression authentic before Autopilot builds.`;
      syncTutorialAutopilotEngineState(this.engine, true);
      const snap = this.getSnapshot();
      this.host.onSnapshotChanged?.(snap);
      return snap;
    }

    // 3. Plan the target system
    const planned = this.buildPlanAndActions();
    if (!planned.ok) {
      this.status = 'blocked';
      this.blockedReason = planned.blockedReason;
      this.actionDetail = planned.blockedReason;
      this.actionThought =
        'Terrain constraints prevented a clean layout on this map; adjust World Gen or clear space and retry.';
      syncTutorialAutopilotEngineState(this.engine, false);
      const snap = this.getSnapshot();
      this.host.onSnapshotChanged?.(snap);
      return snap;
    }

    this.status = 'running';
    this.actionDetail =
      this.actions[0]?.label ?? PHASE_TITLES_BY_KIND[this.kind][0] ?? 'Preparing Systems Tutorial...';
    this.actionThought =
      this.actions[0]?.thought ?? PHASE_SUMMARIES_BY_KIND[this.kind][0] ?? '';
    syncTutorialAutopilotEngineState(this.engine, true);
    this.host.onPhaseAdvanced?.(0, PHASE_TITLES_BY_KIND[this.kind][0]);
    const snap = this.getSnapshot();
    this.host.onSnapshotChanged?.(snap);
    return snap;
  }

  private buildPlanAndActions(): { ok: true } | { ok: false; blockedReason: string } {
    this.actions = [];

    if (this.kind === 'logistics_network') {
      const plan = planCapytorioLogisticsTutorial(this.engine);
      if (!plan.ok) return plan;
      this.logisticsPlan = plan;

      for (const b of plan.powerBuilds) {
        this.actions.push({
          phaseIndex: 0,
          label: `Place ${b.label}`,
          thought: 'Beeports require steady electric power to charge and dispatch Forager & Worker Bees.',
          targetGx: b.gx,
          targetGz: b.gz,
          kind: 'place_machine',
          build: b,
        });
      }
      for (const b of plan.beeportBuilds) {
        this.actions.push({
          phaseIndex: 0,
          label: `Place ${b.label}`,
          thought: 'A 4x4 Beeport projects a 50x50 logistic zone and a 110x110 construction zone.',
          targetGx: b.gx,
          targetGz: b.gz,
          kind: 'place_machine',
          build: b,
        });
      }
      for (const b of plan.chestBuilds) {
        this.actions.push({
          phaseIndex: 1,
          label: `Place ${b.label}`,
          thought: 'All logistic chests inside the 50x50 Beeport zone link automatically without belts.',
          targetGx: b.gx,
          targetGz: b.gz,
          kind: 'place_machine',
          build: b,
        });
      }
      this.actions.push({
        phaseIndex: 1,
        label: 'Configure Logistic Requests & Stock Provider Chests',
        thought: 'Requester and Buffer chests pull requested items from Passive & Active Provider chests automatically.',
        targetGx: plan.requesterPos.gx,
        targetGz: plan.requesterPos.gz,
        kind: 'configure_logistics',
      });
      this.actions.push({
        phaseIndex: 2,
        label: 'Deploy Forager Bees & Worker Bees into Beeport',
        thought: 'Forager Bees handle chest-to-chest logistics while Worker Bees construct ghosts and repair structures.',
        targetGx: plan.beeportPos.gx,
        targetGz: plan.beeportPos.gz,
        kind: 'deploy_bees',
      });
      return { ok: true };
    }

    if (this.kind === 'rail_network') {
      const plan = planCapytorioRailTutorial(this.engine, this.getRailNetwork());
      if (!plan.ok) return plan;
      this.railPlan = plan;

      for (const seg of plan.segments) {
        this.actions.push({
          phaseIndex: 0,
          label:
            seg.kind === 'straight'
              ? `Lay Straight Rail (${seg.gx}, ${seg.gz})`
              : `Lay 16-Dir Curve Rail (${seg.gx}, ${seg.gz})`,
          thought: 'Radius-13 curves and strict port parity create a smooth one-way closed loop with zero dead-ends.',
          targetGx: seg.gx,
          targetGz: seg.gz,
          kind: 'place_rail',
          railSeg: seg,
        });
      }
      for (const stop of plan.stops) {
        this.actions.push({
          phaseIndex: 1,
          label: `Place Train Stop "${stop.name}"`,
          thought: 'Train stops always bind on the right-hand side of straight cardinal track in the direction of travel.',
          targetGx: stop.gx,
          targetGz: stop.gz,
          kind: 'place_stop',
          stop,
        });
      }
      for (const sig of plan.signals) {
        this.actions.push({
          phaseIndex: 1,
          label: `Place ${sig.label}`,
          thought: 'Two or more Rail Signals partition the closed loop into independent blocks so trains never collide.',
          targetGx: sig.gx,
          targetGz: sig.gz,
          kind: 'place_signal',
          signal: sig,
        });
      }
      for (const b of plan.stationBuilds) {
        this.actions.push({
          phaseIndex: 2,
          label: `Place ${b.label}`,
          thought: 'Station inserters align 7 tiles behind the Locomotive stop to reach the parked Cargo Wagon directly.',
          targetGx: b.gx,
          targetGz: b.gz,
          kind: 'place_machine',
          build: b,
        });
      }
      this.actions.push({
        phaseIndex: 2,
        label: 'Stock Ore Load & Locomotive Fuel Chests',
        thought: 'Stocking Ore Load and Coal refueling chests lets the shuttle run continuously right away.',
        targetGx: plan.locomotiveSpawn.gx,
        targetGz: plan.locomotiveSpawn.gz,
        kind: 'seed_rail_chests',
      });
      this.actions.push({
        phaseIndex: 3,
        label: 'Couple Locomotive + Cargo Wagon & Enable Automatic Schedule',
        thought: 'Placing a Cargo Wagon 6 tiles behind a Locomotive couples them automatically for scheduled runs.',
        targetGx: plan.locomotiveSpawn.gx,
        targetGz: plan.locomotiveSpawn.gz,
        kind: 'spawn_and_schedule_train',
      });
      return { ok: true };
    }

    // nuclear_power
    const plan = planCapytorioNuclearTutorial(this.engine);
    if (!plan.ok) return plan;
    this.nuclearPlan = plan;

    for (const b of plan.shorelineBuilds) {
      this.actions.push({
        phaseIndex: 0,
        label: `Place ${b.label}`,
        thought: 'A single Offshore Pump supplies 1200/s cooling Water — enough for an entire Nuclear complex.',
        targetGx: b.gx,
        targetGz: b.gz,
        kind: 'place_machine',
        build: b,
      });
    }
    for (const b of plan.powerBuilds) {
      this.actions.push({
        phaseIndex: 0,
        label: `Place ${b.label}`,
        thought: 'Substations link the Steam Turbines, fuel inserters, Centrifuge, and Main Grid cleanly.',
        targetGx: b.gx,
        targetGz: b.gz,
        kind: 'place_machine',
        build: b,
      });
    }
    for (const b of plan.reactorBuilds) {
      this.actions.push({
        phaseIndex: 1,
        label: `Place ${b.label}`,
        thought: 'Two 5x5 Nuclear Reactors placed strictly flush earn +100% neighbor bonus (80 MW thermal each = 160 MW).',
        targetGx: b.gx,
        targetGz: b.gz,
        kind: 'place_machine',
        build: b,
      });
    }
    for (const b of plan.heatPipeBuilds) {
      this.actions.push({
        phaseIndex: 1,
        label: `Place ${b.label}`,
        thought: 'Heat Pipes tap the reactor corner and center heat ports (offsets 0, 2, 4) to conduct 500°C+ heat.',
        targetGx: b.gx,
        targetGz: b.gz,
        kind: 'place_machine',
        build: b,
      });
    }
    for (const b of plan.steamAndWaterBuilds) {
      this.actions.push({
        phaseIndex: 2,
        label: `Place ${b.label}`,
        thought: 'Heat Exchangers boil 15°C Water into 500°C Steam directly into flush-coupled Steam Turbines (5.82 MW each).',
        targetGx: b.gx,
        targetGz: b.gz,
        kind: 'place_machine',
        build: b,
      });
    }
    for (const b of plan.fuelWingBuilds) {
      this.actions.push({
        phaseIndex: 3,
        label: `Place ${b.label}`,
        thought: 'Dedicated spent-cell extraction prevents reactors from stalling Full at 50 Depleted Uranium Fuel Cells.',
        targetGx: b.gx,
        targetGz: b.gz,
        kind: 'place_machine',
        build: b,
      });
    }
    this.actions.push({
      phaseIndex: 3,
      label: 'Supply Uranium Fuel Cells & Processing Ore',
      thought: 'Loading fresh Uranium Fuel Cells ignites both flush reactors simultaneously for the +100% neighbor bonus.',
      targetGx: plan.reactorPositions[0].gx,
      targetGz: plan.reactorPositions[0].gz,
      kind: 'seed_nuclear_chests',
    });
    return { ok: true };
  }

  public tick(dtSeconds: number): StarterTutorialSnapshot {
    if (this.status !== 'running') {
      return this.getSnapshot();
    }
    const safeDt = Number.isFinite(dtSeconds) && dtSeconds > 0 ? Math.min(dtSeconds, 0.25) : 0.05;

    // 1. Tech gate check: hold safely with ZERO illegal placements until techs unlock or freeBuildMode enabled
    if (this.awaitingTech) {
      const missing = this.getMissingRequiredTechs();
      if (missing.length > 0) {
        if (this.autoQueuePrereqsActive && !this.engine.getActiveTechId()) {
          this.queueSciencePrereqs();
        }
        return this.getSnapshot();
      }
      // Techs unlocked! Transition into planning & execution cleanly
      this.awaitingTech = false;
      this.autoQueuePrereqsActive = false;
      const planned = this.buildPlanAndActions();
      if (!planned.ok) {
        this.status = 'blocked';
        this.blockedReason = planned.blockedReason;
        this.actionDetail = planned.blockedReason;
        syncTutorialAutopilotEngineState(this.engine, false);
        this.emitSnapshot();
        return this.getSnapshot();
      }
      this.host.onPhaseAdvanced?.(0, PHASE_TITLES_BY_KIND[this.kind][0]);
      this.emitSnapshot();
    }

    // 2. Execute queued construction / setup actions with hero navigation & speed pacing
    if (this.actionIndex < this.actions.length) {
      this.actionCooldownSec = Math.max(0, this.actionCooldownSec - computeTutorialActionCooldownDt(safeDt, this.speed));
      if (this.actionCooldownSec > 0) {
        return this.getSnapshot();
      }

      const maxBatch = this.speed >= 4 ? 6 : this.speed >= 2 ? 2 : 1;
      for (let b = 0; b < maxBatch && this.actionIndex < this.actions.length; b++) {
        const act = this.actions[this.actionIndex];
        if (act.phaseIndex !== this.phaseIndex) {
          this.phaseIndex = act.phaseIndex;
          this.host.onPhaseAdvanced?.(
            this.phaseIndex,
            PHASE_TITLES_BY_KIND[this.kind][this.phaseIndex] ?? ''
          );
        }
        this.targetBeacon = { gx: act.targetGx, gz: act.targetGz, kind: 'build' };
        this.actionDetail = act.label;
        this.actionThought = act.thought;

        // Walk hero within build range (fast-paths immediately at 4x or when nearby)
        if (this.speed < 4) {
          const near = this.navigator.ensureHeroNear(act.targetGx, act.targetGz, 10, undefined);
          if (!near) {
            this.emitSnapshot();
            return this.getSnapshot();
          }
        }

        const stepOk = this.executeAction(act);
        if (!stepOk) {
          this.emitSnapshot();
          return this.getSnapshot();
        }

        this.actionIndex++;
        if (this.speed < 4) {
          this.actionCooldownSec = 0.06;
          break;
        }
      }

      if (this.actionIndex >= this.actions.length) {
        const verifyPhaseIdx = PHASE_TITLES_BY_KIND[this.kind].length - 1;
        this.phaseIndex = verifyPhaseIdx;
        this.host.onPhaseAdvanced?.(verifyPhaseIdx, PHASE_TITLES_BY_KIND[this.kind][verifyPhaseIdx]);
      }
      this.emitSnapshot();
      return this.getSnapshot();
    }

    // 3. Final live verification phase
    this.verifyElapsedSec += safeDt;
    const verified = this.checkVerificationComplete();
    if (verified.complete) {
      this.status = 'completed';
      this.targetBeacon = null;
      this.navigator.reset();
      this.actionDetail = verified.detail;
      this.actionThought = verified.thought;
      syncTutorialAutopilotEngineState(this.engine, false);
      const snap = this.getSnapshot();
      this.host.onSnapshotChanged?.(snap);
      this.host.onCompleted?.(snap);
      return snap;
    }

    this.actionDetail = verified.detail;
    this.actionThought = verified.thought;
    this.emitSnapshot();
    return this.getSnapshot();
  }

  private executeAction(act: SystemsStepAction): boolean {
    const stepIdx = this.actionIndex;
    const phaseIdx = act.phaseIndex;

    if (act.kind === 'place_machine' && act.build) {
      const b = act.build;
      const existing = this.engine.getMachineAt(b.gx, b.gz);
      if (existing && (existing.variantItemId === b.toolId || existing.type === b.machineType)) {
        if (b.recipeId && existing.recipeId !== b.recipeId) {
          withTutorialFreeBuild(this.engine, () => {
            this.engine.setAssemblerRecipeAt(existing.gx, existing.gz, b.recipeId!);
          });
        }
        return true;
      }

      this.undoJournal.beginActionBatch();
      const placed = placePlannedMachineOnEngine(this.engine, b, this.host);
      this.undoJournal.commitCompletedStep(phaseIdx, stepIdx, act.label);
      if (placed.ok) {
        this.machinesPlaced++;
      }
      return true;
    }

    if (act.kind === 'configure_logistics' && this.logisticsPlan) {
      for (const setup of this.logisticsPlan.chestSetups) {
        const chest = this.engine.getMachineAt(setup.gx, setup.gz);
        if (!chest) continue;
        if (setup.requests && setup.requests.length > 0) {
          this.engine.setLogisticChestConfigAt(setup.gx, setup.gz, {
            requests: setup.requests.map((r) => ({ item: r.item, count: r.count })),
            ...(setup.requestFromBuffers ? { requestFromBuffers: true } : {}),
          });
        }
        if (setup.stock) {
          for (const [itemId, minQty] of Object.entries(setup.stock) as Array<[CapytorioItemId, number]>) {
            const cur = Math.floor(chest.outputBuffer[itemId] ?? 0);
            if (cur < minQty) {
              chest.outputBuffer[itemId] = minQty;
            }
          }
        }
      }
      return true;
    }

    if (act.kind === 'deploy_bees' && this.logisticsPlan) {
      const bp = this.engine.getMachineAt(this.logisticsPlan.beeportPos.gx, this.logisticsPlan.beeportPos.gz);
      if (bp && bp.variantItemId === 'beeport') {
        const snap = this.engine.botNetwork.getSnapshot(this.engine.getMachineListReadonly());
        const totalForagers =
          Math.floor(bp.inputBuffer.forager_bee ?? 0) +
          Math.floor(bp.outputBuffer.forager_bee ?? 0) +
          snap.activeLogisticBots;
        const totalWorkers =
          Math.floor(bp.inputBuffer.worker_bee ?? 0) +
          Math.floor(bp.outputBuffer.worker_bee ?? 0) +
          snap.activeConstructionBots;
        withTutorialFreeBuild(this.engine, () => {
          if (totalForagers < LOGISTICS_TUTORIAL_TARGET_FORAGER_BEES) {
            this.engine.depositPocketItemToChest(
              bp.gx,
              bp.gz,
              'forager_bee',
              LOGISTICS_TUTORIAL_TARGET_FORAGER_BEES - totalForagers
            );
          }
          if (totalWorkers < LOGISTICS_TUTORIAL_TARGET_WORKER_BEES) {
            this.engine.depositPocketItemToChest(
              bp.gx,
              bp.gz,
              'worker_bee',
              LOGISTICS_TUTORIAL_TARGET_WORKER_BEES - totalWorkers
            );
          }
        });
      }
      return true;
    }

    if (act.kind === 'place_rail' && act.railSeg) {
      const rn = this.getRailNetwork();
      if (!rn) {
        this.status = 'blocked';
        this.blockedReason = 'Railway subsystem became unavailable while building track.';
        return false;
      }
      const s = act.railSeg;
      this.undoJournal.beginActionBatch();
      const placed = rn.placeRail(s.gx, s.gz, s.dir16, s.elevated, s.kind, s.curveEndDir16);
      this.undoJournal.commitCompletedStep(phaseIdx, stepIdx, act.label);
      if (placed) {
        this.machinesPlaced++;
      }
      return true;
    }

    if (act.kind === 'place_stop' && act.stop) {
      const rn = this.getRailNetwork();
      if (!rn) return false;
      const existing = rn.getAllTrainStops().find((st) => st.name === act.stop!.name);
      if (!existing) {
        rn.placeTrainStop(act.stop.gx, act.stop.gz, act.stop.dir16, act.stop.name);
        this.machinesPlaced++;
      }
      return true;
    }

    if (act.kind === 'place_signal' && act.signal) {
      const rn = this.getRailNetwork();
      if (!rn) return false;
      const sig = act.signal;
      const snap = rn.snapSignalPlacement(sig.gx, sig.gz, sig.preferredDir16, sig.elevated);
      if (snap) {
        rn.placeSignal(snap.gx, snap.gz, snap.dir16, sig.elevated, sig.isChain);
        this.machinesPlaced++;
      } else {
        rn.placeSignal(sig.gx, sig.gz, sig.preferredDir16, sig.elevated, sig.isChain);
        this.machinesPlaced++;
      }
      return true;
    }

    if (act.kind === 'seed_rail_chests' && this.railPlan) {
      for (const seed of this.railPlan.chestSeeds) {
        const chest = this.engine.getMachineAt(seed.gx, seed.gz);
        if (!chest) continue;
        const cur = Math.floor(chest.outputBuffer[seed.item] ?? 0);
        if (cur < seed.count) {
          chest.outputBuffer[seed.item] = seed.count;
        }
      }
      return true;
    }

    if (act.kind === 'spawn_and_schedule_train' && this.railPlan) {
      const rn = this.getRailNetwork();
      if (!rn) return false;
      // Idempotency: adopt existing coupled locomotive + cargo_wagon train without spawning duplicates
      let train: CapytorioTrainState | null =
        rn
          .getAllTrains()
          .find(
            (t) =>
              t.cars.some((c) => c.kind === 'locomotive') &&
              t.cars.some((c) => c.kind === 'cargo_wagon')
          ) ?? null;

      if (!train) {
        const spawnedLoco = rn.placeRollingStock(
          'locomotive',
          this.railPlan.locomotiveSpawn.gx,
          this.railPlan.locomotiveSpawn.gz,
          false
        );
        const coupled = rn.placeRollingStock(
          'cargo_wagon',
          this.railPlan.wagonSpawn.gx,
          this.railPlan.wagonSpawn.gz,
          false
        );
        train = coupled ?? spawnedLoco ?? rn.getAllTrains()[0] ?? null;
      }

      if (!train) {
        this.status = 'blocked';
        this.blockedReason = 'Unable to couple Locomotive and Cargo Wagon onto the rail loop.';
        return false;
      }

      const locoCar = train.cars.find((c) => c.kind === 'locomotive');
      if (locoCar) {
        const currentCoal = locoCar.fuelInventory?.coal ?? 0;
        if (currentCoal < 25) {
          rn.insertFuelIntoLocomotive(train.id, locoCar.id, 'coal', 50 - currentCoal);
        }
      }
      rn.updateTrainSchedule(train.id, this.railPlan.schedule);
      rn.setTrainMode(train.id, 'automatic');
      return true;
    }

    if (act.kind === 'seed_nuclear_chests' && this.nuclearPlan) {
      for (const seed of this.nuclearPlan.chestSeeds) {
        const chest = this.engine.getMachineAt(seed.gx, seed.gz);
        if (!chest) continue;
        for (const [itemId, minQty] of Object.entries(seed.items) as Array<[CapytorioItemId, number]>) {
          const cur = Math.floor(chest.outputBuffer[itemId] ?? 0);
          if (cur < minQty) {
            chest.outputBuffer[itemId] = minQty;
          }
        }
      }
      // Also prime 1 initial Uranium Fuel Cell directly into each flush reactor if cold & unfueled
      // so both reactors ignite on the exact same tick for synchronous +100% neighbor bonus warmup
      for (const rPos of this.nuclearPlan.reactorPositions) {
        const r = this.engine.getMachineAt(rPos.gx, rPos.gz);
        if (r && r.variantItemId === 'nuclear_reactor') {
          const hasFuel = (r.inputBuffer.uranium_fuel_cell ?? 0) > 0 || (r.fuelTimer ?? 0) > 0;
          if (!hasFuel) {
            r.inputBuffer.uranium_fuel_cell = 2;
          }
        }
      }
      return true;
    }

    return true;
  }

  private checkVerificationComplete(): { complete: boolean; detail: string; thought: string } {
    if (this.kind === 'logistics_network' && this.logisticsPlan) {
      const bp = this.engine.getMachineAt(this.logisticsPlan.beeportPos.gx, this.logisticsPlan.beeportPos.gz);
      const req = this.engine.getMachineAt(this.logisticsPlan.requesterPos.gx, this.logisticsPlan.requesterPos.gz);
      const delivered = Math.floor(req?.outputBuffer[LOGISTICS_TUTORIAL_REQUEST_ITEM] ?? 0);
      const powerOk = (bp?.powerSatisfaction01 ?? 0) >= 0.8;
      if (powerOk && delivered > 0) {
        return {
          complete: true,
          detail: `Beeport Logistics Online — ${delivered} Iron Plates delivered automatically by Forager Bees!`,
          thought: 'Your Beeport hub is powered and Forager/Worker Bees will keep servicing requests automatically.',
        };
      }
      return {
        complete: false,
        detail: `Waiting for Forager Bees to deliver Iron Plates to Requester Chest (${delivered} delivered)...`,
        thought: 'Forager Bees fly from Passive Provider to Requester chests at 10.5 tiles/s inside the 50x50 zone.',
      };
    }

    if (this.kind === 'rail_network' && this.railPlan) {
      const rn = this.getRailNetwork();
      const unloadedOre = this.countRailUnloadedOre();
      const blocks = this.countDistinctRailBlocks(rn);
      const autoTrain = rn
        ?.getAllTrains()
        .find((t) => t.mode === 'automatic' && t.cars.length >= 2);
      if (autoTrain && blocks >= 2 && unloadedOre > 0) {
        return {
          complete: true,
          detail: `Trains & Rail Online — Automatic shuttle delivered ${unloadedOre} Iron Ore across ${blocks} signal blocks!`,
          thought: 'Your one-way 16-direction oval loop, multi-block signals, and 2-stop schedule are running autonomously.',
        };
      }
      const trainState = autoTrain?.state ?? 'starting';
      return {
        complete: false,
        detail: `Automatic ore train running (${trainState}, ${unloadedOre} ore unloaded at Ore Unload)...`,
        thought: 'The Locomotive loads Iron Ore at Ore Load, loops around the Radius-13 turn, and unloads at Ore Unload.',
      };
    }

    if (this.kind === 'nuclear_power' && this.nuclearPlan) {
      const telemetry = this.collectNuclearMetrics();
      if (
        telemetry.reactorCount >= 2 &&
        telemetry.maxNeighborBonus >= 1 &&
        telemetry.minExchangerTempC >= 500 &&
        telemetry.connectedTurbines >= 1 &&
        telemetry.turbinePowerMw > 5.0
      ) {
        return {
          complete: true,
          detail: `Nuclear Power Online — Twin flush reactors (+${Math.round(telemetry.maxNeighborBonus * 100)}% bonus) generating ${telemetry.turbinePowerMw.toFixed(1)} MW @ 500°C!`,
          thought: 'Both flush 5x5 reactors share a +100% neighbor bonus (160 MW thermal) with automatic spent-cell extraction.',
        };
      }
      return {
        complete: false,
        detail: `Warming twin reactors (${Math.round(telemetry.reactorTempC)}°C / 500°C, bonus +${Math.round(telemetry.maxNeighborBonus * 100)}%, ${telemetry.turbinePowerMw.toFixed(1)} MW)...`,
        thought: 'Heat Exchangers begin boiling 500°C Steam once the thermal bus reaches 500°C.',
      };
    }

    return { complete: true, detail: 'Systems Tutorial Complete!', thought: '' };
  }

  private countRailUnloadedOre(): number {
    if (!this.railPlan) return 0;
    let total = 0;
    for (const c of this.railPlan.unloadChestCoords) {
      const m = this.engine.getMachineAt(c.gx, c.gz);
      if (m) {
        total += Math.floor(m.outputBuffer[RAIL_TUTORIAL_ORE_ITEM] ?? 0);
      }
    }
    return total;
  }

  private countDistinctRailBlocks(rn: CapytorioRailNetworkHandle | null): number {
    if (!rn) return 0;
    const blockIds = new Set<number>();
    for (const seg of rn.getAllSegments()) {
      if (typeof seg.blockId === 'number' && Number.isFinite(seg.blockId)) {
        blockIds.add(seg.blockId);
      }
    }
    return blockIds.size;
  }

  private collectNuclearMetrics(): {
    reactorCount: number;
    maxNeighborBonus: number;
    reactorTempC: number;
    minExchangerTempC: number;
    connectedTurbines: number;
    turbinePowerMw: number;
  } {
    let reactorCount = 0;
    let maxNeighborBonus = 0;
    let maxReactorTempC = 15;
    let minExchangerTempC = Infinity;
    let connectedTurbines = 0;
    let turbinePowerMw = 0;

    const machines = this.engine.getMachineListReadonly();
    for (const m of machines) {
      if (m.variantItemId === 'nuclear_reactor') {
        reactorCount++;
        const bonus = this.engine.heatNetwork.getMachineNeighborBonus(m.id);
        if (bonus > maxNeighborBonus) maxNeighborBonus = bonus;
        const temp = this.engine.heatNetwork.getMachineTemperatureC(m.id);
        if (temp > maxReactorTempC) maxReactorTempC = temp;
      } else if (m.variantItemId === 'heat_exchanger') {
        const temp = this.engine.heatNetwork.getMachineTemperatureC(m.id);
        if (temp < minExchangerTempC) minExchangerTempC = temp;
      } else if (m.variantItemId === 'steam_turbine') {
        if (m.hasSteamConnection) {
          connectedTurbines++;
          turbinePowerMw += m.steamSupplyMw ?? 0;
        }
      }
    }
    if (!Number.isFinite(minExchangerTempC)) minExchangerTempC = 15;
    return {
      reactorCount,
      maxNeighborBonus,
      reactorTempC: maxReactorTempC,
      minExchangerTempC,
      connectedTurbines,
      turbinePowerMw,
    };
  }

  private buildSystemsTelemetry(): StarterTutorialSystemsTelemetry {
    const base: StarterTutorialSystemsTelemetry = {
      kind: this.kind,
      awaitingTech: this.awaitingTech,
      techGateTitle: getTechGateTitleForKind(this.kind),
      autoQueuePrereqsActive: this.autoQueuePrereqsActive,
      pendingPrereqs: this.awaitingTech ? this.buildPrereqItems() : undefined,
    };

    if (this.kind === 'logistics_network') {
      const botSnap = this.engine.botNetwork.getSnapshot(this.engine.getMachineListReadonly());
      const req = this.logisticsPlan
        ? this.engine.getMachineAt(this.logisticsPlan.requesterPos.gx, this.logisticsPlan.requesterPos.gz)
        : null;
      return {
        ...base,
        beeportCount: botSnap.beeportCount,
        foragerBees: botSnap.availableLogisticBots + botSnap.activeLogisticBots,
        workerBees: botSnap.availableConstructionBots + botSnap.activeConstructionBots,
        deliveredItems: Math.floor(req?.outputBuffer[LOGISTICS_TUTORIAL_REQUEST_ITEM] ?? 0),
      };
    }

    if (this.kind === 'rail_network') {
      const rn = this.getRailNetwork();
      return {
        ...base,
        railSegmentCount: rn ? rn.getAllSegments().length : 0,
        signalBlockCount: this.countDistinctRailBlocks(rn),
        trainCount: rn ? rn.getAllTrains().length : 0,
        unloadedOre: this.countRailUnloadedOre(),
      };
    }

    const nuc = this.collectNuclearMetrics();
    return {
      ...base,
      reactorCount: nuc.reactorCount,
      maxNeighborBonus: nuc.maxNeighborBonus,
      reactorTempC: nuc.reactorTempC,
      turbinePowerMw: nuc.turbinePowerMw,
    };
  }

  public pause(): void {
    if (this.status === 'running') {
      this.status = 'paused';
      this.navigator.reset();
      syncTutorialAutopilotEngineState(this.engine, false);
      this.emitSnapshot();
    }
  }

  public pauseByManualInput(): void {
    if (this.status === 'running' || this.status === 'paused_by_distance') {
      this.status = 'paused_by_input';
      this.navigator.reset();
      syncTutorialAutopilotEngineState(this.engine, false);
      this.emitSnapshot();
    }
  }

  public pauseByDistance(): void {
    if (this.status === 'running') {
      this.status = 'paused_by_distance';
      this.navigator.reset();
      this.emitSnapshot();
    }
  }

  public resume(): void {
    if (
      this.status === 'paused' ||
      this.status === 'paused_by_input' ||
      this.status === 'paused_by_distance'
    ) {
      this.status = 'running';
      this.actionCooldownSec = 0;
      syncTutorialAutopilotEngineState(this.engine, true);
      this.emitSnapshot();
    }
  }

  public setSpeed(speed: StarterTutorialSpeed): void {
    this.speed = speed;
    this.emitSnapshot();
  }

  public stop(): void {
    this.status = 'idle';
    this.targetBeacon = null;
    this.navigator.reset();
    this.awaitingTech = false;
    this.autoQueuePrereqsActive = false;
    syncTutorialAutopilotEngineState(this.engine, false);
    this.emitSnapshot();
  }

  public takeOver(): void {
    this.stop();
  }

  public isActive(): boolean {
    return this.status !== 'idle' && this.status !== 'completed';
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
    return this.targetBeacon;
  }

  public getWalkTarget(): StarterTutorialWalkTarget | null {
    return this.navigator.getWalkTarget(this.status === 'running');
  }

  public canUndoStep(): boolean {
    return this.undoJournal.canUndoStep();
  }

  public getNextUndoStepLabel(): string | null {
    return this.undoJournal.getNextUndoStepLabel(this.actions[this.actionIndex]?.label ?? null);
  }

  public undoLastStep(): { ok: boolean; label: string; changedCount: number } {
    const res = this.undoJournal.undoLastStep(
      this.phaseIndex,
      this.actionIndex,
      this.actions[this.actionIndex]?.label ?? null
    );
    if (res.ok) {
      this.phaseIndex = res.restorePhaseIndex;
      this.actionIndex = Math.max(0, Math.min(this.actions.length, res.restoreActionIndex));
      if (this.status === 'completed') {
        this.status = 'paused';
      }
      this.actionDetail = `Undid ${res.label} — press Resume to rebuild or Take Over.`;
      this.emitSnapshot();
    }
    return { ok: res.ok, label: res.label, changedCount: res.changedCount };
  }

  private emitSnapshot(): void {
    this.host.onSnapshotChanged?.(this.getSnapshot());
  }

  public getSnapshot(): StarterTutorialSnapshot {
    const titles = PHASE_TITLES_BY_KIND[this.kind];
    const summaries = PHASE_SUMMARIES_BY_KIND[this.kind];
    const clampedPhase = Math.max(0, Math.min(titles.length - 1, this.phaseIndex));
    const totalSteps = Math.max(1, this.actions.length + 1);
    const progress01 =
      this.status === 'completed'
        ? 1
        : this.awaitingTech
          ? 0.02
          : Math.max(0, Math.min(0.96, this.actionIndex / totalSteps));

    return {
      tutorialId: this.kind,
      status: this.status,
      speed: this.speed,
      phaseIndex: clampedPhase,
      phaseCount: titles.length,
      phaseTitle: titles[clampedPhase] ?? titles[0],
      phaseSummary: summaries[clampedPhase] ?? summaries[0],
      phaseTitles: [...titles],
      actionDetail: this.actionDetail,
      actionThought: this.actionThought,
      progress01,
      targetBeacon: this.targetBeacon,
      machinesCrafted: 0,
      machinesFromUfo: 0,
      machinesPlaced: this.machinesPlaced,
      oreHandMined: 0,
      production: {
        ironGear: 0,
        transportBelt: 0,
        inserter: 0,
        stoneBrick: 0,
      },
      coalPower: null,
      science: null,
      systems: this.buildSystemsTelemetry(),
      blockedReason: this.blockedReason,
      canUndoStep: this.canUndoStep(),
      nextUndoStepLabel: this.getNextUndoStepLabel(),
    };
  }
}

export function getSystemsTutorialMachinesByVariant(
  engine: CapytorioFactoryEngine,
  variantItemId: CapytorioItemId
): CapytorioMachine[] {
  const out: CapytorioMachine[] = [];
  for (const m of engine.getMachineListReadonly()) {
    if (m.variantItemId === variantItemId) out.push(m);
  }
  return out;
}
