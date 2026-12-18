/**
 * Booped Planet Promethium Endgame Autopilot Tutorial Runner.
 * Isolated inside the lazy `feature-capytorio-tutorial-endgame` Rollup chunk.
 *
 * INVARIANTS:
 * - Zero static imports from `feature-capytorio-space` or `feature-capytorio-planet-penguin`
 *   (type-only contracts only; host attaches Space & Penguin kernels).
 * - Zero mutations to `engine.unlockedTechs`; never leaves `freeBuildMode === true`.
 * - Preserves `space_platform_1` (White Science station) and `space_platform_2` (Transport Ship)
 *   by adopting/creating a dedicated deep-space Flagship (`Capy Promethium Flagship`).
 * - Batched Hub-safe undo (`initialUndoCount` guard + full phase flag reset) & zero per-frame allocs.
 */

import type { CapytorioFactoryEngine } from '../../sim/CapytorioFactoryEngine';
import type {
  CapytorioOrbitalRequest,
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
import { formatSpaceLocationLabel } from '../space/CapytorioSpaceShipTutorialRunner';
import {
  ENDGAME_FLAGSHIP_DEFAULT_NAME,
  ensureCapysWorldPromethiumDelivery,
  placeOrAdoptEndgameEntity,
  planEndgameFlagshipDeck,
  type CapysWorldEndgameDeliveryPlan,
  type EndgameBuildPhaseId,
  type EndgameEntitySpec,
  type EndgameFlagshipDeckPlan,
} from './CapytorioEndgameTutorialPlanner';

interface UndoPhaseRecord {
  label: string;
  phaseIndex: number;
  undoEntries: number;
}

const PHASE_TITLES: readonly string[] = [
  '1. Hull & 75 MW Deep-Space Fusion Core',
  '2. Layered Railgun / Rocket / Gun Bow',
  '3. Propellants, Triple Thrusters & Promethium Cryo',
  '4. Solar System Edge Victory & Promethium Harvest',
  '5. Capys World Return & Lab Drop-Pod Delivery',
];

const PHASE_SUMMARIES: readonly string[] = [
  'Expand the Flagship hull, ignite a 6x6 Fusion Reactor with twin flush 50 MW Generators (75 MW immune to 1% deep-space solar), and close the Fluoroketone cooling loop.',
  'Mount layered Railgun (Huge), Rocket (Big), and Gun (Medium) bow turrets plus 6 perimeter Asteroid Collectors sweeping the entire bow corridor.',
  'Wire Metallic/Carbonic/Oxide crushers, isolated Water/Fuel/Oxidizer plants, 3 daisy-chained stern thrusters, and a Promethium Science Cryogenic Plant direct-inserting into the Hub.',
  'Fly past Penguin World to reach the Solar System Edge (Space Age Victory!), venture toward the Booped Planet to shatter Huge Promethium asteroids, and craft Promethium Science onboard.',
  'Return to Capys World orbit, adopt your Cargo Landing Pad and Lab array with zero duplication, and drop-pod Promethium Science Packs straight into powered Labs.',
];

const PHASE_THOUGHTS: readonly string[] = [
  'Solar power collapses to 1% past Penguin World — a closed-loop Fusion Reactor + twin flush Generators delivers 75 MW anywhere in deep space.',
  'Huge Promethium asteroids shrug off rockets and bullets; only Fusion-powered Railgun Turrets can shatter them into collectable chunks.',
  'Direct-inserting Promethium Science from a zero-gravity Cryogenic Plant straight into the Space Platform Hub avoids spoilage and belt bottlenecks.',
  'Crossing the Solar System Edge triggers Space Age Victory — then venturing toward the Booped Planet unlocks 42% Promethium asteroid fields.',
  'With Promethium Science drop-poding straight into your Capys World Labs, all 12 Space Age science packs are automated across one unified empire.',
];

export class CapytorioEndgameTutorialRunner implements CapytorioAutopilotRunner {
  private readonly plan: EndgameFlagshipDeckPlan;
  private readonly phaseEntities: Record<EndgameBuildPhaseId, EndgameEntitySpec[]>;

  private status: StarterTutorialStatus = 'idle';
  private speed: StarterTutorialSpeed = 1;
  private phaseIndex = 0;
  private actionDetail = 'Preparing Booped Planet Promethium Flagship...';
  private actionThought = PHASE_THOUGHTS[0];
  private blockedReason: string | null = null;

  private platformSurfaceId: string | null = null;
  private platformEngine: CapytorioFactoryEngine | null = null;
  private capysDeliveryPlan: CapysWorldEndgameDeliveryPlan | null = null;

  private foundationCursor = 0;
  private entityCursor = 0;
  private buildActionAccumSec = 0;
  private machinesPlaced = 0;

  private primedFusionCoolant = false;
  private primedPropellantChunks = false;
  private propellantReady = false;
  private outboundScheduleArmed = false;
  private edgeVictoryObserved = false;
  private boopedExcursionStarted = false;
  private promethiumCraftedInHub = false;
  private returnRoutePlotted = false;
  private returnedToCapys = false;
  private capysDeliveryWired = false;
  private expeditionMonitorSec = 0;
  private deliveryMonitorSec = 0;
  private snapshotEmitAccumSec = 0;

  private readonly undoStack: UndoPhaseRecord[] = [];
  private activeUndoRecord: UndoPhaseRecord | null = null;
  private initialUndoCount = 0;
  private targetBeacon: StarterTutorialTargetBeacon | null = null;
  private readonly targetBeaconScratch: StarterTutorialTargetBeacon = {
    gx: 0,
    gz: 0,
    kind: 'build',
  };
  private readonly seenFluidSegsScratch = new Set<number>();
  private readonly propellantScratch = { fuelTotal: 0, oxTotal: 0 };

  constructor(
    private readonly capysEngine: CapytorioFactoryEngine,
    private readonly host: StarterTutorialHost,
    private readonly spaceShipHost: SpaceShipTutorialHost
  ) {
    this.plan = planEndgameFlagshipDeck();
    this.phaseEntities = {
      fusion_and_hull: [],
      bow_defense: [],
      propellant_and_promethium: [],
    };
    for (let i = 0; i < this.plan.entities.length; i++) {
      const spec = this.plan.entities[i];
      this.phaseEntities[spec.phase].push(spec);
    }
  }

  private setTargetBeacon(gx: number, gz: number): void {
    this.targetBeaconScratch.gx = gx;
    this.targetBeaconScratch.gz = gz;
    this.targetBeaconScratch.kind = 'build';
    this.targetBeacon = this.targetBeaconScratch;
  }

  public start(): StarterTutorialSnapshot {
    this.status = 'running';
    this.phaseIndex = 0;
    this.blockedReason = null;
    this.foundationCursor = 0;
    this.entityCursor = 0;
    this.buildActionAccumSec = 0;
    this.machinesPlaced = 0;
    this.primedFusionCoolant = false;
    this.primedPropellantChunks = false;
    this.propellantReady = false;
    this.outboundScheduleArmed = false;
    this.edgeVictoryObserved = false;
    this.boopedExcursionStarted = false;
    this.promethiumCraftedInHub = false;
    this.returnRoutePlotted = false;
    this.returnedToCapys = false;
    this.capysDeliveryWired = false;
    this.expeditionMonitorSec = 0;
    this.deliveryMonitorSec = 0;
    this.undoStack.length = 0;
    this.activeUndoRecord = null;
    this.initialUndoCount = 0;
    this.capysDeliveryPlan = null;

    void this.spaceShipHost.ensureSpaceTierAttached?.();
    void this.spaceShipHost.ensurePenguinTierAttached?.();

    const ensured = this.spaceShipHost.ensureOrCreateTransportPlatform(
      ENDGAME_FLAGSHIP_DEFAULT_NAME,
      { preferExactName: true }
    );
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
    this.actionDetail = 'Expanding Flagship hull & 75 MW Fusion Core...';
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
      this.blockedReason = 'Promethium Flagship platform surface lost.';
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
      this.stepPhaseFusionAndHull();
    } else if (this.phaseIndex === 1) {
      this.stepEntityPhase('bow_defense', 2, 'Mounting Railgun, Rocket & Gun bow turrets...');
    } else if (this.phaseIndex === 2) {
      this.stepPhasePropellantAndPromethium(scaledDt);
    } else if (this.phaseIndex === 3) {
      this.stepPhaseDeepSpaceExpedition(scaledDt);
    } else if (this.phaseIndex === 4) {
      this.stepPhaseCapysReturnAndDelivery(scaledDt);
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

  private stepPhaseFusionAndHull(): void {
    if (!this.platformSurfaceId || !this.platformEngine) return;

    if (this.foundationCursor < this.plan.foundationOrder.length) {
      const tilesPerTick = this.speed >= 4 ? 96 : this.speed >= 2 ? 48 : 24;
      let placedNow = 0;
      while (
        this.foundationCursor < this.plan.foundationOrder.length &&
        placedNow < tilesPerTick
      ) {
        const tile = this.plan.foundationOrder[this.foundationCursor++];
        this.spaceShipHost.placeFoundationTile(this.platformSurfaceId, tile.gx, tile.gz);
        this.setTargetBeacon(tile.gx, tile.gz);
        placedNow++;
      }
      this.actionDetail = `Expanding Flagship hull (${this.foundationCursor}/${this.plan.foundationOrder.length} tiles)...`;
      return;
    }

    const phaseList = this.phaseEntities.fusion_and_hull;
    if (this.entityCursor < phaseList.length) {
      this.stepEntityBatch(phaseList, 'Assembling 75 MW Fusion Core & startup solar...');
      return;
    }

    if (!this.primedFusionCoolant) {
      this.primedFusionCoolant = true;
      this.primeClosedFusionCoolantLoop();
    }

    // Verify Fusion Reactor + Generators online (Wait briefly for reactor ignition if needed)
    const fusionMw = this.readFusionOutputMw();
    if (fusionMw < 10) {
      this.actionDetail = `Igniting 75 MW Deep-Space Fusion Core (${fusionMw.toFixed(0)} MW)...`;
      this.setTargetBeacon(-12, 2);
      return;
    }

    this.advancePhase(1);
  }

  private stepEntityPhase(
    phaseId: EndgameBuildPhaseId,
    nextPhaseIndex: number,
    progressLabel: string
  ): void {
    const phaseList = this.phaseEntities[phaseId];
    if (this.entityCursor < phaseList.length) {
      this.stepEntityBatch(phaseList, progressLabel);
      return;
    }
    this.advancePhase(nextPhaseIndex);
  }

  private stepPhasePropellantAndPromethium(scaledDt: number): void {
    if (!this.platformEngine) return;
    const phaseList = this.phaseEntities.propellant_and_promethium;
    if (this.entityCursor < phaseList.length) {
      this.stepEntityBatch(
        phaseList,
        'Plumbing crushers, triple thrusters & Promethium Science Cryo Plant...'
      );
      return;
    }

    if (!this.primedPropellantChunks) {
      this.primedPropellantChunks = true;
      this.primeCrusherStarterChunks();
    }

    this.measureThrusterPropellants();
    const { fuelTotal, oxTotal } = this.propellantScratch;
    if (fuelTotal >= 250 && oxTotal >= 250) {
      this.propellantReady = true;
    } else if (scaledDt > 0) {
      this.actionDetail = `Charging triple stern thrusters (Fuel ${Math.round(fuelTotal)} / Ox ${Math.round(oxTotal)})...`;
      this.setTargetBeacon(0, 12);
      return;
    }

    if (this.propellantReady) {
      this.advancePhase(3);
    }
  }

  private stepPhaseDeepSpaceExpedition(scaledDt: number): void {
    if (!this.platformSurfaceId || !this.platformEngine) return;

    // 1. Arm outbound deep-space schedule (capys_world -> penguin_world -> solar_system_edge -> booped_planet)
    if (!this.outboundScheduleArmed) {
      this.spaceShipHost.setPlatformOrbitalRequests(
        this.platformSurfaceId,
        this.plan.platformOrbitalRequests
      );
      const schedOk = this.spaceShipHost.setPlatformSchedule(
        this.platformSurfaceId,
        this.plan.outboundStops,
        false,
        true
      );
      if (!schedOk) {
        this.status = 'blocked';
        this.blockedReason = 'Unable to arm Flagship deep-space schedule.';
        this.actionDetail = this.blockedReason;
        return;
      }
      this.outboundScheduleArmed = true;
      this.actionDetail = 'Outbound to Penguin World & Solar System Edge...';
      this.setTargetBeacon(0, -16);
      return;
    }

    this.expeditionMonitorSec += scaledDt;
    const platSnap = this.spaceShipHost.getPlatformSnapshot(this.platformSurfaceId);
    if (!platSnap) {
      this.status = 'blocked';
      this.blockedReason = 'Lost Flagship platform telemetry during deep-space expedition.';
      this.actionDetail = this.blockedReason;
      return;
    }

    if (platSnap.solarSystemEdgeReached || platSnap.locationPlanetId === 'solar_system_edge') {
      this.edgeVictoryObserved = true;
    }

    if (
      this.edgeVictoryObserved &&
      !this.boopedExcursionStarted &&
      (platSnap.destinationPlanetId === 'booped_planet' ||
        platSnap.locationPlanetId === 'booped_planet')
    ) {
      this.boopedExcursionStarted = true;
    }

    const hubPromSci = this.countPromethiumScienceInHub();
    if (hubPromSci > 0) {
      this.promethiumCraftedInHub = true;
    }

    const harvested = platSnap.promethiumChunksHarvested ?? 0;
    const distKm = platSnap.maxShatteredDistanceKm ?? 0;

    if (
      this.edgeVictoryObserved &&
      this.boopedExcursionStarted &&
      harvested > 0 &&
      distKm > 0 &&
      this.promethiumCraftedInHub
    ) {
      this.advancePhase(4);
      return;
    }

    const locLabel = formatSpaceLocationLabel(platSnap.locationPlanetId);
    const destLabel = platSnap.destinationPlanetId
      ? formatSpaceLocationLabel(platSnap.destinationPlanetId)
      : null;

    if (!this.edgeVictoryObserved) {
      const pct = Math.round(platSnap.transitProgress01 * 100);
      this.actionDetail = destLabel
        ? `Deep-space cruise: ${locLabel} -> ${destLabel} (${pct}% · ${Math.round(platSnap.velocityKmPerSec)} km/s)...`
        : `Orbiting ${locLabel}, plotting leg to Solar System Edge...`;
    } else {
      this.actionDetail = `Solar System Edge reached! Booped Planet excursion: ${distKm.toLocaleString()} km · ${harvested} Promethium chunks · ${hubPromSci} Promethium Science in Hub...`;
    }
    this.setTargetBeacon(0, -8);
  }

  private stepPhaseCapysReturnAndDelivery(scaledDt: number): void {
    if (!this.platformSurfaceId || !this.platformEngine) return;

    // 1. Plot return leg to capys_world & adopt Capys World Landing Pad + Labs (zero duplication!)
    if (!this.returnRoutePlotted) {
      this.returnRoutePlotted = true;
      // Pause multi-stop schedule during explicit return leg, then arm clean post-tutorial loop once home
      this.spaceShipHost.setPlatformSchedule(
        this.platformSurfaceId,
        this.plan.returnScheduleStops,
        true,
        true
      );
      const destOk = this.spaceShipHost.setPlatformDestination(
        this.platformSurfaceId,
        'capys_world'
      );
      if (!destOk) {
        this.status = 'blocked';
        this.blockedReason = 'Unable to plot return route to Capys World.';
        this.actionDetail = this.blockedReason;
        return;
      }
      this.actionDetail = 'Promethium Science aboard! Returning Flagship to Capys World orbit...';
      this.setTargetBeacon(0, 0);
      return;
    }

    if (!this.capysDeliveryWired) {
      this.capysDeliveryPlan = ensureCapysWorldPromethiumDelivery(this.capysEngine);
      if (!this.capysDeliveryPlan) {
        this.status = 'blocked';
        this.blockedReason =
          'Could not locate or place a Capys World Cargo Landing Pad for Promethium delivery.';
        this.actionDetail = this.blockedReason;
        return;
      }
      // Merge promethium_science_pack request with existing orbital requests so White/Outer Science requests stay intact
      const pad = this.capysEngine.getMachineAt(
        this.capysDeliveryPlan.landingPadGx,
        this.capysDeliveryPlan.landingPadGz
      );
      const mergedRequests: CapytorioOrbitalRequest[] = [];
      const existingReqs = pad?.orbitalRequests ?? [];
      let hasPromReq = false;
      for (let i = 0; i < existingReqs.length; i++) {
        const req = existingReqs[i];
        if (req.itemId === 'promethium_science_pack') {
          hasPromReq = true;
          mergedRequests.push({
            itemId: 'promethium_science_pack',
            minCount: Math.max(req.minCount, 200),
            importFromPlanet: req.importFromPlanet,
          });
        } else {
          mergedRequests.push(req);
        }
      }
      if (!hasPromReq) {
        mergedRequests.push({ itemId: 'promethium_science_pack', minCount: 200 });
      }
      const reqOk = this.spaceShipHost.setLandingPadOrbitalRequests(
        mergedRequests,
        this.capysDeliveryPlan.landingPadGx,
        this.capysDeliveryPlan.landingPadGz
      );
      if (!reqOk) {
        this.status = 'blocked';
        this.blockedReason =
          'Unable to configure Promethium Science orbital requests on the Capys World Cargo Landing Pad.';
        this.actionDetail = this.blockedReason;
        return;
      }
      this.capysDeliveryWired = true;
    }

    const platSnap = this.spaceShipHost.getPlatformSnapshot(this.platformSurfaceId);
    if (!platSnap) {
      this.status = 'blocked';
      this.blockedReason = 'Lost Flagship platform telemetry during return leg.';
      this.actionDetail = this.blockedReason;
      return;
    }

    if (!this.returnedToCapys) {
      if (!platSnap.inTransit && platSnap.locationPlanetId === 'capys_world') {
        this.returnedToCapys = true;
        this.actionDetail =
          'Docked over Capys World! Drop-poding Promethium Science into Cargo Landing Pad & Labs...';
      } else {
        const pct = Math.round(platSnap.transitProgress01 * 100);
        this.actionDetail = `Returning to Capys World (${pct}% · ${Math.round(platSnap.velocityKmPerSec)} km/s)...`;
        return;
      }
    }

    this.deliveryMonitorSec += scaledDt;
    const promInLabs = this.countPromethiumInCapysLabs();
    const promOnPad = this.countPromethiumOnCapysPad();

    // Complete once orbital drop-pod delivered Promethium Science to Capys World Labs (or Landing Pad if labs are full)
    if (promInLabs > 0 || (promOnPad > 0 && this.deliveryMonitorSec >= 8)) {
      this.finishTutorial(promInLabs, promOnPad);
      return;
    }

    this.actionDetail = `Waiting for Promethium drop-pod delivery (Pad ${promOnPad} · Labs ${promInLabs})...`;
  }

  private finishTutorial(promInLabs: number, promOnPad: number): void {
    this.finalizeActiveUndoRecord();
    if (this.platformSurfaceId) {
      this.spaceShipHost.setPlatformSchedule(
        this.platformSurfaceId,
        this.plan.returnScheduleStops,
        false,
        true
      );
    }
    this.status = 'completed';
    this.actionDetail = `Space Age Complete! 75 MW Fusion Flagship reached the Solar System Edge, harvested Booped Planet Promethium, and delivered ${Math.max(promInLabs, promOnPad)} Promethium Science Packs to Capys World!`;
    this.actionThought = PHASE_THOUGHTS[4];
    this.targetBeacon = null;
    this.host.onCompleted?.(this.getSnapshot());
  }

  private stepEntityBatch(list: readonly EndgameEntitySpec[], progressLabel: string): void {
    if (!this.platformEngine) return;
    const stepInterval = this.speed >= 4 ? 0.01 : this.speed >= 2 ? 0.03 : 0.06;
    const maxPerTick = this.speed >= 4 ? 12 : this.speed >= 2 ? 6 : 2;
    let placedNow = 0;

    if (this.buildActionAccumSec < stepInterval) return;

    const undoBefore = this.platformEngine.getUndoCount();
    const openedBatch = !this.platformEngine.isInHistoryBatch();
    if (openedBatch) {
      this.platformEngine.beginHistoryBatch(
        PHASE_TITLES[this.phaseIndex] ?? 'Booped Planet Flagship'
      );
    }
    try {
      while (
        this.entityCursor < list.length &&
        this.buildActionAccumSec >= stepInterval &&
        placedNow < maxPerTick
      ) {
        this.buildActionAccumSec -= stepInterval;
        const spec = list[this.entityCursor++];
        const before = this.platformEngine.getMachineAt(spec.gx, spec.gz);
        if (placeOrAdoptEndgameEntity(this.platformEngine, spec)) {
          const after = this.platformEngine.getMachineAt(spec.gx, spec.gz);
          if (!before && after) {
            this.machinesPlaced++;
            this.host.onMachinePlaced?.(spec.gx, spec.gz, after.type);
          }
        }
        this.setTargetBeacon(spec.gx, spec.gz);
        placedNow++;
      }
    } finally {
      if (openedBatch) {
        this.platformEngine.commitHistoryBatch();
      }
    }
    const addedEntries = Math.max(0, this.platformEngine.getUndoCount() - undoBefore);
    if (addedEntries > 0 && this.activeUndoRecord) {
      this.activeUndoRecord.undoEntries += addedEntries;
    }
    this.actionDetail = `${progressLabel} (${this.entityCursor}/${list.length})`;
  }

  private primeClosedFusionCoolantLoop(): void {
    if (!this.platformEngine) return;
    const { gx, gz } = this.plan.fusionCoolantPrimeCoord;
    const coldPipe = this.platformEngine.getMachineAt(gx, gz);
    if (!coldPipe) return;
    const seg = this.platformEngine.fluidNetwork.getMachineBoxSegment(coldPipe.id, 0);
    if (seg && seg.amount < 200) {
      this.platformEngine.fluidNetwork.pushFluidToSegment(
        seg.segmentId,
        'fluoroketone_cold',
        400,
        -150
      );
    }
  }

  private primeCrusherStarterChunks(): void {
    if (!this.platformEngine) return;
    // Wire Factorio 2.0 whole-belt red circuit priority gates so whenever a crusher's 2x2 return belt
    // holds a returned asteroid chunk, the fresh carousel inserter pauses until the return loop clears!
    const crusherCircuitLinks: ReadonlyArray<{
      beltGx: number;
      beltGz: number;
      inserterGx: number;
      inserterGz: number;
      chunkSignal: 'metallic_asteroid_chunk' | 'carbonic_asteroid_chunk' | 'oxide_asteroid_chunk';
    }> = [
      {
        beltGx: 6,
        beltGz: -11,
        inserterGx: 8,
        inserterGz: -8,
        chunkSignal: 'metallic_asteroid_chunk',
      },
      {
        beltGx: 6,
        beltGz: -6,
        inserterGx: 8,
        inserterGz: -3,
        chunkSignal: 'carbonic_asteroid_chunk',
      },
      {
        beltGx: 6,
        beltGz: 1,
        inserterGx: 8,
        inserterGz: 4,
        chunkSignal: 'oxide_asteroid_chunk',
      },
    ];
    const eng = this.platformEngine;
    const prevFree = eng.freeBuildMode;
    eng.freeBuildMode = true;
    try {
      for (let i = 0; i < crusherCircuitLinks.length; i++) {
        const link = crusherCircuitLinks[i];
        eng.connectCircuitWireAt(
          link.beltGx,
          link.beltGz,
          link.inserterGx,
          link.inserterGz,
          'red'
        );
        eng.setMachineCircuitConfigAt(link.beltGx, link.beltGz, {
          circuitBehavior: { readContents: true, beltReadMode: 'whole_belt' },
        });
        eng.setMachineCircuitConfigAt(link.inserterGx, link.inserterGz, {
          circuitBehavior: {
            enableDisable: true,
            condition: {
              leftSignal: link.chunkSignal,
              comparator: '<',
              rightConstant: 1,
            },
          },
        });
      }

      // Factorio 2.0 sushi-carousel cap (green wires): keep each chunk type <= 16 on the 120-slot
      // closed carousel so the belt stays <= 40% full and NEVER jams!
      const sushiLinks: ReadonlyArray<{
        beltGx: number;
        beltGz: number;
        inserterGx: number;
        inserterGz: number;
        chunkSignal: 'metallic_asteroid_chunk' | 'carbonic_asteroid_chunk' | 'oxide_asteroid_chunk';
        maxCount: number;
      }> = [
        {
          beltGx: 9,
          beltGz: -9,
          inserterGx: 11,
          inserterGz: -14,
          chunkSignal: 'carbonic_asteroid_chunk',
          maxCount: 16,
        },
        {
          beltGx: 9,
          beltGz: -9,
          inserterGx: 11,
          inserterGz: -8,
          chunkSignal: 'metallic_asteroid_chunk',
          maxCount: 16,
        },
        {
          beltGx: 9,
          beltGz: -3,
          inserterGx: 11,
          inserterGz: -2,
          chunkSignal: 'carbonic_asteroid_chunk',
          maxCount: 16,
        },
        {
          beltGx: 9,
          beltGz: 3,
          inserterGx: 11,
          inserterGz: 4,
          chunkSignal: 'oxide_asteroid_chunk',
          maxCount: 16,
        },
      ];
      for (let i = 0; i < sushiLinks.length; i++) {
        const sl = sushiLinks[i];
        eng.connectCircuitWireAt(sl.beltGx, sl.beltGz, sl.inserterGx, sl.inserterGz, 'green');
        eng.setMachineCircuitConfigAt(sl.beltGx, sl.beltGz, {
          circuitBehavior: { readContents: true, beltReadMode: 'whole_belt' },
        });
        eng.setMachineCircuitConfigAt(sl.inserterGx, sl.inserterGz, {
          circuitBehavior: {
            enableDisable: true,
            condition: {
              leftSignal: sl.chunkSignal,
              comparator: '<',
              rightConstant: sl.maxCount,
            },
          },
        });
      }
    } finally {
      eng.freeBuildMode = prevFree;
    }

    const machines = this.platformEngine.getMachineListReadonly();
    for (let i = 0; i < machines.length; i++) {
      const m = machines[i];
      if (m.variantItemId !== 'crusher') continue;
      if (m.recipeId === 'metallic_asteroid_crushing') {
        m.inputBuffer.metallic_asteroid_chunk = Math.max(
          m.inputBuffer.metallic_asteroid_chunk ?? 0,
          3
        );
      } else if (m.recipeId === 'carbonic_asteroid_crushing') {
        m.inputBuffer.carbonic_asteroid_chunk = Math.max(
          m.inputBuffer.carbonic_asteroid_chunk ?? 0,
          3
        );
      } else if (m.recipeId === 'oxide_asteroid_crushing') {
        m.inputBuffer.oxide_asteroid_chunk = Math.max(
          m.inputBuffer.oxide_asteroid_chunk ?? 0,
          3
        );
      }
    }
  }

  private readFusionOutputMw(): number {
    if (!this.platformEngine) return 0;
    const kernel = this.platformEngine.getPenguinWorldKernel();
    return kernel ? kernel.getTelemetry().fusionOutputMw : 0;
  }

  private measureThrusterPropellants(): void {
    this.propellantScratch.fuelTotal = 0;
    this.propellantScratch.oxTotal = 0;
    if (!this.platformEngine) return;
    const fluidNet = this.platformEngine.fluidNetwork;
    const machines = this.platformEngine.getMachineListReadonly();
    const seen = this.seenFluidSegsScratch;
    seen.clear();
    for (let i = 0; i < machines.length; i++) {
      const m = machines[i];
      if (m.variantItemId !== 'thruster') continue;
      const fuelSeg = fluidNet.getMachineBoxSegment(m.id, 0);
      if (fuelSeg && fuelSeg.fluidId === 'thruster_fuel' && !seen.has(fuelSeg.segmentId)) {
        seen.add(fuelSeg.segmentId);
        this.propellantScratch.fuelTotal += fuelSeg.amount;
      }
      const oxSeg = fluidNet.getMachineBoxSegment(m.id, 1);
      if (oxSeg && oxSeg.fluidId === 'thruster_oxidizer' && !seen.has(oxSeg.segmentId)) {
        seen.add(oxSeg.segmentId);
        this.propellantScratch.oxTotal += oxSeg.amount;
      }
    }
  }

  private countPromethiumScienceInHub(): number {
    if (!this.platformEngine) return 0;
    const machines = this.platformEngine.getMachineListReadonly();
    for (let i = 0; i < machines.length; i++) {
      if (machines[i].variantItemId === 'space_platform_hub') {
        return machines[i].outputBuffer.promethium_science_pack ?? 0;
      }
    }
    return 0;
  }

  private countPromethiumOnCapysPad(): number {
    const machines = this.capysEngine.getMachineListReadonly();
    let total = 0;
    for (let i = 0; i < machines.length; i++) {
      if (machines[i].variantItemId === 'cargo_landing_pad') {
        total += machines[i].outputBuffer.promethium_science_pack ?? 0;
      }
    }
    return total;
  }

  private countPromethiumInCapysLabs(): number {
    const machines = this.capysEngine.getMachineListReadonly();
    let total = 0;
    for (let i = 0; i < machines.length; i++) {
      const m = machines[i];
      if (m.type === 'lab' || m.variantItemId === 'lab' || m.variantItemId === 'biolab') {
        total += m.inputBuffer.promethium_science_pack ?? 0;
      }
    }
    return total;
  }

  private advancePhase(nextIndex: number): void {
    this.finalizeActiveUndoRecord();
    this.phaseIndex = nextIndex;
    this.entityCursor = 0;
    this.actionThought = PHASE_THOUGHTS[nextIndex] ?? PHASE_THOUGHTS[0];
    this.actionDetail = PHASE_SUMMARIES[nextIndex] ?? '';
    this.activeUndoRecord = {
      label: PHASE_TITLES[nextIndex] ?? `Phase ${nextIndex + 1}`,
      phaseIndex: nextIndex,
      undoEntries: 0,
    };
    this.host.onPhaseAdvanced?.(nextIndex, PHASE_TITLES[nextIndex] ?? `Phase ${nextIndex + 1}`);
  }

  private finalizeActiveUndoRecord(): void {
    if (this.activeUndoRecord && this.activeUndoRecord.undoEntries > 0) {
      this.undoStack.push(this.activeUndoRecord);
    }
    this.activeUndoRecord = null;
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
    // Flagship runs via Remote View; distance from ground hero does not pause orbital construction.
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

  public takeOver(): void {
    this.finalizeActiveUndoRecord();
    this.status = 'idle';
    this.targetBeacon = null;
    this.host.onSnapshotChanged?.(this.getSnapshot());
  }

  public stop(): void {
    this.status = 'idle';
    this.targetBeacon = null;
    this.host.onSnapshotChanged?.(this.getSnapshot());
  }

  public canUndoStep(): boolean {
    if (!this.platformEngine) return false;
    if (this.platformEngine.getUndoCount() <= this.initialUndoCount) return false;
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
    if (record === this.activeUndoRecord) {
      this.activeUndoRecord = null;
    }

    let removed = 0;
    for (
      let i = 0;
      i < record.undoEntries && this.platformEngine.getUndoCount() > this.initialUndoCount;
      i++
    ) {
      const res = this.platformEngine.undoLastAction();
      if (!res.ok) break;
      removed += Math.max(1, res.changedCount);
    }

    this.phaseIndex = record.phaseIndex;
    this.entityCursor = 0;
    this.buildActionAccumSec = 0;
    this.targetBeacon = null;
    this.blockedReason = null;
    if (record.phaseIndex <= 0) {
      this.primedFusionCoolant = false;
    }
    if (record.phaseIndex <= 2) {
      this.primedPropellantChunks = false;
      this.propellantReady = false;
    }
    if (record.phaseIndex <= 3) {
      this.outboundScheduleArmed = false;
      this.edgeVictoryObserved = false;
      this.boopedExcursionStarted = false;
      this.promethiumCraftedInHub = false;
      this.expeditionMonitorSec = 0;
    }
    this.returnRoutePlotted = false;
    this.returnedToCapys = false;
    this.capysDeliveryWired = false;
    this.deliveryMonitorSec = 0;
    this.status = 'paused';
    this.actionDetail = `Undid ${record.label} (${removed} entities removed). Press Resume to rebuild or Take Over.`;
    this.activeUndoRecord = {
      label: PHASE_TITLES[record.phaseIndex] ?? `Phase ${record.phaseIndex + 1}`,
      phaseIndex: record.phaseIndex,
      undoEntries: 0,
    };
    this.host.onSnapshotChanged?.(this.getSnapshot());
    return { ok: removed > 0, label: record.label, changedCount: removed };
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

  private computeProgress01(): number {
    if (this.status === 'completed') return 1;
    const base = this.phaseIndex / PHASE_TITLES.length;
    const slice = 1 / PHASE_TITLES.length;
    if (this.phaseIndex === 0) {
      const total = this.plan.foundationOrder.length + this.phaseEntities.fusion_and_hull.length;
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
      const entityFrac =
        (this.entityCursor / Math.max(1, this.phaseEntities.propellant_and_promethium.length)) * 0.7;
      const propFrac = this.propellantReady ? 0.3 : 0.1;
      return Math.min(0.99, base + slice * (entityFrac + propFrac));
    }
    if (this.phaseIndex === 3) {
      const frac = this.promethiumCraftedInHub
        ? 0.95
        : this.boopedExcursionStarted
          ? 0.75
          : this.edgeVictoryObserved
            ? 0.6
            : Math.min(0.55, (this.expeditionMonitorSec / 400) * 0.55);
      return Math.min(0.99, base + slice * frac);
    }
    const frac = this.returnedToCapys ? 0.85 : 0.45;
    return Math.min(0.99, base + slice * frac);
  }

  public getSnapshot(): StarterTutorialSnapshot {
    const platSnap: CapytorioSpacePlatformSnapshot | null = this.platformSurfaceId
      ? this.spaceShipHost.getPlatformSnapshot(this.platformSurfaceId)
      : null;

    let thrusterCount = 0;
    let turretCount = 0;
    if (this.platformEngine) {
      const machines = this.platformEngine.getMachineListReadonly();
      for (let i = 0; i < machines.length; i++) {
        const v = machines[i].variantItemId;
        if (v === 'thruster') thrusterCount++;
        else if (v === 'gun_turret' || v === 'rocket_turret' || v === 'railgun_turret') {
          turretCount++;
        }
      }
    }

    const spaceShipTelemetry: StarterTutorialSpaceShipTelemetry = {
      awaitingTech: false,
      platformId: this.platformSurfaceId,
      platformName: platSnap?.name ?? ENDGAME_FLAGSHIP_DEFAULT_NAME,
      foundationCount: platSnap?.foundationCount ?? 0,
      solarPowerPct: Math.round(platSnap?.solarPowerPct ?? 300),
      thrusterCount,
      turretCount,
      locationLabel: formatSpaceLocationLabel(platSnap?.locationPlanetId ?? 'capys_world'),
      destinationLabel: platSnap?.destinationPlanetId
        ? formatSpaceLocationLabel(platSnap.destinationPlanetId)
        : null,
      inTransit: Boolean(platSnap?.inTransit),
      transitProgressPct: Math.round((platSnap?.transitProgress01 ?? 0) * 100),
      velocityKmPerSec: Math.round(platSnap?.velocityKmPerSec ?? 0),
      scheduleStops: platSnap?.schedule.length ?? 0,
    };

    const safeIdx = Math.max(0, Math.min(PHASE_TITLES.length - 1, this.phaseIndex));
    return {
      tutorialId: 'booped_planet',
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
      targetBeacon: this.targetBeacon ? { ...this.targetBeacon } : null,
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
      spaceShip: spaceShipTelemetry,
      blockedReason: this.blockedReason,
      canUndoStep: this.canUndoStep(),
      nextUndoStepLabel: this.getNextUndoStepLabel(),
    };
  }
}
