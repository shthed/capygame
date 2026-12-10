import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import {
  ensureCapytorioCatalogLoaded,
  type CapytorioItemId,
} from '../../core/CapytorioData';
import {
  CapytorioFactoryEngine,
  type CapytorioStepCallbacks,
} from '../../sim/CapytorioFactoryEngine';
import { CapytorioUniverseManager } from '../../sim/CapytorioUniverseManager';
import {
  CapytorioPlayController,
  type CapytorioExtendedTutorialRunnerLoader,
} from '../../sim/CapytorioPlayController';
import { CapytorioSpacePlatformEngine } from '../../space/CapytorioSpacePlatformEngine';
import { CapytorioOrbitalLogistics } from '../../space/CapytorioOrbitalLogistics';
import { CapytorioTriggerTechs } from '../../core/CapytorioTriggerTechs';
import { CapytorioLavaWorldKernel } from '../../planets/lava/CapytorioLavaWorldKernel';
import { CapytorioZappyWorldKernel } from '../../planets/zappy/CapytorioZappyWorldKernel';
import { CapytorioSwampWorldKernel } from '../../planets/swamp/CapytorioSwampWorldKernel';
import { CapytorioPenguinWorldKernel } from '../../planets/penguin/CapytorioPenguinWorldKernel';
import {
  DEFAULT_CAPYTORIO_SURFACE_PROPERTIES,
  type CapytorioSurfaceId,
  type CapytorioSurfaceProperties,
} from '../../sim/CapytorioSurfaceState';
import {
  findNearestCapytorioResourceTiles,
  getActiveCapytorioMapGen,
  getActiveCapytorioPlanet,
  resetActiveCapytorioMapGenToDefault,
  setActiveCapytorioMapGen,
  setActiveCapytorioPlanet,
} from '../../mapgen/CapytorioTerrainGen';
import type {
  CapytorioAutopilotRunner,
  CapytorioAutopilotTutorialKind,
  CapytorioPlanetAutopilotTutorialKind,
  PlanetTutorialHost,
  SpaceShipTutorialHost,
  StarterTutorialHost,
  StarterTutorialPlanetTelemetry,
  StarterTutorialSnapshot,
  StarterTutorialSpeed,
  StarterTutorialStatus,
} from '../CapytorioTutorialRunnerCore';
import {
  CapytorioPlanetTutorialBase,
  adoptExistingMachineByVariant,
  findClearDryBuildPad,
  findNearestPlanetaryResourceCluster,
  findNearestPlanetaryShorelineSite,
  resolveNextPrereqResearchSkippingTriggers,
  type PlanetTutorialStepAction,
} from './CapytorioPlanetTutorialBase';

before(async () => {
  await ensureCapytorioCatalogLoaded();
});

class ConcreteTestPlanetRunner extends CapytorioPlanetTutorialBase {
  private readonly planetId: CapytorioPlanetAutopilotTutorialKind;
  private readonly requiredTechs: readonly string[];
  private readonly customActions: PlanetTutorialStepAction[] | null;
  public verifyDone = false;

  constructor(
    engine: CapytorioFactoryEngine,
    host: StarterTutorialHost,
    planetHost: PlanetTutorialHost,
    options?: {
      requiredTechs?: readonly string[];
      customActions?: PlanetTutorialStepAction[];
    }
  ) {
    super(engine, host, planetHost);
    this.planetId = planetHost.planetId;
    this.requiredTechs = options?.requiredTechs ?? [];
    this.customActions = options?.customActions ?? null;
  }

  protected getExpectedPlanetId(): CapytorioPlanetAutopilotTutorialKind {
    return this.planetId;
  }

  protected getPhaseTitles(): readonly string[] {
    return ['Survey Site', 'Build Outpost', 'Verify Output'];
  }

  protected getPhaseSummaries(): readonly string[] {
    return ['Locate clear build pad', 'Place initial outpost structures', 'Verify live output'];
  }

  protected getRequiredTechIds(): readonly string[] {
    return this.requiredTechs;
  }

  protected getTechGateTitle(): string {
    return `${this.planetId} Tech`;
  }

  protected buildPlanAndActions(): {
    ok: boolean;
    actions: PlanetTutorialStepAction[];
    blockedReason?: string;
  } {
    if (this.customActions) {
      return { ok: true, actions: this.customActions };
    }
    const pad = findClearDryBuildPad(this.engine, 3, 3, 0, 0, 48, { avoidSolidOres: false });
    if (!pad) {
      return { ok: false, actions: [], blockedReason: 'No clear pad found' };
    }
    return {
      ok: true,
      actions: [
        {
          kind: 'place_machine',
          phaseIndex: 1,
          label: 'Place outpost solar panel',
          thought: 'Generate clean planetary power.',
          gx: pad.gx,
          gz: pad.gz,
          build: {
            kind: 'place_machine',
            label: 'Place outpost solar panel',
            machineType: 'generator',
            toolId: 'solar_panel',
            gx: pad.gx,
            gz: pad.gz,
            dir: 0,
          },
        },
      ],
    };
  }

  protected checkVerificationComplete(): {
    complete: boolean;
    detail?: string;
    thought?: string;
  } {
    return {
      complete: this.verifyDone,
      detail: this.verifyDone ? 'Planet outpost online!' : 'Waiting for outpost verification...',
    };
  }

  protected buildPlanetTelemetry(): StarterTutorialPlanetTelemetry {
    return {
      planetId: this.planetId,
      awaitingTech: this.awaitingTech,
      techGateTitle: this.getTechGateTitle(),
      autoQueuePrereqsActive: this.autoQueuePrereqsActive,
      pendingPrereqs: this.buildPrereqItems(),
      sciencePackLabel: 'Planet Pack',
      sciencePackCount: this.verifyDone ? 5 : 0,
      solarPct: this.engine.surfaceProperties.solarPowerOnSurfacePct,
      powerEfficiencyPct: Math.round(this.engine.powerEfficiency * 100),
    };
  }
}

class MinimalSpaceShipProbeRunner implements CapytorioAutopilotRunner {
  public readonly spaceShipHost: SpaceShipTutorialHost;
  public readonly host: StarterTutorialHost;
  public platformId: string | null = null;
  public ticksExecuted = 0;
  public stopped = false;
  private status: StarterTutorialStatus = 'idle';
  private speed: StarterTutorialSpeed = 1;

  constructor(host: StarterTutorialHost, spaceShipHost: SpaceShipTutorialHost) {
    this.host = host;
    this.spaceShipHost = spaceShipHost;
  }

  public start(): StarterTutorialSnapshot {
    const created = this.spaceShipHost.ensureOrCreateTransportPlatform('Capy Transport Ship');
    if (!created) {
      this.status = 'blocked';
      return this.getSnapshot();
    }
    this.platformId = created.surfaceId;
    this.spaceShipHost.openRemoteViewSurface?.(created.surfaceId);
    this.status = 'running';
    const snap = this.getSnapshot();
    this.host.onSnapshotChanged?.(snap);
    return snap;
  }

  public tick(_dt: number): StarterTutorialSnapshot | void {
    if (this.status !== 'running') return;
    this.ticksExecuted++;
  }

  public pause(): void {
    if (this.status === 'running') this.status = 'paused';
  }
  public pauseByManualInput(): void {
    if (this.status === 'running') this.status = 'paused_by_input';
  }
  public pauseByDistance(): void {
    if (this.status === 'running') this.status = 'paused_by_distance';
  }
  public resume(): void {
    if (this.status === 'paused' || this.status === 'paused_by_input' || this.status === 'paused_by_distance') {
      this.status = 'running';
    }
  }
  public setSpeed(speed: StarterTutorialSpeed): void {
    this.speed = speed;
  }
  public stop(): void {
    this.status = 'idle';
    this.stopped = true;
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
  public getTargetBeacon() {
    return null;
  }
  public getWalkTarget() {
    return null;
  }
  public canUndoStep(): boolean {
    return false;
  }
  public getNextUndoStepLabel(): string | null {
    return null;
  }
  public undoLastStep() {
    return { ok: false, label: '', changedCount: 0 };
  }
  public getSnapshot(): StarterTutorialSnapshot {
    const platSnap = this.platformId
      ? this.spaceShipHost.getPlatformSnapshot(this.platformId)
      : null;
    return {
      tutorialId: 'space_ship',
      status: this.status,
      speed: this.speed,
      phaseIndex: 0,
      phaseCount: 3,
      phaseTitle: 'Construct Hull',
      phaseSummary: 'Build Space Platform Transport Ship',
      phaseTitles: ['Construct Hull', 'Propellants & Defense', 'Scheduled Transit'],
      actionDetail: 'Assembling ship',
      actionThought: 'Conductive hull powers machines with zero poles.',
      progress01: 0.25,
      targetBeacon: null,
      machinesCrafted: 0,
      machinesFromUfo: 0,
      machinesPlaced: 0,
      oreHandMined: 0,
      production: { ironGear: 0, transportBelt: 0, inserter: 0, stoneBrick: 0 },
      spaceShip: {
        awaitingTech: false,
        platformId: this.platformId,
        platformName: platSnap?.name ?? 'Capy Transport Ship',
        foundationCount: platSnap?.foundationCount ?? 0,
        solarPowerPct: platSnap?.solarPowerPct ?? 300,
        thrusterCount: 0,
        turretCount: 0,
        locationLabel: platSnap?.locationPlanetId ?? 'capys_world',
        inTransit: platSnap?.inTransit ?? false,
        transitProgressPct: Math.round((platSnap?.transitProgress01 ?? 0) * 100),
        velocityKmPerSec: platSnap?.velocityKmPerSec ?? 0,
        scheduleStops: platSnap?.schedule.length ?? 0,
      },
      blockedReason: this.status === 'blocked' ? 'Unable to create transport platform' : null,
    };
  }
}

function createControllerHarness() {
  setActiveCapytorioPlanet('capys_world');
  const spaceEngine = new CapytorioSpacePlatformEngine();
  const orbitalLogistics = new CapytorioOrbitalLogistics();
  const triggerTechs = new CapytorioTriggerTechs();
  const loadedPlanets = new Set<string>();
  let spaceTierLoaded = false;
  const planetTierEnsureCalls: string[] = [];

  const capysEngine = new CapytorioFactoryEngine(null, {
    spacePlatformEngine: spaceEngine,
    orbitalLogistics,
    triggerTechs,
  });
  capysEngine.freeBuildMode = true;
  capysEngine.resetToBlankStarterField();
  capysEngine.addPocketItem('iron_plate', 88);
  capysEngine.addPocketItem('holmium_plate', 25);

  const universe = new CapytorioUniverseManager(capysEngine, 'capys_world', spaceEngine);

  const makePlanetKernel = (planetId: string) => {
    if (planetId === 'lava_world') return new CapytorioLavaWorldKernel();
    if (planetId === 'zappy_world') return new CapytorioZappyWorldKernel();
    if (planetId === 'swamp_world') return new CapytorioSwampWorldKernel();
    return new CapytorioPenguinWorldKernel();
  };

  const host = {
    disposed: false,
    currentMode: 'capytorio' as const,
    seamlessZoomActive: false,
    capytorioEngine: capysEngine,
    capytorioUniverse: universe,
    capytorioStarterTutorial: null as CapytorioAutopilotRunner | null,
    capytorioStarterTutorialStartSeq: 0,
    capytorioAutoSaveDirty: false,
    capytorioWalkHomeActive: false,
    capytorioObliqueZoomDist: 38,
    activeCapytorioPlanetId: 'capys_world' as string,
    activeOrbitalPlanetId: 'capys_world' as string,
    lastSyncedNauvisPlanetRev: 0,
    moveInput: { x: 0, z: 0 },
    pointerTargetX: null as number | null,
    heroLocalPos: { x: 0, y: 0, z: 4.35, set(x: number, y: number, z: number) { this.x = x; this.y = y; this.z = z; } },
    heroVelocity: { x: 0, y: 0, z: 0, set(x: number, y: number, z: number) { this.x = x; this.y = y; this.z = z; } },
    heroCapy: { visible: true },
    ufoFlightState: { phase: 'parked_on_ground' },
    settings: { capytorioPeacefulSausageDogs: true, capytorioMaxSausageDogLength: 24 },
    callbacks: {
      onCapytorioStarterTutorialUpdate: (_snap: StarterTutorialSnapshot) => {},
      onModeNotification: (_msg: string) => {},
    },
    seamlessUniverse: { setFocusedCapytorioPlanet: () => {} },
    capytorioStepCallbacks: undefined as CapytorioStepCallbacks | undefined,
    capytorioGroup: { visible: true },
    capytorioRenderer: {
      planetarySurfaceLayer: {
        requestPlanetMapForPlanet: () => {},
        getBakedPlanetMap: () => null,
      },
      hasSpacePlatformRenderer: () => true,
      attachSpacePlatformRenderer: () => {},
      setAutopilotTargetBeacon: () => {},
      sync: () => {},
    },
    capytorioRuntime: {
      CapytorioFactoryEngine,
      setActiveCapytorioPlanet,
      isPlanetTierLoaded: (pid: string) => loadedPlanets.has(pid),
      ensurePlanetTierLoaded: async (pid: string) => {
        loadedPlanets.add(pid);
        planetTierEnsureCalls.push(pid);
        return { createKernel: () => makePlanetKernel(pid) };
      },
      ensureSpaceTierLoaded: async () => {
        spaceTierLoaded = true;
        return {
          createSpacePlatformEngine: () => spaceEngine,
          createOrbitalLogistics: () => orbitalLogistics,
          createTriggerTechs: () => triggerTechs,
          createSpacePlatformRenderer: () => ({}),
        };
      },
      createFactoryExtensions: (se: CapytorioSpacePlatformEngine | null) => ({
        spacePlatformEngine: se ?? spaceEngine,
        orbitalLogistics,
        triggerTechs,
      }),
    },
    ensureCapytorioLoaded: async () => host.capytorioEngine,
    enterCapytorio: () => {},
    getActiveLandingSite: () => ({ id: 'capytorio', padX: 0, padZ: 0 }),
    syncUfoDomDataset: () => {},
    ensureCapytorioRenderer: () => null,
    emitCapytorioSnapshot: () => {},
    flushCapytorioAutosave: () => {},
    markCapytorioDirty: () => {
      host.capytorioAutoSaveDirty = true;
    },
    emitTelemetry: () => {},
    addCameraTrauma: () => {},
    vfxEngine: null,
  };

  const controller = new CapytorioPlayController(
    host as unknown as ConstructorParameters<typeof CapytorioPlayController>[0]
  );

  return {
    controller,
    host,
    universe,
    spaceEngine,
    orbitalLogistics,
    triggerTechs,
    capysEngine,
    loadedPlanets,
    planetTierEnsureCalls,
    isSpaceTierLoaded: () => spaceTierLoaded,
    createSurfaceEngine: (sid: CapytorioSurfaceId, props: CapytorioSurfaceProperties) => {
      const eng = new CapytorioFactoryEngine(null, {
        spacePlatformEngine: spaceEngine,
        orbitalLogistics,
        triggerTechs,
      });
      eng.surfaceId = sid;
      eng.surfaceProperties = { ...props };
      eng.freeBuildMode = true;
      return eng;
    },
  };
}

test('F12-T1-02: Planet tutorial launch attaches matching planet tier, switches surface, keeps hero visible, and provides PlanetTutorialHost', async () => {
  const h = createControllerHarness();
  try {
    const receivedHosts = new Map<string, PlanetTutorialHost>();
    const loader: CapytorioExtendedTutorialRunnerLoader = (ctx) => {
      if (ctx.planetHost) {
        receivedHosts.set(ctx.tutorialKind, ctx.planetHost);
        return new ConcreteTestPlanetRunner(ctx.engine, ctx.host, ctx.planetHost);
      }
      return null;
    };
    h.controller.setExtendedTutorialRunnerLoader(loader);

    const planets: readonly CapytorioPlanetAutopilotTutorialKind[] = [
      'lava_world',
      'zappy_world',
      'swamp_world',
      'penguin_world',
    ];

    for (const pid of planets) {
      const snap = await h.controller.startCapytorioStarterTutorial(pid);
      assert.ok(snap, `Expected snapshot launching ${pid}`);
      assert.equal(snap.status, 'running', `${pid} runner must enter running status`);
      assert.equal(snap.tutorialId, pid);
      assert.equal(h.controller.getPhysicalSurfaceId(), pid);
      assert.equal(getActiveCapytorioPlanet(), pid);
      assert.equal(h.controller.isRemoteViewActive(), false);
      assert.equal(h.host.heroCapy.visible, true);
      assert.equal(h.loadedPlanets.has(pid), true);

      const eng = h.universe.getSurfaceEngine(pid)!;
      assert.ok(eng);
      if (pid === 'lava_world') assert.ok(eng.lavaWorldKernel, 'lavaWorldKernel must be attached');
      if (pid === 'zappy_world') assert.ok(eng.zappyWorldKernel, 'zappyWorldKernel must be attached');
      if (pid === 'swamp_world') assert.ok(eng.swampWorldKernel, 'swampWorldKernel must be attached');
      if (pid === 'penguin_world') assert.ok(eng.penguinWorldKernel, 'penguinWorldKernel must be attached');

      const pHost = receivedHosts.get(pid)!;
      assert.ok(pHost);
      assert.equal(pHost.planetId, pid);
      assert.equal(pHost.getActivePlanetId?.(), pid);
      pHost.seedStarterImportItems?.({ holmium_plate: 4 });
      assert.ok(eng.getPocketItemCount('holmium_plate') >= 4);
    }
  } finally {
    h.controller.stopCapytorioStarterTutorial(false);
    h.universe.dispose();
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F12-T1-03: Space ship tutorial launch preserves capys_world physical surface & space_platform_1, opens Remote View, and works while remotely viewing', async () => {
  const h = createControllerHarness();
  try {
    // Pre-create PR 2 stationary White Science station (space_platform_1) to assert coexistence
    const pr2Station = h.spaceEngine.createPlatformFromStarterPack(
      'capys_world',
      h.universe,
      h.createSurfaceEngine,
      'White Science Station'
    );
    assert.equal(pr2Station.snapshot.surfaceId, 'space_platform_1');

    // Place a Rocket Silo and Cargo Landing Pad on capys_world so SpaceShipTutorialHost calls succeed during Remote View
    const silo = h.capysEngine.placeMachine('rocket_silo', 12, 12, 0).machine!;
    const pad = h.capysEngine.placeMachine('cargo_landing_pad', -14, 12, 0).machine!;
    assert.ok(silo && pad);
    const siloState = h.orbitalLogistics.ensureSiloState(silo);
    siloState.cargoInventory.iron_plate = 50;

    let probeRunner: MinimalSpaceShipProbeRunner | null = null;
    h.controller.setExtendedTutorialRunnerLoader((ctx) => {
      if (ctx.tutorialKind === 'space_ship' && ctx.spaceShipHost) {
        probeRunner = new MinimalSpaceShipProbeRunner(ctx.host, ctx.spaceShipHost);
        return probeRunner;
      }
      return null;
    });

    const snap = await h.controller.startCapytorioStarterTutorial('space_ship');
    assert.ok(snap && probeRunner);
    assert.equal(h.isSpaceTierLoaded(), true);
    assert.equal(snap.status, 'running');
    assert.equal(snap.tutorialId, 'space_ship');
    assert.equal(h.controller.getPhysicalSurfaceId(), 'capys_world');
    assert.equal(h.capysEngine.getPocketItemCount('iron_plate'), 88);

    const shipId = (probeRunner as MinimalSpaceShipProbeRunner).platformId!;
    assert.equal(shipId, 'space_platform_2', 'Transport ship must NOT hijack PR 2 space_platform_1');
    assert.equal(h.controller.isRemoteViewActive(), true);
    assert.equal(h.controller.getViewedSurfaceId(), shipId);
    assert.equal(h.host.heroCapy.visible, false);

    // SpaceShipTutorialHost operations must work seamlessly while in Remote View on space_platform_2!
    const shipHost = (probeRunner as MinimalSpaceShipProbeRunner).spaceShipHost;
    assert.equal(
      shipHost.setPlatformOrbitalRequests(shipId, [{ itemId: 'iron_plate', minCount: 50 }]),
      true
    );
    assert.equal(
      shipHost.setLandingPadOrbitalRequests([{ itemId: 'metallurgic_science_pack', minCount: 20 }]),
      true
    );
    assert.equal(pad.orbitalRequests?.[0]?.itemId, 'metallurgic_science_pack');
    assert.equal(shipHost.launchSiloCargo(12, 12, shipId), true, 'launchSiloCargo must target capys_world even during Remote View');
    assert.equal(
      shipHost.setPlatformSchedule(
        shipId,
        [
          { planetId: 'capys_world', waitCondition: 'time_elapsed', waitSec: 2 },
          { planetId: 'lava_world', waitCondition: 'time_elapsed', waitSec: 2 },
        ],
        false
      ),
      true
    );
    assert.equal(shipHost.getPlatformSnapshot(shipId)?.schedule.length, 2);
  } finally {
    h.controller.stopCapytorioStarterTutorial(false);
    h.universe.dispose();
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F12-T2-01: Mid-run tutorial switching (lava_world -> zappy_world -> space_ship) tears down prior runners cleanly and keeps pocket intact', async () => {
  const h = createControllerHarness();
  try {
    const runners: CapytorioAutopilotRunner[] = [];
    h.controller.setExtendedTutorialRunnerLoader((ctx) => {
      if (ctx.planetHost) {
        const r = new ConcreteTestPlanetRunner(ctx.engine, ctx.host, ctx.planetHost);
        runners.push(r);
        return r;
      }
      if (ctx.spaceShipHost) {
        const r = new MinimalSpaceShipProbeRunner(ctx.host, ctx.spaceShipHost);
        runners.push(r);
        return r;
      }
      return null;
    });

    const lavaSnap = await h.controller.startCapytorioStarterTutorial('lava_world');
    assert.equal(lavaSnap?.status, 'running');
    for (let i = 0; i < 10; i++) runners[0].tick(0.05);

    const zappySnap = await h.controller.startCapytorioStarterTutorial('zappy_world');
    assert.equal(runners[0].getStatus(), 'idle', 'Previous lava_world runner must be stopped');
    assert.equal(zappySnap?.status, 'running');
    assert.equal(h.controller.getPhysicalSurfaceId(), 'zappy_world');

    const shipSnap = await h.controller.startCapytorioStarterTutorial('space_ship');
    assert.equal(runners[1].getStatus(), 'idle', 'Previous zappy_world runner must be stopped');
    assert.equal(shipSnap?.status, 'running');
    assert.equal(h.controller.getPhysicalSurfaceId(), 'capys_world');
    assert.equal(h.capysEngine.getPocketItemCount('iron_plate'), 88);
  } finally {
    h.controller.stopCapytorioStarterTutorial(false);
    h.universe.dispose();
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F12-T2-02: Launching Penguin World tutorial while already in Remote View exits Remote View with hero visible and pocket intact', async () => {
  const h = createControllerHarness();
  try {
    const station = h.spaceEngine.createPlatformFromStarterPack(
      'capys_world',
      h.universe,
      h.createSurfaceEngine,
      'Orbital Hub'
    );
    assert.equal(h.controller.openRemoteViewSurface(station.snapshot.surfaceId).ok, true);
    assert.equal(h.controller.isRemoteViewActive(), true);
    assert.equal(h.host.heroCapy.visible, false);

    h.controller.setExtendedTutorialRunnerLoader((ctx) =>
      ctx.planetHost ? new ConcreteTestPlanetRunner(ctx.engine, ctx.host, ctx.planetHost) : null
    );

    const pengSnap = await h.controller.startCapytorioStarterTutorial('penguin_world');
    assert.equal(pengSnap?.status, 'running');
    assert.equal(h.controller.isRemoteViewActive(), false);
    assert.equal(h.controller.getPhysicalSurfaceId(), 'penguin_world');
    assert.equal(h.host.heroCapy.visible, true);
    assert.equal(h.universe.getSurfaceEngine('penguin_world')?.getPocketItemCount('iron_plate'), 88);
  } finally {
    h.controller.stopCapytorioStarterTutorial(false);
    h.universe.dispose();
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F12-T2-03: Unknown / invalid tutorial launch target returns null with zero side effects or planet mutation', async () => {
  const h = createControllerHarness();
  try {
    const beforePlanet = h.host.activeCapytorioPlanetId;
    const beforeSeq = h.host.capytorioStarterTutorialStartSeq;
    const res = await h.controller.startCapytorioStarterTutorial(
      'capytorio_nonexistent_autopilot' as CapytorioAutopilotTutorialKind
    );
    assert.equal(res, null);
    assert.equal(h.host.activeCapytorioPlanetId, beforePlanet);
    assert.equal(h.host.capytorioStarterTutorialStartSeq, beforeSeq);
    assert.equal(h.host.capytorioStarterTutorial, null);
  } finally {
    h.universe.dispose();
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F12-T2-04 & CapytorioPlanetTutorialBase contracts: wrong-surface guard, tech-gate DFS without snapshot storm, pause/undo/takeOver, and minimal host degradation', () => {
  try {
    // 1. Wrong-surface guard transitions cleanly to blocked with zero throws or mutations
    setActiveCapytorioPlanet('capys_world');
    const capysEng = new CapytorioFactoryEngine();
    capysEng.resetToBlankStarterField();
    let emitCount = 0;
    const minimalHost: StarterTutorialHost = {
      getHeroLocalPos: (out) => {
        out.x = 0;
        out.z = 0;
      },
      onSnapshotChanged: () => {
        emitCount++;
      },
    };
    const wrongRunner = new ConcreteTestPlanetRunner(capysEng, minimalHost, {
      planetId: 'lava_world',
    });
    const wrongSnap = wrongRunner.start();
    assert.equal(wrongSnap.status, 'blocked');
    assert.ok(wrongSnap.blockedReason?.includes('Lava World'));

    // 2. Survival tech-gate skips trigger-blocked branch with ZERO idle snapshot storm
    setActiveCapytorioPlanet('lava_world');
    const lavaEng = new CapytorioFactoryEngine(null, undefined, { surfaceId: 'lava_world' });
    lavaEng.surfaceId = 'lava_world';
    lavaEng.surfaceProperties = { ...DEFAULT_CAPYTORIO_SURFACE_PROPERTIES.lava_world };
    lavaEng.freeBuildMode = false;
    lavaEng.resetToBlankStarterField();

    const dfsRes = resolveNextPrereqResearchSkippingTriggers(lavaEng, ['metallurgic_science_pack']);
    assert.ok(
      dfsRes.researchableTechId !== null || dfsRes.triggerBlockedTechId !== null,
      'Tech gate DFS must classify deep Space Age prerequisites cleanly'
    );

    emitCount = 0;
    const gatedRunner = new ConcreteTestPlanetRunner(
      lavaEng,
      minimalHost,
      { planetId: 'lava_world' },
      { requiredTechs: ['automation'] }
    );
    const gateSnap = gatedRunner.start();
    assert.equal(gateSnap.status, 'running');
    assert.equal(gateSnap.planet?.awaitingTech, true);
    const emitsAfterStart = emitCount;
    for (let i = 0; i < 30; i++) {
      gatedRunner.tick(0.05);
    }
    assert.equal(emitCount, emitsAfterStart, 'Waiting at tech gate must produce ZERO idle snapshot spam');

    // Queue prereq -> unlocks -> builds -> pause/resume/speed/undo/takeOver & minimal host fallback
    assert.equal(gatedRunner.queueSciencePrereqs(), true);
    lavaEng.unlockedTechs.add('automation');
    gatedRunner.setSpeed(4);
    gatedRunner.tick(0.05); // plans
    gatedRunner.tick(0.05); // executes place_machine
    assert.equal(gatedRunner.getSnapshot().machinesPlaced, 1);
    assert.equal(gatedRunner.canUndoStep(), true);

    gatedRunner.pause();
    assert.equal(gatedRunner.getStatus(), 'paused');
    const countBeforePausedTicks = lavaEng.machines.size;
    for (let i = 0; i < 10; i++) gatedRunner.tick(0.05);
    assert.equal(lavaEng.machines.size, countBeforePausedTicks);

    const undoRes = gatedRunner.undoLastStep();
    assert.equal(undoRes.ok, true);
    gatedRunner.resume();
    gatedRunner.tick(0.05); // re-places solar panel
    gatedRunner.verifyDone = true;
    gatedRunner.tick(0.05);
    assert.equal(gatedRunner.getStatus(), 'completed');

    // Idempotent adoption helper finds placed solar panel cleanly
    const placedSolar = lavaEng.getMachineListReadonly().find((m) => m.variantItemId === 'solar_panel')!;
    assert.ok(placedSolar);
    const adopted = adoptExistingMachineByVariant(lavaEng, 'solar_panel', placedSolar.gx, placedSolar.gz, 4);
    assert.equal(adopted?.id, placedSolar.id);

    gatedRunner.takeOver();
    assert.equal(gatedRunner.getStatus(), 'idle');
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CapytorioPlanetTutorialBase planetary search helpers locate clusters, shorelines, and clear dry pads across outer planets', () => {
  try {
    // 1. Lava World: tungsten_ore (R >= 260) + lava shoreline + clear dry pad
    setActiveCapytorioPlanet('lava_world');
    const lavaEng = new CapytorioFactoryEngine(null, undefined, { surfaceId: 'lava_world' });
    lavaEng.surfaceId = 'lava_world';
    lavaEng.resetToBlankStarterField();

    const tungsten = findNearestPlanetaryResourceCluster('tungsten_ore', 0, 0, 0, 480, 1);
    assert.ok(tungsten && tungsten.tiles.length >= 1, 'Expected tungsten_ore cluster on Lava World');
    const lavaShore = findNearestPlanetaryShorelineSite(lavaEng, {
      centerGx: 0,
      centerGz: 0,
      maxRadius: 160,
      liquidTerrains: new Set(['lava', 'lava-hot']),
    });
    assert.ok(lavaShore, 'Expected lava shoreline on Lava World');
    const lavaPad = findClearDryBuildPad(lavaEng, 5, 5, 0, 0, 80);
    assert.ok(lavaPad, 'Expected clear 5x5 dry build pad on Lava World');

    // 2. Zappy World: scrap cluster (off-island capable)
    setActiveCapytorioPlanet('zappy_world');
    const scrap = findNearestPlanetaryResourceCluster('scrap', 0, 0, 0, 200, 1);
    assert.ok(scrap && scrap.tiles.length >= 1, 'Expected scrap cluster on Zappy World');

    // 3. Penguin World: ammoniacal ocean shoreline
    setActiveCapytorioPlanet('penguin_world');
    const pengEng = new CapytorioFactoryEngine(null, undefined, { surfaceId: 'penguin_world' });
    pengEng.surfaceId = 'penguin_world';
    pengEng.resetToBlankStarterField();
    const ammoShore = findNearestPlanetaryShorelineSite(pengEng, {
      centerGx: 0,
      centerGz: 0,
      maxRadius: 120,
      liquidTerrains: new Set(['ammonia', 'ammoniacal-ocean', 'ammoniacal-ocean-2', 'brash-ice']),
    });
    assert.ok(ammoShore, 'Expected ammoniacal ocean shoreline on Penguin World');
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('findNearestPlanetaryResourceCluster respects outer-ring minRadius on Lava World tungsten_ore and minRadius > maxRadius boundary', () => {
  try {
    // 1. Lava World seed 314159: outer-ring tungsten_ore at R >= 260 must NOT be starved by inner patches
    setActiveCapytorioMapGen({ ...getActiveCapytorioMapGen(), seed: 314159 }, 'lava_world');
    const lavaTungsten = findNearestPlanetaryResourceCluster('tungsten_ore', 0, 0, 260, 500, 1);
    assert.ok(lavaTungsten, 'Expected outer-ring tungsten_ore cluster on Lava World seed 314159 at R >= 260');
    assert.ok(
      lavaTungsten.distanceTiles >= 260 && lavaTungsten.distanceTiles <= 500,
      `Expected Lava World tungsten_ore distanceTiles in [260, 500], got ${lavaTungsten.distanceTiles}`
    );
    for (const tile of lavaTungsten.tiles) {
      const dist = Math.hypot(tile.gx, tile.gz);
      assert.ok(dist >= 260, `Expected every tungsten_ore tile at R >= 260, got ${dist}`);
    }

    // 2. Boundary test: minRadius > maxRadius returns null / [] cleanly
    assert.equal(findNearestPlanetaryResourceCluster('scrap', 0, 0, 300, 200, 1), null);
    assert.deepEqual(findNearestCapytorioResourceTiles('scrap', 0, 0, 200, 12, 300), []);
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('findNearestPlanetaryResourceCluster respects outer-ring minRadius on Zappy World scrap across unseen seeds', () => {
  try {
    // Zappy World seeds 314159, 271828, 161803: outer-ring scrap at R >= 120 must NOT be starved by inner patches
    for (const seed of [314159, 271828, 161803]) {
      setActiveCapytorioMapGen({ ...getActiveCapytorioMapGen(), seed }, 'zappy_world');
      const scrap = findNearestPlanetaryResourceCluster('scrap', 0, 0, 120, 320, 1);
      assert.ok(scrap, `Expected outer-ring scrap cluster on Zappy World seed ${seed} at R >= 120`);
      assert.ok(
        scrap.distanceTiles >= 120 && scrap.distanceTiles <= 320,
        `Expected Zappy World seed ${seed} scrap distanceTiles in [120, 320], got ${scrap.distanceTiles}`
      );
      for (const tile of scrap.tiles) {
        const dist = Math.hypot(tile.gx, tile.gz);
        assert.ok(dist >= 120, `Expected every Zappy World seed ${seed} scrap tile at R >= 120, got ${dist}`);
      }
    }
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

