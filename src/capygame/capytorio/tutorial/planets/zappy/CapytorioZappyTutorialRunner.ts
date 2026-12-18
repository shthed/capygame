// Zappy World (zappy_world) Autopilot Tutorial Runner — Electromagnetic Science Pack
// Pure DAG leaf in `feature-capytorio-tutorial-planet-zappy` (ZERO runtime imports from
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
  isPlanetaryOverlaySatisfied,
  type PlanetTutorialStepAction,
} from '../CapytorioPlanetTutorialBase';
import {
  ZAPPY_WORLD_REQUIRED_TECHS,
  buildZappyWorldTutorialPlan,
  type ZappyCircuitReserveSpec,
  type ZappyInserterFilterSpec,
  type ZappyModuleInstallSpec,
} from './CapytorioZappyTutorialPlanner';

const ZAPPY_PHASE_TITLES: readonly string[] = [
  'Lightning Shield & Accumulator Bank',
  'Scrap Mining, Recycling & Voiding',
  'Holmium Chemistry & Accumulators',
  'Electromagnetic Science Core',
  'Verify Live Electromagnetic Science',
];

const ZAPPY_PHASE_SUMMARIES: readonly string[] = [
  'Locate a Scrap plateau island, deploy 100% multi-tile Lightning rod protection, and build a storm Accumulator bank.',
  'Pump shoreline Heavy oil, mine Scrap, recycle into 12 products, and void excess overflow cleanly.',
  'Melt Ice into Water, crack Heavy oil into Light oil, cast Holmium plates, and assemble Accumulators.',
  'Wire 4x4 Electromagnetic plants for Electrolyte, Superconductors, Supercapacitors, and Science packs.',
  'Confirm storm harvesting, zero lightning stuns, and live Electromagnetic science pack production.',
];

export class CapytorioZappyTutorialRunner extends CapytorioPlanetTutorialBase {
  private inserterFilters: ZappyInserterFilterSpec[] = [];
  private moduleInstalls: ZappyModuleInstallSpec[] = [];
  private circuitReserves: ZappyCircuitReserveSpec[] = [];
  private foundationTiles: GridCoord[] = [];
  private scienceChestPos: GridCoord | null = null;
  private sciencePlantPos: GridCoord | null = null;
  private cachedScienceChest: CapytorioMachine | null = null;
  private cachedSciencePlant: CapytorioMachine | null = null;
  private cachedShieldPct = 100;
  private readonly attractorScratch: CapytorioMachine[] = [];

  constructor(
    engine: CapytorioFactoryEngine,
    host: StarterTutorialHost,
    planetHost: PlanetTutorialHost
  ) {
    super(engine, host, planetHost);
  }

  protected getExpectedPlanetId(): CapytorioPlanetAutopilotTutorialKind {
    return 'zappy_world';
  }

  protected getPhaseTitles(): readonly string[] {
    return ZAPPY_PHASE_TITLES;
  }

  protected getPhaseSummaries(): readonly string[] {
    return ZAPPY_PHASE_SUMMARIES;
  }

  protected getRequiredTechIds(): readonly string[] {
    return ZAPPY_WORLD_REQUIRED_TECHS;
  }

  protected getTechGateTitle(): string {
    return 'Electromagnetic Science';
  }

  protected buildPlanAndActions(): {
    ok: boolean;
    actions: PlanetTutorialStepAction[];
    blockedReason?: string;
  } {
    const plan = buildZappyWorldTutorialPlan(this.engine);
    this.batches = plan.batches;
    this.inserterFilters = plan.inserterFilters;
    this.moduleInstalls = plan.moduleInstalls;
    this.circuitReserves = plan.circuitReserves ?? [];
    this.foundationTiles = plan.foundationTiles ?? [];
    this.scienceChestPos = plan.scienceChestPos ?? null;
    this.sciencePlantPos = plan.sciencePlantPos ?? null;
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

    if (action.customTag === 'pave_foundation_bridge') {
      for (let i = 0; i < this.foundationTiles.length; i++) {
        const ft = this.foundationTiles[i];
        const existingOv = this.engine.getTileOverlayAt(ft.gx, ft.gz);
        if (isPlanetaryOverlaySatisfied(existingOv, 'foundation')) continue;
        if (this.planetHost.placeOverlayTile) {
          const ok = this.planetHost.placeOverlayTile(ft.gx, ft.gz, 'foundation');
          if (!ok) {
            return {
              ok: false,
              reason: `Could not pave Foundation tile at (${ft.gx}, ${ft.gz}).`,
            };
          }
        } else {
          const res = this.engine.placeTileOverlay('foundation', ft.gx, ft.gz, {
            freeBuild: true,
          });
          if (!res.ok) {
            return { ok: false, reason: res.reason };
          }
        }
      }
      return { ok: true };
    }

    if (action.customTag === 'configure_inserter_filters') {
      for (let i = 0; i < this.inserterFilters.length; i++) {
        const spec = this.inserterFilters[i];
        this.engine.setInserterConfigAt(spec.gx, spec.gz, {
          filterMode: spec.filterMode,
          filters: spec.filters,
        });
      }
      return { ok: true };
    }

    if (action.customTag === 'install_efficiency_modules') {
      withTutorialFreeBuild(this.engine, () => {
        for (let i = 0; i < this.moduleInstalls.length; i++) {
          const spec = this.moduleInstalls[i];
          const m = this.engine.getMachineAt(spec.gx, spec.gz);
          if (!m) continue;
          let already = 0;
          if (m.modules) {
            for (let j = 0; j < m.modules.length; j++) {
              if (m.modules[j] === spec.moduleId) already++;
            }
          }
          for (let k = already; k < spec.count; k++) {
            this.engine.installModuleOnMachine(spec.gx, spec.gz, spec.moduleId);
          }
        }
        // Wire red circuit reserve from Holmium solution storage_tank -> holmium_plate assembler
        for (let i = 0; i < this.circuitReserves.length; i++) {
          const cr = this.circuitReserves[i];
          this.engine.connectCircuitWireAt(cr.tankGx, cr.tankGz, cr.targetGx, cr.targetGz, 'red');
          this.engine.setMachineCircuitConfigAt(cr.tankGx, cr.tankGz, {
            circuitBehavior: { readContents: true },
          });
          this.engine.setMachineCircuitConfigAt(cr.targetGx, cr.targetGz, {
            circuitBehavior: {
              enableDisable: true,
              condition: {
                leftSignal: cr.fluidSignal,
                comparator: '>',
                rightConstant: cr.threshold,
              },
            },
          });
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
    this.cachedSciencePlant = this.sciencePlantPos
      ? (this.engine.getMachineAt(this.sciencePlantPos.gx, this.sciencePlantPos.gz) ?? null)
      : null;

    const machines = this.engine.getMachineListReadonly();
    const useHostShield = Boolean(this.planetHost.isTileLightningProtected);
    this.attractorScratch.length = 0;
    if (!useHostShield) {
      for (let i = 0; i < machines.length; i++) {
        const pv = machines[i].variantItemId ?? '';
        if (pv === 'lightning_rod' || pv === 'lightning_collector') {
          this.attractorScratch.push(machines[i]);
        }
      }
    }

    let total = 0;
    let protectedCount = 0;
    for (let i = 0; i < machines.length; i++) {
      const m = machines[i];
      const v = m.variantItemId ?? '';
      if (v === 'lightning_rod' || v === 'lightning_collector') continue;
      total++;
      let isProt = false;
      if (this.planetHost.isTileLightningProtected) {
        isProt = this.planetHost.isTileLightningProtected(m.gx, m.gz);
      } else {
        for (let j = 0; j < this.attractorScratch.length; j++) {
          const p = this.attractorScratch[j];
          const isCol = p.variantItemId === 'lightning_collector';
          const off = isCol ? 0.5 : 0;
          const rSq = isCol ? 625 : 225;
          const dx = m.gx - (p.gx + off);
          const dz = m.gz - (p.gz + off);
          if (dx * dx + dz * dz <= rSq) {
            isProt = true;
            break;
          }
        }
      }
      if (isProt) protectedCount++;
    }
    this.cachedShieldPct = total === 0 ? 100 : Math.round((protectedCount / total) * 100);
  }

  private countElectromagneticSciencePacks(): number {
    this.ensureStructuralCacheSynced();
    let siloCargo = 0;
    const machines = this.engine.getMachineListReadonly();
    for (let i = 0; i < machines.length; i++) {
      const cargo = machines[i].siloState?.cargoInventory?.['electromagnetic_science_pack'] ?? 0;
      if (cargo > 0) siloCargo += cargo;
    }
    if (this.scienceChestPos && this.sciencePlantPos) {
      return (
        (this.cachedScienceChest?.outputBuffer['electromagnetic_science_pack'] ?? 0) +
        (this.cachedSciencePlant?.outputBuffer['electromagnetic_science_pack'] ?? 0) +
        siloCargo
      );
    }
    let total = siloCargo;
    for (let i = 0; i < machines.length; i++) {
      const m = machines[i];
      const out = m.outputBuffer['electromagnetic_science_pack'] ?? 0;
      if (out > 0) total += out;
      if (m.holdingItem === 'electromagnetic_science_pack') {
        total += 1;
      }
    }
    return total;
  }

  private computeLightningProtectionPct(): number {
    this.ensureStructuralCacheSynced();
    return this.cachedShieldPct;
  }

  protected checkVerificationComplete(): {
    complete: boolean;
    detail?: string;
    thought?: string;
  } {
    const packs = this.countElectromagneticSciencePacks();
    if (packs > 0) {
      const shieldPct = this.computeLightningProtectionPct();
      if (shieldPct >= 100) {
        return {
          complete: true,
          detail: `Zappy World online! ${packs} Electromagnetic science pack(s) crafted with ${shieldPct}% lightning protection.`,
          thought: 'Scrap recycling, Holmium chemistry, and 4x4 Electromagnetic plants are thriving under full storm shielding!',
        };
      }
      const powerEff = this.engine.powerEfficiency;
      return {
        complete: false,
        detail: `Recycling Scrap & refining Holmium toward first Electromagnetic science pack (${packs} ready, Shield ${shieldPct}%, Power ${Math.round(powerEff * 100)}%)...`,
        thought: 'Recyclers are extracting Holmium ore, Ice, Stone, Batteries, and salvaged components while voiding excess.',
      };
    }

    const powerEff = this.engine.powerEfficiency;
    const shieldPct = this.computeLightningProtectionPct();
    return {
      complete: false,
      detail: `Recycling Scrap & refining Holmium toward first Electromagnetic science pack (0 ready, Shield ${shieldPct}%, Power ${Math.round(powerEff * 100)}%)...`,
      thought: 'Recyclers are extracting Holmium ore, Ice, Stone, Batteries, and salvaged components while voiding excess.',
    };
  }

  protected buildPlanetTelemetry(): StarterTutorialPlanetTelemetry {
    const solarPct = Math.round(this.engine.surfaceProperties.solarPowerOnSurfacePct ?? 20);
    const powerEfficiencyPct = Math.round(
      Math.max(0, Math.min(1, this.engine.powerEfficiency)) * 100
    );
    const storm = this.planetHost.getStormPhase ? this.planetHost.getStormPhase() : null;
    return {
      planetId: 'zappy_world',
      awaitingTech: this.awaitingTech,
      techGateTitle: this.getTechGateTitle(),
      autoQueuePrereqsActive: this.autoQueuePrereqsActive,
      pendingPrereqs: this.awaitingTech ? this.buildPrereqItems() : undefined,
      sciencePackLabel: 'Electromagnetic',
      sciencePackCount: this.countElectromagneticSciencePacks(),
      solarPct,
      powerEfficiencyPct,
      lightningProtectedPct: this.computeLightningProtectionPct(),
      stormActive: storm ? storm.stormActive : undefined,
    };
  }
}
