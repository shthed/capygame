// Lava World (lava_world) Autopilot Tutorial Runner — Metallurgic Science Pack
// Pure DAG leaf in `feature-capytorio-tutorial-planet-lava` (ZERO runtime imports from
// `planets/`, `space/`, `rail/`, or `three`).

import type {
  CapytorioFactoryEngine,
  CapytorioMachine,
} from '../../../sim/CapytorioFactoryEngine';
import type {
  CapytorioPlanetAutopilotTutorialKind,
  PlanetTutorialHost,
  StarterTutorialHost,
  StarterTutorialPlanetTelemetry,
} from '../../CapytorioTutorialRunnerCore';
import {
  withTutorialFreeBuild,
  type GridCoord,
} from '../../CapytorioTutorialSpatialCore';
import {
  CapytorioPlanetTutorialBase,
  type PlanetTutorialStepAction,
} from '../CapytorioPlanetTutorialBase';
import {
  LAVA_WORLD_REQUIRED_TECHS,
  buildLavaWorldTutorialPlan,
} from './CapytorioLavaTutorialPlanner';

const LAVA_PHASE_TITLES: readonly string[] = [
  '400% Solar & Acid Steam Power',
  'Lava, Coal & Tungsten Extraction',
  'Molten Metallurgy & Stone Clearing',
  'Metallurgic Science Assembly',
  'Verify Live Metallurgic Science',
];

const LAVA_PHASE_SUMMARIES: readonly string[] = [
  'Bootstrap with 400% Solar panels, then fire up Acid neutralisation into a buffered Steam turbine plant.',
  'Pump 1500 C Lava, mine Coal, and deploy a 5x5 Big mining drill on dense Tungsten ore.',
  'Smelt Molten iron and Molten copper in 5x5 Foundries while actively clearing Stone byproducts.',
  'Synthesize Carbon, Tungsten carbide, Tungsten plates, and Metallurgic science packs.',
  'Confirm steady steam turbine power and authentic Metallurgic science pack production.',
];

export class CapytorioLavaTutorialRunner extends CapytorioPlanetTutorialBase {
  private scienceChestPos: GridCoord | null = null;
  private metallurgicFoundryPos: GridCoord | null = null;
  private steamTurbinePositions: GridCoord[] = [];
  private foundryPositions: GridCoord[] = [];
  private cachedScienceChest: CapytorioMachine | null = null;
  private cachedMetallurgicFoundry: CapytorioMachine | null = null;
  private cachedFoundryCount = 0;
  private readonly cachedSteamTurbines: CapytorioMachine[] = [];

  constructor(
    engine: CapytorioFactoryEngine,
    host: StarterTutorialHost,
    planetHost: PlanetTutorialHost
  ) {
    super(engine, host, planetHost);
  }

  protected getExpectedPlanetId(): CapytorioPlanetAutopilotTutorialKind {
    return 'lava_world';
  }

  protected getPhaseTitles(): readonly string[] {
    return LAVA_PHASE_TITLES;
  }

  protected getPhaseSummaries(): readonly string[] {
    return LAVA_PHASE_SUMMARIES;
  }

  protected getRequiredTechIds(): readonly string[] {
    return LAVA_WORLD_REQUIRED_TECHS;
  }

  protected getTechGateTitle(): string {
    return 'Metallurgic Science';
  }

  protected buildPlanAndActions(): {
    ok: boolean;
    actions: PlanetTutorialStepAction[];
    blockedReason?: string;
  } {
    const plan = buildLavaWorldTutorialPlan(this.engine);
    this.batches = plan.batches;
    this.scienceChestPos = plan.scienceChestPos ?? null;
    this.metallurgicFoundryPos = plan.metallurgicFoundryPos ?? null;
    this.steamTurbinePositions = plan.steamTurbinePositions;
    this.foundryPositions = plan.foundryPositions;
    return {
      ok: plan.ok,
      actions: plan.actions,
      blockedReason: plan.blockedReason,
    };
  }

  protected override onTopologyChanged(_topoRev: number): void {
    this.cachedScienceChest = this.scienceChestPos
      ? (this.engine.getMachineAt(this.scienceChestPos.gx, this.scienceChestPos.gz) ?? null)
      : null;
    this.cachedMetallurgicFoundry = this.metallurgicFoundryPos
      ? (this.engine.getMachineAt(this.metallurgicFoundryPos.gx, this.metallurgicFoundryPos.gz) ??
        null)
      : null;

    let foundries = 0;
    if (this.foundryPositions.length > 0) {
      for (let i = 0; i < this.foundryPositions.length; i++) {
        const pos = this.foundryPositions[i];
        if (this.engine.getMachineAt(pos.gx, pos.gz)?.variantItemId === 'foundry') foundries++;
      }
    } else {
      const machines = this.engine.getMachineListReadonly();
      for (let i = 0; i < machines.length; i++) {
        if (machines[i].variantItemId === 'foundry') foundries++;
      }
    }
    this.cachedFoundryCount = foundries;

    this.cachedSteamTurbines.length = 0;
    if (this.steamTurbinePositions.length > 0) {
      for (let i = 0; i < this.steamTurbinePositions.length; i++) {
        const pos = this.steamTurbinePositions[i];
        const m = this.engine.getMachineAt(pos.gx, pos.gz);
        if (m && m.variantItemId === 'steam_turbine') {
          this.cachedSteamTurbines.push(m);
        }
      }
    } else {
      const machines = this.engine.getMachineListReadonly();
      for (let i = 0; i < machines.length; i++) {
        if (machines[i].variantItemId === 'steam_turbine') {
          this.cachedSteamTurbines.push(machines[i]);
        }
      }
    }
  }

  protected override executeCustomAction(action: PlanetTutorialStepAction): {
    ok: boolean;
    reason?: string;
  } {
    const res = super.executeCustomAction(action);
    if (res.ok && action.customTag === 'export_rocket_silo') {
      withTutorialFreeBuild(this.engine, () => {
        const machines = this.engine.getMachineListReadonly();
        for (let i = 0; i < machines.length; i++) {
          const m = machines[i];
          if (m.variantItemId !== 'rocket_silo') continue;
          const already = m.modules?.length ?? 0;
          for (let k = already; k < 3; k++) {
            this.engine.installModuleOnMachine(m.gx, m.gz, 'efficiency_module_2');
          }
        }
      });
    }
    return res;
  }

  private countMetallurgicSciencePacks(): number {
    this.ensureStructuralCacheSynced();
    let siloCargo = 0;
    const machines = this.engine.getMachineListReadonly();
    for (let i = 0; i < machines.length; i++) {
      const cargo = machines[i].siloState?.cargoInventory?.['metallurgic_science_pack'] ?? 0;
      if (cargo > 0) siloCargo += cargo;
    }
    if (this.scienceChestPos && this.metallurgicFoundryPos) {
      return (
        (this.cachedScienceChest?.outputBuffer['metallurgic_science_pack'] ?? 0) +
        (this.cachedMetallurgicFoundry?.outputBuffer['metallurgic_science_pack'] ?? 0) +
        siloCargo
      );
    }
    let total = siloCargo;
    for (let i = 0; i < machines.length; i++) {
      const m = machines[i];
      const out = m.outputBuffer['metallurgic_science_pack'] ?? 0;
      if (out > 0) total += out;
      if (m.holdingItem === 'metallurgic_science_pack') {
        total += 1;
      }
    }
    return total;
  }

  private countFoundries(): number {
    this.ensureStructuralCacheSynced();
    return this.cachedFoundryCount;
  }

  private hasActiveSteamTurbine(): boolean {
    this.ensureStructuralCacheSynced();
    for (let i = 0; i < this.cachedSteamTurbines.length; i++) {
      const m = this.cachedSteamTurbines[i];
      const snaps = this.engine.fluidNetwork.getMachineFluidSnapshots(m.id);
      for (let s = 0; s < snaps.length; s++) {
        if (snaps[s].fluidId === 'steam' && snaps[s].amount > 0) {
          return true;
        }
      }
    }
    return this.steamTurbinePositions.length > 0 && this.engine.powerSupplyMw >= 5.0;
  }

  protected checkVerificationComplete(): {
    complete: boolean;
    detail?: string;
    thought?: string;
  } {
    const packs = this.countMetallurgicSciencePacks();
    const powerEff = this.engine.powerEfficiency;
    const steamOnline = this.hasActiveSteamTurbine();

    if (packs > 0 && powerEff >= 0.9 && steamOnline) {
      return {
        complete: true,
        detail: `Lava World online! ${packs} Metallurgic science pack(s) produced at ${Math.round(powerEff * 100)}% power.`,
        thought: 'Acid neutralisation steam power, 5x5 Foundries, and Tungsten metallurgy are all running smoothly!',
      };
    }

    if (!steamOnline) {
      return {
        complete: false,
        detail: `Warming up Acid neutralisation & Steam turbines (${Math.round(powerEff * 100)}% power)...`,
        thought: 'Calcite and Sulfuric acid are generating 500 C steam to bring the turbines online.',
      };
    }

    return {
      complete: false,
      detail: `Smelting Lava & Tungsten toward first Metallurgic science pack (${packs} ready, ${Math.round(powerEff * 100)}% power)...`,
      thought: 'Tungsten ore, Carbon, Molten iron, and Molten copper are flowing into the Metallurgic Foundry.',
    };
  }

  protected buildPlanetTelemetry(): StarterTutorialPlanetTelemetry {
    const solarPct = Math.round(this.engine.surfaceProperties.solarPowerOnSurfacePct ?? 400);
    const powerEfficiencyPct = Math.round(
      Math.max(0, Math.min(1, this.engine.powerEfficiency)) * 100
    );
    return {
      planetId: 'lava_world',
      awaitingTech: this.awaitingTech,
      techGateTitle: this.getTechGateTitle(),
      autoQueuePrereqsActive: this.autoQueuePrereqsActive,
      pendingPrereqs: this.awaitingTech ? this.buildPrereqItems() : undefined,
      sciencePackLabel: 'Metallurgic',
      sciencePackCount: this.countMetallurgicSciencePacks(),
      solarPct,
      powerEfficiencyPct,
      foundryCount: this.countFoundries() || this.foundryPositions.length,
    };
  }
}
