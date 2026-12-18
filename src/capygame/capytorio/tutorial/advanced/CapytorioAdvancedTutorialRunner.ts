// Wave C Advanced Mastery & Tooling Autopilot Runner
// Pure DAG leaf in `feature-capytorio-tutorial-advanced` (ZERO runtime imports from `three`,
// `rail/`, `space/`, `dogs/`, or `planets/`).

import type { CapytorioItemId } from '../../core/CapytorioData';
import type { CapytorioFactoryEngine } from '../../sim/CapytorioFactoryEngine';
import {
  withTutorialFreeBuild,
  type GridCoord,
  type PlannedMachineBuild,
} from '../CapytorioTutorialSpatialCore';
import {
  clearTreesForFootprint,
  placePlannedMachineOnEngine,
  type CapytorioAdvancedAutopilotTutorialKind,
  type CapytorioAutopilotRunner,
  type StarterTutorialAdvancedTelemetry,
  type StarterTutorialHost,
  type StarterTutorialSnapshot,
  type StarterTutorialSpeed,
  type StarterTutorialStatus,
  type StarterTutorialTargetBeacon,
  type StarterTutorialWalkTarget,
  type SystemsTutorialRailHost,
} from '../CapytorioTutorialRunnerCore';
import {
  buildAdvancedRailPlan,
  buildBlueprintsPlanningPlan,
  buildCircuitsLabPlan,
  buildDefenseVehiclesPlan,
  buildQualityBeaconsPlan,
  type AdvancedRailPlan,
  type BlueprintsPlanningPlan,
  type CircuitsLabPlan,
  type DefenseVehiclesPlan,
  type QualityBeaconsPlan,
} from './CapytorioAdvancedTutorialPlanners';

interface AdvancedTutorialStepAction {
  kind: 'place_machine' | 'custom';
  phaseIndex: number;
  label: string;
  thought: string;
  gx: number;
  gz: number;
  build?: PlannedMachineBuild;
  customTag?: string;
}

const PHASE_TITLES_BY_KIND: Record<CapytorioAdvancedAutopilotTutorialKind, readonly string[]> = {
  circuits_lab: [
    'Energize Lab & Power Switch',
    'Fluid Cracking Valve & Combinators',
    'Reactor Fuel Saver & Circuit Wiring',
    'Verify Live Circuit Logic',
  ],
  defense_vehicles: [
    'Fortified Walls, Gates & Land Mines',
    'Full Turret Battery & Surge Power',
    'Motor Pool: Car, Tank & Capytron',
    'Verify Fortified Defense & Vehicles',
  ],
  quality_beacons: [
    'Power Core & Quality Upcycling Loop',
    '2.0 Beacons & Speed Diminishing Returns',
    'Install Quality & Speed Modules',
    'Verify Live Upcycling & Beacons',
  ],
  advanced_rail: [
    'Ground Fluid Track & Elevated Overpass',
    'Fluid Pumps, Signals & Train Stops',
    'Couple Fluid Shuttle, Group & Interrupt',
    'Verify Automated Fluid Shuttle & Overpass',
  ],
  blueprints_planning: [
    'Refined Concrete Plaza & Cliff Prep',
    'Build Starter Gear Stamp',
    'Blueprint Copy/Paste & Upgrade Planner',
    'Verify Blueprint Twin & Upgraded Belts',
  ],
};

const PHASE_SUMMARIES_BY_KIND: Record<CapytorioAdvancedAutopilotTutorialKind, readonly string[]> = {
  circuits_lab: [
    'Energize the Circuits Lab and stage an Accumulator-controlled Power Switch breaker.',
    'Place a Fluid Tank/Pump cracking valve plus Constant, Arithmetic, Decider 2.0, and Selector combinators with RGB Lamp, Display Panel, and Speaker.',
    'Stage a Nuclear Reactor temperature fuel-saver and wire every red and green circuit signal cleanly.',
    'Inspect live combinators, display readouts, and circuit-gated valves across the showcase bay.',
  ],
  defense_vehicles: [
    'Build an auto-tiling Stone Wall perimeter with automatic Gates and armed Land Mines.',
    'Deploy Gun, Laser, Flamethrower, Tesla, and Artillery turrets backed by surge Accumulators.',
    'Park a drivable Scout Car, Armored Tank, and all-terrain Capytron ready for [Enter] to drive.',
    'Your fortified perimeter is ready—open [I] for Personal Armor grids and press [Space] to Boop Sausage Dogs.',
  ],
  quality_beacons: [
    'Build a Quality Module 2 Assembling Machine 3 feeding a priority Splitter and Quality Recycler return loop.',
    'Stage twin Factorio 2.0 Speed Beacons flanking an Assembling Machine 3 to demonstrate sqrt(N) beacon scaling.',
    'Load Quality Module 2 into the upcycling loop, Speed Module 2 into Beacons, and seed fresh ingredients.',
    'Inspect rolled Quality outputs in the Showcase Chest and live Beacon transmission multipliers.',
  ],
  advanced_rail: [
    'Lay a 2-stop ground Fluid Shuttle line crossed overhead by an Elevated Rail overpass with Ramps and Supports.',
    'Place Fluid Load/Unload stops, Crude Oil Storage Tanks, Pumps, and paired Chain + Rail Signals.',
    'Spawn a coupled Locomotive + Fluid Wagon, assign Train Group "Fluid Shuttles", and attach a Fuel-Low Interrupt.',
    'Confirm elevated overpass spans, signal blocks, Train Group scheduling, and automated fluid shuttle readiness.',
  ],
  blueprints_planning: [
    'Pave a high-speed Refined Concrete factory plaza and stage Cliff Explosives for terrain clearing.',
    'Build a clean starter Iron Gear Stamp designed for Blueprint tiling.',
    'Capture the stamp into a Blueprint, paste a twin copy beside it, and run the Upgrade Planner to mark belts and assemblers.',
    'Your Blueprint plaza is ready—try [B] Blueprint Library, [Alt+D] Deconstruct, or the new Upgrade Planner in the Clipboard bar.',
  ],
};

export class CapytorioAdvancedTutorialRunner implements CapytorioAutopilotRunner {
  private readonly engine: CapytorioFactoryEngine;
  private readonly host: StarterTutorialHost;
  private readonly kind: CapytorioAdvancedAutopilotTutorialKind;
  private readonly railHost?: SystemsTutorialRailHost;

  private status: StarterTutorialStatus = 'idle';
  private speed: StarterTutorialSpeed = 1;
  private stepCursor = 0;
  private stepCooldownSec = 0;
  private lastPhaseIndex = -1;
  private actions: AdvancedTutorialStepAction[] = [];
  private blockedReason: string | null = null;
  private machinesPlaced = 0;
  private actionDetail = 'Ready to start.';
  private actionThought = '';
  private undoStack: Array<{ label: string; coords: GridCoord[]; stepIndex: number }> = [];

  private circuitsPlan: CircuitsLabPlan | null = null;
  private defensePlan: DefenseVehiclesPlan | null = null;
  private qualityPlan: QualityBeaconsPlan | null = null;
  private advancedRailPlan: AdvancedRailPlan | null = null;
  private blueprintsPlan: BlueprintsPlanningPlan | null = null;

  private circuitsWiredCount = 0;
  private vehiclesSpawnedCount = 0;
  private modulesInstalledCount = 0;
  private elevatedSpansPlaced = 0;
  private fluidTrainsCreated = 0;
  private concreteTilesPaved = 0;
  private blueprintTwinPlaced = false;
  private upgradeMarkedCount = 0;

  private readonly heroPosScratch = { x: 0, z: 0 };
  private readonly walkTargetScratch: StarterTutorialWalkTarget = {
    localX: 0,
    localZ: 0,
    arriveRadius: 8,
    remainingMeters: 0,
  };

  constructor(
    engine: CapytorioFactoryEngine,
    host: StarterTutorialHost,
    kind: CapytorioAdvancedAutopilotTutorialKind,
    railHost?: SystemsTutorialRailHost
  ) {
    this.engine = engine;
    this.host = host;
    this.kind = kind;
    this.railHost = railHost;
  }

  private emitSnapshot(notifyCompleted = false): StarterTutorialSnapshot {
    const snap = this.getSnapshot();
    if (snap.phaseIndex !== this.lastPhaseIndex) {
      this.lastPhaseIndex = snap.phaseIndex;
      this.host.onPhaseAdvanced?.(snap.phaseIndex, snap.phaseTitle);
    }
    this.host.onSnapshotChanged?.(snap);
    if (notifyCompleted) {
      this.host.onCompleted?.(snap);
    }
    return snap;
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

  public setSpeed(speed: StarterTutorialSpeed): void {
    this.speed = speed;
    this.emitSnapshot();
  }

  public pause(): void {
    if (this.status === 'running') {
      this.status = 'paused';
      this.actionDetail = 'Paused — inspect or tweak the build, then click Resume.';
      this.emitSnapshot();
    }
  }

  public pauseByManualInput(): void {
    if (this.status === 'running') {
      this.status = 'paused_by_input';
      this.actionDetail = 'Paused on manual control — click Resume whenever ready.';
      this.emitSnapshot();
    }
  }

  public pauseByDistance(): void {
    if (this.status === 'running') {
      this.status = 'paused_by_distance';
      this.actionDetail = 'Paused while away from the showcase site — click Resume to continue.';
      this.emitSnapshot();
    }
  }

  public resume(): void {
    if (
      this.status === 'paused' ||
      this.status === 'paused_by_input' ||
      this.status === 'paused_by_distance' ||
      this.status === 'blocked'
    ) {
      this.status = 'running';
      this.blockedReason = null;
      this.actionDetail = 'Resuming build...';
      this.emitSnapshot();
    }
  }

  public takeOver(): void {
    this.stop();
  }

  public stop(): void {
    this.status = 'idle';
    this.actions = [];
    this.stepCursor = 0;
    this.lastPhaseIndex = -1;
    this.blockedReason = null;
    this.undoStack = [];
    this.actionDetail = 'Stopped.';
    this.actionThought = '';
    this.emitSnapshot();
  }

  public canUndoStep(): boolean {
    return this.undoStack.length > 0;
  }

  public getNextUndoStepLabel(): string | null {
    return this.undoStack.length > 0 ? this.undoStack[this.undoStack.length - 1].label : null;
  }

  public getTargetBeacon(): StarterTutorialTargetBeacon | null {
    if (this.status !== 'running' || this.stepCursor >= this.actions.length) return null;
    const act = this.actions[this.stepCursor];
    return { gx: act.gx, gz: act.gz, kind: 'build' };
  }

  public undoLastStep(): { ok: boolean; label: string; changedCount: number } {
    if (this.undoStack.length === 0) return { ok: false, label: '', changedCount: 0 };
    const entry = this.undoStack.pop()!;
    let changedCount = 0;
    for (let i = 0; i < entry.coords.length; i++) {
      const c = entry.coords[i];
      if (this.engine.demolishAt(c.gx, c.gz, true) !== null) changedCount++;
    }
    this.stepCursor = Math.max(0, Math.min(this.actions.length, entry.stepIndex));
    if (this.status === 'completed') {
      this.status = 'paused';
    }
    this.actionDetail = `Undid: ${entry.label}`;
    this.emitSnapshot();
    return { ok: true, label: entry.label, changedCount };
  }

  public getWalkTarget(): StarterTutorialWalkTarget | null {
    if (this.status !== 'running' || this.stepCursor >= this.actions.length) return null;
    const act = this.actions[this.stepCursor];
    this.host.getHeroLocalPos(this.heroPosScratch);
    const dx = act.gx - this.heroPosScratch.x;
    const dz = act.gz - this.heroPosScratch.z;
    this.walkTargetScratch.localX = act.gx;
    this.walkTargetScratch.localZ = act.gz;
    this.walkTargetScratch.arriveRadius = 10;
    this.walkTargetScratch.remainingMeters = Math.hypot(dx, dz);
    return this.walkTargetScratch;
  }

  public start(): StarterTutorialSnapshot {
    this.actions = [];
    this.stepCursor = 0;
    this.stepCooldownSec = 0;
    this.lastPhaseIndex = -1;
    this.blockedReason = null;
    this.machinesPlaced = 0;
    this.undoStack = [];
    this.circuitsWiredCount = 0;
    this.vehiclesSpawnedCount = 0;
    this.modulesInstalledCount = 0;
    this.elevatedSpansPlaced = 0;
    this.fluidTrainsCreated = 0;
    this.concreteTilesPaved = 0;
    this.blueprintTwinPlaced = false;
    this.upgradeMarkedCount = 0;

    if (this.engine.surfaceId !== 'capys_world') {
      this.status = 'blocked';
      this.blockedReason = 'Return to Capys World to run this mastery showcase tutorial.';
      this.actionDetail = this.blockedReason;
      return this.emitSnapshot();
    }

    const pushBuildList = (phaseIndex: number, list: readonly PlannedMachineBuild[]): void => {
      for (let i = 0; i < list.length; i++) {
        const b = list[i];
        this.actions.push({
          kind: 'place_machine',
          phaseIndex,
          label: b.label,
          thought: b.thought ?? b.label,
          gx: b.gx,
          gz: b.gz,
          build: b,
        });
      }
    };

    if (this.kind === 'circuits_lab') {
      const plan = buildCircuitsLabPlan(this.engine);
      this.circuitsPlan = plan;
      if (!plan.ok) {
        this.status = 'blocked';
        this.blockedReason = plan.blockedReason ?? 'Could not plan Circuits & Combinators Lab.';
        this.actionDetail = this.blockedReason;
        return this.emitSnapshot();
      }
      if (plan.adopted) {
        this.status = 'completed';
        this.circuitsWiredCount = 6;
        this.actionDetail = 'Adopted existing Circuits & Combinators Lab on Capys World.';
        this.actionThought = 'Every combinator, circuit valve, display panel, and breaker switch is already online.';
        return this.emitSnapshot(true);
      }
      pushBuildList(0, plan.powerBuilds);
      pushBuildList(1, plan.valveBuilds);
      pushBuildList(1, plan.combinatorBuilds);
      pushBuildList(2, plan.reactorBuilds);
      this.actions.push({
        kind: 'custom',
        phaseIndex: 2,
        label: 'Wire Red/Green Circuit Signals & Configure Combinators',
        thought: 'Connect Tank->Pump, Constant->Arithmetic->Decider->Selector->Lamp/Display/Speaker, Accumulator->Power Switch, and Reactor->Fuel Inserter.',
        gx: plan.deciderPos.gx,
        gz: plan.deciderPos.gz,
        customTag: 'wire_circuits_lab',
      });
    } else if (this.kind === 'defense_vehicles') {
      const plan = buildDefenseVehiclesPlan(this.engine);
      this.defensePlan = plan;
      if (!plan.ok) {
        this.status = 'blocked';
        this.blockedReason = plan.blockedReason ?? 'Could not plan Defense & Vehicles Fort.';
        this.actionDetail = this.blockedReason;
        return this.emitSnapshot();
      }
      if (plan.adopted) {
        this.status = 'completed';
        this.actionDetail = 'Adopted existing Fortified Defense & Vehicles bay.';
        this.actionThought = 'Walk up to any Car, Tank, or Capytron and press [Enter] to drive; press [Space] to Boop Sausage Dogs.';
        return this.emitSnapshot(true);
      }
      pushBuildList(0, plan.wallBuilds);
      pushBuildList(1, plan.turretBuilds);
      pushBuildList(2, plan.vehicleBuilds);
      this.actions.push({
        kind: 'custom',
        phaseIndex: 2,
        label: 'Stock Turret Ammunition & Armor Equipment Tip',
        thought: 'Stock Piercing rounds in the Gun Turret and Artillery shells in the Artillery Turret; open [I] to equip Personal Armor modules.',
        gx: plan.gunTurretPos.gx,
        gz: plan.gunTurretPos.gz,
        customTag: 'stock_defense_ammo',
      });
    } else if (this.kind === 'quality_beacons') {
      const plan = buildQualityBeaconsPlan(this.engine);
      this.qualityPlan = plan;
      if (!plan.ok) {
        this.status = 'blocked';
        this.blockedReason = plan.blockedReason ?? 'Could not plan Quality & Beacons Lab.';
        this.actionDetail = this.blockedReason;
        return this.emitSnapshot();
      }
      if (plan.adopted) {
        this.status = 'completed';
        this.modulesInstalledCount = 12;
        this.actionDetail = 'Adopted existing Quality Upcycling & 2.0 Beacons bay.';
        this.actionThought = 'Quality Module 2 upcycling and sqrt(N) Speed Beacons are already running.';
        return this.emitSnapshot(true);
      }
      pushBuildList(0, plan.powerBuilds);
      pushBuildList(0, plan.upcycleBuilds);
      pushBuildList(1, plan.beaconBuilds);
      this.actions.push({
        kind: 'custom',
        phaseIndex: 2,
        label: 'Install Quality Module 2 & Speed Module 2 + Seed Ingredients',
        thought: 'Insert 4x Quality Module 2 into the Assembler and Recycler, 2x Speed Module 2 into each Beacon, and seed Iron plates + Copper cables.',
        gx: plan.qualityAsmPos.gx,
        gz: plan.qualityAsmPos.gz,
        customTag: 'install_quality_and_beacon_modules',
      });
    } else if (this.kind === 'advanced_rail') {
      const plan = buildAdvancedRailPlan(this.engine);
      this.advancedRailPlan = plan;
      if (!plan.ok) {
        this.status = 'blocked';
        this.blockedReason = plan.blockedReason ?? 'Could not plan Advanced Railways showcase.';
        this.actionDetail = this.blockedReason;
        return this.emitSnapshot();
      }
      if (plan.adopted) {
        this.status = 'completed';
        this.fluidTrainsCreated = 1;
        this.actionDetail = 'Adopted existing Advanced Railways Fluid Shuttle & Elevated Overpass.';
        this.actionThought = 'Fluid Load and Fluid Unload stops are already online.';
        return this.emitSnapshot(true);
      }
      this.actions.push({
        kind: 'custom',
        phaseIndex: 0,
        label: 'Lay 16-Direction Fluid Loop & Elevated Rail Overpass',
        thought: 'Build a closed 16-direction fluid shuttle oval crossed overhead by a non-colliding Elevated Rail overpass using Rail Ramps and Rail Supports.',
        gx: plan.elevatedOverpassX,
        gz: plan.groundTrackY,
        customTag: 'build_advanced_rail_tracks',
      });
      pushBuildList(1, plan.stationBuilds);
      this.actions.push({
        kind: 'custom',
        phaseIndex: 1,
        label: 'Place Fluid Stops, Chain/Rail Signals & Seed Crude Oil',
        thought: 'Install Fluid Load and Fluid Unload Train Stops, guard the overpass crossing with Chain + Rail signals, and fill the Load Tank.',
        gx: plan.loadStopPos.gx,
        gz: plan.loadStopPos.gz,
        customTag: 'configure_advanced_rail_stops',
      });
      this.actions.push({
        kind: 'custom',
        phaseIndex: 2,
        label: 'Spawn Fluid Shuttle, Assign Train Group & Fuel Interrupt',
        thought: 'Couple Locomotive + Fluid Wagon on the closed loop, assign to Train Group "Fluid Shuttles", attach a Fuel-Low Interrupt, and set Automatic mode.',
        gx: plan.locoSpawnPos.gx,
        gz: plan.locoSpawnPos.gz,
        customTag: 'spawn_advanced_fluid_shuttle',
      });
    } else if (this.kind === 'blueprints_planning') {
      const plan = buildBlueprintsPlanningPlan(this.engine);
      this.blueprintsPlan = plan;
      if (!plan.ok) {
        this.status = 'blocked';
        this.blockedReason = plan.blockedReason ?? 'Could not plan Blueprints & Terraforming Plaza.';
        this.actionDetail = this.blockedReason;
        return this.emitSnapshot();
      }
      if (plan.adopted) {
        this.status = 'completed';
        this.blueprintTwinPlaced = true;
        this.actionDetail = 'Adopted existing Blueprints & Upgrade Planner Plaza.';
        this.actionThought = 'Both Gear Stamps are already staged and marked for Worker Bee upgrade.';
        return this.emitSnapshot(true);
      }
      this.actions.push({
        kind: 'custom',
        phaseIndex: 0,
        label: 'Pave Refined Concrete Plaza & Stage Cliff Explosives',
        thought: 'Refined Concrete boosts walking speed by +50% and keeps factory lanes crisp; Cliff Explosives clear natural ridges cleanly.',
        gx: plan.origin.gx + 4,
        gz: plan.origin.gz + 4,
        customTag: 'pave_refined_concrete_plaza',
      });
      pushBuildList(1, plan.stampBuilds);
      this.actions.push({
        kind: 'custom',
        phaseIndex: 2,
        label: 'Capture Blueprint, Paste Twin Stamp & Run Upgrade Planner',
        thought: 'Capture the Gear Stamp into a Blueprint, paste a twin beside it, and mark Yellow Belts + AM1 for Red Fast Belt / AM2 upgrade.',
        gx: plan.twinOrigin.gx,
        gz: plan.twinOrigin.gz,
        customTag: 'demo_blueprint_and_upgrade_planner',
      });
    }

    this.status = 'running';
    this.actionDetail = this.actions[0]?.label ?? 'Starting showcase...';
    this.actionThought = this.actions[0]?.thought ?? '';
    return this.emitSnapshot();
  }

  public tick(dtSec: number): StarterTutorialSnapshot {
    if (this.status !== 'running') return this.getSnapshot();
    const stepInterval = this.speed >= 4 ? 0.03 : this.speed >= 2 ? 0.1 : 0.22;
    this.stepCooldownSec -= Math.max(0, dtSec);
    if (this.stepCooldownSec > 0) return this.getSnapshot();

    const maxStepsPerTick = this.speed >= 4 ? 6 : 1;
    let completedNow = false;
    for (let s = 0; s < maxStepsPerTick && this.status === 'running'; s++) {
      if (this.stepCursor >= this.actions.length) {
        this.completeTutorial();
        completedNow = true;
        break;
      }
      const act = this.actions[this.stepCursor];
      this.actionDetail = act.label;
      this.actionThought = act.thought;

      if (act.kind === 'place_machine' && act.build) {
        const res = placePlannedMachineOnEngine(this.engine, act.build, this.host);
        if (!res.ok) {
          this.status = 'blocked';
          this.blockedReason = res.reason ?? `Could not place ${act.label}.`;
          return this.emitSnapshot();
        }
        if (
          act.build.toolId === 'car' ||
          act.build.toolId === 'tank' ||
          act.build.toolId === 'capytron'
        ) {
          this.vehiclesSpawnedCount++;
        } else if (!res.alreadyMatched) {
          this.machinesPlaced++;
          this.undoStack.push({
            label: act.label,
            coords: [{ gx: act.build.gx, gz: act.build.gz }],
            stepIndex: this.stepCursor,
          });
          if (this.undoStack.length > 48) this.undoStack.shift();
        }
        this.stepCursor++;
      } else if (act.kind === 'custom' && act.customTag) {
        const res = this.executeCustomAction(act.customTag);
        if (!res.ok) {
          this.status = 'blocked';
          this.blockedReason = res.reason ?? `Step failed: ${act.label}`;
          return this.emitSnapshot();
        }
        this.stepCursor++;
      } else {
        this.stepCursor++;
      }

      if (this.stepCursor >= this.actions.length) {
        this.completeTutorial();
        completedNow = true;
        break;
      }
    }

    this.stepCooldownSec = stepInterval;
    return this.emitSnapshot(completedNow);
  }

  private executeCustomAction(tag: string): { ok: boolean; reason?: string } {
    if (tag === 'wire_circuits_lab' && this.circuitsPlan) {
      const p = this.circuitsPlan;
      let wired = 0;
      const wire = (a: GridCoord, b: GridCoord, color: 'red' | 'green'): void => {
        if (this.engine.connectCircuitWireAt(a.gx, a.gz, b.gx, b.gz, color)) wired++;
      };

      // 1. Heavy oil cracking valve: Tank (readContents, seeded with 8,000 heavy_oil) -> Pump (enable heavy_oil > 5000)
      const heavyTank = this.engine.getMachineAt(p.tankPos.gx, p.tankPos.gz);
      if (heavyTank) {
        this.engine.ensureFluidNetworkSynced();
        const seg = this.engine.fluidNetwork.getMachineBoxSegment(heavyTank.id, 0);
        if (seg) {
          seg.fluidId = 'heavy_oil';
          seg.amount = Math.max(seg.amount, 8000);
        }
        if (heavyTank.fluidBoxes && heavyTank.fluidBoxes.length > 0) {
          heavyTank.fluidBoxes[0].fluidId = 'heavy_oil';
          heavyTank.fluidBoxes[0].amount = Math.max(heavyTank.fluidBoxes[0].amount, 8000);
        }
      }
      this.engine.setMachineCircuitConfigAt(p.tankPos.gx, p.tankPos.gz, {
        circuitBehavior: { readContents: true },
      });
      this.engine.setMachineCircuitConfigAt(p.pumpPos.gx, p.pumpPos.gz, {
        circuitBehavior: {
          enableDisable: true,
          condition: { leftSignal: 'heavy_oil', comparator: '>', rightConstant: 5000 },
        },
      });
      wire(p.tankPos, p.pumpPos, 'red');

      // 2. Constant -> Arithmetic -> Decider 2.0 -> Selector -> Lamp + Display + Speaker
      this.engine.setMachineCircuitConfigAt(p.constPos.gx, p.constPos.gz, {
        constantConfig: {
          enabled: true,
          signals: [
            { signal: 'iron_plate', count: 100 },
            { signal: 'copper_plate', count: 60 },
          ],
        },
      });
      this.engine.setMachineCircuitConfigAt(p.arithPos.gx, p.arithPos.gz, {
        arithmeticConfig: {
          leftSignal: 'iron_plate',
          operation: '*',
          rightConstant: 2,
          outputSignal: 'signal_S',
        },
      });
      this.engine.setMachineCircuitConfigAt(p.deciderPos.gx, p.deciderPos.gz, {
        deciderConfig: {
          conditions: [
            { leftSignal: 'signal_S', comparator: '>', rightConstant: 150 },
            { leftSignal: 'copper_plate', comparator: '>=', rightConstant: 50, logicOp: 'AND' },
          ],
          outputs: [{ signal: 'signal_green', copyCountFromInput: false }],
        },
      });
      this.engine.setMachineCircuitConfigAt(p.selectorPos.gx, p.selectorPos.gz, {
        selectorConfig: {
          mode: 'select',
          sortDescending: true,
          indexConstant: 0,
        },
      });
      this.engine.setMachineCircuitConfigAt(p.lampPos.gx, p.lampPos.gz, {
        circuitBehavior: {
          enableDisable: true,
          lampUseColors: true,
          condition: { leftSignal: 'signal_green', comparator: '>', rightConstant: 0 },
        },
      });
      this.engine.setMachineCircuitConfigAt(p.displayPos.gx, p.displayPos.gz, {
        displayPanelConfig: {
          iconItemId: 'electronic_circuit',
          label: 'LAB OK',
          showInAltMode: true,
        },
      });
      this.engine.setMachineCircuitConfigAt(p.speakerPos.gx, p.speakerPos.gz, {
        speakerConfig: {
          enabled: true,
          noteMidi: 72,
          instrumentId: 'chime',
          globalPlayback: false,
          showAlert: false,
          alertMessage: 'Circuits Lab Ready',
        },
        circuitBehavior: {
          enableDisable: true,
          condition: { leftSignal: 'signal_green', comparator: '>', rightConstant: 0 },
        },
      });
      wire(p.constPos, p.arithPos, 'red');
      wire(p.constPos, p.deciderPos, 'green');
      wire(p.arithPos, p.deciderPos, 'red');
      wire(p.constPos, p.selectorPos, 'green');
      wire(p.deciderPos, p.lampPos, 'green');
      wire(p.deciderPos, p.displayPos, 'green');
      wire(p.deciderPos, p.speakerPos, 'green');

      // 3. Accumulator -> Power Switch breaker (A < 20)
      this.engine.setMachineCircuitConfigAt(p.accumPos.gx, p.accumPos.gz, {
        circuitBehavior: { readContents: true },
      });
      this.engine.setMachineCircuitConfigAt(p.switchPos.gx, p.switchPos.gz, {
        powerSwitchClosed: true,
        circuitBehavior: {
          enableDisable: true,
          condition: { leftSignal: 'signal_A', comparator: '<', rightConstant: 20 },
        },
      });
      wire(p.accumPos, p.switchPos, 'red');

      // 4. Nuclear Reactor Read Temperature -> Fuel Inserter (T < 550)
      this.engine.setMachineCircuitConfigAt(p.reactorPos.gx, p.reactorPos.gz, {
        circuitBehavior: { readTemperature: true },
      });
      this.engine.setMachineCircuitConfigAt(p.reactorInsPos.gx, p.reactorInsPos.gz, {
        circuitBehavior: {
          enableDisable: true,
          condition: { leftSignal: 'signal_T', comparator: '<', rightConstant: 550 },
        },
      });
      wire(p.reactorPos, p.reactorInsPos, 'red');
      const fuelChest = this.engine.getMachineAt(p.fuelChestPos.gx, p.fuelChestPos.gz);
      if (fuelChest) {
        fuelChest.outputBuffer['uranium_fuel_cell'] =
          (fuelChest.outputBuffer['uranium_fuel_cell'] ?? 0) + 5;
      }

      this.circuitsWiredCount = wired;
      return { ok: true };
    }

    if (tag === 'stock_defense_ammo' && this.defensePlan) {
      const gun = this.engine.getMachineAt(
        this.defensePlan.gunTurretPos.gx,
        this.defensePlan.gunTurretPos.gz
      );
      if (gun) {
        gun.inputBuffer['piercing_rounds_magazine'] =
          (gun.inputBuffer['piercing_rounds_magazine'] ?? 0) + 20;
      }
      const art = this.engine.getMachineAt(
        this.defensePlan.artilleryPos.gx,
        this.defensePlan.artilleryPos.gz
      );
      if (art) {
        art.inputBuffer['artillery_shell'] = (art.inputBuffer['artillery_shell'] ?? 0) + 5;
      }
      return { ok: true };
    }

    if (tag === 'install_quality_and_beacon_modules' && this.qualityPlan) {
      const p = this.qualityPlan;
      let installed = 0;
      withTutorialFreeBuild(this.engine, () => {
        const installBatch = (pos: GridCoord, modId: CapytorioItemId, count: number): void => {
          for (let i = 0; i < count; i++) {
            if (this.engine.installModuleOnMachine(pos.gx, pos.gz, modId).ok) installed++;
          }
        };
        installBatch(p.qualityAsmPos, 'quality_module_2', 4);
        installBatch(p.recyclerPos, 'quality_module_2', 4);
        installBatch(p.beacon1Pos, 'speed_module_2', 2);
        installBatch(p.beacon2Pos, 'speed_module_2', 2);
      });
      const inChest = this.engine.getMachineAt(p.inputChestPos.gx, p.inputChestPos.gz);
      if (inChest) {
        inChest.outputBuffer['iron_plate'] = (inChest.outputBuffer['iron_plate'] ?? 0) + 100;
        inChest.outputBuffer['copper_cable'] = (inChest.outputBuffer['copper_cable'] ?? 0) + 300;
      }
      // Seed 4 Uncommon circuits in the Assembler output buffer so the filtered Splitter
      // visibly demonstrates Uncommon+ -> Showcase Chest vs normal -> Recycler even in zero-tech survival mode!
      const qAsm = this.engine.getMachineAt(p.qualityAsmPos.gx, p.qualityAsmPos.gz);
      if (qAsm) {
        qAsm.outputBuffer['electronic_circuit@uncommon'] =
          (qAsm.outputBuffer['electronic_circuit@uncommon'] ?? 0) + 4;
      }
      const bChest = this.engine.getMachineAt(p.beaconChestPos.gx, p.beaconChestPos.gz);
      if (bChest) {
        bChest.outputBuffer['iron_plate'] = (bChest.outputBuffer['iron_plate'] ?? 0) + 200;
      }
      this.modulesInstalledCount = installed;
      return { ok: true };
    }

    if (tag === 'build_advanced_rail_tracks' && this.advancedRailPlan) {
      const rn = this.railHost?.getRailNetwork?.() ?? this.engine.railNetwork;
      if (!rn) {
        return { ok: false, reason: 'Rail network module is not attached yet.' };
      }
      const p = this.advancedRailPlan;
      clearTreesForFootprint(this.engine, p.origin.gx - 14, p.origin.gz - 21, 47, 55);
      withTutorialFreeBuild(this.engine, () => {
        for (let i = 0; i < p.groundSegments.length; i++) {
          const s = p.groundSegments[i];
          rn.placeRail(s.gx, s.gz, s.dir16, s.elevated, s.kind, s.curveEndDir16);
        }
        for (let i = 0; i < p.supports.length; i++) {
          const sup = p.supports[i];
          rn.placeSupport(sup.gx, sup.gz);
        }
        for (let i = 0; i < p.ramps.length; i++) {
          const r = p.ramps[i];
          rn.placeRamp(r.gx, r.gz, r.dir16);
        }
        let spans = 0;
        for (let i = 0; i < p.elevatedSegments.length; i++) {
          const s = p.elevatedSegments[i];
          const seg = rn.placeRail(s.gx, s.gz, s.dir16, true, s.kind, s.curveEndDir16);
          if (seg) spans++;
        }
        this.elevatedSpansPlaced = spans;
      });
      return { ok: true };
    }

    if (tag === 'configure_advanced_rail_stops' && this.advancedRailPlan) {
      const rn = this.railHost?.getRailNetwork?.() ?? this.engine.railNetwork;
      if (!rn) return { ok: false, reason: 'Rail network module is not attached yet.' };
      const p = this.advancedRailPlan;
      withTutorialFreeBuild(this.engine, () => {
        for (let i = 0; i < p.stops.length; i++) {
          const st = p.stops[i];
          rn.placeTrainStop(st.gx, st.gz, st.dir16, st.name);
        }
        for (let i = 0; i < p.signals.length; i++) {
          const sig = p.signals[i];
          rn.placeSignal(sig.gx, sig.gz, sig.dir16, sig.elevated, sig.isChain);
        }
      });
      const loadTank = this.engine.getMachineAt(p.loadTankPos.gx, p.loadTankPos.gz);
      if (loadTank) {
        this.engine.ensureFluidNetworkSynced();
        const seg = this.engine.fluidNetwork.getMachineBoxSegment(loadTank.id, 0);
        if (seg) {
          seg.fluidId = 'crude_oil';
          seg.amount = Math.max(seg.amount, 10000);
        }
        if (loadTank.fluidBoxes && loadTank.fluidBoxes.length > 0) {
          loadTank.fluidBoxes[0].fluidId = 'crude_oil';
          loadTank.fluidBoxes[0].amount = Math.max(loadTank.fluidBoxes[0].amount, 10000);
        }
      }
      return { ok: true };
    }

    if (tag === 'spawn_advanced_fluid_shuttle' && this.advancedRailPlan) {
      const rn = this.railHost?.getRailNetwork?.() ?? this.engine.railNetwork;
      if (!rn) return { ok: false, reason: 'Rail network module is not attached yet.' };
      const p = this.advancedRailPlan;
      withTutorialFreeBuild(this.engine, () => {
        const loco = rn.placeRollingStock(
          'locomotive',
          p.locoSpawnPos.gx,
          p.locoSpawnPos.gz,
          false
        );
        const wagon = rn.placeRollingStock(
          'fluid_wagon',
          p.fluidWagonSpawnPos.gx,
          p.fluidWagonSpawnPos.gz,
          false
        );
        let train =
          rn.getAllTrains().find((t) => t.cars.some((c) => c.kind === 'fluid_wagon')) ??
          wagon ??
          loco ??
          rn.getAllTrains()[0] ??
          null;
        if (loco && wagon && loco.id !== wagon.id) {
          const coupled = rn.coupleTrain(loco.id, wagon.id);
          if (coupled) {
            train =
              rn.getAllTrains().find((t) => t.cars.some((c) => c.kind === 'fluid_wagon')) ?? train;
          }
        }
        if (train) {
          const locoCar = train.cars.find((c) => c.kind === 'locomotive');
          if (locoCar) {
            rn.insertFuelIntoLocomotive(train.id, locoCar.id, 'coal', 50);
          }
          rn.setTrainGroup(train.id, 'Fluid Shuttles');
          rn.updateTrainSchedule(train.id, {
            stops: [
              {
                stationName: 'Fluid Load',
                waitConditions: [{ type: 'time_passed', compareType: 'AND', seconds: 3 }],
              },
              {
                stationName: 'Fluid Unload',
                waitConditions: [{ type: 'time_passed', compareType: 'AND', seconds: 3 }],
              },
            ],
            interrupts: [],
          });
          rn.applyQuickPreset(train.id, 'refuel_interrupt', 'Fluid Load', 'Fluid Unload');
          rn.setTrainMode(train.id, 'automatic');
          this.fluidTrainsCreated = 1;
        }
      });
      return { ok: true };
    }

    if (tag === 'pave_refined_concrete_plaza' && this.blueprintsPlan) {
      const p = this.blueprintsPlan;
      let paved = 0;
      for (let i = 0; i < p.concreteTiles.length; i++) {
        const pt = p.concreteTiles[i];
        const res = this.engine.placeTileOverlay('refined_concrete', pt.gx, pt.gz, {
          freeBuild: true,
        });
        if (res.ok) paved++;
      }
      // Stock 5 Cliff Explosives in pocket if survival mode so the player can clear cliffs nearby
      if (!this.engine.freeBuildMode && this.engine.getPocketItemCount('cliff_explosives') < 5) {
        this.engine.addPocketItem('cliff_explosives', 5);
      }
      this.concreteTilesPaved = paved;
      return { ok: true };
    }

    if (tag === 'demo_blueprint_and_upgrade_planner' && this.blueprintsPlan) {
      const p = this.blueprintsPlan;
      const stampMachines = p.stampBuilds
        .map((b) => this.engine.getMachineAt(b.gx, b.gz))
        .filter((m): m is NonNullable<typeof m> => Boolean(m));
      let twinPlaced = false;
      if (stampMachines.length > 0) {
        const bp = this.engine.captureBlueprint(stampMachines, 'copy');
        if (bp && bp.count > 0) {
          const pasteRes = withTutorialFreeBuild(this.engine, () =>
            this.engine.pasteBlueprintAt(p.twinOrigin.gx, p.twinOrigin.gz)
          );
          if (pasteRes.placedCount > 0) {
            twinPlaced = true;
            this.machinesPlaced += pasteRes.placedCount;
          }
        }
      }
      if (!twinPlaced) {
        // Deterministic fallback if clipboard state was busy: place offset twin directly
        const dx = p.twinOrigin.gx - (p.origin.gx + 4);
        for (let i = 0; i < p.stampBuilds.length; i++) {
          const b = p.stampBuilds[i];
          const res = placePlannedMachineOnEngine(
            this.engine,
            { ...b, gx: b.gx + dx, label: `${b.label} (Twin)` },
            this.host
          );
          if (res.ok && !res.alreadyMatched) {
            twinPlaced = true;
            this.machinesPlaced++;
          }
        }
      }
      this.blueprintTwinPlaced = twinPlaced;

      // Demonstrate Upgrade Planner marking yellow belts -> fast_transport_belt and AM1 -> AM2
      const marked = this.engine.applyUpgradePlanner(
        p.upgradeBox.minGx,
        p.upgradeBox.minGz,
        p.upgradeBox.maxGx,
        p.upgradeBox.maxGz,
        [
          { fromVariant: 'transport_belt', toVariant: 'fast_transport_belt' },
          { fromVariant: 'assembling_machine_1', toVariant: 'assembling_machine_2' },
        ]
      );
      this.upgradeMarkedCount = marked;
      return { ok: true };
    }

    return { ok: true };
  }

  private completeTutorial(): void {
    this.status = 'completed';
    if (this.kind === 'circuits_lab') {
      this.actionDetail = 'Circuits & Combinators Lab online — inspect any combinator or lamp!';
      this.actionThought = 'All 4 combinators, RGB Lamp, Display Panel, Speaker, Power Switch, Fluid Valve, and Reactor Fuel Saver are wired live.';
    } else if (this.kind === 'defense_vehicles') {
      this.actionDetail = 'Fortified Perimeter & Motor Pool ready — press [Enter] beside any vehicle to drive!';
      this.actionThought = 'Walls, Gates, Land Mines, all 5 Turret classes, plus Car, Tank, and Capytron are staged. Press [Space] near Sausage Dogs for Belly-Rubs!';
    } else if (this.kind === 'quality_beacons') {
      this.actionDetail = 'Quality Upcycling Loop & 2.0 Speed Beacons running live!';
      this.actionThought = 'Watch Quality Module 2 roll higher-tier outputs through the Recycler loop and compare sqrt(N) Beacon scaling.';
    } else if (this.kind === 'advanced_rail') {
      this.actionDetail = 'Elevated Rail Overpass & Automated Fluid Shuttle online!';
      this.actionThought = 'Your Fluid Wagon train runs in Train Group "Fluid Shuttles" with an automatic Fuel-Low Interrupt beneath an Elevated Rail overpass.';
    } else {
      this.actionDetail = 'Blueprint Twin pasted & Upgrade Planner marked belts + assemblers!';
      this.actionThought = 'Open [B] for Blueprints, [Alt+D] for Deconstruction, or click Upgrade in the Clipboard bar to upgrade your whole factory.';
    }
  }

  private buildAdvancedTelemetry(): StarterTutorialAdvancedTelemetry {
    if (this.kind === 'circuits_lab') {
      return {
        kind: this.kind,
        badges: [
          { label: 'Wires', value: `${this.circuitsWiredCount}`, tone: 'emerald' },
          { label: 'Combinators', value: '4 Types', tone: 'sky' },
          { label: 'Demos', value: 'Valve · Breaker · Reactor', tone: 'violet' },
        ],
      };
    }
    if (this.kind === 'defense_vehicles') {
      return {
        kind: this.kind,
        badges: [
          { label: 'Turrets', value: '5 Classes', tone: 'amber' },
          { label: 'Vehicles', value: `${this.vehiclesSpawnedCount}/3`, tone: 'emerald' },
          { label: 'Drive', value: '[Enter]', tone: 'sky' },
        ],
      };
    }
    if (this.kind === 'quality_beacons') {
      return {
        kind: this.kind,
        badges: [
          { label: 'Modules', value: `${this.modulesInstalledCount}`, tone: 'violet' },
          { label: 'Beacons', value: '2 (2.0 sqrt)', tone: 'sky' },
          { label: 'Loop', value: 'Recycler Upcycle', tone: 'emerald' },
        ],
      };
    }
    if (this.kind === 'advanced_rail') {
      return {
        kind: this.kind,
        badges: [
          { label: 'Elevated', value: `${this.elevatedSpansPlaced} spans`, tone: 'sky' },
          { label: 'Shuttles', value: `${this.fluidTrainsCreated}`, tone: 'emerald' },
          { label: 'Group', value: 'Fluid Shuttles', tone: 'violet' },
        ],
      };
    }
    return {
      kind: this.kind,
      badges: [
        { label: 'Concrete', value: `${this.concreteTilesPaved}`, tone: 'sky' },
        { label: 'Twin', value: this.blueprintTwinPlaced ? 'Pasted' : 'Pending', tone: 'emerald' },
        { label: 'Upgrades', value: `${this.upgradeMarkedCount} marked`, tone: 'amber' },
      ],
    };
  }

  public getSnapshot(): StarterTutorialSnapshot {
    const titles = PHASE_TITLES_BY_KIND[this.kind];
    const summaries = PHASE_SUMMARIES_BY_KIND[this.kind];
    const phaseCount = titles.length;
    const rawPhase =
      this.status === 'completed'
        ? phaseCount - 1
        : this.actions[this.stepCursor]?.phaseIndex ?? 0;
    const phaseIndex = Math.max(0, Math.min(phaseCount - 1, rawPhase));
    const progress01 =
      this.status === 'completed'
        ? 1
        : this.actions.length > 0
          ? Math.min(0.99, this.stepCursor / this.actions.length)
          : 0;

    const lastUndo =
      this.undoStack.length > 0 ? this.undoStack[this.undoStack.length - 1] : null;

    return {
      tutorialId: this.kind,
      status: this.status,
      speed: this.speed,
      phaseIndex,
      phaseCount,
      phaseTitle: titles[phaseIndex],
      phaseSummary: summaries[phaseIndex],
      phaseTitles: [...titles],
      actionDetail: this.actionDetail,
      actionThought: this.actionThought,
      progress01,
      targetBeacon: this.getTargetBeacon(),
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
      advanced: this.status === 'idle' ? null : this.buildAdvancedTelemetry(),
      blockedReason: this.blockedReason,
      canUndoStep: this.undoStack.length > 0,
      nextUndoStepLabel: lastUndo ? lastUndo.label : null,
    };
  }
}
