// Swamp World (swamp_world) Autopilot Tutorial Runner — Agricultural Science Pack
// Pure DAG leaf in `feature-capytorio-tutorial-planet-swamp` (ZERO runtime imports from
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
  SWAMP_WORLD_REQUIRED_TECHS,
  buildSwampWorldTutorialPlan,
  type SwampCircuitLinkSpec,
  type SwampInitialStockSpec,
  type SwampInserterConfigSpec,
} from './CapytorioSwampTutorialPlanner';

const SWAMP_PHASE_TITLES: readonly string[] = [
  'Marsh Water & Heating Tower Power',
  'Orchards, Soil Overlays & Seed Loops',
  'Spoilage Bootstrap & Bio-Nectar Loop',
  'Swamp Pup Breeding & Agricultural Science',
  'Verify Live Agricultural Science',
];

const SWAMP_PHASE_SUMMARIES: readonly string[] = [
  'Pump marsh water, place 50% Solar bootstrap panels, and bring up twin Heating towers with 500 C Steam turbines.',
  'Lay Artificial yuzu and lotus soil beneath 4 Agricultural towers with +50% productivity closed seed return loops.',
  'Wire the electric Spoilage nutrient bootstrap, Bio-nectar core, Rocket fuel boiler feed, and universal spoilage purge.',
  'Build the circuit-guarded Swamp pup breeder and fresh Agricultural science pack Biochamber.',
  'Confirm live orchard harvesting, 500 C thermal steam power, and fresh Agricultural science pack production.',
];

export class CapytorioSwampTutorialRunner extends CapytorioPlanetTutorialBase {
  private inserterConfigs: SwampInserterConfigSpec[] = [];
  private circuitLinks: SwampCircuitLinkSpec[] = [];
  private initialStocks: SwampInitialStockSpec[] = [];
  private scienceChestPos: GridCoord | null = null;
  private scienceBiochamberPos: GridCoord | null = null;
  private heatExchangerPos: GridCoord | null = null;
  private steamTurbinePositions: GridCoord[] = [];
  private biochamberPositions: GridCoord[] = [];

  private cachedScienceChest: CapytorioMachine | null = null;
  private cachedScienceBiochamber: CapytorioMachine | null = null;
  private cachedHeatExchanger: CapytorioMachine | null = null;
  private cachedBiochamberCount = 0;
  private readonly cachedSteamTurbines: CapytorioMachine[] = [];

  constructor(
    engine: CapytorioFactoryEngine,
    host: StarterTutorialHost,
    planetHost: PlanetTutorialHost
  ) {
    super(engine, host, planetHost);
  }

  protected getExpectedPlanetId(): CapytorioPlanetAutopilotTutorialKind {
    return 'swamp_world';
  }

  protected getPhaseTitles(): readonly string[] {
    return SWAMP_PHASE_TITLES;
  }

  protected getPhaseSummaries(): readonly string[] {
    return SWAMP_PHASE_SUMMARIES;
  }

  protected getRequiredTechIds(): readonly string[] {
    return SWAMP_WORLD_REQUIRED_TECHS;
  }

  protected getTechGateTitle(): string {
    return 'Agricultural Science';
  }

  protected buildPlanAndActions(): {
    ok: boolean;
    actions: PlanetTutorialStepAction[];
    blockedReason?: string;
  } {
    const plan = buildSwampWorldTutorialPlan(this.engine);
    this.batches = plan.batches;
    this.inserterConfigs = plan.inserterConfigs;
    this.circuitLinks = plan.circuitLinks;
    this.initialStocks = plan.initialStocks;
    this.scienceChestPos = plan.scienceChestPos ?? null;
    this.scienceBiochamberPos = plan.scienceBiochamberPos ?? null;
    this.heatExchangerPos = plan.heatExchangerPos ?? null;
    this.steamTurbinePositions = plan.steamTurbinePositions;
    this.biochamberPositions = plan.biochamberPositions;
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

    if (action.customTag === 'configure_swamp_controls') {
      this.applyPlanetControlSpecs(this.inserterConfigs, this.circuitLinks, this.initialStocks);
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
      return { ok: true };
    }

    return super.executeCustomAction(action);
  }

  protected override onTopologyChanged(_topoRev: number): void {
    this.cachedScienceChest = this.scienceChestPos
      ? (this.engine.getMachineAt(this.scienceChestPos.gx, this.scienceChestPos.gz) ?? null)
      : null;
    this.cachedScienceBiochamber = this.scienceBiochamberPos
      ? (this.engine.getMachineAt(this.scienceBiochamberPos.gx, this.scienceBiochamberPos.gz) ??
        null)
      : null;
    this.cachedHeatExchanger = this.heatExchangerPos
      ? (this.engine.getMachineAt(this.heatExchangerPos.gx, this.heatExchangerPos.gz) ?? null)
      : null;

    let bioCount = 0;
    if (this.biochamberPositions.length > 0) {
      for (let i = 0; i < this.biochamberPositions.length; i++) {
        const pos = this.biochamberPositions[i];
        if (this.engine.getMachineAt(pos.gx, pos.gz)?.variantItemId === 'biochamber') bioCount++;
      }
    } else {
      const machines = this.engine.getMachineListReadonly();
      for (let i = 0; i < machines.length; i++) {
        if (machines[i].variantItemId === 'biochamber') bioCount++;
      }
    }
    this.cachedBiochamberCount = bioCount;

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

  private countAgriculturalSciencePacks(): number {
    this.ensureStructuralCacheSynced();
    let siloCargo = 0;
    const machines = this.engine.getMachineListReadonly();
    for (let i = 0; i < machines.length; i++) {
      const cargo = machines[i].siloState?.cargoInventory?.['agricultural_science_pack'] ?? 0;
      if (cargo > 0) siloCargo += cargo;
    }
    if (this.scienceChestPos && this.scienceBiochamberPos) {
      const fastCount =
        (this.cachedScienceChest?.outputBuffer['agricultural_science_pack'] ?? 0) +
        (this.cachedScienceBiochamber?.outputBuffer['agricultural_science_pack'] ?? 0) +
        siloCargo;
      if (fastCount > 0) return fastCount;
    }
    let total = siloCargo;
    for (let i = 0; i < machines.length; i++) {
      const m = machines[i];
      const out = m.outputBuffer['agricultural_science_pack'] ?? 0;
      if (out > 0) total += out;
      if (m.holdingItem === 'agricultural_science_pack') total += 1;
    }
    return total;
  }

  private isThermalSteamOnline(): boolean {
    this.ensureStructuralCacheSynced();
    const hxTemp = this.cachedHeatExchanger?.temperatureC ?? 0;
    for (let i = 0; i < this.cachedSteamTurbines.length; i++) {
      const snaps = this.engine.fluidNetwork.getMachineFluidSnapshots(
        this.cachedSteamTurbines[i].id
      );
      for (let s = 0; s < snaps.length; s++) {
        if (snaps[s].fluidId === 'steam' && snaps[s].amount > 0) {
          return true;
        }
      }
    }
    return hxTemp >= 490 && this.engine.powerSupplyMw >= 1.5;
  }

  protected checkVerificationComplete(): {
    complete: boolean;
    detail?: string;
    thought?: string;
  } {
    const packs = this.countAgriculturalSciencePacks();
    const powerEff = this.engine.powerEfficiency;
    const steamOnline = this.isThermalSteamOnline();
    const harvested = this.engine.swampWorldKernel?.getTelemetry().totalFruitHarvested ?? 0;
    const orchardsVerified = harvested > 0 || !this.engine.swampWorldKernel;

    if (packs > 0 && steamOnline && powerEff >= 0.9 && orchardsVerified) {
      return {
        complete: true,
        detail: `Swamp World online! ${packs} fresh Agricultural science pack(s) crafted at ${Math.round(powerEff * 100)}% thermal power.`,
        thought:
          'Orchards, Biochambers, Spoilage incineration, and Swamp pup breeding are running in a self-sustaining loop!',
      };
    }

    if (!steamOnline) {
      const hxTemp = Math.round(this.cachedHeatExchanger?.temperatureC ?? 24);
      return {
        complete: false,
        detail: `Heating tower warming Heat exchanger (${hxTemp} C / 500 C, ${packs} science ready)...`,
        thought:
          'Rocket fuel is heating the boiler toward 500 C while Biochambers craft Bio-nectar and Agricultural science packs.',
      };
    }

    return {
      complete: false,
      detail: `Cultivating orchards & breeding Swamp pups (${packs} Agricultural science ready, ${harvested} fruit harvested)...`,
      thought:
        'Agricultural towers are harvesting fresh Yuzu melons and Lotus nuts to keep the Biochambers and Pup loop thriving.',
    };
  }

  protected buildPlanetTelemetry(): StarterTutorialPlanetTelemetry {
    const solarPct = Math.round(this.engine.surfaceProperties.solarPowerOnSurfacePct ?? 50);
    const powerEfficiencyPct = Math.round(
      Math.max(0, Math.min(1, this.engine.powerEfficiency)) * 100
    );
    const spoilagePurgedCount =
      this.engine.spoilageSystem.totalItemsSpoiled ??
      this.engine.swampWorldKernel?.getTelemetry().totalItemsSpoiled ??
      0;
    return {
      planetId: 'swamp_world',
      awaitingTech: this.awaitingTech,
      techGateTitle: this.getTechGateTitle(),
      autoQueuePrereqsActive: this.autoQueuePrereqsActive,
      pendingPrereqs: this.awaitingTech ? this.buildPrereqItems() : undefined,
      sciencePackLabel: 'Agricultural',
      sciencePackCount: this.countAgriculturalSciencePacks(),
      solarPct,
      powerEfficiencyPct,
      biochamberCount: this.cachedBiochamberCount || this.biochamberPositions.length,
      spoilagePurgedCount,
    };
  }
}
