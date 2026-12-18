/**
 * Space Platform Interplanetary Transport Ship Autopilot Tutorial Runner.
 * Isolated inside the lazy `feature-capytorio-tutorial-spaceship` Rollup chunk.
 *
 * INVARIANTS:
 * - Zero static imports from `feature-capytorio-space` (type-only contracts only).
 * - Zero mutations to `engine.unlockedTechs`; never leaves `freeBuildMode === true`.
 * - Preserves `space_platform_1` (stationary White Science station) by adopting/creating
 *   a dedicated transport platform (`Capy Transport Ship`).
 * - Leaves an automated `capys_world <-> lava_world` schedule (`tutorialScheduleBypass: true`)
 *   running cleanly after completion, Take Over, and Save/Load.
 */

import type { CapytorioFactoryEngine } from '../../sim/CapytorioFactoryEngine';
import type {
  CapytorioSpaceLocationId,
  CapytorioSpacePlatformSnapshot,
} from '../../space/CapytorioSpaceContracts';
import type {
  CapytorioAutopilotRunner,
  SpaceShipTutorialHost,
  StarterTutorialHost,
  StarterTutorialSnapshot,
  StarterTutorialSpaceShipTelemetry,
  StarterTutorialSpeed,
  StarterTutorialStatus,
  StarterTutorialTargetBeacon,
  StarterTutorialWalkTarget,
} from '../CapytorioTutorialRunnerCore';
import {
  TRANSPORT_SHIP_DEFAULT_NAME,
  ensureCapysWorldOrbitalPad,
  ensureSiloStarterCargo,
  placeOrAdoptSpaceShipEntity,
  planTransportShipDeck,
  type CapysWorldOrbitalPadPlan,
  type SpaceShipBuildPhaseId,
  type SpaceShipEntitySpec,
  type TransportShipDeckPlan,
} from './CapytorioSpaceShipTutorialPlanner';

interface UndoPhaseRecord {
  label: string;
  phaseIndex: number;
  undoEntries: number;
}

const PHASE_TITLES: readonly string[] = [
  '1. Hull, Solar Wings & Cargo Bay',
  '2. Bow Turrets & Asteroid Defense',
  '3. Propellant Chemistry',
  '4. Twin Stern Thrusters',
  '5. Orbital Requests & Round-Trip Flight',
];

const PHASE_SUMMARIES: readonly string[] = [
  'Expand the conductive platform deck, mount 22 solar panels (zero poles needed), and attach a 4x4 Cargo Bay to the Hub.',
  'Install 3 bow gun turrets fed by perimeter asteroid collectors, a shared chunk carousel, and an onboard iron ammo line.',
  'Build Carbonic and Oxide crushers feeding isolated Water, Thruster Fuel, and Thruster Oxidizer chemical plants.',
  'Mount twin daisy-chained 4x5 stern thrusters on separate Fuel and Oxidizer pipes and charge propellant tanks.',
  'Adopt or place Capys World Rocket Silo & Landing Pad, launch cargo, and fly an automated Capys <-> Lava round-trip.',
];

const PHASE_THOUGHTS: readonly string[] = [
  'Space platform foundations conduct power across the entire hull, so solar wings power every deck machine with zero electric poles.',
  'A closed asteroid-chunk carousel lets every collector feed Metallic, Carbonic, and Oxide crushers without ever deadlocking on one chunk type.',
  'Keeping Water on the north header, Fuel on the port pipe, and Oxidizer on the starboard pipe guarantees zero fluid mixing under high thrust.',
  'Adjacent 4x5 stern thrusters automatically daisy-chain both propellants laterally, doubling thrust from just two short pipes.',
  'With orbital requests and a 2-stop schedule armed, your transport ship shuttles science packs automatically even after you Take Over.',
];

export function formatSpaceLocationLabel(loc: CapytorioSpaceLocationId | null | undefined): string {
  switch (loc) {
    case 'capys_world':
      return 'Capys World';
    case 'lava_world':
      return 'Lava World';
    case 'zappy_world':
      return 'Zappy World';
    case 'swamp_world':
      return 'Swamp World';
    case 'penguin_world':
      return 'Penguin World';
    case 'solar_system_edge':
      return 'Solar System Edge';
    case 'booped_planet':
      return 'Booped Planet';
    default:
      return 'Deep Space';
  }
}

export class CapytorioSpaceShipTutorialRunner implements CapytorioAutopilotRunner {
  private readonly plan: TransportShipDeckPlan;
  private readonly phaseEntities: Record<SpaceShipBuildPhaseId, SpaceShipEntitySpec[]>;

  private status: StarterTutorialStatus = 'idle';
  private speed: StarterTutorialSpeed = 1;
  private phaseIndex = 0;
  private actionDetail = 'Preparing Space Platform Transport Ship...';
  private actionThought = PHASE_THOUGHTS[0];
  private blockedReason: string | null = null;

  private platformSurfaceId: string | null = null;
  private platformEngine: CapytorioFactoryEngine | null = null;
  private capysPadPlan: CapysWorldOrbitalPadPlan | null = null;

  private foundationCursor = 0;
  private entityCursor = 0;
  private buildActionAccumSec = 0;
  private machinesPlaced = 0;

  private primedPropellantChunks = false;
  private propellantReady = false;
  private orbitalLogisticsWired = false;
  private cargoLaunched = false;
  private scheduleArmed = false;
  private visitedLavaWorld = false;
  private returnedToCapysWorld = false;
  private transitMonitorSec = 0;
  private snapshotEmitAccumSec = 0;

  private readonly undoStack: UndoPhaseRecord[] = [];
  private activeUndoRecord: UndoPhaseRecord | null = null;
  private initialUndoCount = 0;
  private targetBeacon: StarterTutorialTargetBeacon | null = null;
  private readonly seenFluidSegsScratch = new Set<number>();
  private readonly propellantScratch = { fuelTotal: 0, oxTotal: 0 };

  constructor(
    private readonly capysEngine: CapytorioFactoryEngine,
    private readonly host: StarterTutorialHost,
    private readonly spaceShipHost: SpaceShipTutorialHost
  ) {
    this.plan = planTransportShipDeck();
    this.phaseEntities = {
      hull_and_power: [],
      bow_defense: [],
      propellant_plant: [],
      stern_thrusters: [],
      orbital_logistics: [],
    };
    for (let i = 0; i < this.plan.entities.length; i++) {
      const spec = this.plan.entities[i];
      this.phaseEntities[spec.phase].push(spec);
    }
  }

  public start(): StarterTutorialSnapshot {
    this.status = 'running';
    this.phaseIndex = 0;
    this.blockedReason = null;
    this.foundationCursor = 0;
    this.entityCursor = 0;
    this.buildActionAccumSec = 0;
    this.machinesPlaced = 0;
    this.primedPropellantChunks = false;
    this.propellantReady = false;
    this.orbitalLogisticsWired = false;
    this.cargoLaunched = false;
    this.scheduleArmed = false;
    this.visitedLavaWorld = false;
    this.returnedToCapysWorld = false;
    this.transitMonitorSec = 0;
    this.undoStack.length = 0;
    this.activeUndoRecord = null;
    this.initialUndoCount = 0;
    this.capysPadPlan = null;

    void this.spaceShipHost.ensureSpaceTierAttached?.();
    const ensured = this.spaceShipHost.ensureOrCreateTransportPlatform(TRANSPORT_SHIP_DEFAULT_NAME, {
      preferExactName: false,
    });
    if (!ensured) {
      this.status = 'blocked';
      this.blockedReason = 'Space Platform tier is unavailable. Launch a Space Platform first.';
      this.actionDetail = this.blockedReason;
      const snap = this.getSnapshot();
      this.host.onSnapshotChanged?.(snap);
      return snap;
    }

    this.platformSurfaceId = ensured.surfaceId;
    this.platformEngine = ensured.engine;
    this.initialUndoCount = ensured.engine.getUndoCount();
    this.spaceShipHost.openRemoteViewSurface?.(ensured.surfaceId);
    this.actionDetail = 'Expanding conductive space platform hull...';
    this.actionThought = PHASE_THOUGHTS[0];
    this.activeUndoRecord = {
      label: PHASE_TITLES[0],
      phaseIndex: 0,
      undoEntries: 0,
    };

    const snap = this.getSnapshot();
    this.host.onPhaseAdvanced?.(0, PHASE_TITLES[0]);
    this.host.onSnapshotChanged?.(snap);
    return snap;
  }

  public tick(dtSeconds: number): StarterTutorialSnapshot | void {
    if (this.status !== 'running') return;
    if (!this.platformSurfaceId || !this.platformEngine) {
      this.status = 'blocked';
      this.blockedReason = 'Transport ship platform surface lost.';
      const snap = this.getSnapshot();
      this.host.onSnapshotChanged?.(snap);
      return snap;
    }

    const dt = Number.isFinite(dtSeconds) ? Math.max(0, Math.min(0.5, dtSeconds)) : 0;
    if (dt <= 0) return;

    const scaledDt = dt * this.speed;
    this.buildActionAccumSec = Math.min(this.buildActionAccumSec + scaledDt, 0.5);
    this.snapshotEmitAccumSec += dt;

    if (this.phaseIndex === 0) {
      this.stepPhaseHullAndPower();
    } else if (this.phaseIndex === 1) {
      this.stepEntityPhase('bow_defense', 2, 'Building bow gun turrets & asteroid ammo line...');
    } else if (this.phaseIndex === 2) {
      this.stepEntityPhase('propellant_plant', 3, 'Plumbing isolated Water, Fuel & Oxidizer plants...');
    } else if (this.phaseIndex === 3) {
      this.stepPhaseSternThrusters(scaledDt);
    } else if (this.phaseIndex === 4) {
      this.stepPhaseOrbitalAndFlight(scaledDt);
    }

    if (
      this.getStatus() === 'completed' ||
      this.getStatus() === 'blocked' ||
      this.snapshotEmitAccumSec >= 0.25
    ) {
      this.snapshotEmitAccumSec = 0;
      const snap = this.getSnapshot();
      this.host.onSnapshotChanged?.(snap);
      return snap;
    }
  }

  private stepPhaseHullAndPower(): void {
    if (!this.platformSurfaceId || !this.platformEngine) return;

    // 1. Expand foundation tiles in smooth bursts scaled by tutorial speed
    if (this.foundationCursor < this.plan.foundationOrder.length) {
      const tilesPerTick = this.speed >= 4 ? 64 : this.speed >= 2 ? 32 : 16;
      let placedNow = 0;
      while (
        this.foundationCursor < this.plan.foundationOrder.length &&
        placedNow < tilesPerTick
      ) {
        const coord = this.plan.foundationOrder[this.foundationCursor++];
        if (!this.spaceShipHost.hasFoundationAt?.(this.platformSurfaceId, coord.gx, coord.gz, 1, 1)) {
          this.spaceShipHost.placeFoundationTile(this.platformSurfaceId, coord.gx, coord.gz);
        }
        placedNow++;
      }
      if (this.foundationCursor >= this.plan.foundationOrder.length) {
        this.buildActionAccumSec = 0;
      }
      const pct = Math.round((this.foundationCursor / Math.max(1, this.plan.foundationOrder.length)) * 100);
      this.actionDetail = `Expanding conductive hull foundation (${pct}%)...`;
      return;
    }

    // 2. Place Cargo Bay and 22x Solar Panels
    this.stepEntityPhase('hull_and_power', 1, 'Mounting Cargo Bay & 22x Solar Wings...');
  }

  private placeBurstWithHistoryBatch(
    list: readonly SpaceShipEntitySpec[],
    stepInterval: number,
    maxPerTick: number,
    batchLabel: string
  ): void {
    if (!this.platformEngine) return;
    if (this.entityCursor >= list.length || this.buildActionAccumSec < stepInterval) return;

    const undoBefore = this.platformEngine.getUndoCount();
    const openedBatch = !this.platformEngine.isInHistoryBatch();
    if (openedBatch) {
      this.platformEngine.beginHistoryBatch(batchLabel);
    }
    let builtThisTick = 0;
    try {
      while (
        this.entityCursor < list.length &&
        this.buildActionAccumSec >= stepInterval &&
        builtThisTick < maxPerTick
      ) {
        this.buildActionAccumSec -= stepInterval;
        const spec = list[this.entityCursor++];
        const before = this.platformEngine.getMachineAt(spec.gx, spec.gz);
        const ok = placeOrAdoptSpaceShipEntity(this.platformEngine, spec);
        if (ok) {
          const after = this.platformEngine.getMachineAt(spec.gx, spec.gz);
          if (!before && after) {
            this.machinesPlaced++;
            this.host.onMachinePlaced?.(spec.gx, spec.gz, after.type);
          }
          this.targetBeacon = {
            gx: spec.gx,
            gz: spec.gz,
            kind: 'build',
          };
        }
        builtThisTick++;
      }
    } finally {
      if (openedBatch) {
        this.platformEngine.commitHistoryBatch();
      }
    }

    const undoDelta = Math.max(0, this.platformEngine.getUndoCount() - undoBefore);
    if (undoDelta > 0) {
      if (!this.activeUndoRecord || this.activeUndoRecord.phaseIndex !== this.phaseIndex) {
        this.activeUndoRecord = {
          label: PHASE_TITLES[this.phaseIndex] ?? `Phase ${this.phaseIndex + 1}`,
          phaseIndex: this.phaseIndex,
          undoEntries: 0,
        };
      }
      this.activeUndoRecord.undoEntries += undoDelta;
    }
  }

  private stepEntityPhase(
    phaseKey: SpaceShipBuildPhaseId,
    nextPhaseIndex: number,
    verbLabel: string
  ): void {
    if (!this.platformEngine) return;
    const list = this.phaseEntities[phaseKey];
    const stepInterval = this.speed >= 4 ? 0.04 : this.speed >= 2 ? 0.08 : 0.14;
    const maxPerTick = this.speed >= 4 ? 8 : this.speed >= 2 ? 4 : 2;
    this.placeBurstWithHistoryBatch(
      list,
      stepInterval,
      maxPerTick,
      PHASE_TITLES[this.phaseIndex] ?? 'Space Ship Build'
    );

    this.actionDetail = `${verbLabel} (${Math.min(this.entityCursor, list.length)}/${list.length})`;

    if (this.entityCursor >= list.length) {
      this.advanceToPhase(nextPhaseIndex);
    }
  }

  private stepPhaseSternThrusters(scaledDt: number): void {
    if (!this.platformEngine) return;
    const list = this.phaseEntities.stern_thrusters;
    if (this.entityCursor < list.length) {
      const stepInterval = this.speed >= 4 ? 0.04 : this.speed >= 2 ? 0.08 : 0.14;
      const maxPerTick = this.speed >= 4 ? 8 : this.speed >= 2 ? 4 : 2;
      this.placeBurstWithHistoryBatch(list, stepInterval, maxPerTick, PHASE_TITLES[3]);
      this.actionDetail = `Installing twin stern thrusters & propellant pipes (${Math.min(this.entityCursor, list.length)}/${list.length})...`;
      return;
    }

    // Seed a starter handful of asteroid chunks into collectors once and wire Factorio 2.0
    // whole-belt sushi-carousel caps + crusher return-loop priority gates so long routes never jam.
    if (!this.primedPropellantChunks) {
      this.primedPropellantChunks = true;
      const carouselSensor = this.platformEngine.getMachineAt(10, -2);
      if (carouselSensor) {
        this.platformEngine.setMachineCircuitConfigAt(carouselSensor.gx, carouselSensor.gz, {
          circuitBehavior: {
            readContents: true,
            beltReadMode: 'whole_belt',
          },
        });
        const collectorCaps: ReadonlyArray<{
          gx: number;
          gz: number;
          signal: 'metallic_asteroid_chunk' | 'carbonic_asteroid_chunk' | 'oxide_asteroid_chunk';
        }> = [
          { gx: 11, gz: -8, signal: 'metallic_asteroid_chunk' },
          { gx: 11, gz: -2, signal: 'carbonic_asteroid_chunk' },
          { gx: 11, gz: 4, signal: 'oxide_asteroid_chunk' },
        ];
        for (let i = 0; i < collectorCaps.length; i++) {
          const cap = collectorCaps[i];
          this.platformEngine.connectCircuitWireAt(
            carouselSensor.gx,
            carouselSensor.gz,
            cap.gx,
            cap.gz,
            'green'
          );
          this.platformEngine.setMachineCircuitConfigAt(cap.gx, cap.gz, {
            circuitBehavior: {
              enableDisable: true,
              condition: {
                leftSignal: cap.signal,
                comparator: '<',
                rightConstant: 16,
              },
            },
          });
        }
      }
      const crusherPriorityLinks: ReadonlyArray<{
        beltGx: number;
        beltGz: number;
        insGx: number;
        insGz: number;
        signal: 'metallic_asteroid_chunk' | 'carbonic_asteroid_chunk' | 'oxide_asteroid_chunk';
      }> = [
        { beltGx: 6, beltGz: -11, insGx: 8, insGz: -8, signal: 'metallic_asteroid_chunk' },
        { beltGx: 6, beltGz: -6, insGx: 8, insGz: -3, signal: 'carbonic_asteroid_chunk' },
        { beltGx: 6, beltGz: 1, insGx: 8, insGz: 4, signal: 'oxide_asteroid_chunk' },
      ];
      for (let i = 0; i < crusherPriorityLinks.length; i++) {
        const lk = crusherPriorityLinks[i];
        if (
          this.platformEngine.getMachineAt(lk.beltGx, lk.beltGz) &&
          this.platformEngine.getMachineAt(lk.insGx, lk.insGz)
        ) {
          this.platformEngine.setMachineCircuitConfigAt(lk.beltGx, lk.beltGz, {
            circuitBehavior: {
              readContents: true,
              beltReadMode: 'whole_belt',
            },
          });
          this.platformEngine.connectCircuitWireAt(lk.beltGx, lk.beltGz, lk.insGx, lk.insGz, 'red');
          this.platformEngine.setMachineCircuitConfigAt(lk.insGx, lk.insGz, {
            circuitBehavior: {
              enableDisable: true,
              condition: {
                leftSignal: lk.signal,
                comparator: '<',
                rightConstant: 1,
              },
            },
          });
        }
      }
      const machines = this.platformEngine.getMachineListReadonly();
      let collectorIdx = 0;
      for (let i = 0; i < machines.length; i++) {
        const m = machines[i];
        if (m.variantItemId !== 'asteroid_collector') continue;
        if (collectorIdx === 0) {
          m.outputBuffer.metallic_asteroid_chunk =
            (m.outputBuffer.metallic_asteroid_chunk ?? 0) + 12;
        } else if (collectorIdx === 1) {
          m.outputBuffer.carbonic_asteroid_chunk =
            (m.outputBuffer.carbonic_asteroid_chunk ?? 0) + 12;
        } else {
          m.outputBuffer.oxide_asteroid_chunk = (m.outputBuffer.oxide_asteroid_chunk ?? 0) + 12;
        }
        collectorIdx++;
      }
    }

    // Wait until both thrusters have live propellant pressure AND bow turrets have ammo loaded
    this.transitMonitorSec += scaledDt;
    const { fuelTotal, oxTotal } = this.measureThrusterPropellants();
    let bowAmmo = 0;
    const shipMachines = this.platformEngine.getMachineListReadonly();
    for (let i = 0; i < shipMachines.length; i++) {
      const m = shipMachines[i];
      if (m.variantItemId === 'gun_turret') {
        bowAmmo +=
          (m.inputBuffer.firearm_magazine ?? 0) +
          (m.inputBuffer.piercing_rounds_magazine ?? 0) +
          (m.inputBuffer.uranium_rounds_magazine ?? 0);
      }
    }
    this.actionDetail = `Charging thrusters & bow turrets (Fuel ${Math.round(fuelTotal)} · Ox ${Math.round(oxTotal)} · Ammo ${bowAmmo})...`;

    if ((fuelTotal >= 150 && oxTotal >= 150 && bowAmmo >= 2) || this.transitMonitorSec >= 35) {
      this.propellantReady = true;
      this.transitMonitorSec = 0;
      this.advanceToPhase(4);
    }
  }

  private stepPhaseOrbitalAndFlight(scaledDt: number): void {
    if (!this.platformSurfaceId || !this.platformEngine) return;

    // Step 5A: Adopt or place Capys World Rocket Silo & Cargo Landing Pad + configure orbital requests
    if (!this.orbitalLogisticsWired) {
      this.capysPadPlan = ensureCapysWorldOrbitalPad(this.capysEngine);
      if (!this.capysPadPlan) {
        this.status = 'blocked';
        this.blockedReason = 'Could not locate or build Rocket Silo and Cargo Landing Pad on Capys World.';
        this.actionDetail = this.blockedReason;
        return;
      }

      this.spaceShipHost.setPlatformOrbitalRequests(
        this.platformSurfaceId,
        this.plan.platformOrbitalRequests
      );
      this.spaceShipHost.setLandingPadOrbitalRequests(
        this.plan.landingPadOrbitalRequests,
        this.capysPadPlan.landingPadGx,
        this.capysPadPlan.landingPadGz
      );
      this.orbitalLogisticsWired = true;
      this.actionDetail = this.capysPadPlan.siloAdopted
        ? 'Adopted Capys World Rocket Silo & wired orbital science requests...'
        : 'Placed Capys World Rocket Silo & Landing Pad and wired orbital requests...';
      return;
    }

    // Step 5B: Launch starter cargo payload from Rocket Silo to the Transport Ship Hub
    if (!this.cargoLaunched && this.capysPadPlan) {
      ensureSiloStarterCargo(
        this.capysEngine,
        this.capysPadPlan.siloGx,
        this.capysPadPlan.siloGz,
        [
          { itemId: 'space_platform_foundation', count: 20 },
          { itemId: 'firearm_magazine', count: 10 },
        ]
      );
      this.spaceShipHost.launchSiloCargo(
        this.capysPadPlan.siloGx,
        this.capysPadPlan.siloGz,
        this.platformSurfaceId
      );
      this.cargoLaunched = true;
      this.actionDetail = 'Launched orbital cargo rocket to Transport Ship Hub...';
      return;
    }

    // Step 5C: Arm 2-stop Capys <-> Lava schedule with tutorialScheduleBypass: true
    if (!this.scheduleArmed) {
      const schedOk = this.spaceShipHost.setPlatformSchedule(
        this.platformSurfaceId,
        this.plan.routeStops,
        false,
        true
      );
      if (!schedOk) {
        this.status = 'blocked';
        this.blockedReason = 'Could not arm interplanetary schedule on the Transport Ship.';
        this.actionDetail = this.blockedReason;
        return;
      }
      this.scheduleArmed = true;
      this.transitMonitorSec = 0;
      this.actionDetail = 'Armed Capys World <-> Lava World interplanetary schedule...';
      return;
    }

    // Step 5D: Monitor live outbound transit -> Lava World arrival -> return to Capys World
    this.transitMonitorSec += scaledDt;
    const pSnap = this.spaceShipHost.getPlatformSnapshot(this.platformSurfaceId);
    if (!pSnap) {
      this.status = 'blocked';
      this.blockedReason = 'Transport ship platform surface lost.';
      this.actionDetail = this.blockedReason;
      return;
    }

    if (pSnap.locationPlanetId === 'lava_world') {
      this.visitedLavaWorld = true;
    }
    if (this.visitedLavaWorld && pSnap.locationPlanetId === 'capys_world' && !pSnap.inTransit) {
      this.returnedToCapysWorld = true;
    }

    if (this.returnedToCapysWorld) {
      this.commitActiveUndoRecord();
      this.status = 'completed';
      this.targetBeacon = null;
      this.actionDetail =
        'Interplanetary Transport Ship completed Capys <-> Lava round-trip and is running autonomously!';
      const finalSnap = this.getSnapshot();
      this.host.onCompleted?.(finalSnap);
      return;
    }

    if (pSnap.inTransit) {
      const pct = Math.round(pSnap.transitProgress01 * 100);
      const destLabel = formatSpaceLocationLabel(pSnap.destinationPlanetId);
      const speedLabel = Math.round(pSnap.velocityKmPerSec);
      this.actionDetail = `Flying to ${destLabel} (${pct}% · ${speedLabel} km/s)...`;
    } else if (!this.visitedLavaWorld) {
      this.actionDetail = 'Awaiting Capys World departure window to Lava World...';
    } else {
      this.actionDetail = 'Orbiting Lava World — awaiting return leg to Capys World...';
    }
  }

  private measureThrusterPropellants(): { fuelTotal: number; oxTotal: number } {
    const out = this.propellantScratch;
    out.fuelTotal = 0;
    out.oxTotal = 0;
    if (!this.platformEngine) return out;
    const machines = this.platformEngine.getMachineListReadonly();
    const fluidNet = this.platformEngine.fluidNetwork;
    const seenSegs = this.seenFluidSegsScratch;
    seenSegs.clear();
    for (let i = 0; i < machines.length; i++) {
      const m = machines[i];
      if (m.variantItemId !== 'thruster') continue;
      const fuelSeg = fluidNet.getMachineBoxSegment(m.id, 0);
      if (fuelSeg && fuelSeg.fluidId === 'thruster_fuel' && !seenSegs.has(fuelSeg.segmentId)) {
        seenSegs.add(fuelSeg.segmentId);
        out.fuelTotal += fuelSeg.amount;
      }
      const oxSeg = fluidNet.getMachineBoxSegment(m.id, 1);
      if (oxSeg && oxSeg.fluidId === 'thruster_oxidizer' && !seenSegs.has(oxSeg.segmentId)) {
        seenSegs.add(oxSeg.segmentId);
        out.oxTotal += oxSeg.amount;
      }
    }
    return out;
  }

  private commitActiveUndoRecord(): void {
    if (this.activeUndoRecord && this.activeUndoRecord.undoEntries > 0) {
      this.undoStack.push(this.activeUndoRecord);
    }
    this.activeUndoRecord = null;
  }

  private advanceToPhase(nextIndex: number): void {
    this.commitActiveUndoRecord();
    this.phaseIndex = nextIndex;
    this.entityCursor = 0;
    this.buildActionAccumSec = 0;
    this.actionThought = PHASE_THOUGHTS[nextIndex] ?? PHASE_THOUGHTS[PHASE_THOUGHTS.length - 1];
    this.activeUndoRecord = {
      label: PHASE_TITLES[nextIndex] ?? `Phase ${nextIndex + 1}`,
      phaseIndex: nextIndex,
      undoEntries: 0,
    };
    this.host.onPhaseAdvanced?.(nextIndex, PHASE_TITLES[nextIndex] ?? '');
    this.host.onSnapshotChanged?.(this.getSnapshot());
  }

  public pause(): void {
    if (this.status === 'running') {
      this.status = 'paused';
      this.host.onSnapshotChanged?.(this.getSnapshot());
    }
  }

  public pauseByManualInput(): void {
    if (this.status === 'running') {
      this.status = 'paused_by_input';
      this.host.onSnapshotChanged?.(this.getSnapshot());
    }
  }

  public pauseByDistance(): void {
    // Space ship runs via Remote View; distance from ground hero does not pause orbital construction.
  }

  public resume(): void {
    if (
      this.status === 'paused' ||
      this.status === 'paused_by_input' ||
      this.status === 'paused_by_distance'
    ) {
      this.status = 'running';
      this.host.onSnapshotChanged?.(this.getSnapshot());
    }
  }

  public setSpeed(speed: StarterTutorialSpeed): void {
    this.speed = speed;
    this.host.onSnapshotChanged?.(this.getSnapshot());
  }

  public stop(): void {
    this.status = 'idle';
    this.targetBeacon = null;
    this.host.onSnapshotChanged?.(this.getSnapshot());
  }

  public takeOver(): void {
    this.status = 'idle';
    this.targetBeacon = null;
    this.host.onSnapshotChanged?.(this.getSnapshot());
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
    return null;
  }

  public canUndoStep(): boolean {
    return (
      this.undoStack.length > 0 ||
      Boolean(this.activeUndoRecord && this.activeUndoRecord.undoEntries > 0)
    );
  }

  public getNextUndoStepLabel(): string | null {
    if (this.activeUndoRecord && this.activeUndoRecord.undoEntries > 0) {
      return this.activeUndoRecord.label;
    }
    const last = this.undoStack[this.undoStack.length - 1];
    return last ? last.label : null;
  }

  public undoLastStep(): { ok: boolean; label: string; changedCount: number } {
    if (!this.platformEngine) {
      return { ok: false, label: '', changedCount: 0 };
    }
    const record =
      this.activeUndoRecord && this.activeUndoRecord.undoEntries > 0
        ? this.activeUndoRecord
        : this.undoStack.pop() ?? null;
    if (!record) {
      return { ok: false, label: '', changedCount: 0 };
    }
    let removed = 0;
    let remaining = record.undoEntries;
    while (remaining > 0 && this.platformEngine.getUndoCount() > this.initialUndoCount) {
      const res = this.platformEngine.undoLastAction();
      if (!res.ok) break;
      removed += Math.max(1, res.changedCount);
      remaining--;
    }
    this.phaseIndex = Math.max(0, record.phaseIndex);
    this.entityCursor = 0;
    this.buildActionAccumSec = 0;
    this.targetBeacon = null;
    this.blockedReason = null;
    this.actionThought =
      PHASE_THOUGHTS[this.phaseIndex] ?? PHASE_THOUGHTS[PHASE_THOUGHTS.length - 1];
    this.activeUndoRecord = {
      label: PHASE_TITLES[this.phaseIndex] ?? `Phase ${this.phaseIndex + 1}`,
      phaseIndex: this.phaseIndex,
      undoEntries: 0,
    };
    if (this.phaseIndex <= 3) {
      this.primedPropellantChunks = false;
      this.propellantReady = false;
      this.transitMonitorSec = 0;
    }
    if (this.phaseIndex <= 4) {
      this.orbitalLogisticsWired = false;
      this.cargoLaunched = false;
      this.scheduleArmed = false;
      this.visitedLavaWorld = false;
      this.returnedToCapysWorld = false;
      this.transitMonitorSec = 0;
    }
    this.status = 'paused';
    this.actionDetail = `Undid ${record.label} (${removed} entities removed).`;
    this.host.onSnapshotChanged?.(this.getSnapshot());
    return { ok: removed > 0, label: record.label, changedCount: removed };
  }

  private buildSpaceShipTelemetry(
    pSnap: CapytorioSpacePlatformSnapshot | null
  ): StarterTutorialSpaceShipTelemetry {
    let thrusterCount = 0;
    let turretCount = 0;
    if (this.platformEngine) {
      const machines = this.platformEngine.getMachineListReadonly();
      for (let i = 0; i < machines.length; i++) {
        const v = machines[i].variantItemId;
        if (v === 'thruster') thrusterCount++;
        else if (v === 'gun_turret' || v === 'rocket_turret' || v === 'railgun_turret') turretCount++;
      }
    }
    return {
      awaitingTech: false,
      platformId: this.platformSurfaceId,
      platformName: pSnap?.name ?? TRANSPORT_SHIP_DEFAULT_NAME,
      foundationCount: pSnap?.foundationCount ?? 0,
      solarPowerPct: Math.round(pSnap?.solarPowerPct ?? 300),
      thrusterCount,
      turretCount,
      locationLabel: formatSpaceLocationLabel(pSnap?.locationPlanetId ?? 'capys_world'),
      destinationLabel: pSnap?.destinationPlanetId
        ? formatSpaceLocationLabel(pSnap.destinationPlanetId)
        : null,
      inTransit: Boolean(pSnap?.inTransit),
      transitProgressPct: Math.round((pSnap?.transitProgress01 ?? 0) * 100),
      velocityKmPerSec: Math.round(pSnap?.velocityKmPerSec ?? 0),
      scheduleStops: pSnap?.schedule.length ?? 0,
    };
  }

  private computeProgress01(): number {
    if (this.status === 'completed') return 1;
    const base = this.phaseIndex / PHASE_TITLES.length;
    const slice = 1 / PHASE_TITLES.length;
    if (this.phaseIndex === 0) {
      const total = this.plan.foundationOrder.length + this.phaseEntities.hull_and_power.length;
      const done = this.foundationCursor + this.entityCursor;
      return Math.min(0.99, base + slice * (done / Math.max(1, total)));
    }
    if (this.phaseIndex === 1) {
      return Math.min(
        0.99,
        base + slice * (this.entityCursor / Math.max(1, this.phaseEntities.bow_defense.length))
      );
    }
    if (this.phaseIndex === 2) {
      return Math.min(
        0.99,
        base + slice * (this.entityCursor / Math.max(1, this.phaseEntities.propellant_plant.length))
      );
    }
    if (this.phaseIndex === 3) {
      const entityFrac =
        (this.entityCursor / Math.max(1, this.phaseEntities.stern_thrusters.length)) * 0.5;
      const propFrac = this.propellantReady ? 0.5 : Math.min(0.45, (this.transitMonitorSec / 25) * 0.45);
      return Math.min(0.99, base + slice * (entityFrac + propFrac));
    }
    const pSnap = this.platformSurfaceId
      ? this.spaceShipHost.getPlatformSnapshot(this.platformSurfaceId)
      : null;
    let legFrac = 0.1;
    if (this.scheduleArmed && pSnap) {
      if (!this.visitedLavaWorld) {
        legFrac = 0.15 + (pSnap.inTransit ? pSnap.transitProgress01 * 0.35 : 0);
      } else if (!this.returnedToCapysWorld) {
        legFrac = 0.55 + (pSnap.inTransit ? pSnap.transitProgress01 * 0.4 : 0);
      } else {
        legFrac = 1;
      }
    }
    return Math.min(0.99, base + slice * legFrac);
  }

  public getSnapshot(): StarterTutorialSnapshot {
    const pSnap = this.platformSurfaceId
      ? this.spaceShipHost.getPlatformSnapshot(this.platformSurfaceId)
      : null;
    const safeIdx = Math.max(0, Math.min(PHASE_TITLES.length - 1, this.phaseIndex));
    return {
      tutorialId: 'space_ship',
      status: this.status,
      speed: this.speed,
      phaseIndex: safeIdx,
      phaseCount: PHASE_TITLES.length,
      phaseTitle: PHASE_TITLES[safeIdx],
      phaseSummary: PHASE_SUMMARIES[safeIdx],
      phaseTitles: [...PHASE_TITLES],
      actionDetail: this.actionDetail,
      actionThought: this.actionThought,
      progress01: this.computeProgress01(),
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
      spaceShip: this.buildSpaceShipTelemetry(pSnap),
      blockedReason: this.blockedReason,
      canUndoStep: this.canUndoStep(),
      nextUndoStepLabel: this.getNextUndoStepLabel(),
    };
  }
}
