/**
 * Autopilot tutorial director, planet/spaceship tutorial host adapters, planet transit
 * staging, and pause/resume/speed lifecycle extracted from CapytorioPlayController.
 */
import { CHRONO_VESSEL_ONE_TO_ONE_SCALE } from '../../engine/gpu/FramePerformanceGovernor';
import { AudioService } from '../../services/AudioService';
import {
  CAPYTORIO_WALK_HOME_STOP_RADIUS,
  TUTORIAL_AUTO_FRAME_MIN_ZOOM_DIST,
  resetTutorialInteractiveProximityState,
  resolveCapytorioWalkHomeTarget,
  setParkedOnGroundImmediate,
  type TutorialInteractiveProximityState,
} from '../../engine/UfoFlightSequence';
import type { CapytorioPlanetId } from '../../engine/OrbitalFlightPhysics';
import type {
  CapytorioDirection,
  CapytorioItemId,
  CapytorioMachineType,
  CapytorioRecipeId,
  CapytorioTechId,
} from '../core/CapytorioData';
import type {
  CapytorioFactoryEngine,
  CapytorioSerializedState,
  CapytorioInserterFilterMode,
  CapytorioSplitterPriority,
} from './CapytorioFactoryEngine';
import type { CapytorioSurfaceId, CapytorioSurfaceProperties } from './CapytorioSurfaceState';
import type { CapytorioUniverseManager } from './CapytorioUniverseManager';
import type { CapytorioRuntimeBundle } from '../CapytorioModuleLoader';
import {
  CAPYTORIO_TILE_SIZE_CONST as CAPYTORIO_TILE_SIZE,
  CAPYTORIO_WORLD_ORIGIN_X_CONST as CAPYTORIO_WORLD_ORIGIN_X,
  CAPYTORIO_WORLD_ORIGIN_Z_CONST as CAPYTORIO_WORLD_ORIGIN_Z,
} from '../CapytorioStateGuard';
import type {
  CapytorioOrbitalRequest,
  CapytorioSpaceLocationId,
  CapytorioSpaceRouteStop,
} from '../space/CapytorioSpaceContracts';
import type {
  CapytorioAutopilotRunner,
  CapytorioAutopilotTutorialKind,
  CapytorioAdvancedAutopilotTutorialKind,
  CapytorioPlanetAutopilotTutorialKind,
  CapytorioSpaceShipAutopilotTutorialKind,
  PlanetTutorialHost,
  SpaceShipTutorialHost,
  StarterTutorialHost,
  StarterTutorialSnapshot,
  StarterTutorialSpeed,
} from '../tutorial/CapytorioTutorialRunnerCore';
import type { CapytorioHostBridge } from '../CapytorioHostBridge';
import type { RailPlannerAnchorState } from './CapytorioRailAndBeltPlannerController';

export const VALID_CAPYTORIO_TUTORIAL_KINDS: ReadonlySet<string> = new Set<CapytorioAutopilotTutorialKind>([
  'starter_factory',
  'coal_power',
  'science_factory',
  'red_science',
  'green_science',
  'military_science',
  'blue_science',
  'purple_science',
  'yellow_science',
  'space_science',
  'logistics_network',
  'rail_network',
  'nuclear_power',
  'circuits_lab',
  'defense_vehicles',
  'quality_beacons',
  'advanced_rail',
  'blueprints_planning',
  'lava_world',
  'zappy_world',
  'swamp_world',
  'penguin_world',
  'space_ship',
  'booped_planet',
  'bio_world',
]);

export type CapytorioExtendedTutorialRunnerLoader = (ctx: {
  tutorialKind: CapytorioPlanetAutopilotTutorialKind | CapytorioSpaceShipAutopilotTutorialKind;
  engine: CapytorioFactoryEngine;
  host: StarterTutorialHost;
  planetHost?: PlanetTutorialHost;
  spaceShipHost?: SpaceShipTutorialHost;
}) => Promise<CapytorioAutopilotRunner | null> | CapytorioAutopilotRunner | null;

export interface PendingPlanetTutorialTransitState {
  seq: number;
  planetKind: CapytorioPlanetAutopilotTutorialKind;
  planetName: string;
  stage: 'walking_to_ufo' | 'flying_to_planet';
  host: StarterTutorialHost;
  speed: StarterTutorialSpeed;
  completing: boolean;
}

export interface CapytorioTutorialDriverHost {
  readonly host: CapytorioHostBridge;
  activeTutorialKind: CapytorioAutopilotTutorialKind | null;
  pendingPlanetTutorialTransit: PendingPlanetTutorialTransitState | null;
  extendedTutorialRunnerLoader: CapytorioExtendedTutorialRunnerLoader | null;
  tutorialUserZoomOverride: boolean;
  tutorialAutoBaseZoomDist: number;
  tutorialBuildZoomDist: number;
  tutorialElapsedSec: number;
  tutorialRecentActionCount: number;
  tutorialRecentActionCursor: number;
  readonly tutorialProximityState: TutorialInteractiveProximityState;
  heroPathHasMoreLegs: boolean;
  walkHomePathActive: boolean;
  readonly physicalSurfaceId: CapytorioPlanetId;
  readonly remoteViewActive: boolean;
  railPlannerAnchor: RailPlannerAnchorState | null;
  createPlatformSurfaceEngineFactory(
    sourceEngine: CapytorioFactoryEngine,
    universe: CapytorioUniverseManager,
    rt: CapytorioRuntimeBundle
  ): (sid: CapytorioSurfaceId, props: CapytorioSurfaceProperties, initial?: CapytorioSerializedState | null) => CapytorioFactoryEngine;
  disembarkVehicle(): boolean;
  ensurePlanetTierAttachedAsync(planetId: CapytorioPlanetId): Promise<void>;
  ensureRailsTierAttachedAsync(): Promise<void>;
  ensureSpaceTierAttachedAsync(): Promise<void>;
  exitRemoteView(): boolean;
  flushUiSnapshotNow(): void;
  launchRocketSiloAt(gx: number, gz: number): { ok: boolean; reason?: string; foundedPlatformId?: string; deliveredCount?: number };
  markCapytorioAutoSaveDirtyOnly(): void;
  markCapytorioDirty(): void;
  openRemoteViewSurface(surfaceId: CapytorioSurfaceId): { ok: boolean; reason?: string };
  recordTutorialActionPoint(localX: number, localZ: number): void;
  renameSpacePlatform(platformId: string, name: string): boolean;
  setRailPlannerAnchor(anchor: RailPlannerAnchorState | null): void;
  setSpacePlatformSchedule(
    platformId: string,
    schedule: ReadonlyArray<CapytorioSpaceRouteStop>,
    paused?: boolean,
    tutorialScheduleBypass?: boolean
  ): boolean;
  switchCapytorioPlanetSurface(planetId: CapytorioPlanetId): void;
}

export class CapytorioTutorialDriver {
  constructor(private readonly ctrl: CapytorioTutorialDriverHost) {}

  public setExtendedTutorialRunnerLoader(
    loader: CapytorioExtendedTutorialRunnerLoader | null
  ): void {
    this.ctrl.extendedTutorialRunnerLoader = loader;
  }

  public buildPlanetTutorialHost(
    planetId: CapytorioPlanetAutopilotTutorialKind
  ): PlanetTutorialHost {
    return {
      planetId,
      getActivePlanetId: () => this.ctrl.physicalSurfaceId,
      ensurePlanetTierAttached: () => this.ctrl.ensurePlanetTierAttachedAsync(planetId),
      placeOverlayTile: (gx, gz, tileId) => {
        const eng =
          this.ctrl.host.capytorioUniverse?.getSurfaceEngine(planetId) ?? this.ctrl.host.capytorioEngine;
        if (!eng) return false;
        const res = eng.placeTileOverlay(tileId, gx, gz, { freeBuild: true });
        if (res.ok) this.ctrl.markCapytorioDirty();
        return res.ok;
      },
      isTileLightningProtected: (gx, gz) => {
        const eng =
          this.ctrl.host.capytorioUniverse?.getSurfaceEngine(planetId) ?? this.ctrl.host.capytorioEngine;
        return Boolean(eng?.zappyWorldKernel?.isTileLightningProtected(eng, gx, gz));
      },
      getStormPhase: () => {
        const eng =
          this.ctrl.host.capytorioUniverse?.getSurfaceEngine(planetId) ?? this.ctrl.host.capytorioEngine;
        const z = eng?.zappyWorldKernel;
        if (!z) return null;
        const t = z.getTelemetry();
        return {
          stormActive: t.stormActive,
          stormTimeSec: t.stormTimeSec,
          totalEnergyHarvestedMj: t.totalEnergyHarvestedMj,
        };
      },
      getFrozenMachineCount: () => {
        const eng =
          this.ctrl.host.capytorioUniverse?.getSurfaceEngine(planetId) ?? this.ctrl.host.capytorioEngine;
        return eng?.penguinWorldKernel?.getTelemetry().frozenMachineCount ?? 0;
      },
      seedStarterImportItems: (items) => {
        const eng =
          this.ctrl.host.capytorioUniverse?.getSurfaceEngine(planetId) ?? this.ctrl.host.capytorioEngine;
        if (!eng) return;
        for (const [id, qty] of Object.entries(items)) {
          if (typeof qty === 'number' && qty > 0) {
            eng.addPocketItem(id as CapytorioItemId, Math.floor(qty));
          }
        }
        this.ctrl.markCapytorioDirty();
      },
    };
  }

  public buildSpaceShipTutorialHost(): SpaceShipTutorialHost {
    return {
      ensureSpaceTierAttached: () => this.ctrl.ensureSpaceTierAttachedAsync(),
      ensurePenguinTierAttached: () => this.ctrl.ensurePlanetTierAttachedAsync('penguin_world'),
      listPlatforms: () => this.ctrl.host.capytorioUniverse?.spacePlatformEngine?.listPlatforms() ?? [],
      ensureOrCreateTransportPlatform: (name: string, options?: { preferExactName?: boolean }) => {
        const universe = this.ctrl.host.capytorioUniverse;
        const rt: CapytorioRuntimeBundle | null = this.ctrl.host.capytorioRuntime ?? null;
        if (!universe?.spacePlatformEngine || !rt) return null;
        const existing = universe.spacePlatformEngine.listPlatforms();
        const trimmedName = name.trim();
        // Adopt an existing platform matching name, or (unless preferExactName) an existing
        // dedicated transport platform (preserving stationary space_platform_1 White Science station).
        const matched =
          existing.find((p) => p.name === trimmedName) ??
          (options?.preferExactName
            ? undefined
            : existing.find((p) => p.surfaceId !== 'space_platform_1'));
        if (matched) {
          const eng = universe.getSurfaceEngine(matched.surfaceId);
          if (eng) {
            return { surfaceId: matched.surfaceId, engine: eng };
          }
        }
        const capysEngine =
          universe.getSurfaceEngine('capys_world') ??
          universe.getSurfaceEngine(this.ctrl.physicalSurfaceId) ??
          this.ctrl.host.capytorioEngine;
        if (!capysEngine) return null;
        const created = universe.spacePlatformEngine.createPlatformFromStarterPack(
          'capys_world',
          universe,
          this.ctrl.createPlatformSurfaceEngineFactory(capysEngine, universe, rt),
          trimmedName || 'Capy Transport Ship',
          this.ctrl.host.capytorioStepCallbacks
        );
        this.ctrl.markCapytorioDirty();
        return { surfaceId: created.snapshot.surfaceId, engine: created.engine };
      },
      renamePlatform: (surfaceId: string, name: string) => this.ctrl.renameSpacePlatform(surfaceId, name),
      hasFoundationAt: (surfaceId: string, gx: number, gz: number, width = 1, height = 1) =>
        this.ctrl.host.capytorioUniverse?.spacePlatformEngine?.hasFoundationAt(
          surfaceId,
          gx,
          gz,
          width,
          height
        ) ?? false,
      placeFoundationTile: (surfaceId: string, gx: number, gz: number) => {
        const ok =
          this.ctrl.host.capytorioUniverse?.spacePlatformEngine?.placeFoundationTile(surfaceId, gx, gz) ??
          false;
        if (ok) this.ctrl.markCapytorioDirty();
        return ok;
      },
      setPlatformOrbitalRequests: (
        surfaceId: string,
        requests: ReadonlyArray<CapytorioOrbitalRequest>
      ) => {
        const ok =
          this.ctrl.host.capytorioUniverse?.spacePlatformEngine?.setPlatformOrbitalRequests(
            surfaceId,
            requests.map((r) => ({ ...r }))
          ) ?? false;
        if (ok) this.ctrl.markCapytorioDirty();
        return ok;
      },
      setLandingPadOrbitalRequests: (
        requests: ReadonlyArray<CapytorioOrbitalRequest>,
        padGx?: number,
        padGz?: number
      ) => {
        const universe = this.ctrl.host.capytorioUniverse;
        // Always resolve the physical planetary surface (never the remote-viewed space platform)
        const planetEng =
          universe?.getSurfaceEngine(this.ctrl.physicalSurfaceId) ??
          universe?.getSurfaceEngine('capys_world') ??
          this.ctrl.host.capytorioEngine;
        if (!planetEng) return false;
        let pad =
          typeof padGx === 'number' && typeof padGz === 'number'
            ? planetEng.getMachineAt(padGx, padGz)
            : null;
        if (!pad || pad.variantItemId !== 'cargo_landing_pad') {
          const machines = planetEng.getMachineListReadonly();
          pad = null;
          for (let i = 0; i < machines.length; i++) {
            if (machines[i].variantItemId === 'cargo_landing_pad') {
              pad = machines[i];
              break;
            }
          }
        }
        if (!pad || pad.variantItemId !== 'cargo_landing_pad') return false;
        pad.orbitalRequests = requests.map((r) => ({ ...r }));
        this.ctrl.markCapytorioDirty();
        return true;
      },
      launchSiloCargo: (siloGx: number, siloGz: number, targetPlatformId?: string) => {
        const universe = this.ctrl.host.capytorioUniverse;
        const rt: CapytorioRuntimeBundle | null = this.ctrl.host.capytorioRuntime ?? null;
        // Resolve the physical planetary engine so silo launches work even while Remote View is active on the ship
        const planetEng =
          universe?.getSurfaceEngine(this.ctrl.physicalSurfaceId) ??
          universe?.getSurfaceEngine('capys_world') ??
          this.ctrl.host.capytorioEngine;
        if (!planetEng || !universe?.spacePlatformEngine || !planetEng.orbitalLogistics || !rt) {
          return false;
        }
        const silo = planetEng.getMachineAt(siloGx, siloGz);
        if (!silo || silo.variantItemId !== 'rocket_silo') return false;
        const siloState = planetEng.orbitalLogistics.ensureSiloState(silo);
        if (targetPlatformId !== undefined) {
          siloState.targetPlatformId = targetPlatformId;
        }
        if (siloState.phase === 'building') {
          siloState.rocketPartsBuilt = Math.max(siloState.rocketPartsBuilt, 100);
          planetEng.orbitalLogistics.ensureSiloState(silo);
          if (siloState.phase === 'building') {
            siloState.phase = 'ready';
          }
        }
        const res = planetEng.orbitalLogistics.launchSilo(
          planetEng,
          silo,
          universe.spacePlatformEngine,
          universe,
          this.ctrl.createPlatformSurfaceEngineFactory(planetEng, universe, rt),
          this.ctrl.host.capytorioStepCallbacks
        );
        if (res.ok) {
          AudioService.playJump();
          this.ctrl.markCapytorioDirty();
        }
        return res.ok;
      },
      setPlatformDestination: (surfaceId: string, destPlanetId: CapytorioSpaceLocationId | null) => {
        const engine = this.ctrl.host.capytorioEngine;
        const universe = this.ctrl.host.capytorioUniverse;
        if (!engine || !universe?.spacePlatformEngine) return false;
        const res = universe.spacePlatformEngine.setPlatformDestination(
          surfaceId,
          destPlanetId,
          engine.unlockedTechs,
          true
        );
        if (res.ok) {
          this.ctrl.markCapytorioDirty();
        }
        return res.ok;
      },
      setPlatformSchedule: (
        surfaceId: string,
        stops: ReadonlyArray<CapytorioSpaceRouteStop>,
        paused?: boolean,
        tutorialScheduleBypass?: boolean
      ) => this.ctrl.setSpacePlatformSchedule(surfaceId, stops, paused, tutorialScheduleBypass),
      getPlatformSnapshot: (surfaceId: string) =>
        this.ctrl.host.capytorioUniverse?.spacePlatformEngine?.getPlatform(surfaceId) ?? null,
      openRemoteViewSurface: (surfaceId: string) => this.ctrl.openRemoteViewSurface(surfaceId).ok,
      closeRemoteViewSurface: () => this.ctrl.exitRemoteView(),
    };
  }

  public hasPlanetKernelAttached(
    engine: CapytorioFactoryEngine | null | undefined,
    planetId: CapytorioPlanetAutopilotTutorialKind
  ): boolean {
    if (!engine) return false;
    if (planetId === 'lava_world') return Boolean(engine.lavaWorldKernel);
    if (planetId === 'zappy_world') return Boolean(engine.zappyWorldKernel);
    if (planetId === 'swamp_world') return Boolean(engine.swampWorldKernel);
    return Boolean(engine.penguinWorldKernel);
  }

  public async preparePlanetTutorialSurfaceAsync(
    planetId: CapytorioPlanetAutopilotTutorialKind
  ): Promise<CapytorioFactoryEngine | null> {
    await this.ctrl.ensurePlanetTierAttachedAsync(planetId);
    if (this.ctrl.host.disposed) return null;
    this.ctrl.switchCapytorioPlanetSurface(planetId);
    const activeEng =
      this.ctrl.host.capytorioUniverse?.getSurfaceEngine(planetId) ?? this.ctrl.host.capytorioEngine;
    // Guarantee kernel attachment even when a newly created surface engine came from a mock/headless harness
    if (activeEng && !this.hasPlanetKernelAttached(activeEng, planetId)) {
      await this.ctrl.ensurePlanetTierAttachedAsync(planetId);
    }
    return this.ctrl.host.capytorioUniverse?.getSurfaceEngine(planetId) ?? this.ctrl.host.capytorioEngine ?? null;
  }

  public async loadExtendedTutorialRunner(ctx: {
    tutorialKind: CapytorioPlanetAutopilotTutorialKind | CapytorioSpaceShipAutopilotTutorialKind;
    engine: CapytorioFactoryEngine;
    host: StarterTutorialHost;
    planetHost?: PlanetTutorialHost;
    spaceShipHost?: SpaceShipTutorialHost;
  }): Promise<CapytorioAutopilotRunner | null> {
    if (this.ctrl.extendedTutorialRunnerLoader) {
      return await this.ctrl.extendedTutorialRunnerLoader(ctx);
    }
    if (ctx.tutorialKind === 'lava_world' && ctx.planetHost) {
      const mod = await import('../tutorial/planets/lava/CapytorioLavaTutorialRunner');
      return new mod.CapytorioLavaTutorialRunner(ctx.engine, ctx.host, ctx.planetHost);
    }
    if (ctx.tutorialKind === 'zappy_world' && ctx.planetHost) {
      const mod = await import('../tutorial/planets/zappy/CapytorioZappyTutorialRunner');
      return new mod.CapytorioZappyTutorialRunner(ctx.engine, ctx.host, ctx.planetHost);
    }
    if (ctx.tutorialKind === 'swamp_world' && ctx.planetHost) {
      const mod = await import('../tutorial/planets/swamp/CapytorioSwampTutorialRunner');
      return new mod.CapytorioSwampTutorialRunner(ctx.engine, ctx.host, ctx.planetHost);
    }
    if (ctx.tutorialKind === 'penguin_world' && ctx.planetHost) {
      const mod = await import('../tutorial/planets/penguin/CapytorioPenguinTutorialRunner');
      return new mod.CapytorioPenguinTutorialRunner(ctx.engine, ctx.host, ctx.planetHost);
    }
    if (ctx.tutorialKind === 'space_ship' && ctx.spaceShipHost) {
      const mod = await import('../tutorial/space/CapytorioSpaceShipTutorialRunner');
      return new mod.CapytorioSpaceShipTutorialRunner(ctx.engine, ctx.host, ctx.spaceShipHost);
    }
    if (ctx.tutorialKind === 'booped_planet' && ctx.spaceShipHost) {
      const mod = await import('../tutorial/endgame/CapytorioEndgameTutorialRunner');
      return new mod.CapytorioEndgameTutorialRunner(ctx.engine, ctx.host, ctx.spaceShipHost);
    }
    return null;
  }

  public async startCapytorioStarterTutorial(
    tutorialKind: CapytorioAutopilotTutorialKind = 'starter_factory'
  ): Promise<StarterTutorialSnapshot | null> {
    if (this.ctrl.host.disposed) return null;
    // Strict runtime whitelist guard: unknown launch targets fail safely with zero side effects
    if (!VALID_CAPYTORIO_TUTORIAL_KINDS.has(tutorialKind)) {
      return null;
    }
    const seq = ++this.ctrl.host.capytorioStarterTutorialStartSeq;
    const isCoalPower = tutorialKind === 'coal_power';
    const scienceFocus:
      | 'all'
      | 'red'
      | 'green'
      | 'military'
      | 'blue'
      | 'purple'
      | 'yellow'
      | 'space'
      | null =
      tutorialKind === 'science_factory'
        ? 'all'
        : tutorialKind === 'red_science'
          ? 'red'
          : tutorialKind === 'green_science'
            ? 'green'
            : tutorialKind === 'military_science'
              ? 'military'
              : tutorialKind === 'blue_science'
                ? 'blue'
                : tutorialKind === 'purple_science'
                  ? 'purple'
                  : tutorialKind === 'yellow_science'
                    ? 'yellow'
                    : tutorialKind === 'space_science'
                      ? 'space'
                      : null;
    const isScience = scienceFocus !== null;
    const systemsKind: 'logistics_network' | 'rail_network' | 'nuclear_power' | null =
      tutorialKind === 'logistics_network' ||
      tutorialKind === 'rail_network' ||
      tutorialKind === 'nuclear_power'
        ? tutorialKind
        : null;
    const advancedKind: CapytorioAdvancedAutopilotTutorialKind | null =
      tutorialKind === 'circuits_lab' ||
      tutorialKind === 'defense_vehicles' ||
      tutorialKind === 'quality_beacons' ||
      tutorialKind === 'advanced_rail' ||
      tutorialKind === 'blueprints_planning'
        ? tutorialKind
        : null;
    const planetKind: CapytorioPlanetAutopilotTutorialKind | null =
      tutorialKind === 'lava_world' ||
      tutorialKind === 'zappy_world' ||
      tutorialKind === 'swamp_world' ||
      tutorialKind === 'penguin_world'
        ? tutorialKind
        : null;
    const isSpaceShip = tutorialKind === 'space_ship' || tutorialKind === 'booped_planet';
    const isBioWorld = tutorialKind === 'bio_world';

    if (this.ctrl.host.capytorioStarterTutorial) {
      this.ctrl.host.capytorioStarterTutorial.stop();
      this.ctrl.host.capytorioStarterTutorial = null;
      this.ctrl.activeTutorialKind = null;
    }
    this.ctrl.pendingPlanetTutorialTransit = null;

    // Disembark any drivable vehicle before starting Autopilot tutorials
    if (this.ctrl.host.capytorioEngine?.vehicleSystem?.getEmbarkedVehicle()) {
      this.ctrl.disembarkVehicle();
    }

    const canFlyViaUfo =
      planetKind !== null && typeof this.ctrl.host.flyToCapytorioPlanet === 'function';
    const alreadyOnTargetPlanet =
      planetKind !== null &&
      this.ctrl.physicalSurfaceId === planetKind &&
      this.ctrl.host.currentMode === 'capytorio' &&
      !this.ctrl.host.seamlessZoomActive &&
      this.ctrl.host.activeCapytorioPlanetId === planetKind;
    const needsRemotePlanetFlight = planetKind !== null && canFlyViaUfo && !alreadyOnTargetPlanet;

    if (!needsRemotePlanetFlight) {
      // Ensure we are on the Capytorio planet surface with the Capybara on foot
      if (this.ctrl.host.currentMode !== 'capytorio' || this.ctrl.host.seamlessZoomActive) {
        this.ctrl.host.enterCapytorio(true);
      }
      if (this.ctrl.host.ufoFlightState.phase !== 'parked_on_ground') {
        setParkedOnGroundImmediate(
          this.ctrl.host.ufoFlightState,
          this.ctrl.host.getActiveLandingSite('capytorio'),
          CHRONO_VESSEL_ONE_TO_ONE_SCALE
        );
        this.ctrl.host.heroLocalPos.set(0, 0, 4.35);
        this.ctrl.host.heroVelocity.set(0, 0, 0);
        this.ctrl.host.heroCapy.visible = true;
        this.ctrl.host.syncUfoDomDataset();
      }
      this.ctrl.host.capytorioWalkHomeActive = false;
    }
    this.ctrl.tutorialUserZoomOverride = false;
    this.ctrl.tutorialElapsedSec = 0;
    this.ctrl.tutorialRecentActionCount = 0;
    this.ctrl.tutorialRecentActionCursor = 0;
    const initTutorialZoom = this.ctrl.host.capytorioObliqueZoomDist;
    this.ctrl.tutorialAutoBaseZoomDist = Math.max(
      TUTORIAL_AUTO_FRAME_MIN_ZOOM_DIST,
      Number.isFinite(initTutorialZoom) && initTutorialZoom > 0
        ? initTutorialZoom
        : TUTORIAL_AUTO_FRAME_MIN_ZOOM_DIST
    );
    this.ctrl.tutorialBuildZoomDist = this.ctrl.tutorialAutoBaseZoomDist;

    const host: StarterTutorialHost = {
      getHeroLocalPos: (out: { x: number; z: number }) => {
        out.x = this.ctrl.host.heroLocalPos.x;
        out.z = this.ctrl.host.heroLocalPos.z;
      },
      setSelectedTool: (_toolId: string) => {
        if (!this.ctrl.host.capytorioEngine) return;
        // Keep Inspect or Unselected/Move active during tutorials so players can freely inspect or roam
        if (
          this.ctrl.host.capytorioEngine.selectedTool !== 'inspect' &&
          this.ctrl.host.capytorioEngine.selectedTool !== 'none'
        ) {
          this.ctrl.host.capytorioEngine.selectedTool = 'inspect';
          this.ctrl.host.emitCapytorioSnapshot();
        }
      },
      onHandMineStrike: () => {
        AudioService.playCapytorioMine('ore');
        this.ctrl.markCapytorioAutoSaveDirtyOnly();
      },
      onMachinePlaced: (gx: number, gz: number, machineType: CapytorioMachineType) => {
        this.ctrl.recordTutorialActionPoint(gx * CAPYTORIO_TILE_SIZE, gz * CAPYTORIO_TILE_SIZE);
        AudioService.playCapytorioPlace(machineType);
        this.ctrl.host.markCapytorioDirty();
      },
      onBlueprintAction: (mode: 'copy' | 'paste', gx: number, gz: number) => {
        this.ctrl.recordTutorialActionPoint(gx * CAPYTORIO_TILE_SIZE, gz * CAPYTORIO_TILE_SIZE);
        AudioService.playCapytorioBlueprint(mode, 16);
        this.ctrl.host.markCapytorioDirty();
      },
      onPhaseAdvanced: (_idx: number, phaseTitle: string) => {
        AudioService.playCapytorioUiClick('tool');
        this.ctrl.host.callbacks.onModeNotification?.(`Tutorial: ${phaseTitle}`);
      },
      onSnapshotChanged: (snap: StarterTutorialSnapshot) => {
        this.ctrl.host.callbacks.onCapytorioStarterTutorialUpdate?.(snap);
      },
      onCompleted: (snap: StarterTutorialSnapshot) => {
        AudioService.playCapytorioTechComplete();
        this.ctrl.markCapytorioAutoSaveDirtyOnly();
        this.ctrl.host.flushCapytorioAutosave();
        this.ctrl.flushUiSnapshotNow();
        this.ctrl.host.callbacks.onModeNotification?.(
          isCoalPower
            ? snap.actionDetail || 'Coal Power Plant Online — 3.6 MW Steam power linked!'
            : isScience
              ? snap.actionDetail || 'Science & Labs Online — packs are feeding your Labs!'
              : systemsKind === 'logistics_network'
                ? snap.actionDetail || 'Beeport Logistics Online — Forager & Worker Bees are delivering!'
                : systemsKind === 'rail_network'
                  ? snap.actionDetail || 'Trains & Rail Online — Automatic ore shuttle is running!'
                  : systemsKind === 'nuclear_power'
                    ? snap.actionDetail || 'Nuclear Power Online — Twin 5x5 reactors generating 500°C steam!'
                    : advancedKind !== null
                      ? snap.actionDetail || 'Advanced Mastery Tutorial Complete!'
                      : planetKind === 'lava_world'
                      ? snap.actionDetail || 'Lava World Online — Foundries forging Metallurgic Science!'
                      : planetKind === 'zappy_world'
                        ? snap.actionDetail || 'Zappy World Online — Lightning grid powering Electromagnetic Science!'
                        : planetKind === 'swamp_world'
                          ? snap.actionDetail || 'Swamp World Online — Biochambers brewing Agricultural Science!'
                          : planetKind === 'penguin_world'
                            ? snap.actionDetail || 'Penguin World Online — Heated Cryogenic Plants crafting Science!'
                            : isSpaceShip
                              ? snap.actionDetail || 'Transport Ship Online — Interplanetary schedule running live!'
                              : isBioWorld
                                ? snap.actionDetail ||
                                  'Living Bio-World Online — Bees, Honey Hive, Bandana Workshop & Sausage-Dog Miner active!'
                                : 'Starter Factory Online — Gears, Belts & Inserters are running live!'
        );
      },
    };

    const orbitalHost = {
      launchStarterPlatformRocket: async (gx: number, gz: number) => {
        await this.ctrl.ensureSpaceTierAttachedAsync();
        const eng = this.ctrl.host.capytorioEngine;
        const silo = eng?.getMachineAt(gx, gz);
        if (eng?.orbitalLogistics && silo && silo.variantItemId === 'rocket_silo') {
          const siloState = eng.orbitalLogistics.ensureSiloState(silo);
          // Prime rocket parts (ensureSiloState clamps cleanly to catalog rocket_parts_required) & starter pack
          siloState.rocketPartsBuilt = Math.max(siloState.rocketPartsBuilt, 100);
          eng.orbitalLogistics.ensureSiloState(silo);
          if (siloState.phase === 'building') {
            siloState.phase = 'ready';
          }
          siloState.cargoInventory.space_platform_starter_pack = Math.max(
            1,
            siloState.cargoInventory.space_platform_starter_pack ?? 0
          );
        }
        const res = this.ctrl.launchRocketSiloAt(gx, gz);
        return { ok: res.ok, platformId: res.foundedPlatformId, reason: res.reason };
      },
      getSpacePlatformEngine: (platformId: string) =>
        this.ctrl.host.capytorioUniverse?.getSurfaceEngine(platformId) ?? null,
      placePlatformFoundation: (platformId: string, gx: number, gz: number) =>
        this.ctrl.host.capytorioUniverse?.spacePlatformEngine?.placeFoundationTile(platformId, gx, gz) ??
        false,
      setLandingPadOrbitalRequests: (
        gx: number,
        gz: number,
        requests: ReadonlyArray<{ itemId: CapytorioItemId; minCount: number }>
      ) => {
        const pad = this.ctrl.host.capytorioEngine?.getMachineAt(gx, gz);
        if (!pad || pad.variantItemId !== 'cargo_landing_pad') return false;
        pad.orbitalRequests = requests.map((r) => ({ itemId: r.itemId, minCount: r.minCount }));
        this.ctrl.markCapytorioDirty();
        return true;
      },
    };

    let engine: CapytorioFactoryEngine | null = null;
    let runner: CapytorioAutopilotRunner | null = null;

    if (planetKind !== null) {
      const loadedEng = await this.ctrl.host.ensureCapytorioLoaded();
      if (!loadedEng || this.ctrl.host.disposed || seq !== this.ctrl.host.capytorioStarterTutorialStartSeq) {
        return null;
      }
      if (needsRemotePlanetFlight) {
        if (this.ctrl.remoteViewActive) {
          this.ctrl.exitRemoteView();
        }
        if (this.ctrl.host.currentMode !== 'capytorio' && !this.ctrl.host.seamlessZoomActive) {
          this.ctrl.host.enterCapytorio(true);
        }
        const planetName = this.getPlanetTutorialDisplayName(planetKind);
        const onFootSurface =
          !this.ctrl.host.seamlessZoomActive && this.ctrl.host.ufoFlightState.phase === 'parked_on_ground';
        let stage: 'walking_to_ufo' | 'flying_to_planet' = 'flying_to_planet';
        if (
          onFootSurface &&
          this.ctrl.host.ufoFlightState.site &&
          this.ctrl.host.capytorioWalkHomeTargetScratch
        ) {
          const ufoTarget = resolveCapytorioWalkHomeTarget(
            this.ctrl.host.ufoFlightState.site,
            CAPYTORIO_WORLD_ORIGIN_X,
            CAPYTORIO_WORLD_ORIGIN_Z,
            this.ctrl.host.capytorioWalkHomeTargetScratch
          );
          const distToUfo = Math.hypot(
            ufoTarget.targetLocalX - this.ctrl.host.heroLocalPos.x,
            ufoTarget.targetLocalZ - this.ctrl.host.heroLocalPos.z
          );
          if (distToUfo > CAPYTORIO_WALK_HOME_STOP_RADIUS + 0.5) {
            stage = 'walking_to_ufo';
          }
        }
        const transit = {
          seq,
          planetKind,
          planetName,
          stage,
          host,
          speed: 1 as StarterTutorialSpeed,
          completing: false,
        };
        this.ctrl.pendingPlanetTutorialTransit = transit;
        this.ctrl.activeTutorialKind = planetKind;
        this.ctrl.host.moveInput.x = 0;
        this.ctrl.host.moveInput.z = 0;
        this.ctrl.host.pointerTargetX = null;
        const transitSnap = this.buildPendingPlanetTransitSnapshot(transit);
        this.ctrl.host.callbacks.onCapytorioStarterTutorialUpdate?.(transitSnap);
        if (stage === 'walking_to_ufo') {
          this.ctrl.host.capytorioWalkHomeActive = true;
          this.ctrl.walkHomePathActive = false;
          this.ctrl.host.callbacks.onModeNotification?.(
            `Walking to Home UFO to fly to ${planetName}...`
          );
        } else {
          this.ctrl.host.capytorioWalkHomeActive = false;
          this.ctrl.host.callbacks.onModeNotification?.(`Launching UFO to ${planetName}...`);
          this.ctrl.host.flyToCapytorioPlanet?.(planetKind, { autoLand: true });
        }
        this.ctrl.host.emitCapytorioSnapshot();
        return transitSnap;
      }
      engine = await this.preparePlanetTutorialSurfaceAsync(planetKind);
      if (!engine || this.ctrl.host.disposed || seq !== this.ctrl.host.capytorioStarterTutorialStartSeq) {
        return null;
      }
      const planetHost = this.buildPlanetTutorialHost(planetKind);
      runner = await this.loadExtendedTutorialRunner({
        tutorialKind: planetKind,
        engine,
        host,
        planetHost,
      });
    } else if (isSpaceShip) {
      const loadedEng = await this.ctrl.host.ensureCapytorioLoaded();
      if (!loadedEng || this.ctrl.host.disposed || seq !== this.ctrl.host.capytorioStarterTutorialStartSeq) {
        return null;
      }
      if (this.ctrl.remoteViewActive) {
        this.ctrl.exitRemoteView();
      }
      if (this.ctrl.physicalSurfaceId !== 'capys_world' && this.ctrl.host.capytorioRuntime) {
        this.ctrl.switchCapytorioPlanetSurface('capys_world');
      }
      await this.ctrl.ensureSpaceTierAttachedAsync();
      if (tutorialKind === 'booped_planet') {
        await this.ctrl.ensurePlanetTierAttachedAsync('penguin_world');
      }
      if (this.ctrl.host.disposed || seq !== this.ctrl.host.capytorioStarterTutorialStartSeq) {
        return null;
      }
      engine =
        this.ctrl.host.capytorioUniverse?.getSurfaceEngine('capys_world') ??
        this.ctrl.host.capytorioEngine ??
        loadedEng;
      const spaceShipHost = this.buildSpaceShipTutorialHost();
      runner = await this.loadExtendedTutorialRunner({
        tutorialKind: tutorialKind as CapytorioSpaceShipAutopilotTutorialKind,
        engine,
        host,
        spaceShipHost,
      });
    } else {
      // Capys World tutorials: ensure Remote View exits and physical surface returns to capys_world
      if (this.ctrl.remoteViewActive) {
        this.ctrl.exitRemoteView();
      }
      if (this.ctrl.physicalSurfaceId !== 'capys_world' && this.ctrl.host.capytorioRuntime) {
        this.ctrl.switchCapytorioPlanetSurface('capys_world');
      }
      const pair = isCoalPower
        ? await Promise.all([
            this.ctrl.host.ensureCapytorioLoaded(),
            import('../tutorial/CapytorioCoalPowerTutorialRunner'),
          ]).then(
            ([eng, mod]) =>
              [eng, eng ? new mod.CapytorioCoalPowerTutorialRunner(eng, host) : null] as const
          )
        : isScience
          ? await Promise.all([
              this.ctrl.host.ensureCapytorioLoaded(),
              import('../tutorial/CapytorioTutorialScienceRunner'),
            ]).then(
              ([eng, mod]) =>
                [
                  eng,
                  eng
                    ? new mod.CapytorioTutorialScienceRunner(eng, host, {
                        focusScience: scienceFocus,
                        orbitalHost,
                      })
                    : null,
                ] as const
            )
          : systemsKind !== null
            ? await Promise.all([
                this.ctrl.host.ensureCapytorioLoaded().then(async (eng) => {
                  if (eng && systemsKind === 'rail_network') {
                    await this.ctrl.ensureRailsTierAttachedAsync();
                  }
                  return eng;
                }),
                import('../tutorial/systems/CapytorioSystemsTutorialRunner'),
              ]).then(
                ([eng, mod]) =>
                  [
                    eng,
                    eng
                      ? new mod.CapytorioSystemsTutorialRunner(eng, host, {
                          kind: systemsKind,
                          railHost:
                            systemsKind === 'rail_network'
                              ? {
                                  ensureRailsTierAttached: () => this.ctrl.ensureRailsTierAttachedAsync(),
                                  getRailNetwork: () => this.ctrl.host.capytorioEngine?.railNetwork ?? null,
                                  getRailPlanner: () => this.ctrl.host.capytorioEngine?.railPlanner ?? null,
                                }
                              : undefined,
                        })
                      : null,
                  ] as const
              )
            : advancedKind !== null
              ? await Promise.all([
                  this.ctrl.host.ensureCapytorioLoaded().then(async (eng) => {
                    if (
                      eng &&
                      (advancedKind === 'advanced_rail' || advancedKind === 'defense_vehicles')
                    ) {
                      await this.ctrl.ensureRailsTierAttachedAsync();
                    }
                    return eng;
                  }),
                  import('../tutorial/advanced/CapytorioAdvancedTutorialRunner'),
                ]).then(
                  ([eng, mod]) =>
                    [
                      eng,
                      eng
                        ? new mod.CapytorioAdvancedTutorialRunner(
                            eng,
                            host,
                            advancedKind,
                            advancedKind === 'advanced_rail'
                              ? {
                                  ensureRailsTierAttached: () =>
                                    this.ctrl.ensureRailsTierAttachedAsync(),
                                  getRailNetwork: () =>
                                    this.ctrl.host.capytorioEngine?.railNetwork ?? null,
                                  getRailPlanner: () =>
                                    this.ctrl.host.capytorioEngine?.railPlanner ?? null,
                                }
                              : undefined
                          )
                        : null,
                    ] as const
                )
            : isBioWorld
              ? await Promise.all([
                  this.ctrl.host.ensureCapytorioLoaded(),
                  import('../tutorial/bio/CapytorioBioWorldTutorialRunner'),
                ]).then(([eng, mod]) => [
                  eng,
                  eng ? new mod.CapytorioBioWorldTutorialRunner(eng, host) : null,
                ] as const)
              : await Promise.all([
                  this.ctrl.host.ensureCapytorioLoaded(),
                  import('../tutorial/CapytorioStarterTutorialRunner'),
                ]).then(
                  ([eng, mod]) =>
                    [eng, eng ? new mod.CapytorioStarterTutorialRunner(eng, host) : null] as const
                );
      engine = pair[0];
      runner = pair[1];
    }

    if (this.ctrl.host.disposed || !engine || !runner || seq !== this.ctrl.host.capytorioStarterTutorialStartSeq) {
      return null;
    }

    this.ctrl.host.moveInput.x = 0;
    this.ctrl.host.moveInput.z = 0;
    this.ctrl.host.pointerTargetX = null;
    resetTutorialInteractiveProximityState(this.ctrl.tutorialProximityState);
    engine.clearInspection();
    this.ensureTutorialInspectToolActive();
    this.ctrl.activeTutorialKind = tutorialKind;
    this.ctrl.host.capytorioStarterTutorial = runner;
    const snap = runner.start();
    if (isBioWorld && snap.status !== 'blocked') {
      this.ctrl.host.capytorioRenderer?.setVisualTheme('bio');
    }
    this.ctrl.host.emitCapytorioSnapshot();
    return snap;
  }

  public getPlanetTutorialDisplayName(planetId: CapytorioPlanetAutopilotTutorialKind): string {
    if (planetId === 'lava_world') return 'Lava World';
    if (planetId === 'zappy_world') return 'Zappy World';
    if (planetId === 'swamp_world') return 'Swamp World';
    return 'Penguin World';
  }

  public buildPendingPlanetTransitSnapshot(
    transit: PendingPlanetTutorialTransitState,
    status: StarterTutorialSnapshot['status'] = 'running'
  ): StarterTutorialSnapshot {
    const isWalking = transit.stage === 'walking_to_ufo';
    return {
      tutorialId: transit.planetKind,
      status,
      speed: transit.speed,
      phaseIndex: 0,
      phaseCount: 1,
      phaseTitle: isWalking ? 'Walking to Home UFO' : `Flying to ${transit.planetName}`,
      phaseSummary: isWalking
        ? `Heading to your parked UFO to launch for ${transit.planetName}.`
        : `Cruising across CapySol and auto-landing on ${transit.planetName}.`,
      phaseTitles: [isWalking ? 'Walk to UFO' : `Fly to ${transit.planetName}`],
      actionDetail: isWalking
        ? `Walking to Home UFO to fly to ${transit.planetName}...`
        : `In UFO transit to ${transit.planetName} — auto-landing on arrival...`,
      actionThought: isWalking
        ? `Outer-planet tutorials run live on ${transit.planetName} — your Capybara boards the UFO to travel there first.`
        : `The Chrono Vessel handles orbital ascent, interplanetary cruise, and touchdown on ${transit.planetName}.`,
      progress01: isWalking ? 0.05 : 0.5,
      targetBeacon: null,
      machinesCrafted: 0,
      machinesFromUfo: 0,
      machinesPlaced: 0,
      oreHandMined: 0,
      production: { ironGear: 0, transportBelt: 0, inserter: 0, stoneBrick: 0 },
      transit: {
        targetPlanetId: transit.planetKind,
        targetPlanetName: transit.planetName,
        stage: transit.stage,
      },
      blockedReason: null,
    };
  }

  public async completePendingPlanetTutorialTransit(
    transit: PendingPlanetTutorialTransitState
  ): Promise<StarterTutorialSnapshot | null> {
    if (transit.completing) return null;
    transit.completing = true;
    const engine = await this.preparePlanetTutorialSurfaceAsync(transit.planetKind);
    if (
      this.ctrl.host.disposed ||
      !engine ||
      this.ctrl.pendingPlanetTutorialTransit !== transit ||
      transit.seq !== this.ctrl.host.capytorioStarterTutorialStartSeq
    ) {
      return null;
    }
    const planetHost = this.buildPlanetTutorialHost(transit.planetKind);
    const runner = await this.loadExtendedTutorialRunner({
      tutorialKind: transit.planetKind,
      engine,
      host: transit.host,
      planetHost,
    });
    if (
      this.ctrl.host.disposed ||
      !runner ||
      this.ctrl.pendingPlanetTutorialTransit !== transit ||
      transit.seq !== this.ctrl.host.capytorioStarterTutorialStartSeq
    ) {
      return null;
    }
    this.ctrl.pendingPlanetTutorialTransit = null;
    this.ctrl.host.capytorioWalkHomeActive = false;
    this.ctrl.host.moveInput.x = 0;
    this.ctrl.host.moveInput.z = 0;
    this.ctrl.host.pointerTargetX = null;
    resetTutorialInteractiveProximityState(this.ctrl.tutorialProximityState);
    engine.clearInspection();
    this.ensureTutorialInspectToolActive();
    this.ctrl.activeTutorialKind = transit.planetKind;
    this.ctrl.host.capytorioStarterTutorial = runner;
    if (transit.speed !== 1) {
      runner.setSpeed(transit.speed);
    }
    const snap = runner.start();
    this.ctrl.host.emitCapytorioSnapshot();
    return snap;
  }

  public skipCapytorioTutorialTransit(): void {
    const transit = this.ctrl.pendingPlanetTutorialTransit;
    if (!transit || transit.completing) return;
    this.ctrl.host.capytorioWalkHomeActive = false;
    this.ctrl.walkHomePathActive = false;
    this.ctrl.heroPathHasMoreLegs = false;
    this.ctrl.host.applyActiveCapytorioPlanetSurface?.(transit.planetKind);
    this.ctrl.host.enterCapytorio(true);
    if (this.ctrl.host.ufoFlightState.phase !== 'parked_on_ground') {
      setParkedOnGroundImmediate(
        this.ctrl.host.ufoFlightState,
        this.ctrl.host.getActiveLandingSite('capytorio'),
        CHRONO_VESSEL_ONE_TO_ONE_SCALE
      );
      this.ctrl.host.heroLocalPos.set(0, 0, 4.35);
      this.ctrl.host.heroVelocity.set(0, 0, 0);
      this.ctrl.host.heroCapy.visible = true;
      this.ctrl.host.syncUfoDomDataset();
    }
    void this.completePendingPlanetTutorialTransit(transit);
  }

  public getCapytorioStarterTutorialSnapshot(): StarterTutorialSnapshot | null {
    if (this.ctrl.host.capytorioStarterTutorial) {
      return this.ctrl.host.capytorioStarterTutorial.getSnapshot();
    }
    if (this.ctrl.pendingPlanetTutorialTransit) {
      return this.buildPendingPlanetTransitSnapshot(this.ctrl.pendingPlanetTutorialTransit);
    }
    return null;
  }

  public isTutorialInteractiveActive(): boolean {
    const runner = this.ctrl.host.capytorioStarterTutorial;
    if (!runner) return false;
    const st = runner.getStatus();
    return st === 'running' || st === 'paused_by_distance';
  }

  public ensureTutorialInspectToolActive(): void {
    const engine = this.ctrl.host.capytorioEngine;
    if (!engine) return;
    let changed = false;
    if (engine.selectedTool !== 'inspect' && engine.selectedTool !== 'none') {
      engine.selectedTool = 'inspect';
      changed = true;
    }
    if (engine.clipboardToolState !== 'off') {
      engine.clipboardToolState = 'off';
      engine.previewSelectedKeys.clear();
      changed = true;
    }
    if (this.ctrl.railPlannerAnchor || engine.activeRailPlannerPreview) {
      this.ctrl.setRailPlannerAnchor(null);
      engine.activeRailPlannerPreview = null;
      changed = true;
    }
    if (changed) {
      this.ctrl.host.emitCapytorioSnapshot();
    }
  }

  public pauseCapytorioStarterTutorial(): void {
    resetTutorialInteractiveProximityState(this.ctrl.tutorialProximityState);
    this.ctrl.host.capytorioStarterTutorial?.pause();
    this.ctrl.host.capytorioEngine?.sausageDogSystem?.setAutopilotTutorialActive(false);
  }

  public pauseCapytorioStarterTutorialByInput(): void {
    resetTutorialInteractiveProximityState(this.ctrl.tutorialProximityState);
    this.ctrl.host.capytorioStarterTutorial?.pauseByManualInput();
    this.ctrl.host.capytorioEngine?.sausageDogSystem?.setAutopilotTutorialActive(false);
  }

  public resumeCapytorioStarterTutorial(): void {
    if (!this.ctrl.host.capytorioStarterTutorial) return;
    this.ctrl.host.capytorioWalkHomeActive = false;
    resetTutorialInteractiveProximityState(this.ctrl.tutorialProximityState);
    this.ensureTutorialInspectToolActive();
    this.ctrl.host.capytorioStarterTutorial.resume();
    this.ctrl.host.capytorioEngine?.sausageDogSystem?.setAutopilotTutorialActive(
      this.ctrl.host.capytorioStarterTutorial.isRunning() &&
        !this.ctrl.host.capytorioEngine.bioTutorialActive
    );
  }

  public setCapytorioStarterTutorialSpeed(speed: StarterTutorialSpeed): void {
    if (this.ctrl.pendingPlanetTutorialTransit) {
      this.ctrl.pendingPlanetTutorialTransit.speed = speed;
      this.ctrl.host.callbacks.onCapytorioStarterTutorialUpdate?.(
        this.buildPendingPlanetTransitSnapshot(this.ctrl.pendingPlanetTutorialTransit)
      );
      return;
    }
    this.ctrl.host.capytorioStarterTutorial?.setSpeed(speed);
  }

  public queueCapytorioSciencePrereqs(): boolean {
    const runner = this.ctrl.host.capytorioStarterTutorial;
    if (!runner) return false;
    const fn = runner.queueSciencePrereqs ?? runner.queueMilitaryPrereqs;
    if (!fn) return false;
    const ok = fn.call(runner);
    this.ctrl.host.emitCapytorioSnapshot();
    return ok;
  }

  public stopCapytorioStarterTutorial(notifyTakeover: boolean = false): void {
    resetTutorialInteractiveProximityState(this.ctrl.tutorialProximityState);
    this.ctrl.host.capytorioStarterTutorialStartSeq++;
    const hadTransit = this.ctrl.pendingPlanetTutorialTransit !== null;
    const prevTransit = this.ctrl.pendingPlanetTutorialTransit;
    if (this.ctrl.pendingPlanetTutorialTransit) {
      this.ctrl.pendingPlanetTutorialTransit = null;
      this.ctrl.host.capytorioWalkHomeActive = false;
      this.ctrl.walkHomePathActive = false;
    }
    const hadActive =
      hadTransit ||
      (this.ctrl.host.capytorioStarterTutorial !== null &&
        this.ctrl.host.capytorioStarterTutorial.getStatus() !== 'idle');
    if (this.ctrl.host.capytorioStarterTutorial) {
      this.ctrl.host.capytorioStarterTutorial.stop();
      this.ctrl.host.capytorioStarterTutorial = null;
    } else if (prevTransit) {
      this.ctrl.host.callbacks.onCapytorioStarterTutorialUpdate?.(
        this.buildPendingPlanetTransitSnapshot(prevTransit, 'idle')
      );
    }
    this.ctrl.activeTutorialKind = null;
    if (this.ctrl.host.capytorioEngine) {
      this.ctrl.host.capytorioEngine.bioTutorialActive = false;
    }
    this.ctrl.host.capytorioEngine?.sausageDogSystem?.setAutopilotTutorialActive(false);
    this.ctrl.host.capytorioRenderer?.setAutopilotTargetBeacon(null, null, 'build', 0);
    this.ctrl.host.capytorioRenderer?.setTutorialArchitecturalZones?.('off', null);
    if (hadActive) {
      if (this.ctrl.host.capytorioAutoSaveDirty) {
        this.ctrl.host.flushCapytorioAutosave();
      }
      if (notifyTakeover) {
        this.ctrl.host.callbacks.onModeNotification?.(
          'You have full control — your live starter factory stays running.'
        );
      }
    }
  }

}
