import * as THREE from 'three';
import { profCount, profGauge, profSubEnd, profSubStart } from '../../engine/gpu/ProfilerHooks';
import { CHRONO_VESSEL_ONE_TO_ONE_SCALE } from '../../engine/gpu/FramePerformanceGovernor';
import { ZONE_LOCATIONS } from '../../types';
import { AudioService, computeSpatialAudioGain } from '../../services/AudioService';
import { ProgressionService } from '../../services/ProgressionService';
import type { SpeakerAlertEvent } from '../networks/CapytorioCircuitNetwork';
import { normalizeCapytorioTileOverlayKind } from '../networks/CapytorioSurfaceTileLayer';
import {
  computeFreehandTilePaintSteps,
  computeLinearBuildingDragSteps,
} from '../core/CapytorioSmartDragPlanner';
import type {
  BeltNetworkScope,
  BeltPlannerElbowBias,
  BeltPlannerMode,
  BeltPlannerTierMode,
} from '../belt/CapytorioBeltPlannerContracts';
import {
  HERO_PATH_ARRIVAL_RADIUS_M,
  HERO_PATH_MAX_WAYPOINTS,
  computeCapytorioHeroPath,
  createHeroPathStepScratch,
  stepHeroPathMovement,
  type HeroPathQueryMeta,
} from './CapytorioHeroPathfinder';
import {
  CAPYTORIO_WALK_HOME_STOP_RADIUS,
  TUTORIAL_AUTO_FRAME_MIN_ZOOM_DIST,
  computeCapytorioWalkSpeedForAltitude,
  computeTutorialActionFramingZoomDist,
  computeTutorialAutopilotWalkSpeed,
  createTutorialInteractiveProximityState,
  resetTutorialInteractiveProximityState,
  resolveCapytorioWalkHomeTarget,
  setParkedOnGroundImmediate,
  stepTutorialInteractiveProximity,
  stepTutorialTravelZoomAndWalkSpeed,
  type TutorialInteractiveProximityState,
  type TutorialTravelZoomResult,
} from '../../engine/UfoFlightSequence';
const CLIFF_SLIDE_ANGLE_OFFSETS = new Float32Array([0.52, -0.52, 0.96, -0.96, 1.38, -1.38]);
import {
  CAPYTORIO_BUILDING_CORNER_RADIUS,
  CAPYTORIO_INSERTER_IDLE_GRAB_DELAY_SEC,
  HERO_BUILDING_SQUEEZE_RADIUS,
  HERO_COLLISION_RADIUS,
  HERO_TREE_SQUEEZE_RADIUS,
  SMART_DRAG_RELATIVE_DEADZONE_M,
  UFO_HULL_COLLISION_RADIUS,
  beginInserterHeroPickup,
  beginUndergroundBeltTransit,
  computeCapytorioMachineWorldAabb,
  computePoleWeavePose,
  computeSmartDragHeroFollowStep,
  evaluatePipeVaultHop,
  isCapytorioJumpablePipeVariant,
  isCapytorioMachineSolid,
  isCapytorioWeavablePoleVariant,
  resetUndergroundBeltTransitState,
  resetWaterSwimState,
  resolveCircleCirclePush,
  resolveCircleRoundedAabbPush,
  shouldHeroEnterUndergroundBelt,
  stepInserterHeroPickup,
  stepUndergroundBeltTransit,
} from '../../engine/SurfaceCollisionMath';
import {
  CAPYTORIO_ANATOMY_ZOOM_MIN_DIST,
  CAPYTORIO_OBLIQUE_BASE_RADIUS_M,
  CAPYTORIO_ORBIT_HANDOFF_DIST,
  CAPYTORIO_WALK_MAX_ZOOM_DIST,
  CAPYTORIO_ZOOM_MIN_DIST,
} from '../../engine/UniverseScaleMath';
import type {
  CapytorioDirection,
  CapytorioItemId,
  CapytorioMachineType,
  CapytorioRecipeId,
  CapytorioTechId,
} from '../core/CapytorioData';
import { resolveBeltTierSpecById } from '../core/CapytorioBeltTiers';
import type {
  CapytorioBioActionKind,
  CapytorioClipboardToolState,
  CapytorioInserterFilterMode,
  CapytorioSavedBlueprint,
  CapytorioSelectionShape,
  CapytorioSplitterPriority,
  CapytorioStepCallbacks,
  CapytorioTileInspection,
} from './CapytorioFactoryEngine';
import type {
  CapytorioRailPlannerContext,
  CapytorioRailPlannerPreview,
  CapytorioRollingStockCarState,
  CapytorioTrainInterrupt,
  CapytorioTrainMode,
  CapytorioTrainQuickPreset,
  CapytorioTrainSchedule,
} from '../rail/CapytorioRailContracts';
import { isCapytorioPlanetId, type CapytorioPlanetId } from '../../engine/OrbitalFlightPhysics';
import type {
  CapytorioSurfaceId,
  CapytorioSurfaceProperties,
} from './CapytorioSurfaceState';
import type {
  CapytorioFactoryEngine,
  CapytorioSerializedState,
} from './CapytorioFactoryEngine';
import type {
  CapytorioOrbitalRequest,
  CapytorioSpaceLocationId,
  CapytorioSpacePlatformOrbitVisual,
  CapytorioSpaceRouteStop,
} from '../space/CapytorioSpaceContracts';
import type { CapytorioUniverseManager } from './CapytorioUniverseManager';
import type { Capytorio3DRenderer } from '../render/CapytorioMeshBuilder';
import type {
  ApplyCapytorioMapGenOptions,
  CapytorioMapGenConfig,
} from '../core/CapytorioMapExchangeCodec';
import type {
  CapytorioAutopilotRunner,
  CapytorioAutopilotTutorialKind,
  CapytorioPlanetAutopilotTutorialKind,
  CapytorioSpaceShipAutopilotTutorialKind,
  PlanetTutorialHost,
  SpaceShipTutorialHost,
  StarterTutorialHost,
  StarterTutorialSnapshot,
  StarterTutorialSpeed,
} from '../tutorial/CapytorioTutorialRunnerCore';
import {
  CAPYTORIO_TILE_SIZE_CONST as CAPYTORIO_TILE_SIZE,
  CAPYTORIO_WORLD_ORIGIN_X_CONST as CAPYTORIO_WORLD_ORIGIN_X,
  CAPYTORIO_WORLD_ORIGIN_Z_CONST as CAPYTORIO_WORLD_ORIGIN_Z,
  capytorioGridToWorldXLite as capytorioGridToWorldX,
  capytorioGridToWorldZLite as capytorioGridToWorldZ,
  projectCapytorioGridPolygonToViewportInto,
  projectCapytorioSelectionBoxToViewportInto,
  worldToCapytorioGridXLite as worldToCapytorioGridX,
  worldToCapytorioGridZLite as worldToCapytorioGridZ,
  type CapytorioGridPoint2D,
  type CapytorioViewportRectLike,
} from '../CapytorioStateGuard';
import type { CapytorioRuntimeBundle } from '../CapytorioModuleLoader';
import type { CapytorioHostBridge } from '../CapytorioHostBridge';

const CAPYTORIO_OBLIQUE_PITCH_RAD = (68 * Math.PI) / 180;
const CAPYTORIO_HIGH_ORBIT_PITCH_RAD = (84 * Math.PI) / 180;
const CAPYTORIO_ANATOMY_PITCH_RAD = (22 * Math.PI) / 180;

const _capytorioAltPose = {
  distScale: 1.0,
  altitudeRadius: CAPYTORIO_OBLIQUE_BASE_RADIUS_M,
  logAlt: Math.log10(CAPYTORIO_OBLIQUE_BASE_RADIUS_M),
  pitchRad: CAPYTORIO_OBLIQUE_PITCH_RAD,
  dy: Math.sin(CAPYTORIO_OBLIQUE_PITCH_RAD) * CAPYTORIO_OBLIQUE_BASE_RADIUS_M,
  dz: Math.cos(CAPYTORIO_OBLIQUE_PITCH_RAD) * CAPYTORIO_OBLIQUE_BASE_RADIUS_M,
};

function evaluateCapytorioAltitudePose(distScale: number) {
  const maxDist = Math.max(CAPYTORIO_ORBIT_HANDOFF_DIST, CAPYTORIO_WALK_MAX_ZOOM_DIST);
  const safeDist =
    Number.isFinite(distScale) && distScale > 0
      ? Math.max(CAPYTORIO_ANATOMY_ZOOM_MIN_DIST, Math.min(maxDist, distScale))
      : 1.0;
  const altitudeRadius = CAPYTORIO_OBLIQUE_BASE_RADIUS_M * safeDist;
  const logAlt = Math.log10(Math.max(0.1, altitudeRadius));
  const overheadBlend = THREE.MathUtils.smoothstep(logAlt, 2.0, 4.2);
  const anatomyBlend = 1.0 - THREE.MathUtils.smoothstep(altitudeRadius, 1.35, 6.5);
  const basePitchRad = THREE.MathUtils.lerp(
    CAPYTORIO_OBLIQUE_PITCH_RAD,
    CAPYTORIO_HIGH_ORBIT_PITCH_RAD,
    overheadBlend
  );
  const pitchRad = THREE.MathUtils.lerp(basePitchRad, CAPYTORIO_ANATOMY_PITCH_RAD, anatomyBlend);
  _capytorioAltPose.distScale = safeDist;
  _capytorioAltPose.altitudeRadius = altitudeRadius;
  _capytorioAltPose.logAlt = logAlt;
  _capytorioAltPose.pitchRad = pitchRad;
  _capytorioAltPose.dy = Math.sin(pitchRad) * altitudeRadius;
  _capytorioAltPose.dz = Math.cos(pitchRad) * altitudeRadius;
  return _capytorioAltPose;
}

const _raycaster = new THREE.Raycaster();
const _capyGroundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _capyHeightPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _capyGroundHit = new THREE.Vector3();
const _capyPointerNdc = new THREE.Vector2();
const _pointerNdc = new THREE.Vector2();
const _selectionViewProjMat = new THREE.Matrix4();
const _beltVelScratch: [number, number] = [0, 0];
const _charStepInputScratch = {
  wx: 0,
  wy: 0,
  wz: 0,
  vx: 0,
  vy: 0,
  vz: 0,
  desiredMoveVx: 0,
  desiredMoveVz: 0,
  radius: 0.68,
  halfHeight: 0.25,
  jumpImpulseY: 0,
  gravityScale: 1,
  dt: 0,
};

import {
  CapytorioRailAndBeltPlannerController,
  type LockedRailGhostOriginState,
  type RailPlannerAnchorState,
  type SmartRailDragOriginState,
} from './CapytorioRailAndBeltPlannerController';
import { CapytorioBlueprintClipboardController } from './CapytorioBlueprintClipboardController';
import {
  CapytorioTutorialDriver,
  type CapytorioExtendedTutorialRunnerLoader,
  type PendingPlanetTutorialTransitState,
} from './CapytorioTutorialDriver';
import { CapytorioHeroMovementController } from './CapytorioHeroMovementController';
export type { CapytorioExtendedTutorialRunnerLoader };

/**
 * Lazily-loaded Capytorio interaction, smart-drag, blueprint, tutorial, and frame-tick
 * controller extracted from PlayStyleManager so the core engine bundle stays lean (< 340 KB)
 * and Capytorio controller code only loads on Capytorio mode entry.
 */
export class CapytorioPlayController {
  private readonly host: CapytorioHostBridge;
  private activeTutorialKind: CapytorioAutopilotTutorialKind | null = null;
  private pendingPlanetTutorialTransit: {
    seq: number;
    planetKind: CapytorioPlanetAutopilotTutorialKind;
    planetName: string;
    stage: 'walking_to_ufo' | 'flying_to_planet';
    host: StarterTutorialHost;
    speed: StarterTutorialSpeed;
    completing: boolean;
  } | null = null;
  private extendedTutorialRunnerLoader: CapytorioExtendedTutorialRunnerLoader | null = null;
  private tutorialTravelZoomActive: boolean = false;
  private tutorialUserZoomOverride: boolean = false;
  private tutorialAutoBaseZoomDist: number = TUTORIAL_AUTO_FRAME_MIN_ZOOM_DIST;
  private tutorialElapsedSec: number = 0;
  private readonly tutorialRecentActionX = new Float32Array(12);
  private readonly tutorialRecentActionZ = new Float32Array(12);
  private readonly tutorialRecentActionTimeSec = new Float32Array(12);
  private tutorialRecentActionCount: number = 0;
  private tutorialRecentActionCursor: number = 0;
  private wasTutorialActive: boolean = false;
  /** Last engine topology revision seen by the profiler (counts rebuild-triggering bumps per frame). */
  private lastProfiledTopologyRevision = -1;
  private heroJetpackBobPhase = 0;
  private tutorialBuildZoomDist: number = TUTORIAL_AUTO_FRAME_MIN_ZOOM_DIST;
  private readonly tutorialTravelZoomScratch: TutorialTravelZoomResult = {
    nextZoomDist: TUTORIAL_AUTO_FRAME_MIN_ZOOM_DIST,
    walkSpeedMetersPerSec: 11.5,
    travelZoomActive: false,
  };
  private readonly tutorialProximityState: TutorialInteractiveProximityState =
    createTutorialInteractiveProximityState();
  private railPlannerAnchor: { gx: number; gz: number; dir16: number; elevated: boolean } | null = null;
  private railGhostModeEnabled: boolean = false;
  private activeSmartRailDragOrigin: {
    gx: number;
    gz: number;
    moved: boolean;
    forceGhost: boolean;
    lastEndGx: number;
    lastEndGz: number;
    targetDir16: number | null;
    anchoredDir16?: number;
    anchoredElevated?: boolean;
    startedOnArrow?: boolean;
    anchoredClickCommit?: boolean;
  } | null = null;
  private lockedRailGhostOrigin: {
    mode: 'single' | 'drag' | 'anchored';
    startGx: number;
    startGz: number;
    endGx: number;
    endGz: number;
    forceGhost: boolean;
    anchoredDir16?: number;
    anchoredElevated?: boolean;
  } | null = null;
  private manualTrainTouchSteerBias: -1 | 0 | 1 = 0;
  private vehicleFireHeld: boolean = false;
  private boopHeld: boolean = false;
  private boopHoldTimerSec: number = 0;
  private heroBeltIdleDragSec: number = 0;
  private readonly nearestStandingTreeScratch = { x: 0, z: 0, distSq: Infinity };
  // Milestone 3 Instant Remote View (M): separates physical Capybara surface from remotely viewed surface
  private physicalSurfaceId: CapytorioPlanetId = 'capys_world';
  private viewedSurfaceId: CapytorioSurfaceId = 'capys_world';
  private remoteViewActive: boolean = false;
  private remoteCamLocalX: number = 0;
  private remoteCamLocalZ: number = 0;
  private remoteCamTargetLocalX: number | null = null;
  private remoteCamTargetLocalZ: number | null = null;
  private savedPhysicalHeroX: number = 0;
  private savedPhysicalHeroZ: number = 4.35;
  private readonly perSurfaceRemoteCam = new Map<string, { x: number; z: number }>();
  private lastRemoteAwayFromHero: boolean = false;
  private readonly orbitVisualsScratch: CapytorioSpacePlatformOrbitVisual[] = [];
  private lastTutorialZoneOverlayTutorialRef: unknown = null;
  private lastTutorialZoneOverlayRev = -1;
  private lastTutorialZoneOverlayActive = false;
  private readonly speakerEventsScratch: SpeakerAlertEvent[] = [];

  // Zero-allocation hierarchical A* path-and-run & Walk-Home navigation state
  private heroPathActive: boolean = false;
  private walkHomePathActive: boolean = false;
  private walkHomeReplanCooldownSec: number = 0;
  private heroPathHasMoreLegs: boolean = false;
  private readonly heroPathX = new Float32Array(HERO_PATH_MAX_WAYPOINTS);
  private readonly heroPathZ = new Float32Array(HERO_PATH_MAX_WAYPOINTS);
  private heroPathLen: number = 0;
  private heroPathIdx: number = 0;
  private heroPathGoalX: number = 0;
  private heroPathGoalZ: number = 0;
  private heroPathTopoRev: number = -1;
  private heroPathStuckSec: number = 0;
  private heroPathLastX: number = 0;
  private heroPathLastZ: number = 0;
  private heroPathReplanCount: number = 0;
  private readonly heroPathStepScratch = createHeroPathStepScratch();
  private readonly heroPathMetaScratch: HeroPathQueryMeta = {
    reachedUltimateGoal: false,
    hasMoreLegs: false,
    legGoalGx: 0,
    legGoalGz: 0,
  };

  // WASD smart-drag undo batch flag & desktop tiled blueprint smart-drag state
  private autoSmartDragBatchActive: boolean = false;
  private blueprintStampDragActive: boolean = false;
  private blueprintStampOriginGx: number = 0;
  private blueprintStampOriginGz: number = 0;
  private blueprintStampStrideX: number = 1;
  private blueprintStampStrideZ: number = 1;
  private blueprintStampLastStepX: number = 0;
  private blueprintStampLastStepZ: number = 0;
  private blueprintStampPointerNdcX: number = 0;
  private blueprintStampPointerNdcY: number = 0;
  private blueprintStampTotalCopies: number = 0;
  private blueprintStampTotalPlaced: number = 0;
  private blueprintStampTotalUpdated: number = 0;
  private blueprintStampTotalSkipped: number = 0;
  private readonly blueprintStampedSteps = new Set<string>();

  private readonly isHeroPathTileBlocked = (gx: number, gz: number): boolean => {
    const engine = this.host.capytorioEngine;
    if (!engine) return false;
    if (engine.isTileOpenWater(gx, gz)) return true;
    const m = engine.getMachineAt(gx, gz);
    if (m && isCapytorioMachineSolid(m.type, m.variantItemId) && !engine.isGateOpen(m)) {
      return true;
    }
    if (engine.hasCliffAt(gx, gz)) return true;
    const lx = gx * CAPYTORIO_TILE_SIZE;
    const lz = gz * CAPYTORIO_TILE_SIZE;
    if (engine.isCliffBlockedWorldLocal(lx, lz, 0.65)) return true;
    // Account for parked UFO hull on Capy's World so the Capybara immediately routes around the saucer
    if (
      this.host.ufoFlightState.phase === 'parked_on_ground' &&
      this.physicalSurfaceId === 'capys_world' &&
      lx * lx + lz * lz < (UFO_HULL_COLLISION_RADIUS + HERO_COLLISION_RADIUS) ** 2
    ) {
      return true;
    }
    // Account for solid wild Meadow Sausage Dog kennels
    if (engine.resolveKennelPush(lx, lz, HERO_COLLISION_RADIUS, this.host.collisionPushScratch)) {
      return true;
    }
    return false;
  };

  private readonly railAndBeltPlanner: CapytorioRailAndBeltPlannerController;
  private readonly blueprintClipboard: CapytorioBlueprintClipboardController;
  private readonly tutorialDriver: CapytorioTutorialDriver;
  private readonly heroMovement: CapytorioHeroMovementController;

  public constructor(host: CapytorioHostBridge) {
    this.host = host;
    const self = this;
    this.railAndBeltPlanner = new CapytorioRailAndBeltPlannerController({
      get host() { return self.host; },
      get railPlannerAnchor() { return self.railPlannerAnchor; },
      set railPlannerAnchor(v) { self.railPlannerAnchor = v; },
      get railGhostModeEnabled() { return self.railGhostModeEnabled; },
      set railGhostModeEnabled(v) { self.railGhostModeEnabled = v; },
      get activeSmartRailDragOrigin() { return self.activeSmartRailDragOrigin; },
      set activeSmartRailDragOrigin(v) { self.activeSmartRailDragOrigin = v; },
      get lockedRailGhostOrigin() { return self.lockedRailGhostOrigin; },
      set lockedRailGhostOrigin(v) { self.lockedRailGhostOrigin = v; },
      raycastCapytorioGridFloat: (nx, ny) => self.raycastCapytorioGridFloat(nx, ny),
    });
    this.blueprintClipboard = new CapytorioBlueprintClipboardController({
      get host() { return self.host; },
      get blueprintStampDragActive() { return self.blueprintStampDragActive; },
      set blueprintStampDragActive(v) { self.blueprintStampDragActive = v; },
      get blueprintStampOriginGx() { return self.blueprintStampOriginGx; },
      set blueprintStampOriginGx(v) { self.blueprintStampOriginGx = v; },
      get blueprintStampOriginGz() { return self.blueprintStampOriginGz; },
      set blueprintStampOriginGz(v) { self.blueprintStampOriginGz = v; },
      get blueprintStampStrideX() { return self.blueprintStampStrideX; },
      set blueprintStampStrideX(v) { self.blueprintStampStrideX = v; },
      get blueprintStampStrideZ() { return self.blueprintStampStrideZ; },
      set blueprintStampStrideZ(v) { self.blueprintStampStrideZ = v; },
      get blueprintStampLastStepX() { return self.blueprintStampLastStepX; },
      set blueprintStampLastStepX(v) { self.blueprintStampLastStepX = v; },
      get blueprintStampLastStepZ() { return self.blueprintStampLastStepZ; },
      set blueprintStampLastStepZ(v) { self.blueprintStampLastStepZ = v; },
      get blueprintStampPointerNdcX() { return self.blueprintStampPointerNdcX; },
      set blueprintStampPointerNdcX(v) { self.blueprintStampPointerNdcX = v; },
      get blueprintStampPointerNdcY() { return self.blueprintStampPointerNdcY; },
      set blueprintStampPointerNdcY(v) { self.blueprintStampPointerNdcY = v; },
      get blueprintStampTotalCopies() { return self.blueprintStampTotalCopies; },
      set blueprintStampTotalCopies(v) { self.blueprintStampTotalCopies = v; },
      get blueprintStampTotalPlaced() { return self.blueprintStampTotalPlaced; },
      set blueprintStampTotalPlaced(v) { self.blueprintStampTotalPlaced = v; },
      get blueprintStampTotalUpdated() { return self.blueprintStampTotalUpdated; },
      set blueprintStampTotalUpdated(v) { self.blueprintStampTotalUpdated = v; },
      get blueprintStampTotalSkipped() { return self.blueprintStampTotalSkipped; },
      set blueprintStampTotalSkipped(v) { self.blueprintStampTotalSkipped = v; },
      get blueprintStampedSteps() { return self.blueprintStampedSteps; },
      get lockedRailGhostOrigin() { return self.lockedRailGhostOrigin; },
      set lockedRailGhostOrigin(v) { self.lockedRailGhostOrigin = v; },
      setRailPlannerAnchor: (a) => self.setRailPlannerAnchor(a),
    });
    this.tutorialDriver = new CapytorioTutorialDriver({
      get host() { return self.host; },
      get activeTutorialKind() { return self.activeTutorialKind; },
      set activeTutorialKind(v) { self.activeTutorialKind = v; },
      get pendingPlanetTutorialTransit() { return self.pendingPlanetTutorialTransit; },
      set pendingPlanetTutorialTransit(v) { self.pendingPlanetTutorialTransit = v; },
      get extendedTutorialRunnerLoader() { return self.extendedTutorialRunnerLoader; },
      set extendedTutorialRunnerLoader(v) { self.extendedTutorialRunnerLoader = v; },
      get tutorialUserZoomOverride() { return self.tutorialUserZoomOverride; },
      set tutorialUserZoomOverride(v) { self.tutorialUserZoomOverride = v; },
      get tutorialAutoBaseZoomDist() { return self.tutorialAutoBaseZoomDist; },
      set tutorialAutoBaseZoomDist(v) { self.tutorialAutoBaseZoomDist = v; },
      get tutorialBuildZoomDist() { return self.tutorialBuildZoomDist; },
      set tutorialBuildZoomDist(v) { self.tutorialBuildZoomDist = v; },
      get tutorialElapsedSec() { return self.tutorialElapsedSec; },
      set tutorialElapsedSec(v) { self.tutorialElapsedSec = v; },
      get tutorialRecentActionCount() { return self.tutorialRecentActionCount; },
      set tutorialRecentActionCount(v) { self.tutorialRecentActionCount = v; },
      get tutorialRecentActionCursor() { return self.tutorialRecentActionCursor; },
      set tutorialRecentActionCursor(v) { self.tutorialRecentActionCursor = v; },
      get tutorialProximityState() { return self.tutorialProximityState; },
      get heroPathHasMoreLegs() { return self.heroPathHasMoreLegs; },
      set heroPathHasMoreLegs(v) { self.heroPathHasMoreLegs = v; },
      get walkHomePathActive() { return self.walkHomePathActive; },
      set walkHomePathActive(v) { self.walkHomePathActive = v; },
      get physicalSurfaceId() { return self.physicalSurfaceId; },
      get remoteViewActive() { return self.remoteViewActive; },
      get railPlannerAnchor() { return self.railPlannerAnchor; },
      set railPlannerAnchor(v) { self.railPlannerAnchor = v; },
      createPlatformSurfaceEngineFactory: (srcEng, uni, rt) => self.createPlatformSurfaceEngineFactory(srcEng, uni, rt),
      disembarkVehicle: () => self.disembarkVehicle(),
      ensurePlanetTierAttachedAsync: (p) => self.ensurePlanetTierAttachedAsync(p),
      ensureRailsTierAttachedAsync: () => self.ensureRailsTierAttachedAsync(),
      ensureSpaceTierAttachedAsync: () => self.ensureSpaceTierAttachedAsync(),
      exitRemoteView: () => self.exitRemoteView(),
      flushUiSnapshotNow: () => self.flushUiSnapshotNow(),
      launchRocketSiloAt: (gx, gz) => self.launchRocketSiloAt(gx, gz),
      markCapytorioAutoSaveDirtyOnly: () => self.markCapytorioAutoSaveDirtyOnly(),
      markCapytorioDirty: () => self.markCapytorioDirty(),
      openRemoteViewSurface: (sid) => self.openRemoteViewSurface(sid),
      recordTutorialActionPoint: (lx, lz) => self.recordTutorialActionPoint(lx, lz),
      renameSpacePlatform: (pid, name) => self.renameSpacePlatform(pid, name),
      setRailPlannerAnchor: (a) => self.setRailPlannerAnchor(a),
      setSpacePlatformSchedule: (pid, sched, paused, tutorialScheduleBypass) =>
        self.setSpacePlatformSchedule(pid, sched, paused, tutorialScheduleBypass),
      switchCapytorioPlanetSurface: (p) => self.switchCapytorioPlanetSurface(p),
    });
    this.heroMovement = new CapytorioHeroMovementController({
      get host() { return self.host; },
      get heroPathActive() { return self.heroPathActive; },
      set heroPathActive(v) { self.heroPathActive = v; },
      get walkHomePathActive() { return self.walkHomePathActive; },
      set walkHomePathActive(v) { self.walkHomePathActive = v; },
      get heroPathHasMoreLegs() { return self.heroPathHasMoreLegs; },
      set heroPathHasMoreLegs(v) { self.heroPathHasMoreLegs = v; },
      get heroPathX() { return self.heroPathX; },
      get heroPathZ() { return self.heroPathZ; },
      get heroPathLen() { return self.heroPathLen; },
      set heroPathLen(v) { self.heroPathLen = v; },
      get heroPathIdx() { return self.heroPathIdx; },
      set heroPathIdx(v) { self.heroPathIdx = v; },
      get heroPathGoalX() { return self.heroPathGoalX; },
      set heroPathGoalX(v) { self.heroPathGoalX = v; },
      get heroPathGoalZ() { return self.heroPathGoalZ; },
      set heroPathGoalZ(v) { self.heroPathGoalZ = v; },
      get heroPathTopoRev() { return self.heroPathTopoRev; },
      set heroPathTopoRev(v) { self.heroPathTopoRev = v; },
      get heroPathStuckSec() { return self.heroPathStuckSec; },
      set heroPathStuckSec(v) { self.heroPathStuckSec = v; },
      get heroPathLastX() { return self.heroPathLastX; },
      set heroPathLastX(v) { self.heroPathLastX = v; },
      get heroPathLastZ() { return self.heroPathLastZ; },
      set heroPathLastZ(v) { self.heroPathLastZ = v; },
      get heroPathReplanCount() { return self.heroPathReplanCount; },
      set heroPathReplanCount(v) { self.heroPathReplanCount = v; },
      get heroPathMetaScratch() { return self.heroPathMetaScratch; },
      get remoteViewActive() { return self.remoteViewActive; },
      get isHeroPathTileBlocked() { return self.isHeroPathTileBlocked; },
      isTutorialInteractiveActive: () => self.isTutorialInteractiveActive(),
    });
  }

  /**
   * Called whenever the user manually zooms (wheel, pinch, +/- keys, or HUD zoom buttons)
   * in Capytorio. If an autopilot tutorial is running, yields full zoom control to the player
   * so the tutorial never fights or overrides their chosen view height.
   */
  public notifyUserManualZoom(): void {
    const runner = this.host.capytorioStarterTutorial;
    if (!runner) return;
    const status = runner.getStatus();
    if (
      status === 'running' ||
      status === 'paused_by_distance' ||
      status === 'paused_by_input' ||
      status === 'paused'
    ) {
      this.tutorialUserZoomOverride = true;
      this.tutorialTravelZoomActive = false;
    }
  }

  private recordTutorialActionPoint(localX: number, localZ: number): void {
    if (!Number.isFinite(localX) || !Number.isFinite(localZ)) return;
    const idx = this.tutorialRecentActionCursor % this.tutorialRecentActionX.length;
    this.tutorialRecentActionX[idx] = localX;
    this.tutorialRecentActionZ[idx] = localZ;
    this.tutorialRecentActionTimeSec[idx] = this.tutorialElapsedSec;
    this.tutorialRecentActionCursor = idx + 1;
    if (this.tutorialRecentActionCount < this.tutorialRecentActionX.length) {
      this.tutorialRecentActionCount++;
    }
  }

  public isRemoteViewActive(): boolean {
    return this.remoteViewActive;
  }

  public isActivelyRemoteViewing(): boolean {
    if (!this.remoteViewActive) return false;
    if (this.viewedSurfaceId !== this.physicalSurfaceId) return true;
    const dx = this.remoteCamLocalX - this.host.heroLocalPos.x;
    const dz = this.remoteCamLocalZ - this.host.heroLocalPos.z;
    return dx * dx + dz * dz > 4.0;
  }

  public cancelHeroPath(): void {
    this.heroMovement.cancelHeroPath();
  }

  public isHeroPathActive(): boolean {
    return this.heroMovement.isHeroPathActive();
  }

  private planNextHeroPathLeg(goalLocalX: number, goalLocalZ: number): boolean {
    return this.heroMovement.planNextHeroPathLeg(goalLocalX, goalLocalZ);
  }

  public commandHeroPathToLocal(goalLocalX: number, goalLocalZ: number): boolean {
    return this.heroMovement.commandHeroPathToLocal(goalLocalX, goalLocalZ);
  }

  public commandHeroPathToNdc(ndcX: number, ndcY: number): boolean {
    return this.heroMovement.commandHeroPathToNdc(ndcX, ndcY);
  }

  public toggleInspectPipetteMode(): boolean {
    if (!this.host.capytorioEngine) return false;
    const next = !this.host.capytorioEngine.inspectPipetteMode;
    this.host.capytorioEngine.inspectPipetteMode = next;
    AudioService.playCapytorioUiClick(next ? 'pipette' : 'tool');
    this.emitCapytorioSnapshot();
    return next;
  }

  /**
   * Cycles the Quickbar Inspect button cleanly through 3 modes:
   * Inspect ('mine', pipette=false) -> Inspect / Pipette ('mine', pipette=true)
   * -> Unselected / Move ('none', no tool active) -> Inspect.
   * Preserves any currently inspected building and active Belt Network highlight.
   */
  public cycleInspectMode(): 'inspect' | 'inspect_pipette' | 'unselected' {
    if (!this.host.capytorioEngine) return 'inspect';
    const eng = this.host.capytorioEngine;
    const wasClipboardActive = eng.clipboardToolState !== 'off';
    if (wasClipboardActive) {
      eng.clipboardToolState = 'off';
      eng.clearBlueprintAnchor();
      eng.previewSelectedKeys.clear();
      eng.previewSelectedExtraTiles.clear();
    }
    if (this.isTutorialInteractiveActive()) {
      eng.inspectPipetteMode = false;
      if (!wasClipboardActive && eng.selectedTool === 'inspect') {
        eng.equipPlaceableTool('none', false);
        AudioService.playCapytorioUiClick('tool');
        this.emitCapytorioSnapshot();
        return 'unselected';
      }
      eng.selectedTool = 'inspect';
      AudioService.playCapytorioUiClick('tool');
      this.emitCapytorioSnapshot();
      return 'inspect';
    }
    if (!wasClipboardActive && eng.selectedTool === 'mine') {
      if (!eng.inspectPipetteMode) {
        eng.inspectPipetteMode = true;
        AudioService.playCapytorioUiClick('pipette');
        this.emitCapytorioSnapshot();
        return 'inspect_pipette';
      }
      eng.inspectPipetteMode = false;
      eng.equipPlaceableTool('none', false);
      AudioService.playCapytorioUiClick('tool');
      this.emitCapytorioSnapshot();
      return 'unselected';
    }
    eng.inspectPipetteMode = false;
    eng.equipPlaceableTool('mine', false);
    AudioService.playCapytorioUiClick('tool');
    this.emitCapytorioSnapshot();
    return 'inspect';
  }

  public setInspectPipetteMode(enabled: boolean): void {
    if (!this.host.capytorioEngine) return;
    if (this.host.capytorioEngine.inspectPipetteMode === enabled) return;
    this.host.capytorioEngine.inspectPipetteMode = enabled;
    this.emitCapytorioSnapshot();
  }

  public getRemoteCamLocalX(): number {
    return this.remoteCamLocalX;
  }

  public getRemoteCamLocalZ(): number {
    return this.remoteCamLocalZ;
  }

  public getPhysicalSurfaceId(): CapytorioPlanetId {
    return this.physicalSurfaceId;
  }

  public getViewedSurfaceId(): CapytorioSurfaceId {
    return this.viewedSurfaceId;
  }

  public isHeroHiddenByRemoteView(): boolean {
    return this.remoteViewActive && this.viewedSurfaceId !== this.physicalSurfaceId;
  }

  public canRemoteViewSurface(surfaceId: CapytorioSurfaceId): boolean {
    if (surfaceId === 'capys_world') return true;
    const universe = this.host.capytorioUniverse;
    const engine = this.host.capytorioEngine;
    if (surfaceId.startsWith('space_platform')) {
      return Boolean(universe?.spacePlatformEngine?.getPlatform(surfaceId));
    }
    if (engine?.freeBuildMode) return true;
    const discoveryTech = `planet_discovery_${surfaceId}`;
    const hasTech = Boolean(engine?.unlockedTechs?.has(discoveryTech));
    const hasVisited = Boolean(
      universe?.visitedPlanets?.has(surfaceId as CapytorioPlanetId) ||
        engine?.visitedPlanets?.has(surfaceId as CapytorioPlanetId)
    );
    return hasTech && hasVisited;
  }

  public toggleRemoteView(): boolean {
    if (this.remoteViewActive) {
      this.exitRemoteView();
      return false;
    }
    this.savedPhysicalHeroX = this.host.heroLocalPos.x;
    this.savedPhysicalHeroZ = this.host.heroLocalPos.z;
    this.remoteCamLocalX = this.host.heroLocalPos.x;
    this.remoteCamLocalZ = this.host.heroLocalPos.z;
    this.remoteCamTargetLocalX = null;
    this.remoteCamTargetLocalZ = null;
    this.remoteViewActive = true;
    this.viewedSurfaceId = this.physicalSurfaceId;
    this.emitCapytorioSnapshot();
    return true;
  }

  /**
   * Smoothly glides the Remote View camera toward grid tile `(gx, gz)` on the currently viewed surface
   * (automatically opening Remote View from the hero's position if not already active so the physical Capybara stays put).
   */
  public focusMapTile(
    gx: number,
    gz: number,
    options?: { openRemoteView?: boolean }
  ): boolean {
    if (!this.host.capytorioEngine || !Number.isFinite(gx) || !Number.isFinite(gz)) {
      return false;
    }
    if (!this.remoteViewActive && options?.openRemoteView !== false) {
      this.savedPhysicalHeroX = this.host.heroLocalPos.x;
      this.savedPhysicalHeroZ = this.host.heroLocalPos.z;
      this.remoteCamLocalX = this.host.heroLocalPos.x;
      this.remoteCamLocalZ = this.host.heroLocalPos.z;
      this.remoteViewActive = true;
      this.viewedSurfaceId = this.physicalSurfaceId;
    }
    this.remoteCamTargetLocalX = gx * CAPYTORIO_TILE_SIZE;
    this.remoteCamTargetLocalZ = gz * CAPYTORIO_TILE_SIZE;
    // Gently pull back camera distance if zoomed very tight so the whole resource patch / factory block is clear
    if (typeof this.host.targetCameraDist === 'number' && this.host.targetCameraDist < 42) {
      this.host.targetCameraDist = 48;
    }
    this.emitCapytorioSnapshot();
    return true;
  }

  public getMapSearchViewportInfo(
    minRadiusTiles: number = 192
  ): import('../mapgen/CapytorioMapSearch').CapytorioMapSearchViewportInfo | null {
    const engine = this.host.capytorioEngine;
    if (!engine) return null;
    const camLx = this.remoteViewActive ? this.remoteCamLocalX : this.host.heroLocalPos.x;
    const camLz = this.remoteViewActive ? this.remoteCamLocalZ : this.host.heroLocalPos.z;
    const pose = evaluateCapytorioAltitudePose(this.host.capytorioObliqueZoomDist);
    let centerWorldX = CAPYTORIO_WORLD_ORIGIN_X + camLx;
    let centerWorldZ = CAPYTORIO_WORLD_ORIGIN_Z + camLz;
    let altitudeRadius =
      this.remoteViewActive || this.host.getCapytorioCameraMode() === 'oblique'
        ? pose.altitudeRadius
        : 26;
    let pitchRad = pose.pitchRad;

    // When the 3D camera is active (especially while flying high in the UFO), intersect the
    // exact camera center ray with the ground plane y=0 so the search box always matches the
    // true visible screen center and camera altitude rather than the UFO/hero point near the bottom.
    const cam = this.host.camera;
    if (
      cam &&
      cam.position &&
      cam.quaternion &&
      Number.isFinite(cam.position.y) &&
      cam.position.y > 4
    ) {
      _capyGroundHit.set(0, 0, -1).applyQuaternion(cam.quaternion);
      if (_capyGroundHit.y < -0.08) {
        const hitDist = -cam.position.y / _capyGroundHit.y;
        if (Number.isFinite(hitDist) && hitDist > 4 && hitDist <= 120_000) {
          centerWorldX = cam.position.x + _capyGroundHit.x * hitDist;
          centerWorldZ = cam.position.z + _capyGroundHit.z * hitDist;
          altitudeRadius = Math.max(altitudeRadius, hitDist);
          pitchRad = Math.asin(Math.max(0.45, Math.min(1, -_capyGroundHit.y)));
        }
      }
    }

    const fovDeg = Number.isFinite(cam?.fov) ? cam.fov : 58;
    const aspect =
      Number.isFinite(cam?.aspect) && cam.aspect > 0
        ? cam.aspect
        : typeof window !== 'undefined' && window.innerHeight > 0
          ? window.innerWidth / window.innerHeight
          : 16 / 9;
    const bounds = engine.computeMapSearchViewportBounds(
      altitudeRadius,
      fovDeg,
      aspect,
      pitchRad,
      minRadiusTiles
    );
    return {
      centerGx: Math.round((centerWorldX - CAPYTORIO_WORLD_ORIGIN_X) / CAPYTORIO_TILE_SIZE),
      centerGz: Math.round((centerWorldZ - CAPYTORIO_WORLD_ORIGIN_Z) / CAPYTORIO_TILE_SIZE),
      altitudeRadius,
      factoryRevision: engine.topologyRevision * 1_000_003 + engine.machines.size,
      ...bounds,
    };
  }

  public searchMap(
    query: string,
    options?: {
      category?: 'all' | 'resource' | 'building' | 'recipe';
      scanRadiusTiles?: number;
      maxResults?: number;
      maxNewChunksPerScan?: number;
      timeBudgetExceeded?: boolean;
    }
  ) {
    const engine = this.host.capytorioEngine;
    if (!engine) return null;
    const category = options?.category ?? 'all';
    const minRadius = options?.scanRadiusTiles ?? 192;
    const vp = this.getMapSearchViewportInfo(minRadius);
    const camLx = this.remoteViewActive ? this.remoteCamLocalX : this.host.heroLocalPos.x;
    const camLz = this.remoteViewActive ? this.remoteCamLocalZ : this.host.heroLocalPos.z;
    const workerReady = engine.isMapSearchWorkerReady();
    const defaultMaxResults = category === 'resource' ? 128 : 4_096;
    return engine.searchMap(query, {
      category,
      centerGx: vp ? vp.centerGx : Math.round(camLx / CAPYTORIO_TILE_SIZE),
      centerGz: vp ? vp.centerGz : Math.round(camLz / CAPYTORIO_TILE_SIZE),
      scanRadiusTiles: vp ? vp.effectiveRadiusTiles : minRadius,
      scanHalfExtentX: vp ? vp.halfExtentX : minRadius,
      scanHalfExtentZ: vp ? vp.halfExtentZ : minRadius,
      autoExpanded: vp ? vp.autoExpanded : false,
      clampedToLimit: vp ? vp.clampedToLimit : false,
      maxNewChunksPerScan: workerReady ? 0 : (options?.maxNewChunksPerScan ?? 32),
      maxResults: options?.maxResults ?? defaultMaxResults,
      timeBudgetExceeded: Boolean(options?.timeBudgetExceeded),
    });
  }

  public subscribeMapSearchUpdates(listener: () => void): () => void {
    const engine = this.host.capytorioEngine;
    if (!engine) return () => {};
    return engine.subscribeMapSearchWorkerReady(listener);
  }

  public refreshMapPins(
    pins: ReadonlyArray<import('../mapgen/CapytorioMapSearch').CapytorioMapSearchPin>
  ): import('../mapgen/CapytorioMapSearch').CapytorioMapSearchPin[] {
    const engine = this.host.capytorioEngine;
    if (!engine || pins.length === 0) return [...pins];
    return pins.map((pin) => engine.refreshMapPin(pin));
  }

  public setMapSearchHighlights(
    highlights: ReadonlyArray<import('../mapgen/CapytorioMapSearch').CapytorioMapSearchHighlight>
  ): void {
    this.host.capytorioEngine?.setMapSearchHighlights(highlights);
  }

  public openRemoteViewSurface(
    surfaceId: CapytorioSurfaceId
  ): { ok: boolean; reason?: string } {
    if (!this.canRemoteViewSurface(surfaceId)) {
      return {
        ok: false,
        reason: `Unlock & visit ${surfaceId} before opening Remote View there`,
      };
    }
    const universe = this.host.capytorioUniverse;
    const rt: CapytorioRuntimeBundle | null = this.host.capytorioRuntime ?? null;
    if (!universe || !rt) {
      return { ok: false, reason: 'Capytorio runtime not loaded' };
    }
    if (surfaceId.startsWith('space_platform') && rt.isSpaceTierLoaded?.() === false) {
      void this.ensureSpaceTierAttachedAsync();
    } else if (
      !surfaceId.startsWith('space_platform') &&
      surfaceId !== 'capys_world' &&
      rt.isPlanetTierLoaded?.(surfaceId as CapytorioPlanetId) === false
    ) {
      void this.ensurePlanetTierAttachedAsync(surfaceId as CapytorioPlanetId);
    }
    if (!this.remoteViewActive) {
      this.savedPhysicalHeroX = this.host.heroLocalPos.x;
      this.savedPhysicalHeroZ = this.host.heroLocalPos.z;
      this.remoteCamLocalX = this.host.heroLocalPos.x;
      this.remoteCamLocalZ = this.host.heroLocalPos.z;
      this.remoteViewActive = true;
    } else {
      this.perSurfaceRemoteCam.set(this.viewedSurfaceId, {
        x: this.remoteCamLocalX,
        z: this.remoteCamLocalZ,
      });
    }

    const prevEngine = this.host.capytorioEngine;
    let targetEngine = universe.getSurfaceEngine(surfaceId);
    if (!targetEngine && !surfaceId.startsWith('space_platform')) {
      rt.setActiveCapytorioPlanet(surfaceId as CapytorioPlanetId);
      targetEngine = new rt.CapytorioFactoryEngine(
        null,
        rt.createFactoryExtensions(universe.spacePlatformEngine),
        { surfaceId, preserveActiveMapGen: true }
      );
      targetEngine.resetToBlankStarterField();
      if (prevEngine) {
        targetEngine.applyMapGenConfig(prevEngine.getMapGenConfig(), true);
        targetEngine.freeBuildMode = prevEngine.freeBuildMode;
        targetEngine.beltEndSpillEnabled = prevEngine.beltEndSpillEnabled;
        targetEngine.applyBioWorldSettings(prevEngine.bioSettings);
      }
      targetEngine.sausageDogsEnabled = surfaceId === 'capys_world';
      targetEngine.setPeacefulSausageDogs(Boolean(this.host.settings.capytorioPeacefulSausageDogs));
      targetEngine.setMaxSausageDogLength(this.host.settings.capytorioMaxSausageDogLength ?? 24);
      universe.registerSurface(surfaceId, targetEngine, true);
    } else if (targetEngine) {
      if (prevEngine && prevEngine !== targetEngine) {
        targetEngine.applyBioWorldSettings(prevEngine.bioSettings);
      }
      universe.switchActiveSurface(surfaceId);
    } else {
      return { ok: false, reason: `Surface ${surfaceId} is not available` };
    }

    if (prevEngine) {
      universe.syncSharedResearchFrom(prevEngine);
      prevEngine.activeRailPlannerPreview = null;
      prevEngine.activeRailPlannerAnchor = null;
    }
    this.viewedSurfaceId = surfaceId;
    this.host.capytorioEngine = universe.getActiveEngine();
    this.host.capytorioEngine.activeRailPlannerPreview = null;
    this.host.capytorioEngine.activeRailPlannerAnchor = null;
    this.railPlannerAnchor = null;

    const savedCam = this.perSurfaceRemoteCam.get(surfaceId);
    if (savedCam) {
      this.remoteCamLocalX = savedCam.x;
      this.remoteCamLocalZ = savedCam.z;
    } else if (surfaceId === this.physicalSurfaceId) {
      this.remoteCamLocalX = this.savedPhysicalHeroX;
      this.remoteCamLocalZ = this.savedPhysicalHeroZ;
    } else {
      this.remoteCamLocalX = 0;
      this.remoteCamLocalZ = 0;
    }
    this.remoteCamTargetLocalX = null;
    this.remoteCamTargetLocalZ = null;

    // Hide physical Capybara body when remotely viewing a different surface
    if (surfaceId !== this.physicalSurfaceId) {
      this.host.heroCapy.visible = false;
    } else {
      const isDriving = Boolean(this.host.capytorioEngine?.vehicleSystem?.getEmbarkedVehicle());
      if (!isDriving && this.host.ufoFlightState.phase === 'parked_on_ground') {
        this.host.heroCapy.visible = true;
      }
    }

    const renderer = this.ensureCapytorioRenderer();
    if (!surfaceId.startsWith('space_platform')) {
      const planetId = surfaceId as CapytorioPlanetId;
      rt.setActiveCapytorioPlanet(planetId);
      renderer?.planetarySurfaceLayer.requestPlanetMapForPlanet(planetId, true, false);
    }
    this.emitCapytorioSnapshot();
    return { ok: true };
  }

  public exitRemoteView(): boolean {
    if (!this.remoteViewActive && this.viewedSurfaceId === this.physicalSurfaceId) {
      return false;
    }
    this.remoteCamTargetLocalX = null;
    this.remoteCamTargetLocalZ = null;
    this.perSurfaceRemoteCam.set(this.viewedSurfaceId, {
      x: this.remoteCamLocalX,
      z: this.remoteCamLocalZ,
    });
    const universe = this.host.capytorioUniverse;
    const rt: CapytorioRuntimeBundle | null = this.host.capytorioRuntime ?? null;
    if (universe) {
      const curEngine = this.host.capytorioEngine;
      if (curEngine) universe.syncSharedResearchFrom(curEngine);
      if (universe.getSurfaceEngine(this.physicalSurfaceId)) {
        universe.switchActiveSurface(this.physicalSurfaceId);
      }
      this.host.capytorioEngine = universe.getActiveEngine();
    }
    if (rt) {
      rt.setActiveCapytorioPlanet(this.physicalSurfaceId);
    }
    this.host.heroLocalPos.x = this.savedPhysicalHeroX;
    this.host.heroLocalPos.z = this.savedPhysicalHeroZ;
    this.remoteViewActive = false;
    this.viewedSurfaceId = this.physicalSurfaceId;
    const isDriving = Boolean(this.host.capytorioEngine?.vehicleSystem?.getEmbarkedVehicle());
    if (!isDriving && this.host.ufoFlightState.phase === 'parked_on_ground') {
      this.host.heroCapy.visible = true;
    }
    this.ensureCapytorioRenderer()?.planetarySurfaceLayer.requestPlanetMapForPlanet(
      this.physicalSurfaceId,
      true,
      false
    );
    this.emitCapytorioSnapshot();
    return true;
  }

  public syncAfterUniverseHydrate(): void {
    const universe = this.host.capytorioUniverse;
    const rt: CapytorioRuntimeBundle | null = this.host.capytorioRuntime ?? null;
    if (!universe) return;

    const physicalId: CapytorioPlanetId = universe.getPhysicalSurfaceId();
    const hydratedViewedId: CapytorioSurfaceId = universe.getHydratedViewedSurfaceId();
    const hydratedRemoteActive = universe.wasHydratedInRemoteView();

    this.physicalSurfaceId = physicalId;
    this.host.activeCapytorioPlanetId = physicalId;
    if (this.host.currentMode === 'capytorio') {
      this.host.activeOrbitalPlanetId = physicalId;
      this.host.seamlessUniverse?.setFocusedOrbitalPlanet(physicalId);
    }
    this.perSurfaceRemoteCam.clear();
    this.railPlannerAnchor = null;
    this.remoteCamTargetLocalX = null;
    this.remoteCamTargetLocalZ = null;

    const targetViewed: CapytorioSurfaceId =
      hydratedRemoteActive && universe.getSurfaceEngine(hydratedViewedId)
        ? hydratedViewedId
        : physicalId;

    this.viewedSurfaceId = targetViewed;
    this.remoteViewActive = hydratedRemoteActive;

    if (targetViewed !== universe.getActiveSurfaceId()) {
      universe.switchActiveSurface(targetViewed);
    }
    this.host.capytorioEngine = universe.getActiveEngine();
    if (this.host.capytorioEngine) {
      this.host.capytorioEngine.activeRailPlannerPreview = null;
      this.host.capytorioEngine.activeRailPlannerAnchor = null;
    }

    this.savedPhysicalHeroX = this.host.heroLocalPos.x;
    this.savedPhysicalHeroZ = this.host.heroLocalPos.z;
    if (hydratedRemoteActive) {
      if (targetViewed === physicalId) {
        this.remoteCamLocalX = this.savedPhysicalHeroX;
        this.remoteCamLocalZ = this.savedPhysicalHeroZ;
      } else {
        this.remoteCamLocalX = 0;
        this.remoteCamLocalZ = 0;
      }
    }

    if (this.host.heroCapy) {
      if (this.isHeroHiddenByRemoteView()) {
        this.host.heroCapy.visible = false;
      } else {
        const isDriving = Boolean(this.host.capytorioEngine?.vehicleSystem?.getEmbarkedVehicle());
        if (!isDriving && this.host.ufoFlightState?.phase === 'parked_on_ground') {
          this.host.heroCapy.visible = true;
        }
      }
    }

    const terrainPlanet: CapytorioPlanetId =
      !targetViewed.startsWith('space_platform') && isCapytorioPlanetId(targetViewed)
        ? targetViewed
        : physicalId;
    if (rt) {
      rt.setActiveCapytorioPlanet(terrainPlanet);
    }
    this.host.capytorioRenderer?.planetarySurfaceLayer.requestPlanetMapForPlanet(
      terrainPlanet,
      true,
      false
    );
  }

  private createPlatformSurfaceEngineFactory(
    sourceEngine: CapytorioFactoryEngine,
    universe: CapytorioUniverseManager,
    rt: CapytorioRuntimeBundle
  ) {
    return (
      sid: CapytorioSurfaceId,
      props: CapytorioSurfaceProperties,
      initial?: CapytorioSerializedState | null
    ): CapytorioFactoryEngine => {
      const eng = new rt.CapytorioFactoryEngine(
        initial ?? null,
        rt.createFactoryExtensions(universe.spacePlatformEngine),
        { surfaceId: sid, surfaceProperties: props, preserveActiveMapGen: true }
      );
      eng.surfaceId = sid;
      eng.surfaceProperties = props;
      eng.freeBuildMode = sourceEngine.freeBuildMode;
      eng.beltEndSpillEnabled = sourceEngine.beltEndSpillEnabled;
      sourceEngine.unlockedTechs.forEach((t: CapytorioTechId) => eng.unlockedTechs.add(t));
      return eng;
    };
  }

  public loadRocketSiloCargo(
    gx: number,
    gz: number,
    itemId: CapytorioItemId,
    count: number = 1
  ): { ok: boolean; loaded: number; reason?: string } {
    const engine = this.host.capytorioEngine;
    if (!engine || !engine.orbitalLogistics) {
      return { ok: false, loaded: 0, reason: 'Orbital logistics not loaded' };
    }
    const m = engine.getMachineAt(gx, gz);
    if (!m || m.variantItemId !== 'rocket_silo') {
      return { ok: false, loaded: 0, reason: 'Rocket silo not found' };
    }
    const avail = engine.freeBuildMode ? count : engine.getPocketItemCount(itemId);
    const toLoad = Math.min(Math.max(1, Math.floor(count)), avail);
    if (toLoad <= 0) {
      return { ok: false, loaded: 0, reason: `No ${itemId.replace(/_/g, ' ')} in pocket` };
    }
    const res = engine.orbitalLogistics.loadItemIntoSiloCargo(m, itemId, toLoad);
    if (res.ok && !engine.freeBuildMode) {
      engine.consumePocketItem(itemId, res.loaded);
    }
    if (res.ok) {
      this.markCapytorioDirty();
    }
    return { ok: res.ok, loaded: res.loaded, reason: res.reason };
  }

  public launchRocketSiloAt(
    gx: number,
    gz: number
  ): { ok: boolean; reason?: string; foundedPlatformId?: string; deliveredCount?: number } {
    const engine = this.host.capytorioEngine;
    const universe = this.host.capytorioUniverse;
    const rt: CapytorioRuntimeBundle | null = this.host.capytorioRuntime ?? null;
    if (!engine || !universe || !rt) {
      return { ok: false, reason: 'Orbital logistics not loaded' };
    }
    if (!engine.orbitalLogistics || !universe.spacePlatformEngine) {
      void this.ensureSpaceTierAttachedAsync();
      return { ok: false, reason: 'Loading orbital logistics… retry in a moment' };
    }
    const m = engine.getMachineAt(gx, gz);
    if (!m || m.variantItemId !== 'rocket_silo') {
      return { ok: false, reason: 'Rocket silo not found' };
    }
    const res = engine.orbitalLogistics.launchSilo(
      engine,
      m,
      universe.spacePlatformEngine,
      universe,
      this.createPlatformSurfaceEngineFactory(engine, universe, rt),
      this.host.capytorioStepCallbacks
    );
    if (res.ok) {
      AudioService.playJump();
      this.markCapytorioDirty();
    }
    return res;
  }

  public setRocketSiloAutoFulfill(gx: number, gz: number, enabled: boolean): boolean {
    const engine = this.host.capytorioEngine;
    if (!engine?.orbitalLogistics) return false;
    const m = engine.getMachineAt(gx, gz);
    if (!m || m.variantItemId !== 'rocket_silo') return false;
    const silo = engine.orbitalLogistics.ensureSiloState(m);
    silo.autoFulfillRequests = Boolean(enabled);
    this.markCapytorioDirty();
    return true;
  }

  public setRocketSiloTargetPlatform(gx: number, gz: number, platformId: string | null): boolean {
    const engine = this.host.capytorioEngine;
    if (!engine?.orbitalLogistics) return false;
    const m = engine.getMachineAt(gx, gz);
    if (!m || m.variantItemId !== 'rocket_silo') return false;
    const silo = engine.orbitalLogistics.ensureSiloState(m);
    silo.targetPlatformId = platformId;
    this.markCapytorioDirty();
    return true;
  }

  public setOrbitalRequestAt(
    gx: number,
    gz: number,
    itemId: CapytorioItemId,
    minCount: number
  ): boolean {
    const engine = this.host.capytorioEngine;
    const universe = this.host.capytorioUniverse;
    if (!engine) return false;
    const m = engine.getMachineAt(gx, gz);
    if (!m) return false;
    if (m.variantItemId === 'space_platform_hub' && universe?.spacePlatformEngine) {
      const plat = universe.spacePlatformEngine.getPlatform(engine.surfaceId);
      if (!plat) return false;
      const next = plat.orbitalRequests.filter((r: { itemId: CapytorioItemId }) => r.itemId !== itemId);
      if (minCount > 0) next.push({ itemId, minCount: Math.floor(minCount) });
      universe.spacePlatformEngine.setPlatformOrbitalRequests(engine.surfaceId, next);
      this.markCapytorioDirty();
      return true;
    }
    if (m.variantItemId === 'cargo_landing_pad') {
      const cur = m.orbitalRequests ?? [];
      const next = cur.filter((r: { itemId: CapytorioItemId }) => r.itemId !== itemId);
      if (minCount > 0) next.push({ itemId, minCount: Math.floor(minCount) });
      m.orbitalRequests = next;
      this.markCapytorioDirty();
      return true;
    }
    return false;
  }

  public setSpacePlatformDestination(
    surfaceId: string,
    destinationPlanetId: CapytorioSpaceLocationId | null
  ): { ok: boolean; reason?: string } {
    const engine = this.host.capytorioEngine;
    const universe = this.host.capytorioUniverse;
    if (!engine || !universe?.spacePlatformEngine) {
      return { ok: false, reason: 'Space platform system not loaded' };
    }
    const res = universe.spacePlatformEngine.setPlatformDestination(
      surfaceId,
      destinationPlanetId,
      engine.unlockedTechs,
      engine.freeBuildMode
    );
    if (res.ok) {
      this.markCapytorioDirty();
    }
    return res;
  }

  public setSpacePlatformSchedule(
    surfaceId: string,
    stops: readonly CapytorioSpaceRouteStop[],
    paused?: boolean,
    tutorialScheduleBypass?: boolean
  ): boolean {
    const universe = this.host.capytorioUniverse;
    if (!universe?.spacePlatformEngine) return false;
    const ok = universe.spacePlatformEngine.setPlatformSchedule(
      surfaceId,
      stops,
      paused,
      tutorialScheduleBypass
    );
    if (ok) {
      this.markCapytorioDirty();
    }
    return ok;
  }

  public renameSpacePlatform(surfaceId: string, name: string): boolean {
    const universe = this.host.capytorioUniverse;
    if (!universe?.spacePlatformEngine) return false;
    const ok = universe.spacePlatformEngine.renamePlatform(surfaceId, name);
    if (ok) this.markCapytorioDirty();
    return ok;
  }

  private static readonly BIO_MYCELIUM_PLACE_IDS: ReadonlySet<string> = new Set([
    'small_electric_pole',
    'medium_electric_pole',
    'big_electric_pole',
    'substation',
    'beacon',
  ]);

  private computeBioSpatialGain(lx: number, lz: number): number {
    const activeAltitudeRadius =
      this.host.getCapytorioCameraMode() === 'oblique'
        ? evaluateCapytorioAltitudePose(this.host.capytorioObliqueZoomDist).altitudeRadius
        : 26;
    if (activeAltitudeRadius > 85) return 0;
    const listenerX = this.remoteViewActive ? this.remoteCamLocalX : this.host.heroLocalPos.x;
    const listenerZ = this.remoteViewActive ? this.remoteCamLocalZ : this.host.heroLocalPos.z;
    return computeSpatialAudioGain(lx, lz, listenerX, listenerZ);
  }

  private playCapytorioPlaceOrBioChime(
    toolId: string,
    fallbackProfileKey: string,
    isDrag: boolean = false
  ): void {
    if (
      this.host.capytorioEngine?.bioSettings.visualTheme === 'bio' &&
      CapytorioPlayController.BIO_MYCELIUM_PLACE_IDS.has(toolId)
    ) {
      AudioService.playBioMyceliumChime();
      return;
    }
    AudioService.playCapytorioPlace(fallbackProfileKey, isDrag);
  }

  public wireM2StepCallbacks(callbacks: CapytorioStepCallbacks): void {
    callbacks.onTrainBoopHero = (pushX, pushZ) => {
      if (Number.isFinite(pushX) && Number.isFinite(pushZ)) {
        this.host.heroLocalPos.x += pushX;
        this.host.heroLocalPos.z += pushZ;
      }
      AudioService.playTrainWhistle();
      AudioService.playJump();
    };
    callbacks.onTrainWhistle = () => {
      AudioService.playTrainWhistle();
    };
    callbacks.onVehicleHorn = (_lx, _lz, kind) => {
      AudioService.playVehicleHorn(kind);
    };
    callbacks.onTurretFire = (kind) => {
      AudioService.playTurretPop(kind);
    };
    callbacks.onDogHopNipHero = () => {
      AudioService.playDogYip();
    };
    callbacks.onDogYip = () => {
      AudioService.playDogYip();
    };
    callbacks.onDogTunnelWhoosh = () => {
      AudioService.playDogTunnelWhoosh();
    };
    callbacks.onDogBoopPop = (_lx, _lz, poppedCount) => {
      AudioService.playDogBoopShoo(poppedCount);
    };
    callbacks.onBioConstructionComplete = (lx, lz) => {
      const gain = this.computeBioSpatialGain(lx, lz);
      if (gain > 0.02) AudioService.playBioBeeCompleteChime(gain);
    };
    callbacks.onBioInserterSlurp = (lx, lz) => {
      const gain = this.computeBioSpatialGain(lx, lz);
      if (gain > 0.02) AudioService.playBioFrogSlurp(gain);
    };
    callbacks.onBioDogCrunch = (lx, lz) => {
      const gain = this.computeBioSpatialGain(lx, lz);
      if (gain > 0.02) AudioService.playBioDogOrangeCrunch(gain);
    };
    callbacks.onBioDogYawn = (lx, lz) => {
      const gain = this.computeBioSpatialGain(lx, lz);
      if (gain > 0.02) AudioService.playBioDogSleepyYawn(gain);
    };
  }

  public ensureCapytorioRenderer(): Capytorio3DRenderer | null {
    if (!this.host.capytorioRenderer) {
      const rt: CapytorioRuntimeBundle | null = this.host.capytorioRuntime ?? null;
      if (!rt) return null;
      this.host.capytorioRuntime = rt;
      const renderer = new rt.Capytorio3DRenderer();
      const railRenderer = rt.createRailRenderer();
      if (railRenderer) {
        renderer.attachRailRenderer(railRenderer);
      }
      renderer.attachSausageDogRenderer(rt.createSausageDogRenderer());
      const spaceRenderer = rt.createSpacePlatformRenderer();
      if (spaceRenderer) {
        renderer.attachSpacePlatformRenderer(spaceRenderer);
      }
      const navAny =
        typeof navigator !== 'undefined'
          ? (navigator as Navigator & { deviceMemory?: number })
          : null;
      const ua = navAny?.userAgent ?? '';
      renderer.setTerrainHardwareCaps({
        isSoftwareGl: Boolean(this.host.isSoftwareGl),
        maxTextureSize: this.host.gpuEngine?.maxTextureSize ?? 4096,
        hardwareConcurrency: navAny?.hardwareConcurrency ?? 4,
        deviceMemoryGb: typeof navAny?.deviceMemory === 'number' ? navAny.deviceMemory : null,
        isMobileDevice: /Android|iPhone|iPad|iPod|Mobile/i.test(ua),
      });
      if (this.host.settings.capytorioLod) {
        renderer.setLodSettings(this.host.settings.capytorioLod);
      }
      renderer.setVisualTheme(
        this.host.settings.capytorioVisualTheme === 'classic' ? 'classic' : 'bio'
      );
      this.host.capytorioRenderer = renderer;
      this.host.capytorioGroup.add(renderer.root);
      const syncedPlanetKeys = new Map<string, string>();
      renderer.planetarySurfaceLayer.onPlanetMapReady((planetMap) => {
        if (!this.host.seamlessUniverse) return;
        const pId = planetMap.planetId ?? 'capys_world';
        const sig = `${planetMap.revision}:${planetMap.width}x${planetMap.height}:${planetMap.regionalRgba ? 1 : 0}`;
        if (syncedPlanetKeys.get(pId) === sig) return;
        syncedPlanetKeys.set(pId, sig);
        if (pId === this.host.activeCapytorioPlanetId) {
          this.host.lastSyncedNauvisPlanetRev = planetMap.revision;
        }
        this.host.seamlessUniverse.setCapytorioPlanetSurfaceMap(
          planetMap.rgba,
          planetMap.width,
          planetMap.height,
          planetMap.avgColorHex,
          planetMap,
          pId
        );
      });
    }
    return this.host.capytorioRenderer;
  }

  public ensureRailsTierAttachedAsync(): Promise<void> {
    const rt: CapytorioRuntimeBundle | null = this.host.capytorioRuntime ?? null;
    if (!rt) return Promise.resolve();
    return rt.ensureRailsTierLoaded().then((tier) => {
      if (this.host.disposed) return;
      const universe = this.host.capytorioUniverse;
      if (universe) {
        for (const sid of universe.listSurfaces()) {
          const eng = universe.getSurfaceEngine(sid);
          if (eng && !eng.railNetwork) {
            eng.attachRailModules(
              tier.createRailNetwork(),
              tier.createRailPlanner(),
              tier.createVehicleSystem()
            );
          }
        }
      } else if (this.host.capytorioEngine && !this.host.capytorioEngine.railNetwork) {
        this.host.capytorioEngine.attachRailModules(
          tier.createRailNetwork(),
          tier.createRailPlanner(),
          tier.createVehicleSystem()
        );
      }
      if (this.host.capytorioRenderer && !this.host.capytorioRenderer.hasRailRenderer()) {
        this.host.capytorioRenderer.attachRailRenderer(tier.createRailRenderer());
      }
      this.emitCapytorioSnapshot();
    });
  }

  public ensureSpaceTierAttachedAsync(): Promise<void> {
    const rt: CapytorioRuntimeBundle | null = this.host.capytorioRuntime ?? null;
    if (!rt) return Promise.resolve();
    return rt.ensureSpaceTierLoaded().then((tier) => {
      if (this.host.disposed) return;
      const universe = this.host.capytorioUniverse;
      let sharedSpace = universe?.spacePlatformEngine ?? this.host.capytorioEngine?.spacePlatformEngine ?? null;
      if (!sharedSpace) {
        sharedSpace = tier.createSpacePlatformEngine();
      }
      if (universe && universe.spacePlatformEngine !== sharedSpace) {
        universe.attachSpacePlatformEngine(sharedSpace);
      }
      if (universe) {
        for (const sid of universe.listSurfaces()) {
          const eng = universe.getSurfaceEngine(sid);
          if (eng && (!eng.spacePlatformEngine || !eng.orbitalLogistics)) {
            eng.attachSpaceModules(
              sharedSpace,
              eng.orbitalLogistics ?? tier.createOrbitalLogistics(),
              eng.triggerTechs ?? rt.createTriggerTechs()
            );
          }
        }
      } else if (this.host.capytorioEngine && !this.host.capytorioEngine.spacePlatformEngine) {
        this.host.capytorioEngine.attachSpaceModules(
          sharedSpace,
          tier.createOrbitalLogistics(),
          this.host.capytorioEngine.triggerTechs ?? rt.createTriggerTechs()
        );
      }
      if (this.host.capytorioRenderer && !this.host.capytorioRenderer.hasSpacePlatformRenderer()) {
        this.host.capytorioRenderer.attachSpacePlatformRenderer(tier.createSpacePlatformRenderer());
      }
      this.emitCapytorioSnapshot();
    });
  }

  public ensurePlanetTierAttachedAsync(
    planetId: 'capys_world' | 'lava_world' | 'swamp_world' | 'zappy_world' | 'penguin_world'
  ): Promise<void> {
    const rt: CapytorioRuntimeBundle | null = this.host.capytorioRuntime ?? null;
    if (!rt || planetId === 'capys_world') return Promise.resolve();
    return rt.ensurePlanetTierLoaded(planetId).then((tier) => {
      if (!tier || this.host.disposed) return;
      const universe = this.host.capytorioUniverse;
      const engines: CapytorioFactoryEngine[] = [];
      if (universe) {
        for (const sid of universe.listSurfaces()) {
          const eng = universe.getSurfaceEngine(sid);
          if (eng) engines.push(eng);
        }
      } else if (this.host.capytorioEngine) {
        engines.push(this.host.capytorioEngine);
      }
      for (let i = 0; i < engines.length; i++) {
        const eng = engines[i];
        if (planetId === 'lava_world' && !eng.lavaWorldKernel) {
          eng.attachVulcanusModule(tier.createKernel() as Parameters<typeof eng.attachVulcanusModule>[0]);
        } else if (planetId === 'zappy_world' && !eng.zappyWorldKernel) {
          eng.attachFulgoraModule(tier.createKernel() as Parameters<typeof eng.attachFulgoraModule>[0]);
        } else if (planetId === 'swamp_world' && !eng.swampWorldKernel) {
          eng.attachGlebaModule(tier.createKernel() as Parameters<typeof eng.attachGlebaModule>[0]);
        } else if (planetId === 'penguin_world' && !eng.penguinWorldKernel) {
          eng.attachAquiloModule(tier.createKernel() as Parameters<typeof eng.attachAquiloModule>[0]);
        }
      }
      this.emitCapytorioSnapshot();
    });
  }

  public switchCapytorioPlanetSurface(
    planetId: 'capys_world' | 'lava_world' | 'swamp_world' | 'zappy_world' | 'penguin_world'
  ): void {
    const rt: CapytorioRuntimeBundle | null = this.host.capytorioRuntime ?? null;
    if (!rt) return;
    if (planetId !== 'capys_world' && rt.isPlanetTierLoaded?.(planetId) === false) {
      void this.ensurePlanetTierAttachedAsync(planetId);
    }
    const prevPhysicalSurfaceId = this.physicalSurfaceId;
    const prevViewedSurfaceId = this.viewedSurfaceId;
    const wasRemoteViewing = this.remoteViewActive;
    const prevViewedEngine = this.host.capytorioEngine;
    const universe = this.host.capytorioUniverse;
    const prevPhysicalEngine =
      universe?.getSurfaceEngine(prevPhysicalSurfaceId) ?? prevViewedEngine;

    if (wasRemoteViewing) {
      this.perSurfaceRemoteCam.set(prevViewedSurfaceId, {
        x: this.remoteCamLocalX,
        z: this.remoteCamLocalZ,
      });
      if (planetId === prevPhysicalSurfaceId) {
        this.host.heroLocalPos.x = this.savedPhysicalHeroX;
        this.host.heroLocalPos.z = this.savedPhysicalHeroZ;
      }
    }

    this.physicalSurfaceId = planetId;
    this.viewedSurfaceId = planetId;
    this.remoteViewActive = false;
    this.remoteCamTargetLocalX = null;
    this.remoteCamTargetLocalZ = null;
    this.host.activeCapytorioPlanetId = planetId;
    this.host.activeOrbitalPlanetId = planetId;
    this.host.lastSyncedNauvisPlanetRev = -1;
    this.host.seamlessUniverse?.setFocusedCapytorioPlanet(planetId);
    rt.setActiveCapytorioPlanet(planetId);

    if (universe) {
      universe.markPlanetVisited(planetId);
      universe.setPhysicalSurfaceId(planetId);
      let targetEngine = universe.getSurfaceEngine(planetId);
      const peacefulSetting = Boolean(this.host.settings.capytorioPeacefulSausageDogs);
      if (prevViewedEngine) prevViewedEngine.bioTutorialActive = false;
      if (prevPhysicalEngine) prevPhysicalEngine.bioTutorialActive = false;
      prevViewedEngine?.sausageDogSystem?.setAutopilotTutorialActive(false);
      prevPhysicalEngine?.sausageDogSystem?.setAutopilotTutorialActive(false);

      if (!targetEngine) {
        targetEngine = new rt.CapytorioFactoryEngine(
          null,
          rt.createFactoryExtensions(universe.spacePlatformEngine),
          { surfaceId: planetId, preserveActiveMapGen: true }
        );
        targetEngine.surfaceId = planetId;
        targetEngine.sausageDogsEnabled = planetId === 'capys_world';
        targetEngine.resetToBlankStarterField();
        if (prevPhysicalEngine) {
          targetEngine.applyMapGenConfig(prevPhysicalEngine.getMapGenConfig(), true);
          // ALWAYS read pocket inventory and shared player state from the physical Capybara's surface, never a remote view surface
          targetEngine.copyPocketItemsFrom(prevPhysicalEngine);
          targetEngine.unlockedTechs.clear();
          prevPhysicalEngine.unlockedTechs.forEach((t: CapytorioTechId) =>
            targetEngine!.unlockedTechs.add(t)
          );
          targetEngine.copySharedPlayerStateFrom(prevPhysicalEngine);
          targetEngine.freeBuildMode = prevPhysicalEngine.freeBuildMode;
          targetEngine.beltEndSpillEnabled = prevPhysicalEngine.beltEndSpillEnabled;
          targetEngine.applyBioWorldSettings(prevPhysicalEngine.bioSettings);
        }
        targetEngine.setPeacefulSausageDogs(peacefulSetting);
        targetEngine.setMaxSausageDogLength(this.host.settings.capytorioMaxSausageDogLength ?? 24);
        targetEngine.bioTutorialActive = false;
        targetEngine.sausageDogSystem?.setAutopilotTutorialActive(false);
        universe.registerSurface(planetId, targetEngine, true);
      } else {
        if (prevPhysicalEngine && prevPhysicalEngine !== targetEngine) {
          targetEngine.copyPocketItemsFrom(prevPhysicalEngine);
          targetEngine.unlockedTechs.clear();
          prevPhysicalEngine.unlockedTechs.forEach((t: CapytorioTechId) =>
            targetEngine!.unlockedTechs.add(t)
          );
          targetEngine.copySharedPlayerStateFrom(prevPhysicalEngine);
          targetEngine.freeBuildMode = prevPhysicalEngine.freeBuildMode;
          targetEngine.beltEndSpillEnabled = prevPhysicalEngine.beltEndSpillEnabled;
          targetEngine.applyBioWorldSettings(prevPhysicalEngine.bioSettings);
        }
        targetEngine.sausageDogsEnabled = planetId === 'capys_world';
        targetEngine.setPeacefulSausageDogs(peacefulSetting);
        targetEngine.setMaxSausageDogLength(this.host.settings.capytorioMaxSausageDogLength ?? 24);
        targetEngine.bioTutorialActive = false;
        targetEngine.sausageDogSystem?.setAutopilotTutorialActive(false);
        universe.switchActiveSurface(planetId);
      }

      // Sync shared research & triggers from both remotely viewed and physical surfaces
      if (prevViewedEngine) {
        universe.syncSharedResearchFrom(prevViewedEngine);
        prevViewedEngine.activeRailPlannerPreview = null;
        prevViewedEngine.activeRailPlannerAnchor = null;
      }
      if (prevPhysicalEngine && prevPhysicalEngine !== prevViewedEngine) {
        universe.syncSharedResearchFrom(prevPhysicalEngine);
        prevPhysicalEngine.activeRailPlannerPreview = null;
        prevPhysicalEngine.activeRailPlannerAnchor = null;
      }
      targetEngine.activeRailPlannerPreview = null;
      targetEngine.activeRailPlannerAnchor = null;
      this.railPlannerAnchor = null;
      this.host.capytorioEngine = universe.getActiveEngine();
      if (prevPhysicalSurfaceId !== planetId) {
        this.host.markCapytorioDirty();
      }
    }

    // Restore Capybara visibility on arrival when parked on ground and not embarked in a vehicle
    const isDriving = Boolean(this.host.capytorioEngine?.vehicleSystem?.getEmbarkedVehicle());
    if (
      !isDriving &&
      this.host.ufoFlightState?.phase === 'parked_on_ground' &&
      this.host.heroCapy
    ) {
      this.host.heroCapy.visible = true;
    }
    const renderer = this.ensureCapytorioRenderer();
    if (renderer) {
      renderer.planetarySurfaceLayer.requestPlanetMapForPlanet(planetId, true, false);
      const cached = renderer.planetarySurfaceLayer.getBakedPlanetMap(planetId);
      if (cached) {
        this.host.seamlessUniverse?.setCapytorioPlanetSurfaceMap(
          cached.rgba,
          cached.width,
          cached.height,
          cached.avgColorHex,
          cached,
          planetId
        );
      }
      if (this.host.capytorioEngine) {
        renderer.sync(
          this.host.capytorioEngine,
          CAPYTORIO_WORLD_ORIGIN_X,
          CAPYTORIO_WORLD_ORIGIN_Z,
          0.016,
          0,
          this.host.capytorioGroup.visible
        );
      }
    }
    this.emitCapytorioSnapshot();
  }

  public buildCapytorioWorld() {
    if (!this.host.capytorioEngine) return;
    this.host.ensureCapytorioRenderer()?.sync(
      this.host.capytorioEngine,
      CAPYTORIO_WORLD_ORIGIN_X,
      CAPYTORIO_WORLD_ORIGIN_Z,
      0.016,
      0,
      this.host.capytorioGroup.visible
    );
  }

  private uiSnapshotPending = false;
  private uiSnapshotRafId: number | null = null;
  private readonly boundFlushUiSnapshotRaf = (): void => {
    this.uiSnapshotRafId = null;
    if (this.uiSnapshotPending) {
      this.flushUiSnapshotNow();
    }
  };

  public cancelPendingUiSnapshot(): void {
    this.uiSnapshotPending = false;
    if (this.uiSnapshotRafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.uiSnapshotRafId);
    }
    this.uiSnapshotRafId = null;
  }

  /** Coalesces rapid UI snapshot requests to at most 1 build/dispatch per animation frame (S-19). */
  public emitCapytorioSnapshot(): void {
    if (!this.host.capytorioEngine) return;
    if (typeof requestAnimationFrame !== 'function') {
      this.flushUiSnapshotNow();
      return;
    }
    this.uiSnapshotPending = true;
    if (this.uiSnapshotRafId === null) {
      this.uiSnapshotRafId = requestAnimationFrame(this.boundFlushUiSnapshotRaf);
    }
  }

  /** Synchronously builds and dispatches the Capytorio UI snapshot immediately (modal/sync boundaries, S-19). */
  public flushUiSnapshotNow(): void {
    if (this.uiSnapshotRafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.uiSnapshotRafId);
      this.uiSnapshotRafId = null;
    }
    this.uiSnapshotPending = false;
    this.host.capytorioUiAccum = 0;
    if (!this.host.capytorioEngine) return;
    const snap = this.host.capytorioEngine.getUiSnapshot();
    const tutorial = this.host.capytorioStarterTutorial;
    if (tutorial && tutorial.getStatus() !== 'idle' && tutorial.canUndoStep()) {
      snap.history.canUndo = true;
      const tutLabel = tutorial.getNextUndoStepLabel();
      if (tutLabel) {
        snap.history.nextUndoLabel = `Tutorial: ${tutLabel}`;
      }
    }
    const universe = this.host.capytorioUniverse;
    if (universe) {
      const viewedProps = universe.getSurfaceProperties(this.viewedSurfaceId);
      const activelyRemoteViewing = this.isActivelyRemoteViewing();
      this.lastRemoteAwayFromHero = activelyRemoteViewing;
      snap.remoteView = {
        active: this.remoteViewActive,
        physicalSurfaceId: this.physicalSurfaceId,
        viewedSurfaceId: this.viewedSurfaceId,
        viewedSurfaceName: viewedProps.name,
        isViewingSpacePlatform: this.viewedSurfaceId.startsWith('space_platform'),
        visitedPlanets: universe.getVisitedPlanets(),
        isActivelyRemoteViewing: activelyRemoteViewing,
      };
      if (universe.spacePlatformEngine) {
        snap.spacePlatforms = universe.spacePlatformEngine.listPlatforms();
      }
    }
    this.host.callbacks.onCapytorioChange?.(snap);
  }

  /** Marks autosave + multi-tab local state dirty without forcing an immediate UI snapshot (S-18). */
  public markCapytorioAutoSaveDirtyOnly(): void {
    if (!this.host.capytorioEngine) return;
    if (this.host.isSimLabSandboxActive?.()) return;
    this.host.capytorioAutoSaveDirty = true;
    ProgressionService.markLocalStateDirty();
  }

  public markCapytorioDirty(): void {
    if (!this.host.capytorioEngine) return;
    this.markCapytorioAutoSaveDirtyOnly();
    this.host.emitCapytorioSnapshot();
  }

  public resetCapytorioToBlankField(): void {
    if (!this.host.capytorioEngine) return;
    if (this.remoteViewActive) {
      this.exitRemoteView();
    }
    this.host.stopCapytorioStarterTutorial(false);
    if (this.host.capytorioUniverse) {
      const kept = this.host.capytorioUniverse.resetUniverseToSingleSurface(this.physicalSurfaceId);
      this.host.capytorioEngine = kept;
      this.physicalSurfaceId = this.host.capytorioUniverse.getPhysicalSurfaceId();
      this.viewedSurfaceId = this.physicalSurfaceId;
    }
    this.perSurfaceRemoteCam.clear();
    this.railPlannerAnchor = null;
    this.remoteCamTargetLocalX = null;
    this.remoteCamTargetLocalZ = null;
    this.host.capytorioEngine.resetToBlankStarterField();
    this.host.markCapytorioDirty();
    this.host.flushCapytorioAutosave();
    this.host.emitTelemetry();
    AudioService.playSplash();
    this.host.callbacks.onModeNotification?.(
      'Capytorio Frontier reset to untouched infinite ore field with full Starter Kit!'
    );
  }

  public applyCapytorioMapGenConfig(
    config: CapytorioMapGenConfig,
    resetFactory: boolean = true,
    options?: ApplyCapytorioMapGenOptions
  ): CapytorioMapGenConfig | null {
    if (!this.host.capytorioEngine) return null;
    const silent = options?.silent === true;
    const flushAutosave = options?.flushAutosave ?? !silent;
    if (resetFactory) {
      if (this.remoteViewActive) {
        this.exitRemoteView();
      }
      this.host.stopCapytorioStarterTutorial(false);
      if (this.host.capytorioUniverse) {
        const kept = this.host.capytorioUniverse.resetUniverseToSingleSurface(this.physicalSurfaceId);
        this.host.capytorioEngine = kept;
        this.physicalSurfaceId = this.host.capytorioUniverse.getPhysicalSurfaceId();
        this.viewedSurfaceId = this.physicalSurfaceId;
      }
      this.perSurfaceRemoteCam.clear();
      this.railPlannerAnchor = null;
      this.remoteCamTargetLocalX = null;
      this.remoteCamTargetLocalZ = null;
    }
    const applied = this.host.capytorioEngine.applyMapGenConfig(config, resetFactory);
    if (resetFactory) {
      this.host.customCapytorioUfoSite = null;
      this.host.heroLocalPos.set(0, 0, 4.35);
      this.host.heroVelocity.set(0, 0, 0);
      if (this.host.currentMode === 'capytorio' && this.host.ufoFlightState.phase === 'parked_on_ground') {
        setParkedOnGroundImmediate(
          this.host.ufoFlightState,
          this.host.getActiveLandingSite('capytorio'),
          CHRONO_VESSEL_ONE_TO_ONE_SCALE
        );
      }
    }
    const pose = evaluateCapytorioAltitudePose(this.host.capytorioObliqueZoomDist);
    this.host.ensureCapytorioRenderer()?.sync(
      this.host.capytorioEngine,
      CAPYTORIO_WORLD_ORIGIN_X + this.host.heroLocalPos.x,
      CAPYTORIO_WORLD_ORIGIN_Z + this.host.heroLocalPos.z,
      0.016,
      this.host.worldEnv?.elapsedSeconds ?? 0,
      this.host.capytorioGroup.visible,
      this.host.getCapytorioCameraMode() === 'oblique' ? pose.altitudeRadius : 26
    );
    this.host.markCapytorioDirty();
    if (flushAutosave) {
      this.host.flushCapytorioAutosave();
    }
    this.host.emitTelemetry();
    if (!silent) {
      AudioService.playCapytorioUiClick('tool');
    }
    return applied;
  }

  public setExtendedTutorialRunnerLoader(
    loader: CapytorioExtendedTutorialRunnerLoader | null
  ): void {
    this.tutorialDriver.setExtendedTutorialRunnerLoader(loader);
  }

  public buildPlanetTutorialHost(
    planetId: CapytorioPlanetAutopilotTutorialKind
  ): PlanetTutorialHost {
    return this.tutorialDriver.buildPlanetTutorialHost(planetId);
  }

  public buildSpaceShipTutorialHost(): SpaceShipTutorialHost {
    return this.tutorialDriver.buildSpaceShipTutorialHost();
  }

  private hasPlanetKernelAttached(
    engine: CapytorioFactoryEngine | null | undefined,
    planetId: CapytorioPlanetAutopilotTutorialKind
  ): boolean {
    return this.tutorialDriver.hasPlanetKernelAttached(engine, planetId);
  }

  private async preparePlanetTutorialSurfaceAsync(
    planetId: CapytorioPlanetAutopilotTutorialKind
  ): Promise<CapytorioFactoryEngine | null> {
    return this.tutorialDriver.preparePlanetTutorialSurfaceAsync(planetId);
  }

  private async loadExtendedTutorialRunner(ctx: {
    tutorialKind: CapytorioPlanetAutopilotTutorialKind | CapytorioSpaceShipAutopilotTutorialKind;
    engine: CapytorioFactoryEngine;
    host: StarterTutorialHost;
    planetHost?: PlanetTutorialHost;
    spaceShipHost?: SpaceShipTutorialHost;
  }): Promise<CapytorioAutopilotRunner | null> {
    return this.tutorialDriver.loadExtendedTutorialRunner(ctx);
  }

  public async startCapytorioStarterTutorial(
    tutorialKind: CapytorioAutopilotTutorialKind = 'starter_factory'
  ): Promise<StarterTutorialSnapshot | null> {
    return this.tutorialDriver.startCapytorioStarterTutorial(tutorialKind);
  }

  private getPlanetTutorialDisplayName(planetId: CapytorioPlanetAutopilotTutorialKind): string {
    return this.tutorialDriver.getPlanetTutorialDisplayName(planetId);
  }

  private buildPendingPlanetTransitSnapshot(
    transit: NonNullable<CapytorioPlayController['pendingPlanetTutorialTransit']>,
    status: StarterTutorialSnapshot['status'] = 'running'
  ): StarterTutorialSnapshot {
    return this.tutorialDriver.buildPendingPlanetTransitSnapshot(transit, status);
  }

  private async completePendingPlanetTutorialTransit(
    transit: NonNullable<CapytorioPlayController['pendingPlanetTutorialTransit']>
  ): Promise<StarterTutorialSnapshot | null> {
    return this.tutorialDriver.completePendingPlanetTutorialTransit(transit);
  }

  public skipCapytorioTutorialTransit(): void {
    this.tutorialDriver.skipCapytorioTutorialTransit();
  }

  public getCapytorioStarterTutorialSnapshot(): StarterTutorialSnapshot | null {
    return this.tutorialDriver.getCapytorioStarterTutorialSnapshot();
  }

  public pauseCapytorioStarterTutorial(): void {
    this.tutorialDriver.pauseCapytorioStarterTutorial();
  }

  public pauseCapytorioStarterTutorialByInput(): void {
    this.tutorialDriver.pauseCapytorioStarterTutorialByInput();
  }

  public resumeCapytorioStarterTutorial(): void {
    this.tutorialDriver.resumeCapytorioStarterTutorial();
  }

  public setCapytorioStarterTutorialSpeed(speed: StarterTutorialSpeed): void {
    this.tutorialDriver.setCapytorioStarterTutorialSpeed(speed);
  }

  public queueCapytorioSciencePrereqs(): boolean {
    return this.tutorialDriver.queueCapytorioSciencePrereqs();
  }

  public stopCapytorioStarterTutorial(notifyTakeover: boolean = false): void {
    this.tutorialDriver.stopCapytorioStarterTutorial(notifyTakeover);
  }

  public updateCapytorioHoverFromNdc(ndcX: number, ndcY: number): void {
    this.host.lastCapytorioPointerNdcX = ndcX;
    this.host.lastCapytorioPointerNdcY = ndcY;
    this.host.hasCapytorioPointerNdc = true;
    if (!this.host.capytorioEngine || this.host.currentMode !== 'capytorio' || this.host.cosmicStage !== 'playing') return;
    // While flying the UFO in Capytorio, the top-right info panel tracks the tile directly beneath the UFO
    if (this.host.ufoFlightState.phase === 'air_flight') return;
    _capyPointerNdc.set(ndcX, ndcY);
    _raycaster.setFromCamera(_capyPointerNdc, this.host.camera);
    let nextGx: number;
    let nextGz: number;
    let hitUfoOnPad = false;
    if (
      this.host.ufoFlightState.phase === 'parked_on_ground' &&
      this.host.chronoVessel?.root.visible &&
      this.host.chronoVessel.hitMesh
    ) {
      const site = this.host.ufoFlightState.site;
      const ufoGx = worldToCapytorioGridX(site.padX);
      const ufoGz = worldToCapytorioGridZ(site.padZ);
      if (Math.abs(ufoGx) <= 1 && Math.abs(ufoGz) <= 1) {
        this.host.capytorioUfoHitScratch.length = 0;
        _raycaster.intersectObject(this.host.chronoVessel.hitMesh, false, this.host.capytorioUfoHitScratch);
        hitUfoOnPad = this.host.capytorioUfoHitScratch.length > 0;
      }
    }
    const isInspectHover =
      this.host.capytorioEngine.selectedTool === 'mine' ||
      this.host.capytorioEngine.selectedTool === 'inspect';
    if (hitUfoOnPad) {
      nextGx = 0;
      nextGz = 0;
    } else {
      const hit = _raycaster.ray.intersectPlane(_capyGroundPlane, _capyGroundHit);
      if (!hit) return;
      nextGx = worldToCapytorioGridX(_capyGroundHit.x);
      nextGz = worldToCapytorioGridZ(_capyGroundHit.z);
      if (
        isInspectHover &&
        Math.abs(nextGx) <= 1 &&
        Math.abs(nextGz) <= 1 &&
        !this.host.capytorioEngine.getMachineAt(nextGx, nextGz)
      ) {
        nextGx = 0;
        nextGz = 0;
      }
    }
    const hoveredChanged =
      nextGx !== this.host.capytorioEngine.hoveredGx ||
      nextGz !== this.host.capytorioEngine.hoveredGz;
    if (hoveredChanged) {
      this.host.capytorioEngine.hoveredGx = nextGx;
      this.host.capytorioEngine.hoveredGz = nextGz;
      this.host.capytorioEngine.autoOrientOffshorePumpForTile(nextGx, nextGz);
      this.host.capytorioEngine.autoOrientUndergroundPipeForTile(nextGx, nextGz);
      if (
        this.host.capytorioEngine.selectedTool === 'rail' &&
        this.railPlannerAnchor &&
        !this.host.capytorioEngine.railGhostLocked
      ) {
        this.refreshRailPlannerPreview(nextGx, nextGz);
      }
      if (
        this.host.capytorioEngine.beltPlannerMode === 'route' &&
        this.host.capytorioEngine.beltPlannerStartSnap &&
        !this.host.capytorioEngine.activeBeltRoutePreview?.locked
      ) {
        this.host.capytorioEngine.previewBeltPlannerEndAt(nextGx, nextGz);
      }
    }
    let inspectChanged = false;
    if (
      this.host.capytorioInspectDragActive &&
      isInspectHover &&
      this.host.capytorioEngine.clipboardToolState === 'off'
    ) {
      const targetMachine = this.host.capytorioEngine.getMachineAt(nextGx, nextGz);
      const targetGx = targetMachine ? targetMachine.gx : nextGx;
      const targetGz = targetMachine ? targetMachine.gz : nextGz;
      const curInsp = this.host.capytorioEngine.inspectedTile;
      if (!curInsp || curInsp.gx !== targetGx || curInsp.gz !== targetGz) {
        this.host.capytorioEngine.inspectTileAt(nextGx, nextGz);
        inspectChanged = true;
      }
    }
    if (hoveredChanged || inspectChanged) {
      this.host.emitCapytorioSnapshot();
    }
  }

  public setCapytorioInspectDragActive(active: boolean): void {
    if (this.host.capytorioInspectDragActive === active) return;
    this.host.capytorioInspectDragActive = active;
    if (
      !active ||
      !this.host.capytorioEngine ||
      this.host.currentMode !== 'capytorio' ||
      this.host.cosmicStage !== 'playing' ||
      this.host.ufoFlightState.phase === 'air_flight' ||
      this.host.capytorioEngine.clipboardToolState !== 'off'
    ) {
      return;
    }
    const tool = this.host.capytorioEngine.selectedTool;
    const isInspectMode = !tool || tool === 'mine' || tool === 'inspect';
    if (!isInspectMode) return;
    const gx = this.host.capytorioEngine.hoveredGx;
    const gz = this.host.capytorioEngine.hoveredGz;
    const targetMachine = this.host.capytorioEngine.getMachineAt(gx, gz);
    const targetGx = targetMachine ? targetMachine.gx : gx;
    const targetGz = targetMachine ? targetMachine.gz : gz;
    const curInsp = this.host.capytorioEngine.inspectedTile;
    if (!curInsp || curInsp.gx !== targetGx || curInsp.gz !== targetGz) {
      this.host.capytorioEngine.inspectTileAt(gx, gz);
      this.host.emitCapytorioSnapshot();
    }
  }

  public clearCapytorioPointerHover(): void {
    this.host.hasCapytorioPointerNdc = false;
    this.host.capytorioInspectDragActive = false;
  }

  public isNdcInsideCapytorioBlueprint(
    ndcX: number,
    ndcY: number,
    paddingTiles: number = 0
  ): boolean {
    if (!this.host.capytorioEngine || this.host.currentMode !== 'capytorio' || this.host.cosmicStage !== 'playing') {
      return false;
    }
    _capyPointerNdc.set(ndcX, ndcY);
    _raycaster.setFromCamera(_capyPointerNdc, this.host.camera);
    const hit = _raycaster.ray.intersectPlane(_capyGroundPlane, _capyGroundHit);
    if (!hit) return false;
    const gx = worldToCapytorioGridX(_capyGroundHit.x);
    const gz = worldToCapytorioGridZ(_capyGroundHit.z);
    return this.host.capytorioEngine.isTileInsideActiveBlueprint(gx, gz, paddingTiles);
  }

  public unlockCapytorioBlueprintAnchor(): void {
    if (!this.host.capytorioEngine || !this.host.capytorioEngine.pasteAnchor) return;
    this.host.capytorioEngine.clearBlueprintAnchor();
    this.host.emitCapytorioSnapshot();
  }

  public inspectCapytorioTile(gx: number, gz: number): void {
    if (!this.host.capytorioEngine) return;
    if (this.host.capytorioEngine.clipboardToolState !== 'off') {
      this.host.capytorioEngine.clipboardToolState = 'off';
      this.host.capytorioEngine.clearBlueprintAnchor();
      this.host.capytorioEngine.previewSelectedKeys.clear();
    }
    this.host.capytorioEngine.inspectTileAt(gx, gz);
    this.host.emitCapytorioSnapshot();
  }

  public clearCapytorioInspection(): void {
    if (!this.host.capytorioEngine) return;
    this.host.capytorioEngine.clearInspection();
    this.host.emitCapytorioSnapshot();
  }

  public mineCapytorioTileAt(gx: number, gz: number): CapytorioItemId | null {
    if (!this.host.capytorioEngine) return null;
    const mined = this.host.capytorioEngine.handMineAt(
      gx,
      gz,
      2,
      this.host.heroLocalPos.x,
      this.host.heroLocalPos.z
    );
    if (mined) {
      this.host.pauseCapytorioStarterTutorialByInput();
      const meta = this.host.capytorioRuntime?.getCapytorioItemMeta(mined);
      AudioService.playCapytorioMine(mined === 'wood' ? 'tree' : 'ore');
      this.host.vfxEngine?.emitBurst(
        capytorioGridToWorldX(gx),
        0.4,
        capytorioGridToWorldZ(gz),
        'citrus_burst',
        5,
        meta?.colorHex ?? 0xf97316
      );
      this.host.capytorioEngine.inspectTileAt(gx, gz);
      this.host.markCapytorioDirty();
      this.host.emitTelemetry();
    }
    return mined;
  }

  public raycastCapytorioGridFloat(
    ndcX: number,
    ndcY: number
  ): { gx: number; gz: number; fGx: number; fGz: number } | null {
    if (!this.host.capytorioEngine || this.host.currentMode !== 'capytorio' || this.host.cosmicStage !== 'playing') return null;
    _capyPointerNdc.set(ndcX, ndcY);
    _raycaster.setFromCamera(_capyPointerNdc, this.host.camera);
    const hit = _raycaster.ray.intersectPlane(_capyGroundPlane, _capyGroundHit);
    if (!hit) return null;
    const engine = this.host.capytorioEngine;
    if (!engine.surfaceId.startsWith('space_platform')) {
      // 3-step zero-allocation heightfield projection eliminates cursor parallax over cliffs and deep miner pits
      for (let iter = 0; iter < 3; iter++) {
        const sampleY = engine.sampleGroundHeightWorldLocal(
          _capyGroundHit.x - CAPYTORIO_WORLD_ORIGIN_X,
          _capyGroundHit.z - CAPYTORIO_WORLD_ORIGIN_Z
        );
        _capyHeightPlane.constant = -sampleY;
        if (!_raycaster.ray.intersectPlane(_capyHeightPlane, _capyGroundHit)) break;
      }
    }
    const fGx = (_capyGroundHit.x - CAPYTORIO_WORLD_ORIGIN_X) / CAPYTORIO_TILE_SIZE;
    const fGz = (_capyGroundHit.z - CAPYTORIO_WORLD_ORIGIN_Z) / CAPYTORIO_TILE_SIZE;
    const gx = Math.round(fGx);
    const gz = Math.round(fGz);
    if (
      gx !== engine.hoveredGx ||
      gz !== engine.hoveredGz
    ) {
      engine.hoveredGx = gx;
      engine.hoveredGz = gz;
    }
    return { gx, gz, fGx, fGz };
  }

  public projectCapytorioSelectionBoxToViewportInto(
    startFGx: number,
    startFGz: number,
    endFGx: number,
    endFGz: number,
    viewport: CapytorioViewportRectLike,
    outXY: Float32Array
  ): number {
    if (
      !this.host.capytorioEngine ||
      this.host.currentMode !== 'capytorio' ||
      this.host.cosmicStage !== 'playing'
    ) {
      return 0;
    }
    const cam = this.host.camera;
    cam.updateMatrixWorld();
    _selectionViewProjMat.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    return projectCapytorioSelectionBoxToViewportInto(
      startFGx,
      startFGz,
      endFGx,
      endFGz,
      _selectionViewProjMat.elements,
      CAPYTORIO_WORLD_ORIGIN_X,
      CAPYTORIO_WORLD_ORIGIN_Z,
      CAPYTORIO_TILE_SIZE,
      0.08,
      viewport,
      outXY
    );
  }

  public projectCapytorioSelectionLassoToViewportInto(
    points: ReadonlyArray<CapytorioGridPoint2D>,
    viewport: CapytorioViewportRectLike,
    outXY: Float32Array
  ): number {
    if (
      !this.host.capytorioEngine ||
      this.host.currentMode !== 'capytorio' ||
      this.host.cosmicStage !== 'playing' ||
      points.length < 2
    ) {
      return 0;
    }
    const cam = this.host.camera;
    cam.updateMatrixWorld();
    _selectionViewProjMat.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    return projectCapytorioGridPolygonToViewportInto(
      points,
      _selectionViewProjMat.elements,
      CAPYTORIO_WORLD_ORIGIN_X,
      CAPYTORIO_WORLD_ORIGIN_Z,
      CAPYTORIO_TILE_SIZE,
      0.08,
      viewport,
      outXY
    );
  }

  public setCapytorioClipboardMode(
    mode: CapytorioClipboardToolState,
    shape?: CapytorioSelectionShape
  ): void {
    this.blueprintClipboard.setCapytorioClipboardMode(mode, shape);
  }

  public clearCapytorioClipboard(): void {
    this.blueprintClipboard.clearCapytorioClipboard();
  }

  public rotateCapytorioBlueprint(ccw: boolean = false): boolean {
    return this.blueprintClipboard.rotateCapytorioBlueprint(ccw);
  }

  public flipCapytorioBlueprintHorizontal(): boolean {
    return this.blueprintClipboard.flipCapytorioBlueprintHorizontal();
  }

  public flipCapytorioBlueprintVertical(): boolean {
    return this.blueprintClipboard.flipCapytorioBlueprintVertical();
  }

  public activateLastCapytorioBlueprint(): boolean {
    return this.blueprintClipboard.activateLastCapytorioBlueprint();
  }

  public selectCapytorioBlueprint(id: string): CapytorioSavedBlueprint | null {
    return this.blueprintClipboard.selectCapytorioBlueprint(id);
  }

  public applyCapytorioBlueprintParameters(values: Record<string, string>): boolean {
    return this.blueprintClipboard.applyCapytorioBlueprintParameters(values);
  }

  public deleteCapytorioBlueprint(id: string): boolean {
    return this.blueprintClipboard.deleteCapytorioBlueprint(id);
  }

  public clearCapytorioBlueprintLibrary(): void {
    this.blueprintClipboard.clearCapytorioBlueprintLibrary();
  }

  public buildCapytorioSampleStarterMall() {
    return this.blueprintClipboard.buildCapytorioSampleStarterMall();
  }

  public async importCapytorioFactorioBlueprintString(rawInput: string) {
    return this.blueprintClipboard.importCapytorioFactorioBlueprintString(rawInput);
  }

  public async exportCapytorioBlueprintToFactorioString(id: string) {
    return this.blueprintClipboard.exportCapytorioBlueprintToFactorioString(id);
  }

  public async exportCapytorioFactoryToFactorioString(label?: string) {
    return this.blueprintClipboard.exportCapytorioFactoryToFactorioString(label);
  }

  public async exportCapytorioBlueprintBookToFactorioString(bookLabel?: string) {
    return this.blueprintClipboard.exportCapytorioBlueprintBookToFactorioString(bookLabel);
  }

  public undoCapytorioCut(): { restoredCount: number } {
    return this.blueprintClipboard.undoCapytorioCut();
  }

  public demolishCapytorioTileAt(gx: number, gz: number): CapytorioMachineType | null {
    return this.blueprintClipboard.demolishCapytorioTileAt(gx, gz);
  }

  public moveCapytorioMachineAt(
    gx: number,
    gz: number
  ): { ok: boolean; label?: string; anchorGx?: number; anchorGz?: number; reason?: string } {
    return this.blueprintClipboard.moveCapytorioMachineAt(gx, gz);
  }

  public previewCapytorioSelectionBox(
    gxA: number,
    gzA: number,
    gxB: number,
    gzB: number
  ): number {
    return this.blueprintClipboard.previewCapytorioSelectionBox(gxA, gzA, gxB, gzB);
  }

  public previewCapytorioSelectionLasso(
    points: ReadonlyArray<{ gx: number; gz: number }>
  ): number {
    return this.blueprintClipboard.previewCapytorioSelectionLasso(points);
  }

  public setCapytorioDeconstructFilters(patch: {
    buildings?: boolean;
    trees?: boolean;
    groundItems?: boolean;
  }): void {
    this.blueprintClipboard.setCapytorioDeconstructFilters(patch);
  }

  public commitCapytorioSelectionBox(
    gxA: number,
    gzA: number,
    gxB: number,
    gzB: number
  ) {
    return this.blueprintClipboard.commitCapytorioSelectionBox(gxA, gzA, gxB, gzB);
  }

  public commitCapytorioSelectionLasso(
    points: ReadonlyArray<{ gx: number; gz: number }>
  ) {
    return this.blueprintClipboard.commitCapytorioSelectionLasso(points);
  }

  public beginCapytorioHistoryBatch(label: string): void {
    this.blueprintClipboard.beginCapytorioHistoryBatch(label);
  }

  public commitCapytorioHistoryBatch(labelOverride?: string): void {
    this.blueprintClipboard.commitCapytorioHistoryBatch(labelOverride);
  }

  public undoCapytorioAction(): { ok: boolean; label: string; changedCount: number } {
    return this.blueprintClipboard.undoCapytorioAction();
  }

  public redoCapytorioAction(): { ok: boolean; label: string; changedCount: number } {
    return this.blueprintClipboard.redoCapytorioAction();
  }

  public setCapytorioBlueprintAnchorFromNdc(
    ndcX: number,
    ndcY: number
  ): { gx: number; gz: number } | null {
    return this.blueprintClipboard.setCapytorioBlueprintAnchorFromNdc(ndcX, ndcY);
  }

  public placeCapytorioBlueprintAtPositionedGhost() {
    return this.blueprintClipboard.placeCapytorioBlueprintAtPositionedGhost();
  }

  public pasteCapytorioBlueprintAtNdc(
    ndcX: number,
    ndcY: number
  ): { ok: boolean; placedCount: number; updatedRecipesCount: number; skippedCount: number; message: string } {
    return this.blueprintClipboard.pasteCapytorioBlueprintAtNdc(ndcX, ndcY);
  }

  private stampBlueprintAtGridCell(stepX: number, stepZ: number): number {
    return this.blueprintClipboard.stampBlueprintAtGridCell(stepX, stepZ);
  }

  public beginCapytorioBlueprintStampDrag(
    ndcX: number,
    ndcY: number
  ): { ok: boolean; applied: number } {
    return this.blueprintClipboard.beginCapytorioBlueprintStampDrag(ndcX, ndcY);
  }

  public stepCapytorioBlueprintStampDrag(ndcX: number, ndcY: number): { appliedDelta: number } {
    return this.blueprintClipboard.stepCapytorioBlueprintStampDrag(ndcX, ndcY);
  }

  public endCapytorioBlueprintStampDrag() {
    return this.blueprintClipboard.endCapytorioBlueprintStampDrag();
  }

  public handleCapytorioPrimaryClick(
    ndcX: number,
    ndcY: number
  ): { ok: boolean; message?: string; inspected?: boolean; openInspectorModal?: boolean } {
    if (
      !this.host.capytorioEngine ||
      !this.host.capytorioRuntime ||
      this.host.currentMode !== 'capytorio' ||
      this.host.cosmicStage !== 'playing'
    ) {
      return { ok: false };
    }
    this.host.updateCapytorioHoverFromNdc(ndcX, ndcY);
    const gx = this.host.capytorioEngine.hoveredGx;
    const gz = this.host.capytorioEngine.hoveredGz;

    if (this.host.isSimLabSandboxActive?.() && !this.host.isSimLabTinkerEnabled?.()) {
      const inspected = this.host.capytorioEngine.inspectTileAt(gx, gz);
      this.host.emitCapytorioSnapshot();
      return { ok: true, inspected: Boolean(inspected?.machine), openInspectorModal: Boolean(inspected?.machine) };
    }

    // While flying the UFO in Capytorio, click/tap anywhere on the map to fast-travel fly there!
    if (this.host.ufoFlightState.phase === 'air_flight') {
      _pointerNdc.set(ndcX, ndcY);
      _raycaster.setFromCamera(_pointerNdc, this.host.camera);
      if (_raycaster.ray.intersectPlane(_capyGroundPlane, _capyGroundHit)) {
        this.host.setUfoAirFlightDestination(_capyGroundHit.x, _capyGroundHit.z);
        return { ok: true, inspected: true };
      }
      return { ok: false };
    }

    // Click/tap directly on the parked UFO in Capytorio ALWAYS inspects (never auto-boards;
    // boarding happens strictly when pressing the explicit "Board UFO" button).
    const activeTool = this.host.capytorioEngine.selectedTool;
    const isInspectHandMode = activeTool === 'mine' || activeTool === 'inspect';
    if (
      isInspectHandMode &&
      this.host.capytorioEngine.clipboardToolState === 'off' &&
      this.host.ufoFlightState.phase === 'parked_on_ground' &&
      this.host.chronoVessel?.root.visible &&
      this.host.chronoVessel.hitMesh
    ) {
      _pointerNdc.set(ndcX, ndcY);
      _raycaster.setFromCamera(_pointerNdc, this.host.camera);
      const ufoHits = _raycaster.intersectObject(this.host.chronoVessel.hitMesh, false);
      if (ufoHits.length > 0) {
        const site = this.host.ufoFlightState.site;
        const ufoGx = worldToCapytorioGridX(site.padX);
        const ufoGz = worldToCapytorioGridZ(site.padZ);
        const parkedOnLaunchPad = Math.abs(ufoGx) <= 1 && Math.abs(ufoGz) <= 1;
        const inspectGx = parkedOnLaunchPad ? 0 : ufoGx;
        const inspectGz = parkedOnLaunchPad ? 0 : ufoGz;
        const info = this.host.capytorioEngine.inspectTileAt(inspectGx, inspectGz);
        AudioService.playCapytorioUiClick('tool');
        this.host.emitCapytorioSnapshot();
        return {
          ok: true,
          inspected: true,
          openInspectorModal: parkedOnLaunchPad,
          message: parkedOnLaunchPad
            ? `Inspecting ${info.title}`
            : `Inspecting Parked UFO (${inspectGx}, ${inspectGz}) — use Board UFO button to fly`,
        };
      }
    }

    // Intelligent Belt Planner click handling (Route Start->End, Optimize, Cleanup single-tap)
    if (this.host.capytorioEngine.beltPlannerMode !== 'off') {
      const eng = this.host.capytorioEngine;
      if (eng.beltPlannerMode === 'route') {
        if (!eng.beltPlannerStartSnap) {
          const snap = eng.setBeltPlannerStartAt(gx, gz);
          AudioService.playCapytorioUiClick('tool');
          this.host.emitCapytorioSnapshot();
          return {
            ok: true,
            inspected: true,
            message: `Belt Start: ${snap.label} — tap or drag to End goal`,
          };
        }
        const preview = eng.lockBeltPlannerEndAt(gx, gz, eng.beltPlannerGhostMode);
        AudioService.playCapytorioUiClick('tool');
        this.host.emitCapytorioSnapshot();
        if (preview && preview.valid) {
          const saveBits: string[] = [];
          if (preview.savingsTiles > 0) saveBits.push(`-${preview.savingsTiles} tiles`);
          if (preview.savingsTurns > 0) saveBits.push(`-${preview.savingsTurns} turns`);
          return {
            ok: true,
            inspected: true,
            message: `Belt route locked (${preview.pieces.length} pcs${saveBits.length ? `, ${saveBits.join(', ')}` : ''}) — tap elsewhere to adjust End or Apply [Enter]`,
          };
        }
        return {
          ok: false,
          message: preview?.reason ?? 'No valid belt path found between Start and End',
        };
      }
      if (eng.beltPlannerMode === 'optimize') {
        eng.inspectTileAt(gx, gz);
        const sug = eng.suggestOptimalBeltsForInspected();
        AudioService.playCapytorioUiClick('tool');
        this.host.emitCapytorioSnapshot();
        if (sug && sug.valid) {
          return {
            ok: true,
            inspected: true,
            message: `Suggested optimal ghosts ready (-${sug.savingsTiles} tiles, -${sug.savingsTurns} turns) — press Enter to apply`,
          };
        }
        return {
          ok: true,
          inspected: true,
          message: 'Inspected belt section is already optimal (or click a winding/broken belt)',
        };
      }
      if (eng.beltPlannerMode === 'cleanup') {
        const preview = eng.analyzeBeltCleanupInBox(gx - 2, gz - 2, gx + 2, gz + 2);
        AudioService.playCapytorioUiClick('tool');
        this.host.emitCapytorioSnapshot();
        return {
          ok: true,
          inspected: true,
          message:
            preview.findings.length > 0
              ? `Found ${preview.summary.totalBroken} broken · ${preview.summary.totalUnused} unused — press Enter to apply`
              : 'No broken or unused belts found nearby — drag Box/Lasso to scan a larger area',
        };
      }
    }

    // Materialize a pending belt construction ghost on direct click if in stock
    if (
      this.host.capytorioEngine.selectedTool !== 'none' &&
      this.host.capytorioEngine.clipboardToolState === 'off' &&
      this.host.capytorioEngine.botNetwork.pendingGhosts.length > 0 &&
      this.host.capytorioEngine.materializeBeltGhostAt(gx, gz)
    ) {
      this.host.pauseCapytorioStarterTutorialByInput();
      AudioService.playCapytorioPlace('belt', true);
      this.host.markCapytorioDirty();
      this.host.emitTelemetry();
      return { ok: true, message: 'Built belt construction ghost' };
    }

    // Paste mode: lock transparent blueprint ghost at tapped tile so user can rotate/flip or tap Place
    if (this.host.capytorioEngine.clipboardToolState === 'paste') {
      this.host.capytorioEngine.setBlueprintAnchor(gx, gz);
      AudioService.playCapytorioUiClick('tool');
      this.host.emitCapytorioSnapshot();
      return {
        ok: true,
        inspected: true,
        message: `Blueprint positioned at (${gx}, ${gz}) — click Place or press Enter`,
      };
    }

    // Deconstruct mode single-tap: deconstruct building / chop tree / collect ground items on tapped tile
    if (this.host.capytorioEngine.clipboardToolState === 'select_deconstruct') {
      const res = this.host.capytorioEngine.deconstructAtTile(gx, gz);
      if (res.totalCount > 0) {
        this.host.pauseCapytorioStarterTutorialByInput();
        if (res.demolishedBuildings > 0) AudioService.playCapytorioDemolish();
        else if (res.choppedTrees > 0) AudioService.playCapytorioMine('tree');
        else AudioService.playCapytorioPickup();
        this.host.markCapytorioDirty();
        this.host.emitTelemetry();
        const parts: string[] = [];
        if (res.demolishedBuildings > 0) parts.push(`${res.demolishedBuildings} building`);
        if (res.choppedTrees > 0) parts.push(`${res.choppedTrees} tree`);
        if (res.collectedGroundItems > 0) {
          parts.push(`${res.collectedGroundItems} ground item${res.collectedGroundItems === 1 ? '' : 's'}`);
        }
        return { ok: true, message: `Deconstructed ${parts.join(', ')}` };
      }
      return {
        ok: false,
        message: 'Drag Box/Lasso or click matching buildings, trees, or ground items to deconstruct',
      };
    }

    // Select Copy / Cut single-tap: capture the single building under cursor
    if (
      this.host.capytorioEngine.clipboardToolState === 'select_copy' ||
      this.host.capytorioEngine.clipboardToolState === 'select_cut'
    ) {
      const mode: 'copy' | 'cut' =
        this.host.capytorioEngine.clipboardToolState === 'select_cut' ? 'cut' : 'copy';
      const tapMachine = this.host.capytorioEngine.getMachineAt(gx, gz);
      if (tapMachine) {
        const res = this.host.capytorioEngine.captureBlueprint([tapMachine], mode);
        if (res.count > 0) {
          AudioService.playCapytorioBlueprint(mode, res.count);
          this.host.markCapytorioDirty();
          if (mode === 'cut') {
            this.host.emitTelemetry();
          }
          return {
            ok: true,
            message:
              mode === 'cut'
                ? 'Cut 1 building — saved to Blueprints · [R] Rotate · [H/V] Flip'
                : 'Copied 1 building — saved to Blueprints · [R] Rotate · [H/V] Flip',
          };
        }
      }
      return {
        ok: false,
        message: 'Drag around buildings or tap a building to select',
      };
    }

    const tool = this.host.capytorioEngine.selectedTool;
    const existing = this.host.capytorioEngine.getMachineAt(gx, gz);
    const alreadyInspectingMachine = Boolean(
      existing &&
        this.host.capytorioEngine.inspectedTile !== null &&
        this.host.capytorioEngine.inspectedTile.gx === existing.gx &&
        this.host.capytorioEngine.inspectedTile.gz === existing.gz
    );
    const alreadyInspectingPad = Boolean(
      this.host.capytorioEngine.inspectedTile !== null &&
        this.host.capytorioEngine.inspectedTile.gx === 0 &&
        this.host.capytorioEngine.inspectedTile.gz === 0
    );

    if (tool === 'demolish') {
      const removed = this.host.capytorioEngine.demolishAt(gx, gz);
      if (removed) {
        this.host.pauseCapytorioStarterTutorialByInput();
        AudioService.playCapytorioDemolish();
        this.host.markCapytorioDirty();
        return {
          ok: true,
          message: `Refunded ${this.host.capytorioRuntime.CAPYTORIO_MACHINE_SPECS[removed].name}`,
        };
      }
      this.host.capytorioEngine.inspectTileAt(gx, gz);
      this.host.emitCapytorioSnapshot();
      return { ok: false, message: 'Nothing to demolish at cursor', inspected: true };
    }

    const goHereTrainId = this.host.capytorioEngine.goHerePickTrainId;
    if (goHereTrainId !== null) {
      const ok = this.addTemporaryRailStop(goHereTrainId, gx, gz, 5);
      if (ok) {
        this.host.capytorioEngine.goHerePickTrainId = null;
        this.host.emitCapytorioSnapshot();
        return {
          ok: true,
          message: `Sent Train #${goHereTrainId} to temporary stop (${gx}, ${gz}) for 5s`,
        };
      }
      return {
        ok: false,
        message: 'Tap or Ctrl+Click directly on a reachable rail track',
      };
    }

    if (tool === 'none') {
      this.commandHeroPathToNdc(ndcX, ndcY);
      return { ok: true };
    }

    if (isInspectHandMode) {
      // Tapping a Train or Vehicle ALWAYS inspects it (NEVER auto-boards vehicles!)
      const tileLx = gx * CAPYTORIO_TILE_SIZE;
      const tileLz = gz * CAPYTORIO_TILE_SIZE;
      const hitTrain = this.host.capytorioEngine.railNetwork?.findTrainAt(tileLx, tileLz, 4.0) ?? null;
      if (hitTrain) {
        const info = this.host.capytorioEngine.inspectTileAt(gx, gz);
        AudioService.playCapytorioUiClick('tool');
        this.host.emitCapytorioSnapshot();
        return {
          ok: true,
          inspected: true,
          openInspectorModal: true,
          message: `Inspecting ${info.title}`,
        };
      }
      const hitVehicle = this.host.capytorioEngine.vehicleSystem?.getVehicleAt(tileLx, tileLz, 3.5) ?? null;
      if (hitVehicle) {
        const info = this.host.capytorioEngine.inspectTileAt(gx, gz);
        AudioService.playCapytorioUiClick('tool');
        this.host.emitCapytorioSnapshot();
        return {
          ok: true,
          inspected: true,
          message: `Inspecting ${info.title} — press Drive or [Enter] nearby to board`,
        };
      }
      const dogSys = this.host.capytorioEngine.sausageDogSystem;
      const heroOnFoot = !this.host.capytorioEngine.vehicleSystem?.getEmbarkedVehicle();
      if (dogSys && heroOnFoot) {
        _pointerNdc.set(ndcX, ndcY);
        _raycaster.setFromCamera(_pointerNdc, this.host.camera);
        if (_raycaster.ray.intersectPlane(_capyGroundPlane, _capyGroundHit)) {
          const clickLx = _capyGroundHit.x - CAPYTORIO_WORLD_ORIGIN_X;
          const clickLz = _capyGroundHit.z - CAPYTORIO_WORLD_ORIGIN_Z;
          const clickedDog = dogSys.getNearestDogForBoop(clickLx, clickLz, 1.35);
          if (clickedDog) {
            this.host.capytorioEngine.setHeroRuntimeState(
              this.host.heroLocalPos.x,
              this.host.heroLocalPos.z
            );
            const boopRes = this.host.capytorioEngine.boopShooSausageDog(clickedDog.dogId);
            if (boopRes && boopRes.booped) {
              AudioService.playDogBoopShoo(Math.max(1, boopRes.poppedItems.length));
              this.host.markCapytorioDirty();
              return {
                ok: true,
                inspected: true,
                message:
                  boopRes.poppedItems.length > 0
                    ? `Booped Sausage Dog — recovered ${boopRes.poppedItems.length} item${boopRes.poppedItems.length === 1 ? '' : 's'}!`
                    : 'Booped Sausage Dog — scampering back to kennel!',
              };
            }
            return {
              ok: false,
              inspected: true,
              message: 'Move closer to Boop / Shoo that Sausage Dog (within 3.8 tiles)',
            };
          }
        }
      }
      if (existing) {
        if (this.host.capytorioEngine.inspectPipetteMode) {
          const pipetteToolId =
            existing.variantItemId ??
            this.host.capytorioRuntime.CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[existing.type];
          const stockCount = this.host.capytorioEngine.getPocketItemCount(
            pipetteToolId as CapytorioItemId
          );
          if (this.host.capytorioEngine.freeBuildMode || stockCount > 0) {
            const pick = this.host.capytorioEngine.pipetteAt(gx, gz);
            if (pick.picked) {
              const spec = this.host.capytorioRuntime.resolveCapytorioPlaceableSpec(pick.tool);
              const label = spec?.name ?? pick.tool;
              AudioService.playCapytorioUiClick('pipette');
              this.host.emitCapytorioSnapshot();
              return {
                ok: true,
                inspected: true,
                message:
                  this.host.capytorioEngine.freeBuildMode && stockCount === 0
                    ? `Pipetted ${label} (Free Build)`
                    : `Pipetted ${label} (×${stockCount})`,
              };
            }
          }
        }
        const info = this.host.capytorioEngine.inspectTileAt(gx, gz);
        AudioService.playCapytorioUiClick('tool');
        this.host.emitCapytorioSnapshot();
        return {
          ok: true,
          inspected: true,
          openInspectorModal: alreadyInspectingMachine,
          message: `Inspecting ${info.title}`,
        };
      }
      if (
        this.host.capytorioEngine.inspectPipetteMode &&
        this.host.capytorioEngine.railNetwork &&
        (this.host.capytorioEngine.railNetwork.getSegmentAt(gx, gz, false) !== null ||
          this.host.capytorioEngine.railNetwork.getSegmentAt(gx, gz, true) !== null ||
          this.host.capytorioEngine.railNetwork.hasGhostRailAt(gx, gz))
      ) {
        const railStock = this.host.capytorioEngine.getPocketItemCount('rail');
        if (this.host.capytorioEngine.freeBuildMode || railStock > 0) {
          const pick = this.host.capytorioEngine.pipetteAt(gx, gz);
          if (pick.picked) {
            AudioService.playCapytorioUiClick('pipette');
            this.host.emitCapytorioSnapshot();
            return {
              ok: true,
              inspected: true,
              message:
                this.host.capytorioEngine.freeBuildMode && railStock === 0
                  ? 'Pipetted Rail (Free Build)'
                  : `Pipetted Rail (×${railStock})`,
            };
          }
        }
      }
      if (
        this.host.capytorioEngine.isLandingPadTile(gx, gz) ||
        (Math.abs(gx) <= 1 && Math.abs(gz) <= 1)
      ) {
        const info = this.host.capytorioEngine.inspectTileAt(0, 0);
        AudioService.playCapytorioUiClick('tool');
        this.host.emitCapytorioSnapshot();
        return {
          ok: true,
          inspected: true,
          openInspectorModal: alreadyInspectingPad,
          message: `Inspecting ${info.title}`,
        };
      }
      const alreadyInspectingThisTile =
        this.host.capytorioEngine.inspectedTile !== null &&
        this.host.capytorioEngine.inspectedTile.gx === gx &&
        this.host.capytorioEngine.inspectedTile.gz === gz;

      // Pure Inspect tool (and active interactive tutorials) always inspect without mining or pausing
      if (activeTool === 'inspect' || this.isTutorialInteractiveActive()) {
        const info = this.host.capytorioEngine.inspectTileAt(gx, gz);
        AudioService.playCapytorioUiClick('tool');
        this.host.emitCapytorioSnapshot();
        return {
          ok: true,
          inspected: true,
          message: `Inspecting ${info.title}`,
        };
      }

      // Trees: first tap inspects so players can inspect flora without accidentally destroying it;
      // second tap on the already-inspected tree (or pressing [E] / Chop button) harvests it.
      if (this.host.capytorioEngine.hasTreeAt(gx, gz) && !alreadyInspectingThisTile) {
        const info = this.host.capytorioEngine.inspectTileAt(gx, gz);
        AudioService.playCapytorioUiClick('tool');
        this.host.emitCapytorioSnapshot();
        return {
          ok: true,
          inspected: true,
          message: `Inspecting ${info.title}`,
        };
      }

      const mined = this.host.capytorioEngine.handMineAt(
        gx,
        gz,
        2,
        this.host.heroLocalPos.x,
        this.host.heroLocalPos.z
      );
      if (mined) {
        this.host.pauseCapytorioStarterTutorialByInput();
        const meta = this.host.capytorioRuntime.getCapytorioItemMeta(mined);
        const amt = mined === 'wood' ? 3 : 2;
        AudioService.playCapytorioMine(mined === 'wood' ? 'tree' : 'ore');
        this.host.vfxEngine?.emitBurst(
          capytorioGridToWorldX(gx),
          0.4,
          capytorioGridToWorldZ(gz),
          'citrus_burst',
          5,
          meta.colorHex
        );
        this.host.capytorioEngine.inspectTileAt(gx, gz);
        this.host.markCapytorioDirty();
        return {
          ok: true,
          inspected: true,
          message:
            mined === 'wood'
              ? `Chopped tree (+${amt} ${meta.name}) — rolling log dropping Fresh oranges!`
              : `Mined +${amt} ${meta.name}`,
        };
      }

      const info = this.host.capytorioEngine.inspectTileAt(gx, gz);
      this.host.emitCapytorioSnapshot();
      return {
        ok: true,
        inspected: true,
        message: `Inspecting ${info.title}`,
      };
    }

    // Capytron Remote: tap ground to queue autonomous Capytron waypoint
    if (tool === 'capytron_remote') {
      const vs = this.host.capytorioEngine.vehicleSystem;
      if (vs) {
        const inspectedV =
          this.host.capytorioEngine.inspectedVehicleId !== null
            ? vs.getVehicleById(this.host.capytorioEngine.inspectedVehicleId)
            : this.host.capytorioEngine.inspectedTile
              ? vs.getVehicleAt(
                  this.host.capytorioEngine.inspectedTile.gx * CAPYTORIO_TILE_SIZE,
                  this.host.capytorioEngine.inspectedTile.gz * CAPYTORIO_TILE_SIZE,
                  4.0
                )
              : null;
        let spider =
          inspectedV && inspectedV.kind === 'capytron'
            ? inspectedV
            : vs.getEmbarkedVehicle()?.kind === 'capytron'
              ? vs.getEmbarkedVehicle()
              : null;
        if (!spider) {
          const allV = vs.getAllVehicles();
          for (let i = 0; i < allV.length; i++) {
            if (allV[i].kind === 'capytron') {
              spider = allV[i];
              break;
            }
          }
        }
        if (spider) {
          vs.addCapytronWaypoint(spider.id, gx * CAPYTORIO_TILE_SIZE, gz * CAPYTORIO_TILE_SIZE);
          AudioService.playCapytorioUiClick('pipette');
          this.host.markCapytorioDirty();
          return {
            ok: true,
            message: `Capytron waypoint queued at (${gx}, ${gz})`,
          };
        }
      }
      return { ok: false, message: 'Place a Capytron first to send Remote waypoints' };
    }

    // Artillery Targeting Remote: tap any tile to request non-lethal Artillery Turret / Wagon fire
    if (tool === 'artillery_targeting_remote') {
      const res = this.host.capytorioEngine.fireArtilleryAtTile(gx, gz);
      if (res) {
        AudioService.playCapytorioUiClick('tool');
        this.host.markCapytorioDirty();
        return {
          ok: true,
          message: `Artillery strike targeted at (${gx}, ${gz}) · ${res.dogsAffected} Sausage Dog${res.dogsAffected === 1 ? '' : 's'} calmed`,
        };
      }
      return {
        ok: false,
        message: 'No loaded Artillery Turret or Wagon in range',
      };
    }

    // Discharge Defense Remote: tap anywhere to trigger 8m radial electric boop pulse around hero
    if (tool === 'discharge_defense_remote') {
      const res = this.host.capytorioEngine.triggerDischargeDefensePulse();
      if (res.ok) {
        AudioService.playCapytorioUiClick('tool');
        this.host.markCapytorioDirty();
        return {
          ok: true,
          message: `Discharge pulse fired · ${res.dogsAffected} Sausage Dog${res.dogsAffected === 1 ? '' : 's'} shooed`,
        };
      }
      return {
        ok: false,
        message: res.reason ?? 'Install Discharge defense in armor or vehicle grid first',
      };
    }

    // Tactical Capsules & Escort Drones: tap any tile to throw non-lethal capsule
    if (
      tool === 'grenade' ||
      tool === 'cluster_grenade' ||
      tool === 'poison_capsule' ||
      tool === 'slowdown_capsule' ||
      tool === 'defender_bee_capsule' ||
      tool === 'distractor_bee_capsule' ||
      tool === 'destroyer_bee_capsule'
    ) {
      const targetLx = gx * CAPYTORIO_TILE_SIZE;
      const targetLz = gz * CAPYTORIO_TILE_SIZE;
      this.host.capytorioEngine.setHeroRuntimeState(this.host.heroLocalPos.x, this.host.heroLocalPos.z);
      const res = this.host.capytorioEngine.throwCombatCapsule(tool, targetLx, targetLz);
      if (res.ok) {
        AudioService.playCapytorioUiClick('tool');
        this.host.markCapytorioDirty();
      }
      return res;
    }

    // Equip handheld weapon directly into active Hero Weapon slot when clicked as a tool
    if (
      tool === 'pistol' ||
      tool === 'submachine_gun' ||
      tool === 'shotgun' ||
      tool === 'combat_shotgun' ||
      tool === 'flamethrower' ||
      tool === 'rocket_launcher' ||
      tool === 'teslagun' ||
      tool === 'railgun'
    ) {
      const eng = this.host.capytorioEngine;
      const slots = eng.heroWeaponLoadout.slots;
      const alreadyEquipped =
        slots[0].weaponId === tool || slots[1].weaponId === tool || slots[2].weaponId === tool;
      if (
        !eng.freeBuildMode &&
        tool !== 'pistol' &&
        eng.getPocketItemCount(tool) < 1 &&
        !alreadyEquipped
      ) {
        return {
          ok: false,
          message: `Craft ${tool.replace(/_/g, ' ')} first`,
        };
      }
      eng.setHeroRuntimeState(this.host.heroLocalPos.x, this.host.heroLocalPos.z);
      const activeIdx = eng.heroWeaponLoadout.activeSlotIndex;
      eng.setHeroWeaponSlot(activeIdx, tool);
      const res = eng.fireHeroActiveWeapon(gx * CAPYTORIO_TILE_SIZE, gz * CAPYTORIO_TILE_SIZE);
      AudioService.playCapytorioUiClick('tool');
      this.host.markCapytorioDirty();
      return {
        ok: true,
        message: res.fired
          ? `Equipped & fired ${tool.replace(/_/g, ' ')}`
          : `Equipped ${tool.replace(/_/g, ' ')} in Weapon Slot ${activeIdx + 1}`,
      };
    }

    // Blueprint-Style Ghost Rail Planner: position, lock, rotate, and confirm via toolbar button
    if (tool === 'rail' && this.host.capytorioEngine.railNetwork && this.host.capytorioEngine.railPlanner) {
      const eng = this.host.capytorioEngine;
      const rn = eng.railNetwork!;
      const elevated = eng.railElevatedLayer && eng.isElevatedRailsUnlocked();

      // Clicking an open green build arrow anchors the curved path planner at that rail port
      if (!this.railPlannerAnchor) {
        const arrow = rn.findNearestBuildArrowPort(gx, gz, elevated, 3.2);
        if (arrow) {
          eng.railGhostLocked = false;
          eng.railGhostLockedTarget = null;
          this.lockedRailGhostOrigin = null;
          this.setRailPlannerAnchor({
            gx: arrow.gx,
            gz: arrow.gz,
            dir16: arrow.dir16,
            elevated: arrow.elevated,
          });
          eng.railDir16 = arrow.dir16;
          eng.railElevatedLayer = arrow.elevated;
          this.refreshRailPlannerPreview(gx, gz);
          AudioService.playCapytorioUiClick('pipette');
          this.host.emitCapytorioSnapshot();
          return {
            ok: true,
            inspected: true,
            message:
              'Rail Planner anchored — click or drag target to position ghost rail ([R] Rotate, Build Rail [Enter])',
          };
        }
      }

      // Lock ghost rail (either anchored curved path to tapped tile, or single piece at tapped tile)
      if (this.railPlannerAnchor) {
        this.lockedRailGhostOrigin = {
          mode: 'anchored',
          startGx: this.railPlannerAnchor.gx,
          startGz: this.railPlannerAnchor.gz,
          endGx: gx,
          endGz: gz,
          forceGhost: this.railGhostModeEnabled,
          anchoredDir16: this.railPlannerAnchor.dir16,
          anchoredElevated: this.railPlannerAnchor.elevated,
        };
      } else {
        this.lockedRailGhostOrigin = {
          mode: 'single',
          startGx: gx,
          startGz: gz,
          endGx: gx,
          endGz: gz,
          forceGhost: this.railGhostModeEnabled,
        };
      }
      eng.railGhostLocked = true;
      eng.railGhostLockedTarget = { gx, gz };
      this.refreshLockedRailGhostPreview();
      AudioService.playCapytorioUiClick('pipette');
      this.host.emitCapytorioSnapshot();
      const previewCount = eng.activeRailPlannerPreview?.pieces.length ?? 1;
      return {
        ok: true,
        inspected: true,
        message:
          eng.activeRailPlannerPreview && !eng.activeRailPlannerPreview.valid
            ? eng.activeRailPlannerPreview.reason ?? 'Blocked rail position — click elsewhere or [R] Rotate'
            : `Ghost rail positioned (${previewCount} piece${previewCount === 1 ? '' : 's'}) — [R] Rotate · Click Build Rail [Enter]`,
      };
    }

    const tileOverlayKind = normalizeCapytorioTileOverlayKind(tool);
    if (tileOverlayKind !== null || tool === 'cliff_explosives') {
      const res = this.host.capytorioEngine.placeMachine(
        tool,
        gx,
        gz,
        this.host.capytorioEngine.selectedDir
      );
      if (res.ok) {
        this.host.pauseCapytorioStarterTutorialByInput();
        AudioService.playCapytorioPlace(tool, false);
        this.host.vfxEngine?.emitBurst(
          capytorioGridToWorldX(gx),
          0.5,
          capytorioGridToWorldZ(gz),
          'citrus_burst',
          tool === 'cliff_explosives' ? 12 : 4,
          tool === 'cliff_explosives' ? 0xf97316 : 0x94a3b8
        );
        this.host.markCapytorioDirty();
        this.host.emitTelemetry();
        return {
          ok: true,
          message:
            res.reason ??
            (tool === 'cliff_explosives'
              ? `Cleared cliff at (${gx}, ${gz})`
              : `Placed ${tool.replace(/_/g, ' ')} at (${gx}, ${gz})`),
        };
      }
      AudioService.playCapytorioUiClick('tool');
      this.host.emitCapytorioSnapshot();
      return {
        ok: false,
        message: res.reason ?? `Cannot use ${tool.replace(/_/g, ' ')} here`,
      };
    }

    const resolvedTool = this.host.capytorioRuntime.resolveCapytorioPlaceableSpec(tool);
    if (!resolvedTool && tool !== 'mine' && tool !== 'demolish') {
      // Holding a non-placeable quickbar item (e.g. uranium_fuel_cell, nuclear_fuel, coal, plate)
      if (existing) {
        const itemId = tool as CapytorioItemId;
        const meta = this.host.capytorioRuntime.getCapytorioItemMeta(itemId);
        let moved = 0;
        if (existing.type === 'chest' && existing.variantItemId !== 'beeport') {
          moved = this.host.capytorioEngine.depositPocketItemToChest(
            existing.gx,
            existing.gz,
            itemId
          );
        } else if (existing.variantItemId === 'nuclear_reactor' && itemId === 'uranium_fuel_cell') {
          moved = this.host.capytorioEngine.insertPocketFuelToGenerator(existing.gx, existing.gz, 5);
        } else {
          moved = this.host.capytorioEngine.insertPocketInputsForMachine(
            existing.gx,
            existing.gz,
            5,
            itemId
          );
        }
        const info = this.host.capytorioEngine.inspectTileAt(gx, gz);
        if (moved > 0) {
          AudioService.playCapytorioUiClick('tool');
          this.host.markCapytorioDirty();
          this.host.emitTelemetry();
          return {
            ok: true,
            inspected: true,
            message: `Inserted +${moved} ${meta.name} into ${info.title}`,
          };
        }
        AudioService.playCapytorioUiClick('tool');
        this.host.emitCapytorioSnapshot();
        return {
          ok: true,
          inspected: true,
          openInspectorModal: alreadyInspectingMachine,
          message: `Inspecting ${info.title}`,
        };
      }
      const info = this.host.capytorioEngine.inspectTileAt(gx, gz);
      this.host.emitCapytorioSnapshot();
      return {
        ok: true,
        inspected: true,
        message: `Inspecting ${info.title}`,
      };
    }
    const isSplitterReplacingBelt =
      resolvedTool?.baseType === 'splitter' && existing?.type === 'belt';
    const isTunnelReplacingBelt =
      resolvedTool?.baseType === 'tunnel' && existing?.type === 'belt';
    const isChestReplacingChest = Boolean(
      existing && this.host.capytorioEngine.canFastReplaceChestAt(existing.gx, existing.gz, tool)
    );
    const isUndergroundPipeReplacingPipe =
      tool === 'pipe_to_ground' && existing?.variantItemId === 'pipe';
    if (
      existing &&
      !isSplitterReplacingBelt &&
      !isTunnelReplacingBelt &&
      !isChestReplacingChest &&
      !isUndergroundPipeReplacingPipe
    ) {
      const existingToolId = existing.variantItemId ?? existing.type;
      if (existingToolId !== tool) {
        const info = this.host.capytorioEngine.inspectTileAt(gx, gz);
        AudioService.playCapytorioUiClick('tool');
        this.host.emitCapytorioSnapshot();
        return {
          ok: true,
          inspected: true,
          openInspectorModal: alreadyInspectingMachine,
          message: `Inspecting ${info.title}`,
        };
      }
    }

    const smartPreview = this.host.capytorioEngine.resolveSmartPlacementPreview(tool, gx, gz);
    const rotatingExisting = Boolean(
      existing &&
        !isSplitterReplacingBelt &&
        !isTunnelReplacingBelt &&
        !isChestReplacingChest &&
        !isUndergroundPipeReplacingPipe
    );
    const placeDir = rotatingExisting ? this.host.capytorioEngine.selectedDir : smartPreview.dir;
    const isFreshPlacement =
      !rotatingExisting && !isChestReplacingChest && !isUndergroundPipeReplacingPipe;
    const res = isFreshPlacement
      ? this.host.capytorioEngine.enqueuePlayerBioBuild(
          tool,
          smartPreview.anchorGx,
          smartPreview.anchorGz,
          placeDir
        )
      : this.host.capytorioEngine.placeMachine(
          tool,
          existing!.gx,
          existing!.gz,
          placeDir
        );
    if (res.ok) {
      this.host.pauseCapytorioStarterTutorialByInput();
      if (!rotatingExisting && res.machine) {
        this.host.capytorioEngine.selectedDir = res.machine.dir;
        this.host.capytorioEngine.manualDirLockTileKey = null;
      } else if (rotatingExisting && res.machine) {
        this.host.capytorioEngine.selectedDir = res.machine.dir;
      }
      // Factorio convenience: after clicking to place an unpaired underground pipe entry,
      // automatically flip the cursor direction 180 degrees so the exit is already oriented to pair.
      if (
        !rotatingExisting &&
        tool === 'pipe_to_ground' &&
        res.machine &&
        !this.host.capytorioEngine.fluidNetwork.getUndergroundLinkForMachine(res.machine.id)
      ) {
        this.host.capytorioEngine.selectedDir = ((res.machine.dir + 2) & 3) as 0 | 1 | 2 | 3;
      }
      if (rotatingExisting) {
        AudioService.playCapytorioRotate();
      } else {
        this.playCapytorioPlaceOrBioChime(tool, resolvedTool?.baseType ?? tool, false);
      }
      this.host.vfxEngine?.emitBurst(
        capytorioGridToWorldX(gx),
        0.5,
        capytorioGridToWorldZ(gz),
        'citrus_burst',
        5,
        resolvedTool?.tintHex ?? 0xfacc15
      );
      this.host.markCapytorioDirty();
      this.host.emitTelemetry();
      return {
        ok: true,
        message: rotatingExisting
          ? `Rotated ${resolvedTool?.shortName ?? tool}`
          : isChestReplacingChest || isUndergroundPipeReplacingPipe || isTunnelReplacingBelt
            ? `Replaced with ${resolvedTool?.name ?? tool}`
            : `Placed ${resolvedTool?.name ?? tool}`,
      };
    }
    this.host.capytorioEngine.inspectTileAt(gx, gz);
    this.host.emitCapytorioSnapshot();
    if (res.reason) {
      AudioService.playCapytorioError();
    }
    return { ok: false, inspected: true, message: res.reason };
  }

  public hasCapytorioDemolishableAtNdc(ndcX: number, ndcY: number): boolean {
    if (
      !this.host.capytorioEngine ||
      this.host.currentMode !== 'capytorio' ||
      this.host.cosmicStage !== 'playing'
    ) {
      return false;
    }
    const hit = this.host.raycastCapytorioGridFloat(ndcX, ndcY);
    if (!hit) return false;
    return this.host.capytorioEngine.hasDemolishableAt(hit.gx, hit.gz);
  }

  public handleCapytorioSecondaryClick(ndcX: number, ndcY: number): boolean {
    if (!this.host.capytorioEngine || this.host.currentMode !== 'capytorio' || this.host.cosmicStage !== 'playing') {
      return false;
    }
    if (this.host.isSimLabSandboxActive?.() && !this.host.isSimLabTinkerEnabled?.()) {
      return false;
    }
    this.host.updateCapytorioHoverFromNdc(ndcX, ndcY);
    const removed = this.host.capytorioEngine.demolishAt(
      this.host.capytorioEngine.hoveredGx,
      this.host.capytorioEngine.hoveredGz
    );
    if (removed) {
      this.host.pauseCapytorioStarterTutorialByInput();
      AudioService.playCapytorioDemolish();
      this.host.markCapytorioDirty();
      this.host.emitTelemetry();
      return true;
    }
    return false;
  }

  public setCapytorioTool(tool: string, promoteToRecent: boolean = false): void {
    if (!this.host.capytorioEngine) return;
    if (
      tool === 'rail' ||
      tool === 'rail_ramp' ||
      tool === 'rail_support' ||
      tool === 'rail_signal' ||
      tool === 'rail_chain_signal' ||
      tool === 'train_stop' ||
      tool === 'locomotive' ||
      tool === 'cargo_wagon' ||
      tool === 'fluid_wagon' ||
      tool === 'artillery_wagon' ||
      tool === 'car' ||
      tool === 'tank' ||
      tool === 'capytron'
    ) {
      if (this.host.capytorioRuntime?.isRailsTierLoaded?.() === false) {
        void this.ensureRailsTierAttachedAsync();
      }
    } else if (
      tool === 'rocket_silo' ||
      tool === 'cargo_landing_pad' ||
      tool === 'space_platform_foundation' ||
      tool === 'asteroid_collector' ||
      tool === 'crusher' ||
      tool === 'thruster'
    ) {
      if (this.host.capytorioRuntime?.isSpaceTierLoaded?.() === false) {
        void this.ensureSpaceTierAttachedAsync();
      }
    }
    if (this.isTutorialInteractiveActive() && tool !== 'inspect' && tool !== 'none') {
      this.ensureTutorialInspectToolActive();
      AudioService.playCapytorioUiClick('tool');
      this.host.callbacks.onModeNotification?.(
        'Inspect / Move mode stays active during tutorial · Pause or Take Over to build'
      );
      return;
    }
    if (tool !== 'rail') {
      this.setRailPlannerAnchor(null);
      this.lockedRailGhostOrigin = null;
      this.host.capytorioEngine.railGhostLocked = false;
      this.host.capytorioEngine.railGhostLockedTarget = null;
      this.host.capytorioEngine.activeRailPlannerPreview = null;
    }
    this.host.capytorioEngine.clipboardToolState = 'off';
    this.host.capytorioEngine.clearBlueprintAnchor();
    this.host.capytorioEngine.previewSelectedKeys.clear();
    this.host.capytorioEngine.previewSelectedExtraTiles.clear();
    this.host.capytorioEngine.manualDirLockTileKey = null;
    this.host.capytorioEngine.equipPlaceableTool(tool, promoteToRecent);
    AudioService.playCapytorioUiClick('tool');
    this.host.emitCapytorioSnapshot();
  }

  public rotateCapytorioDirection(ccw: boolean = false): CapytorioDirection {
    if (!this.host.capytorioEngine) return 0;
    const engine = this.host.capytorioEngine;
    if (
      engine.clipboardToolState === 'paste' &&
      engine.clipboard &&
      engine.clipboard.entries.length > 0
    ) {
      engine.rotateBlueprint90(ccw);
      AudioService.playCapytorioRotate();
      this.host.emitCapytorioSnapshot();
      return engine.selectedDir;
    }
    if (engine.clipboardToolState !== 'off') {
      return engine.selectedDir;
    }
    const tool = engine.selectedTool;
    if (
      tool === 'rail' ||
      tool === 'rail_signal' ||
      tool === 'rail_chain_signal' ||
      tool === 'rail_ramp'
    ) {
      const delta16 = tool === 'rail_ramp' ? (ccw ? 12 : 4) : ccw ? 15 : 1;
      engine.railDir16 = (engine.railDir16 + delta16) & 15;
      engine.selectedDir = (Math.floor(engine.railDir16 / 4) & 3) as CapytorioDirection;
      if (tool === 'rail' && engine.railGhostLocked && this.lockedRailGhostOrigin) {
        this.refreshLockedRailGhostPreview();
      } else if (tool === 'rail' && this.activeSmartRailDragOrigin) {
        this.activeSmartRailDragOrigin.targetDir16 = engine.railDir16;
        this.refreshSmartRailDragPreview();
      } else if (tool === 'rail' && this.railPlannerAnchor) {
        this.refreshRailPlannerPreview(engine.hoveredGx, engine.hoveredGz);
      }
      AudioService.playCapytorioRotate();
      this.host.emitCapytorioSnapshot();
      return engine.selectedDir;
    }
    if (tool === 'flamethrower_turret') {
      const delta8 = ccw ? 7 : 1;
      engine.selectedTurretDir8 = ((engine.selectedTurretDir8 + delta8) & 7) as 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
      engine.selectedDir = (Math.floor(engine.selectedTurretDir8 / 2) & 3) as CapytorioDirection;
      engine.railDir16 = (engine.selectedDir & 3) * 4;
      AudioService.playCapytorioRotate();
      this.host.markCapytorioDirty();
      return engine.selectedDir;
    }
    const holdingPlaceable =
      tool !== 'none' &&
      tool !== 'mine' &&
      tool !== 'inspect' &&
      tool !== 'demolish' &&
      Boolean(this.host.capytorioRuntime?.resolveCapytorioPlaceableSpec(tool));
    if (holdingPlaceable) {
      const displayedDir = engine.resolveSmartPlacementPreview(
        tool,
        engine.hoveredGx,
        engine.hoveredGz
      ).dir;
      const step = ccw ? 3 : 1;
      const nextDir = ((displayedDir + step) & 3) as CapytorioDirection;
      engine.selectedDir = nextDir;
      engine.railDir16 = (nextDir & 3) * 4;
      engine.manualDirLockTileKey = `${engine.hoveredGx},${engine.hoveredGz}`;
      AudioService.playCapytorioRotate();
      this.host.markCapytorioDirty();
      return nextDir;
    }
    const selectedMachine = engine.inspectedKey
      ? engine.machines.get(engine.inspectedKey) ?? null
      : null;
    if (selectedMachine) {
      const rotatedDir = engine.rotateMachineAt(
        selectedMachine.gx,
        selectedMachine.gz,
        ccw
      );
      if (rotatedDir !== null) {
        engine.selectedDir = rotatedDir;
        if (
          selectedMachine.variantItemId === 'flamethrower_turret' &&
          typeof selectedMachine.turretDir8 === 'number'
        ) {
          engine.selectedTurretDir8 = selectedMachine.turretDir8;
        }
        AudioService.playCapytorioRotate();
        this.host.markCapytorioDirty();
        return rotatedDir;
      }
    }
    const step = ccw ? 3 : 1;
    const nextDir = ((engine.selectedDir + step) & 3) as CapytorioDirection;
    engine.selectedDir = nextDir;
    engine.railDir16 = (nextDir & 3) * 4;
    const hoveredRot = engine.rotateMachineAt(engine.hoveredGx, engine.hoveredGz, ccw);
    if (hoveredRot !== null) {
      const hm = engine.getMachineAt(engine.hoveredGx, engine.hoveredGz);
      if (hm?.variantItemId === 'flamethrower_turret' && typeof hm.turretDir8 === 'number') {
        engine.selectedTurretDir8 = hm.turretDir8;
      }
    }
    AudioService.playCapytorioRotate();
    this.host.markCapytorioDirty();
    return nextDir;
  }

  public rotateCapytorioMachineAt(
    gx: number,
    gz: number,
    ccw: boolean = false
  ): CapytorioDirection | null {
    if (!this.host.capytorioEngine) return null;
    const nextDir = this.host.capytorioEngine.rotateMachineAt(gx, gz, ccw);
    if (nextDir !== null) {
      const m = this.host.capytorioEngine.getMachineAt(gx, gz);
      if (m && m.type === 'belt') {
        this.host.capytorioEngine.selectedDir = nextDir;
      } else if (m?.variantItemId === 'flamethrower_turret' && typeof m.turretDir8 === 'number') {
        this.host.capytorioEngine.selectedTurretDir8 = m.turretDir8;
      }
      AudioService.playCapytorioRotate();
      this.host.markCapytorioDirty();
    }
    return nextDir;
  }

  public flipCapytorioBuilding(axis: 'horizontal' | 'vertical' = 'horizontal'): {
    ok: boolean;
    flipped: boolean;
    target: 'blueprint' | 'machine' | 'cursor';
    axis: 'horizontal' | 'vertical';
    label?: string;
    reason?: string;
    mixingWarning?: boolean;
  } | null {
    const engine = this.host.capytorioEngine;
    if (!engine) return null;
    if (
      engine.clipboardToolState === 'paste' &&
      engine.clipboard &&
      engine.clipboard.entries.length > 0
    ) {
      const ok =
        axis === 'vertical'
          ? engine.flipBlueprintVertical()
          : engine.flipBlueprintHorizontal();
      if (ok) {
        AudioService.playCapytorioBlueprint('flip');
        this.host.emitCapytorioSnapshot();
        return { ok: true, flipped: true, target: 'blueprint', axis, label: 'Blueprint' };
      }
      return null;
    }
    if (engine.clipboardToolState !== 'off') {
      return null;
    }
    const tool = engine.selectedTool;
    const holdingPlaceable =
      tool !== 'none' &&
      tool !== 'mine' &&
      tool !== 'inspect' &&
      tool !== 'demolish' &&
      Boolean(this.host.capytorioRuntime?.resolveCapytorioPlaceableSpec(tool));
    if (holdingPlaceable) {
      const resolved = this.host.capytorioRuntime?.resolveCapytorioPlaceableSpec(tool);
      const label = resolved?.shortName ?? tool;
      const res = engine.flipSelectedCursor(axis);
      if (res.ok) {
        AudioService.playCapytorioRotate();
        this.host.markCapytorioDirty();
        return {
          ok: true,
          flipped: res.flipped,
          target: 'cursor',
          axis,
          label,
        };
      }
      AudioService.playCapytorioError();
      return {
        ok: false,
        flipped: engine.selectedFlipped,
        target: 'cursor',
        axis,
        label,
        reason: res.reason ?? `Cannot flip ${label}`,
      };
    }
    const selectedMachine = engine.inspectedKey
      ? engine.machines.get(engine.inspectedKey) ?? null
      : null;
    if (selectedMachine) {
      const resolved = this.host.capytorioRuntime?.resolveCapytorioPlaceableSpec(
        selectedMachine.variantItemId ?? selectedMachine.type
      );
      const label = resolved?.shortName ?? selectedMachine.type;
      const flipped = engine.flipMachineAt(selectedMachine.gx, selectedMachine.gz, axis);
      if (flipped !== null) {
        engine.selectedFlipped = flipped;
        AudioService.playCapytorioRotate();
        this.host.markCapytorioDirty();
        return {
          ok: true,
          flipped,
          target: 'machine',
          axis,
          label,
          mixingWarning: engine.fluidNetwork.hasMixingWarningForMachine(selectedMachine.id),
        };
      }
      AudioService.playCapytorioError();
      return {
        ok: false,
        flipped: Boolean(selectedMachine.flipped),
        target: 'machine',
        axis,
        label,
        reason: `Cannot flip ${label}`,
      };
    }
    const hoveredMachine = engine.getMachineAt(engine.hoveredGx, engine.hoveredGz);
    if (hoveredMachine) {
      const resolved = this.host.capytorioRuntime?.resolveCapytorioPlaceableSpec(
        hoveredMachine.variantItemId ?? hoveredMachine.type
      );
      const label = resolved?.shortName ?? hoveredMachine.type;
      const flipped = engine.flipMachineAt(engine.hoveredGx, engine.hoveredGz, axis);
      if (flipped !== null) {
        engine.selectedFlipped = flipped;
        AudioService.playCapytorioRotate();
        this.host.markCapytorioDirty();
        return {
          ok: true,
          flipped,
          target: 'machine',
          axis,
          label,
          mixingWarning: engine.fluidNetwork.hasMixingWarningForMachine(hoveredMachine.id),
        };
      }
      AudioService.playCapytorioError();
      return {
        ok: false,
        flipped: Boolean(hoveredMachine.flipped),
        target: 'machine',
        axis,
        label,
        reason: `Cannot flip ${label}`,
      };
    }
    return null;
  }

  public flipCapytorioMachineAt(
    gx: number,
    gz: number,
    axis: 'horizontal' | 'vertical' = 'horizontal'
  ): boolean | null {
    const engine = this.host.capytorioEngine;
    if (!engine) return null;
    const flipped = engine.flipMachineAt(gx, gz, axis);
    if (flipped !== null) {
      engine.selectedFlipped = flipped;
      AudioService.playCapytorioRotate();
      this.host.markCapytorioDirty();
      return flipped;
    }
    AudioService.playCapytorioError();
    return null;
  }

  public openCapytorioPediaAtNdc(
    ndcX: number,
    ndcY: number
  ): { pediaId: string; info: CapytorioTileInspection } | null {
    if (!this.host.capytorioEngine || !this.host.capytorioRuntime) return null;
    const hit = this.host.raycastCapytorioGridFloat(ndcX, ndcY);
    const gx = hit ? hit.gx : this.host.capytorioEngine.hoveredGx;
    const gz = hit ? hit.gz : this.host.capytorioEngine.hoveredGz;
    const info = this.host.capytorioEngine.inspectTileAt(gx, gz);
    this.host.capytorioEngine.hoveredGx = gx;
    this.host.capytorioEngine.hoveredGz = gz;
    AudioService.playCapytorioUiClick('tool');
    this.host.markCapytorioDirty();
    return {
      pediaId: this.host.capytorioRuntime.resolvePediaIdFromTileInspection(info),
      info,
    };
  }

  public setCapytorioAssemblerRecipe(recipeId: CapytorioRecipeId): boolean {
    if (!this.host.capytorioEngine) return false;
    let applied = false;
    if (this.host.capytorioEngine.inspectedKey) {
      const m = this.host.capytorioEngine.machines.get(this.host.capytorioEngine.inspectedKey);
      if (m && m.type === 'assembler') {
        applied = this.host.capytorioEngine.setAssemblerRecipeAt(m.gx, m.gz, recipeId);
      }
    }
    if (!applied) {
      applied = this.host.capytorioEngine.setAssemblerRecipeAt(
        this.host.capytorioEngine.hoveredGx,
        this.host.capytorioEngine.hoveredGz,
        recipeId
      );
    }
    this.host.capytorioEngine.selectedRecipeId = recipeId;
    AudioService.playCapytorioSettings('paste');
    this.host.markCapytorioDirty();
    return applied;
  }

  public selectCapytorioTech(techId: CapytorioTechId): boolean {
    if (!this.host.capytorioEngine) return false;
    const ok = this.host.capytorioEngine.selectActiveTech(techId);
    if (ok) {
      AudioService.playCapytorioScienceFeed();
      this.host.markCapytorioDirty();
    }
    return ok;
  }

  public enqueueCapytorioTech(techId: CapytorioTechId): { ok: boolean; reason?: string } {
    if (!this.host.capytorioEngine) return { ok: false, reason: 'Factory engine unavailable' };
    const res = this.host.capytorioEngine.enqueueResearch(techId);
    if (res.ok) {
      AudioService.playCapytorioScienceFeed();
      this.host.markCapytorioDirty();
    }
    return res;
  }

  public removeQueuedCapytorioTech(techId: CapytorioTechId): boolean {
    if (!this.host.capytorioEngine) return false;
    const ok = this.host.capytorioEngine.removeFromResearchQueue(techId);
    if (ok) {
      this.host.markCapytorioDirty();
    }
    return ok;
  }

  public tryPickupBeltOrFloorTileWithFx(gx: number, gz: number): {
    total: number;
    source: 'belt' | 'floor' | null;
    items: Array<{ item: CapytorioItemId; count: number }>;
  } {
    if (!this.host.capytorioEngine) return { total: 0, source: null, items: [] };
    const res = this.host.capytorioEngine.pickupItemsAtTile(gx, gz);
    if (res.total > 0) {
      const leadMeta =
        res.items[0] && this.host.capytorioRuntime
          ? this.host.capytorioRuntime.getCapytorioItemMeta(res.items[0].item)
          : null;
      AudioService.playCapytorioPickup();
      this.host.vfxEngine?.emitBurst(
        capytorioGridToWorldX(gx),
        0.45,
        capytorioGridToWorldZ(gz),
        'citrus_burst',
        5,
        leadMeta?.colorHex ?? 0x22c55e
      );
      this.host.markCapytorioDirty();
      this.host.emitTelemetry();
    }
    return res;
  }

  public pickupCapytorioBeltOrFloorAtCursorOrHero(): {
    total: number;
    source: 'belt' | 'floor' | null;
    items: Array<{ item: CapytorioItemId; count: number }>;
  } {
    if (!this.host.capytorioEngine) return { total: 0, source: null, items: [] };
    const curGx = this.host.capytorioEngine.hoveredGx;
    const curGz = this.host.capytorioEngine.hoveredGz;
    const atCursor = this.host.tryPickupBeltOrFloorTileWithFx(curGx, curGz);
    if (atCursor.total > 0) return atCursor;

    const insp = this.host.capytorioEngine.inspectedTile;
    if (insp && (insp.gx !== curGx || insp.gz !== curGz)) {
      const atInspected = this.host.tryPickupBeltOrFloorTileWithFx(insp.gx, insp.gz);
      if (atInspected.total > 0) return atInspected;
    }

    const hGx = worldToCapytorioGridX(CAPYTORIO_WORLD_ORIGIN_X + this.host.heroLocalPos.x);
    const hGz = worldToCapytorioGridZ(CAPYTORIO_WORLD_ORIGIN_Z + this.host.heroLocalPos.z);
    const centerPickup = this.host.tryPickupBeltOrFloorTileWithFx(hGx, hGz);
    if (centerPickup.total > 0) return centerPickup;

    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        if (dx === 0 && dz === 0) continue;
        const nearPickup = this.host.tryPickupBeltOrFloorTileWithFx(hGx + dx, hGz + dz);
        if (nearPickup.total > 0) return nearPickup;
      }
    }
    return { total: 0, source: null, items: [] };
  }

  private lastBlockedHandMineReason: string | null = null;
  private lastBlockedHandMineAtMs = 0;

  public mineOrPickupCapytorioAtCursorOrHero(): {
    kind: 'belt_pickup' | 'floor_pickup' | 'mine' | 'chop' | 'none';
    total: number;
    itemId: CapytorioItemId | null;
    blockedReason?: string;
    throttled?: boolean;
  } {
    if (!this.host.capytorioEngine) return { kind: 'none', total: 0, itemId: null };
    // 1. Pick up items from hovered belt/splitter/tunnel or floor tile first
    const curGx = this.host.capytorioEngine.hoveredGx;
    const curGz = this.host.capytorioEngine.hoveredGz;
    const atCursor = this.host.tryPickupBeltOrFloorTileWithFx(curGx, curGz);
    if (atCursor.total > 0) {
      return {
        kind: atCursor.source === 'floor' ? 'floor_pickup' : 'belt_pickup',
        total: atCursor.total,
        itemId: atCursor.items[0]?.item ?? null,
      };
    }

    // 2. Hand-mine ore or chop tree at hovered cursor
    const cursorBlocked = this.host.capytorioEngine.getHandMineBlockReasonAt(curGx, curGz);
    const cursorOre = this.host.capytorioEngine.handMineAt(
      curGx,
      curGz,
      2,
      this.host.heroLocalPos.x,
      this.host.heroLocalPos.z
    );
    if (cursorOre) {
      this.host.pauseCapytorioStarterTutorialByInput();
      AudioService.playCapytorioMine(cursorOre === 'wood' ? 'tree' : 'ore');
      this.host.markCapytorioDirty();
      return {
        kind: cursorOre === 'wood' ? 'chop' : 'mine',
        total: cursorOre === 'wood' ? 3 : 2,
        itemId: cursorOre,
      };
    }

    // 3. If user inspected a belt/floor tile (e.g. tap on mobile), pick up from it
    const insp = this.host.capytorioEngine.inspectedTile;
    if (insp && (insp.gx !== curGx || insp.gz !== curGz)) {
      const atInsp = this.host.tryPickupBeltOrFloorTileWithFx(insp.gx, insp.gz);
      if (atInsp.total > 0) {
        return {
          kind: atInsp.source === 'floor' ? 'floor_pickup' : 'belt_pickup',
          total: atInsp.total,
          itemId: atInsp.items[0]?.item ?? null,
        };
      }
    }

    // 4. Hero 3x3 neighborhood: check nearby belts/floor items, playful Sausage Dog boop, then ore/trees
    const nearPickup = this.host.pickupCapytorioBeltOrFloorAtCursorOrHero();
    if (nearPickup.total > 0) {
      return {
        kind: nearPickup.source === 'floor' ? 'floor_pickup' : 'belt_pickup',
        total: nearPickup.total,
        itemId: nearPickup.items[0]?.item ?? null,
      };
    }

    const boopRes = this.host.capytorioEngine.boopSausageDogNear(
      this.host.heroLocalPos.x,
      this.host.heroLocalPos.z,
      3.6
    );
    if (boopRes.booped && boopRes.poppedItem) {
      AudioService.playCapytorioPickup();
      this.host.markCapytorioDirty();
      return {
        kind: 'floor_pickup',
        total: 1,
        itemId: boopRes.poppedItem,
      };
    }

    let nearbyBlocked: string | null = cursorBlocked;
    const hGx = worldToCapytorioGridX(CAPYTORIO_WORLD_ORIGIN_X + this.host.heroLocalPos.x);
    const hGz = worldToCapytorioGridZ(CAPYTORIO_WORLD_ORIGIN_Z + this.host.heroLocalPos.z);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        if (!nearbyBlocked) {
          nearbyBlocked = this.host.capytorioEngine.getHandMineBlockReasonAt(hGx + dx, hGz + dz);
        }
        const ore = this.host.capytorioEngine.handMineAt(
          hGx + dx,
          hGz + dz,
          2,
          this.host.heroLocalPos.x,
          this.host.heroLocalPos.z
        );
        if (ore) {
          this.host.pauseCapytorioStarterTutorialByInput();
          AudioService.playCapytorioMine(ore === 'wood' ? 'tree' : 'ore');
          this.host.markCapytorioDirty();
          return {
            kind: ore === 'wood' ? 'chop' : 'mine',
            total: ore === 'wood' ? 3 : 2,
            itemId: ore,
          };
        }
      }
    }
    if (nearbyBlocked) {
      const nowMs = Date.now();
      if (
        this.lastBlockedHandMineReason === nearbyBlocked &&
        nowMs - this.lastBlockedHandMineAtMs < 1500
      ) {
        return { kind: 'none', total: 0, itemId: null, throttled: true };
      }
      this.lastBlockedHandMineReason = nearbyBlocked;
      this.lastBlockedHandMineAtMs = nowMs;
      return { kind: 'none', total: 0, itemId: null, blockedReason: nearbyBlocked };
    }
    return { kind: 'none', total: 0, itemId: null };
  }

  public handMineCapytorioAtCursorOrHero(): CapytorioItemId | null {
    if (!this.host.capytorioEngine) return null;
    const cursorOre = this.host.capytorioEngine.handMineAt(
      this.host.capytorioEngine.hoveredGx,
      this.host.capytorioEngine.hoveredGz,
      2,
      this.host.heroLocalPos.x,
      this.host.heroLocalPos.z
    );
    if (cursorOre) {
      this.host.pauseCapytorioStarterTutorialByInput();
      AudioService.playCapytorioMine(cursorOre === 'wood' ? 'tree' : 'ore');
      this.host.markCapytorioDirty();
      return cursorOre;
    }
    const hGx = worldToCapytorioGridX(CAPYTORIO_WORLD_ORIGIN_X + this.host.heroLocalPos.x);
    const hGz = worldToCapytorioGridZ(CAPYTORIO_WORLD_ORIGIN_Z + this.host.heroLocalPos.z);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const ore = this.host.capytorioEngine.handMineAt(
          hGx + dx,
          hGz + dz,
          2,
          this.host.heroLocalPos.x,
          this.host.heroLocalPos.z
        );
        if (ore) {
          this.host.pauseCapytorioStarterTutorialByInput();
          AudioService.playCapytorioMine(ore === 'wood' ? 'tree' : 'ore');
          this.host.markCapytorioDirty();
          return ore;
        }
      }
    }
    return null;
  }

  public pocketCraftCapytorioRecipe(
    recipeId: CapytorioRecipeId,
    batches: number = 1
  ): boolean {
    if (!this.host.capytorioEngine) return false;
    const ok = this.host.capytorioEngine.pocketCraftRecipe(recipeId, batches);
    if (ok) {
      AudioService.playCapytorioCraftQueue('complete');
      this.host.markCapytorioDirty();
      this.host.emitTelemetry();
    }
    return ok;
  }

  public feedScienceCapytorio(): number {
    if (!this.host.capytorioEngine) return 0;
    const fed = this.host.capytorioEngine.feedPocketScienceToLabs(this.host.capytorioStepCallbacks);
    if (fed > 0) {
      AudioService.playCapytorioScienceFeed();
      this.host.markCapytorioDirty();
      this.host.emitTelemetry();
    }
    return fed;
  }

  public installCapytorioModule(
    gx: number,
    gz: number,
    moduleItemId: CapytorioItemId,
    quality?: import('../networks/CapytorioQualitySystem').CapytorioQualityId
  ): { ok: boolean; reason?: string } {
    if (!this.host.capytorioEngine) return { ok: false, reason: 'Capytorio not ready' };
    const res = this.host.capytorioEngine.installModuleOnMachine(gx, gz, moduleItemId, quality);
    if (res.ok) {
      AudioService.playCapytorioUiClick('tool');
      this.host.markCapytorioDirty();
      this.host.emitTelemetry();
    }
    return res;
  }

  public removeCapytorioModule(gx: number, gz: number, slotIndex: number): CapytorioItemId | null {
    if (!this.host.capytorioEngine) return null;
    const removed = this.host.capytorioEngine.removeModuleFromMachine(gx, gz, slotIndex);
    if (removed) {
      AudioService.playCapytorioPickup();
      this.host.markCapytorioDirty();
      this.host.emitTelemetry();
    }
    return removed;
  }

  public setCapytorioRecipeQuality(quality: string, gx?: number, gz?: number): boolean {
    if (!this.host.capytorioEngine) return false;
    let ok = false;
    if (typeof gx === 'number' && typeof gz === 'number') {
      ok = this.host.capytorioEngine.setMachineRecipeQualityAt(gx, gz, quality as never);
    } else {
      this.host.capytorioEngine.setSelectedRecipeQuality(quality as never);
      ok = true;
    }
    if (ok) {
      AudioService.playCapytorioUiClick('tool');
      this.host.markCapytorioDirty();
      this.host.emitTelemetry();
    }
    return ok;
  }

  public connectCapytorioCircuitWire(
    gxA: number,
    gzA: number,
    gxB: number,
    gzB: number,
    color: 'red' | 'green'
  ): boolean {
    if (!this.host.capytorioEngine) return false;
    const ok = this.host.capytorioEngine.connectCircuitWireAt(gxA, gzA, gxB, gzB, color);
    if (ok) {
      AudioService.playCapytorioUiClick('tool');
      this.host.markCapytorioDirty();
      this.host.emitTelemetry();
    }
    return ok;
  }

  public disconnectCapytorioCircuitWire(
    gxA: number,
    gzA: number,
    gxB: number,
    gzB: number,
    color?: 'red' | 'green'
  ): boolean {
    const engine = this.host.capytorioEngine;
    if (!engine) return false;
    const ok = color
      ? engine.disconnectCircuitWireAt(gxA, gzA, gxB, gzB, color)
      : engine.disconnectCircuitWireAt(gxA, gzA, gxB, gzB, 'red') ||
        engine.disconnectCircuitWireAt(gxA, gzA, gxB, gzB, 'green');
    if (ok) {
      AudioService.playCapytorioUiClick('tool');
      this.host.markCapytorioDirty();
      this.host.emitTelemetry();
    }
    return ok;
  }

  public setCapytorioMachineCircuitConfig(gx: number, gz: number, patch: Record<string, unknown>): boolean {
    if (!this.host.capytorioEngine) return false;
    if (patch.triggerSpeakerTest === true) {
      const ev = this.host.capytorioEngine.triggerSpeakerTestAt(gx, gz);
      if (ev) {
        AudioService.playCapytorioSpeakerNote(ev.instrumentId ?? 'chime', ev.noteMidi - 69, 0.75);
        this.host.emitTelemetry();
        return true;
      }
      return false;
    }
    const ok = this.host.capytorioEngine.setMachineCircuitConfigAt(gx, gz, patch as never);
    if (ok) {
      AudioService.playCapytorioUiClick('tool');
      this.host.markCapytorioDirty();
      this.host.emitTelemetry();
    }
    return ok;
  }

  public setCapytorioLogisticChestConfig(gx: number, gz: number, config: Record<string, unknown>): boolean {
    if (!this.host.capytorioEngine) return false;
    const ok = this.host.capytorioEngine.setLogisticChestConfigAt(gx, gz, config as never);
    if (ok) {
      AudioService.playCapytorioUiClick('tool');
      this.host.markCapytorioDirty();
      this.host.emitTelemetry();
    }
    return ok;
  }

  public applyCapytorioDeconstructionPlanner(
    minGx: number,
    minGz: number,
    maxGx: number,
    maxGz: number,
    filter?: { depletedMinersOnly?: boolean; entityVariants?: string[] }
  ): number {
    if (!this.host.capytorioEngine) return 0;
    const count = this.host.capytorioEngine.applyDeconstructionPlanner(
      minGx,
      minGz,
      maxGx,
      maxGz,
      filter
    );
    if (count > 0) {
      AudioService.playCapytorioUiClick('tool');
      this.host.markCapytorioDirty();
      this.host.emitTelemetry();
    }
    return count;
  }

  public applyCapytorioUpgradePlanner(
    minGx: number,
    minGz: number,
    maxGx: number,
    maxGz: number,
    mappings: ReadonlyArray<{
      fromVariant: string;
      toVariant: string;
      fromQuality?: 'normal' | 'uncommon' | 'rare' | 'epic' | 'legendary';
      toQuality?: 'normal' | 'uncommon' | 'rare' | 'epic' | 'legendary';
    }>
  ): number {
    if (!this.host.capytorioEngine) return 0;
    const count = this.host.capytorioEngine.applyUpgradePlanner(
      minGx,
      minGz,
      maxGx,
      maxGz,
      mappings
    );
    if (count > 0) {
      AudioService.playCapytorioUiClick('tool');
      this.host.markCapytorioDirty();
      this.host.emitTelemetry();
    }
    return count;
  }

  public equipCapytorioArmor(armorId: string | null): boolean {
    if (!this.host.capytorioEngine) return false;
    const ok = this.host.capytorioEngine.equipArmor(armorId as never);
    if (ok) {
      AudioService.playCapytorioUiClick('tool');
      this.host.markCapytorioDirty();
      this.host.emitTelemetry();
    }
    return ok;
  }

  public installCapytorioEquipmentModule(
    moduleId: string,
    x?: number,
    y?: number
  ): boolean {
    if (!this.host.capytorioEngine) return false;
    const ok =
      x === undefined || y === undefined
        ? this.host.capytorioEngine.installEquipmentModuleAutoFit(moduleId as never)
        : this.host.capytorioEngine.installEquipmentModule(moduleId as never, x, y);
    if (ok) {
      AudioService.playCapytorioUiClick('tool');
      this.host.markCapytorioDirty();
      this.host.emitTelemetry();
    }
    return ok;
  }

  public removeCapytorioEquipmentModule(xOrIndex: number, y?: number): string | null {
    if (!this.host.capytorioEngine) return null;
    const removed = this.host.capytorioEngine.removeEquipmentModule(xOrIndex, y);
    if (removed) {
      AudioService.playCapytorioPickup();
      this.host.markCapytorioDirty();
      this.host.emitTelemetry();
    }
    return removed;
  }

  public triggerCapytorioDischargeDefense(
    vehicleId?: number
  ): { ok: boolean; dogsAffected: number; reason?: string } {
    if (!this.host.capytorioEngine) {
      return { ok: false, dogsAffected: 0, reason: 'Capytorio engine not ready' };
    }
    const res = this.host.capytorioEngine.triggerDischargeDefensePulse(undefined, undefined, vehicleId);
    if (res.ok) {
      AudioService.playCapytorioUiClick('tool');
      this.host.markCapytorioDirty();
      this.host.emitTelemetry();
    }
    return res;
  }

  public grantCapytorioFreeItem(itemId: CapytorioItemId, count: number = 10): boolean {
    if (!this.host.capytorioEngine) return false;
    const ok = this.host.capytorioEngine.grantFreePocketItem(itemId, count);
    if (ok) {
      AudioService.playCapytorioPickup();
      this.host.markCapytorioDirty();
      this.host.emitTelemetry();
    }
    return ok;
  }

  public repairCapytorioMachine(
    gx: number,
    gz: number
  ): { ok: boolean; reason?: string; restored: number; overclockSec: number } {
    if (!this.host.capytorioEngine) {
      return { ok: false, reason: 'Capytorio not ready', restored: 0, overclockSec: 0 };
    }
    const res = this.host.capytorioEngine.useRepairPackAt(gx, gz);
    if (res.ok) {
      AudioService.playCapytorioUiClick('tool');
      this.host.markCapytorioDirty();
      this.host.emitTelemetry();
    }
    return res;
  }

  public collectAllCapytorioOutputs(): number {
    if (!this.host.capytorioEngine) return 0;
    const got = this.host.capytorioEngine.collectAllChestsAndOutputs();
    if (got > 0) {
      AudioService.playCapytorioPickup();
      this.host.markCapytorioDirty();
    }
    return got;
  }

  public handleCapytorioDragPaint(
    ndcX: number,
    ndcY: number,
    prevPlacedGx: number | null,
    prevPlacedGz: number | null,
    alignPrevTile: boolean
  ): {
    placed: boolean;
    gx: number;
    gz: number;
    tool: string;
  } {
    if (
      !this.host.capytorioEngine ||
      !this.host.capytorioRuntime ||
      this.host.currentMode !== 'capytorio' ||
      this.host.cosmicStage !== 'playing'
    ) {
      return {
        placed: false,
        gx: 0,
        gz: 0,
        tool: this.host.capytorioEngine?.selectedTool ?? 'mine',
      };
    }
    this.host.updateCapytorioHoverFromNdc(ndcX, ndcY);
    const gx = this.host.capytorioEngine.hoveredGx;
    const gz = this.host.capytorioEngine.hoveredGz;
    const tool = this.host.capytorioEngine.selectedTool;

    if (tool === 'demolish') {
      const removed = this.host.capytorioEngine.demolishAt(gx, gz);
      if (removed) {
        this.host.pauseCapytorioStarterTutorialByInput();
        AudioService.playCapytorioDemolish();
        this.host.markCapytorioDirty();
        this.host.emitTelemetry();
        return { placed: true, gx, gz, tool };
      }
      return { placed: false, gx, gz, tool };
    }

    if (tool === 'mine') {
      return { placed: false, gx, gz, tool };
    }

    if (
      tool === 'rail' &&
      this.host.capytorioEngine.railNetwork &&
      this.host.capytorioEngine.railPlanner
    ) {
      const eng = this.host.capytorioEngine;
      const rn = eng.railNetwork!;
      const rp = eng.railPlanner!;
      if (!this.railPlannerAnchor) {
        const anchorGx = prevPlacedGx ?? gx;
        const anchorGz = prevPlacedGz ?? gz;
        const arrow = rn.findNearestBuildArrowPort(
          anchorGx,
          anchorGz,
          eng.railElevatedLayer,
          3.0
        );
        if (arrow) {
          this.setRailPlannerAnchor({
            gx: arrow.gx,
            gz: arrow.gz,
            dir16: arrow.dir16,
            elevated: arrow.elevated,
          });
        } else {
          const existingSeg =
            rn.getSegmentAt(anchorGx, anchorGz, eng.railElevatedLayer) ??
            rn.getSegmentAt(anchorGx, anchorGz, !eng.railElevatedLayer);
          if (existingSeg) {
            this.setRailPlannerAnchor({
              gx: existingSeg.gx,
              gz: existingSeg.gz,
              dir16: existingSeg.curveEndDir16 ?? existingSeg.dir16,
              elevated: existingSeg.elevated,
            });
          } else {
            const snapped = rp.snapSinglePiece(
              anchorGx,
              anchorGz,
              eng.railDir16,
              eng.railElevatedLayer,
              rn
            );
            this.setRailPlannerAnchor({
              gx: snapped.gx,
              gz: snapped.gz,
              dir16: snapped.curveEndDir16 ?? snapped.dir16,
              elevated: snapped.elevated,
            });
          }
        }
      }
      this.refreshRailPlannerPreview(gx, gz);
      return { placed: false, gx, gz, tool };
    }

    const anchor = this.host.capytorioRuntime.getCapytorioPlacementAnchor(
      gx,
      gz,
      tool,
      this.host.capytorioEngine.selectedDir
    );
    const res = this.host.capytorioEngine.placeMachineDuringDrag(
      tool,
      anchor.gx,
      anchor.gz,
      prevPlacedGx,
      prevPlacedGz,
      alignPrevTile
    );
    if (res.ok) {
      this.host.pauseCapytorioStarterTutorialByInput();
      const resolvedTool = this.host.capytorioRuntime.resolveCapytorioPlaceableSpec(tool);
      this.playCapytorioPlaceOrBioChime(tool, resolvedTool?.baseType ?? tool, true);
      this.host.vfxEngine?.emitBurst(
        capytorioGridToWorldX(gx),
        0.45,
        capytorioGridToWorldZ(gz),
        'citrus_burst',
        4,
        resolvedTool?.tintHex ?? 0xfacc15
      );
      this.host.markCapytorioDirty();
      this.host.emitTelemetry();
      return { placed: true, gx: anchor.gx, gz: anchor.gz, tool };
    }
    return { placed: false, gx: anchor.gx, gz: anchor.gz, tool };
  }

  public isCapytorioBeltToolSelected(): boolean {
    if (!this.host.capytorioEngine) return false;
    return this.host.capytorioEngine.isBeltToolSelected();
  }

  public isCapytorioUndergroundBeltToolSelected(): boolean {
    if (!this.host.capytorioEngine) return false;
    return this.host.capytorioEngine.isUndergroundBeltToolSelected();
  }

  public isCapytorioUndergroundPipeToolSelected(): boolean {
    if (!this.host.capytorioEngine) return false;
    return this.host.capytorioEngine.isUndergroundPipeToolSelected();
  }

  public isCapytorioElectricPoleToolSelected(): boolean {
    if (!this.host.capytorioEngine) return false;
    return this.host.capytorioEngine.isElectricPoleToolSelected();
  }

  public isCapytorioPipeToolSelected(): boolean {
    if (!this.host.capytorioEngine) return false;
    return this.host.capytorioEngine.isPipeToolSelected();
  }

  public isCapytorioRailToolSelected(): boolean {
    if (!this.host.capytorioEngine) return false;
    return this.host.capytorioEngine.isRailToolSelected();
  }

  public isCapytorioSurfaceTileToolSelected(): boolean {
    if (!this.host.capytorioEngine) return false;
    return normalizeCapytorioTileOverlayKind(this.host.capytorioEngine.selectedTool) !== null;
  }

  public isCapytorioLinearBuildToolSelected(): boolean {
    if (!this.host.capytorioEngine || !this.host.capytorioRuntime) return false;
    const tool = this.host.capytorioEngine.selectedTool;
    if (
      tool === 'none' ||
      tool === 'mine' ||
      tool === 'inspect' ||
      tool === 'demolish' ||
      tool === 'cliff_explosives' ||
      tool === 'car' ||
      tool === 'tank' ||
      tool === 'capytron' ||
      tool === 'locomotive' ||
      tool === 'cargo_wagon' ||
      tool === 'fluid_wagon' ||
      tool === 'artillery_wagon' ||
      tool === 'train_stop' ||
      tool === 'rail_signal' ||
      tool === 'rail_chain_signal' ||
      this.isCapytorioBeltToolSelected() ||
      this.isCapytorioUndergroundBeltToolSelected() ||
      this.isCapytorioPipeToolSelected() ||
      this.isCapytorioUndergroundPipeToolSelected() ||
      this.isCapytorioElectricPoleToolSelected() ||
      this.isCapytorioRailToolSelected() ||
      this.isCapytorioSurfaceTileToolSelected()
    ) {
      return false;
    }
    return this.host.capytorioRuntime.resolveCapytorioPlaceableSpec(tool) !== null;
  }

  private linearOrTileDragSession: {
    mode: 'linear_build_drag' | 'tile_paint_drag';
    toolId: string;
    originGx: number;
    originGz: number;
    lastGx: number;
    lastGz: number;
    footprintW: number;
    footprintH: number;
    lockedAxis: 'x' | 'z' | null;
    visited: Set<number>;
    placedCount: number;
    pointerNdcX: number;
    pointerNdcY: number;
    batchStarted: boolean;
  } | null = null;

  public beginCapytorioLinearOrTileDrag(
    ndcX: number,
    ndcY: number,
    mode: 'linear_build_drag' | 'tile_paint_drag'
  ): boolean {
    if (
      !this.host.capytorioEngine ||
      !this.host.capytorioRuntime ||
      this.host.currentMode !== 'capytorio' ||
      this.host.cosmicStage !== 'playing' ||
      this.host.isUfoAirFlightActive()
    ) {
      return false;
    }
    const eng = this.host.capytorioEngine;
    const tool = eng.selectedTool;
    if (mode === 'tile_paint_drag' && !this.isCapytorioSurfaceTileToolSelected()) return false;
    if (mode === 'linear_build_drag' && !this.isCapytorioLinearBuildToolSelected()) return false;

    this.host.capytorioWalkHomeActive = false;
    this.host.updateCapytorioHoverFromNdc(ndcX, ndcY);
    const anchor =
      mode === 'tile_paint_drag'
        ? { gx: eng.hoveredGx, gz: eng.hoveredGz }
        : this.host.capytorioRuntime.getCapytorioPlacementAnchor(
            eng.hoveredGx,
            eng.hoveredGz,
            tool,
            eng.selectedDir
          );
    const gx = anchor.gx;
    const gz = anchor.gz;
    const resolvedTool =
      mode === 'tile_paint_drag'
        ? null
        : this.host.capytorioRuntime.resolveCapytorioPlaceableSpec(tool);
    const fp =
      mode === 'tile_paint_drag' || !resolvedTool
        ? { width: 1, height: 1 }
        : eng.resolveMachineFootprint(
            resolvedTool.baseType,
            resolvedTool.id,
            eng.selectedDir
          );

    const visited = new Set<number>();
    const label =
      mode === 'tile_paint_drag'
        ? `Paint ${tool.replace(/_/g, ' ')}`
        : `Line ${tool.replace(/_/g, ' ')}`;
    const batchStarted = !eng.isInHistoryBatch();
    if (batchStarted) {
      eng.beginHistoryBatch(label);
    }

    this.linearOrTileDragSession = {
      mode,
      toolId: tool,
      originGx: gx,
      originGz: gz,
      lastGx: gx,
      lastGz: gz,
      footprintW: Math.max(1, fp.width),
      footprintH: Math.max(1, fp.height),
      lockedAxis: null,
      visited,
      placedCount: 0,
      pointerNdcX: ndcX,
      pointerNdcY: ndcY,
      batchStarted,
    };

    if (this.tryPlaceLinearOrTileStep(gx, gz)) {
      this.host.markCapytorioDirty();
      this.host.emitTelemetry();
    }
    return true;
  }

  private tryPlaceLinearOrTileStep(gx: number, gz: number): boolean {
    const sess = this.linearOrTileDragSession;
    const eng = this.host.capytorioEngine;
    if (!sess || !eng) return false;
    const packed = ((gx + 32768) << 16) | ((gz + 32768) & 0xffff);
    if (sess.visited.has(packed)) return false;
    sess.visited.add(packed);

    const res = eng.placeMachine(sess.toolId, gx, gz, eng.selectedDir);
    if (!res.ok) return false;

    sess.placedCount++;
    eng.inspectedKey = null;
    eng.inspectedTile = null;
    this.host.pauseCapytorioStarterTutorialByInput();
    this.playCapytorioPlaceOrBioChime(sess.toolId, sess.toolId, sess.placedCount > 1);
    this.host.vfxEngine?.emitBurst(
      capytorioGridToWorldX(gx),
      0.5,
      capytorioGridToWorldZ(gz),
      'citrus_burst',
      4,
      sess.mode === 'tile_paint_drag' ? 0x94a3b8 : 0xfbbf24
    );
    return true;
  }

  public stepCapytorioLinearOrTileDrag(
    ndcX: number,
    ndcY: number
  ): { changed: boolean; placedDelta: number } {
    const sess = this.linearOrTileDragSession;
    const eng = this.host.capytorioEngine;
    const rt = this.host.capytorioRuntime;
    if (!sess || !eng || !rt || this.host.isUfoAirFlightActive()) {
      return { changed: false, placedDelta: 0 };
    }
    sess.pointerNdcX = ndcX;
    sess.pointerNdcY = ndcY;
    this.host.updateCapytorioHoverFromNdc(ndcX, ndcY);

    let placedDelta = 0;
    if (sess.mode === 'tile_paint_drag') {
      const curGx = eng.hoveredGx;
      const curGz = eng.hoveredGz;
      const steps = computeFreehandTilePaintSteps(sess.lastGx, sess.lastGz, curGx, curGz, 64);
      sess.lastGx = curGx;
      sess.lastGz = curGz;
      for (let i = 0; i < steps.length; i++) {
        if (this.tryPlaceLinearOrTileStep(steps[i].gx, steps[i].gz)) {
          placedDelta++;
        }
      }
    } else {
      const resolvedTool = rt.resolveCapytorioPlaceableSpec(sess.toolId);
      if (resolvedTool) {
        const curFp = eng.resolveMachineFootprint(
          resolvedTool.baseType,
          resolvedTool.id,
          eng.selectedDir
        );
        sess.footprintW = Math.max(1, curFp.width);
        sess.footprintH = Math.max(1, curFp.height);
      }
      const curAnchor = rt.getCapytorioPlacementAnchor(
        eng.hoveredGx,
        eng.hoveredGz,
        sess.toolId,
        eng.selectedDir
      );
      const curGx = curAnchor.gx;
      const curGz = curAnchor.gz;
      const res = computeLinearBuildingDragSteps(
        sess.originGx,
        sess.originGz,
        curGx,
        curGz,
        sess.footprintW,
        sess.footprintH,
        sess.lockedAxis,
        48
      );
      if (sess.lockedAxis === null && res.axis !== null) {
        sess.lockedAxis = res.axis;
      }
      sess.lastGx = curGx;
      sess.lastGz = curGz;
      for (let i = 0; i < res.tiles.length; i++) {
        if (this.tryPlaceLinearOrTileStep(res.tiles[i].gx, res.tiles[i].gz)) {
          placedDelta++;
        }
      }
    }

    if (placedDelta > 0) {
      this.host.markCapytorioDirty();
      this.host.emitTelemetry();
    }
    return { changed: placedDelta > 0, placedDelta };
  }

  public endCapytorioLinearOrTileDrag(): { placedCount: number; label: string } {
    const sess = this.linearOrTileDragSession;
    this.linearOrTileDragSession = null;
    if (!sess) return { placedCount: 0, label: '' };
    if (sess.batchStarted && this.host.capytorioEngine?.isInHistoryBatch()) {
      this.host.capytorioEngine.commitHistoryBatch();
    }
    if (sess.placedCount > 0) {
      this.host.markCapytorioDirty();
    }
    return {
      placedCount: sess.placedCount,
      label: sess.toolId.replace(/_/g, ' '),
    };
  }

  public toggleCapytorioRailLayer(): 'ground' | 'elevated' {
    return this.toggleRailElevatedLayer() ? 'elevated' : 'ground';
  }

  public toggleCapytorioVehicleEmbark(): { embarked: boolean; label: string } {
    const engine = this.host.capytorioEngine;
    const wasVehicle = Boolean(engine?.vehicleSystem?.getEmbarkedVehicle());
    const wasTrain = Boolean(engine?.getEmbarkedTrain());
    const toggled = this.toggleVehicleEmbark();
    if (!toggled) {
      return {
        embarked: wasVehicle || wasTrain,
        label: 'Move closer to a Locomotive, Car, Tank, or Capytron',
      };
    }
    if (wasVehicle || wasTrain) {
      return { embarked: false, label: 'Disembarked onto dry ground' };
    }
    const mountedTrain = engine?.getEmbarkedTrain();
    if (mountedTrain) {
      return {
        embarked: true,
        label: `Driving ${mountedTrain.name} — [W/S] Throttle · [A/D] Switch Branch · [G] Couple · [V] Decouple · [Enter] Exit`,
      };
    }
    const mounted = engine?.vehicleSystem?.getEmbarkedVehicle();
    return {
      embarked: true,
      label: `Driving ${mounted?.kind ?? 'vehicle'} — WASD / Stick to drive, [Space] Fire, [Enter] Exit`,
    };
  }

  public flushCapytorioFluidAt(gx: number, gz: number, boxIndex?: number): boolean {
    if (!this.host.capytorioEngine || this.host.currentMode !== 'capytorio') return false;
    const ok = this.host.capytorioEngine.flushFluidAt(gx, gz, boxIndex);
    if (ok) {
      AudioService.playCapytorioRotate();
      this.host.markCapytorioDirty();
    }
    return ok;
  }

  public canStartCapytorioBeltReorientDragAtNdc(
    ndcX: number,
    ndcY: number,
    requireInspectedOrRotated: boolean = false
  ): { ok: boolean; gx: number; gz: number } {
    if (
      !this.host.capytorioEngine ||
      this.host.currentMode !== 'capytorio' ||
      this.host.cosmicStage !== 'playing' ||
      this.host.isUfoAirFlightActive()
    ) {
      return { ok: false, gx: 0, gz: 0 };
    }
    const hit = this.host.raycastCapytorioGridFloat(ndcX, ndcY);
    if (!hit) return { ok: false, gx: 0, gz: 0 };
    const ok = this.host.capytorioEngine.canStartBeltReorientDragAt(
      hit.gx,
      hit.gz,
      requireInspectedOrRotated
    );
    return { ok, gx: hit.gx, gz: hit.gz };
  }

  public beginCapytorioSmartBeltDrag(
    ndcX: number,
    ndcY: number,
    allowPlace: boolean = true,
    forceGhost: boolean = false
  ): boolean {
    this.host.smartDragFollowActive = false;
    this.host.smartDragPointerNdcX = ndcX;
    this.host.smartDragPointerNdcY = ndcY;
    if (
      !this.host.capytorioEngine ||
      !this.host.capytorioRuntime ||
      this.host.currentMode !== 'capytorio' ||
      this.host.cosmicStage !== 'playing' ||
      this.host.isUfoAirFlightActive()
    ) {
      this.host.activeSmartBeltDragSession = null;
      this.host.activeSmartUndergroundBeltDragSession = null;
      this.host.activeSmartUndergroundPipeDragSession = null;
      this.host.activeSmartPoleDragSession = null;
      this.host.activeSmartPipeDragSession = null;
      this.activeSmartRailDragOrigin = null;
      return false;
    }
    const hit = this.host.raycastCapytorioGridFloat(ndcX, ndcY);
    if (!hit) {
      this.host.activeSmartBeltDragSession = null;
      this.host.activeSmartUndergroundBeltDragSession = null;
      this.host.activeSmartUndergroundPipeDragSession = null;
      this.host.activeSmartPoleDragSession = null;
      this.host.activeSmartPipeDragSession = null;
      this.activeSmartRailDragOrigin = null;
      return false;
    }
    this.host.capytorioEngine.hoveredGx = hit.gx;
    this.host.capytorioEngine.hoveredGz = hit.gz;
    // Preserve exact starting relative offset so the Capybara walks parallel alongside
    // the placed poles/pipes/belts/rails without pulling closer or shifting the camera off-axis.
    this.host.smartDragStartOffsetX = this.host.heroLocalPos.x - hit.gx * CAPYTORIO_TILE_SIZE;
    this.host.smartDragStartOffsetZ = this.host.heroLocalPos.z - hit.gz * CAPYTORIO_TILE_SIZE;
    this.host.smartDragCamAnchorX = this.host.heroLocalPos.x;
    this.host.smartDragCamAnchorZ = this.host.heroLocalPos.z;
    if (
      allowPlace &&
      this.host.capytorioEngine.isRailToolSelected() &&
      this.host.capytorioEngine.railNetwork &&
      this.host.capytorioEngine.railPlanner
    ) {
      this.host.activeSmartBeltDragSession = null;
      this.host.activeSmartUndergroundBeltDragSession = null;
      this.host.activeSmartUndergroundPipeDragSession = null;
      this.host.activeSmartPoleDragSession = null;
      this.host.activeSmartPipeDragSession = null;
      const eng = this.host.capytorioEngine;
      const elevated = eng.railElevatedLayer && eng.isElevatedRailsUnlocked();
      if (this.railPlannerAnchor) {
        // Already anchored via Factorio green build arrow: clicking commits the live curved path
        // (and holding + dragging lets you fine-tune the destination before release).
        this.activeSmartRailDragOrigin = {
          gx: this.railPlannerAnchor.gx,
          gz: this.railPlannerAnchor.gz,
          moved: true,
          forceGhost,
          lastEndGx: hit.gx,
          lastEndGz: hit.gz,
          targetDir16: eng.railDir16,
          anchoredDir16: this.railPlannerAnchor.dir16,
          anchoredElevated: this.railPlannerAnchor.elevated,
          anchoredClickCommit: true,
        };
      } else {
        const arrow = eng.railNetwork?.findNearestBuildArrowPort(hit.gx, hit.gz, elevated, 3.2) ?? null;
        if (arrow) {
          this.activeSmartRailDragOrigin = {
            gx: arrow.gx,
            gz: arrow.gz,
            moved: false,
            forceGhost,
            lastEndGx: hit.gx,
            lastEndGz: hit.gz,
            targetDir16: null,
            anchoredDir16: arrow.dir16,
            anchoredElevated: arrow.elevated,
            startedOnArrow: true,
          };
        } else {
          this.activeSmartRailDragOrigin = {
            gx: hit.gx,
            gz: hit.gz,
            moved: false,
            forceGhost,
            lastEndGx: hit.gx,
            lastEndGz: hit.gz,
            targetDir16: null,
          };
        }
      }
      this.refreshSmartRailDragPreview();
      this.host.emitCapytorioSnapshot();
      return true;
    }
    this.activeSmartRailDragOrigin = null;
    if (allowPlace && this.host.capytorioEngine.isElectricPoleToolSelected()) {
      this.host.activeSmartBeltDragSession = null;
      this.host.activeSmartUndergroundBeltDragSession = null;
      this.host.activeSmartUndergroundPipeDragSession = null;
      this.host.activeSmartPipeDragSession = null;
      this.host.activeSmartPoleDragSession = this.host.capytorioEngine.createSmartPoleDragSession(
        this.host.capytorioEngine.selectedTool,
        hit.gx,
        hit.gz
      );
      if (this.host.activeSmartPoleDragSession && this.host.activeSmartPoleDragSession.placedCount > 0) {
        this.host.pauseCapytorioStarterTutorialByInput();
        this.playCapytorioPlaceOrBioChime(this.host.capytorioEngine.selectedTool, 'chest', true);
        this.host.vfxEngine?.emitBurst(
          capytorioGridToWorldX(hit.gx),
          0.65,
          capytorioGridToWorldZ(hit.gz),
          'citrus_burst',
          5,
          0x38bdf8
        );
        this.host.markCapytorioDirty();
        this.host.emitTelemetry();
      }
      return Boolean(this.host.activeSmartPoleDragSession);
    }
    if (allowPlace && this.host.capytorioEngine.isPipeToolSelected()) {
      this.host.activeSmartBeltDragSession = null;
      this.host.activeSmartUndergroundBeltDragSession = null;
      this.host.activeSmartUndergroundPipeDragSession = null;
      this.host.activeSmartPoleDragSession = null;
      this.host.activeSmartPipeDragSession = this.host.capytorioEngine.createSmartPipeDragSession(
        this.host.capytorioEngine.selectedTool,
        hit.gx,
        hit.gz
      );
      if (this.host.activeSmartPipeDragSession && this.host.activeSmartPipeDragSession.placedCount > 0) {
        this.host.pauseCapytorioStarterTutorialByInput();
        AudioService.playCapytorioPlace('chest', true);
        this.host.vfxEngine?.emitBurst(
          capytorioGridToWorldX(hit.gx),
          0.55,
          capytorioGridToWorldZ(hit.gz),
          'citrus_burst',
          4,
          0x38bdf8
        );
        this.host.markCapytorioDirty();
        this.host.emitTelemetry();
      }
      return Boolean(this.host.activeSmartPipeDragSession);
    }
    if (allowPlace && this.host.capytorioEngine.isUndergroundPipeToolSelected()) {
      this.host.activeSmartBeltDragSession = null;
      this.host.activeSmartUndergroundBeltDragSession = null;
      this.host.activeSmartPoleDragSession = null;
      this.host.activeSmartPipeDragSession = null;
      this.host.activeSmartUndergroundPipeDragSession =
        this.host.capytorioEngine.createSmartUndergroundPipeDragSession(
          this.host.capytorioEngine.selectedTool,
          hit.gx,
          hit.gz
        );
      return Boolean(this.host.activeSmartUndergroundPipeDragSession);
    }
    if (allowPlace && this.host.capytorioEngine.isUndergroundBeltToolSelected()) {
      this.host.activeSmartBeltDragSession = null;
      this.host.activeSmartUndergroundPipeDragSession = null;
      this.host.activeSmartPoleDragSession = null;
      this.host.activeSmartPipeDragSession = null;
      this.host.activeSmartUndergroundBeltDragSession =
        this.host.capytorioEngine.createSmartUndergroundBeltDragSession(
          this.host.capytorioEngine.selectedTool,
          hit.gx,
          hit.gz
        );
      return Boolean(this.host.activeSmartUndergroundBeltDragSession);
    }
    this.host.activeSmartUndergroundBeltDragSession = null;
    this.host.activeSmartUndergroundPipeDragSession = null;
    this.host.activeSmartPoleDragSession = null;
    this.host.activeSmartPipeDragSession = null;
    this.host.activeSmartBeltDragSession = this.host.capytorioEngine.createSmartBeltDragSession(
      this.host.capytorioEngine.selectedTool,
      hit.gx,
      hit.gz,
      allowPlace
    );
    return true;
  }

  public stepCapytorioSmartBeltDrag(
    ndcX: number,
    ndcY: number
  ): { changed: boolean; placedDelta: number; reorientedDelta: number } {
    if (
      !this.host.capytorioEngine ||
      !this.host.capytorioRuntime ||
      (!this.host.activeSmartBeltDragSession &&
        !this.host.activeSmartUndergroundBeltDragSession &&
        !this.host.activeSmartUndergroundPipeDragSession &&
        !this.host.activeSmartPoleDragSession &&
        !this.host.activeSmartPipeDragSession &&
        !this.activeSmartRailDragOrigin) ||
      this.host.currentMode !== 'capytorio' ||
      this.host.cosmicStage !== 'playing' ||
      this.host.isUfoAirFlightActive()
    ) {
      this.host.smartDragFollowActive = false;
      return { changed: false, placedDelta: 0, reorientedDelta: 0 };
    }
    this.host.smartDragFollowActive = true;
    this.host.smartDragPointerNdcX = ndcX;
    this.host.smartDragPointerNdcY = ndcY;
    this.host.capytorioWalkHomeActive = false;
    this.host.updateCapytorioHoverFromNdc(ndcX, ndcY);
    if (this.activeSmartRailDragOrigin) {
      const origin = this.activeSmartRailDragOrigin;
      const hx = this.host.capytorioEngine.hoveredGx;
      const hz = this.host.capytorioEngine.hoveredGz;
      if (hx !== origin.gx || hz !== origin.gz) {
        origin.moved = true;
      }
      if (hx !== origin.lastEndGx || hz !== origin.lastEndGz) {
        origin.lastEndGx = hx;
        origin.lastEndGz = hz;
        this.refreshSmartRailDragPreview();
        this.host.emitCapytorioSnapshot();
      }
      return { changed: origin.moved, placedDelta: 0, reorientedDelta: 0 };
    }
    if (this.host.activeSmartPoleDragSession) {
      const poleRes = this.host.capytorioEngine.stepSmartPoleDrag(
        this.host.activeSmartPoleDragSession,
        this.host.capytorioEngine.hoveredGx,
        this.host.capytorioEngine.hoveredGz
      );
      if (poleRes.changed) {
        this.host.pauseCapytorioStarterTutorialByInput();
        this.playCapytorioPlaceOrBioChime(this.host.capytorioEngine.selectedTool, 'chest', true);
        const maxBursts = Math.min(4, poleRes.placedTiles.length);
        for (let i = 0; i < maxBursts; i++) {
          const tile = poleRes.placedTiles[i];
          this.host.vfxEngine?.emitBurst(
            capytorioGridToWorldX(tile.gx),
            0.65,
            capytorioGridToWorldZ(tile.gz),
            'citrus_burst',
            5,
            0x38bdf8
          );
        }
        this.host.markCapytorioDirty();
        this.host.emitTelemetry();
      }
      return { changed: poleRes.changed, placedDelta: poleRes.placedDelta, reorientedDelta: 0 };
    }
    if (this.host.activeSmartPipeDragSession) {
      const pipeRes = this.host.capytorioEngine.stepSmartPipeDrag(
        this.host.activeSmartPipeDragSession,
        this.host.capytorioEngine.hoveredGx,
        this.host.capytorioEngine.hoveredGz
      );
      if (pipeRes.changed) {
        this.host.pauseCapytorioStarterTutorialByInput();
        AudioService.playCapytorioPlace('chest', true);
        const maxBursts = Math.min(4, pipeRes.placedTiles.length);
        for (let i = 0; i < maxBursts; i++) {
          const tile = pipeRes.placedTiles[i];
          this.host.vfxEngine?.emitBurst(
            capytorioGridToWorldX(tile.gx),
            0.55,
            capytorioGridToWorldZ(tile.gz),
            'citrus_burst',
            4,
            0x38bdf8
          );
        }
        this.host.markCapytorioDirty();
        this.host.emitTelemetry();
      }
      return { changed: pipeRes.changed, placedDelta: pipeRes.placedDelta, reorientedDelta: 0 };
    }
    if (this.host.activeSmartUndergroundPipeDragSession) {
      const ugPipeRes = this.host.capytorioEngine.stepSmartUndergroundPipeDrag(
        this.host.activeSmartUndergroundPipeDragSession,
        this.host.capytorioEngine.hoveredGx,
        this.host.capytorioEngine.hoveredGz
      );
      if (ugPipeRes.changed) {
        this.host.pauseCapytorioStarterTutorialByInput();
        AudioService.playCapytorioPlace('chest', true);
        const maxBursts = Math.min(4, ugPipeRes.placedTiles.length);
        for (let i = 0; i < maxBursts; i++) {
          const tile = ugPipeRes.placedTiles[i];
          this.host.vfxEngine?.emitBurst(
            capytorioGridToWorldX(tile.gx),
            0.55,
            capytorioGridToWorldZ(tile.gz),
            'citrus_burst',
            4,
            0x38bdf8
          );
        }
        this.host.markCapytorioDirty();
        this.host.emitTelemetry();
      }
      return { changed: ugPipeRes.changed, placedDelta: ugPipeRes.placedDelta, reorientedDelta: 0 };
    }
    if (this.host.activeSmartUndergroundBeltDragSession) {
      const ugRes = this.host.capytorioEngine.stepSmartUndergroundBeltDrag(
        this.host.activeSmartUndergroundBeltDragSession,
        this.host.capytorioEngine.hoveredGx,
        this.host.capytorioEngine.hoveredGz
      );
      if (ugRes.changed) {
        this.host.pauseCapytorioStarterTutorialByInput();
        AudioService.playCapytorioPlace('belt', true);
        const resolvedTool = this.host.capytorioRuntime.resolveCapytorioPlaceableSpec(
          this.host.activeSmartUndergroundBeltDragSession.toolId
        );
        const tintHex = resolvedTool?.tintHex ?? 0xfacc15;
        const maxBursts = Math.min(4, ugRes.placedTiles.length);
        for (let i = 0; i < maxBursts; i++) {
          const tile = ugRes.placedTiles[i];
          this.host.vfxEngine?.emitBurst(
            capytorioGridToWorldX(tile.gx),
            0.48,
            capytorioGridToWorldZ(tile.gz),
            'citrus_burst',
            4,
            tintHex
          );
        }
        this.host.markCapytorioDirty();
        this.host.emitTelemetry();
      }
      return { changed: ugRes.changed, placedDelta: ugRes.placedDelta, reorientedDelta: 0 };
    }
    const res = this.host.capytorioEngine.stepSmartBeltDrag(
      this.host.activeSmartBeltDragSession!,
      this.host.capytorioEngine.hoveredGx,
      this.host.capytorioEngine.hoveredGz
    );
    if (res.changed) {
      this.host.pauseCapytorioStarterTutorialByInput();
      if (res.placedDelta > 0) {
        AudioService.playCapytorioPlace('belt', true);
      } else if (res.reorientedDelta > 0) {
        AudioService.playCapytorioRotate();
      }
      const resolvedTool = this.host.capytorioRuntime.resolveCapytorioPlaceableSpec(
        this.host.activeSmartBeltDragSession!.toolId
      );
      const tintHex = resolvedTool?.tintHex ?? 0xfacc15;
      const maxBursts = Math.min(4, res.changedTiles.length);
      for (let i = 0; i < maxBursts; i++) {
        const tile = res.changedTiles[i];
        this.host.vfxEngine?.emitBurst(
          capytorioGridToWorldX(tile.gx),
          0.45,
          capytorioGridToWorldZ(tile.gz),
          'citrus_burst',
          tile.kind === 'place' ? 4 : 3,
          tile.kind === 'place' ? tintHex : 0x38bdf8
        );
      }
      this.host.markCapytorioDirty();
      this.host.emitTelemetry();
    }
    return {
      changed: res.changed,
      placedDelta: res.placedDelta,
      reorientedDelta: res.reorientedDelta,
    };
  }

  public endCapytorioSmartBeltDrag(): {
    placedCount: number;
    reorientedCount: number;
    handledRail?: boolean;
    railMessage?: string;
  } {
    this.host.smartDragFollowActive = false;
    if (this.activeSmartRailDragOrigin && this.host.capytorioEngine) {
      const origin = this.activeSmartRailDragOrigin;
      const engine = this.host.capytorioEngine;
      const rn = engine.railNetwork;
      if (!engine.activeRailPlannerPreview) {
        this.refreshSmartRailDragPreview();
      }
      const preview = engine.activeRailPlannerPreview;
      this.activeSmartRailDragOrigin = null;

      // Factorio green-arrow single click: activate click-to-plan anchor without locking yet
      if (origin.startedOnArrow && !origin.moved && origin.anchoredDir16 !== undefined) {
        engine.railGhostLocked = false;
        engine.railGhostLockedTarget = null;
        this.lockedRailGhostOrigin = null;
        this.setRailPlannerAnchor({
          gx: origin.gx,
          gz: origin.gz,
          dir16: origin.anchoredDir16,
          elevated: Boolean(origin.anchoredElevated),
        });
        engine.railDir16 = origin.anchoredDir16;
        engine.railElevatedLayer = Boolean(origin.anchoredElevated);
        this.refreshRailPlannerPreview(origin.lastEndGx, origin.lastEndGz);
        AudioService.playCapytorioUiClick('pipette');
        this.host.emitCapytorioSnapshot();
        return {
          placedCount: 0,
          reorientedCount: 0,
          handledRail: true,
          railMessage:
            'Rail Planner anchored — click or drag target to position ghost rail ([R] Rotate, Build Rail [Enter])',
        };
      }

      if (!preview || !rn) {
        if (!origin.anchoredClickCommit) {
          this.setRailPlannerAnchor(null);
        }
        engine.railGhostLocked = false;
        engine.railGhostLockedTarget = null;
        this.lockedRailGhostOrigin = null;
        engine.activeRailPlannerPreview = null;
        this.host.emitCapytorioSnapshot();
        return { placedCount: 0, reorientedCount: 0, handledRail: true };
      }

      // Blueprint-style lock: keep the positioned ghost rail on-screen so player can rotate,
      // reposition, or toggle ground/elevated before clicking Build Rail [Enter].
      const endGx = preview.endGx ?? origin.lastEndGx;
      const endGz = preview.endGz ?? origin.lastEndGz;
      if (origin.anchoredDir16 !== undefined && (origin.anchoredClickCommit || origin.moved)) {
        this.lockedRailGhostOrigin = {
          mode: 'anchored',
          startGx: origin.gx,
          startGz: origin.gz,
          endGx: origin.lastEndGx,
          endGz: origin.lastEndGz,
          forceGhost: Boolean(origin.forceGhost || this.railGhostModeEnabled),
          anchoredDir16: origin.anchoredDir16,
          anchoredElevated: Boolean(origin.anchoredElevated),
        };
      } else if (!origin.moved || (origin.gx === origin.lastEndGx && origin.gz === origin.lastEndGz)) {
        this.lockedRailGhostOrigin = {
          mode: 'single',
          startGx: origin.gx,
          startGz: origin.gz,
          endGx: origin.gx,
          endGz: origin.gz,
          forceGhost: Boolean(origin.forceGhost || this.railGhostModeEnabled),
        };
      } else {
        this.lockedRailGhostOrigin = {
          mode: 'drag',
          startGx: origin.gx,
          startGz: origin.gz,
          endGx: origin.lastEndGx,
          endGz: origin.lastEndGz,
          forceGhost: Boolean(origin.forceGhost || this.railGhostModeEnabled),
        };
      }
      engine.railGhostLocked = true;
      engine.railGhostLockedTarget = { gx: endGx, gz: endGz };
      preview.locked = true;
      engine.activeRailPlannerPreview = preview;
      AudioService.playCapytorioUiClick('pipette');
      this.host.emitCapytorioSnapshot();

      const count = preview.pieces.length;
      const msg = !preview.valid
        ? preview.reason ?? 'Blocked rail path — click elsewhere or [R] Rotate'
        : `Ghost rail ready (${count} piece${count === 1 ? '' : 's'}) — [R] Rotate · Click Build Rail [Enter]`;
      return {
        placedCount: 0,
        reorientedCount: 0,
        handledRail: true,
        railMessage: msg,
      };
    }
    const finalizeAutoBatch = (placedCount: number, reorientedCount: number, noun: string) => {
      if (this.autoSmartDragBatchActive) {
        this.autoSmartDragBatchActive = false;
        if (this.host.capytorioEngine?.isInHistoryBatch()) {
          const label =
            placedCount > 0 && reorientedCount > 0
              ? `Place ${placedCount} & reorient ${reorientedCount} ${noun}s`
              : reorientedCount > 0
                ? `Reorient ${reorientedCount} ${noun}${reorientedCount === 1 ? '' : 's'}`
                : `Place ${placedCount} ${noun}${placedCount === 1 ? '' : 's'}`;
          this.host.capytorioEngine.commitHistoryBatch(label);
        }
      }
    };
    if (this.host.activeSmartPoleDragSession) {
      const placedCount = this.host.activeSmartPoleDragSession.placedCount;
      this.host.activeSmartPoleDragSession = null;
      this.autoSmartDragBatchActive = false;
      return { placedCount, reorientedCount: 0 };
    }
    if (this.host.activeSmartPipeDragSession) {
      const placedCount = this.host.activeSmartPipeDragSession.placedCount;
      this.host.activeSmartPipeDragSession = null;
      finalizeAutoBatch(placedCount, 0, 'pipe');
      return { placedCount, reorientedCount: 0 };
    }
    if (this.host.activeSmartUndergroundPipeDragSession) {
      const placedCount = this.host.activeSmartUndergroundPipeDragSession.placedCount;
      this.host.activeSmartUndergroundPipeDragSession = null;
      finalizeAutoBatch(placedCount, 0, 'underground pipe');
      return { placedCount, reorientedCount: 0 };
    }
    if (this.host.activeSmartUndergroundBeltDragSession) {
      const placedCount = this.host.activeSmartUndergroundBeltDragSession.placedCount;
      this.host.activeSmartUndergroundBeltDragSession = null;
      finalizeAutoBatch(placedCount, 0, 'belt');
      return { placedCount, reorientedCount: 0 };
    }
    const session = this.host.activeSmartBeltDragSession;
    this.host.activeSmartBeltDragSession = null;
    if (!session) {
      this.autoSmartDragBatchActive = false;
      return { placedCount: 0, reorientedCount: 0 };
    }
    finalizeAutoBatch(session.placedCount, session.reorientedCount, 'belt');
    return {
      placedCount: session.placedCount,
      reorientedCount: session.reorientedCount,
    };
  }

  public handleCapytorioDragDemolish(ndcX: number, ndcY: number): boolean {
    return this.host.handleCapytorioSecondaryClick(ndcX, ndcY);
  }

  public pipetteCapytorioAtCursor(): {
    tool: string;
    picked: boolean;
    label: string;
  } {
    if (!this.host.capytorioEngine || !this.host.capytorioRuntime) {
      return { tool: 'mine', picked: false, label: 'Capytorio loading...' };
    }
    if (this.host.capytorioEngine.clipboardToolState !== 'off') {
      if (this.blueprintStampDragActive) {
        this.endCapytorioBlueprintStampDrag();
      }
      this.host.capytorioEngine.clipboardToolState = 'off';
      this.host.capytorioEngine.clearBlueprintAnchor();
      this.host.capytorioEngine.previewSelectedKeys.clear();
      this.host.capytorioEngine.selectedTool = 'mine';
      AudioService.playCapytorioUiClick('tool');
      this.host.emitCapytorioSnapshot();
      return { tool: 'mine', picked: false, label: 'Cleared copy / paste mode' };
    }
    const res = this.host.capytorioEngine.pipetteAt(
      this.host.capytorioEngine.hoveredGx,
      this.host.capytorioEngine.hoveredGz
    );
    AudioService.playCapytorioUiClick('pipette');
    this.host.emitCapytorioSnapshot();
    const spec = this.host.capytorioRuntime.resolveCapytorioPlaceableSpec(res.tool);
    const label = res.picked
      ? `Picked ${spec?.name ?? res.tool}`
      : 'Cursor cleared -> Mine / Inspect [E]';
    return { tool: res.tool, picked: res.picked, label };
  }

  public returnToCapytorioBeacon(): void {
    if (this.host.currentMode !== 'capytorio') {
      this.host.switchMode('capytorio', true);
    }
    this.host.heroLocalPos.set(0, 0, 4.35);
    this.host.heroVelocity.set(0, 0, 0);
    this.host.resetDachshundTrail();
    this.host.snapCameraToCurrentZone();
    AudioService.playJump();
    this.host.emitCapytorioSnapshot();
    this.host.emitTelemetry();
  }

  public fuelCapytorioGenerator(gx: number, gz: number, maxAmount: number = 5): number {
    if (!this.host.capytorioEngine) return 0;
    const loaded = this.host.capytorioEngine.insertPocketFuelToGenerator(gx, gz, maxAmount);
    if (loaded > 0) {
      AudioService.playCapytorioFuelLoad();
      this.host.vfxEngine?.emitBurst(
        capytorioGridToWorldX(gx),
        1.2,
        capytorioGridToWorldZ(gz),
        'citrus_burst',
        8,
        0xf97316
      );
      this.host.capytorioEngine.evaluateMilestones(this.host.capytorioStepCallbacks);
      this.host.markCapytorioDirty();
      this.host.emitTelemetry();
    }
    return loaded;
  }

  public insertInputsCapytorioMachine(gx: number, gz: number, batches: number = 4): number {
    if (!this.host.capytorioEngine) return 0;
    const moved = this.host.capytorioEngine.insertPocketInputsForMachine(gx, gz, batches);
    if (moved > 0) {
      AudioService.playCapytorioPickup();
      if (!this.host.isCapytorioSimulationPaused?.()) {
        this.host.capytorioEngine.step(0.05, this.host.capytorioStepCallbacks);
      }
      this.host.markCapytorioDirty();
      this.host.emitTelemetry();
    }
    return moved;
  }

  public takeCapytorioLandingPadItems(itemId?: CapytorioItemId): number {
    if (!this.host.capytorioEngine) return 0;
    const taken = this.host.capytorioEngine.takeLandingPadItemsToPocket(itemId);
    if (taken > 0) {
      AudioService.playCapytorioPickup();
      this.host.vfxEngine?.emitBurst(
        capytorioGridToWorldX(0),
        0.9,
        capytorioGridToWorldZ(0),
        'citrus_burst',
        10,
        0x38bdf8
      );
      this.host.markCapytorioDirty();
      this.host.emitTelemetry();
    }
    return taken;
  }

  public depositCapytorioLandingPadItems(itemId?: CapytorioItemId): number {
    if (!this.host.capytorioEngine) return 0;
    const deposited = this.host.capytorioEngine.depositPocketItemsToLandingPad(itemId);
    if (deposited > 0) {
      AudioService.playCapytorioPickup();
      this.host.markCapytorioDirty();
      this.host.emitTelemetry();
    }
    return deposited;
  }

  public takeCapytorioKennelItems(
    gx: number,
    gz: number,
    itemId?: CapytorioItemId
  ): number {
    if (!this.host.capytorioEngine) return 0;
    const taken = this.host.capytorioEngine.takeKennelItemsToPocket(gx, gz, itemId);
    if (taken > 0) {
      AudioService.playCapytorioPickup();
      this.host.vfxEngine?.emitBurst(
        capytorioGridToWorldX(gx),
        1.1,
        capytorioGridToWorldZ(gz),
        'citrus_burst',
        10,
        0xfbbf24
      );
      this.host.markCapytorioDirty();
      this.host.emitTelemetry();
    }
    return taken;
  }

  public depositCapytorioKennelItems(
    gx: number,
    gz: number,
    itemId?: CapytorioItemId
  ): number {
    if (!this.host.capytorioEngine) return 0;
    const deposited = this.host.capytorioEngine.depositPocketItemToKennel(gx, gz, itemId);
    if (deposited > 0) {
      AudioService.playCapytorioPickup();
      this.host.markCapytorioDirty();
      this.host.emitTelemetry();
    }
    return deposited;
  }

  public depositCapytorioChestItem(
    gx: number,
    gz: number,
    itemId: CapytorioItemId,
    count?: number
  ): number {
    if (!this.host.capytorioEngine) return 0;
    const deposited = this.host.capytorioEngine.depositPocketItemToChest(gx, gz, itemId, count);
    if (deposited > 0) {
      AudioService.playCapytorioUiClick('tool');
      this.host.markCapytorioDirty();
      this.host.emitTelemetry();
    }
    return deposited;
  }

  public withdrawCapytorioChestItem(
    gx: number,
    gz: number,
    itemId: CapytorioItemId,
    count?: number
  ): number {
    if (!this.host.capytorioEngine) return 0;
    const taken = this.host.capytorioEngine.withdrawChestItemToPocket(gx, gz, itemId, count);
    if (taken > 0) {
      AudioService.playCapytorioPickup();
      this.host.markCapytorioDirty();
      this.host.emitTelemetry();
    }
    return taken;
  }

  public takeOutputsCapytorioMachine(gx: number, gz: number): number {
    if (!this.host.capytorioEngine) return 0;
    const taken = this.host.capytorioEngine.takeMachineOutputsToPocket(gx, gz);
    if (taken > 0) {
      AudioService.playCapytorioPickup();
      this.host.markCapytorioDirty();
      this.host.emitTelemetry();
    }
    return taken;
  }

  public launchCapytorioRocket(): {
    ok: boolean;
    reason?: string;
    rocketLaunches: number;
    foundedPlatformId?: string;
    deliveredCount?: number;
  } {
    const engine = this.host.capytorioEngine;
    if (!engine) return { ok: false, reason: 'Capytorio loading', rocketLaunches: 0 };
    const universe = this.host.capytorioUniverse ?? null;
    const rt: CapytorioRuntimeBundle | null = this.host.capytorioRuntime ?? null;
    const createSurfaceEngine =
      universe && rt ? this.createPlatformSurfaceEngineFactory(engine, universe, rt) : null;
    const res = engine.launchRocketManual(
      this.host.capytorioStepCallbacks,
      universe,
      createSurfaceEngine
    );
    if (res.ok) {
      AudioService.playJump();
      const zone = ZONE_LOCATIONS.capytorio;
      this.host.vfxEngine?.emitBurst(zone.x, 1.5, zone.z - 6.8, 'citrus_burst', 28, 0xfacc15);
      this.host.addCameraTrauma(0.5);
      this.host.markCapytorioDirty();
      this.host.emitTelemetry();
    }
    return res;
  }

  public toggleCapytorioAltMode(): boolean {
    if (!this.host.capytorioEngine) return false;
    const next = this.host.capytorioEngine.toggleAltMode();
    AudioService.playCapytorioUiClick(next ? 'alt_on' : 'alt_off');
    this.host.markCapytorioDirty();
    return next;
  }

  public copyCapytorioEntitySettingsAtTile(
    gx: number,
    gz: number
  ): { ok: boolean; label?: string; reason?: string } {
    if (!this.host.capytorioEngine) return { ok: false };
    const res = this.host.capytorioEngine.copyEntitySettingsAt(gx, gz);
    if (res.ok) {
      AudioService.playCapytorioSettings('copy');
      this.host.emitCapytorioSnapshot();
    }
    return res;
  }

  public pasteCapytorioEntitySettingsAtTile(
    gx: number,
    gz: number
  ): { ok: boolean; label?: string; reason?: string } {
    if (!this.host.capytorioEngine) return { ok: false };
    const res = this.host.capytorioEngine.pasteEntitySettingsAt(gx, gz);
    if (res.ok) {
      AudioService.playCapytorioSettings('paste');
      this.host.markCapytorioDirty();
    } else {
      AudioService.playCapytorioError();
    }
    return res;
  }

  public copyCapytorioEntitySettingsAtNdc(
    ndcX: number,
    ndcY: number
  ): { ok: boolean; label?: string; reason?: string } {
    if (!this.host.capytorioEngine) return { ok: false };
    const hit = this.host.raycastCapytorioGridFloat(ndcX, ndcY);
    const gx = hit ? hit.gx : this.host.capytorioEngine.hoveredGx;
    const gz = hit ? hit.gz : this.host.capytorioEngine.hoveredGz;
    this.host.capytorioEngine.hoveredGx = gx;
    this.host.capytorioEngine.hoveredGz = gz;
    return this.host.copyCapytorioEntitySettingsAtTile(gx, gz);
  }

  public pasteCapytorioEntitySettingsAtNdc(
    ndcX: number,
    ndcY: number
  ): { ok: boolean; label?: string; reason?: string } {
    if (!this.host.capytorioEngine) return { ok: false };
    const hit = this.host.raycastCapytorioGridFloat(ndcX, ndcY);
    const gx = hit ? hit.gx : this.host.capytorioEngine.hoveredGx;
    const gz = hit ? hit.gz : this.host.capytorioEngine.hoveredGz;
    this.host.capytorioEngine.hoveredGx = gx;
    this.host.capytorioEngine.hoveredGz = gz;
    return this.host.pasteCapytorioEntitySettingsAtTile(gx, gz);
  }

  public setCapytorioSplitterConfig(
    gx: number,
    gz: number,
    config: {
      inputPriority?: CapytorioSplitterPriority;
      outputPriority?: CapytorioSplitterPriority;
      filterItem?: CapytorioItemId | null;
    }
  ): boolean {
    if (!this.host.capytorioEngine) return false;
    const ok = this.host.capytorioEngine.setSplitterConfigAt(gx, gz, config);
    if (ok) {
      AudioService.playCapytorioUiClick('tool');
      this.host.markCapytorioDirty();
    }
    return ok;
  }

  public setCapytorioInserterConfig(
    gx: number,
    gz: number,
    config: {
      filterMode?: CapytorioInserterFilterMode;
      filters?: CapytorioItemId[];
      stackLimit?: number | null;
      spoilPriority?: 'none' | 'spoiled_first' | 'freshest_first';
    }
  ): boolean {
    if (!this.host.capytorioEngine) return false;
    const ok = this.host.capytorioEngine.setInserterConfigAt(gx, gz, config);
    if (ok) {
      AudioService.playCapytorioUiClick('tool');
      this.host.markCapytorioDirty();
    }
    return ok;
  }

  public setCapytorioPumpFilter(
    gx: number,
    gz: number,
    fluidId: import('../core/CapytorioData').CapytorioFluidId | null
  ): boolean {
    if (!this.host.capytorioEngine) return false;
    const ok = this.host.capytorioEngine.setPumpFilterAt(gx, gz, fluidId);
    if (ok) {
      AudioService.playCapytorioUiClick('tool');
      this.host.markCapytorioDirty();
    }
    return ok;
  }

  public setCapytorioChestSlotLimit(
    gx: number,
    gz: number,
    slotLimit: number | null
  ): boolean {
    if (!this.host.capytorioEngine) return false;
    const ok = this.host.capytorioEngine.setChestSlotLimitAt(gx, gz, slotLimit);
    if (ok) {
      AudioService.playCapytorioUiClick('tool');
      this.host.markCapytorioDirty();
    }
    return ok;
  }

  public enqueueCapytorioPocketCraft(
    recipeId: CapytorioRecipeId,
    batches: number = 1
  ): { ok: boolean; queuedBatches: number; reason?: string } {
    if (!this.host.capytorioEngine) return { ok: false, queuedBatches: 0, reason: 'Capytorio loading' };
    const res = this.host.capytorioEngine.enqueuePocketCraft(recipeId, batches);
    if (res.ok) {
      AudioService.playCapytorioCraftQueue('start');
      this.host.markCapytorioDirty();
      this.host.emitTelemetry();
    } else {
      AudioService.playCapytorioError();
    }
    return res;
  }

  public cancelCapytorioCraftQueueItem(uid: number): boolean {
    if (!this.host.capytorioEngine) return false;
    const res = this.host.capytorioEngine.cancelCraftQueueItem(uid);
    if (res.ok) {
      AudioService.playCapytorioCraftQueue('cancel');
      this.host.markCapytorioDirty();
    }
    return res.ok;
  }

  public popHeroSafelyToCapytorioSurface(preferredLocalX: number, preferredLocalZ: number): void {
    this.heroMovement.popHeroSafelyToCapytorioSurface(preferredLocalX, preferredLocalZ);
  }

  public tickCapytorio(dt: number) {
    profSubStart('capy_hero_camera');
    const zone = ZONE_LOCATIONS.capytorio;
    const prevLx = this.host.heroLocalPos.x;
    const prevLz = this.host.heroLocalPos.z;
    const prevSmartDragCamX = this.host.smartDragCamAnchorX;
    const prevSmartDragCamZ = this.host.smartDragCamAnchorZ;

    // Allow walking camera zoom to climb smoothly up to Low Earth Orbit (~260 km) without entering orbit,
    // while keeping on-foot walking speed comfortably bounded at the regional altitude ceiling.
    const maxCapytorioWalkZoom = Math.max(CAPYTORIO_ORBIT_HANDOFF_DIST, CAPYTORIO_WALK_MAX_ZOOM_DIST);
    if (this.host.capytorioObliqueZoomDist > maxCapytorioWalkZoom) {
      this.host.capytorioObliqueZoomDist = maxCapytorioWalkZoom;
    }

    // Holding Home on foot rapidly dives the camera back down to ground level (1.0x)
    // while the capybara sprints back up to touching the UFO.
    if (
      this.host.capytorioWalkHomeFastDiveHeld &&
      this.host.ufoFlightState.phase === 'parked_on_ground' &&
      this.host.getCapytorioCameraMode() === 'oblique'
    ) {
      const curDist = this.host.capytorioObliqueZoomDist;
      if (curDist > 1.005) {
        const diveRate = curDist > 500 ? 7.6 : curDist > 18 ? 6.2 : 4.8;
        const nextDist = curDist * Math.exp(-diveRate * dt);
        if (nextDist <= 1.015) {
          this.host.capytorioObliqueZoomDist = 1.0;
          this.host.settings.cameraDistance = 1.0;
        } else {
          this.host.capytorioObliqueZoomDist = nextDist;
          if (nextDist <= 2.2) {
            this.host.settings.cameraDistance = Math.round(nextDist * 100) / 100;
          }
        }
      }
    }

    const walkAltitudeRadius =
      this.host.getCapytorioCameraMode() === 'oblique'
        ? Math.min(
            evaluateCapytorioAltitudePose(this.host.capytorioObliqueZoomDist).altitudeRadius,
            80 * CAPYTORIO_OBLIQUE_BASE_RADIUS_M
          )
        : 26;
    const capySwimSpeedMult = this.host.heroWaterSwimState.phase === 'swimming' ? 0.82 : 1.0;
    const equipmentWalkMult =
      this.host.capytorioEngine?.getHeroWalkSpeedMultiplierFromEquipment() ?? 1.0;
    const surfaceTileWalkMult =
      this.host.heroWaterSwimState.phase === 'swimming'
        ? 1.0
        : (this.host.capytorioEngine?.getTileWalkSpeedMultiplierAt(
            this.host.heroLocalPos.x,
            this.host.heroLocalPos.z
          ) ?? 1.0);
    const moveSpeed =
      computeCapytorioWalkSpeedForAltitude(walkAltitudeRadius, 10.5) *
      this.host.getEffectiveSpeedMultiplier() *
      capySwimSpeedMult *
      equipmentWalkMult *
      surfaceTileWalkMult;
    const preMoveHeroLx = this.host.heroLocalPos.x;
    const preMoveHeroLz = this.host.heroLocalPos.z;

    const simPaused = Boolean(this.host.isCapytorioSimulationPaused?.());
    const tutorialRunner = this.host.capytorioStarterTutorial;
    const tutorialStatus = tutorialRunner ? tutorialRunner.getStatus() : 'idle';
    const tutorialActive = !simPaused && tutorialRunner !== null && tutorialStatus === 'running';
    const tutorialDistancePaused =
      !simPaused && tutorialRunner !== null && tutorialStatus === 'paused_by_distance';
    const tutorialInteractive = tutorialActive || tutorialDistancePaused;
    const tutorialSimSpeed = tutorialActive ? tutorialRunner.getSpeed() : 1;

    const pendingTransit = this.pendingPlanetTutorialTransit;
    if (
      pendingTransit &&
      pendingTransit.stage === 'flying_to_planet' &&
      !pendingTransit.completing &&
      !this.host.seamlessZoomActive &&
      this.host.currentMode === 'capytorio' &&
      this.host.ufoFlightState.phase === 'parked_on_ground' &&
      (this.physicalSurfaceId === pendingTransit.planetKind ||
        this.host.activeCapytorioPlanetId === pendingTransit.planetKind)
    ) {
      void this.completePendingPlanetTutorialTransit(pendingTransit);
    }

    if (this.host.capytorioEngine) {
      this.host.capytorioEngine.setHeroRuntimeState(
        this.host.heroLocalPos.x,
        this.host.heroLocalPos.z
      );
      this.host.capytorioEngine.sausageDogSystem?.setAutopilotTutorialActive(
        tutorialActive && !this.host.capytorioEngine.bioTutorialActive
      );
      if (tutorialInteractive) {
        this.ensureTutorialInspectToolActive();
      }
    }

    const embarkedVehicleBeforeStep =
      this.host.capytorioEngine?.vehicleSystem?.getEmbarkedVehicle() ?? null;
    const embarkedTrainBeforeStep =
      this.host.capytorioEngine?.getEmbarkedTrain() ?? null;
    const isDrivingVehicle = embarkedVehicleBeforeStep !== null;
    const isDrivingTrain = embarkedTrainBeforeStep !== null;
    const isDrivingAny = isDrivingVehicle || isDrivingTrain;

    if (tutorialActive && !this.wasTutorialActive) {
      if (!this.tutorialUserZoomOverride) {
        const curZoom = this.host.capytorioObliqueZoomDist;
        this.tutorialAutoBaseZoomDist = Math.max(
          TUTORIAL_AUTO_FRAME_MIN_ZOOM_DIST,
          Number.isFinite(curZoom) && curZoom > 0 ? curZoom : TUTORIAL_AUTO_FRAME_MIN_ZOOM_DIST
        );
        this.tutorialBuildZoomDist = Math.max(
          this.tutorialBuildZoomDist,
          this.tutorialAutoBaseZoomDist
        );
      }
      this.tutorialTravelZoomActive = false;
    } else if (!tutorialActive && this.wasTutorialActive) {
      this.tutorialTravelZoomActive = false;
    }
    this.wasTutorialActive = tutorialActive;
    if (tutorialActive) {
      this.tutorialElapsedSec += dt;
    }

    const viewingRemoteSurface = this.isHeroHiddenByRemoteView();
    if (this.remoteViewActive) {
      this.boopHeld = false;
      this.boopHoldTimerSec = 0;
      if (this.heroPathActive) {
        this.cancelHeroPath();
      }
      const hasManualPan =
        Math.abs(this.host.moveInput.x) > 0.04 || Math.abs(this.host.moveInput.z) > 0.04;
      if (hasManualPan) {
        this.remoteCamTargetLocalX = null;
        this.remoteCamTargetLocalZ = null;
        const panSpeed = computeCapytorioWalkSpeedForAltitude(
          this.host.getCapytorioCameraMode() === 'oblique'
            ? evaluateCapytorioAltitudePose(this.host.capytorioObliqueZoomDist).altitudeRadius
            : 26,
          18.0
        );
        this.remoteCamLocalX += this.host.moveInput.x * panSpeed * dt;
        this.remoteCamLocalZ += this.host.moveInput.z * panSpeed * dt;
      } else if (this.remoteCamTargetLocalX !== null && this.remoteCamTargetLocalZ !== null) {
        const dx = this.remoteCamTargetLocalX - this.remoteCamLocalX;
        const dz = this.remoteCamTargetLocalZ - this.remoteCamLocalZ;
        const distSq = dx * dx + dz * dz;
        if (distSq <= 0.0225) {
          this.remoteCamLocalX = this.remoteCamTargetLocalX;
          this.remoteCamLocalZ = this.remoteCamTargetLocalZ;
          this.remoteCamTargetLocalX = null;
          this.remoteCamTargetLocalZ = null;
        } else {
          const blend = 1 - Math.exp(-6.5 * Math.min(0.1, Math.max(0.001, dt)));
          this.remoteCamLocalX += dx * blend;
          this.remoteCamLocalZ += dz * blend;
        }
      }
      const nowAway = this.isActivelyRemoteViewing();
      if (nowAway !== this.lastRemoteAwayFromHero) {
        this.lastRemoteAwayFromHero = nowAway;
        this.emitCapytorioSnapshot();
      }
      if (viewingRemoteSurface) {
        this.host.heroCapy.visible = false;
      }
      this.host.applyPlayerMovementAndCamera(dt, 0, 11.5, 15.5);
    } else if (isDrivingVehicle) {
      this.boopHeld = false;
      this.boopHoldTimerSec = 0;
      if (this.heroPathActive) {
        this.cancelHeroPath();
      }
      this.host.heroCapy.visible = false;
      this.host.capytorioEngine?.setVehicleDriveInput(
        simPaused ? 0 : this.host.moveInput.x,
        simPaused ? 0 : this.host.moveInput.z,
        simPaused ? false : this.vehicleFireHeld
      );
    } else if (isDrivingTrain && embarkedTrainBeforeStep && this.host.capytorioEngine?.railNetwork) {
      this.boopHeld = false;
      this.boopHoldTimerSec = 0;
      if (this.heroPathActive) {
        this.cancelHeroPath();
      }
      this.host.heroCapy.visible = false;
      this.host.capytorioEngine.setVehicleDriveInput(0, 0, false);
      if (simPaused) {
        this.host.capytorioEngine.railNetwork.setTrainManualThrottle(embarkedTrainBeforeStep.id, 0);
      } else {
        // W/S (moveInput.z) drives manual throttle; A/D (moveInput.x) picks left/right junction branch
        const rawThrottle = -this.host.moveInput.z;
        const throttle = Math.abs(rawThrottle) > 0.08 ? Math.max(-1, Math.min(1, rawThrottle)) : 0;
        const steerBias: -1 | 0 | 1 =
          this.host.moveInput.x < -0.25
            ? -1
            : this.host.moveInput.x > 0.25
              ? 1
              : this.manualTrainTouchSteerBias;
        if (embarkedTrainBeforeStep.mode !== 'manual') {
          this.host.capytorioEngine.railNetwork.setTrainMode(embarkedTrainBeforeStep.id, 'manual');
        }
        this.host.capytorioEngine.railNetwork.setTrainManualThrottle(embarkedTrainBeforeStep.id, throttle);
        this.host.capytorioEngine.railNetwork.setTrainManualSteerBias(embarkedTrainBeforeStep.id, steerBias);
      }
    } else if (this.host.capytorioEngine) {
      this.host.capytorioEngine.setVehicleDriveInput(0, 0, false);
      if (this.boopHeld && !simPaused) {
        this.boopHoldTimerSec -= dt;
        if (this.boopHoldTimerSec <= 0) {
          this.fireHeroWeaponOrBoop();
          this.boopHoldTimerSec = 0.13;
        }
      }
    }

    if (this.remoteViewActive || isDrivingAny) {
      // Remote View camera panning or Vehicle / Train kinematics (stepped inside capytorioEngine.step()); skip on-foot walk/swim.
      // Keep Space Ship / Space Platform autopilot tutorials ticking cleanly while in Remote View (zero per-frame allocations).
      if (
        this.remoteViewActive &&
        !isDrivingAny &&
        tutorialActive &&
        tutorialRunner &&
        (this.activeTutorialKind === 'space_ship' ||
          this.activeTutorialKind === 'booped_planet' ||
          this.viewedSurfaceId.startsWith('space_platform'))
      ) {
        profSubStart('capy_tutorial_tick');
        tutorialRunner.tick(dt);
        profSubEnd('capy_tutorial_tick');
      }
    } else if (this.host.heroTunnelTransit.active) {
      if (this.heroPathActive) this.cancelHeroPath();
      // Underground belt transit drives heroLocalPos smoothly at exact item speed below
      this.host.resetCapyLegs(this.host.heroCapy, dt);
    } else if (tutorialInteractive && tutorialRunner) {
      if (this.heroPathActive) this.cancelHeroPath();
      const hasManualMove = Math.hypot(this.host.moveInput.x, this.host.moveInput.z) > 0.04;
      const isAirborneOrUfo = this.host.ufoFlightState.phase !== 'parked_on_ground';
      const beacon = tutorialRunner.getTargetBeacon();
      const walkTarget = tutorialRunner.getWalkTarget();
      let distToActionM = 0;
      if (beacon) {
        distToActionM = Math.hypot(
          beacon.gx * CAPYTORIO_TILE_SIZE - this.host.heroLocalPos.x,
          beacon.gz * CAPYTORIO_TILE_SIZE - this.host.heroLocalPos.z
        );
      } else if (walkTarget) {
        distToActionM = Math.hypot(
          walkTarget.localX - this.host.heroLocalPos.x,
          walkTarget.localZ - this.host.heroLocalPos.z
        );
      }

      const proximityAction = stepTutorialInteractiveProximity(
        this.tutorialProximityState,
        tutorialStatus,
        hasManualMove,
        isAirborneOrUfo,
        distToActionM,
        dt
      );

      if (proximityAction === 'pause_manual') {
        this.tutorialTravelZoomActive = false;
        tutorialRunner.pauseByManualInput();
        this.host.applyPlayerMovementAndCamera(dt, moveSpeed, 11.5, 15.5);
      } else if (proximityAction === 'pause_distance') {
        this.tutorialTravelZoomActive = false;
        tutorialRunner.pauseByDistance();
        this.host.applyPlayerMovementAndCamera(dt, moveSpeed, 11.5, 15.5);
        this.host.callbacks.onModeNotification?.(
          'Tutorial paused · Return near the pulsing beacon to auto-resume'
        );
      } else if (proximityAction === 'paused_distance_wait') {
        this.tutorialTravelZoomActive = false;
        this.host.applyPlayerMovementAndCamera(dt, moveSpeed, 11.5, 15.5);
      } else if (proximityAction === 'auto_resume') {
        this.host.capytorioWalkHomeActive = false;
        this.ensureTutorialInspectToolActive();
        tutorialRunner.resume();
        this.host.resetCapyLegs(this.host.heroCapy, dt);
        this.host.callbacks.onModeNotification?.('Tutorial resumed');
      } else if (proximityAction === 'manual_move_while_running') {
        // Player is moving freely around the active tutorial area to look & inspect
        this.tutorialTravelZoomActive = false;
        this.host.capytorioWalkHomeActive = false;
        this.host.applyPlayerMovementAndCamera(dt, moveSpeed, 11.5, 15.5);
        profSubStart('capy_tutorial_tick');
        tutorialRunner.tick(dt);
        profSubEnd('capy_tutorial_tick');
      } else if (proximityAction === 'manual_idle_while_running') {
        // Short breather after stopping nearby so player can comfortably tap/inspect
        this.tutorialTravelZoomActive = false;
        this.host.resetCapyLegs(this.host.heroCapy, dt);
        profSubStart('capy_tutorial_tick');
        tutorialRunner.tick(dt);
        profSubEnd('capy_tutorial_tick');
      } else {
        this.host.capytorioWalkHomeActive = false;
        const isOblique = this.host.getCapytorioCameraMode() === 'oblique';
        let dx = 0;
        let dz = 0;
        let dist = 0;
        let remainingMeters = 0;
        if (walkTarget) {
          dx = walkTarget.localX - this.host.heroLocalPos.x;
          dz = walkTarget.localZ - this.host.heroLocalPos.z;
          dist = Math.hypot(dx, dz);
          remainingMeters =
            typeof walkTarget.remainingMeters === 'number' &&
            Number.isFinite(walkTarget.remainingMeters)
              ? Math.max(dist, walkTarget.remainingMeters)
              : dist;
        }
        if (!this.tutorialUserZoomOverride && isOblique) {
          this.tutorialBuildZoomDist = computeTutorialActionFramingZoomDist(
            this.tutorialBuildZoomDist,
            this.tutorialAutoBaseZoomDist,
            this.host.heroLocalPos.x,
            this.host.heroLocalPos.z,
            walkTarget ? walkTarget.localX : this.host.heroLocalPos.x,
            walkTarget ? walkTarget.localZ : this.host.heroLocalPos.z,
            walkTarget !== null,
            this.tutorialRecentActionX,
            this.tutorialRecentActionZ,
            this.tutorialRecentActionTimeSec,
            this.tutorialRecentActionCount,
            this.tutorialElapsedSec,
            dt,
            tutorialSimSpeed
          );
        }
        const zoomStep = stepTutorialTravelZoomAndWalkSpeed(
          this.host.capytorioObliqueZoomDist,
          this.tutorialBuildZoomDist,
          remainingMeters,
          this.tutorialTravelZoomActive,
          dt,
          tutorialSimSpeed,
          isOblique,
          this.tutorialTravelZoomScratch,
          this.tutorialUserZoomOverride
        );
        const wasZoomActive = this.tutorialTravelZoomActive;
        this.tutorialTravelZoomActive = zoomStep.travelZoomActive;
        if (!this.tutorialUserZoomOverride && isOblique) {
          if (wasZoomActive || zoomStep.travelZoomActive) {
            this.host.capytorioObliqueZoomDist = zoomStep.nextZoomDist;
          } else {
            const curZ = this.host.capytorioObliqueZoomDist;
            const targetZ = this.tutorialBuildZoomDist;
            if (Math.abs(targetZ - curZ) > 0.008) {
              const rate = targetZ > curZ ? 2.6 : 0.7;
              const blend = 1 - Math.exp(-rate * Math.min(0.1, dt) * Math.max(0.65, Math.min(2.0, tutorialSimSpeed)));
              this.host.capytorioObliqueZoomDist = curZ + (targetZ - curZ) * blend;
            }
          }
        }

        if (walkTarget && dist > 0.25) {
          const autopilotWalkSpeed = computeTutorialAutopilotWalkSpeed(
            Math.max(moveSpeed, zoomStep.walkSpeedMetersPerSec),
            tutorialSimSpeed
          );
          const stepDist = Math.min(dist, autopilotWalkSpeed * dt);
          this.host.heroLocalPos.x += (dx / dist) * stepDist;
          this.host.heroLocalPos.z += (dz / dist) * stepDist;
          this.host.heroYaw = Math.atan2(dx, dz);
          this.host.heroCapy.rotation.y = this.host.heroYaw;
          const legTempo = Math.min(26, 14 * Math.max(1, autopilotWalkSpeed / 11.5));
          this.host.animateCapyLegs(this.host.heroCapy, dt, legTempo, 1);
        } else {
          this.host.resetCapyLegs(this.host.heroCapy, dt);
        }
        profSubStart('capy_tutorial_tick');
        tutorialRunner.tick(dt);
        profSubEnd('capy_tutorial_tick');
      }
    } else if (this.host.capytorioWalkHomeActive) {
      if (this.heroPathActive) {
        this.heroPathActive = false;
        this.heroPathLen = 0;
        this.heroPathIdx = 0;
      }
      const isTutorialUfoWalk =
        this.pendingPlanetTutorialTransit?.stage === 'walking_to_ufo';
      const hasManualMove =
        !isTutorialUfoWalk && Math.hypot(this.host.moveInput.x, this.host.moveInput.z) > 0.04;
      if (hasManualMove || this.host.ufoFlightState.phase !== 'parked_on_ground') {
        this.host.capytorioWalkHomeActive = false;
        this.walkHomePathActive = false;
        this.heroPathHasMoreLegs = false;
        this.host.syncUfoDomDataset();
        this.host.emitTelemetry();
        this.host.applyPlayerMovementAndCamera(dt, moveSpeed, 11.5, 15.5);
      } else {
        const target = resolveCapytorioWalkHomeTarget(
          this.host.ufoFlightState.site,
          CAPYTORIO_WORLD_ORIGIN_X,
          CAPYTORIO_WORLD_ORIGIN_Z,
          this.host.capytorioWalkHomeTargetScratch
        );
        const dx = target.targetLocalX - this.host.heroLocalPos.x;
        const dz = target.targetLocalZ - this.host.heroLocalPos.z;
        const distToUfo = Math.hypot(dx, dz);
        if (distToUfo <= CAPYTORIO_WALK_HOME_STOP_RADIUS) {
          this.host.capytorioWalkHomeActive = false;
          this.walkHomePathActive = false;
          this.heroPathHasMoreLegs = false;
          this.host.resetCapyLegs(this.host.heroCapy, dt);
          this.host.syncUfoDomDataset();
          this.host.emitTelemetry();
          const transit = this.pendingPlanetTutorialTransit;
          if (transit && transit.stage === 'walking_to_ufo') {
            transit.stage = 'flying_to_planet';
            this.host.callbacks.onCapytorioStarterTutorialUpdate?.(
              this.buildPendingPlanetTransitSnapshot(transit)
            );
            this.host.callbacks.onModeNotification?.(
              `Boarding UFO — flying to ${transit.planetName}...`
            );
            this.host.flyToCapytorioPlanet?.(transit.planetKind, { autoLand: true });
          } else {
            this.host.callbacks.onModeNotification?.(
              target.isOnLandingPad
                ? 'Arrived at Home UFO — press Board.'
                : 'Arrived at landed UFO — press Board.'
            );
          }
        } else {
          const runHomeSpeed = Math.max(moveSpeed * 2.1, 28.0);
          const invDist = 1 / Math.max(1e-4, distToUfo);
          const rimGoalX = target.targetLocalX - dx * invDist * 3.05;
          const rimGoalZ = target.targetLocalZ - dz * invDist * 3.05;
          const curTopoRev = this.host.capytorioEngine?.topologyRevision ?? -1;
          let needPlan =
            !this.walkHomePathActive ||
            this.heroPathIdx >= this.heroPathLen ||
            curTopoRev !== this.heroPathTopoRev;
          if (!needPlan) {
            this.heroPathStuckSec += dt;
            if (this.heroPathStuckSec >= 0.25) {
              const movedDist = Math.hypot(
                this.host.heroLocalPos.x - this.heroPathLastX,
                this.host.heroLocalPos.z - this.heroPathLastZ
              );
              this.heroPathLastX = this.host.heroLocalPos.x;
              this.heroPathLastZ = this.host.heroLocalPos.z;
              this.heroPathStuckSec = 0;
              if (movedDist < 0.18) {
                needPlan = true;
              }
            }
          }
          if (this.walkHomeReplanCooldownSec > 0) {
            this.walkHomeReplanCooldownSec = Math.max(0, this.walkHomeReplanCooldownSec - dt);
          }
          if (needPlan && this.host.capytorioEngine && this.walkHomeReplanCooldownSec <= 0) {
            this.walkHomePathActive = this.planNextHeroPathLeg(rimGoalX, rimGoalZ);
            if (!this.walkHomePathActive) {
              this.walkHomeReplanCooldownSec = 0.35;
            }
          }

          if (this.walkHomePathActive && this.heroPathIdx < this.heroPathLen) {
            const step = stepHeroPathMovement(
              this.host.heroLocalPos.x,
              this.host.heroLocalPos.z,
              this.host.heroYaw,
              this.heroPathX,
              this.heroPathZ,
              this.heroPathLen,
              this.heroPathIdx,
              runHomeSpeed,
              dt,
              this.heroPathStepScratch
            );
            this.heroPathIdx = step.nextIndex;
            if (step.moved) {
              this.host.heroLocalPos.x = step.nextX;
              this.host.heroLocalPos.z = step.nextZ;
              this.host.heroYaw = step.yaw;
              this.host.heroCapy.rotation.y = this.host.heroYaw;
              this.host.animateCapyLegs(this.host.heroCapy, dt, 18, 1);
            } else {
              this.host.resetCapyLegs(this.host.heroCapy, dt);
            }
            if (step.arrived) {
              this.walkHomePathActive = false;
            }
          } else {
            const remainingToRim = Math.max(0.05, distToUfo - 2.82);
            const stepDist = Math.min(remainingToRim, runHomeSpeed * dt);
            this.host.heroLocalPos.x += dx * invDist * stepDist;
            this.host.heroLocalPos.z += dz * invDist * stepDist;
            this.host.heroYaw = Math.atan2(dx, dz);
            this.host.heroCapy.rotation.y = this.host.heroYaw;
            this.host.animateCapyLegs(this.host.heroCapy, dt, 18, 1);
          }
        }
      }
    } else if (
      this.host.smartDragFollowActive &&
      (this.host.activeSmartPipeDragSession !== null ||
        this.host.activeSmartBeltDragSession !== null ||
        this.host.activeSmartUndergroundBeltDragSession !== null ||
        this.host.activeSmartUndergroundPipeDragSession !== null ||
        this.host.activeSmartPoleDragSession !== null ||
        this.activeSmartRailDragOrigin !== null) &&
      this.host.capytorioEngine &&
      this.host.ufoFlightState.phase === 'parked_on_ground'
    ) {
      if (this.heroPathActive) this.cancelHeroPath();
      const hasManualMove = Math.hypot(this.host.moveInput.x, this.host.moveInput.z) > 0.04;
      const cursorLocalX = this.host.capytorioEngine.hoveredGx * CAPYTORIO_TILE_SIZE;
      const cursorLocalZ = this.host.capytorioEngine.hoveredGz * CAPYTORIO_TILE_SIZE;
      if (hasManualMove) {
        this.host.applyPlayerMovementAndCamera(dt, moveSpeed, 11.5, 15.5);
        this.host.smartDragStartOffsetX = this.host.heroLocalPos.x - cursorLocalX;
        this.host.smartDragStartOffsetZ = this.host.heroLocalPos.z - cursorLocalZ;
        this.host.smartDragCamAnchorX = this.host.heroLocalPos.x;
        this.host.smartDragCamAnchorZ = this.host.heroLocalPos.z;
      } else {
        const follow = computeSmartDragHeroFollowStep(
          this.host.heroLocalPos.x,
          this.host.heroLocalPos.z,
          cursorLocalX,
          cursorLocalZ,
          this.host.smartDragPointerNdcX,
          this.host.smartDragPointerNdcY,
          moveSpeed,
          dt,
          this.host.smartDragFollowScratch,
          this.host.smartDragStartOffsetX,
          this.host.smartDragStartOffsetZ,
          this.host.isCapytorioSmartDragLocalBlocked
        );
        if (follow.shouldWalk) {
          this.host.heroLocalPos.x += follow.moveDx;
          this.host.heroLocalPos.z += follow.moveDz;
          this.host.heroYaw = follow.yaw;
          this.host.heroCapy.rotation.y = this.host.heroYaw;
          this.host.animateCapyLegs(this.host.heroCapy, dt, 16, 1);
        } else {
          this.host.resetCapyLegs(this.host.heroCapy, dt);
        }

        // Keep the oblique camera gliding strictly parallel along the unperturbed drag corridor
        // so obstacle detours never shift the camera sideways or bend a straight-line drag.
        const idealX = cursorLocalX + this.host.smartDragStartOffsetX;
        const idealZ = cursorLocalZ + this.host.smartDragStartOffsetZ;
        const camDx = idealX - this.host.smartDragCamAnchorX;
        const camDz = idealZ - this.host.smartDragCamAnchorZ;
        const camDist = Math.hypot(camDx, camDz);
        if (camDist > SMART_DRAG_RELATIVE_DEADZONE_M && camDist > 1e-4) {
          const edgeMag = Math.min(
            1,
            Math.max(Math.abs(this.host.smartDragPointerNdcX), Math.abs(this.host.smartDragPointerNdcY))
          );
          const edgeBoost = edgeMag > 0.5 ? Math.min(1, (edgeMag - 0.5) / 0.35) : 0;
          const distRamp = Math.min(1, (camDist - SMART_DRAG_RELATIVE_DEADZONE_M) / 5.0);
          const camSpeed = moveSpeed * (0.75 + 0.55 * distRamp + 0.55 * edgeBoost);
          const camStep = Math.min(
            Math.max(0, camDist - SMART_DRAG_RELATIVE_DEADZONE_M * 0.7),
            camSpeed * dt
          );
          if (camStep > 1e-4) {
            this.host.smartDragCamAnchorX += (camDx / camDist) * camStep;
            this.host.smartDragCamAnchorZ += (camDz / camDist) * camStep;
          }
        }
        const tetherDx = this.host.smartDragCamAnchorX - this.host.heroLocalPos.x;
        const tetherDz = this.host.smartDragCamAnchorZ - this.host.heroLocalPos.z;
        const tetherDist = Math.hypot(tetherDx, tetherDz);
        const maxTether = 8.0;
        if (tetherDist > maxTether && tetherDist > 1e-4) {
          const scale = maxTether / tetherDist;
          this.host.smartDragCamAnchorX = this.host.heroLocalPos.x + tetherDx * scale;
          this.host.smartDragCamAnchorZ = this.host.heroLocalPos.z + tetherDz * scale;
        }
      }
    } else if (this.heroPathActive) {
      const hasManualMove = Math.hypot(this.host.moveInput.x, this.host.moveInput.z) > 0.04;
      if (hasManualMove || this.host.ufoFlightState.phase !== 'parked_on_ground') {
        this.cancelHeroPath();
        this.host.applyPlayerMovementAndCamera(dt, moveSpeed, 11.5, 15.5);
      } else {
        const curTopoRev = this.host.capytorioEngine?.topologyRevision ?? -1;
        const topoChanged = curTopoRev !== this.heroPathTopoRev;
        let stallTriggered = false;
        if (!topoChanged) {
          this.heroPathStuckSec += dt;
          if (this.heroPathStuckSec >= 0.25) {
            const movedDist = Math.hypot(
              this.host.heroLocalPos.x - this.heroPathLastX,
              this.host.heroLocalPos.z - this.heroPathLastZ
            );
            this.heroPathLastX = this.host.heroLocalPos.x;
            this.heroPathLastZ = this.host.heroLocalPos.z;
            this.heroPathStuckSec = 0;
            if (movedDist < 0.14) {
              stallTriggered = true;
            } else {
              this.heroPathReplanCount = 0;
            }
          }
        }
        if (topoChanged || stallTriggered) {
          if (stallTriggered && this.heroPathReplanCount >= 4) {
            this.cancelHeroPath();
            this.host.resetCapyLegs(this.host.heroCapy, dt);
          } else if (!this.planNextHeroPathLeg(this.heroPathGoalX, this.heroPathGoalZ)) {
            this.cancelHeroPath();
            this.host.resetCapyLegs(this.host.heroCapy, dt);
          } else {
            this.heroPathReplanCount = stallTriggered ? this.heroPathReplanCount + 1 : 0;
          }
        }
        if (this.heroPathActive) {
          const step = stepHeroPathMovement(
            this.host.heroLocalPos.x,
            this.host.heroLocalPos.z,
            this.host.heroYaw,
            this.heroPathX,
            this.heroPathZ,
            this.heroPathLen,
            this.heroPathIdx,
            moveSpeed,
            dt,
            this.heroPathStepScratch
          );
          this.heroPathIdx = step.nextIndex;
          if (step.moved) {
            this.host.heroLocalPos.x = step.nextX;
            this.host.heroLocalPos.z = step.nextZ;
            this.host.heroYaw = step.yaw;
            this.host.heroCapy.rotation.y = this.host.heroYaw;
            this.host.animateCapyLegs(this.host.heroCapy, dt, 16, 1);
          } else {
            this.host.resetCapyLegs(this.host.heroCapy, dt);
          }
          if (step.arrived) {
            const remToGoal = Math.hypot(
              this.heroPathGoalX - this.host.heroLocalPos.x,
              this.heroPathGoalZ - this.host.heroLocalPos.z
            );
            if (
              this.heroPathHasMoreLegs &&
              remToGoal > HERO_PATH_ARRIVAL_RADIUS_M * 3 &&
              this.planNextHeroPathLeg(this.heroPathGoalX, this.heroPathGoalZ)
            ) {
              this.heroPathReplanCount = 0;
            } else {
              this.cancelHeroPath();
            }
          }
        }
      }
    } else {
      this.host.applyPlayerMovementAndCamera(dt, moveSpeed, 11.5, 15.5);
    }

    if (
      this.host.capytorioEngine &&
      this.host.ufoFlightState.phase === 'parked_on_ground' &&
      !this.remoteViewActive &&
      !isDrivingAny &&
      !tutorialInteractive &&
      !this.host.capytorioEngine.isHeroJetpackHoverActive() &&
      this.host.capytorioEngine.isCliffBlockedWorldLocal(
        this.host.heroLocalPos.x,
        this.host.heroLocalPos.z
      )
    ) {
      const nextX = this.host.heroLocalPos.x;
      const nextZ = this.host.heroLocalPos.z;
      const moveDx = nextX - preMoveHeroLx;
      const moveDz = nextZ - preMoveHeroLz;
      const moveLen = Math.hypot(moveDx, moveDz);
      let resolvedCliff = false;

      if (moveLen > 1e-4) {
        const baseAngle = Math.atan2(moveDz, moveDx);
        for (let si = 0; si < CLIFF_SLIDE_ANGLE_OFFSETS.length; si++) {
          const ang = baseAngle + CLIFF_SLIDE_ANGLE_OFFSETS[si];
          const candX = preMoveHeroLx + Math.cos(ang) * moveLen * 0.85;
          const candZ = preMoveHeroLz + Math.sin(ang) * moveLen * 0.85;
          if (!this.host.capytorioEngine.isCliffBlockedWorldLocal(candX, candZ)) {
            this.host.heroLocalPos.x = candX;
            this.host.heroLocalPos.z = candZ;
            resolvedCliff = true;
            break;
          }
        }
      }

      if (!resolvedCliff) {
        const xOk = !this.host.capytorioEngine.isCliffBlockedWorldLocal(nextX, preMoveHeroLz);
        const zOk = !this.host.capytorioEngine.isCliffBlockedWorldLocal(preMoveHeroLx, nextZ);
        if (xOk) {
          this.host.heroLocalPos.z = preMoveHeroLz;
        } else if (zOk) {
          this.host.heroLocalPos.x = preMoveHeroLx;
        } else if (this.host.capytorioEngine.isCliffBlockedWorldLocal(preMoveHeroLx, preMoveHeroLz)) {
          const startGx = Math.round(preMoveHeroLx / CAPYTORIO_TILE_SIZE);
          const startGz = Math.round(preMoveHeroLz / CAPYTORIO_TILE_SIZE);
          let bestDistSq = Infinity;
          let escX = preMoveHeroLx;
          let escZ = preMoveHeroLz;
          for (let r = 1; r <= 3 && !resolvedCliff; r++) {
            for (let dz = -r; dz <= r; dz++) {
              for (let dx = -r; dx <= r; dx++) {
                if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
                const cx = (startGx + dx) * CAPYTORIO_TILE_SIZE;
                const cz = (startGz + dz) * CAPYTORIO_TILE_SIZE;
                if (this.host.capytorioEngine.isCliffBlockedWorldLocal(cx, cz)) continue;
                const dSq = (cx - preMoveHeroLx) ** 2 + (cz - preMoveHeroLz) ** 2;
                if (dSq < bestDistSq) {
                  bestDistSq = dSq;
                  escX = cx;
                  escZ = cz;
                  resolvedCliff = true;
                }
              }
            }
          }
          if (resolvedCliff) {
            const edx = escX - preMoveHeroLx;
            const edz = escZ - preMoveHeroLz;
            const eLen = Math.hypot(edx, edz);
            const pushStep = Math.min(eLen, Math.max(0.25, moveSpeed * dt));
            this.host.heroLocalPos.x = preMoveHeroLx + (edx / Math.max(1e-4, eLen)) * pushStep;
            this.host.heroLocalPos.z = preMoveHeroLz + (edz / Math.max(1e-4, eLen)) * pushStep;
          } else {
            this.host.heroLocalPos.x = preMoveHeroLx;
            this.host.heroLocalPos.z = preMoveHeroLz;
          }
        } else {
          this.host.heroLocalPos.x = preMoveHeroLx;
          this.host.heroLocalPos.z = preMoveHeroLz;
        }
      }
    }

    if (this.host.heroTunnelWarpCooldown > 0) {
      this.host.heroTunnelWarpCooldown = Math.max(0, this.host.heroTunnelWarpCooldown - dt);
      if (this.host.heroTunnelWarpCooldown <= 0) {
        this.host.heroLastTunnelExitId = -1;
      }
    }

    this.host.syncCapytorioConfigMultipliers();
    if (!this.host.capytorioEngine) {
      _beltVelScratch[0] = 0;
      _beltVelScratch[1] = 0;
      void this.host.ensureCapytorioLoaded();
    }

    let inserterPickupHandledMovement = false;
    if (this.host.heroInserterPickup.active) {
      if (simPaused) {
        inserterPickupHandledMovement = this.host.heroInserterPickup.holdingHero;
      } else {
      const inserterStillValid = Boolean(
        this.host.capytorioEngine &&
          this.host.ufoFlightState.phase === 'parked_on_ground' &&
          !tutorialActive &&
          !this.host.heroTunnelTransit.active &&
          this.host.capytorioEngine.isInserterValidForHeroPickup(
            this.host.heroInserterPickup.inserterId,
            this.host.heroInserterPickup.inserterGx,
            this.host.heroInserterPickup.inserterGz,
            this.host.heroInserterPickup.inserterDir
          )
      );
      const cancelRequested =
        Math.hypot(this.host.moveInput.x, this.host.moveInput.z) > 0.15 ||
        this.host.isJumping ||
        this.host.isGroundPounding ||
        this.host.heroDashActiveTimer > 0 ||
        tutorialActive ||
        this.host.ufoFlightState.phase !== 'parked_on_ground' ||
        this.host.heroTunnelTransit.active;

      stepInserterHeroPickup(this.host.heroInserterPickup, dt, inserterStillValid, cancelRequested);

      if (this.host.capytorioEngine) {
        const pose = this.host.capytorioEngine.heroPlayfulInserterPose;
        pose.active = this.host.heroInserterPickup.active;
        pose.inserterId = this.host.heroInserterPickup.inserterId;
        pose.armLocalX = this.host.heroInserterPickup.armLocalX;
        pose.armLocalY = this.host.heroInserterPickup.armLocalY;
        pose.armLocalZ = this.host.heroInserterPickup.armLocalZ;
        pose.jawClamped = this.host.heroInserterPickup.jawClamped;
      }

      if (this.host.heroInserterPickup.justGrabbed) {
        AudioService.playCapytorioPickup();
        this.host.vfxEngine?.emitBurst(
          zone.x + this.host.heroInserterPickup.heroLocalX,
          0.45,
          zone.z + this.host.heroInserterPickup.heroLocalZ,
          'turf_dust',
          4
        );
      }

      if (this.host.heroInserterPickup.justAborted) {
        if (this.host.heroCapy.userData.head) {
          this.host.heroCapy.userData.head.rotation.set(0, 0, 0);
        }
        if (this.host.heroCapy.userData.lodTier >= 2) {
          this.host.heroCapy.userData.earL.rotation.z = -0.32;
          this.host.heroCapy.userData.earR.rotation.z = 0.32;
        }
        this.host.isJumping = false;
        this.host.popHeroSafelyToCapytorioSurface(
          this.host.heroInserterPickup.heroLocalX,
          this.host.heroInserterPickup.heroLocalZ
        );
        inserterPickupHandledMovement = true;
      } else if (this.host.heroInserterPickup.justDropped) {
        if (this.host.heroCapy.userData.head) {
          this.host.heroCapy.userData.head.rotation.set(0, 0, 0);
        }
        if (this.host.heroCapy.userData.lodTier >= 2) {
          this.host.heroCapy.userData.earL.rotation.z = -0.32;
          this.host.heroCapy.userData.earR.rotation.z = 0.32;
        }
        this.host.heroLocalPos.set(
          this.host.heroInserterPickup.dropWorldX,
          0,
          this.host.heroInserterPickup.dropWorldZ
        );
        this.host.heroVelocity.set(0, 0, 0);
        this.host.isGrounded = true;
        this.host.isJumping = false;
        this.host.heroCapy.visible = true;
        this.host.heroPipeHopTimer = 0.001;
        this.host.heroPipeHopDuration = 0.18;
        this.host.heroLastHandledInserterId = this.host.heroInserterPickup.inserterId;
        this.host.heroLastHandledDropX = this.host.heroInserterPickup.dropWorldX;
        this.host.heroLastHandledDropZ = this.host.heroInserterPickup.dropWorldZ;
        this.host.heroInserterIdleTimer = 0;
        AudioService.playFootstep('turf');
        this.host.vfxEngine?.emitBurst(
          zone.x + this.host.heroLocalPos.x,
          0.22,
          zone.z + this.host.heroLocalPos.z,
          'turf_dust',
          5
        );
        inserterPickupHandledMovement = true;
      } else if (this.host.heroInserterPickup.holdingHero) {
        this.host.heroLocalPos.set(
          this.host.heroInserterPickup.heroLocalX,
          0,
          this.host.heroInserterPickup.heroLocalZ
        );
        this.host.heroVelocity.set(0, 0, 0);
        this.host.isGrounded = false;
        this.host.isJumping = false;
        this.host.heroCapy.visible = true;
        this.host.heroYaw = this.host.heroInserterPickup.heroYaw;
        this.host.heroCapy.rotation.y = this.host.heroYaw;
        this.host.animateCapyLegs(this.host.heroCapy, dt, 15, 1, 0, false, true);
        inserterPickupHandledMovement = true;
      }
      }
    } else if (this.host.capytorioEngine?.heroPlayfulInserterPose.active) {
      this.host.capytorioEngine.heroPlayfulInserterPose.active = false;
      this.host.capytorioEngine.heroPlayfulInserterPose.inserterId = -1;
    }

    if (this.host.heroTunnelTransit.active) {
      this.heroBeltIdleDragSec = 0;
      if (!simPaused) {
      const exitM = this.host.capytorioEngine?.getMachineAt(
        this.host.heroTunnelTransit.exitGx,
        this.host.heroTunnelTransit.exitGz
      );
      const exitStillValid = Boolean(
        this.host.capytorioEngine &&
          this.host.ufoFlightState.phase === 'parked_on_ground' &&
          !tutorialActive &&
          exitM &&
          exitM.id === this.host.heroTunnelTransit.exitId &&
          exitM.type === 'tunnel' &&
          exitM.dir === this.host.heroTunnelTransit.dir
      );
      const attemptingToMoveInTunnel =
        Math.hypot(this.host.moveInput.x, this.host.moveInput.z) > 0.04 ||
        this.host.isJumping ||
        this.host.heroDashActiveTimer > 0;
      const forceEject =
        tutorialActive || this.host.ufoFlightState.phase !== 'parked_on_ground';
      this.host.isJumping = false;

      stepUndergroundBeltTransit(
        this.host.heroTunnelTransit,
        dt,
        exitStillValid,
        forceEject,
        attemptingToMoveInTunnel
      );

      const tDir = this.host.heroTunnelTransit.dir;
      const tDx = tDir === 1 ? 1 : tDir === 3 ? -1 : 0;
      const tDz = tDir === 2 ? 1 : tDir === 0 ? -1 : 0;
      this.host.heroYaw = Math.atan2(tDx, tDz);
      this.host.heroCapy.rotation.y = this.host.heroYaw;

      if (this.host.heroTunnelTransit.justAborted) {
        this.host.popHeroSafelyToCapytorioSurface(
          this.host.heroTunnelTransit.localX,
          this.host.heroTunnelTransit.localZ
        );
      } else if (this.host.heroTunnelTransit.justExited) {
        this.host.heroLocalPos.set(this.host.heroTunnelTransit.localX, 0, this.host.heroTunnelTransit.localZ);
        this.host.heroVelocity.set(0, 0, 0);
        this.host.heroCapy.visible = true;
        this.host.heroTunnelDustTimer = 0;
        this.host.heroPipeHopTimer = 0.001;
        this.host.heroPipeHopDuration = 0.24;
        this.host.heroTunnelWarpCooldown = 0.45;
        this.host.heroLastTunnelExitId = this.host.heroTunnelTransit.exitId;
        AudioService.playJump();
        this.host.vfxEngine?.emitBurst(
          zone.x + this.host.heroLocalPos.x,
          0.25,
          zone.z + this.host.heroLocalPos.z,
          'turf_dust',
          5
        );
      } else {
        this.host.heroLocalPos.set(this.host.heroTunnelTransit.localX, 0, this.host.heroTunnelTransit.localZ);
        this.host.heroVelocity.set(0, 0, 0);
        this.host.isGrounded = true;
        this.host.heroCapy.visible = !this.host.heroTunnelTransit.hiddenUnderground;
        if (this.host.heroTunnelTransit.hiddenUnderground) {
          this.host.heroTunnelDustTimer += dt;
          if (this.host.heroTunnelDustTimer >= 0.18) {
            this.host.heroTunnelDustTimer -= 0.18;
            this.host.vfxEngine?.emitBurst(
              zone.x + this.host.heroLocalPos.x,
              0.12,
              zone.z + this.host.heroLocalPos.z,
              'turf_dust',
              2
            );
          }
        }
      }
      }
    } else if (!inserterPickupHandledMovement && !isDrivingAny && !this.remoteViewActive) {
      if (
        this.host.ufoFlightState.phase === 'parked_on_ground' &&
        !this.host.heroCapy.visible &&
        !this.isHeroHiddenByRemoteView()
      ) {
        this.host.heroCapy.visible = true;
      }

      const invDt = 1 / Math.max(0.001, dt);
      const heroWalkVx = (this.host.heroLocalPos.x - prevLx) * invDt;
      const heroWalkVz = (this.host.heroLocalPos.z - prevLz) * invDt;
      const heroBeltImmune = Boolean(this.host.capytorioEngine?.isHeroBeltImmune());
      if (this.host.capytorioEngine) {
        if (simPaused) {
          _beltVelScratch[0] = 0;
          _beltVelScratch[1] = 0;
        } else if (tutorialActive || heroBeltImmune) {
          _beltVelScratch[0] = 0;
          _beltVelScratch[1] = 0;
        } else {
          this.host.capytorioEngine.getBeltMomentumAtLocalPos(
            prevLx,
            prevLz,
            _beltVelScratch,
            heroWalkVx,
            heroWalkVz
          );
        }
      }

      const hasActiveMoveInputForBelt =
        Math.hypot(this.host.moveInput.x, this.host.moveInput.z) > 0.04 ||
        this.host.heroDashActiveTimer > 0 ||
        this.host.isJumping ||
        this.host.isGroundPounding;
      const beltDragSpeed = Math.hypot(_beltVelScratch[0], _beltVelScratch[1]);

      const hasWings = this.host.stats.activeMutations.includes('wings');
      const jumpBoost =
        (hasWings ? 1.18 : 1.0) *
        (this.host.proceduralConfig.player.jumpImpulseMultiplier ?? 1.0);
      const dashVx = this.host.heroDashActiveTimer > 0 ? this.host.heroDashDirX * 14.5 : 0;
      const dashVz = this.host.heroDashActiveTimer > 0 ? this.host.heroDashDirZ * 14.5 : 0;
      const canJumpCap = this.host.coyoteGroundedTimer > 0 || this.host.isGrounded;
      const jumpImpCap = this.host.isJumping && canJumpCap ? 9.8 * jumpBoost : 0;
      if (jumpImpCap > 0) this.host.coyoteGroundedTimer = 0;

      _charStepInputScratch.wx = zone.x + prevLx;
      _charStepInputScratch.wy = this.host.heroLocalPos.y;
      _charStepInputScratch.wz = zone.z + prevLz;
      _charStepInputScratch.vx = 0;
      _charStepInputScratch.vy = this.host.heroVelocity.y;
      _charStepInputScratch.vz = 0;
      _charStepInputScratch.desiredMoveVx = heroWalkVx + dashVx + _beltVelScratch[0];
      _charStepInputScratch.desiredMoveVz = heroWalkVz + dashVz + _beltVelScratch[1];
      _charStepInputScratch.radius = 0.68;
      _charStepInputScratch.halfHeight = 0.25;
      _charStepInputScratch.jumpImpulseY = jumpImpCap;
      _charStepInputScratch.gravityScale = this.host.proceduralConfig.player.gravityScale ?? 1.0;
      _charStepInputScratch.dt = dt;
      this.host.physicsBridge.setActiveDistrict('capytorio');
      const phys = this.host.physicsBridge.stepContiguousCharacterAndWorld(
        _charStepInputScratch,
        0,
        this.host.hammerWorldScratch
      );

      this.host.isJumping = false;
      this.host.isGrounded = phys.grounded;
      this.host.isSwimmingInPool = phys.inFluid;
      this.host.coyoteGroundedTimer =
        phys.grounded || phys.inFluid ? 0.14 : Math.max(0, this.host.coyoteGroundedTimer - dt);
      this.host.heroLocalPos.set(phys.wx - zone.x, phys.wy, phys.wz - zone.z);
      profSubStart('capy_hero_collisions');
      this.host.resolveCapytorioHeroCollisions(zone.x, zone.z, prevLx, prevLz);
      profSubEnd('capy_hero_collisions');
      this.host.heroVelocity.y = phys.vy;
      if (this.host.isGroundPounding && (phys.grounded || phys.inFluid)) {
        this.host.handleGroundPoundImpact(
          zone.x + this.host.heroLocalPos.x,
          this.host.heroLocalPos.y,
          zone.z + this.host.heroLocalPos.z,
          phys.inFluid
        );
      }

      if (
        !simPaused &&
        this.host.isGrounded &&
        !hasActiveMoveInputForBelt &&
        !heroBeltImmune &&
        beltDragSpeed > 0.05
      ) {
        this.heroBeltIdleDragSec = Math.min(2.0, this.heroBeltIdleDragSec + dt);
      } else {
        this.heroBeltIdleDragSec = 0;
      }

      // 1. Underground belt tunnel transit: only allow entering when the Capybara is sitting idle on a belt
      // and gets dragged into the entry hood (walking/dashing/jumping across never sucks the player in).
      if (
        !simPaused &&
        this.host.capytorioEngine &&
        !tutorialActive &&
        this.host.ufoFlightState.phase === 'parked_on_ground' &&
        this.host.heroTunnelWarpCooldown <= 0 &&
        shouldHeroEnterUndergroundBelt(
          this.host.isGrounded,
          hasActiveMoveInputForBelt,
          heroBeltImmune,
          beltDragSpeed,
          this.heroBeltIdleDragSec
        ) &&
        this.host.capytorioEngine.findUndergroundBeltHeroExit(
          this.host.heroLocalPos.x,
          this.host.heroLocalPos.z,
          this.host.tunnelExitScratch
        ) &&
        this.host.tunnelExitScratch.exitId !== this.host.heroLastTunnelExitId
      ) {
        if (
          beginUndergroundBeltTransit(
            this.host.heroTunnelTransit,
            this.host.tunnelExitScratch.entryId,
            this.host.tunnelExitScratch.exitId,
            this.host.tunnelExitScratch.entryGx,
            this.host.tunnelExitScratch.entryGz,
            this.host.tunnelExitScratch.exitGx,
            this.host.tunnelExitScratch.exitGz,
            this.host.tunnelExitScratch.startX,
            this.host.tunnelExitScratch.startZ,
            this.host.tunnelExitScratch.x,
            this.host.tunnelExitScratch.z,
            this.host.tunnelExitScratch.dir,
            this.host.tunnelExitScratch.speedMetersPerSec
          )
        ) {
          this.heroBeltIdleDragSec = 0;
          resetWaterSwimState(this.host.heroWaterSwimState);
          this.host.heroPipeHopTimer = 0;
          this.host.heroTunnelDustTimer = 0;
          this.host.heroInserterIdleTimer = 0;
          const outDir = this.host.tunnelExitScratch.dir;
          const outDx = outDir === 1 ? 1 : outDir === 3 ? -1 : 0;
          const outDz = outDir === 2 ? 1 : outDir === 0 ? -1 : 0;
          this.host.heroYaw = Math.atan2(outDx, outDz);
          this.host.heroCapy.rotation.y = this.host.heroYaw;
          this.host.vfxEngine?.emitBurst(
            zone.x + this.host.tunnelExitScratch.startX,
            0.22,
            zone.z + this.host.tunnelExitScratch.startZ,
            'turf_dust',
            4
          );
        }
      }

      // 2. Playful idle inserter Easter egg: idling in front of an idle inserter for ~5s causes it to
      // pick up and relocate the Capybara into an empty adjacent tile for fun.
      if (
        this.host.heroLastHandledInserterId >= 0 &&
        Math.hypot(
          this.host.heroLocalPos.x - this.host.heroLastHandledDropX,
          this.host.heroLocalPos.z - this.host.heroLastHandledDropZ
        ) > 0.55
      ) {
        this.host.heroLastHandledInserterId = -1;
      }

      const frameMoveDist = Math.hypot(
        this.host.heroLocalPos.x - prevLx,
        this.host.heroLocalPos.z - prevLz
      );
      const heroStandingIdle =
        !simPaused &&
        Boolean(this.host.capytorioEngine) &&
        !tutorialActive &&
        this.host.ufoFlightState.phase === 'parked_on_ground' &&
        !this.host.heroTunnelTransit.active &&
        !this.host.heroInserterPickup.active &&
        !this.host.smartDragFollowActive &&
        this.host.heroWaterSwimState.phase === 'dry' &&
        this.host.isGrounded &&
        Math.hypot(this.host.moveInput.x, this.host.moveInput.z) <= 0.04 &&
        !this.host.isGroundPounding &&
        this.host.heroDashActiveTimer <= 0 &&
        frameMoveDist <= 0.03;

      if (
        heroStandingIdle &&
        this.host.capytorioEngine &&
        this.host.capytorioEngine.findIdleInserterForHero(
          this.host.heroLocalPos.x,
          this.host.heroLocalPos.z,
          this.host.heroLastHandledInserterId,
          this.host.inserterHeroTargetScratch
        )
      ) {
        this.host.heroInserterIdleTimer += dt;
        if (this.host.heroInserterIdleTimer >= CAPYTORIO_INSERTER_IDLE_GRAB_DELAY_SEC) {
          const t = this.host.inserterHeroTargetScratch;
          if (
            beginInserterHeroPickup(
              this.host.heroInserterPickup,
              t.inserterId,
              t.inserterGx,
              t.inserterGz,
              t.inserterDir,
              t.reachTiles,
              t.inserterOriginX,
              t.inserterOriginZ,
              t.pickupWorldX,
              t.pickupWorldZ,
              this.host.heroYaw,
              t.dropWorldX,
              t.dropWorldZ,
              t.tierMult
            )
          ) {
            const pose = this.host.capytorioEngine.heroPlayfulInserterPose;
            pose.active = true;
            pose.inserterId = this.host.heroInserterPickup.inserterId;
            pose.armLocalX = this.host.heroInserterPickup.armLocalX;
            pose.armLocalY = this.host.heroInserterPickup.armLocalY;
            pose.armLocalZ = this.host.heroInserterPickup.armLocalZ;
            pose.jawClamped = false;
            this.host.heroInserterIdleTimer = 0;
            AudioService.playCapytorioRotate();
          }
        }
      } else {
        this.host.heroInserterIdleTimer = 0;
      }
    }

    this.host.updateWorldHeroAndCamera(dt, 11.5, 15.5);

    if (this.host.heroTunnelTransit.active) {
      this.host.heroCapy.position.y += this.host.heroTunnelTransit.offsetY;
      this.host.heroCapy.rotation.x = this.host.heroTunnelTransit.pitchRad;
      this.host.heroCapy.rotation.z = 0;
    } else if (this.host.heroInserterPickup.holdingHero) {
      this.host.heroCapy.position.y += this.host.heroInserterPickup.heroOffsetY;
      this.host.heroCapy.rotation.x = this.host.heroInserterPickup.heroPitchRad;
      this.host.heroCapy.rotation.z = this.host.heroInserterPickup.heroRollRad;
      if (this.host.heroCapy.userData.head) {
        this.host.heroCapy.userData.head.rotation.x = this.host.heroInserterPickup.heroHeadPitchRad;
      }
      if (this.host.heroCapy.userData.lodTier >= 2) {
        this.host.heroCapy.userData.earL.rotation.z = -0.32 + this.host.heroInserterPickup.heroEarFlapRad;
        this.host.heroCapy.userData.earR.rotation.z = 0.32 - this.host.heroInserterPickup.heroEarFlapRad;
      }
    } else if (this.host.capytorioEngine) {
      const heroWx = zone.x + this.host.heroLocalPos.x;
      const heroWz = zone.z + this.host.heroLocalPos.z;
      const heroGx = worldToCapytorioGridX(heroWx);
      const heroGz = worldToCapytorioGridZ(heroWz);
      const movedSq =
        (this.host.heroLocalPos.x - prevLx) * (this.host.heroLocalPos.x - prevLx) +
        (this.host.heroLocalPos.z - prevLz) * (this.host.heroLocalPos.z - prevLz);

      const tileMachine = this.host.capytorioEngine.getMachineAt(heroGx, heroGz);
      if (tileMachine && isCapytorioJumpablePipeVariant(tileMachine.variantItemId)) {
        const samePipeTile =
          tileMachine.gx === this.host.heroLastPipeGx &&
          tileMachine.gz === this.host.heroLastPipeGz;
        if (movedSq > 0.0004 && (!samePipeTile || this.host.heroPipeHopTimer <= 0)) {
          this.host.heroPipeHopTimer = 0.001;
          this.host.heroPipeHopDuration = 0.34;
          this.host.heroLastPipeGx = tileMachine.gx;
          this.host.heroLastPipeGz = tileMachine.gz;
          AudioService.playJump();
        }
      } else {
        this.host.heroLastPipeGx = Number.NaN;
        this.host.heroLastPipeGz = Number.NaN;
      }

      let hopY = 0;
      let hopPitch = 0;
      if (this.host.heroPipeHopTimer > 0) {
        this.host.heroPipeHopTimer += dt;
        const progress01 = this.host.heroPipeHopTimer / this.host.heroPipeHopDuration;
        if (progress01 >= 1) {
          this.host.heroPipeHopTimer = 0;
        } else {
          evaluatePipeVaultHop(progress01, this.host.pipeVaultScratch);
          hopY = this.host.pipeVaultScratch.heightY;
          hopPitch = this.host.pipeVaultScratch.pitchRad;
        }
      }

      // Scan immediate 3x3 tiles for nearest weavable electric power pole OR standing tree trunk
      let nearestWeaveDistSq = Infinity;
      let nearestWeaveWx = 0;
      let nearestWeaveWz = 0;
      let nearestWeaveIsTree = false;
      for (let pdx = -1; pdx <= 1; pdx++) {
        for (let pdz = -1; pdz <= 1; pdz++) {
          const pm = this.host.capytorioEngine.getMachineAt(heroGx + pdx, heroGz + pdz);
          if (!pm || !isCapytorioWeavablePoleVariant(pm.variantItemId)) continue;
          const pWx = capytorioGridToWorldX(pm.gx);
          const pWz = capytorioGridToWorldZ(pm.gz);
          const dSq = (heroWx - pWx) * (heroWx - pWx) + (heroWz - pWz) * (heroWz - pWz);
          if (dSq < nearestWeaveDistSq) {
            nearestWeaveDistSq = dSq;
            nearestWeaveWx = pWx;
            nearestWeaveWz = pWz;
          }
        }
      }
      if (
        this.host.capytorioEngine.findNearestStandingTreeLocal(
          this.host.heroLocalPos.x,
          this.host.heroLocalPos.z,
          this.nearestStandingTreeScratch
        ) &&
        this.nearestStandingTreeScratch.distSq < nearestWeaveDistSq
      ) {
        nearestWeaveDistSq = this.nearestStandingTreeScratch.distSq;
        nearestWeaveWx = CAPYTORIO_WORLD_ORIGIN_X + this.nearestStandingTreeScratch.x;
        nearestWeaveWz = CAPYTORIO_WORLD_ORIGIN_Z + this.nearestStandingTreeScratch.z;
        nearestWeaveIsTree = true;
      }

      let targetWeaveX = 0;
      let targetWeaveZ = 0;
      let targetWeaveRoll = 0;
      const weaveRadius = nearestWeaveIsTree ? 1.15 : 1.35;
      if (
        nearestWeaveDistSq < weaveRadius * weaveRadius &&
        computePoleWeavePose(
          heroWx,
          heroWz,
          nearestWeaveWx,
          nearestWeaveWz,
          this.host.heroYaw,
          this.host.poleWeaveScratch,
          weaveRadius,
          nearestWeaveIsTree ? 0.36 : 0.62,
          nearestWeaveIsTree ? 0.22 : 0.28
        )
      ) {
        targetWeaveX = this.host.poleWeaveScratch.offsetX;
        targetWeaveZ = this.host.poleWeaveScratch.offsetZ;
        targetWeaveRoll = this.host.poleWeaveScratch.rollRad;
      }

      const weaveBlend = 1 - Math.exp(-18 * dt);
      this.host.heroPoleWeaveOffsetX += (targetWeaveX - this.host.heroPoleWeaveOffsetX) * weaveBlend;
      this.host.heroPoleWeaveOffsetZ += (targetWeaveZ - this.host.heroPoleWeaveOffsetZ) * weaveBlend;
      this.host.heroPoleWeaveRoll += (targetWeaveRoll - this.host.heroPoleWeaveRoll) * weaveBlend;

      const jetpackHoverActive = this.host.capytorioEngine.isHeroJetpackHoverActive();
      if (jetpackHoverActive) {
        this.heroJetpackBobPhase = (this.heroJetpackBobPhase + dt * 5.0) % (Math.PI * 2);
      }
      const jetpackHoverY = jetpackHoverActive ? 0.92 + Math.sin(this.heroJetpackBobPhase) * 0.08 : 0;
      const staticHopSec = this.host.capytorioEngine.getZappyWorldKernel()?.getHeroStaticHopSec() ?? 0;
      const staticHopY = staticHopSec > 0 ? Math.sin((staticHopSec / 0.85) * Math.PI) * 0.55 : 0;

      const heroTerrainY = this.host.capytorioEngine.sampleGroundHeightWorldLocal(
        this.host.heroLocalPos.x + this.host.heroPoleWeaveOffsetX,
        this.host.heroLocalPos.z + this.host.heroPoleWeaveOffsetZ
      );
      this.host.heroCapy.position.x += this.host.heroPoleWeaveOffsetX;
      this.host.heroCapy.position.y += heroTerrainY + hopY + jetpackHoverY + staticHopY;
      this.host.heroCapy.position.z += this.host.heroPoleWeaveOffsetZ;
      this.host.heroCapy.rotation.x = hopPitch;
      this.host.heroCapy.rotation.z = this.host.heroPoleWeaveRoll;

      const heroOnGroundInCapytorio = this.host.ufoFlightState.phase === 'parked_on_ground';
      const heroInWaterNow =
        heroOnGroundInCapytorio &&
        !jetpackHoverActive &&
        this.host.capytorioEngine.isTileOpenWater(heroGx, heroGz);
      const heroAirborneNow =
        !heroOnGroundInCapytorio ||
        jetpackHoverActive ||
        !this.host.isGrounded ||
        hopY > 0.04 ||
        staticHopY > 0.04;
      const heroWalkIntentNow =
        movedSq > 0.00025 ||
        Math.abs(this.host.moveInput.x) > 0.04 ||
        Math.abs(this.host.moveInput.z) > 0.04;
      const inserterHeadActive =
        this.host.heroInserterPickup.active && this.host.heroInserterPickup.phase === 'reaching';
      this.host.applyHeroSkeletalAndAnatomyTick(
        dt,
        (this.host.heroLocalPos.x - prevLx) / Math.max(0.001, dt),
        (this.host.heroLocalPos.z - prevLz) / Math.max(0.001, dt),
        heroAirborneNow,
        heroInWaterNow,
        heroWalkIntentNow,
        1,
        heroOnGroundInCapytorio && !heroInWaterNow,
        !heroInWaterNow && !inserterHeadActive
      );

      if (this.host.ufoFlightState.phase !== 'parked_on_ground') {
        if (this.host.heroWaterSwimState.phase !== 'dry') {
          resetWaterSwimState(this.host.heroWaterSwimState);
          if (this.host.heroCapy.userData.head) {
            this.host.heroCapy.userData.head.rotation.set(0, 0, 0);
          }
          this.host.heroCapy.scale.setScalar(1.0);
        }
      } else {
        this.host.applyHeroWaterSwimEffects(
          heroInWaterNow,
          movedSq > 0.0004,
          dt,
          heroWx,
          heroWz,
          -0.2,
          -0.2 - (this.host.heroLocalPos.y + heroTerrainY),
          1.0,
          1.0,
          1.0,
          1.0,
          true
        );
        if (
          inserterHeadActive &&
          this.host.heroCapy.userData.head
        ) {
          this.host.heroCapy.userData.head.rotation.x = this.host.heroInserterPickup.heroHeadPitchRad;
        }
      }
    } else {
      this.host.heroCapy.rotation.x = 0;
      this.host.heroCapy.rotation.z = 0;
    }

    if (!this.host.capytorioEngine) {
      profSubEnd('capy_hero_camera');
      return;
    }

    // Keep paste blueprint ghost traveling smoothly with the player as they walk/pan
    const heroMoveDx = this.host.heroLocalPos.x - prevLx;
    const heroMoveDz = this.host.heroLocalPos.z - prevLz;
    const heroMoved = heroMoveDx * heroMoveDx + heroMoveDz * heroMoveDz > 0.0001;
    if (this.host.capytorioEngine.clipboardToolState === 'paste' && heroMoved) {
      const heroGx = worldToCapytorioGridX(zone.x + this.host.heroLocalPos.x);
      const heroGz = worldToCapytorioGridZ(zone.z + this.host.heroLocalPos.z);
      let ptrGx: number | null = null;
      let ptrGz: number | null = null;
      if (this.host.hasCapytorioPointerNdc) {
        _capyPointerNdc.set(this.host.lastCapytorioPointerNdcX, this.host.lastCapytorioPointerNdcY);
        _raycaster.setFromCamera(_capyPointerNdc, this.host.camera);
        if (_raycaster.ray.intersectPlane(_capyGroundPlane, _capyGroundHit)) {
          ptrGx = worldToCapytorioGridX(_capyGroundHit.x);
          ptrGz = worldToCapytorioGridZ(_capyGroundHit.z);
        }
      }
      this.host.capytorioEngine.syncPasteGhostForHeroMovement(heroGx, heroGz, ptrGx, ptrGz);
    }

    if (
      this.host.capytorioInspectDragActive &&
      this.host.hasCapytorioPointerNdc &&
      this.host.capytorioEngine.clipboardToolState === 'off' &&
      heroMoved
    ) {
      this.host.updateCapytorioHoverFromNdc(
        this.host.lastCapytorioPointerNdcX,
        this.host.lastCapytorioPointerNdcY
      );
    }

    // Continuously advance smart pipe/belt/pole/rail drag as the Capybara moves via WASD or parallel camera follow
    const smartDragCamDx = this.host.smartDragCamAnchorX - prevSmartDragCamX;
    const smartDragCamDz = this.host.smartDragCamAnchorZ - prevSmartDragCamZ;
    const smartDragCamMoved =
      smartDragCamDx * smartDragCamDx + smartDragCamDz * smartDragCamDz > 0.0001;
    const hasSmartDragSession =
      this.host.activeSmartPipeDragSession !== null ||
      this.host.activeSmartBeltDragSession !== null ||
      this.host.activeSmartUndergroundBeltDragSession !== null ||
      this.host.activeSmartUndergroundPipeDragSession !== null ||
      this.host.activeSmartPoleDragSession !== null ||
      this.activeSmartRailDragOrigin !== null;
    if (hasSmartDragSession && (heroMoved || (this.host.smartDragFollowActive && smartDragCamMoved))) {
      if (
        !this.autoSmartDragBatchActive &&
        !this.host.capytorioEngine.isInHistoryBatch() &&
        !this.host.capytorioEngine.isElectricPoleToolSelected() &&
        !this.host.capytorioEngine.isRailToolSelected()
      ) {
        this.host.capytorioEngine.beginHistoryBatch('Smart belt line');
        this.autoSmartDragBatchActive = true;
      }
      this.host.stepCapytorioSmartBeltDrag(
        this.host.smartDragPointerNdcX,
        this.host.smartDragPointerNdcY
      );
    }

    if (this.blueprintStampDragActive && heroMoved) {
      this.stepCapytorioBlueprintStampDrag(
        this.blueprintStampPointerNdcX,
        this.blueprintStampPointerNdcY
      );
    }

    if (this.linearOrTileDragSession && heroMoved) {
      this.stepCapytorioLinearOrTileDrag(
        this.linearOrTileDragSession.pointerNdcX,
        this.linearOrTileDragSession.pointerNdcY
      );
    }

    // Friendly auto-pickup from adjacent chests & ground loot
    // (paused while autopilot is running; chest auto-collection can be turned OFF in Capytorio Settings for Factorio manual pickup)
    const tutorialRunning = Boolean(this.host.capytorioStarterTutorial?.isRunning());
    const safeDt = Math.max(dt, 0.016);
    this.host.capytorioEngine.peacefulSausageDogs =
      Boolean(this.host.settings.capytorioPeacefulSausageDogs) &&
      !this.host.capytorioEngine.bioTutorialActive;
    this.host.capytorioEngine.maxSausageDogLength =
      this.host.settings.capytorioMaxSausageDogLength ?? 24;
    this.host.capytorioEngine.tutorialSausageDogPause = tutorialRunning;
    const heroPhysicallyPresent = !this.isHeroHiddenByRemoteView();
    if (heroPhysicallyPresent && !simPaused) {
      this.host.capytorioEngine.nudgeFallenTreesFromHero(
        this.host.heroLocalPos.x,
        this.host.heroLocalPos.z,
        heroMoveDx / safeDt,
        heroMoveDz / safeDt,
        this.host.heroLocalPos.y
      );

      if (!tutorialRunning) {
        const pickedUp = this.host.capytorioEngine.collectFromNearbyChestsAndOutputs(
          this.host.heroLocalPos.x,
          this.host.heroLocalPos.z,
          3.8,
          this.host.settings.capytorioAutoCollectChests !== false
        );
        if (pickedUp > 0) {
          AudioService.playCapytorioPickup();
          this.markCapytorioAutoSaveDirtyOnly();
        }
      }
    }

    const activeTutorialSimSpeed = this.host.capytorioStarterTutorial?.isRunning()
      ? this.host.capytorioStarterTutorial.getSpeed()
      : 1;
    // Keep planetary solarOutput01 strictly diurnal [0..1]; CapytorioFactoryEngine.getEffectiveSolarMultiplier()
    // applies surfaceProperties.solarPowerOnSurfacePct / 100 in one place (zero double-scaling), while
    // space_platform_* retains its constant orbital solar multiplier.
    if (!this.host.capytorioEngine.surfaceId.startsWith('space_platform')) {
      this.host.capytorioEngine.solarOutput01 = this.host.worldEnv?.getSolarOutput01() ?? 1.0;
      const envHours = (this.host.worldEnv as { timeOfDayHours?: number } | null)?.timeOfDayHours;
      if (typeof envHours === 'number' && Number.isFinite(envHours)) {
        this.host.capytorioEngine.daytimePhase01 = (((envHours / 24) % 1) + 1) % 1;
      }
    }
    this.host.capytorioEngine.ufoDockedOnLandingPad =
      !this.host.capytorioEngine.surfaceId.startsWith('space_platform') &&
      this.host.ufoFlightState.phase === 'parked_on_ground' &&
      this.host.ufoFlightState.site.id === 'capytorio' &&
      Math.hypot(
        this.host.ufoFlightState.site.padX - CAPYTORIO_WORLD_ORIGIN_X,
        this.host.ufoFlightState.site.padZ - CAPYTORIO_WORLD_ORIGIN_Z
      ) <= 4.5;
    profSubEnd('capy_hero_camera');
    const simLabActive = Boolean(this.host.isSimLabSandboxActive?.());
    if (simLabActive) {
      this.host.tickSimLabSandbox?.(dt);
    } else if (!simPaused) {
      if (this.host.capytorioUniverse) {
        // Decoupled fixed-60-UPS time-budgeted simulation (smoothly lowers UPS under heavy load to protect 60 FPS)
        this.host.capytorioUniverse.upsScheduler.setDisplayFpsTarget(
          this.host.performanceLog.getEffectiveTargetFps()
        );
        this.host.capytorioUniverse.stepFixedUps(
          dt,
          activeTutorialSimSpeed,
          this.host.capytorioStepCallbacks
        );
      } else {
        profSubStart('capy_sim_active');
        this.host.capytorioEngine.step(dt * activeTutorialSimSpeed, this.host.capytorioStepCallbacks);
        profSubEnd('capy_sim_active');
      }
    }
    this.host.capytorioEngine.drainSpeakerEvents(this.speakerEventsScratch);
    if (this.speakerEventsScratch.length > 0) {
      const maxNotes = Math.min(3, this.speakerEventsScratch.length);
      for (let si = 0; si < maxNotes; si++) {
        const sev = this.speakerEventsScratch[si];
        AudioService.playCapytorioSpeakerNote(sev.instrumentId ?? 'chime', sev.noteMidi - 69, 0.72);
      }
      this.speakerEventsScratch.length = 0;
    }
    {
      const topoRev = this.host.capytorioEngine.topologyRevision;
      if (this.lastProfiledTopologyRevision >= 0 && topoRev > this.lastProfiledTopologyRevision) {
        profCount('topology_bumps', topoRev - this.lastProfiledTopologyRevision);
      }
      this.lastProfiledTopologyRevision = topoRev;
      profGauge('machines', this.host.capytorioEngine.machines.size);
    }
    profSubStart('capy_hero_camera');
    if (isDrivingVehicle && heroPhysicallyPresent) {
      const embarkedAfter = this.host.capytorioEngine.vehicleSystem?.getEmbarkedVehicle() ?? null;
      if (embarkedAfter) {
        this.host.heroLocalPos.set(embarkedAfter.lx, 0, embarkedAfter.lz);
        this.host.heroYaw = embarkedAfter.yaw;
        this.host.heroCapy.position.set(
          zone.x + embarkedAfter.lx,
          0,
          zone.z + embarkedAfter.lz
        );
        this.host.heroCapy.visible = false;
        this.host.capytorioEngine.setHeroRuntimeState(embarkedAfter.lx, embarkedAfter.lz, 0);
      }
    } else if (isDrivingTrain) {
      const trainAfter = this.host.capytorioEngine.getEmbarkedTrain();
      if (trainAfter && trainAfter.cars.length > 0) {
        let leadLoco = trainAfter.cars[0];
        for (let ci = 0; ci < trainAfter.cars.length; ci++) {
          if (trainAfter.cars[ci].kind === 'locomotive') {
            leadLoco = trainAfter.cars[ci];
            break;
          }
        }
        this.host.heroLocalPos.set(leadLoco.lx, 0, leadLoco.lz);
        this.host.heroYaw = leadLoco.yaw;
        this.host.heroCapy.position.set(zone.x + leadLoco.lx, 0, zone.z + leadLoco.lz);
        this.host.heroCapy.visible = false;
        this.host.capytorioEngine.setHeroRuntimeState(leadLoco.lx, leadLoco.lz, 0);
      } else {
        this.host.heroCapy.visible = true;
      }
    } else if (
      heroPhysicallyPresent &&
      !this.host.heroTunnelTransit.active &&
      this.host.ufoFlightState.phase === 'parked_on_ground'
    ) {
      // Post-step solid-body re-sync: guarantees zero hero overlap even when fast-moving Sausage Dogs
      // or rolling felled trees contact a stationary Capybara during the factory simulation tick.
      profSubStart('capy_hero_collisions');
      this.resolveCapytorioHeroCollisions(
        zone.x,
        zone.z,
        this.host.heroLocalPos.x,
        this.host.heroLocalPos.z
      );
      profSubEnd('capy_hero_collisions');
      this.host.heroCapy.position.x = zone.x + this.host.heroLocalPos.x;
      this.host.heroCapy.position.z = zone.z + this.host.heroLocalPos.z;
    }
    if (!simPaused) {
      if (!simLabActive) {
        this.host.noteCapytorioSimulationStepped(dt);
      }
      this.host.advanceCapytorioSimRenderTime?.(dt);
    }
    profSubEnd('capy_hero_camera');
    const targetPose =
      this.host.getCapytorioCameraMode() === 'oblique'
        ? evaluateCapytorioAltitudePose(this.host.capytorioObliqueZoomDist)
        : null;
    const livePitchSin = targetPose ? Math.max(0.45, Math.sin(targetPose.pitchRad)) : 1;
    const camPosY = this.host.camera?.position?.y;
    const liveCamAlt =
      targetPose && typeof camPosY === 'number' && Number.isFinite(camPosY) && camPosY > 4
        ? camPosY / livePitchSin
        : targetPose?.altitudeRadius ?? 26;
    const activeAltitudeRadius = targetPose ? Math.max(targetPose.altitudeRadius, liveCamAlt) : 26;
    const simAnimDt = simPaused ? 0 : dt;
    const capyElapsedSec =
      typeof this.host.getCapytorioSimRenderTimeSec === 'function'
        ? this.host.getCapytorioSimRenderTimeSec()
        : (this.host.worldEnv?.elapsedSeconds ?? performance.now() * 0.001);
    profSubStart('capy_render_sync');
    const renderCamLocalX = this.remoteViewActive ? this.remoteCamLocalX : this.host.heroLocalPos.x;
    const renderCamLocalZ = this.remoteViewActive ? this.remoteCamLocalZ : this.host.heroLocalPos.z;
    const capyRenderer = this.host.ensureCapytorioRenderer();
    const viewportH =
      typeof window !== 'undefined' && Number.isFinite(window.innerHeight) && window.innerHeight > 0
        ? window.innerHeight
        : 1080;
    const viewportAspect =
      Number.isFinite(this.host.camera.aspect) && this.host.camera.aspect > 0
        ? this.host.camera.aspect
        : typeof window !== 'undefined' &&
            Number.isFinite(window.innerWidth) &&
            window.innerWidth > 0
          ? window.innerWidth / viewportH
          : 16 / 9;
    capyRenderer?.sync(
      this.host.capytorioEngine,
      zone.x + renderCamLocalX,
      zone.z + renderCamLocalZ,
      simAnimDt,
      capyElapsedSec,
      true,
      activeAltitudeRadius,
      this.host.camera.quaternion,
      this.host.camera.fov,
      viewportH,
      viewportAspect,
      this.host.camera
    );
    // Zero-alloc sync of 3D Space Platform orbital craft markers in CapySol solar system
    const spaceEngine = this.host.capytorioUniverse?.spacePlatformEngine;
    if (spaceEngine && this.host.seamlessUniverse) {
      const markerCount = spaceEngine.fillOrbitVisuals(this.orbitVisualsScratch);
      this.orbitVisualsScratch.length = markerCount;
      this.host.seamlessUniverse.syncSpacePlatformMarkers(
        this.orbitVisualsScratch,
        capyElapsedSec
      );
    }
    if (!simLabActive) {
      const activeTutorial = this.host.capytorioStarterTutorial;
      const tutorialBeacon = activeTutorial?.getTargetBeacon() ?? null;
      capyRenderer?.setAutopilotTargetBeacon(
        tutorialBeacon ? tutorialBeacon.gx : null,
        tutorialBeacon ? tutorialBeacon.gz : null,
        tutorialBeacon ? tutorialBeacon.kind : 'build',
        capyElapsedSec
      );
      if (capyRenderer?.setTutorialArchitecturalZones) {
        const tutStatus = activeTutorial ? activeTutorial.getStatus() : 'idle';
        const overlayActive =
          activeTutorial !== null &&
          tutStatus !== 'idle' &&
          tutStatus !== 'completed' &&
          typeof activeTutorial.getArchitecturalZoneOverlay === 'function';
        const topoRev = this.host.capytorioEngine ? this.host.capytorioEngine.topologyRevision : -1;
        if (
          overlayActive !== this.lastTutorialZoneOverlayActive ||
          (overlayActive &&
            (activeTutorial !== this.lastTutorialZoneOverlayTutorialRef ||
              topoRev !== this.lastTutorialZoneOverlayRev))
        ) {
          this.lastTutorialZoneOverlayActive = overlayActive;
          this.lastTutorialZoneOverlayTutorialRef = overlayActive ? activeTutorial : null;
          this.lastTutorialZoneOverlayRev = overlayActive ? topoRev : -1;
          if (!overlayActive) {
            capyRenderer.setTutorialArchitecturalZones('off', null);
          } else {
            const rects = activeTutorial!.getArchitecturalZoneOverlay!();
            capyRenderer.setTutorialArchitecturalZones(`${tutStatus}:${topoRev}`, rects);
          }
        }
      }
    }
    profSubEnd('capy_render_sync');

    this.host.capytorioUiAccum += dt;
    if (this.host.capytorioUiAccum >= 0.1) {
      this.host.capytorioUiAccum = 0;
      profSubStart('capy_ui_snapshot');
      this.host.emitCapytorioSnapshot();
      profSubEnd('capy_ui_snapshot');
      const isInCapytorioActive =
        !simPaused &&
        this.host.currentMode === 'capytorio' &&
        !this.host.seamlessZoomActive &&
        activeAltitudeRadius <= 120;
      const capyEng = this.host.capytorioEngine;
      AudioService.updateCapytorioAmbient(
        capyEng.machines.size,
        capyEng.powerEfficiency,
        isInCapytorioActive
      );
      let activeBeeCount = capyEng.botNetwork.activeBotCount;
      const starterBeeStates = capyEng.bioBeeConstructionSystem.starterBeeState;
      for (let i = 0; i < starterBeeStates.length; i++) {
        if (starterBeeStates[i] !== 0) activeBeeCount++;
      }
      AudioService.updateCapytorioBioBeeHum(
        activeBeeCount,
        capyEng.bioSettings.visualTheme === 'bio',
        isInCapytorioActive
      );
    }

    if (!simLabActive) {
      if (this.host.capytorioAutoSaveDirty) {
        this.host.capytorioAutoSaveTimer += dt;
        if (this.host.capytorioAutoSaveTimer >= 1.5) {
          this.host.capytorioAutoSaveTimer = 0;
          this.host.scheduleIdleCapytorioAutosave();
        }
      } else if (this.host.capytorioSimDirty && this.host.capytorioSimSaveTimer >= 10.0) {
        this.host.capytorioSimSaveTimer = 0;
        this.host.scheduleIdleCapytorioAutosave();
      }
    }
  }

  public resolveCapytorioHeroCollisions(
    originX: number,
    originZ: number,
    prevLocalX: number = this.host.heroLocalPos.x,
    prevLocalZ: number = this.host.heroLocalPos.z
  ): void {
    this.heroMovement.resolveCapytorioHeroCollisions(originX, originZ, prevLocalX, prevLocalZ);
  }

  private buildRailPlannerContext(): CapytorioRailPlannerContext | null {
    return this.railAndBeltPlanner.buildRailPlannerContext();
  }

  private setRailPlannerAnchor(anchor: RailPlannerAnchorState | null): void {
    this.railAndBeltPlanner.setRailPlannerAnchor(anchor);
  }

  private refreshRailPlannerPreview(targetGx: number, targetGz: number): void {
    this.railAndBeltPlanner.refreshRailPlannerPreview(targetGx, targetGz);
  }

  private refreshSmartRailDragPreview(): void {
    this.railAndBeltPlanner.refreshSmartRailDragPreview();
  }

  private refreshLockedRailGhostPreview(): void {
    this.railAndBeltPlanner.refreshLockedRailGhostPreview();
  }

  private isTutorialInteractiveActive(): boolean {
    return this.tutorialDriver.isTutorialInteractiveActive();
  }

  private ensureTutorialInspectToolActive(): void {
    this.tutorialDriver.ensureTutorialInspectToolActive();
  }

  private chainRailPlannerAnchorFromPreview(preview: CapytorioRailPlannerPreview): void {
    this.railAndBeltPlanner.chainRailPlannerAnchorFromPreview(preview);
  }

  public confirmCapytorioRailGhost() {
    return this.railAndBeltPlanner.confirmCapytorioRailGhost();
  }

  public toggleRailElevatedLayer(): boolean {
    return this.railAndBeltPlanner.toggleRailElevatedLayer();
  }

  public toggleCapytorioRailGhostMode(): boolean {
    return this.railAndBeltPlanner.toggleCapytorioRailGhostMode();
  }

  public rotateCapytorioRailPlannerTarget(ccw: boolean = false): number | null {
    return this.railAndBeltPlanner.rotateCapytorioRailPlannerTarget(ccw);
  }

  public cancelRailPlanner(): boolean {
    return this.railAndBeltPlanner.cancelRailPlanner();
  }

  public cancelCapytorioRailGhostPlanner(): boolean {
    return this.railAndBeltPlanner.cancelCapytorioRailGhostPlanner();
  }

  public buildCapytorioRailGhosts(): { built: number; remaining: number } {
    return this.railAndBeltPlanner.buildCapytorioRailGhosts();
  }

  public clearCapytorioRailGhosts(): number {
    return this.railAndBeltPlanner.clearCapytorioRailGhosts();
  }

  public setCapytorioBeltPlannerMode(mode: BeltPlannerMode): BeltPlannerMode {
    return this.railAndBeltPlanner.setCapytorioBeltPlannerMode(mode);
  }

  public setCapytorioBeltNetworkScope(scope: BeltNetworkScope): void {
    this.railAndBeltPlanner.setCapytorioBeltNetworkScope(scope);
  }

  public setCapytorioBeltNetworkFilterItem(itemId: CapytorioItemId | null): void {
    this.railAndBeltPlanner.setCapytorioBeltNetworkFilterItem(itemId);
  }

  public setCapytorioBeltPlannerOptions(patch: {
    tierMode?: BeltPlannerTierMode;
    replaceExisting?: boolean;
    ghostMode?: boolean;
    chainMode?: boolean;
    elbowBias?: BeltPlannerElbowBias;
    fixBroken?: boolean;
    removeUnused?: boolean;
    keepBeltsWithItems?: boolean;
    pruneDeadEndSpurs?: boolean;
  }): void {
    this.railAndBeltPlanner.setCapytorioBeltPlannerOptions(patch);
  }

  public resetCapytorioBeltPlannerStart(): boolean {
    return this.railAndBeltPlanner.resetCapytorioBeltPlannerStart();
  }

  public beginCapytorioBeltRouteDrag(gx: number, gz: number): boolean {
    return this.railAndBeltPlanner.beginCapytorioBeltRouteDrag(gx, gz);
  }

  public previewCapytorioBeltRouteEndFromNdc(ndcX: number, ndcY: number): boolean {
    return this.railAndBeltPlanner.previewCapytorioBeltRouteEndFromNdc(ndcX, ndcY);
  }

  public lockCapytorioBeltRouteEndFromNdc(
    ndcX: number,
    ndcY: number
  ): { ok: boolean; message: string } {
    return this.railAndBeltPlanner.lockCapytorioBeltRouteEndFromNdc(ndcX, ndcY);
  }

  public traceCapytorioBeltsForInspectedMachine(): { ok: boolean; message: string } {
    return this.railAndBeltPlanner.traceCapytorioBeltsForInspectedMachine();
  }

  public upgradeCapytorioBeltNetworkTier(forceGhost?: boolean): { ok: boolean; message: string } {
    return this.railAndBeltPlanner.upgradeCapytorioBeltNetworkTier(forceGhost);
  }

  public scanCapytorioBeltCleanupVisibleScreen() {
    return this.railAndBeltPlanner.scanCapytorioBeltCleanupVisibleScreen();
  }

  public scanCapytorioBeltCleanupSurface() {
    return this.railAndBeltPlanner.scanCapytorioBeltCleanupSurface();
  }

  public suggestCapytorioOptimalBelts() {
    return this.railAndBeltPlanner.suggestCapytorioOptimalBelts();
  }

  public startCapytorioBeltRerouteFromInspected(): { ok: boolean; label: string } {
    return this.railAndBeltPlanner.startCapytorioBeltRerouteFromInspected();
  }

  public cycleCapytorioBeltPlannerElbow(): BeltPlannerElbowBias | null {
    return this.railAndBeltPlanner.cycleCapytorioBeltPlannerElbow();
  }

  public swapCapytorioBeltPlannerEndpoints(): boolean {
    return this.railAndBeltPlanner.swapCapytorioBeltPlannerEndpoints();
  }

  public confirmCapytorioBeltPlanner(forceGhost?: boolean) {
    return this.railAndBeltPlanner.confirmCapytorioBeltPlanner(forceGhost);
  }

  public cancelCapytorioBeltPlanner(): boolean {
    return this.railAndBeltPlanner.cancelCapytorioBeltPlanner();
  }

  public embarkVehicle(vehicleId?: number): boolean {
    const engine = this.host.capytorioEngine;
    const vs = engine?.vehicleSystem;
    if (!engine) return false;
    if (!vs) {
      void this.ensureRailsTierAttachedAsync();
      return false;
    }

    let targetId = vehicleId;
    if (targetId === undefined) {
      const insp =
        engine.inspectedVehicleId !== null
          ? vs.getVehicleById(engine.inspectedVehicleId)
          : engine.inspectedTile
            ? vs.getVehicleAt(
                engine.inspectedTile.gx * CAPYTORIO_TILE_SIZE,
                engine.inspectedTile.gz * CAPYTORIO_TILE_SIZE,
                3.5
              )
            : null;
      if (insp && vs.canBoard(insp.id, this.host.heroLocalPos.x, this.host.heroLocalPos.z)) {
        targetId = insp.id;
      } else {
        const near = vs.getVehicleAt(
          this.host.heroLocalPos.x,
          this.host.heroLocalPos.z,
          4.5 * CAPYTORIO_TILE_SIZE
        );
        if (near) targetId = near.id;
      }
    }
    if (targetId === undefined) return false;
    const veh = vs.getVehicleById(targetId);
    if (!veh) return false;
    if (!vs.embark(targetId, this.host.heroLocalPos.x, this.host.heroLocalPos.z)) {
      return false;
    }
    this.host.pauseCapytorioStarterTutorialByInput();
    this.host.heroCapy.visible = false;
    this.host.heroLocalPos.set(veh.lx, 0, veh.lz);
    this.host.heroYaw = veh.yaw;
    engine.setHeroRuntimeState(veh.lx, veh.lz);
    engine.clearInspection();
    AudioService.playVehicleHorn(veh.kind);
    this.host.markCapytorioDirty();
    return true;
  }

  public disembarkVehicle(): boolean {
    const engine = this.host.capytorioEngine;
    const vs = engine?.vehicleSystem;
    if (!engine || !vs) return false;
    const exit = vs.disembark({
      isTileWater: (gx: number, gz: number) => engine.isTileWater(gx, gz),
      isTileSolidBuilding: (gx: number, gz: number) => engine.isTileSolidForVehicles(gx, gz),
    });
    if (!exit) return false;
    this.vehicleFireHeld = false;
    engine.setVehicleDriveInput(0, 0, false);
    this.host.heroLocalPos.set(exit.lx, 0, exit.lz);
    this.host.heroVelocity.set(0, 0, 0);
    this.host.heroCapy.visible = true;
    const zone = ZONE_LOCATIONS.capytorio;
    this.host.heroCapy.position.set(zone.x + exit.lx, 0, zone.z + exit.lz);
    engine.setHeroRuntimeState(exit.lx, exit.lz);
    AudioService.playCapytorioUiClick('tool');
    this.host.markCapytorioDirty();
    return true;
  }

  public embarkTrain(trainId?: number): boolean {
    const engine = this.host.capytorioEngine;
    const rn = engine?.railNetwork;
    if (!engine || !rn) return false;

    let targetTrain = trainId !== undefined ? rn.getTrainById(trainId) : null;
    if (!targetTrain && engine.inspectedTrainId !== null) {
      const insp = rn.getTrainById(engine.inspectedTrainId);
      if (
        insp &&
        (engine.freeBuildMode ||
          rn.canBoardTrain(insp.id, this.host.heroLocalPos.x, this.host.heroLocalPos.z, 14.0))
      ) {
        targetTrain = insp;
      }
    }
    if (!targetTrain) {
      targetTrain = rn.findNearestBoardableTrain(
        this.host.heroLocalPos.x,
        this.host.heroLocalPos.z,
        12.0
      );
    }
    if (!targetTrain) return false;
    const leadLoco = targetTrain.cars.find((c: CapytorioRollingStockCarState) => c.kind === 'locomotive');
    if (!leadLoco) return false;

    if (
      trainId !== undefined &&
      !engine.freeBuildMode &&
      !rn.canBoardTrain(targetTrain.id, this.host.heroLocalPos.x, this.host.heroLocalPos.z, 18.0)
    ) {
      return false;
    }

    if (engine.vehicleSystem?.getEmbarkedVehicle()) {
      this.disembarkVehicle();
    }

    rn.setTrainMode(targetTrain.id, 'manual');
    rn.setTrainManualThrottle(targetTrain.id, 0);
    rn.setTrainManualSteerBias(targetTrain.id, 0);
    this.manualTrainTouchSteerBias = 0;
    engine.embarkedTrainId = targetTrain.id;

    this.host.pauseCapytorioStarterTutorialByInput();
    this.host.heroCapy.visible = false;
    this.host.heroLocalPos.set(leadLoco.lx, 0, leadLoco.lz);
    this.host.heroYaw = leadLoco.yaw;
    engine.setHeroRuntimeState(leadLoco.lx, leadLoco.lz);
    engine.clearInspection();
    AudioService.playTrainWhistle();
    this.host.markCapytorioDirty();
    return true;
  }

  public disembarkTrain(): boolean {
    const engine = this.host.capytorioEngine;
    const rn = engine?.railNetwork;
    if (!engine || !rn) return false;
    const train = engine.getEmbarkedTrain();
    if (!train) {
      engine.embarkedTrainId = null;
      return false;
    }

    rn.setTrainManualThrottle(train.id, 0);
    rn.setTrainManualSteerBias(train.id, 0);
    this.manualTrainTouchSteerBias = 0;
    engine.embarkedTrainId = null;

    const leadLoco =
      train.cars.find((c: CapytorioRollingStockCarState) => c.kind === 'locomotive') ?? train.cars[0];
    const baseLx = leadLoco ? leadLoco.lx : this.host.heroLocalPos.x;
    const baseLz = leadLoco ? leadLoco.lz : this.host.heroLocalPos.z;
    const yaw = leadLoco ? leadLoco.yaw : this.host.heroYaw;

    // Find safest dry ground beside the locomotive (prefer perpendicular right/left offsets)
    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);
    const fwdX = -Math.sin(yaw);
    const fwdZ = -Math.cos(yaw);
    let exitLx = baseLx + rightX * 3.0;
    let exitLz = baseLz + rightZ * 3.0;
    let foundDry = false;
    const radii = [2.8, 4.2, 5.8, 7.5];
    const dirs: ReadonlyArray<[number, number]> = [
      [rightX, rightZ],
      [-rightX, -rightZ],
      [fwdX, fwdZ],
      [-fwdX, -fwdZ],
      [rightX * 0.7 + fwdX * 0.7, rightZ * 0.7 + fwdZ * 0.7],
      [-rightX * 0.7 + fwdX * 0.7, -rightZ * 0.7 + fwdZ * 0.7],
    ];
    for (let r = 0; r < radii.length && !foundDry; r++) {
      for (let d = 0; d < dirs.length && !foundDry; d++) {
        const candX = baseLx + dirs[d][0] * radii[r];
        const candZ = baseLz + dirs[d][1] * radii[r];
        const cgx = Math.round(candX / CAPYTORIO_TILE_SIZE);
        const cgz = Math.round(candZ / CAPYTORIO_TILE_SIZE);
        if (!engine.isTileWater(cgx, cgz) && !engine.isTileSolidForVehicles(cgx, cgz)) {
          exitLx = candX;
          exitLz = candZ;
          foundDry = true;
        }
      }
    }

    this.host.heroLocalPos.set(exitLx, 0, exitLz);
    this.host.heroVelocity.set(0, 0, 0);
    this.host.heroCapy.visible = true;
    const zone = ZONE_LOCATIONS.capytorio;
    this.host.heroCapy.position.set(zone.x + exitLx, 0, zone.z + exitLz);
    engine.setHeroRuntimeState(exitLx, exitLz);
    AudioService.playCapytorioUiClick('tool');
    this.host.markCapytorioDirty();
    return true;
  }

  public setCapytorioTrainSteerBias(bias: -1 | 0 | 1): void {
    const nextBias: -1 | 0 | 1 = bias < 0 ? -1 : bias > 0 ? 1 : 0;
    this.manualTrainTouchSteerBias = nextBias;
    const engine = this.host.capytorioEngine;
    const train = engine?.getEmbarkedTrain();
    if (train && engine?.railNetwork) {
      engine.railNetwork.setTrainManualSteerBias(train.id, nextBias);
      this.host.emitCapytorioSnapshot();
    }
  }

  public coupleCapytorioTrain(
    trainId?: number,
    targetTrainId?: number
  ): { coupled: boolean; carCount: number; message: string } {
    const engine = this.host.capytorioEngine;
    const rn = engine?.railNetwork;
    if (!engine || !rn) {
      return { coupled: false, carCount: 0, message: 'Rail network unavailable' };
    }
    const resolvedId = trainId ?? engine.embarkedTrainId ?? engine.inspectedTrainId;
    if (resolvedId === null) {
      return { coupled: false, carCount: 0, message: 'Board or inspect a train first' };
    }
    const res = rn.coupleTrain(resolvedId, targetTrainId);
    if (res.coupled) {
      AudioService.playCapytorioPlace('chest', true);
      this.host.markCapytorioDirty();
    } else {
      AudioService.playCapytorioUiClick('alt_off');
    }
    return { coupled: res.coupled, carCount: res.carCount, message: res.message };
  }

  public decoupleCapytorioTrain(
    trainId?: number,
    splitAfterCarIndex?: number
  ): { decoupled: boolean; message: string } {
    const engine = this.host.capytorioEngine;
    const rn = engine?.railNetwork;
    if (!engine || !rn) {
      return { decoupled: false, message: 'Rail network unavailable' };
    }
    const resolvedId = trainId ?? engine.embarkedTrainId ?? engine.inspectedTrainId;
    if (resolvedId === null) {
      return { decoupled: false, message: 'Board or inspect a train first' };
    }
    const res = rn.decoupleTrain(resolvedId, splitAfterCarIndex);
    if (res.decoupled) {
      // Ensure embarked train stays on the consist half that still has a locomotive
      if (engine.embarkedTrainId === resolvedId && !engine.getEmbarkedTrain() && res.rearTrainId !== null) {
        const rear = rn.getTrainById(res.rearTrainId);
        if (rear && rear.cars.some((c: CapytorioRollingStockCarState) => c.kind === 'locomotive')) {
          engine.embarkedTrainId = rear.id;
        }
      }
      AudioService.playCapytorioUiClick('tool');
      this.host.markCapytorioDirty();
    } else {
      AudioService.playCapytorioUiClick('alt_off');
    }
    return { decoupled: res.decoupled, message: res.message };
  }

  public refuelCapytorioTrain(
    trainId?: number
  ): { inserted: number; itemId: CapytorioItemId | null; message: string } {
    const engine = this.host.capytorioEngine;
    if (!engine) {
      return { inserted: 0, itemId: null, message: 'Engine unavailable' };
    }
    const resolvedId = trainId ?? engine.embarkedTrainId ?? engine.inspectedTrainId;
    if (resolvedId === null) {
      return { inserted: 0, itemId: null, message: 'Board or inspect a train first' };
    }
    const res = engine.refuelTrainFromPocket(resolvedId, 10);
    if (res.inserted > 0) {
      AudioService.playCapytorioPickup();
      this.host.markCapytorioDirty();
      const label = res.itemId
        ? (this.host.capytorioRuntime?.getCapytorioItemMeta(res.itemId)?.name ?? res.itemId)
        : 'fuel';
      return {
        inserted: res.inserted,
        itemId: res.itemId,
        message: `Loaded +${res.inserted} ${label} into locomotive`,
      };
    }
    AudioService.playCapytorioUiClick('alt_off');
    return {
      inserted: 0,
      itemId: null,
      message: 'No coal, solid fuel, rocket fuel, or wood in pocket',
    };
  }

  public toggleVehicleEmbark(): boolean {
    const engine = this.host.capytorioEngine;
    if (!engine) return false;
    if (engine.getEmbarkedTrain()) {
      return this.disembarkTrain();
    }
    const vs = engine.vehicleSystem;
    if (vs?.getEmbarkedVehicle()) {
      return this.disembarkVehicle();
    }
    // Check whichever is closer: a Car/Tank/Capytron or a Locomotive/Train
    const heroX = this.host.heroLocalPos.x;
    const heroZ = this.host.heroLocalPos.z;
    const nearVeh = vs?.getVehicleAt(heroX, heroZ, 4.5 * CAPYTORIO_TILE_SIZE) ?? null;
    const nearTrain = engine.railNetwork?.findNearestBoardableTrain(heroX, heroZ, 12.0) ?? null;
    if (nearTrain && !nearVeh) {
      return this.embarkTrain(nearTrain.id);
    }
    if (nearVeh && !nearTrain) {
      return this.embarkVehicle(nearVeh.id);
    }
    if (nearVeh && nearTrain) {
      const vehDistSq = (nearVeh.lx - heroX) ** 2 + (nearVeh.lz - heroZ) ** 2;
      let trainDistSq = Infinity;
      for (let i = 0; i < nearTrain.cars.length; i++) {
        const c = nearTrain.cars[i];
        const dSq = (c.lx - heroX) ** 2 + (c.lz - heroZ) ** 2;
        if (dSq < trainDistSq) trainDistSq = dSq;
      }
      return trainDistSq < vehDistSq
        ? this.embarkTrain(nearTrain.id)
        : this.embarkVehicle(nearVeh.id);
    }
    return false;
  }

  public setBoopHeld(held: boolean): void {
    const next = Boolean(held);
    if (next && !this.boopHeld) {
      this.boopHoldTimerSec = 0.13;
    }
    this.boopHeld = next;
    if (!next) {
      this.boopHoldTimerSec = 0;
    }
  }

  public boopShooNearestDog(targetDogId?: number): boolean {
    const engine = this.host.capytorioEngine;
    if (!engine) return false;
    engine.setHeroRuntimeState(this.host.heroLocalPos.x, this.host.heroLocalPos.z);
    const res = engine.boopShooSausageDog(targetDogId ?? null);
    if (!res || !res.booped) return false;
    AudioService.playDogBoopShoo(Math.max(1, res.poppedItems.length));
    this.host.markCapytorioDirty();
    return true;
  }

  public selectHeroWeaponSlot(index: 0 | 1 | 2): void {
    const engine = this.host.capytorioEngine;
    if (!engine) return;
    engine.selectHeroWeaponSlot(index);
    AudioService.playCapytorioUiClick('pipette');
    this.host.emitCapytorioSnapshot();
  }

  public cycleHeroWeaponSlot(): 0 | 1 | 2 {
    const engine = this.host.capytorioEngine;
    if (!engine) return 0;
    const next = engine.cycleHeroWeaponSlot();
    AudioService.playCapytorioUiClick('pipette');
    this.host.emitCapytorioSnapshot();
    return next;
  }

  public fireHeroWeaponOrBoop(): { ok: boolean; fired: boolean; fellBackToBoop?: boolean } {
    const engine = this.host.capytorioEngine;
    if (!engine) return { ok: false, fired: false };
    engine.setHeroRuntimeState(this.host.heroLocalPos.x, this.host.heroLocalPos.z);
    const res = engine.fireHeroActiveWeapon();
    if (res.ok) {
      if (res.fellBackToBoop) {
        AudioService.playDogBoopShoo(1);
      } else {
        AudioService.playCapytorioUiClick('tool');
      }
      this.host.markCapytorioDirty();
    }
    return { ok: res.ok, fired: res.fired, fellBackToBoop: res.fellBackToBoop };
  }

  public spawnTestSausageDogRaid(): number {
    const engine = this.host.capytorioEngine;
    if (!engine || !engine.freeBuildMode) return 0;
    engine.setHeroRuntimeState(this.host.heroLocalPos.x, this.host.heroLocalPos.z);
    const spawned = engine.spawnTestSausageDogRaid();
    if (spawned > 0) {
      AudioService.playDogYip();
      this.host.markCapytorioDirty();
    }
    return spawned;
  }

  public setPeacefulSausageDogs(enabled: boolean): void {
    const engine = this.host.capytorioEngine;
    if (!engine) return;
    engine.setPeacefulSausageDogs(enabled);
    this.host.emitCapytorioSnapshot();
  }

  public setMaxSausageDogLength(maxLength: number): void {
    const engine = this.host.capytorioEngine;
    if (!engine) return;
    engine.setMaxSausageDogLength(maxLength);
    this.host.markCapytorioDirty();
  }

  public setTrainMode(trainId: number, mode: CapytorioTrainMode): boolean {
    const rn = this.host.capytorioEngine?.railNetwork;
    if (!rn) return false;
    const ok = rn.setTrainMode(trainId, mode);
    if (ok) {
      if (mode === 'automatic') AudioService.playTrainWhistle();
      else AudioService.playCapytorioUiClick('tool');
      this.host.markCapytorioDirty();
    }
    return ok;
  }

  public setTrainGroup(trainId: number, groupName: string | null): boolean {
    const rn = this.host.capytorioEngine?.railNetwork;
    if (!rn) return false;
    const ok = rn.setTrainGroup(trainId, groupName);
    if (ok) {
      AudioService.playCapytorioUiClick('tool');
      this.host.markCapytorioDirty();
    }
    return ok;
  }

  public applyTrainQuickPreset(
    trainId: number,
    preset: CapytorioTrainQuickPreset,
    stationA?: string,
    stationB?: string
  ): boolean {
    const rn = this.host.capytorioEngine?.railNetwork;
    if (!rn) return false;
    const ok = rn.applyQuickPreset(trainId, preset, stationA, stationB);
    if (ok) {
      AudioService.playCapytorioUiClick('pipette');
      this.host.markCapytorioDirty();
    }
    return ok;
  }

  public updateTrainSchedule(trainId: number, schedule: CapytorioTrainSchedule): boolean {
    const rn = this.host.capytorioEngine?.railNetwork;
    if (!rn) return false;
    const ok = rn.updateTrainSchedule(trainId, schedule);
    if (ok) {
      this.host.markCapytorioDirty();
    }
    return ok;
  }

  public addTrainInterrupt(trainId: number, interrupt: CapytorioTrainInterrupt): boolean {
    const rn = this.host.capytorioEngine?.railNetwork;
    if (!rn) return false;
    const ok = rn.addTrainInterrupt(trainId, interrupt);
    if (ok) {
      AudioService.playCapytorioUiClick('pipette');
      this.host.markCapytorioDirty();
    }
    return ok;
  }

  public removeTrainInterrupt(trainId: number, interruptIdOrIndex: string | number): boolean {
    const rn = this.host.capytorioEngine?.railNetwork;
    if (!rn) return false;
    let id = typeof interruptIdOrIndex === 'string' ? interruptIdOrIndex : '';
    if (typeof interruptIdOrIndex === 'number') {
      const tr = rn.getTrainById(trainId);
      const item = tr?.schedule.interrupts[interruptIdOrIndex];
      if (!item) return false;
      id = item.id;
    }
    const ok = rn.removeTrainInterrupt(trainId, id);
    if (ok) {
      AudioService.playCapytorioUiClick('tool');
      this.host.markCapytorioDirty();
    }
    return ok;
  }

  public renameTrainStop(stopId: number, name: string): boolean {
    const rn = this.host.capytorioEngine?.railNetwork;
    if (!rn) return false;
    const ok = rn.setTrainStopConfig(stopId, { name });
    if (ok) {
      this.host.markCapytorioDirty();
    }
    return ok;
  }

  public setTrainStopLimit(stopId: number, limit: number): boolean {
    const rn = this.host.capytorioEngine?.railNetwork;
    if (!rn) return false;
    const ok = rn.setTrainStopConfig(stopId, { trainLimit: limit });
    if (ok) {
      this.host.markCapytorioDirty();
    }
    return ok;
  }

  public updateTrainStopConfig(
    stopId: number,
    patch: Parameters<NonNullable<NonNullable<typeof this.host.capytorioEngine>['railNetwork']>['setTrainStopConfig']>[1]
  ): boolean {
    const rn = this.host.capytorioEngine?.railNetwork;
    if (!rn) return false;
    const ok = rn.setTrainStopConfig(stopId, patch);
    if (ok) {
      this.host.markCapytorioDirty();
    }
    return ok;
  }

  public addTemporaryRailStop(
    trainId: number,
    gx: number,
    gz: number,
    waitSeconds = 5
  ): boolean {
    const rn = this.host.capytorioEngine?.railNetwork;
    if (!rn) return false;
    const ok = rn.addTemporaryRailStop(trainId, gx, gz, waitSeconds);
    if (ok) {
      AudioService.playCapytorioUiClick('pipette');
      this.host.markCapytorioDirty();
    }
    return ok;
  }

  public setGoHerePickTrainId(trainId: number | null): void {
    const engine = this.host.capytorioEngine;
    if (!engine) return;
    engine.goHerePickTrainId = trainId;
    this.host.emitCapytorioSnapshot();
  }

  public cancelRollingStockUpgrade(trainId: number, carId?: number): boolean {
    const rn = this.host.capytorioEngine?.railNetwork;
    if (!rn) return false;
    const ok = rn.cancelRollingStockUpgrade(trainId, carId);
    if (ok) {
      AudioService.playCapytorioUiClick('tool');
      this.host.markCapytorioDirty();
    }
    return ok;
  }

  public setCargoWagonSlotLimit(trainId: number, carId: number, limit: number | null): boolean {
    const rn = this.host.capytorioEngine?.railNetwork;
    if (!rn) return false;
    const ok = rn.setCargoWagonSlotLimit(trainId, carId, limit);
    if (ok) {
      this.host.markCapytorioDirty();
    }
    return ok;
  }

  public setVehicleAutoFire(vehicleId: number, enabled: boolean): boolean {
    const vs = this.host.capytorioEngine?.vehicleSystem;
    if (!vs) return false;
    const ok = vs.setAutoFire(vehicleId, enabled);
    if (ok) {
      AudioService.playCapytorioUiClick(enabled ? 'alt_on' : 'alt_off');
      this.host.markCapytorioDirty();
    }
    return ok;
  }

  public fireVehicleManual(): boolean {
    const engine = this.host.capytorioEngine;
    if (!engine) return false;
    const fired = engine.fireVehicleManual();
    if (fired) {
      this.host.emitCapytorioSnapshot();
    }
    return fired;
  }

  public setVehicleFireHeld(held: boolean): void {
    this.vehicleFireHeld = Boolean(held);
  }

  public clearCapytronWaypoints(vehicleId: number): boolean {
    const vs = this.host.capytorioEngine?.vehicleSystem;
    if (!vs) return false;
    const ok = vs.clearCapytronWaypoints(vehicleId);
    if (ok) {
      AudioService.playCapytorioUiClick('tool');
      this.host.markCapytorioDirty();
    }
    return ok;
  }

  public addVehicleEquipment(
    vehicleId: number,
    itemId: CapytorioItemId,
    gx?: number,
    gy?: number
  ): boolean {
    const engine = this.host.capytorioEngine;
    const vs = engine?.vehicleSystem;
    if (!engine || !vs) return false;
    if (!engine.freeBuildMode && engine.getPocketItemCount(itemId) < 1) return false;
    const ok = vs.addEquipment(vehicleId, itemId, gx, gy);
    if (ok) {
      if (!engine.freeBuildMode) engine.consumePocketItem(itemId, 1);
      AudioService.playCapytorioUiClick('pipette');
      this.host.markCapytorioDirty();
    }
    return ok;
  }

  public removeVehicleEquipment(vehicleId: number, idx: number): CapytorioItemId | null {
    const engine = this.host.capytorioEngine;
    const vs = engine?.vehicleSystem;
    if (!engine || !vs) return null;
    const removed = vs.removeEquipment(vehicleId, idx);
    if (removed) {
      engine.addPocketItem(removed, 1);
      AudioService.playCapytorioUiClick('tool');
      this.host.markCapytorioDirty();
    }
    return removed;
  }

  public setVehicleSelectedWeapon(vehicleId: number, weaponIndex: number): boolean {
    const engine = this.host.capytorioEngine;
    const vs = engine?.vehicleSystem;
    if (!engine || !vs) return false;
    const ok = vs.setSelectedWeaponIndex(vehicleId, weaponIndex);
    if (ok) {
      AudioService.playCapytorioUiClick('tool');
      this.host.markCapytorioDirty();
    }
    return ok;
  }

  public executeBioAction(): {
    ok: boolean;
    message?: string;
    actionKind?: CapytorioBioActionKind;
  } {
    const engine = this.host.capytorioEngine;
    if (!engine) return { ok: false };
    const res = engine.executeActiveBioAction();
    if (res.ok) {
      if (engine.bioSettings.visualTheme === 'bio' && res.actionKind) {
        if (res.actionKind === 'leash_dog' || res.actionKind === 'release_leash') {
          AudioService.playBioLeashClick();
        } else if (res.actionKind === 'feed_treat') {
          AudioService.playBioDogOrangeCrunch();
        } else {
          AudioService.playBioDogHappyBark();
        }
      } else {
        AudioService.playCapytorioUiClick('pipette');
      }
      this.host.markCapytorioDirty();
      this.host.emitTelemetry();
    }
    return res;
  }
}
