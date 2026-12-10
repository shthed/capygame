// Penguin World (penguin_world) Autopilot Tutorial Runner — Cryogenic Science Pack & Fusion Power
// Pure DAG leaf in `feature-capytorio-tutorial-planet-penguin` (ZERO runtime imports from
// `planets/`, `space/`, `rail/`, or `three`).

import type {
  CapytorioFactoryEngine,
  CapytorioMachine,
} from '../../../sim/CapytorioFactoryEngine';
import type { CapytorioItemId } from '../../../core/CapytorioData';
import {
  placePlannedMachineOnEngine,
  type CapytorioPlanetAutopilotTutorialKind,
  type PlanetTutorialHost,
  type StarterTutorialHost,
  type StarterTutorialPlanetTelemetry,
} from '../../CapytorioTutorialRunnerCore';
import {
  withTutorialFreeBuild,
  type GridCoord,
  type PlannedMachineBuild,
} from '../../CapytorioTutorialSpatialCore';
import {
  CapytorioPlanetTutorialBase,
  isPlanetaryOverlaySatisfied,
  type PlanetTutorialStepAction,
} from '../CapytorioPlanetTutorialBase';
import {
  PENGUIN_WORLD_REQUIRED_TECHS,
  buildPenguinWorldTutorialPlan,
  type PenguinCircuitLinkSpec,
  type PenguinInitialStockSpec,
  type PenguinInserterConfigSpec,
} from './CapytorioPenguinTutorialPlanner';

const PENGUIN_PHASE_TITLES: readonly string[] = [
  '2-Step Ocean Paving & Heating Lattice',
  'Ammonia, Oil, Lithium & Fluorine Bridges',
  'Lithium Smelting & Fluoroketone Cooling',
  'Fusion Power & Cryogenic Science Core',
  'Verify Live Cryogenic Science & Zero Freeze',
];

const PENGUIN_PHASE_SUMMARIES: readonly string[] = [
  'Pave Ice platform + Concrete over Ammoniacal ocean, ignite Heating towers, and bring up 23 MW Steam turbines.',
  'Pump Ammoniacal ocean water and build heated, Concrete-paved bridges to Crude oil, Lithium brine, and Fluorine vents.',
  'Melt Ice in Chemical plants, process imported Holmium into Lithium plates, and close the Fluoroketone cooling loop.',
  'Couple a 6x6 Fusion reactor directly to a 50 MW Fusion generator and assemble Cryogenic science packs.',
  'Confirm 0 frozen machines, live Fusion plasma power, and continuous Cryogenic science pack production.',
];

export class CapytorioPenguinTutorialRunner extends CapytorioPlanetTutorialBase {
  private batches = new Map<string, PlannedMachineBuild[]>();
  private inserterConfigs: PenguinInserterConfigSpec[] = [];
  private circuitLinks: PenguinCircuitLinkSpec[] = [];
  private initialStocks: PenguinInitialStockSpec[] = [];
  private scienceChestPos: GridCoord | null = null;
  private cryoSciencePos: GridCoord | null = null;
  private fusionGenPos: GridCoord | null = null;

  private cachedScienceChest: CapytorioMachine | null = null;
  private cachedCryoScience: CapytorioMachine | null = null;
  private cachedFusionGen: CapytorioMachine | null = null;

  constructor(
    engine: CapytorioFactoryEngine,
    host: StarterTutorialHost,
    planetHost: PlanetTutorialHost
  ) {
    super(engine, host, planetHost);
  }

  protected getExpectedPlanetId(): CapytorioPlanetAutopilotTutorialKind {
    return 'penguin_world';
  }

  protected getPhaseTitles(): readonly string[] {
    return PENGUIN_PHASE_TITLES;
  }

  protected getPhaseSummaries(): readonly string[] {
    return PENGUIN_PHASE_SUMMARIES;
  }

  protected getRequiredTechIds(): readonly string[] {
    return PENGUIN_WORLD_REQUIRED_TECHS;
  }

  protected getTechGateTitle(): string {
    return 'Cryogenic Science';
  }

  protected buildPlanAndActions(): {
    ok: boolean;
    actions: PlanetTutorialStepAction[];
    blockedReason?: string;
  } {
    const plan = buildPenguinWorldTutorialPlan(this.engine);
    this.batches = plan.batches;
    this.inserterConfigs = plan.inserterConfigs;
    this.circuitLinks = plan.circuitLinks;
    this.initialStocks = plan.initialStocks;
    this.scienceChestPos = plan.scienceChestPos ?? null;
    this.cryoSciencePos = plan.cryoSciencePos ?? null;
    this.fusionGenPos = plan.fusionGenPos ?? null;
    return {
      ok: plan.ok,
      actions: plan.actions,
      blockedReason: plan.blockedReason,
    };
  }

  protected override executeCustomAction(action: PlanetTutorialStepAction): {
    ok: boolean;
    reason?: string;
  } {
    if (!action.customTag) return { ok: true };

    if (action.customTag === 'pave_ocean_bridges') {
      const iceBuilds = this.batches.get('__pave_ice') ?? [];
      const concBuilds = this.batches.get('__pave_concrete') ?? [];
      const paveTile = (gx: number, gz: number, tileId: 'ice_platform' | 'concrete'): boolean => {
        const existing = this.engine.getTileOverlayAt(gx, gz);
        if (isPlanetaryOverlaySatisfied(existing, tileId)) return true;
        if (this.planetHost.placeOverlayTile) {
          return this.planetHost.placeOverlayTile(gx, gz, tileId);
        }
        return this.engine.placeTileOverlay(tileId, gx, gz, { freeBuild: true }).ok;
      };
      for (let i = 0; i < iceBuilds.length; i++) {
        if (!paveTile(iceBuilds[i].gx, iceBuilds[i].gz, 'ice_platform')) {
          return {
            ok: false,
            reason: `Failed paving ice_platform at (${iceBuilds[i].gx},${iceBuilds[i].gz})`,
          };
        }
      }
      for (let i = 0; i < concBuilds.length; i++) {
        if (!paveTile(concBuilds[i].gx, concBuilds[i].gz, 'concrete')) {
          return {
            ok: false,
            reason: `Failed paving concrete over ice_platform at (${concBuilds[i].gx},${concBuilds[i].gz})`,
          };
        }
      }
      return { ok: true };
    }

    if (action.customTag === 'configure_penguin_controls') {
      withTutorialFreeBuild(this.engine, () => {
        for (let i = 0; i < this.inserterConfigs.length; i++) {
          const cfg = this.inserterConfigs[i];
          this.engine.setInserterConfigAt(cfg.gx, cfg.gz, {
            filterMode: cfg.filterMode === 'none' ? undefined : (cfg.filterMode ?? 'whitelist'),
            filters: cfg.filters,
          });
        }
        for (let i = 0; i < this.circuitLinks.length; i++) {
          const link = this.circuitLinks[i];
          this.engine.connectCircuitWireAt(
            link.sourceGx,
            link.sourceGz,
            link.targetGx,
            link.targetGz,
            'red'
          );
          this.engine.setMachineCircuitConfigAt(link.sourceGx, link.sourceGz, {
            circuitBehavior: { readContents: true },
          });
          this.engine.setMachineCircuitConfigAt(link.targetGx, link.targetGz, {
            circuitBehavior: {
              enableDisable: true,
              condition: {
                leftSignal: link.signal,
                comparator: link.comparator,
                rightConstant: link.constant,
              },
            },
          });
        }
        for (let i = 0; i < this.initialStocks.length; i++) {
          const st = this.initialStocks[i];
          const m = this.engine.getMachineAt(st.gx, st.gz);
          if (!m) continue;
          const targetBuf = st.buffer === 'input' ? m.inputBuffer : m.outputBuffer;
          for (const [k, qty] of Object.entries(st.items)) {
            if (typeof qty !== 'number' || qty <= 0) continue;
            const itemId = k as CapytorioItemId;
            const cur = targetBuf[itemId] ?? 0;
            if (cur < qty) {
              targetBuf[itemId] = qty;
            }
          }
        }
      });
      return { ok: true };
    }

    const builds = this.batches.get(action.customTag);
    if (!builds || builds.length === 0) return { ok: true };

    for (let i = 0; i < builds.length; i++) {
      const b = builds[i];
      const res = placePlannedMachineOnEngine(this.engine, b, this.host);
      if (!res.ok) {
        return {
          ok: false,
          reason: res.reason ?? `Failed placing ${b.toolId ?? b.machineType} at (${b.gx},${b.gz})`,
        };
      }
      if (!res.alreadyMatched) {
        this.machinesPlaced++;
      }
    }
    return { ok: true };
  }

  protected override onTopologyChanged(_topoRev: number): void {
    this.cachedScienceChest = this.scienceChestPos
      ? (this.engine.getMachineAt(this.scienceChestPos.gx, this.scienceChestPos.gz) ?? null)
      : null;
    this.cachedCryoScience = this.cryoSciencePos
      ? (this.engine.getMachineAt(this.cryoSciencePos.gx, this.cryoSciencePos.gz) ?? null)
      : null;
    this.cachedFusionGen = this.fusionGenPos
      ? (this.engine.getMachineAt(this.fusionGenPos.gx, this.fusionGenPos.gz) ?? null)
      : null;
  }

  private countCryogenicSciencePacks(): number {
    this.ensureStructuralCacheSynced();
    if (this.scienceChestPos && this.cryoSciencePos) {
      return (
        (this.cachedScienceChest?.outputBuffer['cryogenic_science_pack'] ?? 0) +
        (this.cachedCryoScience?.outputBuffer['cryogenic_science_pack'] ?? 0)
      );
    }
    let total = 0;
    const machines = this.engine.getMachineListReadonly();
    for (let i = 0; i < machines.length; i++) {
      const m = machines[i];
      const out = m.outputBuffer['cryogenic_science_pack'] ?? 0;
      if (out > 0) total += out;
      if (m.holdingItem === 'cryogenic_science_pack') total += 1;
    }
    return total;
  }

  private getFrozenCount(): number {
    if (this.planetHost.getFrozenMachineCount) {
      return this.planetHost.getFrozenMachineCount();
    }
    return this.engine.penguinWorldKernel?.getTelemetry().frozenMachineCount ?? 0;
  }

  private getFusionOutputMw(): number {
    if (this.engine.penguinWorldKernel) {
      return this.engine.penguinWorldKernel.getTelemetry().fusionOutputMw ?? 0;
    }
    this.ensureStructuralCacheSynced();
    return this.cachedFusionGen ? (this.engine.powerSupplyMw > 45 ? 50 : 0) : 0;
  }

  protected checkVerificationComplete(): {
    complete: boolean;
    detail?: string;
    thought?: string;
  } {
    const packs = this.countCryogenicSciencePacks();
    const frozen = this.getFrozenCount();
    const fusionMw = this.getFusionOutputMw();
    const powerEff = this.engine.powerEfficiency;

    if (packs > 0 && frozen === 0 && powerEff >= 0.95 && fusionMw > 0) {
      return {
        complete: true,
        detail: `Penguin World online! ${packs} Cryogenic science pack(s) crafted, ${fusionMw.toFixed(1)} MW Fusion, 0 frozen.`,
        thought:
          '2-step ocean bridges, orthogonal heat pipes, closed Fluoroketone cooling, and 50 MW Fusion power are thriving at -50 C!',
      };
    }

    if (frozen > 0) {
      return {
        complete: false,
        detail: `Thawing Penguin World heating lattice (${frozen} machine(s) still warming toward 30 C)...`,
        thought:
          'Heating towers are warming every orthogonal Heat pipe above 30 C so pumps, belts, and Cryogenic plants thaw cleanly.',
      };
    }

    return {
      complete: false,
      detail: `Cooling Fluoroketone & priming Fusion toward Cryogenic science (${packs} ready, Fusion ${fusionMw.toFixed(1)} MW, Power ${Math.round(powerEff * 100)}%)...`,
      thought:
        'Ammonia separation, Ice melting, Lithium smelting, and closed-loop Fluoroketone cooling are feeding Cryogenic science.',
    };
  }

  protected buildPlanetTelemetry(): StarterTutorialPlanetTelemetry {
    const solarPct = Math.round(this.engine.surfaceProperties.solarPowerOnSurfacePct ?? 1);
    const powerEfficiencyPct = Math.round(
      Math.max(0, Math.min(1, this.engine.powerEfficiency)) * 100
    );
    return {
      planetId: 'penguin_world',
      awaitingTech: this.awaitingTech,
      techGateTitle: this.getTechGateTitle(),
      autoQueuePrereqsActive: this.autoQueuePrereqsActive,
      pendingPrereqs: this.awaitingTech ? this.buildPrereqItems() : undefined,
      sciencePackLabel: 'Cryogenic',
      sciencePackCount: this.countCryogenicSciencePacks(),
      solarPct,
      powerEfficiencyPct,
      frozenMachineCount: this.getFrozenCount(),
      fusionOutputMw: Math.round(this.getFusionOutputMw() * 10) / 10,
    };
  }
}
