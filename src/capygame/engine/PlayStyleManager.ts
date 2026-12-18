import * as THREE from 'three';
import {
  CapyModelGenerator,
  CapyMeshGroup,
  CollectibleOrangeGroup,
  DachshundCabooseGroup,
  DachshundSegmentGroup,
} from './CapyModelGenerator';
import type {
  CosmicUniverseBuilder,
  StellarColorMappingMode,
} from '@universe/CosmicUniverseBuilder';
import { SeamlessUniverseSimulator } from '@universe/SeamlessUniverseSimulator';
import { formatSystemSummaryLines } from '../config/systemSummary';
import {
  ExponentialFruitTree,
  HomePoolSystem,
  RealisticWorldEnvironment,
  SHARED_OCCLUDER_HEAD_CLIP,
  SHARED_OCCLUDER_HEAD_UV,
  SHARED_OCCLUDER_TAIL_CLIP,
  SHARED_OCCLUDER_VIEWPORT,
  evaluateSightlineEdgeAlphaAtScreenUv,
  installSightlineEdgeFadeShader,
} from './RealisticWorldEnvironment';
import {
  AdaptiveGpuMitigationResult,
  CHRONO_VESSEL_ONE_TO_ONE_SCALE,
  PerformanceLogTracker,
  computeAdaptiveGpuMitigation,
  computeDistrictTickStride,
  computeEffectiveCameraFar,
  computeEffectivePixelRatio,
  computeMouseLookAngles,
  computeVesselOneToOneTransform,
  computeZoomAdaptiveShadowHalfExtent,
  dampShortestAngle,
  doesSphereBlockPlayerSightline,
  findNextEffectiveMitigationLevel,
  findNextEffectivePromotionLevel,
  findPrevEffectiveMitigationLevel,
  classifyGovernorBottleneck,
  installFastMatrixCull,
  isLowMemoryEnvironment,
  isMobileEnvironment,
  shouldEnableOccluderDepthWrite,
  shouldRenderDistrict,
} from './gpu/FramePerformanceGovernor';
import { PerformanceProfiler } from './gpu/PerformanceProfiler';
import {
  ArcadeComboTelemetry,
  AstrophysicsPaletteMode,
  BountyEventType,
  BuildingType,
  CAPYBARA_FOREST_LOG_METERS,
  CapyGameSettings,
  CapyLodTier,
  CapySnakeTelemetry,
  ChronoVesselViewMode,
  COSMIC_GALAXIES,
  CosmicStage,
  DEFAULT_CAPY_SETTINGS,
  ForestMicroSpecimenId,
  ForestSubMode,
  GalaxyMorphology,
  GpuEngineTelemetry,
  GpuPipelineConfig,
  GpuQualityPreset,
  HEAD_ORANGE_VARIETIES,
  LiveModeTelemetry,
  MAX_UNIVERSE_LOG_METERS,
  MIN_UNIVERSE_LOG_METERS,
  PLAYABLE_CAPY_HEROES,
  PerformanceLogSnapshot,
  PerformanceAnalysisSnapshot,
  PlanetaryBiomeConfig,
  PlayableCapyHero,
  PlayStyle,
  PlayerStats,
  ProjectedObjectMarker,
  QuantumFocusMode,
  SolarSystemOrbitLabel,
  TopLevelGameMode,
  UNIVERSE_SCALE_BANDS,
  UniverseScaleBandId,
  UniverseScaleTelemetry,
  ZONE_LOCATIONS,
  findNearestScaleBandIndex,
  formatPhysicalScaleMeters,
  isForestGameMode,
  CapytorioLodSettings,
  CapytorioLodTelemetrySnapshot,
  OrbitTelemetry,
  OrbitTimeScaleId,
  ORBIT_TIME_SCALES,
} from '../types';
import { AudioService } from '../services/AudioService';
import { ProgressionService } from '../services/ProgressionService';
import { NativeBridge } from '../../services/NativeBridge';
import { AaaWorldVfxEngine } from './gpu/AaaWorldVfxEngine';
import { HardwareGpuEngine } from './gpu/HardwareGpuEngine';
import {
  collectUniqueProgramRenderables,
  compileSingleObjectSafe,
  scheduleSafeAsyncShaderCompile,
} from './gpu/SafeShaderCompile';
import { PbrTextureSynthesizer } from './gpu/PbrTextureSynthesizer';
import { getPresetPatchForGpuQuality } from './gpu/GpuEngineTypes';
import { PhysicsWorldBridge } from './physics/PhysicsWorldBridge';
import {
  FOREST_UNIFIED_ISLAND_BEACH_OUTER_RADIUS,
  FOREST_UNIFIED_ISLAND_CENTER_X,
  FOREST_UNIFIED_ISLAND_CENTER_Z,
  FOREST_UNIFIED_ISLAND_RADIUS,
  OPEN_OCEAN_SURFACE_Y,
  classifyDistrictAtWorldPos,
  sampleContiguousGroundY,
} from './physics/ContiguousWorldTopology';
import {
  RealisticLimbPose,
  SANE_CABOOSE_LINK_DIST,
  SANE_HERO_LINK_DIST,
  SANE_SEGMENT_SPACING,
  advanceDisplacementCoupledGaitPhase,
  computeLinearDachshundState,
  computeTerrainPitchAngle,
  evaluateRealisticLimbPose,
  solveBidirectionalSpinePass,
  solveSpineVerticalCoupling,
} from './physics/QuadrupedGaitSolver';
import {
  FOOT_BL,
  FOOT_BR,
  FOOT_FL,
  FOOT_FR,
  createAnatomyCutawayScratch,
  createCapySkeletalSimState,
  evaluateAnatomyZoomReveal,
  snapCapySkeletalFeetToHero,
  stepCapySkeletalLocomotion,
  type AnatomyCutawayWeights,
  type CapySkeletalSimState,
} from './physics/CapySkeletalLocomotionSolver';
import {
  ANATOMY_AUTO_ENGAGE_RADIUS_M,
  ANATOMY_CAMERA_MAX_RADIUS_M,
  ANATOMY_CAMERA_MIN_RADIUS_M,
  applyAnatomySubsystemHighlight,
  createAnatomyCameraWorldPoseScratch,
  createAnatomyHighlightScratch,
  createCapyAnatomyCameraState,
  exitAnatomyExplorer,
  focusAnatomySubsystem,
  orbitAnatomyCameraDelta,
  panAnatomyCameraByMoveInput,
  panAnatomyCameraScreenDelta,
  stepAnatomyExplorerCamera,
  zoomAnatomyCameraStep,
  type AnatomyCameraWorldPose,
  type AnatomySubsystemHighlightWeights,
  type AnatomySubsystemId,
  type CapyAnatomyCameraState,
} from './physics/CapyAnatomyExplorerMath';
import type { HeatPipeTileInfo, HeatPipeTileLookup } from './physics/HeatPipeFootAvoidance';
import {
  GhostPoseScratch,
  QuantizedGhostRun,
  YuzuGhostRecorder,
  createGhostPoseScratch,
  loadBestYuzuGhostRun,
  sampleGhostRunAtTime,
  saveBestYuzuGhostRunIfFaster,
} from './physics/YuzuGhostRecorder';
import { computeSpacePlatformSunLightIntensity } from '../universe/SpacePlatformBackdropMath';
import {
  applyStampedeGateInto,
  canEatSanctuaryFruit,
  computeDistanceToHomePoolTap,
  computeSanctuaryFruitMassGain,
  computeScaledDnaAward,
  computeYuzuCrownDnaReward,
  createSporeCritterCollisionScratch,
  createSporeOrbPickupScratch,
  createStampedeGateResultScratch,
  createStampedeGateRollScratch,
  createTapWashDropScratch,
  evaluateSporeCritterCollisionInto,
  evaluateSporeOrbPickupInto,
  isAtYuzuFinishLine,
  isHeroInHomePoolBasin,
  rollStampedeGateSpecInto,
  stepTapWashFruitDropInto,
} from '../forest/ForestGamesLogic';

const _tapWashDropScratch = createTapWashDropScratch();
const _sporeOrbPickupScratch = createSporeOrbPickupScratch();
const _sporeCritterCollisionScratch = createSporeCritterCollisionScratch();
const _stampedeGateResultScratch = createStampedeGateResultScratch();
const _stampedeGateRollScratch = createStampedeGateRollScratch();
import type {
  PhysicsEngineTelemetry,
  StaticBoxColliderSpec,
  StaticCircleColliderSpec,
} from './physics/PhysicsTypes';
import { clampStarSystemIndex } from './physics/ColliderMath';
import { disposeObject3DTree } from './gpu/ThreeDisposal';
import {
  ChronoVesselRig,
  SanctuaryChronoPadSystem,
} from './ChronoVesselRig';
import type { ForestBuilderHost } from '@forest/ForestDistrictBuilders';
import {
  CAPYTORIO_WALK_HOME_ALREADY_AT_RADIUS,
  CAPYTORIO_WALK_HOME_STOP_RADIUS,
  UFO_AIR_CRUISE_ALTITUDE_Y,
  UFO_CAPYTORIO_ORBITAL_SURFACE_MAX_LOG,
  UFO_CAPYTORIO_PAD_SNAP_RADIUS,
  UFO_CAPYTORIO_PAD_SURFACE_Y,
  UFO_LIFTOFF_ORBIT_HANDOFF_LOG,
  UFO_ORBIT_TARGET_LOG_METERS,
  UFO_TOUCH_BOARDING_RADIUS,
  beginAirFlightBoarding,
  beginAirFlightFromOrbit,
  beginAirFlightTouchdown,
  beginBoardingSequence,
  beginFinalTouchdown,
  beginOrbitalDescent,
  computeAirFlightAltitudeForCamera,
  computeAirFlightCameraPose,
  computeAirFlightSpeedForAltitude,
  computeCameraPoseForUfoAltitude,
  computeCapytorioAirFlightDistForOrbitLog,
  computeCapytorioOrbitHandoffLogForRadius,
  computeCapytorioWalkSpeedForAltitude,
  computeLandingPadDeployProgress01,
  computeOrbitalAscentLogSpeed,
  computeOrbitalDescentLogSpeed,
  computeRapidUniverseDescentLogSpeed,
  computeUfoApproachY,
  computeUfoRestingY,
  computeVelocityDynamicFovBoostDeg,
  createAirFlightCameraPoseScratch,
  createCapytorioWalkHomeTargetScratch,
  createUfoFlightSample,
  createUfoFlightState,
  formatUfoAltitudeMeters,
  getUfoLandingSiteSpec,
  isNearParkedUfo,
  isUfoCloseEnoughToLand,
  isUfoHighEnoughForOrbit,
  resolveCapytorioWalkHomeTarget,
  resolveRapidUniverseDescentStartLog,
  resolveSmoothDescentStartLog,
  setParkedOnGroundImmediate,
  shouldAutoLandOverCapytorioPad,
  stepAirFlightKinematics,
  stepUfoFlightSequence,
  type AirFlightCameraPoseScratch,
  type CapytorioWalkHomeTargetScratch,
  type PlanetHemisphereId,
  type UfoFlightPhase,
  type UfoFlightSample,
  type UfoFlightState,
  type UfoLandingSiteSpec,
} from './UfoFlightSequence';
import {
  INTERPLANETARY_ARRIVAL_ORBIT_LOG,
  cancelInterplanetaryTransfer,
  computeCircularOrbitalSpeedMps,
  createInterplanetaryFlightState,
  createOrbitalNavigationState,
  getCapytorioPlanetOrbitSpec,
  getOrbitalPlanetOrbitSpec,
  isCapytorioPlanetId,
  isOrbitalPlanetId,
  resetOrbitalNavigationState,
  startInterplanetaryTransfer,
  stepInterplanetaryTransfer,
  stepOrbitalAndReentryPhysics,
  type CapytorioPlanetId,
  type InterplanetaryFlightState,
  type OrbitalPhysicsStepInput,
  type OrbitalPlanetId,
} from './OrbitalFlightPhysics';
import {
  CAPYTORIO_BUILDING_CORNER_RADIUS,
  HERO_BUILDING_SQUEEZE_RADIUS,
  HERO_COLLISION_RADIUS,
  CAPYTORIO_INSERTER_IDLE_GRAB_DELAY_SEC,
  SMART_DRAG_RELATIVE_DEADZONE_M,
  UFO_HULL_COLLISION_RADIUS,
  beginInserterHeroPickup,
  beginUndergroundBeltTransit,
  computeCapytorioMachineWorldAabb,
  computePoleWeavePose,
  computeSmartDragHeroFollowStep,
  createAabb2DScratch,
  createCirclePushScratch,
  createInserterHeroPickupState,
  createSmartDragHeroFollowScratch,
  createUndergroundBeltTransitState,
  createWaterSwimState,
  evaluatePipeVaultHop,
  isCapytorioJumpablePipeVariant,
  isCapytorioMachineSolid,
  isCapytorioWeavablePoleVariant,
  resetInserterHeroPickupState,
  resetUndergroundBeltTransitState,
  resetWaterSwimState,
  resolveCircleAabbPush,
  resolveCircleCirclePush,
  resolveCircleRoundedAabbPush,
  stepInserterHeroPickup,
  stepUndergroundBeltTransit,
  stepWaterSwimAnimation,
  type Aabb2DScratch,
  type CirclePushScratch,
  type InserterHeroPickupState,
  type PipeVaultHopScratch,
  type PoleWeavePoseScratch,
  type SmartDragHeroFollowScratch,
  type UndergroundBeltTransitState,
  type WaterSwimState,
} from './SurfaceCollisionMath';
import {
  DEFAULT_PROCEDURAL_GAME_CONFIG,
  ProceduralGameConfig,
  cloneProceduralConfig,
  mulberry32,
  parseHexColorString,
} from '../config/ProceduralGameConfig';
import { computeCosmicAgeGyr } from '@universe/SeamlessUniverseSimulator';
import {
  CAPYBARA_FOREST_LAUNCH_BASE_LOG,
  CAPYTORIO_ANATOMY_ZOOM_MIN_DIST,
  CAPYTORIO_OBLIQUE_BASE_RADIUS_M,
  CAPYTORIO_ORBIT_HANDOFF_DIST,
  CAPYTORIO_ORBIT_HANDOFF_LOG_METERS,
  CAPYTORIO_WALK_MAX_ZOOM_DIST,
  CAPYTORIO_ZOOM_MIN_DIST,
  FlightTrajectoryMode,
  MEDIA_SPEED_GEARS,
  MediaSpeedAction,
  SOLAR_MAP_TOP_DOWN_PITCH_RAD,
  SOLAR_MAP_VIEW_TARGET_LOG_METERS,
  STEADY_TARGET_GLIDE_MAX_LOG_PER_SEC,
  SURFACE_ANATOMY_ZOOM_MIN_DIST,
  SURFACE_ZOOM_MIN_DIST,
  SURFACE_ZOOM_ORBIT_THRESHOLD,
  clampForwardFlightSpeed,
  computeAdaptiveCruiseSpeedMultiplier,
  computeCapytorioZoomStep,
  computeContinuousSpaceZoomLogSpeed,
  computeContinuousSurfaceZoomRate,
  computeInfiniteZoomHorizonMinPitch,
  computeOrbitalZoomThrottleStep,
  computeSolarSystemMapBlend,
  computeSpiralOrbitAngleRadians,
  computeSurfaceZoomStep,
  evaluateActiveSimulationSubsystems,
  resolveTopLevelGameMode,
  stepFlightSpeedGear,
  stepMediaSpeedControl,
  stepSteadyLogScaleTowardTarget,
} from './UniverseScaleMath';
import {
  COMBO_WINDOW_SEC,
  DESCENT_RING_SPECS,
  MutableComboState,
  computeContinuousDescentCamRadius,
  computeDescentApproachDampingFactor,
  computeOrbitalSurfaceBlend,
  createEmptyComboState,
  registerComboHit,
  smoothstep01,
  tickComboDecay,
} from './GameplayFunMath';
import type {
  ApplyCapytorioMapGenOptions,
  Capytorio3DRenderer,
  CapytorioAutopilotRunner,
  CapytorioAutopilotTutorialKind,
  CapytorioClipboardToolState,
  CapytorioDirection,
  CapytorioFactoryEngine,
  CapytorioHostBridge,
  CapytorioInserterFilterMode,
  CapytorioItemId,
  CapytorioMachineType,
  CapytorioMapGenConfig,
  CapytorioMapSearchHighlight,
  CapytorioMapSearchPin,
  CapytorioMapSearchResponse,
  CapytorioPlayController,
  CapytorioRecipeId,
  CapytorioSavedBlueprint,
  CapytorioSelectionShape,
  CapytorioSerializedState,
  CapytorioSpaceLocationId,
  CapytorioSpaceRouteStop,
  CapytorioSplitterPriority,
  CapytorioStepCallbacks,
  CapytorioTechId,
  CapytorioTileInspection,
  CapytorioUiSnapshot,
  CapytorioUniverseManager,
  SmartBeltDragSession,
  SmartPipeDragSession,
  SmartPoleDragSession,
  SmartUndergroundBeltDragSession,
  SmartUndergroundPipeDragSession,
  StarterTutorialSnapshot,
  StarterTutorialSpeed,
} from '@capytorio/index';
import {
  CAPYTORIO_TILE_SIZE_CONST as CAPYTORIO_TILE_SIZE,
  CAPYTORIO_WORLD_ORIGIN_X_CONST as CAPYTORIO_WORLD_ORIGIN_X,
  CAPYTORIO_WORLD_ORIGIN_Z_CONST as CAPYTORIO_WORLD_ORIGIN_Z,
  capytorioGridToWorldXLite as capytorioGridToWorldX,
  capytorioGridToWorldZLite as capytorioGridToWorldZ,
  extractCapytorioRequiredTiers,
  worldToCapytorioGridXLite as worldToCapytorioGridX,
  worldToCapytorioGridZLite as worldToCapytorioGridZ,
} from '@capytorio/CapytorioStateGuard';
import {
  getLoadedCapytorioRuntime,
  loadCapytorioRuntime,
  type CapytorioRuntimeBundle,
} from '@capytorio/CapytorioModuleLoader';
import {
  findClearSanctuarySpot,
  getSanctuaryBuildingRadius,
  isSanctuarySpotClear,
} from '@forest/ForestPlacementMath';
import {
  isSurfaceUrlHashRoute,
  readInitialLocationRoute,
  resolveUniverseBandForLogMeters,
  type UrlHashRoute,
} from './UrlHashRoute';

const CAPYTORIO_OBLIQUE_PITCH_RAD = (68 * Math.PI) / 180;
const CAPYTORIO_HIGH_ORBIT_PITCH_RAD = (84 * Math.PI) / 180;
const LOD_REASON_LABELS = ['LOD->T0', 'LOD->T1', 'LOD->T2', 'LOD->T3'] as const;
const _orbitalBlendScratch = {
  inSurfaceWindow: false,
  terrestrialBlend: 0,
  archipelagoVisible: false,
};
const _moveIntentScratch: {
  forwardInput: number;
  walkDir: 1 | -1;
  hasWalkIntent: boolean;
  tractionMult: number;
  effectiveSpeed: number;
} = {
  forwardInput: 0,
  walkDir: 1,
  hasWalkIntent: false,
  tractionMult: 1,
  effectiveSpeed: 0,
};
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
const _capytorioAltPose = {
  distScale: 1.0,
  altitudeRadius: CAPYTORIO_OBLIQUE_BASE_RADIUS_M,
  logAlt: Math.log10(CAPYTORIO_OBLIQUE_BASE_RADIUS_M),
  pitchRad: CAPYTORIO_OBLIQUE_PITCH_RAD,
  dy: Math.sin(CAPYTORIO_OBLIQUE_PITCH_RAD) * CAPYTORIO_OBLIQUE_BASE_RADIUS_M,
  dz: Math.cos(CAPYTORIO_OBLIQUE_PITCH_RAD) * CAPYTORIO_OBLIQUE_BASE_RADIUS_M,
};

const CAPYTORIO_ANATOMY_PITCH_RAD = (22 * Math.PI) / 180;
const CAPYTORIO_HIGH_ALT_GLOBE_ACTIVATE_M = 32_000;
const EMPTY_SOLAR_ORBIT_LABELS: SolarSystemOrbitLabel[] = [];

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

// Pre-allocated math helpers for zero per-frame garbage collection
const _tempVec3 = new THREE.Vector3();
const _samplePos = new THREE.Vector3();
const _camTarget = new THREE.Vector3();
const _lookTarget = new THREE.Vector3();
const _rollAxis = new THREE.Vector3();
const _dummyObj = new THREE.Object3D();
const _raycaster = new THREE.Raycaster();
const _occluderRaycaster = new THREE.Raycaster();
const _headWorldPos = new THREE.Vector3();
const _heroTorsoWorldPos = new THREE.Vector3();
const _rayTargetPos = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _capyGroundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _capyGroundHit = new THREE.Vector3();
const _capyPointerNdc = new THREE.Vector2();
const _beltVelScratch: [number, number] = [0, 0];
const _camForward = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _camUp = new THREE.Vector3();
const _ringPosScratch = new THREE.Vector3();
const _ringVesselScratch = new THREE.Vector3();
const _rayHits: THREE.Intersection[] = [];
const _occluderCandidates: THREE.Object3D[] = [];
const _rendererSizeVec2 = new THREE.Vector2(1280, 720);
const _occProjectedNdc = new THREE.Vector3();
const _pointerNdc = new THREE.Vector2();
const _vesselUprightQuat = new THREE.Quaternion();
const _vesselEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _galaxyArmWorldDir = new THREE.Vector3();
const _vesselNavQuat = new THREE.Quaternion();
const _vesselNavEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _colorHelper = new THREE.Color();
const _colorHelper2 = new THREE.Color();
const _seamlessSkyColor = new THREE.Color();
const _seamlessFocalPos = new THREE.Vector3();
const _sanctuaryGroundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _ghostWorldHit = new THREE.Vector3();
const _storyDescentStartCam = new THREE.Vector3(0, 6, 30);
const _storyDescentStartLook = new THREE.Vector3(0, 0, 0);
const _storySelectionCamPos = new THREE.Vector3(0, 4.2, 9.8);
const _storySelectionLook = new THREE.Vector3(0, 0.9, -1.0);
const _spineSupportY = new Float32Array(52);
const _cachedPoolSpec = { x: -8.8, z: 3.0, radius: 4.8 };
const EMPTY_PROJECTED_MARKERS: ProjectedObjectMarker[] = [];

const SNAKE_PATH_CAPACITY = 800;
const MAX_DACHSHUND_SEGMENTS = 48;
const DACHSHUND_SEGMENT_SPACING = SANE_SEGMENT_SPACING;
const MAX_SPINE_NODES = MAX_DACHSHUND_SEGMENTS + 2;
const MAX_SPINE_BEND_RAD = 0.52; // ~30 deg max articulation bend so backing up never jackknifes
const MAX_SOLID_SQUASH = 0.06; // Solid body: <= 6% slight compression on impact
const MAX_PHYSICS_FRUITS = 64;
const POND_OVERFLOW_FRUIT_THRESHOLD = 6;
const MAX_SANCTUARY_BUDDIES = 12;
const MAX_SPORE_ORBS = 72;
const MAX_SPORE_CRITTERS = 32;
const MAX_BREAKOUT_BALLS = 8;
const MAX_BREAKOUT_POWERUPS = 6;
const MAX_BREAKOUT_ROWS = 7;
const MAX_BREAKOUT_COLS = 7;
const MAX_RUNNER_HERD = 22;
const CHRONO_PAD_X = 9.8;
const CHRONO_PAD_Z = 12.6;
const CHRONO_PAD_RADIUS = 2.65;

function normalizeAngleSigned(angle: number): number {
  let a = angle % (Math.PI * 2);
  if (a > Math.PI) a -= Math.PI * 2;
  if (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function distSqPointToSegment2D(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): number {
  const abx = bx - ax;
  const abz = bz - az;
  const lenSq = abx * abx + abz * abz;
  if (lenSq < 0.0001) {
    const dx = px - ax;
    const dz = pz - az;
    return dx * dx + dz * dz;
  }
  let t = ((px - ax) * abx + (pz - az) * abz) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const cx = ax + abx * t;
  const cz = az + abz * t;
  const dx = px - cx;
  const dz = pz - cz;
  return dx * dx + dz * dz;
}

export interface PhysicsFruit {
  active: boolean;
  inPond: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  radius: number;
  varietyIndex: number;
  squash: number;
  squashVel: number;
  pickupDelay: number;
  bobPhase: number;
  mesh: CollectibleOrangeGroup;
}

export interface PlacementGhostStatus {
  active: boolean;
  type: BuildingType | null;
  name: string;
  x: number;
  z: number;
  valid: boolean;
}

export interface GameEventCallbacks {
  onProgressEarned: (dna: number, mode: PlayStyle, score: number) => void;
  onTelemetryUpdate: (telemetry: LiveModeTelemetry) => void;
  onSnakeTelemetryUpdate?: (snake: CapySnakeTelemetry) => void;
  onModeNotification?: (msg: string) => void;
  onPortalEntered?: (targetMode: PlayStyle) => void;
  onBuildingGhostConfirmed?: (
    type: BuildingType,
    name: string,
    x: number,
    z: number,
    description: string
  ) => void;
  onPlacementGhostChange?: (ghost: PlacementGhostStatus) => void;
  onCosmicStateChange?: (
    stage: CosmicStage,
    galaxyIdx: number,
    starIdx: number,
    planetIdx: number,
    landingIdx: number,
    heroIdx: number,
    flashOpacity: number
  ) => void;
  onUniverseScaleChange?: (scaleInfo: UniverseScaleTelemetry) => void;
  onOrbitTelemetryChange?: (telemetry: OrbitTelemetry) => void;
  onZoomThumbnailUpdated?: (bandId: UniverseScaleBandId, dataUrl: string) => void;
  onZoomThumbnailsReset?: () => void;
  onForestSpecimenDiscovered?: (specimenId: ForestMicroSpecimenId, label: string) => void;
  onBountyEvent?: (eventType: BountyEventType, amount?: number) => void;
  onCapytorioChange?: (snap: CapytorioUiSnapshot) => void;
  onCapytorioFactorySaved?: (serialized: CapytorioSerializedState, immediate?: boolean) => void;
  onCapytorioStarterTutorialUpdate?: (snapshot: StarterTutorialSnapshot) => void;
  onSimLabSnapshot?: (
    snapshot: import('../capytorio/simlab/SimLabPlaybackController').SimLabPlaybackSnapshot | null
  ) => void;
  onAnatomyExplorerStateChange?: (active: boolean, selectedSubsystem: AnatomySubsystemId) => void;
}

export class PlayStyleManager {
  public scene: THREE.Scene;
  public camera: THREE.PerspectiveCamera;
  public renderer: THREE.WebGLRenderer;
  public readonly isSoftwareGl: boolean;
  public readonly performanceLog = new PerformanceLogTracker();
  private pendingAlertWorkMs: number = 0;
  private pendingAlertStageStr: string = '';
  private readonly boundBuildAlertDiagnostics = (
    severity: 'warn' | 'critical',
    fps: number,
    effectiveMs: number,
    cause: string,
    mitigation: string
  ): { hotspotSummary: string; diagnosticReport: string } =>
    this.buildAlertDiagnosticSnapshot(
      severity,
      fps,
      effectiveMs,
      this.pendingAlertWorkMs,
      this.pendingAlertStageStr,
      cause,
      mitigation
    );
  public readonly profiler = new PerformanceProfiler();

  public currentMode: PlayStyle = 'sanctuary';
  private stats: PlayerStats;
  private settings: CapyGameSettings;
  private callbacks: GameEventCallbacks;
  private telemetryTimer: number = 0;

  // Adaptive GPU FPS Optimizer state (zero per-frame allocations)
  private adaptiveMitigationLevel: number = 0;
  private adaptiveLastStepMs: number = 0;
  private adaptiveRecoveryAccumSec: number = 0;
  private adaptivePromotionAccumSec: number = 0;
  private adaptiveShadowPromotionLockedOut: boolean = false;
  private adaptiveLowPerfStreak: number = 0;
  private lastKnownProgramCount: number = 0;
  private pendingAdaptiveGpuConfig: GpuPipelineConfig | null = null;
  private readonly adaptiveMitigationResult: AdaptiveGpuMitigationResult = {
    level: 0,
    postProcessingEnabled: true,
    ssaoEnabled: true,
    bloomEnabled: true,
    bloomStrength: 0.15,
    shadowQuality: 'pcf_soft',
    antiAliasing: 'msaa_fxaa',
    resolutionScale: 1.0,
    maxCapyLodTier: 3,
    disabledFeatures: [],
    promotedFeatures: [],
  };
  private readonly effectiveGpuConfigScratch: GpuPipelineConfig = {
    qualityPreset: 'high',
    postProcessingEnabled: true,
    visualFilterPreset: 'natural_pbr',
    toneMapping: 'agx',
    exposure: 1.02,
    textureFilter: 'trilinear_aniso',
    anisotropyLevel: 8,
    shadowQuality: 'pcf_soft',
    antiAliasing: 'msaa_fxaa',
    resolutionScale: 1.0,
    bloomEnabled: true,
    bloomStrength: 0.15,
    ssaoEnabled: true,
    sharpenAmount: 0.26,
  };

  // Shared 3D World Groups (all 5 game zones live simultaneously in one contiguous world)
  private worldBaseGroup = new THREE.Group();
  private archipelagoStructuresGroup = new THREE.Group();
  private sanctuaryGroup = new THREE.Group();
  private sporeGroup = new THREE.Group();
  private capytorioGroup = new THREE.Group();
  private runnerGroup = new THREE.Group();
  private fallGuysGroup = new THREE.Group();

  // Cosmic Genesis & Multi-Scale Universe State
  public cosmicStage: CosmicStage = 'playing';
  public cosmicBuilder: CosmicUniverseBuilder | null = null;
  private cosmicBuilderLoadPromise: Promise<CosmicUniverseBuilder | null> | null = null;
  private isLowMemDevice: boolean = false;
  public seamlessUniverse: SeamlessUniverseSimulator;
  public chronoVessel!: ChronoVesselRig;
  public chronoPad: SanctuaryChronoPadSystem | null = null;
  public seamlessZoomActive: boolean = false;
  private vesselMode: ChronoVesselViewMode = 'chase_pod';
  private cruiseVelocityLogPerSec: number = 0;
  private targetCruiseVelocityLogPerSec: number = 0;
  private proceduralConfig: ProceduralGameConfig = cloneProceduralConfig(
    DEFAULT_PROCEDURAL_GAME_CONFIG
  );
  private proceduralPrng: () => number = mulberry32(
    DEFAULT_PROCEDURAL_GAME_CONFIG.meta.seed
  );
  private currentLogScaleMeters: number = MAX_UNIVERSE_LOG_METERS;
  private targetLogScaleMeters: number = MAX_UNIVERSE_LOG_METERS;
  private autoLandAtForestPending: boolean = false;
  private autoLandRapidUniverseActive: boolean = false;
  private capytorioAutoLandAirDiveActive: boolean = false;
  private capytorioAutoLandAirDiveElapsedSec: number = 0;
  private capytorioLandingPadDeployPending: boolean = false;
  private capytorioLandingPadDeployBurstEmitted: boolean = false;
  private orbitalAscentFromSurfaceActive: boolean = false;
  private autoLandTargetMode: 'sanctuary' | 'capytorio' = 'sanctuary';
  private lastLaunchSourceMode: 'sanctuary' | 'capytorio' = 'sanctuary';
  private ufoFlightState: UfoFlightState = createUfoFlightState(
    'orbit_flight',
    getUfoLandingSiteSpec(
      'sanctuary',
      CHRONO_PAD_X,
      CHRONO_PAD_Z,
      CAPYTORIO_WORLD_ORIGIN_X,
      CAPYTORIO_WORLD_ORIGIN_Z
    ),
    CHRONO_VESSEL_ONE_TO_ONE_SCALE
  );
  private readonly ufoFlightSample: UfoFlightSample = createUfoFlightSample();
  private readonly ufoAirCamPoseScratch: AirFlightCameraPoseScratch =
    createAirFlightCameraPoseScratch();
  private readonly ufoLiveCamPoseScratch: AirFlightCameraPoseScratch =
    createAirFlightCameraPoseScratch();
  private readonly ufoLiveAltPoseScratch = {
    distScale: 1.0,
    altitudeRadius: CAPYTORIO_OBLIQUE_BASE_RADIUS_M,
    logAlt: Math.log10(CAPYTORIO_OBLIQUE_BASE_RADIUS_M),
    pitchRad: CAPYTORIO_OBLIQUE_PITCH_RAD,
    dy: Math.sin(CAPYTORIO_OBLIQUE_PITCH_RAD) * CAPYTORIO_OBLIQUE_BASE_RADIUS_M,
    dz: Math.cos(CAPYTORIO_OBLIQUE_PITCH_RAD) * CAPYTORIO_OBLIQUE_BASE_RADIUS_M,
  };
  private nearParkedUfoCached: boolean = false;
  private ufoCanLandHereCached: boolean = true;
  private ufoCanEnterOrbitCached: boolean = false;
  private ufoFlyingHomeActive: boolean = false;
  private capytorioWalkHomeActive: boolean = false;
  private capytorioWalkHomeFastDiveHeld: boolean = false;
  private simLabSandboxActive: boolean = false;
  private simLabTinkerEnabled: boolean = false;
  private simLabController:
    | import('../capytorio/simlab/SimLabPlaybackController').SimLabPlaybackController
    | null = null;
  private simLabMountPromise: Promise<
    import('../capytorio/simlab/SimLabPlaybackController').SimLabPlaybackController | null
  > | null = null;
  private simLabStash: {
    capytorioUniverse: CapytorioUniverseManager | null;
    capytorioEngine: CapytorioFactoryEngine | null;
    savedPlayerFactory: PlayerStats['capytorioFactory'] | undefined;
    activeCapytorioPlanetId: CapytorioPlanetId;
    mapGenPlanetId: CapytorioPlanetId;
    mapGenConfig: unknown;
    heroLocalX: number;
    heroLocalY: number;
    heroLocalZ: number;
    heroYaw: number;
    capytorioObliqueZoomDist: number;
    currentMode: PlayStyle;
    seamlessZoomActive: boolean;
    currentLogScaleMeters: number;
  } | null = null;
  private forestAutoWalkActive: boolean = false;
  private forestAutoWalkTargetX: number = 0;
  private forestAutoWalkTargetZ: number = 0;
  private readonly forestGroundPlaneScratch = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly forestGroundHitScratch = new THREE.Vector3();
  private readonly capytorioWalkHomeTargetScratch: CapytorioWalkHomeTargetScratch =
    createCapytorioWalkHomeTargetScratch();
  private ufoAltitudeMetersCached: number = 0;
  private lastPublishedViewAltY: number = -1;
  private ufoLastPublishedAltLabel: string = '';
  private ufoAltitudeTelemetryAccum: number = 0;
  private readonly orbitalNavState = createOrbitalNavigationState();
  private readonly orbitalPhysicsInputScratch: OrbitalPhysicsStepInput = {
    logScaleMeters: 5.5,
    altitudeMeters: 26,
    verticalSpeedMps: 0,
    steerX: 0,
    steerZ: 0,
    isOrbitalAscent: false,
    isAutoLanding: false,
    isPlanetaryOrbit: false,
    isCapytorioContext: false,
    isHemisphereSlewing: false,
    idleLookMs: 0,
  };
  private prevAirFlightAltMeters: number = 26;
  private orbitalAscentAnchorX: number | null = null;
  private orbitalAscentAnchorZ: number | null = null;
  private capytorioAirDescentCoastLogVel: number = 0;
  private ufoAirFlightTargetX: number | null = null;
  private ufoAirFlightTargetZ: number | null = null;
  private customCapytorioUfoSite: UfoLandingSiteSpec | null = null;
  private customSanctuaryUfoSite: UfoLandingSiteSpec | null = null;
  private ufoLandingReticleMesh: THREE.Mesh | null = null;
  private ufoLandingReticleMat: THREE.MeshBasicMaterial | null = null;
  private ufoLandingReticleGeo: THREE.RingGeometry | null = null;
  private readonly collisionPushScratch: CirclePushScratch = createCirclePushScratch();
  private readonly buildingAabbScratch: Aabb2DScratch = createAabb2DScratch();
  private readonly nearbySolidMachinesScratch: unknown[] = [];
  private readonly ufoLandingEvalScratch = {
    canLand: true,
    padX: 0,
    padSurfaceY: 0,
    padZ: 0,
    disembarkX: 0,
    disembarkGroundY: 0,
    disembarkZ: 0,
  };
  private lastPublishedUfoPhase: UfoFlightPhase = 'orbit_flight';
  private readonly ufoCinematicCamStartPos = new THREE.Vector3();
  private readonly ufoCinematicCamTargetPos = new THREE.Vector3();
  private readonly ufoCinematicCamLookAt = new THREE.Vector3();
  private capytorioObliqueZoomDist: number = 1.0;
  private capytorioPlanetFadeActive: boolean = false;
  private spacePlatformLightingActive: boolean = false;
  private readonly heroSkeletalState: CapySkeletalSimState = createCapySkeletalSimState();
  private readonly heroAnatomyCutaway: AnatomyCutawayWeights = createAnatomyCutawayScratch();
  private readonly heroAnatomyCameraState: CapyAnatomyCameraState = createCapyAnatomyCameraState();
  private readonly heroAnatomyHighlightScratch: AnatomySubsystemHighlightWeights =
    createAnatomyHighlightScratch();
  private readonly heroAnatomyCamPoseScratch: AnatomyCameraWorldPose =
    createAnatomyCameraWorldPoseScratch();
  private readonly heroAnatomySeedScratch = {
    camX: 0,
    camY: 0,
    camZ: 0,
    heroWx: 0,
    heroWy: 0,
    heroWz: 0,
    heroYaw: 0,
    heroScale: 1,
  };
  private anatomyPreExplorerCameraDist: number | null = null;
  private anatomyPreExplorerCapytorioDist: number | null = null;
  private heroAnatomyRig: import('./CapyAnatomyRig').CapyAnatomyRig | null = null;
  private heroAnatomyLoading: boolean = false;
  private heroHotSizzleAudioCooldown: number = 0;
  private heroAnatomyTelemetryAccum: number = 0;
  private lastPublishedAnatomyActive: boolean = false;
  private lastPublishedHotPaws: boolean = false;
  private readonly heroHeatPipeLookup: HeatPipeTileLookup = (
    gx: number,
    gz: number,
    out: HeatPipeTileInfo
  ): boolean => {
    const engine = this.capytorioEngine;
    if (!engine) return false;
    const m = engine.getMachineAt(gx, gz);
    if (!m || m.variantItemId !== 'heat_pipe') return false;
    engine.ensureHeatNetworkSynced();
    out.isHeatPipe = true;
    out.temperatureC = engine.heatNetwork.getMachineTemperatureC(m.id);
    out.neighborMask = engine.heatNetwork.getHeatPipeNeighborMask(m.id);
    return true;
  };
  private readonly heroWorldGroundSampler = (wx: number, wz: number): number => {
    const zone = ZONE_LOCATIONS[this.currentMode];
    if (this.currentMode === 'capytorio') {
      return 0;
    }
    return this.getSupportSurfaceY(wx - zone.x, wz - zone.z);
  };
  private readonly heroSkeletalParamsScratch = {
    dt: 0.016,
    heroWx: 0,
    heroWy: 0,
    heroWz: 0,
    heroYaw: 0,
    heroVelX: 0,
    heroVelZ: 0,
    heroScale: 1,
    isAirborne: false,
    isSwimming: false,
    hasWalkIntent: false,
    walkDir: 1 as 1 | -1,
    sampleGroundY: undefined as ((wx: number, wz: number) => number) | undefined,
    heatPipeLookup: null as HeatPipeTileLookup | null,
  };
  private continuousZoomHoldDir: -1 | 0 | 1 = 0;
  private continuousZoomHoldElapsedSec: number = 0;
  private rapidReturnToGroundActive: boolean = false;
  private surfaceCameraOrbitReturnMode: 'capytorio_walk' | 'forest_walk' | null = null;
  private surfaceCameraReturnSubMode: PlayStyle = 'sanctuary';
  private quantumFocusMode: QuantumFocusMode = 'auto';
  private autoZoomDirection: -1 | 0 | 1 = 0;
  public flightTrajectory: FlightTrajectoryMode = 'spiral';
  private lastPlayingForwardSpeed: number = 0.16;
  private readonly spiralBandLogs: readonly number[] = UNIVERSE_SCALE_BANDS.map(
    (b) => b.logMeters
  );
  private seamlessTelemetryAccum: number = 0;
  private lastSoftwareRenderMs: number = -1000;
  public allFeaturesUnlockedOverride: boolean = false;
  private disposed: boolean = false;
  private idleWarmupCancel: (() => void) | null = null;
  private forestBuildersMod: typeof import('@forest/ForestDistrictBuilders') | null = null;
  private forestBuildersPromise: Promise<typeof import('@forest/ForestDistrictBuilders')> | null = null;
  private readonly chronoPadX: number = CHRONO_PAD_X;
  private readonly chronoPadZ: number = CHRONO_PAD_Z;

  // Dynamic Scale-Band Thumbnail Snapshot State (reusable 256x160 offscreen canvas, zero per-frame allocs)
  private thumbCanvas: HTMLCanvasElement | null = null;
  private thumbCtx: CanvasRenderingContext2D | null = null;
  private thumbCaptureInFlight: boolean = false;
  private thumbStyleEpoch: number = 1;
  private readonly occMatSingleScratch: THREE.Material[] = [];
  private readonly origMatSingleScratch: THREE.Material[] = [];
  private thumbBandVersion: Partial<Record<UniverseScaleBandId, number>> = {};
  private thumbSettledBandId: UniverseScaleBandId | null = null;
  private thumbSettledAccumSec: number = 0;
  private pendingThumbnailBandId: UniverseScaleBandId | null = null;

  public selectedGalaxyIndex: number = 0;
  public selectedStarIndex: number = 0;
  public selectedPlanetIndex: number = 1;
  public selectedLandingIndex: number = 0;
  public selectedCapyHeroIndex: number = 0;
  public orbitTimeScale: OrbitTimeScaleId = '1_orbit_min';
  public activeBiome: PlanetaryBiomeConfig =
    (COSMIC_GALAXIES[0].starSystems[0].planets.find((p) => p.landingSpots.length > 0)
      ?.landingSpots[0].biome) || {
      biomeName: 'Emerald Onsen Bay',
      skyHex: 0x38bdf8,
      fogHex: 0x38bdf8,
      oceanHex: 0x0284c7,
      islandGrassHex: 0x4ade80,
      beachSandHex: 0xfde68a,
      floraPaletteHexes: [0xfef08a, 0xf472b6, 0x93c5fd, 0xd8b4fe, 0xe2e8f0],
      gravityMultiplier: 1.0,
    };
  public activeHeroSpec: PlayableCapyHero = PLAYABLE_CAPY_HEROES[0];

  private cosmicCamPos = new THREE.Vector3(0, 0, 26);
  private cosmicCamLook = new THREE.Vector3(0, 0, 0);
  private cosmicOrbitYaw: number = 0;
  private cosmicOrbitPitch: number = 0.28;
  private orbitalHemisphereSlewTargetYaw: number | null = null;
  private launchedFromSurfaceOrbit: boolean = false;
  private lastPublishedPlanetHemisphere: PlanetHemisphereId = 'forest';
  public activeOrbitalPlanetId: OrbitalPlanetId = 'earth';
  public activeCapytorioPlanetId: CapytorioPlanetId = 'capys_world';
  private pendingCapytorioPlanetSurface: CapytorioPlanetId | null = null;
  private interplanetaryFlight: InterplanetaryFlightState = createInterplanetaryFlightState();
  private interplanetaryAutoLandOnArrival: boolean = false;
  private lastPublishedInterplanetaryPct: number = -1;
  private surfaceCamYaw: number = Math.PI;
  private surfaceCamPitch: number = 0.44;
  private mouselookLastActiveTimeMs: number = -100000;
  private mouselookLocked: boolean = false;
  private mouselookBankX: number = 0;
  private mouselookPitchZ: number = 0;
  public cosmicZoomMultiplier: number = 1.0;
  private cosmicDescentElapsed: number = 0;
  private lastDiscoveredSpecimenId: ForestMicroSpecimenId | null = null;
  private readonly gpuWakeParamsScratch = new Float32Array(4);

  // Photorealistic Hardware-Accelerated 3D GPU Engine, AAA VFX, World, Mountains, Home Pool & Exponential Trees
  public gpuEngine!: HardwareGpuEngine;
  public vfxEngine!: AaaWorldVfxEngine;
  public worldEnv!: RealisticWorldEnvironment;
  public homePool!: HomePoolSystem;
  public sanctuaryTrees: ExponentialFruitTree[] = [];
  public physicsFruits: PhysicsFruit[] = [];
  private fruitsGroup = new THREE.Group();

  // Dynamic Biome Meshes, Causeway Lanterns, AAA Camera Trauma & Selectable Capybara Heroes Circle
  private oceanMesh: THREE.Mesh | null = null;
  private sanctuaryIslandMesh: THREE.Mesh | null = null;
  private sanctuaryBeachMesh: THREE.Mesh | null = null;
  private sanctuaryDecorMesh: THREE.InstancedMesh | null = null;
  private causewayLanternMat: THREE.MeshStandardMaterial | null = null;
  private cameraTrauma: number = 0;
  private cameraShakePhase: number = 0;
  private dynamicFovOffset: number = 0;
  private prevHeroWorldX: number = 0;
  private prevHeroWorldZ: number = 4;
  private prevHeroPosInitialized: boolean = false;
  private cachedViewportWidth: number = 1280;
  private cachedViewportHeight: number = 720;
  private lastCapytorioPointerNdcX: number = 0;
  private lastCapytorioPointerNdcY: number = 0;
  private hasCapytorioPointerNdc: boolean = false;
  private capytorioInspectDragActive: boolean = false;
  private readonly capytorioUfoHitScratch: THREE.Intersection[] = [];
  private selectableCapyGroup = new THREE.Group();
  private selectableCapyRings: THREE.Mesh[] = [];
  private selectableCapyHitMeshes: THREE.Object3D[] = [];

  // Hero Capybara & Local Zone Coordinates
  public heroCapy: CapyMeshGroup;
  public heroLocalPos = new THREE.Vector3(0, 0, 4);
  public heroYaw: number = Math.PI; // Facing -Z into the island/course
  private heroVelocity = new THREE.Vector3();
  private isGrounded: boolean = true;
  private isSwimmingInPool: boolean = false;
  private lastOceanFluidActive: boolean = false;
  private baseHeroSpeed: number = 9.0;

  // Realistic Foot-Contact Walking Traction & Suspension State
  public groundedFeetCount: number = 4;
  public totalFeetCount: number = 4;
  public isWalkingBackward: boolean = false;
  public isStuckNoFooting: boolean = false;
  public suspendedFootTestHeight: number | null = null;

  // Camera-to-Head Line-of-Sight Occlusion Transparency State
  public occludedObjectsFadedCount: number = 0;
  private fadedOccluderMeshes: THREE.Mesh[] = [];
  private currentFrameOccluders = new Set<THREE.Mesh>();
  private currentFrameOccluderList: THREE.Mesh[] = [];
  private currentFrameOccludedEntities = new Set<THREE.Object3D>();
  // Frame-local scalar scratch for zero-allocation sightline checks
  private occCamX = 0;
  private occCamY = 0;
  private occCamZ = 0;
  private occHeadX = 0;
  private occHeadY = 0;
  private occHeadZ = 0;
  private occTorsoX = 0;
  private occTorsoY = 0;
  private occTorsoZ = 0;
  private occPlayerPlaneDepth = 1;

  // Zero-Allocation Solid-Body Slight Squash State (clamped to +-6%)
  public heroSoftSquash: number = 0;
  private heroSoftSquashVel: number = 0;
  private segSoftSquash = new Float32Array(MAX_DACHSHUND_SEGMENTS);
  private segSoftSquashVel = new Float32Array(MAX_DACHSHUND_SEGMENTS);
  private buddySoftSquash = new Float32Array(MAX_SANCTUARY_BUDDIES);
  private buddySoftSquashVel = new Float32Array(MAX_SANCTUARY_BUDDIES);

  // Bidirectional Articulated Solid-Rod Spine State (node 0 = Hero, 1..N = Segments, N+1 = Caboose)
  private spineX = new Float32Array(MAX_SPINE_NODES);
  private spineY = new Float32Array(MAX_SPINE_NODES);
  private spineZ = new Float32Array(MAX_SPINE_NODES);
  private spineYaw = new Float32Array(MAX_SPINE_NODES);
  private spineInitialized: boolean = false;

  // Quick World Zone Travel Interpolation
  private zoneTransition = {
    active: false,
    elapsed: 0,
    duration: 0.42,
    fromWorldPos: new THREE.Vector3(),
    toWorldPos: new THREE.Vector3(),
  };

  // Unified Input State (Keyboard + Touch D-pad + Pointer Drag + Kinetic Abilities)
  public moveInput = { x: 0, z: 0 };
  public pointerTargetX: number | null = null;
  public isJumping: boolean = false;
  private heroDashCooldown: number = 0;
  private heroDashActiveTimer: number = 0;
  private heroDashDirX: number = 0;
  private heroDashDirZ: number = 0;
  private isGroundPounding: boolean = false;
  private coyoteGroundedTimer: number = 0;

  // Arcade Combo Multiplier & Orbital Skydiving Descent Rings
  private comboState: MutableComboState = createEmptyComboState();
  private readonly comboTelemetryScratch: ArcadeComboTelemetry = {
    active: false,
    count: 0,
    multiplier: 1,
    timeRemainingSec: 0,
    maxWindowSec: COMBO_WINDOW_SEC,
    feverActive: false,
    lastActionLabel: '',
  };
  private descentRingsGroup = new THREE.Group();
  private descentRingMeshes: THREE.Mesh[] = [];
  private descentRingHitFlags: boolean[] = DESCENT_RING_SPECS.map(() => false);
  private descentRingsHitCount: number = 0;
  private dockedChronoVesselVisible: boolean = false;
  private storySurfaceRevealed: boolean = false;

  // --- Dynamic 60 FPS Capybara Level-of-Detail (LOD) Governor & Frame Budget Pacing ---
  private rollingFps: number = 60;
  private currentCapyLodTier: CapyLodTier = 3;
  private lodGovernorAccum: number = 0;
  private lodHighFpsStreak: number = 0;
  private lodLowFpsStreak: number = 0;
  private cosmicUiTelemetryAccum: number = 0;
  private bgDistrictFrameCounter: number = 0;
  private readonly bgDistrictDtAccum: Record<PlayStyle, number> = {
    sanctuary: 0,
    spore: 0,
    capytorio: 0,
    runner: 0,
    fallguys: 0,
  };

  // --- 1. Sanctuary, Logarithmic Dachshund Capy-Snake & Home Pool State ---
  private sanctuaryCapys: Array<{
    capy: CapyMeshGroup;
    target: THREE.Vector3;
    stateTimer: number;
  }> = [];
  private sanctuaryPortals: Array<{
    mesh: THREE.Group;
    mode: PlayStyle;
    x: number;
    z: number;
    rotY: number;
  }> = [];
  private sanctuaryBuildingMeshes: THREE.Group[] = [];
  public heroTailAuraMat: THREE.MeshBasicMaterial;
  private heroTailAuraMesh: THREE.Mesh;
  private portalCooldown: number = 0;
  public physicsBridge: PhysicsWorldBridge;
  private hammerWorldScratch: Array<{
    wx: number;
    wz: number;
    angleY: number;
    angularSpeed: number;
    halfLen: number;
  }> = [
    {
      wx: ZONE_LOCATIONS.fallguys.x,
      wz: ZONE_LOCATIONS.fallguys.z - 12,
      angleY: 0,
      angularSpeed: 2.4,
      halfLen: 4.75,
    },
    {
      wx: ZONE_LOCATIONS.fallguys.x,
      wz: ZONE_LOCATIONS.fallguys.z - 20,
      angleY: 0,
      angularSpeed: -2.4,
      halfLen: 4.75,
    },
  ];

  // Interactive Raycast Building Placement Ghost (Sanctuary Island)
  private placementGhost: {
    active: boolean;
    type: BuildingType | null;
    name: string;
    description: string;
    x: number;
    z: number;
    valid: boolean;
    group: THREE.Group | null;
    ringMat: THREE.MeshBasicMaterial | null;
    ghostMats: THREE.MeshStandardMaterial[];
  } = {
    active: false,
    type: null,
    name: '',
    description: '',
    x: 0,
    z: 0,
    valid: false,
    group: null,
    ringMat: null,
    ghostMats: [],
  };

  // Logarithmic Body Length, Head Fruit Stack & Home Pool Overflow State
  private dachshundGroup = new THREE.Group();
  private dachshundSegments: DachshundSegmentGroup[] = [];
  private dachshundCaboose!: DachshundCabooseGroup;
  private snakeSegmentCount: number = 1;
  private bestSnakeSegments: number = 1;
  private orangesCollectedCount: number = 0;
  private fruitsCarried: number = 1; // Always >= 1 (base signature Head Orange)
  private eatenFruitMass: number = 0; // Accumulated fruit mass for mouth sizing
  private logarithmicLengthMeters: number = 3.43;
  private activeHeadOrangeIndex: number = 0;
  private lastSanctuaryLeaderDisp: number = 0;
  private _limbPoseScratch: RealisticLimbPose = {
    hipPitch: 0,
    kneePitch: 0,
    anklePitch: 0,
    hipDropFactor: 1,
    suspensionBounce: 0,
    pelvicRoll: 0,
  };
  private snakePathX = new Float32Array(SNAKE_PATH_CAPACITY);
  private snakePathY = new Float32Array(SNAKE_PATH_CAPACITY);
  private snakePathZ = new Float32Array(SNAKE_PATH_CAPACITY);
  private snakePathHead: number = 0;
  private snakePathCount: number = 0;
  private snakeSelfHitCooldown: number = 0;
  private buddyBumpCooldown: number = 0;
  private mouthFullNotifyCooldown: number = 0;
  private tapWashAccum: number = 0;
  private pondFruitCount: number = 0;
  private pondDisplacedVolume: number = 0;
  private pondOverflowing: boolean = false;
  private pondMessLevel: number = 0;
  private pondSplashTimer: number = 0;

  private orchardAutoDropTimer: number = 0;

  // --- 2. Spore Evolution State ---
  private sporeMass: number = 10;
  private sporeDnaEarned: number = 0;
  private sporeOrbs: Array<{
    mesh: THREE.Mesh;
    isDna: boolean;
    value: number;
    active: boolean;
  }> = [];
  private sporeCritters: Array<{
    mesh: CapyMeshGroup;
    scale: number;
    vel: THREE.Vector3;
    changeDirTimer: number;
    active: boolean;
  }> = [];
  private sporePoolsInitialized: boolean = false;
  private sporeOrbSphereGeo: THREE.SphereGeometry | null = null;
  private sporeOrbDnaGeo: THREE.OctahedronGeometry | null = null;
  private sporeOrbPlanktonMat: THREE.MeshStandardMaterial | null = null;
  private sporeOrbDnaMat: THREE.MeshStandardMaterial | null = null;
  private sporeRippleTexture: THREE.DataTexture | null = null;
  private sporeWaterMesh: THREE.Mesh | null = null;
  private sporeWaterMat: THREE.MeshPhysicalMaterial | null = null;
  private sporeDashCooldown: number = 0;
  private sporeLargeCritterKnockbackCd: number = 0;

  // --- 3. Capytorio Factory State (Lazily Loaded on Mode Entry) ---
  public capytorioEngine: CapytorioFactoryEngine | null = null;
  public capytorioUniverse: CapytorioUniverseManager | null = null;
  private capytorioController: CapytorioPlayController | null = null;
  private capytorioRuntime: CapytorioRuntimeBundle | null = null;
  private capytorioLoadPromise: Promise<CapytorioFactoryEngine | null> | null = null;
  private capytorioRenderer: Capytorio3DRenderer | null = null;
  private lastSyncedCapysWorldPlanetRev: number = -1;
  private capytorioUiAccum: number = 0;
  private capytorioAutoSaveDirty: boolean = false;
  private capytorioAutoSaveTimer: number = 0;
  private capytorioSimDirty: boolean = false;
  private capytorioSimSaveTimer: number = 0;
  private lastSeenBgCheckpointVersion: number = 0;
  private capytorioIdleSaveCancel: (() => void) | null = null;
  private pendingLandingPlayStyle: PlayStyle = 'sanctuary';
  private readonly capytorioStepCallbacks: CapytorioStepCallbacks;
  private activeSmartBeltDragSession: SmartBeltDragSession | null = null;
  private activeSmartUndergroundBeltDragSession: SmartUndergroundBeltDragSession | null = null;
  private activeSmartUndergroundPipeDragSession: SmartUndergroundPipeDragSession | null = null;
  private activeSmartPoleDragSession: SmartPoleDragSession | null = null;
  private activeSmartPipeDragSession: SmartPipeDragSession | null = null;
  private smartDragFollowActive: boolean = false;
  private smartDragPointerNdcX: number = 0;
  private smartDragPointerNdcY: number = 0;
  private smartDragStartOffsetX: number = 0;
  private smartDragStartOffsetZ: number = 0;
  private smartDragCamAnchorX: number = 0;
  private smartDragCamAnchorZ: number = 0;
  private capytorioInspectorCamOffsetTargetZ: number = 0;
  private capytorioInspectorCamOffsetCurZ: number = 0;
  private readonly smartDragFollowScratch: SmartDragHeroFollowScratch =
    createSmartDragHeroFollowScratch();
  private readonly isCapytorioSmartDragLocalBlocked = (
    localX: number,
    localZ: number
  ): boolean => {
    const engine = this.capytorioEngine;
    if (!engine) return false;
    const wx = CAPYTORIO_WORLD_ORIGIN_X + localX;
    const wz = CAPYTORIO_WORLD_ORIGIN_Z + localZ;
    const gx = worldToCapytorioGridX(wx);
    const gz = worldToCapytorioGridZ(wz);
    if (engine.isTileWater(gx, gz)) return true;
    const m = engine.getMachineAt(gx, gz);
    if (m && isCapytorioMachineSolid(m.type, m.variantItemId) && !engine.isGateOpen(m)) return true;
    const r = 0.45;
    const gxPos = worldToCapytorioGridX(wx + r);
    const gxNeg = worldToCapytorioGridX(wx - r);
    const gzPos = worldToCapytorioGridZ(wz + r);
    const gzNeg = worldToCapytorioGridZ(wz - r);
    if (gxPos !== gx) {
      if (engine.isTileWater(gxPos, gz)) return true;
      const mp = engine.getMachineAt(gxPos, gz);
      if (mp && isCapytorioMachineSolid(mp.type, mp.variantItemId) && !engine.isGateOpen(mp)) return true;
    }
    if (gxNeg !== gx) {
      if (engine.isTileWater(gxNeg, gz)) return true;
      const mn = engine.getMachineAt(gxNeg, gz);
      if (mn && isCapytorioMachineSolid(mn.type, mn.variantItemId) && !engine.isGateOpen(mn)) return true;
    }
    if (gzPos !== gz) {
      if (engine.isTileWater(gx, gzPos)) return true;
      const mp = engine.getMachineAt(gx, gzPos);
      if (mp && isCapytorioMachineSolid(mp.type, mp.variantItemId) && !engine.isGateOpen(mp)) return true;
    }
    if (gzNeg !== gz) {
      if (engine.isTileWater(gx, gzNeg)) return true;
      const mn = engine.getMachineAt(gx, gzNeg);
      if (mn && isCapytorioMachineSolid(mn.type, mn.variantItemId) && !engine.isGateOpen(mn)) return true;
    }
    return false;
  };
  private heroPoleWeaveOffsetX: number = 0;
  private heroPoleWeaveOffsetZ: number = 0;
  private heroPoleWeaveRoll: number = 0;
  private heroPipeHopTimer: number = 0;
  private heroPipeHopDuration: number = 0.34;
  private heroLastPipeGx: number = Number.NaN;
  private heroLastPipeGz: number = Number.NaN;
  private heroTunnelWarpCooldown: number = 0;
  private heroLastTunnelExitId: number = -1;
  private readonly poleWeaveScratch: PoleWeavePoseScratch = { offsetX: 0, offsetZ: 0, rollRad: 0 };
  private readonly pipeVaultScratch: PipeVaultHopScratch = { heightY: 0, pitchRad: 0 };
  private readonly heroWaterSwimState: WaterSwimState = createWaterSwimState();
  private readonly heroTunnelTransit: UndergroundBeltTransitState =
    createUndergroundBeltTransitState();
  private heroTunnelDustTimer: number = 0;
  private readonly tunnelExitScratch: {
    x: number;
    z: number;
    dir: 0 | 1 | 2 | 3;
    exitId: number;
    entryId: number;
    entryGx: number;
    entryGz: number;
    exitGx: number;
    exitGz: number;
    startX: number;
    startZ: number;
    speedMetersPerSec: number;
  } = {
    x: 0,
    z: 0,
    dir: 0,
    exitId: -1,
    entryId: -1,
    entryGx: 0,
    entryGz: 0,
    exitGx: 0,
    exitGz: 0,
    startX: 0,
    startZ: 0,
    speedMetersPerSec: 3.75,
  };
  private readonly heroInserterPickup: InserterHeroPickupState =
    createInserterHeroPickupState();
  private readonly inserterHeroTargetScratch: {
    inserterId: number;
    inserterGx: number;
    inserterGz: number;
    inserterDir: 0 | 1 | 2 | 3;
    reachTiles: 1 | 2;
    tierMult: number;
    inserterOriginX: number;
    inserterOriginZ: number;
    pickupWorldX: number;
    pickupWorldZ: number;
    dropGx: number;
    dropGz: number;
    dropWorldX: number;
    dropWorldZ: number;
  } = {
    inserterId: -1,
    inserterGx: 0,
    inserterGz: 0,
    inserterDir: 0,
    reachTiles: 1,
    tierMult: 1,
    inserterOriginX: 0,
    inserterOriginZ: 0,
    pickupWorldX: 0,
    pickupWorldZ: 0,
    dropGx: 0,
    dropGz: 0,
    dropWorldX: 0,
    dropWorldZ: 0,
  };
  private heroInserterIdleTimer: number = 0;
  private heroLastHandledInserterId: number = -1;
  private heroLastHandledDropX: number = 0;
  private heroLastHandledDropZ: number = 0;
  private capytorioStarterTutorial: CapytorioAutopilotRunner | null = null;
  private capytorioStarterTutorialStartSeq: number = 0;
  private readonly activeCompileCancels: Set<() => void> = new Set();
  private unsubscribeCapytorioLua: (() => void) | null = null;
  private heroCapyBuilt: boolean = false;
  private isPausedState: boolean = false;
  private capytorioSimPaused: boolean = false;
  private capytorioSimRenderTimeSec: number = 0;

  // --- 4. Runner State ---
  private runnerHerdMeshes: CapyMeshGroup[] = [];
  private runnerTrackSegments: THREE.Group[] = [];
  private runnerDistance: number = 0;
  private runnerCapyCount: number = 1;
  private runnerSpeed: number = 15.0;
  private runnerGates: Array<{
    mesh: THREE.Group;
    panelMat: THREE.MeshBasicMaterial;
    type: 'add' | 'multiply' | 'sub';
    value: number;
    z: number;
    triggered: boolean;
  }> = [];
  private runnerPoolsInitialized: boolean = false;
  private runnerBannerTextureCache = new Map<string, THREE.CanvasTexture>();

  // --- 5. Fall Guys State ---
  private fallGuysCrowns: number = 0;
  private fallGuysRound: number = 1;
  private fallGuysInitialized: boolean = false;
  private spinningObstacles: Array<{ mesh: THREE.Mesh; speed: number; dir: number }> = [];
  private seeSaws: Array<{ mesh: THREE.Mesh; phase: number }> = [];
  private fallGuysRivals: Array<{
    capy: CapyMeshGroup;
    speed: number;
    laneOffset: number;
    vy: number;
  }> = [];
  private yuzuGhostRecorder = new YuzuGhostRecorder();
  private yuzuBestGhostRun: QuantizedGhostRun | null = loadBestYuzuGhostRun();
  private readonly yuzuGhostPoseScratch: GhostPoseScratch = createGhostPoseScratch();
  private yuzuGhostRunActive: boolean = false;
  private yuzuGhostRunElapsedSec: number = 0;
  private fallGuysGhostCapy: CapyMeshGroup | null = null;
  private fallGuysGhostMat: THREE.MeshStandardMaterial | null = null;

  private surfaceWorldsBuilt: boolean = false;
  private archipelagoBaseBuilt: boolean = false;
  private sanctuaryBuilt: boolean = false;
  private sporeBuilt: boolean = false;
  private runnerBuilt: boolean = false;
  private fallGuysBuilt: boolean = false;
  private physicsInitialized: boolean = false;
  private selectableHeroCircleBuilt: boolean = false;
  private occludersPrewarmed: boolean = false;
  private deferredBootCancel: (() => void) | null = null;
  private forestHydrationCancel: (() => void) | null = null;
  private pendingProceduralConfigSync: boolean = false;
  private lastEmittedSnakeTelemetry: CapySnakeTelemetry | null = null;
  private lastEmittedModeTelemetry: LiveModeTelemetry | null = null;

  constructor(
    container: HTMLElement,
    initialStats: PlayerStats,
    initialSettings: CapyGameSettings = DEFAULT_CAPY_SETTINGS,
    callbacks: GameEventCallbacks,
    rendererOptions?: {
      isSoftwareGl?: boolean;
    } | null
  ) {
    this.stats = initialStats;
    this.settings = initialSettings;
    this.callbacks = callbacks;
    this.capytorioStepCallbacks = {
      onTechCompleted: (_techId, techName, rewardDna, _rewardCoins, isRocketLaunch) => {
        const snap = this.capytorioEngine?.getUiSnapshot();
        this.awardProgress(rewardDna, 'capytorio', snap?.score ?? 0);
        if (isRocketLaunch) {
          AudioService.playCapytorioRocketLaunch();
        } else {
          AudioService.playCapytorioTechComplete();
        }
        this.addCameraTrauma(isRocketLaunch ? 0.45 : 0.24);
        NativeBridge.haptic('success');
        this.callbacks.onBountyEvent?.('capytorio_pack', 1);
        this.callbacks.onModeNotification?.(
          isRocketLaunch
            ? `ORBITAL YUZU ROCKET LAUNCHED! +${rewardDna} DNA · +15% Factory Productivity!`
            : `Tech Researched: ${techName}! +${rewardDna} DNA!`
        );
        this.markCapytorioDirty();
      },
      onMilestoneItem: (itemId, count) => {
        const meta = this.capytorioRuntime?.getCapytorioItemMeta(itemId);
        if (meta?.category === 'science') {
          this.callbacks.onBountyEvent?.('capytorio_pack', count);
        }
      },
      onMilestoneCompleted: (_id, label) => {
        AudioService.playCapytorioTechComplete();
        NativeBridge.haptic('success');
        this.callbacks.onModeNotification?.(`Factory Milestone: ${label}!`);
        this.markCapytorioDirty();
      },
      onCraftQueueCompleted: () => {
        AudioService.playCapytorioCraftQueue('complete');
        this.markCapytorioDirty();
      },
      onScoreChanged: (score) => {
        this.awardProgress(0, 'capytorio', score);
      },
    };
    this.performanceLog.lock60FpsEnabled = initialSettings.lock60FpsGovernor !== false;
    this.performanceLog.fpsTarget = initialSettings.fpsTarget ?? 60;
    this.performanceLog.maxFpsLimit = initialSettings.maxFpsLimit ?? 60;
    this.flightTrajectory = initialSettings.flightTrajectory === 'straight' ? 'straight' : 'spiral';

    const initialHashRoute = readInitialLocationRoute();
    const skipCosmicParam =
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('skip_cosmic') === '1';
    const skipCosmic = skipCosmicParam || isSurfaceUrlHashRoute(initialHashRoute);
    const bootIntoCapytorio =
      initialHashRoute?.kind === 'factory' ||
      (!initialHashRoute && skipCosmic && this.stats.selectedPlayStyle === 'capytorio');

    // 1. Scene & Camera (Start directly in deep cosmic black when booting into Multiverse so surface sky never flashes)
    this.scene = new THREE.Scene();
    this.scene.matrixAutoUpdate = false;
    this.scene.background = new THREE.Color(skipCosmic ? 0x38bdf8 : 0x02040a);
    if (skipCosmic) {
      this.applyFogSetting();
    } else {
      this.scene.fog = null;
    }

    const width = Math.max(1, container.clientWidth || window.innerWidth || 360);
    const height = Math.max(1, container.clientHeight || window.innerHeight || 640);
    this.cachedViewportWidth = width;
    this.cachedViewportHeight = height;
    this.camera = new THREE.PerspectiveCamera(
      this.settings.fov || 58,
      width / height,
      0.1,
      1350
    );
    this.camera.position.set(0, 7.5, 14);

    // 2. Renderer (Single hardware WebGL2 context with direct software-GL detection — zero throwaway probe canvas)
    const explicitSoftwareGl =
      typeof rendererOptions?.isSoftwareGl === 'boolean' ? rendererOptions.isSoftwareGl : null;
    try {
      this.renderer = new THREE.WebGLRenderer({
        antialias: explicitSoftwareGl !== true,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: false,
      });
    } catch {
      this.renderer = new THREE.WebGLRenderer({
        antialias: false,
        powerPreference: 'default',
        preserveDrawingBuffer: false,
      });
    }

    if (explicitSoftwareGl !== null) {
      this.isSoftwareGl = explicitSoftwareGl;
    } else {
      try {
        const gl = this.renderer.getContext();
        if (!gl) {
          this.isSoftwareGl = true;
        } else {
          const ext = gl.getExtension('WEBGL_debug_renderer_info');
          const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
          const gpu = String(gl.getParameter(param));
          this.isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
        }
      } catch {
        this.isSoftwareGl = true;
      }
    }

    this.renderer.debug.checkShaderErrors = Boolean(
      (import.meta as { env?: { DEV?: boolean } }).env?.DEV
    );
    this.renderer.setPixelRatio(
      computeEffectivePixelRatio(
        window.devicePixelRatio || 1,
        this.settings.gpuQualityPreset ?? 'high',
        this.settings.gpuPostProcessing !== false,
        this.isSoftwareGl,
        this.settings.gpuResolutionScale ?? 1.0,
        isMobileEnvironment()
      )
    );
    this.renderer.setSize(width, height);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    const gpuCfg = this.buildGpuConfigFromSettings(this.settings);
    const shadowsEnabledAtBoot = gpuCfg.shadowQuality !== 'off' && !this.isSoftwareGl;
    this.renderer.shadowMap.enabled = shadowsEnabledAtBoot;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.touchAction = 'none';
    this.renderer.domElement.style.userSelect = 'none';
    this.renderer.domElement.style.webkitUserSelect = 'none';

    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);

    if (this.renderer instanceof THREE.WebGLRenderer) {
      this.profiler.initGlContext(this.renderer.getContext());
    }
    this.profiler.setEnabled(true);

    // 3. Studio Environment, Warm/Cool 5:1 Lighting Rig & Hardware-Accelerated 3D GPU Engine
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.08);
    this.scene.add(ambientLight);

    const hemiLight = new THREE.HemisphereLight(0xbfe3ff, 0x263d24, 0.48);
    this.scene.add(hemiLight);

    const dirLight = new THREE.DirectionalLight(0xfffaf0, 2.65);
    dirLight.position.set(38, 72, 32);
    dirLight.castShadow = shadowsEnabledAtBoot;
    const shadowRes = this.isSoftwareGl ? 1024 : 2048;
    dirLight.shadow.mapSize.width = shadowRes;
    dirLight.shadow.mapSize.height = shadowRes;
    dirLight.shadow.camera.near = 0.5;
    dirLight.shadow.camera.far = 520;
    const d = 88;
    dirLight.shadow.camera.left = -d;
    dirLight.shadow.camera.right = d;
    dirLight.shadow.camera.top = d;
    dirLight.shadow.camera.bottom = -d;
    dirLight.shadow.bias = -0.00032;
    dirLight.shadow.normalBias = 0.028;
    this.scene.add(dirLight);
    this.gpuEngine = new HardwareGpuEngine(
      this.renderer,
      this.scene,
      this.camera,
      dirLight,
      this.isSoftwareGl,
      width,
      height,
      gpuCfg
    );
    this.vfxEngine = new AaaWorldVfxEngine(
      this.scene,
      this.isSoftwareGl,
      this.renderer.getPixelRatio()
    );

    const isLowMem = isLowMemoryEnvironment(
      this.isSoftwareGl,
      this.settings.gpuQualityPreset
    );
    PbrTextureSynthesizer.setLeanTextureMode(isLowMem);
    RealisticWorldEnvironment.setLeanTextureMode(isLowMem);
    CapyModelGenerator.setLeanTextureMode(isLowMem);

    // Hardware-accelerated PBR texture cache, GPU Sky Dome, 360° Alpine Mountains & Weather
    // (Defer synthesizing 8 Earth/Forest PBR texture sets when booting into Multiverse or Capytorio!)
    this.worldEnv = new RealisticWorldEnvironment(
      this.renderer,
      this.isSoftwareGl,
      ambientLight,
      hemiLight,
      dirLight,
      !skipCosmic || bootIntoCapytorio
    );
    this.worldEnv.skyMesh.userData.ignoreCameraFade = true;
    this.worldBaseGroup.add(this.worldEnv.skyMesh);
    this.scene.add(this.worldEnv.moonLight);
    this.gpuEngine.setMoonLight(this.worldEnv.moonLight);

    // 4. Hero Capybara (Defer full 3D mesh synthesis & shader compile until after Frame 1 paints in Multiverse mode)
    this.currentCapyLodTier = this.settings.autoCapyLod
      ? 3
      : (this.settings.manualCapyLodTier ?? 3);
    this.activeHeadOrangeIndex =
      CapyModelGenerator.skinDefaultOrangeIndex[this.stats.activeSkin] ?? 0;

    this.heroTailAuraMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.heroTailAuraMesh = new THREE.Mesh(
      new THREE.CircleGeometry(1.75, 20),
      this.heroTailAuraMat
    );
    this.heroTailAuraMesh.rotation.x = -Math.PI / 2;
    this.heroTailAuraMesh.position.set(0, 0.06, -0.58);
    this.heroTailAuraMesh.visible = false;
    this.heroTailAuraMesh.userData.ignoreCameraFade = true;

    if (skipCosmic) {
      const initVariety = HEAD_ORANGE_VARIETIES[this.activeHeadOrangeIndex];
      this.heroCapy = CapyModelGenerator.createCapybara(
        this.stats.activeHat,
        1.0,
        this.stats.activeSkin,
        this.stats.activeMutations,
        this.currentCapyLodTier,
        initVariety.colorHex,
        false
      );
      this.heroCapy.add(this.heroTailAuraMesh);
      this.heroCapyBuilt = true;
    } else {
      const placeholder = new THREE.Group() as CapyMeshGroup;
      placeholder.name = 'HeroCapyDeferredPlaceholder';
      placeholder.userData = {} as CapyMeshGroup['userData'];
      placeholder.add(this.heroTailAuraMesh);
      this.heroCapy = placeholder;
      this.heroCapyBuilt = false;
    }
    this.heroCapy.visible = skipCosmic;
    this.heroCapy.matrixWorldAutoUpdate = skipCosmic;
    this.scene.add(this.heroCapy);

    // 5. Place All 5 Game Zone Groups in the Shared 3D World
    //    Keep Forest Games groups hidden on Multiverse OR Capytorio boot so Earth never leaks onto Capys World!
    const showForestAtBoot = skipCosmic && !bootIntoCapytorio;
    this.sanctuaryGroup.position.set(ZONE_LOCATIONS.sanctuary.x, 0, ZONE_LOCATIONS.sanctuary.z);
    this.sporeGroup.position.set(ZONE_LOCATIONS.spore.x, 0, ZONE_LOCATIONS.spore.z);
    // Capytorio3DRenderer manages world coordinates directly around (CAPYTORIO_WORLD_ORIGIN_X, 0, 0)
    this.capytorioGroup.position.set(0, 0, 0);
    this.runnerGroup.position.set(ZONE_LOCATIONS.runner.x, 0, ZONE_LOCATIONS.runner.z);
    this.fallGuysGroup.position.set(ZONE_LOCATIONS.fallguys.x, 0, ZONE_LOCATIONS.fallguys.z);

    this.worldBaseGroup.visible = skipCosmic;
    this.worldBaseGroup.matrixWorldAutoUpdate = skipCosmic;
    this.sanctuaryGroup.visible = showForestAtBoot;
    this.sanctuaryGroup.matrixWorldAutoUpdate = showForestAtBoot;
    this.sporeGroup.visible = showForestAtBoot;
    this.sporeGroup.matrixWorldAutoUpdate = showForestAtBoot;
    this.capytorioGroup.visible = bootIntoCapytorio;
    this.capytorioGroup.matrixWorldAutoUpdate = bootIntoCapytorio;
    this.runnerGroup.visible = showForestAtBoot;
    this.runnerGroup.matrixWorldAutoUpdate = showForestAtBoot;
    this.fallGuysGroup.visible = showForestAtBoot;
    this.fallGuysGroup.matrixWorldAutoUpdate = showForestAtBoot;
    this.vfxEngine.rootGroup.visible = skipCosmic;
    this.vfxEngine.rootGroup.matrixWorldAutoUpdate = skipCosmic;
    this.selectableCapyGroup.visible = false;
    this.selectableCapyGroup.matrixWorldAutoUpdate = false;

    this.scene.add(this.worldBaseGroup);
    this.scene.add(this.sanctuaryGroup);
    this.scene.add(this.sporeGroup);
    this.scene.add(this.capytorioGroup);
    this.scene.add(this.runnerGroup);
    this.scene.add(this.fallGuysGroup);

    // Never boot the 4.24 MB Rapier3D Forest physics worker when starting in Infinite Zoom or Capytorio
    this.physicsBridge = new PhysicsWorldBridge(!skipCosmic || bootIntoCapytorio);

    // 6. Build Chrono-Vessel Rig & Multi-Scale Universe Simulator
    //    (Legacy CosmicUniverseBuilder is dynamically imported on demand only if a legacy cosmic stage is activated)
    this.isLowMemDevice = isLowMem;
    this.seamlessUniverse = new SeamlessUniverseSimulator(this.isSoftwareGl);
    this.scene.add(this.seamlessUniverse.rootGroup);
    this.scene.add(this.seamlessUniverse.celestialBackdropGroup);
    this.sanctuaryGroup.add(this.seamlessUniverse.forestGroveGroup);
    this.chronoVessel = new ChronoVesselRig();
    this.chronoVessel.root.visible = !skipCosmic;
    this.chronoVessel.root.matrixWorldAutoUpdate = !skipCosmic;
    this.scene.add(this.chronoVessel.root);

    // Build 6 Orbital Skydiving Descent Rings for the atmosphere-to-Sanctuary glide path
    const descentRingGeo = new THREE.TorusGeometry(1.75, 0.11, 14, 36);
    this.descentRingsGroup.visible = false;
    this.descentRingsGroup.matrixWorldAutoUpdate = false;
    for (let ri = 0; ri < DESCENT_RING_SPECS.length; ri++) {
      const rSpec = DESCENT_RING_SPECS[ri];
      const rMat = new THREE.MeshBasicMaterial({
        color: rSpec.colorHex,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const rMesh = new THREE.Mesh(descentRingGeo, rMat);
      rMesh.visible = false;
      this.descentRingsGroup.add(rMesh);
      this.descentRingMeshes.push(rMesh);
    }
    this.scene.add(this.descentRingsGroup);

    // Install O(1) matrix-tree skip on hidden/disabled top-level subtrees so Three.js never
    // walks ~13,000 hidden descendants every frame.
    installFastMatrixCull(this.worldBaseGroup);
    installFastMatrixCull(this.sanctuaryGroup);
    installFastMatrixCull(this.sporeGroup);
    installFastMatrixCull(this.capytorioGroup);
    installFastMatrixCull(this.runnerGroup);
    installFastMatrixCull(this.fallGuysGroup);
    installFastMatrixCull(this.vfxEngine.rootGroup);
    installFastMatrixCull(this.selectableCapyGroup);
    installFastMatrixCull(this.heroCapy);
    installFastMatrixCull(this.dachshundGroup);
    installFastMatrixCull(this.chronoVessel.root);
    installFastMatrixCull(this.descentRingsGroup);

    if (skipCosmic) {
      if (!this.isSoftwareGl) {
        this.schedulePostPaintAsyncCompile([
          this.chronoVessel.root,
          this.heroCapy,
          this.seamlessUniverse.celestialBackdropGroup,
        ]);
      }
      this.vesselMode = 'landed';
      this.chronoVessel.setMode('landed');
      if (bootIntoCapytorio) {
        // Standalone Capytorio on Capys World: NEVER build or load Forest Games districts, Alpine mountains, or Rapier3D physics!
        this.enterCapytorio(true, {
          gx: initialHashRoute?.kind === 'factory' ? initialHashRoute.gx : 0,
          gz: initialHashRoute?.kind === 'factory' ? initialHashRoute.gz : 0,
          hasCoords: initialHashRoute?.kind === 'factory' ? initialHashRoute.hasCoords : false,
          zoom: initialHashRoute?.kind === 'factory' ? initialHashRoute.zoom : undefined,
        });
      } else if (initialHashRoute?.kind === 'forest') {
        this.chronoVessel.root.visible = false;
        this.ensureSurfaceReadyForMode(initialHashRoute.subMode, 'playing');
        this.ensurePhysicsInitialized();
        this.enterForestGames(initialHashRoute.subMode, true, {
          x: initialHashRoute.x,
          z: initialHashRoute.z,
          hasCoords: initialHashRoute.hasCoords,
          zoom: initialHashRoute.zoom,
        });
      } else {
        const forestMode: ForestSubMode = isForestGameMode(this.stats.selectedPlayStyle)
          ? this.stats.selectedPlayStyle
          : 'sanctuary';
        this.ensureSurfaceReadyForMode(forestMode, 'playing');
        this.ensurePhysicsInitialized();
        this.enterForestGames(forestMode, true);
        this.chronoVessel.root.visible = false;
      }
      this.scheduleIdlePipelineWarmup();
    } else {
      // Unified Future Capybara Chrono-Vessel Continuum:
      // Boot DIRECTLY into the requested zoom level (or Multiverse 10^+30 m) on Frame 1 with zero surface flicker!
      const bootLogScale =
        initialHashRoute?.kind === 'zoom'
          ? THREE.MathUtils.clamp(
              initialHashRoute.logMeters,
              MIN_UNIVERSE_LOG_METERS,
              MAX_UNIVERSE_LOG_METERS
            )
          : MAX_UNIVERSE_LOG_METERS;
      this.currentMode = this.stats.selectedPlayStyle;
      this.physicsBridge?.setActiveDistrict(this.currentMode);
      this.cosmicStage = 'playing';
      this.seamlessZoomActive = true;
      this.vesselMode = 'chase_pod';
      this.chronoVessel.setMode('chase_pod');
      this.cruiseVelocityLogPerSec = 0;
      this.autoZoomDirection = 0;
      this.currentLogScaleMeters = bootLogScale;
      this.targetLogScaleMeters = bootLogScale;
      this.scene.fog = null;
      this.setSceneBackgroundHex(0x02040a);
      this.setSkyDomeAlpha(0.0);
      this.tickSeamlessUniverse(0.016);
      this.emitCosmicState();
      this.callbacks.onUniverseScaleChange?.(this.getUniverseScaleTelemetry());
      this.scheduleDeferredBootWork();
    }
  }

  private schedulePostPaintAsyncCompile(targets: THREE.Object3D[], stepDelayMs: number = 65): void {
    if (
      typeof window === 'undefined' ||
      this.isSoftwareGl ||
      this.disposed ||
      targets.length === 0
    ) {
      return;
    }
    let cancelHandle: (() => void) | null = null;
    cancelHandle = scheduleSafeAsyncShaderCompile({
      renderer: this.renderer,
      targets,
      camera: this.camera,
      targetScene: this.scene,
      isDisposed: () => this.disposed,
      dedupeByProgram: true,
      stepDelayMs,
      onComplete: () => {
        if (cancelHandle) {
          this.activeCompileCancels.delete(cancelHandle);
        }
      },
    });
    this.activeCompileCancels.add(cancelHandle);
  }

  public ensureHeroCapyBuilt(): void {
    if (this.heroCapyBuilt) return;
    this.heroCapyBuilt = true;
    const prev = this.heroCapy;
    const prevPos = prev.position.clone();
    const prevRot = prev.rotation.clone();
    const prevScale = prev.scale.clone();
    const prevVisible = prev.visible;
    const prevAutoUpdate = prev.matrixWorldAutoUpdate;

    const activeVariety = HEAD_ORANGE_VARIETIES[this.activeHeadOrangeIndex] ?? HEAD_ORANGE_VARIETIES[0];
    const built = CapyModelGenerator.createCapybara(
      this.stats.activeHat,
      1.0,
      this.stats.activeSkin,
      this.stats.activeMutations,
      this.currentCapyLodTier,
      activeVariety.colorHex,
      false
    );
    built.position.copy(prevPos);
    built.rotation.copy(prevRot);
    built.scale.copy(prevScale);
    built.visible = prevVisible;
    built.matrixWorldAutoUpdate = prevAutoUpdate;
    built.add(this.heroTailAuraMesh);

    if (prev.parent) {
      prev.parent.remove(prev);
    }
    this.heroCapy = built;
    this.scene.add(this.heroCapy);
    installFastMatrixCull(this.heroCapy);
    this.syncDachshundSkinAndOrange();

    if (!this.isSoftwareGl) {
      this.schedulePostPaintAsyncCompile([this.heroCapy]);
    }
  }

  private deferredBootComplete: boolean = false;
  private idleWarmupComplete: boolean = false;
  private isDeepPausedState: boolean = false;

  public setPaused(paused: boolean, options?: { releaseResources?: boolean }): void {
    if (this.disposed) return;
    const releaseResources = options?.releaseResources ?? true;
    if (paused) {
      if (this.isPausedState && (!releaseResources || this.isDeepPausedState)) return;
      this.isPausedState = true;
      this.moveInput.x = 0;
      this.moveInput.z = 0;
      this.isJumping = false;
      this.pointerTargetX = null;
      this.autoZoomDirection = 0;
      this.deferredBootCancel?.();
      this.deferredBootCancel = null;
      this.forestHydrationCancel?.();
      this.forestHydrationCancel = null;
      this.idleWarmupCancel?.();
      this.idleWarmupCancel = null;
      AudioService.suspendForPause();
      if (releaseResources && !this.isDeepPausedState) {
        this.isDeepPausedState = true;
        ProgressionService.flushPendingSave();
        this.physicsBridge?.suspendForPause();
        this.gpuEngine?.suspendForPause();
      }
    } else {
      if (!this.isPausedState && !this.isDeepPausedState) return;
      this.isPausedState = false;
      if (this.isDeepPausedState) {
        this.isDeepPausedState = false;
        this.physicsBridge?.resumeFromPause();
        this.gpuEngine?.resumeFromPause();
      }
      AudioService.resumeFromPause();
      if (
        !this.surfaceWorldsBuilt &&
        this.cosmicStage === 'playing' &&
        !this.seamlessZoomActive &&
        this.currentMode !== 'capytorio'
      ) {
        this.scheduleForestBackgroundHydration();
      }
      if (!this.deferredBootComplete) {
        this.scheduleDeferredBootWork();
      } else if (!this.idleWarmupComplete) {
        this.scheduleIdlePipelineWarmup();
      }
    }
  }

  public isPaused(): boolean {
    return this.isPausedState;
  }

  public setCapytorioSimulationPaused(paused: boolean): void {
    const next = Boolean(paused);
    if (this.capytorioSimPaused === next) return;
    this.capytorioSimPaused = next;
    if (next) {
      this.heroInserterIdleTimer = 0;
      AudioService.updateCapytorioAmbient(0, 0, false);
      AudioService.updateCapytorioBioBeeHum(0, false, false);
      ProgressionService.flushPendingSave();
    } else {
      this.capytorioUniverse?.upsScheduler.reset();
    }
  }

  public isCapytorioSimulationPaused(): boolean {
    return this.capytorioSimPaused;
  }

  public getCapytorioSimRenderTimeSec(): number {
    return this.capytorioSimRenderTimeSec;
  }

  public advanceCapytorioSimRenderTime(dt: number): void {
    if (Number.isFinite(dt) && dt > 0) {
      this.capytorioSimRenderTimeSec += dt;
    }
  }

  private getNpcCapyLodTier(): CapyLodTier {
    return this.isSoftwareGl ? 0 : (Math.min(1, this.currentCapyLodTier) as CapyLodTier);
  }

  private getForestBuilderHost(): ForestBuilderHost {
    return this as unknown as ForestBuilderHost;
  }

  private ensureForestBuildersLoaded(): Promise<typeof import('@forest/ForestDistrictBuilders')> {
    if (this.forestBuildersMod) {
      return Promise.resolve(this.forestBuildersMod);
    }
    if (!this.forestBuildersPromise) {
      this.forestBuildersPromise = import('@forest/ForestDistrictBuilders').then((mod) => {
        this.forestBuildersMod = mod;
        if (!this.disposed) {
          const needsForest =
            this.cosmicStage === 'capy_selection' ||
            (!this.seamlessZoomActive && this.currentMode !== 'capytorio');
          if (needsForest) {
            this.ensureSurfaceReadyForMode(this.currentMode, this.cosmicStage);
            if (this.physicsInitialized) {
              this.syncWorldPhysicsColliders();
            }
          }
        }
        return mod;
      });
    }
    return this.forestBuildersPromise;
  }

  public async ensureForestReadyAsync(mode: PlayStyle = this.currentMode): Promise<void> {
    if (this.disposed) return;
    await this.ensureForestBuildersLoaded();
    if (this.disposed) return;
    this.ensureSurfaceReadyForMode(mode, this.cosmicStage);
    if (mode !== 'capytorio') {
      this.ensurePhysicsInitialized();
    }
  }

  private ensureArchipelagoBaseBuilt(): void {
    if (this.archipelagoBaseBuilt) return;
    if (!this.forestBuildersMod) {
      void this.ensureForestBuildersLoaded();
      return;
    }
    this.ensureHeroCapyBuilt();
    this.worldEnv.ensureCoreTexturesReady();
    this.buildSharedArchipelagoBase();
    // Archipelago base terrain/trails/decks are static once constructed; freeze local matrix recomputation
    this.archipelagoStructuresGroup.updateMatrixWorld(true);
    this.archipelagoStructuresGroup.traverse((obj) => {
      if (obj !== this.archipelagoStructuresGroup) {
        obj.updateMatrix();
        obj.matrixAutoUpdate = false;
      }
    });
    this.archipelagoBaseBuilt = true;
  }

  private ensureSanctuaryBuilt(): void {
    if (this.sanctuaryBuilt) return;
    if (!this.forestBuildersMod) {
      void this.ensureForestBuildersLoaded();
      return;
    }
    this.ensureArchipelagoBaseBuilt();
    this.buildSanctuary();
    this.sanctuaryBuilt = true;
    this.syncDistrictNpcVisibility();
  }

  private ensureSporeBuilt(): void {
    if (this.sporeBuilt) return;
    if (!this.forestBuildersMod) {
      void this.ensureForestBuildersLoaded();
      return;
    }
    this.ensureArchipelagoBaseBuilt();
    this.buildSporeWorld();
    this.sporeBuilt = true;
    this.syncDistrictNpcVisibility();
  }

  private ensureRunnerBuilt(): void {
    if (this.runnerBuilt) return;
    if (!this.forestBuildersMod) {
      void this.ensureForestBuildersLoaded();
      return;
    }
    this.ensureArchipelagoBaseBuilt();
    this.buildRunner();
    this.runnerBuilt = true;
    this.syncDistrictNpcVisibility();
  }

  private ensureFallGuysBuilt(): void {
    if (this.fallGuysBuilt) return;
    if (!this.forestBuildersMod) {
      void this.ensureForestBuildersLoaded();
      return;
    }
    this.ensureArchipelagoBaseBuilt();
    this.buildFallGuys();
    this.fallGuysBuilt = true;
    this.syncDistrictNpcVisibility();
  }

  private ensurePhysicsInitialized(): void {
    if (this.physicsInitialized) return;
    this.physicsBridge.ensureWorkerInitialized();
    this.syncWorldPhysicsColliders();
    this.physicsInitialized = true;
  }

  private ensureSelectableHeroCircleBuilt(): void {
    if (this.selectableHeroCircleBuilt) return;
    if (!this.forestBuildersMod) {
      void this.ensureForestBuildersLoaded();
      return;
    }
    this.ensureSanctuaryBuilt();
    this.buildSelectableCapyHeroCircle();
    this.selectableHeroCircleBuilt = true;
  }

  private ensureOccludersPrewarmed(): void {
    if (this.occludersPrewarmed) return;
    this.occludersPrewarmed = true;
    this.prewarmOccluderShaderPrograms();
  }

  private checkAndMarkSurfaceWorldsBuilt(): void {
    if (
      this.archipelagoBaseBuilt &&
      this.sanctuaryBuilt &&
      this.physicsInitialized &&
      this.occludersPrewarmed
    ) {
      this.surfaceWorldsBuilt = true;
      if (this.pendingProceduralConfigSync) {
        this.pendingProceduralConfigSync = false;
        this.applyProceduralConfig(this.proceduralConfig, true);
      }
    }
  }

  private buildNextPendingForestHydrationStep(): boolean {
    if (!this.forestBuildersMod) {
      void this.ensureForestBuildersLoaded();
      return false;
    }
    if (!this.worldEnv.isAlpineMountainsBuilt()) {
      this.worldEnv.ensureAlpineMountainsBuilt();
      if (this.worldEnv && this.cosmicStage === 'playing' && !this.seamlessZoomActive) {
        const showForest = this.currentMode !== 'capytorio';
        const farInfo = computeEffectiveCameraFar(
          this.settings.drawDistance ?? 650,
          this.settings.gpuQualityPreset ?? 'high',
          true,
          this.currentLogScaleMeters
        );
        this.worldEnv.mountainMesh.visible = showForest && farInfo.showMountains;
      }
      return true;
    }
    if (!this.sanctuaryBuilt) {
      this.ensureSanctuaryBuilt();
      return true;
    }
    if (!this.physicsInitialized) {
      this.ensurePhysicsInitialized();
      return true;
    }
    if (!this.occludersPrewarmed) {
      this.ensureOccludersPrewarmed();
      return true;
    }
    this.checkAndMarkSurfaceWorldsBuilt();
    return false;
  }

  private scheduleForestBackgroundHydration(): void {
    if (typeof window === 'undefined' || this.disposed || this.surfaceWorldsBuilt) return;
    if (this.forestHydrationCancel) return;
    let cancelled = false;
    let timerId: number | null = null;
    const step = () => {
      timerId = null;
      if (cancelled || this.disposed || this.isPausedState) {
        this.forestHydrationCancel = null;
        return;
      }
      // Pause Forest background hydration if user switched to standalone Capytorio or Infinite Zoom
      if (this.seamlessZoomActive || this.currentMode === 'capytorio') {
        this.forestHydrationCancel = null;
        return;
      }
      const hasMore = this.buildNextPendingForestHydrationStep();
      if (this.physicsInitialized) {
        this.syncWorldPhysicsColliders();
      }
      if (hasMore) {
        timerId = window.setTimeout(step, this.isSoftwareGl ? 65 : 24);
      } else {
        this.forestHydrationCancel = null;
      }
    };
    timerId = window.setTimeout(step, this.isSoftwareGl ? 55 : 20);
    this.forestHydrationCancel = () => {
      cancelled = true;
      if (timerId !== null) {
        window.clearTimeout(timerId);
        timerId = null;
      }
    };
  }

  public isForestLoaded(): boolean {
    return Boolean(
      this.forestBuildersMod ||
        this.archipelagoBaseBuilt ||
        this.sanctuaryBuilt ||
        this.sporeBuilt ||
        this.runnerBuilt ||
        this.fallGuysBuilt ||
        this.physicsInitialized
    );
  }

  private ensureSurfaceReadyForMode(mode: PlayStyle, stage?: CosmicStage): void {
    this.ensureHeroCapyBuilt();
    if (mode === 'capytorio' && stage !== 'capy_selection') {
      // Standalone Capytorio on Capys World never bakes Earth/Forest PBR textures, builds Forest districts, or downloads the 4.24 MB Rapier3D worker
      this.buildCapytorioWorld();
      return;
    }
    this.worldEnv.ensureCoreTexturesReady();
    if (stage === 'capy_selection') {
      if (!this.forestBuildersMod) {
        void this.ensureForestBuildersLoaded();
        return;
      }
      this.ensureSelectableHeroCircleBuilt();
      this.scheduleForestBackgroundHydration();
      return;
    }
    if (!this.forestBuildersMod) {
      void this.ensureForestBuildersLoaded();
      return;
    }
    this.ensureArchipelagoBaseBuilt();
    if (mode === 'sanctuary') {
      this.ensureSanctuaryBuilt();
    } else if (mode === 'spore') {
      this.ensureSporeBuilt();
    } else if (mode === 'runner') {
      this.ensureRunnerBuilt();
    } else if (mode === 'fallguys') {
      this.ensureFallGuysBuilt();
    }
    this.scheduleForestBackgroundHydration();
  }

  public ensureSurfaceWorldsBuilt(): void {
    this.ensureHeroCapyBuilt();
    this.worldEnv.ensureCoreTexturesReady();
    this.worldEnv.ensureAlpineMountainsBuilt();
    this.buildCapytorioWorld();
    if (!this.forestBuildersMod) {
      void this.ensureForestBuildersLoaded().then(() => {
        if (!this.disposed) this.ensureSurfaceWorldsBuilt();
      });
      return;
    }
    this.ensureArchipelagoBaseBuilt();
    this.ensureSanctuaryBuilt();
    this.ensureSporeBuilt();
    this.ensureRunnerBuilt();
    this.ensureFallGuysBuilt();
    this.ensurePhysicsInitialized();
    this.ensureSelectableHeroCircleBuilt();
    this.ensureOccludersPrewarmed();
    if (!this.isSoftwareGl) {
      this.seamlessUniverse?.ensureWoodlandGroveBuilt();
    }
    this.checkAndMarkSurfaceWorldsBuilt();
    if (this.seamlessZoomActive && this.currentLogScaleMeters > 4.5) {
      this.worldBaseGroup.visible = false;
      this.worldBaseGroup.matrixWorldAutoUpdate = false;
      this.sanctuaryGroup.visible = false;
      this.sanctuaryGroup.matrixWorldAutoUpdate = false;
      this.sporeGroup.visible = false;
      this.sporeGroup.matrixWorldAutoUpdate = false;
      this.capytorioGroup.visible = false;
      this.capytorioGroup.matrixWorldAutoUpdate = false;
      this.runnerGroup.visible = false;
      this.runnerGroup.matrixWorldAutoUpdate = false;
      this.fallGuysGroup.visible = false;
      this.fallGuysGroup.matrixWorldAutoUpdate = false;
      this.selectableCapyGroup.visible = false;
      this.selectableCapyGroup.matrixWorldAutoUpdate = false;
    }
  }

  private syncDistrictNpcVisibility(): void {
    const mode = this.currentMode;
    const isForestPlaying =
      this.cosmicStage === 'playing' && !this.seamlessZoomActive && mode !== 'capytorio';

    const showSanctuaryBuddies = isForestPlaying && mode === 'sanctuary';
    const desiredBuddies = showSanctuaryBuddies ? this.getDesiredBuddyCount() : 0;
    for (let i = 0; i < this.sanctuaryCapys.length; i++) {
      const vis = i < desiredBuddies;
      this.sanctuaryCapys[i].capy.visible = vis;
      this.sanctuaryCapys[i].capy.matrixWorldAutoUpdate = vis;
    }

    const showSporeCritters = isForestPlaying && mode === 'spore';
    for (let i = 0; i < this.sporeCritters.length; i++) {
      const c = this.sporeCritters[i];
      const vis = showSporeCritters && c.active;
      c.mesh.visible = vis;
      c.mesh.matrixWorldAutoUpdate = vis;
    }

    const showRunnerHerd = isForestPlaying && mode === 'runner';
    const desiredRunnerHerd = showRunnerHerd
      ? Math.min(MAX_RUNNER_HERD, Math.max(0, this.runnerCapyCount - 1))
      : 0;
    for (let i = 0; i < this.runnerHerdMeshes.length; i++) {
      const vis = i < desiredRunnerHerd;
      this.runnerHerdMeshes[i].visible = vis;
      this.runnerHerdMeshes[i].matrixWorldAutoUpdate = vis;
    }

    const showFallGuysRivals = isForestPlaying && mode === 'fallguys';
    const rivalCount = showFallGuysRivals
      ? this.proceduralConfig.districts.fallguys.rivalCount
      : 0;
    for (let i = 0; i < this.fallGuysRivals.length; i++) {
      const vis = i < rivalCount;
      this.fallGuysRivals[i].capy.visible = vis;
      this.fallGuysRivals[i].capy.matrixWorldAutoUpdate = vis;
    }
    if (this.fallGuysGhostCapy && !showFallGuysRivals) {
      this.fallGuysGhostCapy.visible = false;
      this.fallGuysGhostCapy.matrixWorldAutoUpdate = false;
    }
  }

  private scheduleDeferredBootWork(): void {
    if (typeof window === 'undefined' || this.disposed) return;
    let cancelled = false;
    let timerId: number | null = null;
    let idleId: number | null = null;
    const win = window as Window & {
      requestIdleCallback?: (
        cb: (deadline: { timeRemaining: () => number; didTimeout: boolean }) => void,
        opts?: { timeout: number }
      ) => number;
      cancelIdleCallback?: (id: number) => void;
    };

    const runChunk = () => {
      if (cancelled || this.disposed || this.isPausedState) return;
      // Phase 0a: Upgrade fast 64x32 boot IBL to full prefiltered PMREM cubemap after Frame 1 paints,
      // then async-compile chronoVessel & backdrop ONCE against the final PMREM CubeUV env map
      // (avoiding a redundant Equirectangular -> CubeUV double compile on cold boot).
      if (!this.gpuEngine.isPmremUpgraded() && !this.isSoftwareGl) {
        this.gpuEngine.upgradeEnvironmentToPmrem();
        if (this.chronoVessel && this.seamlessUniverse) {
          this.schedulePostPaintAsyncCompile([
            this.chronoVessel.root,
            this.seamlessUniverse.celestialBackdropGroup,
          ]);
        }
        scheduleNext(45);
        return;
      }
      // Hero Capybara is built on-demand when entering a surface mode (ensureSurfaceReadyForMode)
      // or zooming below logMeters <= 2.5, avoiding eager MeshPhysicalMaterial compilation in space.
      // Phase 1: progressively warm remaining universe scale layers (1 per idle slice for zero Long Tasks)
      const moreLayers = this.seamlessUniverse.warmNextPendingLayer();
      if (moreLayers) {
        scheduleNext(this.isSoftwareGl ? 75 : 35);
        return;
      }
      // Do NOT build Forest districts, Alpine mountains, or Capytorio until the user enters those modes.
      this.deferredBootComplete = true;
      this.scheduleIdlePipelineWarmup();
    };

    const scheduleNext = (delayMs: number) => {
      if (cancelled || this.disposed) return;
      timerId = window.setTimeout(() => {
        timerId = null;
        if (cancelled || this.disposed) return;
        if (typeof win.requestIdleCallback === 'function') {
          idleId = win.requestIdleCallback(
            () => {
              idleId = null;
              runChunk();
            },
            { timeout: 600 }
          );
        } else {
          runChunk();
        }
      }, delayMs);
    };

    // Let the first Multiverse frames paint smoothly before starting background warmup
    scheduleNext(260);

    this.deferredBootCancel = () => {
      cancelled = true;
      if (timerId !== null) {
        window.clearTimeout(timerId);
        timerId = null;
      }
      if (idleId !== null && typeof win.cancelIdleCallback === 'function') {
        win.cancelIdleCallback(idleId);
        idleId = null;
      }
    };
  }

  private scheduleIdlePipelineWarmup(): void {
    // Cancel any previously scheduled warmup loop so overlapping runs cannot leak timers or double-compile
    this.idleWarmupCancel?.();
    this.idleWarmupCancel = null;

    if (typeof window === 'undefined' || this.isSoftwareGl || this.disposed) {
      this.gpuEngine?.markIdleWarmupComplete(true);
      return;
    }

    const glRenderer = this.renderer;
    if (!glRenderer || typeof glRenderer.compile !== 'function') {
      this.gpuEngine?.markIdleWarmupComplete(true);
      return;
    }

    const compileTargetAsync = (obj: THREE.Object3D): Promise<void> => {
      compileSingleObjectSafe(glRenderer, obj, this.camera, this.scene, () => this.disposed);
      return Promise.resolve();
    };

    // Deduplicate by structural shader program signature so differently colored MeshStandardMaterials
    // compile once instead of stalling the main thread on dozens of redundant renderer.compile() calls.
    const includeForestWarmup = this.archipelagoBaseBuilt && this.currentMode !== 'capytorio';
    const warmupRoots: (THREE.Object3D | null | undefined)[] = [
      this.chronoVessel?.root,
      this.seamlessUniverse.celestialBackdropGroup,
      this.heroCapy,
      this.worldEnv?.skyMesh,
      this.vfxEngine.rootGroup,
      ...(includeForestWarmup
        ? [
            this.sanctuaryGroup,
            this.worldBaseGroup,
            this.worldEnv?.weatherMesh,
            this.worldEnv?.cloudGroup,
            this.chronoPad?.group,
            this.sporeWaterMesh,
          ]
        : []),
      ...this.seamlessUniverse.rootGroup.children,
    ];
    const queue = collectUniqueProgramRenderables(warmupRoots);

    if (queue.length === 0) {
      this.gpuEngine?.markIdleWarmupComplete(true);
      return;
    }

    let index = 0;
    let timerId: number | null = null;
    let idleId: number | null = null;
    let cancelled = false;
    // Rate-limit full 27-band idle warmup to 1 shader compile per 120ms idle slice so active frames stay smooth
    const stepDelayMs = 120;

    const win = window as Window & {
      requestIdleCallback?: (
        cb: (deadline: { timeRemaining: () => number; didTimeout: boolean }) => void,
        opts?: { timeout: number }
      ) => number;
      cancelIdleCallback?: (id: number) => void;
    };

    const finishWarmup = () => {
      if (!cancelled && !this.disposed) {
        this.idleWarmupComplete = true;
        this.gpuEngine?.markIdleWarmupComplete(true);
      }
    };

    const scheduleNext = () => {
      if (cancelled || this.disposed || this.isPausedState) {
        return;
      }
      if (index >= queue.length) {
        finishWarmup();
        return;
      }
      if (typeof win.requestIdleCallback === 'function') {
        idleId = win.requestIdleCallback(
          (deadline) => {
            idleId = null;
            if (cancelled || this.disposed || this.isPausedState) return;
            // Pause background shader compiles while actively cruising across universe scales
            if (this.seamlessZoomActive && Math.abs(this.cruiseVelocityLogPerSec) > 0.05) {
              timerId = window.setTimeout(scheduleNext, stepDelayMs);
              return;
            }
            if (deadline.timeRemaining() > 8 || deadline.didTimeout) {
              const target = queue[index++];
              if (target) {
                void compileTargetAsync(target)
                  .catch(() => undefined)
                  .finally(() => {
                    if (cancelled || this.disposed) return;
                    if (index < queue.length) {
                      timerId = window.setTimeout(scheduleNext, stepDelayMs);
                    } else {
                      finishWarmup();
                    }
                  });
                return;
              }
            }
            timerId = window.setTimeout(scheduleNext, stepDelayMs);
          },
          { timeout: 650 }
        );
      } else {
        timerId = window.setTimeout(() => {
          timerId = null;
          if (cancelled || this.disposed || this.isPausedState) return;
          const target = queue[index++];
          if (target) {
            void compileTargetAsync(target)
              .catch(() => undefined)
              .finally(() => {
                if (cancelled || this.disposed) return;
                if (index < queue.length) {
                  scheduleNext();
                } else {
                  finishWarmup();
                }
              });
          } else {
            finishWarmup();
          }
        }, stepDelayMs);
      }
    };

    timerId = window.setTimeout(scheduleNext, 450);
    this.idleWarmupCancel = () => {
      cancelled = true;
      if (timerId !== null) {
        window.clearTimeout(timerId);
        timerId = null;
      }
      if (idleId !== null && typeof win.cancelIdleCallback === 'function') {
        win.cancelIdleCallback(idleId);
        idleId = null;
      }
    };
  }

  private setSceneBackgroundHex(hex: number): void {
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.setHex(hex);
    } else {
      this.scene.background = new THREE.Color(hex);
    }
  }

  private getBuildingLevelSum(type: BuildingType): number {
    let total = 0;
    for (let i = 0; i < this.stats.buildings.length; i++) {
      if (this.stats.buildings[i].type === type) {
        total += Math.max(1, this.stats.buildings[i].level || 1);
      }
    }
    return total;
  }

  private getDesiredBuddyCount(): number {
    const baseBuddies = Math.max(
      1,
      Math.min(
        MAX_SANCTUARY_BUDDIES,
        Math.round(this.proceduralConfig.districts.sanctuary.buddyCount)
      )
    );
    const groveLevels = this.getBuildingLevelSum('bamboo_grove');
    return Math.min(MAX_SANCTUARY_BUDDIES, baseBuddies + groveLevels * 2);
  }

  private awardProgress(baseDna: number, mode: PlayStyle, score: number): void {
    const pagodaLevels = this.getBuildingLevelSum('zen_pagoda');
    const pagodaMult = 1 + pagodaLevels * 0.1;
    const cfgMult = this.proceduralConfig.economy.dnaRewardMultiplier;
    const scaledDna = computeScaledDnaAward(
      baseDna,
      pagodaMult,
      cfgMult,
      this.comboState.active,
      this.comboState.multiplier
    );
    this.callbacks.onProgressEarned(scaledDna, mode, score);
  }

  private registerArcadeCombo(actionLabel: string, bonusBaseDna: number = 0): void {
    const res = registerComboHit(this.comboState, actionLabel);
    AudioService.playComboChime(res.count);
    if (res.feverJustTriggered) {
      AudioService.playPrestigeFanfare();
      this.addCameraTrauma(0.18);
      if (this.heroCapy.visible && this.vfxEngine) {
        this.vfxEngine.emitBurst(
          this.heroCapy.position.x,
          this.heroCapy.position.y + 0.9,
          this.heroCapy.position.z,
          'xpbd_launch',
          10,
          0xfacc15
        );
      }
      this.callbacks.onModeNotification?.(
        `YUZU FEVER ${res.multiplier}x! Bonus DNA & shimmer active!`
      );
    }
    if (bonusBaseDna > 0) {
      this.awardProgress(bonusBaseDna, this.currentMode, 0);
    }
    this.emitTelemetry();
  }

  private setSkyDomeAlpha(alpha: number): void {
    if (!this.worldEnv) return;
    const clamped = THREE.MathUtils.clamp(alpha, 0, 1);
    const shaderMat = this.worldEnv.skyMaterial as THREE.ShaderMaterial;
    if (shaderMat?.uniforms?.uSkyAlpha) {
      shaderMat.uniforms.uSkyAlpha.value = clamped;
    }
    this.worldEnv.skyMesh.visible = clamped > 0.04;
  }

  private resetDescentRings(): void {
    for (let i = 0; i < this.descentRingHitFlags.length; i++) {
      this.descentRingHitFlags[i] = false;
    }
    this.descentRingsHitCount = 0;
  }

  private getActiveLandingSite(mode: 'sanctuary' | 'capytorio'): UfoLandingSiteSpec {
    if (mode === 'capytorio' && this.customCapytorioUfoSite) {
      return this.customCapytorioUfoSite;
    }
    if (mode === 'sanctuary' && this.customSanctuaryUfoSite) {
      return this.customSanctuaryUfoSite;
    }
    return getUfoLandingSiteSpec(
      mode,
      CHRONO_PAD_X,
      CHRONO_PAD_Z,
      CAPYTORIO_WORLD_ORIGIN_X,
      CAPYTORIO_WORLD_ORIGIN_Z
    );
  }

  private syncUfoDomDataset(): void {
    if (typeof document === 'undefined' || !document.body) return;
    const ds = document.body.dataset;
    const ufoPhase = this.ufoFlightState.phase;
    if (ds.ufoPhase !== ufoPhase) ds.ufoPhase = ufoPhase;
    const nearParked = this.nearParkedUfoCached ? 'true' : 'false';
    if (ds.nearParkedUfo !== nearParked) ds.nearParkedUfo = nearParked;
    const canLand = this.ufoCanLandHereCached ? 'true' : 'false';
    if (ds.ufoCanLand !== canLand) ds.ufoCanLand = canLand;
    const canOrbit = this.ufoCanEnterOrbitCached ? 'true' : 'false';
    if (ds.ufoCanEnterOrbit !== canOrbit) ds.ufoCanEnterOrbit = canOrbit;
    const flyingHome =
      this.ufoFlyingHomeActive || this.capytorioWalkHomeActive ? 'true' : 'false';
    if (ds.ufoFlyingHome !== flyingHome) ds.ufoFlyingHome = flyingHome;
    const altStr = String(Math.round(this.ufoAltitudeMetersCached));
    if (ds.ufoAltitudeMeters !== altStr) ds.ufoAltitudeMeters = altStr;
    const logStr = this.currentLogScaleMeters.toFixed(2);
    if (ds.logScale !== logStr) ds.logScale = logStr;
  }

  private computeDynamicShadowHalfExtent(): number {
    const scale = this.heroCapy?.scale.y || 1.0;
    const camDistToHero = this.heroCapyBuilt
      ? Math.hypot(
          this.camera.position.x - this.heroCapy.position.x,
          this.camera.position.y - (this.heroCapy.position.y + 0.78 * scale),
          this.camera.position.z - this.heroCapy.position.z
        )
      : Math.max(12, Math.abs(this.camera.position.y));
    const camHeight = Math.abs(this.camera.position.y - (this.heroCapy?.position.y ?? 0));
    const effectiveDist = Math.max(camDistToHero, camHeight);
    const isSteepOblique =
      this.currentMode === 'capytorio' &&
      this.getCapytorioCameraMode() === 'oblique' &&
      !this.isAnatomyExplorerActive();
    return computeZoomAdaptiveShadowHalfExtent(effectiveDist, isSteepOblique);
  }

  public getUfoFlightPhase(): UfoFlightPhase {
    return this.ufoFlightState.phase;
  }

  public isHeroNearParkedUfo(): boolean {
    return this.nearParkedUfoCached;
  }

  public isUfoSequenceActive(): boolean {
    const p = this.ufoFlightState.phase;
    return p === 'touchdown' || p === 'disembark' || p === 'boarding' || p === 'liftoff';
  }

  public isUfoAirFlightActive(): boolean {
    return this.ufoFlightState.phase === 'air_flight';
  }

  public getPersistedUfoFlightState(): {
    ufoBoarded: boolean;
    ufoSiteId: PlayStyle | null;
    ufoAirPosX: number | null;
    ufoAirPosY: number | null;
    ufoAirPosZ: number | null;
    ufoAirYaw: number | null;
  } {
    const phase = this.ufoFlightState.phase;
    const isBoarded =
      !this.disposed &&
      this.cosmicStage === 'playing' &&
      !this.seamlessZoomActive &&
      (phase === 'air_flight' || phase === 'boarding' || phase === 'liftoff');
    if (!isBoarded) {
      return {
        ufoBoarded: false,
        ufoSiteId: null,
        ufoAirPosX: null,
        ufoAirPosY: null,
        ufoAirPosZ: null,
        ufoAirYaw: null,
      };
    }
    const site = this.ufoFlightState.site;
    const isAir = phase === 'air_flight';
    const x = isAir ? this.ufoFlightState.airPosX : site.padX;
    const y = isAir
      ? this.ufoFlightState.airPosY
      : site.padSurfaceY + this.ufoFlightState.airCruiseAltitudeY;
    const z = isAir ? this.ufoFlightState.airPosZ : site.padZ;
    const yaw = isAir ? this.ufoFlightState.airYaw : site.padYaw;
    return {
      ufoBoarded: true,
      ufoSiteId: site.id,
      ufoAirPosX: Number.isFinite(x) ? Math.round(x * 1000) / 1000 : null,
      ufoAirPosY: Number.isFinite(y) ? Math.round(y * 1000) / 1000 : null,
      ufoAirPosZ: Number.isFinite(z) ? Math.round(z * 1000) / 1000 : null,
      ufoAirYaw: Number.isFinite(yaw) ? Math.round(yaw * 1000) / 1000 : 0,
    };
  }

  public restoreBoardedUfoFlightState(saved: {
    siteId: PlayStyle;
    airPosX: number;
    airPosY: number;
    airPosZ: number;
    airYaw?: number | null;
  }): boolean {
    if (
      this.disposed ||
      this.cosmicStage !== 'playing' ||
      this.seamlessZoomActive ||
      this.currentMode !== saved.siteId
    ) {
      return false;
    }
    if (
      !Number.isFinite(saved.airPosX) ||
      !Number.isFinite(saved.airPosY) ||
      !Number.isFinite(saved.airPosZ)
    ) {
      return false;
    }
    const isCapytorio = saved.siteId === 'capytorio';
    const site = this.getActiveLandingSite(isCapytorio ? 'capytorio' : 'sanctuary');
    const liveEval = this.evaluateUfoLandingAt(saved.airPosX, saved.airPosZ, isCapytorio);
    const clampedWorldY = Math.max(liveEval.padSurfaceY + 6.0, saved.airPosY);

    beginAirFlightFromOrbit(
      this.ufoFlightState,
      site,
      saved.airPosX,
      saved.airPosZ,
      clampedWorldY,
      CHRONO_VESSEL_ONE_TO_ONE_SCALE
    );
    this.ufoFlightState.airYaw =
      typeof saved.airYaw === 'number' && Number.isFinite(saved.airYaw)
        ? normalizeAngleSigned(saved.airYaw)
        : site.padYaw;

    const zone = ZONE_LOCATIONS[saved.siteId];
    this.heroLocalPos.set(saved.airPosX - zone.x, 0, saved.airPosZ - zone.z);
    this.heroCapy.position.set(saved.airPosX, 0, saved.airPosZ);
    this.heroCapy.visible = false;
    this.heroCapy.matrixWorldAutoUpdate = false;
    this.heroVelocity.set(0, 0, 0);
    this.moveInput.x = 0;
    this.moveInput.z = 0;
    this.isJumping = false;
    this.ufoAirFlightTargetX = null;
    this.ufoAirFlightTargetZ = null;
    this.ufoFlyingHomeActive = false;
    this.vesselMode = 'chase_pod';
    this.dockedChronoVesselVisible = true;
    this.nearParkedUfoCached = false;

    const liveUfoRelY = Math.max(6.0, clampedWorldY - liveEval.padSurfaceY);
    if (isCapytorio) {
      const camPose = computeCameraPoseForUfoAltitude(
        liveUfoRelY,
        CAPYTORIO_OBLIQUE_PITCH_RAD,
        this.ufoLiveCamPoseScratch
      );
      this.ufoLiveAltPoseScratch.altitudeRadius = camPose.altitudeRadius;
      this.ufoLiveAltPoseScratch.distScale =
        camPose.altitudeRadius / CAPYTORIO_OBLIQUE_BASE_RADIUS_M;
      this.ufoLiveAltPoseScratch.logAlt = Math.log10(Math.max(1.0, camPose.altitudeRadius));
      this.ufoLiveAltPoseScratch.pitchRad = camPose.pitchRad;
      this.ufoLiveAltPoseScratch.dy = camPose.camDy;
      this.ufoLiveAltPoseScratch.dz = camPose.camDz;
      this.prevAirFlightAltMeters = liveUfoRelY;
      this.capytorioObliqueZoomDist = Math.max(
        3.0,
        camPose.altitudeRadius / CAPYTORIO_OBLIQUE_BASE_RADIUS_M
      );
      this.ufoCanLandHereCached =
        liveEval.canLand && isUfoCloseEnoughToLand(camPose.altitudeRadius);
      this.ufoCanEnterOrbitCached = isUfoHighEnoughForOrbit(camPose.altitudeRadius);
      const farInfo = computeEffectiveCameraFar(
        this.settings.drawDistance ?? 650,
        this.settings.gpuQualityPreset ?? 'high',
        true,
        CAPYBARA_FOREST_LOG_METERS
      );
      this.camera.near = Math.max(0.25, Math.min(camPose.altitudeRadius * 0.004, 4.0));
      this.camera.far = Math.max(farInfo.cameraFar, camPose.altitudeRadius * 36.0);
      this.camera.updateProjectionMatrix();
    } else {
      this.ufoCanLandHereCached = liveEval.canLand;
      this.ufoCanEnterOrbitCached = false;
    }
    this.ufoAltitudeMetersCached = liveUfoRelY;
    this.ufoLastPublishedAltLabel = formatUfoAltitudeMeters(liveUfoRelY);
    this.lastPublishedUfoPhase = 'air_flight';

    this.tickUfoAirFlight(0.001);
    this.syncUfoDomDataset();
    this.emitTelemetry();
    this.callbacks.onUniverseScaleChange?.(this.getUniverseScaleTelemetry());
    return true;
  }

  public setUfoAirFlightDestination(wx: number, wz: number): boolean {
    if (this.ufoFlightState.phase !== 'air_flight') return false;
    if (!Number.isFinite(wx) || !Number.isFinite(wz)) return false;
    this.ufoAirFlightTargetX = wx;
    this.ufoAirFlightTargetZ = wz;
    if (this.ufoFlyingHomeActive) {
      this.ufoFlyingHomeActive = false;
      this.syncUfoDomDataset();
      this.emitTelemetry();
    }
    return true;
  }

  /**
   * Engages autopilot during local-air UFO flight to automatically fly back to
   * Capytorio grid origin (0, 0) (or the Sanctuary home pad in Forest Games).
   */
  public flyAirFlightUfoHome(): boolean {
    if (this.isAnatomyExplorerActive()) return false;
    if (this.ufoFlightState.phase === 'air_flight') {
      const isCapytorio = this.ufoFlightState.site.id === 'capytorio';
      this.ufoAirFlightTargetX = isCapytorio ? CAPYTORIO_WORLD_ORIGIN_X : CHRONO_PAD_X;
      this.ufoAirFlightTargetZ = isCapytorio ? CAPYTORIO_WORLD_ORIGIN_Z : CHRONO_PAD_Z;
      this.ufoFlyingHomeActive = true;
      this.capytorioWalkHomeActive = false;
      AudioService.playCapytorioUiClick('tool');
      NativeBridge.haptic('tick');
      this.syncUfoDomDataset();
      this.emitTelemetry();
      this.callbacks.onModeNotification?.(
        isCapytorio
          ? 'Autopilot engaged: flying back to Home (0, 0)…'
          : 'Autopilot engaged: flying back to Home Pad…'
      );
      return true;
    }

    // While walking on foot in Capytorio, Home sprints the Capybara back to wherever the UFO is landed
    // (which matches the Landing Pad when parked at (0, 0), or the field landing spot when parked away)
    if (
      this.currentMode === 'capytorio' &&
      !this.seamlessZoomActive &&
      !this.isUfoSequenceActive()
    ) {
      const target = resolveCapytorioWalkHomeTarget(
        this.ufoFlightState.site,
        CAPYTORIO_WORLD_ORIGIN_X,
        CAPYTORIO_WORLD_ORIGIN_Z,
        this.capytorioWalkHomeTargetScratch
      );
      const distToUfo = Math.hypot(
        this.heroLocalPos.x - target.targetLocalX,
        this.heroLocalPos.z - target.targetLocalZ
      );
      if (distToUfo <= CAPYTORIO_WALK_HOME_ALREADY_AT_RADIUS) {
        this.capytorioWalkHomeActive = false;
        this.callbacks.onModeNotification?.(
          target.isOnLandingPad
            ? 'Already at Home UFO — press Board.'
            : 'Already at landed UFO — press Board.'
        );
        return true;
      }
      this.capytorioWalkHomeActive = true;
      AudioService.playCapytorioUiClick('tool');
      NativeBridge.haptic('tick');
      this.syncUfoDomDataset();
      this.emitTelemetry();
      this.callbacks.onModeNotification?.(
        target.isOnLandingPad ? 'Running back to Home UFO…' : 'Running back to landed UFO…'
      );
      return true;
    }

    return false;
  }

  /**
   * Hold-Home fast dive on foot in Capytorio: holding Home simultaneously dives the
   * camera rapidly back down from high altitude / LEO to ground level (1.0x) while
   * running the Capybara flush up to touching the UFO so Board is immediately ready.
   */
  public setCapytorioHomeFastDive(active: boolean): boolean {
    if (!active) {
      const wasHeld = this.capytorioWalkHomeFastDiveHeld;
      this.capytorioWalkHomeFastDiveHeld = false;
      if (wasHeld && this.capytorioObliqueZoomDist <= 2.2) {
        this.settings.cameraDistance = Math.round(this.capytorioObliqueZoomDist * 100) / 100;
        ProgressionService.saveSettings(this.settings);
      }
      return wasHeld;
    }
    if (this.isAnatomyExplorerActive()) return false;
    if (this.ufoFlightState.phase === 'air_flight') {
      return this.flyAirFlightUfoHome();
    }
    if (
      this.currentMode === 'capytorio' &&
      !this.seamlessZoomActive &&
      !this.isUfoSequenceActive() &&
      this.ufoFlightState.phase === 'parked_on_ground'
    ) {
      this.capytorioWalkHomeFastDiveHeld = true;
      const target = resolveCapytorioWalkHomeTarget(
        this.ufoFlightState.site,
        CAPYTORIO_WORLD_ORIGIN_X,
        CAPYTORIO_WORLD_ORIGIN_Z,
        this.capytorioWalkHomeTargetScratch
      );
      const distToUfo = Math.hypot(
        this.heroLocalPos.x - target.targetLocalX,
        this.heroLocalPos.z - target.targetLocalZ
      );
      if (distToUfo > CAPYTORIO_WALK_HOME_ALREADY_AT_RADIUS) {
        this.capytorioWalkHomeActive = true;
      }
      AudioService.playCapytorioUiClick('tool');
      NativeBridge.haptic('tick');
      this.syncUfoDomDataset();
      this.emitTelemetry();
      return true;
    }
    return false;
  }

  /**
   * Launches cleanly into planetary orbit from high-altitude local-air UFO flight,
   * starting at the UFO's exact live height so the camera smoothly follows the UFO all the way to orbit.
   */
  public enterOrbitFromAirFlight(manualZoomHandoff: boolean = false): boolean {
    if (this.ufoFlightState.phase !== 'air_flight') return false;
    this.exitAnatomyExplorer(true);
    const siteId = this.ufoFlightState.site.id;
    const isCapytorio = siteId === 'capytorio';
    const liveEval = this.evaluateUfoLandingAt(
      this.ufoFlightState.airPosX,
      this.ufoFlightState.airPosZ,
      isCapytorio
    );
    const liveUfoRelY = Math.max(6.0, this.ufoFlightState.airPosY - liveEval.padSurfaceY);
    const livePose = computeCameraPoseForUfoAltitude(
      liveUfoRelY,
      CAPYTORIO_OBLIQUE_PITCH_RAD,
      this.ufoLiveCamPoseScratch
    );
    const chaseBaseDist = 11.4 * (this.settings.cameraDistance || 1.0);
    const liveStartLog = isCapytorio
      ? computeCapytorioOrbitHandoffLogForRadius(
          livePose.altitudeRadius,
          chaseBaseDist,
          CAPYBARA_FOREST_LOG_METERS,
          UFO_CAPYTORIO_ORBITAL_SURFACE_MAX_LOG
        )
      : Math.max(CAPYBARA_FOREST_LOG_METERS, Math.log10(Math.max(12.0, livePose.altitudeRadius)));

    this.orbitalAscentAnchorX = this.ufoFlightState.airPosX;
    this.orbitalAscentAnchorZ = this.ufoFlightState.airPosZ;
    this.capytorioAirDescentCoastLogVel = 0;
    this.capytorioAutoLandAirDiveActive = false;
    this.capytorioAutoLandAirDiveElapsedSec = 0;
    this.hideUfoLandingReticle();
    this.ufoAirFlightTargetX = null;
    this.ufoAirFlightTargetZ = null;
    this.ufoFlyingHomeActive = false;
    this.ufoCanLandHereCached = false;
    this.ufoCanEnterOrbitCached = false;
    this.ufoAltitudeMetersCached = 0;
    this.ufoLastPublishedAltLabel = '';
    this.moveInput.x = 0;
    this.moveInput.z = 0;
    this.isJumping = false;
    this.orbitalNavState.yawVel = 0;
    this.orbitalNavState.pitchVel = 0;
    this.ufoFlightState.flightMode = 'orbit';
    this.launchIntoCosmos(
      manualZoomHandoff ? liveStartLog : UFO_ORBIT_TARGET_LOG_METERS,
      siteId,
      liveStartLog
    );
    if (manualZoomHandoff) {
      this.orbitalAscentFromSurfaceActive = false;
    }
    this.lastPublishedUfoPhase = 'orbit_flight';
    NativeBridge.haptic('tick');
    this.emitTelemetry();
    return true;
  }

  /**
   * Returns true once orbital camera pitch (~1.54 rad overhead) and yaw (~0 rad Capytorio)
   * have smoothly aligned with high-altitude `air_flight`, preventing any camera angle jump cut
   * when diving into the atmosphere from an oblique orbital viewpoint.
   */
  private isCapytorioOrbitAlignedForAirHandoff(nextLog: number): boolean {
    if (nextLog < CAPYTORIO_ORBIT_HANDOFF_LOG_METERS - 0.52) {
      return true;
    }
    const pitchErr = Math.abs(1.54 - this.cosmicOrbitPitch);
    const yawErr = Math.abs(normalizeAngleSigned(this.cosmicOrbitYaw));
    return pitchErr <= 0.035 && yawErr <= 0.045;
  }

  /**
   * Seamless reverse mirror of `enterOrbitFromAirFlight`: hands off from Capytorio orbital
   * spaceflight directly into high-altitude `air_flight` at the exact matching altitude and
   * horizontal anchor (never jumping straight to the ground).
   */
  private enterAirFlightFromOrbit(
    handoffLogMeters: number,
    incomingVelLogPerSec: number = 0
  ): void {
    this.capytorioAutoLandAirDiveActive = false;
    this.capytorioAutoLandAirDiveElapsedSec = 0;
    this.capytorioWalkHomeFastDiveHeld = false;
    this.ensureSurfaceReadyForMode('capytorio', 'playing');
    void this.ensureCapytorioLoaded();

    const site = this.getActiveLandingSite('capytorio');
    const anchorX =
      this.orbitalAscentAnchorX !== null && Number.isFinite(this.orbitalAscentAnchorX)
        ? this.orbitalAscentAnchorX
        : site.padX;
    const anchorZ =
      this.orbitalAscentAnchorZ !== null && Number.isFinite(this.orbitalAscentAnchorZ)
        ? this.orbitalAscentAnchorZ
        : site.padZ;

    const chaseBaseDist = 11.4 * (this.settings.cameraDistance || 1.0);
    const handoffDist = computeCapytorioAirFlightDistForOrbitLog(
      handoffLogMeters,
      chaseBaseDist,
      CAPYBARA_FOREST_LOG_METERS,
      UFO_CAPYTORIO_ORBITAL_SURFACE_MAX_LOG,
      CAPYTORIO_OBLIQUE_BASE_RADIUS_M,
      CAPYTORIO_ZOOM_MIN_DIST,
      CAPYTORIO_ORBIT_HANDOFF_DIST * 0.97
    );
    const handoffAltRadius = handoffDist * CAPYTORIO_OBLIQUE_BASE_RADIUS_M;
    const startAirPose = computeAirFlightCameraPose(
      handoffAltRadius,
      CAPYTORIO_OBLIQUE_PITCH_RAD,
      this.ufoAirCamPoseScratch,
      this.ufoFlightState.airCruiseAltitudeY
    );
    const evalSpot = this.evaluateUfoLandingAt(anchorX, anchorZ, true);
    const startUfoWorldY = evalSpot.padSurfaceY + startAirPose.ufoTargetRelY;

    this.autoZoomDirection = 0;
    this.cruiseVelocityLogPerSec = 0;
    this.targetCruiseVelocityLogPerSec = 0;
    this.orbitalAscentFromSurfaceActive = false;
    this.autoLandAtForestPending = false;
    this.autoLandRapidUniverseActive = false;
    this.lastLaunchSourceMode = 'capytorio';
    if (this.currentMode !== 'capytorio') {
      this.currentMode = 'capytorio';
      this.callbacks.onPortalEntered?.('capytorio');
    }
    this.physicsBridge?.setActiveDistrict('capytorio');
    this.settings.capytorioCameraMode = 'oblique';
    this.capytorioObliqueZoomDist = handoffDist;
    this.capytorioAirDescentCoastLogVel =
      incomingVelLogPerSec < -0.05 ? THREE.MathUtils.clamp(incomingVelLogPerSec, -0.95, 0) : 0;
    this.orbitalNavState.orbitalSpeedMps = Math.max(
      this.orbitalNavState.orbitalSpeedMps,
      computeCircularOrbitalSpeedMps(Math.max(5.38, handoffLogMeters))
    );
    this.prevAirFlightAltMeters = startAirPose.ufoTargetRelY;

    beginAirFlightFromOrbit(
      this.ufoFlightState,
      site,
      anchorX,
      anchorZ,
      startUfoWorldY,
      CHRONO_VESSEL_ONE_TO_ONE_SCALE
    );
    this.ufoFlightState.airYaw = normalizeAngleSigned(this.cosmicOrbitYaw);

    this.setCosmicStage('playing', { skipCameraSnap: true, skipRender: true });

    // Isolate Capytorio surface groups cleanly (no Sanctuary islands/ocean/trees)
    this.worldBaseGroup.visible = true;
    this.worldBaseGroup.matrixWorldAutoUpdate = true;
    if (this.oceanMesh) {
      this.oceanMesh.visible = false;
    }
    this.archipelagoStructuresGroup.visible = false;
    this.archipelagoStructuresGroup.matrixWorldAutoUpdate = false;
    if (this.worldEnv) {
      this.worldEnv.mountainMesh.visible = false;
      this.worldEnv.cloudGroup.visible = false;
    }
    this.sanctuaryGroup.visible = false;
    this.sanctuaryGroup.matrixWorldAutoUpdate = false;
    this.sporeGroup.visible = false;
    this.sporeGroup.matrixWorldAutoUpdate = false;
    this.capytorioGroup.visible = true;
    this.capytorioGroup.matrixWorldAutoUpdate = true;
    this.runnerGroup.visible = false;
    this.runnerGroup.matrixWorldAutoUpdate = false;
    this.fallGuysGroup.visible = false;
    this.fallGuysGroup.matrixWorldAutoUpdate = false;
    if (this.seamlessUniverse) {
      this.seamlessUniverse.forestGroveGroup.visible = false;
      this.seamlessUniverse.forestGroveGroup.matrixWorldAutoUpdate = false;
    }
    if (this.dachshundGroup) {
      this.dachshundGroup.visible = false;
    }

    this.heroCapy.visible = false;
    this.heroCapy.matrixWorldAutoUpdate = false;
    this.heroVelocity.set(0, 0, 0);
    this.moveInput.x = 0;
    this.moveInput.z = 0;
    this.isJumping = false;
    this.ufoAirFlightTargetX = null;
    this.ufoAirFlightTargetZ = null;
    this.ufoFlyingHomeActive = false;
    this.vesselMode = 'chase_pod';
    this.dockedChronoVesselVisible = true;

    // Immediately sync clip planes, orbital globe composite, clipmap, UFO, and camera on frame 0
    const farInfo = computeEffectiveCameraFar(
      this.settings.drawDistance ?? 650,
      this.settings.gpuQualityPreset ?? 'high',
      true,
      CAPYBARA_FOREST_LOG_METERS
    );
    this.camera.near = Math.max(0.25, Math.min(startAirPose.altitudeRadius * 0.004, 4.0));
    this.camera.far = Math.max(farInfo.cameraFar, startAirPose.altitudeRadius * 36.0);
    this.camera.updateProjectionMatrix();

    this.tickUfoAirFlight(0.001);
    this.syncUfoDomDataset();
    this.emitTelemetry();
    this.callbacks.onUniverseScaleChange?.(this.getUniverseScaleTelemetry());
  }

  /**
   * Seamless camera-only orbit launch when zooming out past ~234 km while walking on foot in Capytorio.
   * Keeps the Capybara standing at the exact factory location and the UFO parked on the ground,
   * allowing infinite zoom-out all the way to the Multiverse and fast zoom-in right back to ground level.
   */
  private enterOrbitFromCapytorioWalk(manualZoomHandoff: boolean = true): boolean {
    this.exitAnatomyExplorer(true);
    const zone = ZONE_LOCATIONS.capytorio;
    const pose = evaluateCapytorioAltitudePose(this.capytorioObliqueZoomDist);
    const chaseBaseDist = 11.4 * (this.settings.cameraDistance || 1.0);
    const liveStartLog = computeCapytorioOrbitHandoffLogForRadius(
      pose.altitudeRadius,
      chaseBaseDist,
      CAPYBARA_FOREST_LOG_METERS,
      UFO_CAPYTORIO_ORBITAL_SURFACE_MAX_LOG
    );

    this.surfaceCameraOrbitReturnMode = 'capytorio_walk';
    this.orbitalAscentAnchorX = zone.x + this.heroLocalPos.x;
    this.orbitalAscentAnchorZ = zone.z + this.heroLocalPos.z;
    this.capytorioAirDescentCoastLogVel = 0;
    this.moveInput.x = 0;
    this.moveInput.z = 0;
    this.isJumping = false;
    this.launchIntoCosmos(
      manualZoomHandoff ? liveStartLog : UFO_ORBIT_TARGET_LOG_METERS,
      'capytorio',
      liveStartLog
    );
    if (manualZoomHandoff) {
      this.orbitalAscentFromSurfaceActive = false;
    }
    this.emitTelemetry();
    return true;
  }

  /**
   * Seamless reverse mirror of `enterOrbitFromCapytorioWalk`: returns from cosmic orbit
   * directly into the Capytorio walking overhead camera at matching altitude (~234 km)
   * without forcing a UFO takeoff or landing cutscene.
   */
  private enterCapytorioWalkFromOrbit(handoffLogMeters: number): void {
    this.ensureSurfaceReadyForMode('capytorio', 'playing');
    void this.ensureCapytorioLoaded();

    const chaseBaseDist = 11.4 * (this.settings.cameraDistance || 1.0);
    const handoffDist = computeCapytorioAirFlightDistForOrbitLog(
      handoffLogMeters,
      chaseBaseDist,
      CAPYBARA_FOREST_LOG_METERS,
      UFO_CAPYTORIO_ORBITAL_SURFACE_MAX_LOG,
      CAPYTORIO_OBLIQUE_BASE_RADIUS_M,
      CAPYTORIO_ZOOM_MIN_DIST,
      CAPYTORIO_ORBIT_HANDOFF_DIST * 0.97
    );

    this.autoZoomDirection = 0;
    this.cruiseVelocityLogPerSec = 0;
    this.targetCruiseVelocityLogPerSec = 0;
    this.orbitalAscentFromSurfaceActive = false;
    this.autoLandAtForestPending = false;
    this.autoLandRapidUniverseActive = false;
    this.surfaceCameraOrbitReturnMode = null;
    this.lastLaunchSourceMode = 'capytorio';
    if (this.currentMode !== 'capytorio') {
      this.currentMode = 'capytorio';
      this.callbacks.onPortalEntered?.('capytorio');
    }
    this.physicsBridge?.setActiveDistrict('capytorio');
    this.settings.capytorioCameraMode = 'oblique';
    this.capytorioObliqueZoomDist = handoffDist;
    this.ufoFlightState.phase = 'parked_on_ground';
    this.ufoFlightState.phaseElapsedSec = 0;
    this.dockedChronoVesselVisible = true;

    this.setCosmicStage('playing', { skipCameraSnap: true, skipRender: true });

    this.worldBaseGroup.visible = true;
    this.worldBaseGroup.matrixWorldAutoUpdate = true;
    if (this.oceanMesh) {
      this.oceanMesh.visible = false;
    }
    this.archipelagoStructuresGroup.visible = false;
    this.archipelagoStructuresGroup.matrixWorldAutoUpdate = false;
    if (this.worldEnv) {
      this.worldEnv.mountainMesh.visible = false;
      this.worldEnv.cloudGroup.visible = false;
    }
    this.sanctuaryGroup.visible = false;
    this.sanctuaryGroup.matrixWorldAutoUpdate = false;
    this.sporeGroup.visible = false;
    this.sporeGroup.matrixWorldAutoUpdate = false;
    this.capytorioGroup.visible = true;
    this.capytorioGroup.matrixWorldAutoUpdate = true;
    this.runnerGroup.visible = false;
    this.runnerGroup.matrixWorldAutoUpdate = false;
    this.fallGuysGroup.visible = false;
    this.fallGuysGroup.matrixWorldAutoUpdate = false;
    if (this.seamlessUniverse) {
      this.seamlessUniverse.forestGroveGroup.visible = false;
      this.seamlessUniverse.forestGroveGroup.matrixWorldAutoUpdate = false;
    }
    if (this.dachshundGroup) {
      this.dachshundGroup.visible = false;
    }
    this.heroCapy.visible = true;
    this.heroCapy.matrixWorldAutoUpdate = true;
    this.syncDockedVesselPose(0, true);

    const pose = evaluateCapytorioAltitudePose(handoffDist);
    const farInfo = computeEffectiveCameraFar(
      this.settings.drawDistance ?? 650,
      this.settings.gpuQualityPreset ?? 'high',
      true,
      CAPYBARA_FOREST_LOG_METERS
    );
    this.camera.near = Math.max(0.25, Math.min(pose.altitudeRadius * 0.004, 4.0));
    this.camera.far = Math.max(farInfo.cameraFar, pose.altitudeRadius * 36.0);
    this.camera.updateProjectionMatrix();

    this.syncUfoDomDataset();
    this.emitTelemetry();
    this.callbacks.onUniverseScaleChange?.(this.getUniverseScaleTelemetry());
  }

  /**
   * Launches smoothly into cosmic space from Forest Games when zooming out past surface threshold,
   * remembering the exact Forest sub-mode so holding Zoom In returns seamlessly to ground level.
   */
  private enterOrbitFromForestWalk(targetLogMeters: number): void {
    this.exitAnatomyExplorer(true);
    this.surfaceCameraOrbitReturnMode = 'forest_walk';
    this.surfaceCameraReturnSubMode =
      this.currentMode === 'capytorio' ? 'sanctuary' : this.currentMode;
    this.launchIntoCosmos(targetLogMeters, 'sanctuary', CAPYBARA_FOREST_LAUNCH_BASE_LOG);
    this.orbitalAscentFromSurfaceActive = false;
    this.emitTelemetry();
  }

  /**
   * Seamless reverse mirror of `enterOrbitFromForestWalk`: returns smoothly from cosmic zoom
   * straight back to ground level in the exact Forest Games sub-mode without a cutscene.
   */
  private enterForestWalkFromOrbit(): void {
    const returnMode = this.surfaceCameraReturnSubMode || 'sanctuary';
    this.autoZoomDirection = 0;
    this.cruiseVelocityLogPerSec = 0;
    this.targetCruiseVelocityLogPerSec = 0;
    this.orbitalAscentFromSurfaceActive = false;
    this.autoLandAtForestPending = false;
    this.autoLandRapidUniverseActive = false;
    this.surfaceCameraOrbitReturnMode = null;
    this.rapidReturnToGroundActive = false;
    this.seamlessZoomActive = false;
    this.seamlessUniverse?.hide();
    this.settings.cameraDistance = 1.0;
    ProgressionService.saveSettings(this.settings);
    this.currentMode = returnMode;
    this.physicsBridge?.setActiveDistrict(returnMode);
    this.ufoFlightState.phase = 'parked_on_ground';
    this.ufoFlightState.phaseElapsedSec = 0;
    this.setCosmicStage('playing', { skipCameraSnap: true, skipRender: true });
    this.ensureSurfaceReadyForMode(returnMode, 'playing');
    this.heroCapy.visible = true;
    this.heroCapy.matrixWorldAutoUpdate = true;
    this.syncUfoDomDataset();
    this.emitTelemetry();
    this.callbacks.onUniverseScaleChange?.(this.getUniverseScaleTelemetry());
  }

  /**
   * Engages or releases smooth 60 FPS continuous zoom when holding the Zoom Out (`-1`)
   * or Zoom In (`+1`) controls.
   * - Holding Zoom Out (`-1`) climbs infinitely from ground all the way to the Multiverse (+30).
   * - Holding Zoom In (`+1`) dives rapidly and smoothly back to ground level, showing the full zoom process.
   */
  public setContinuousZoomHold(dir: -1 | 0 | 1): void {
    if (this.disposed) return;
    if (dir === 0) {
      const wasHolding = this.continuousZoomHoldDir !== 0;
      this.continuousZoomHoldDir = 0;
      this.continuousZoomHoldElapsedSec = 0;
      this.rapidReturnToGroundActive = false;
      if (wasHolding && this.seamlessZoomActive && !this.autoLandAtForestPending) {
        this.autoZoomDirection = 0;
        this.targetCruiseVelocityLogPerSec = 0;
        this.cruiseVelocityLogPerSec = 0;
        this.targetLogScaleMeters = this.currentLogScaleMeters;
        this.callbacks.onUniverseScaleChange?.(this.getUniverseScaleTelemetry());
      }
      return;
    }

    if (this.isUfoSequenceActive()) return;
    this.autoLandAtForestPending = false;
    this.orbitalAscentFromSurfaceActive = false;
    this.capytorioAirDescentCoastLogVel = 0;
    this.continuousZoomHoldDir = dir;
    this.continuousZoomHoldElapsedSec = 0;

    if (dir === 1) {
      if (this.seamlessZoomActive) {
        this.rapidReturnToGroundActive =
          this.currentLogScaleMeters > CAPYBARA_FOREST_LOG_METERS + 0.15;
      } else {
        const isCapytorioOblique =
          this.cosmicStage === 'playing' &&
          this.currentMode === 'capytorio' &&
          this.getCapytorioCameraMode() === 'oblique';
        this.rapidReturnToGroundActive =
          isCapytorioOblique && this.capytorioObliqueZoomDist > 2.2;
      }
    } else {
      this.rapidReturnToGroundActive = false;
    }
  }

  private tickContinuousSurfaceZoomHold(dt: number): void {
    if (this.continuousZoomHoldDir === 0 || this.seamlessZoomActive || this.cosmicStage !== 'playing') {
      return;
    }
    if (this.isUfoSequenceActive()) return;

    if (this.isAnatomyExplorerActive()) {
      this.continuousZoomHoldElapsedSec += dt;
      this.zoomAnatomyCamera(this.continuousZoomHoldDir * 1.45 * dt);
      return;
    }

    this.continuousZoomHoldElapsedSec += dt;
    const dir = this.continuousZoomHoldDir;
    const isCapytorioOblique =
      this.currentMode === 'capytorio' && this.getCapytorioCameraMode() === 'oblique';
    const allowAirUfoOrbit = this.isUfoAirFlightActive();

    if (isCapytorioOblique) {
      const curDist = this.capytorioObliqueZoomDist;
      const rateLnPerSec = computeContinuousSurfaceZoomRate(dir, this.continuousZoomHoldElapsedSec, curDist);
      const nextDist = curDist * Math.exp(rateLnPerSec * dt);

      if (dir === -1 && allowAirUfoOrbit && nextDist >= CAPYTORIO_ORBIT_HANDOFF_DIST) {
        this.capytorioObliqueZoomDist = CAPYTORIO_ORBIT_HANDOFF_DIST;
        this.enterOrbitFromAirFlight(true);
        return;
      }

      if (dir === 1 && allowAirUfoOrbit) {
        const liveUfoRelY = Math.max(0, this.ufoFlightState.airPosY - UFO_CAPYTORIO_PAD_SURFACE_Y);
        if (
          shouldAutoLandOverCapytorioPad(
            this.ufoFlightState.airPosX,
            this.ufoFlightState.airPosZ,
            CAPYTORIO_WORLD_ORIGIN_X,
            CAPYTORIO_WORLD_ORIGIN_Z,
            curDist,
            Math.max(CAPYTORIO_ZOOM_MIN_DIST, nextDist),
            CAPYTORIO_ZOOM_MIN_DIST,
            liveUfoRelY
          )
        ) {
          this.capytorioObliqueZoomDist = CAPYTORIO_ZOOM_MIN_DIST;
          this.continuousZoomHoldDir = 0;
          this.continuousZoomHoldElapsedSec = 0;
          this.rapidReturnToGroundActive = false;
          this.landAirFlightUfo();
          return;
        }
      }

      if (dir === 1 && this.rapidReturnToGroundActive && nextDist <= 1.0) {
        this.capytorioObliqueZoomDist = 1.0;
        this.settings.cameraDistance = 1.0;
        ProgressionService.saveSettings(this.settings);
        this.rapidReturnToGroundActive = false;
        this.continuousZoomHoldDir = 0;
        this.continuousZoomHoldElapsedSec = 0;
        return;
      }

      const minCapytorioDist = allowAirUfoOrbit
        ? CAPYTORIO_ZOOM_MIN_DIST
        : CAPYTORIO_ANATOMY_ZOOM_MIN_DIST;
      const maxCapytorioDist = allowAirUfoOrbit
        ? CAPYTORIO_ORBIT_HANDOFF_DIST
        : CAPYTORIO_WALK_MAX_ZOOM_DIST;
      const clampedCapDist = THREE.MathUtils.clamp(
        nextDist,
        minCapytorioDist,
        maxCapytorioDist
      );
      if (dir === 1 && !allowAirUfoOrbit && this.heroCapyBuilt) {
        const heroScale = Math.max(0.5, this.heroCapy?.scale.y || 1.0);
        const nextScaledDist = (clampedCapDist * CAPYTORIO_OBLIQUE_BASE_RADIUS_M) / heroScale;
        if (nextScaledDist < ANATOMY_AUTO_ENGAGE_RADIUS_M) {
          this.engageAnatomyExplorerFromZoomIn(nextScaledDist);
          return;
        }
      }
      this.capytorioObliqueZoomDist = clampedCapDist;
      this.capytorioController?.notifyUserManualZoom();
      if (this.capytorioObliqueZoomDist <= 2.2) {
        const prec = this.capytorioObliqueZoomDist < CAPYTORIO_ZOOM_MIN_DIST ? 1000 : 100;
        this.settings.cameraDistance = Math.round(this.capytorioObliqueZoomDist * prec) / prec;
      }
      return;
    }

    // Forest Games / Chase surface camera (exponential below 0.48 so zooming inside Capybara anatomy is silky smooth)
    const curDist = this.settings.cameraDistance ?? 1.0;
    const useExpMicro = curDist <= 0.48 && (dir === 1 || curDist < SURFACE_ZOOM_MIN_DIST);
    const nextDist = useExpMicro
      ? curDist * Math.exp((dir === 1 ? -1.45 : 1.45) * dt)
      : curDist + (dir === -1 ? 2.4 : -2.6) * dt;
    if (dir === -1 && nextDist >= SURFACE_ZOOM_ORBIT_THRESHOLD) {
      this.settings.cameraDistance = SURFACE_ZOOM_ORBIT_THRESHOLD;
      if (this.currentMode === 'capytorio' && allowAirUfoOrbit) {
        this.enterOrbitFromAirFlight(true);
        return;
      } else if (this.currentMode !== 'capytorio') {
        this.enterOrbitFromForestWalk(CAPYBARA_FOREST_LAUNCH_BASE_LOG + 0.55);
        return;
      }
    }
    const clampedSurf = THREE.MathUtils.clamp(
      nextDist,
      SURFACE_ANATOMY_ZOOM_MIN_DIST,
      SURFACE_ZOOM_ORBIT_THRESHOLD
    );
    if (dir === 1 && !allowAirUfoOrbit && this.heroCapyBuilt) {
      const heroScale = Math.max(0.5, this.heroCapy?.scale.y || 1.0);
      const curCamDistToHero = Math.hypot(
        this.camera.position.x - this.heroCapy.position.x,
        this.camera.position.y - (this.heroCapy.position.y + 0.78 * heroScale),
        this.camera.position.z - this.heroCapy.position.z
      );
      const ratio = curDist > 1e-4 ? clampedSurf / curDist : 1;
      const nextScaledDist = Math.min(
        (curCamDistToHero / heroScale) * ratio,
        (clampedSurf * this.getForestAutoEngageBaseRadius(heroScale)) / heroScale
      );
      if (nextScaledDist < ANATOMY_AUTO_ENGAGE_RADIUS_M) {
        this.engageAnatomyExplorerFromZoomIn(nextScaledDist);
        return;
      }
    }
    const surfPrec = clampedSurf < SURFACE_ZOOM_MIN_DIST ? 1000 : 100;
    this.settings.cameraDistance = Math.round(clampedSurf * surfPrec) / surfPrec;
  }

  private getForestAutoEngageBaseRadius(heroScale: number): number {
    if (this.currentMode === 'capytorio') {
      return Math.hypot(15.5, 11.5);
    }
    if (this.currentMode === 'sanctuary') {
      const lengthZoomFactor =
        1 + Math.min(0.78, Math.max(0, this.snakeSegmentCount - 1) * 0.035);
      return Math.hypot(11.5, 6.8) * lengthZoomFactor;
    }
    if (this.currentMode === 'spore') {
      return Math.hypot(11.0 + heroScale * 1.8, 7.5 + heroScale * 2.2);
    }
    return Math.hypot(10.2, 6.2);
  }

  /**
   * Restores tile inspection at `(gx, gz)` when hydrating a saved Capytorio Inspect drawer.
   */
  public inspectCapytorioTileAt(gx: number, gz: number): boolean {
    if (!this.capytorioEngine || !Number.isFinite(gx) || !Number.isFinite(gz)) return false;
    this.capytorioEngine.inspectTileAt(Math.round(gx), Math.round(gz));
    this.emitCapytorioSnapshot();
    return true;
  }

  /**
   * Boards the parked UFO and launches ONLY into local planetary air flight (never orbit)
   * so the player can fast-travel around the map and land anywhere on clear dry land.
   */
  public boardParkedUfoForAirFlight(): boolean {
    if (this.seamlessZoomActive || this.cosmicStage !== 'playing') return false;
    if (this.ufoFlightState.phase !== 'parked_on_ground') return false;
    if (this.currentMode !== this.ufoFlightState.site.id) return false;

    if (this.placementGhost.active) {
      this.cancelBuildingPlacementGhost(true);
    }
    this.exitAnatomyExplorer(true);
    if (this.yuzuGhostRunActive) {
      this.yuzuGhostRunActive = false;
      this.yuzuGhostRunElapsedSec = 0;
      this.yuzuGhostRecorder.stopRun();
    }

    const started = beginAirFlightBoarding(
      this.ufoFlightState,
      this.heroCapy.position.x,
      this.heroCapy.position.y,
      this.heroCapy.position.z,
      this.heroYaw,
      UFO_AIR_CRUISE_ALTITUDE_Y
    );
    if (!started) return false;

    this.moveInput.x = 0;
    this.moveInput.z = 0;
    this.isJumping = false;
    this.pointerTargetX = null;
    this.ufoAirFlightTargetX = null;
    this.ufoAirFlightTargetZ = null;
    this.ufoFlyingHomeActive = false;
    this.ufoCanEnterOrbitCached = false;
    this.heroVelocity.set(0, 0, 0);
    this.nearParkedUfoCached = false;
    if (this.currentMode === 'capytorio' && this.capytorioEngine) {
      this.capytorioEngine.clearInspection();
      this.capytorioEngine.hoveredGx = worldToCapytorioGridX(this.ufoFlightState.site.padX);
      this.capytorioEngine.hoveredGz = worldToCapytorioGridZ(this.ufoFlightState.site.padZ);
      this.emitCapytorioSnapshot();
    }
    this.ufoCinematicCamStartPos.copy(this.camera.position);
    AudioService.playJump();
    NativeBridge.haptic('tick');
    this.syncUfoDomDataset();
    this.emitTelemetry();
    return true;
  }

  private ensureUfoLandingReticleMesh(): THREE.Mesh {
    if (this.ufoLandingReticleMesh) {
      return this.ufoLandingReticleMesh;
    }
    this.ufoLandingReticleGeo = new THREE.RingGeometry(1.75, 2.24, 32);
    this.ufoLandingReticleGeo.rotateX(-Math.PI * 0.5);
    this.ufoLandingReticleMat = new THREE.MeshBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.8,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.ufoLandingReticleMesh = new THREE.Mesh(
      this.ufoLandingReticleGeo,
      this.ufoLandingReticleMat
    );
    this.ufoLandingReticleMesh.renderOrder = 8;
    this.ufoLandingReticleMesh.visible = false;
    this.scene.add(this.ufoLandingReticleMesh);
    return this.ufoLandingReticleMesh;
  }

  private hideUfoLandingReticle(): void {
    if (this.ufoLandingReticleMesh) {
      this.ufoLandingReticleMesh.visible = false;
    }
  }

  private isCapytorioPointBlockedByWaterOrSolid(
    wx: number,
    wz: number,
    clearanceRadius: number
  ): boolean {
    if (!this.capytorioEngine) return false;
    const gx = worldToCapytorioGridX(wx);
    const gz = worldToCapytorioGridZ(wz);
    const tileRadius = Math.max(1, Math.ceil(clearanceRadius / 2.5));
    for (let dx = -tileRadius; dx <= tileRadius; dx++) {
      for (let dz = -tileRadius; dz <= tileRadius; dz++) {
        const tx = gx + dx;
        const tz = gz + dz;
        if (dx * dx + dz * dz <= tileRadius * tileRadius + 1) {
          if (this.capytorioEngine.isTileWater(tx, tz)) {
            return true;
          }
        }
        const m = this.capytorioEngine.getMachineAt(tx, tz);
        if (!m || !isCapytorioMachineSolid(m.type, m.variantItemId)) continue;
        const fp = this.capytorioEngine.getMachineFootprint(m);
        computeCapytorioMachineWorldAabb(
          CAPYTORIO_WORLD_ORIGIN_X,
          CAPYTORIO_WORLD_ORIGIN_Z,
          m.gx,
          m.gz,
          fp.width,
          fp.height,
          this.buildingAabbScratch,
          0.02
        );
        if (
          resolveCircleAabbPush(
            wx,
            wz,
            clearanceRadius,
            this.buildingAabbScratch.minX,
            this.buildingAabbScratch.minZ,
            this.buildingAabbScratch.maxX,
            this.buildingAabbScratch.maxZ,
            this.collisionPushScratch
          )
        ) {
          return true;
        }
      }
    }
    return false;
  }

  private evaluateUfoLandingAt(wx: number, wz: number, isCapytorio: boolean) {
    const out = this.ufoLandingEvalScratch;
    const disembarkDist = 4.35;

    if (isCapytorio) {
      const distToHomePad = Math.hypot(
        wx - CAPYTORIO_WORLD_ORIGIN_X,
        wz - CAPYTORIO_WORLD_ORIGIN_Z
      );
      const onHomePad = distToHomePad <= UFO_CAPYTORIO_PAD_SNAP_RADIUS;
      const targetPadX = onHomePad ? CAPYTORIO_WORLD_ORIGIN_X : wx;
      const targetPadZ = onHomePad ? CAPYTORIO_WORLD_ORIGIN_Z : wz;
      const blocked = this.isCapytorioPointBlockedByWaterOrSolid(
        targetPadX,
        targetPadZ,
        UFO_HULL_COLLISION_RADIUS + 0.15
      );
      const terrainY =
        this.capytorioEngine?.sampleGroundHeightWorldLocal(
          targetPadX - CAPYTORIO_WORLD_ORIGIN_X,
          targetPadZ - CAPYTORIO_WORLD_ORIGIN_Z
        ) ?? 0;
      out.canLand = !blocked;
      out.padX = targetPadX;
      out.padSurfaceY = terrainY + (onHomePad ? UFO_CAPYTORIO_PAD_SURFACE_Y : 0.0);
      out.padZ = targetPadZ;
      out.disembarkGroundY = terrainY;
      // Pick first clear dry disembark spot around the saucer rim (prefer south/+Z first)
      out.disembarkX = targetPadX;
      out.disembarkZ = targetPadZ + disembarkDist;
      for (let i = 0; i < 8; i++) {
        const angle = (i * Math.PI) / 4;
        const candX = targetPadX + Math.sin(angle) * disembarkDist;
        const candZ = targetPadZ + Math.cos(angle) * disembarkDist;
        if (!this.isCapytorioPointBlockedByWaterOrSolid(candX, candZ, HERO_COLLISION_RADIUS + 0.2)) {
          out.disembarkX = candX;
          out.disembarkZ = candZ;
          break;
        }
      }
      return out;
    }

    // Sanctuary / unified island dry-land check
    if (this.homePool) {
      _cachedPoolSpec.x = this.homePool.centerX;
      _cachedPoolSpec.z = this.homePool.centerZ;
      _cachedPoolSpec.radius = this.homePool.basinRadius;
    }
    const groundY = sampleContiguousGroundY(
      wx,
      wz,
      this.homePool ? _cachedPoolSpec : null,
      this.physicsBridge?.getSeeSawTiltAngle() ?? 0
    );
    let canLand = groundY > OPEN_OCEAN_SURFACE_Y + 0.14;
    if (canLand && this.homePool) {
      const dPool = Math.hypot(wx - this.homePool.centerX, wz - this.homePool.centerZ);
      if (dPool < this.homePool.basinRadius + UFO_HULL_COLLISION_RADIUS + 0.6) {
        canLand = false;
      }
    }
    if (canLand) {
      for (let b = 0; b < this.stats.buildings.length; b++) {
        const bld = this.stats.buildings[b];
        if (Math.hypot(wx - bld.x, wz - bld.z) < 1.55 + UFO_HULL_COLLISION_RADIUS) {
          canLand = false;
          break;
        }
      }
    }
    if (canLand) {
      for (let t = 0; t < this.sanctuaryTrees.length; t++) {
        const tree = this.sanctuaryTrees[t];
        if (Math.hypot(wx - tree.x, wz - tree.z) < tree.trunkRadius + UFO_HULL_COLLISION_RADIUS) {
          canLand = false;
          break;
        }
      }
    }
    out.canLand = canLand;
    out.padX = wx;
    out.padSurfaceY = Math.max(0, groundY);
    out.padZ = wz;
    out.disembarkX = wx;
    out.disembarkZ = wz + disembarkDist;
    out.disembarkGroundY = out.padSurfaceY;
    for (let i = 0; i < 8; i++) {
      const angle = (i * Math.PI) / 4;
      const candX = wx + Math.sin(angle) * disembarkDist;
      const candZ = wz + Math.cos(angle) * disembarkDist;
      const candY = sampleContiguousGroundY(
        candX,
        candZ,
        this.homePool ? _cachedPoolSpec : null,
        this.physicsBridge?.getSeeSawTiltAngle() ?? 0
      );
      if (candY > OPEN_OCEAN_SURFACE_Y + 0.14) {
        out.disembarkX = candX;
        out.disembarkZ = candZ;
        out.disembarkGroundY = Math.max(0, candY);
        break;
      }
    }
    return out;
  }

  public landAirFlightUfo(): boolean {
    if (this.ufoFlightState.phase !== 'air_flight') return false;
    const isCapytorio = this.ufoFlightState.site.id === 'capytorio';
    if (isCapytorio) {
      const liveEval = this.evaluateUfoLandingAt(
        this.ufoFlightState.airPosX,
        this.ufoFlightState.airPosZ,
        true
      );
      const liveUfoRelY = Math.max(6.0, this.ufoFlightState.airPosY - liveEval.padSurfaceY);
      const livePose = computeCameraPoseForUfoAltitude(
        liveUfoRelY,
        CAPYTORIO_OBLIQUE_PITCH_RAD,
        this.ufoLiveCamPoseScratch
      );
      if (!isUfoCloseEnoughToLand(livePose.altitudeRadius)) {
        AudioService.playSplash();
        this.callbacks.onModeNotification?.(
          'Zoom closer to the ground to land the UFO!'
        );
        return false;
      }
    }
    const evalRes = this.evaluateUfoLandingAt(
      this.ufoFlightState.airPosX,
      this.ufoFlightState.airPosZ,
      isCapytorio
    );
    if (!evalRes.canLand) {
      AudioService.playSplash();
      this.callbacks.onModeNotification?.(
        'Cannot land over water or buildings — fly to clear dry ground!'
      );
      return false;
    }

    const started = beginAirFlightTouchdown(
      this.ufoFlightState,
      evalRes.padX,
      evalRes.padSurfaceY,
      evalRes.padZ,
      evalRes.disembarkX,
      evalRes.disembarkGroundY,
      evalRes.disembarkZ
    );
    if (!started) return false;

    this.hideUfoLandingReticle();
    if (isCapytorio && this.capytorioObliqueZoomDist > 2.2) {
      this.capytorioObliqueZoomDist = 2.2;
    }
    this.ufoAirFlightTargetX = null;
    this.ufoAirFlightTargetZ = null;
    this.ufoFlyingHomeActive = false;
    this.capytorioAutoLandAirDiveActive = false;
    this.capytorioAutoLandAirDiveElapsedSec = 0;
    this.ufoCanEnterOrbitCached = false;
    this.ufoAltitudeMetersCached = 0;
    this.ufoLastPublishedAltLabel = '';
    this.moveInput.x = 0;
    this.moveInput.z = 0;
    this.isJumping = false;
    this.ufoCinematicCamStartPos.copy(this.camera.position);
    AudioService.playUfoTouchdown();
    NativeBridge.haptic('tick');
    this.syncUfoDomDataset();
    this.emitTelemetry();
    return true;
  }

  private tickUfoAirFlight(dt: number): void {
    const state = this.ufoFlightState;
    const isCapytorio = state.site.id === 'capytorio';
    const elapsedSec = this.worldEnv?.elapsedSeconds ?? performance.now() * 0.001;
    let ufoTelemetryDirty = false;

    // Automatic landing zoom-in dive triggered by "Land in Capytorio" / "Land on <Planet>":
    // uses the exact same smooth low-orbit zoom-in curve and cloud-free globe renderer down to
    // the Landing Pad, then triggers physical UFO touchdown and disembark automatically.
    if (isCapytorio && this.capytorioAutoLandAirDiveActive) {
      if (this.capytorioLandingPadDeployPending) {
        this.capytorioRenderer?.setLandingPadDeployProgress(0.0);
      }
      const manualOverride =
        !this.capytorioLandingPadDeployPending &&
        (Math.hypot(this.moveInput.x, this.moveInput.z) > 0.04 || this.continuousZoomHoldDir === -1);
      if (manualOverride) {
        this.capytorioAutoLandAirDiveActive = false;
        this.capytorioAutoLandAirDiveElapsedSec = 0;
      } else {
        this.capytorioAirDescentCoastLogVel = 0;
        this.capytorioAutoLandAirDiveElapsedSec += dt;
        const diveRate = computeContinuousSurfaceZoomRate(
          1,
          this.capytorioAutoLandAirDiveElapsedSec,
          this.capytorioObliqueZoomDist
        );
        this.capytorioObliqueZoomDist = Math.max(
          CAPYTORIO_ZOOM_MIN_DIST,
          this.capytorioObliqueZoomDist * Math.exp(diveRate * dt)
        );
        const liveEvalNow = this.evaluateUfoLandingAt(state.airPosX, state.airPosZ, true);
        const liveRelYNow = Math.max(6.0, state.airPosY - liveEvalNow.padSurfaceY);
        if (this.capytorioObliqueZoomDist <= 1.05 && liveRelYNow <= 26.0) {
          this.capytorioAutoLandAirDiveActive = false;
          this.capytorioAutoLandAirDiveElapsedSec = 0;
          this.capytorioObliqueZoomDist = 1.0;
          this.landAirFlightUfo();
          return;
        }
      }
    }

    // Apply gentle damped atmospheric entry momentum after crossing inward from orbit,
    // cushioned smoothly by supersonic aerodynamic heat resistance during peak heating.
    if (isCapytorio && !this.capytorioAutoLandAirDiveActive && Math.abs(this.capytorioAirDescentCoastLogVel) > 0.015) {
      if (Math.hypot(this.moveInput.x, this.moveInput.z) > 0.04) {
        this.capytorioAirDescentCoastLogVel = 0;
      } else {
        const resist =
          this.capytorioAirDescentCoastLogVel < 0
            ? this.orbitalNavState.descentResistanceScale
            : 1.0;
        const nextCoastDist =
          this.capytorioObliqueZoomDist *
          Math.pow(10, this.capytorioAirDescentCoastLogVel * resist * dt);
        this.capytorioObliqueZoomDist = Math.max(
          1.0,
          Math.min(CAPYTORIO_ORBIT_HANDOFF_DIST * 0.97, nextCoastDist)
        );
        this.capytorioAirDescentCoastLogVel *= Math.exp(-(2.2 + (1.0 - resist) * 1.8) * dt);
        if (this.capytorioObliqueZoomDist <= 1.05 || Math.abs(this.capytorioAirDescentCoastLogVel) <= 0.015) {
          this.capytorioAirDescentCoastLogVel = 0;
        }
      }
    }

    // 1. Compute target hover altitude from zoom level AND live flight speed from the UFO's
    // actual live altitude so speed, terrain LOD, and camera strictly track the UFO with zero jumps.
    const targetObliquePose = isCapytorio
      ? evaluateCapytorioAltitudePose(this.capytorioObliqueZoomDist)
      : null;
    const camDistScale = this.settings.cameraDistance || 1.0;
    const targetAirCamPose =
      isCapytorio && targetObliquePose
        ? computeAirFlightCameraPose(
            targetObliquePose.altitudeRadius,
            CAPYTORIO_OBLIQUE_PITCH_RAD,
            this.ufoAirCamPoseScratch,
            state.airCruiseAltitudeY
          )
        : null;

    const preEval = this.evaluateUfoLandingAt(state.airPosX, state.airPosZ, isCapytorio);
    const preLiveUfoRelY = Math.max(6.0, state.airPosY - preEval.padSurfaceY);
    const preLivePose = isCapytorio
      ? computeCameraPoseForUfoAltitude(
          preLiveUfoRelY,
          CAPYTORIO_OBLIQUE_PITCH_RAD,
          this.ufoLiveCamPoseScratch
        )
      : null;
    const maxSpeed = isCapytorio
      ? computeAirFlightSpeedForAltitude(preLivePose?.altitudeRadius ?? 55, false)
      : 38;

    // 2. Determine planar flight steering (manual WASD/joystick overrides click-to-fly autopilot)
    let inputX = 0;
    let inputZ = 0;
    const manualMag = Math.hypot(this.moveInput.x, this.moveInput.z);
    if (manualMag > 0.04) {
      this.ufoAirFlightTargetX = null;
      this.ufoAirFlightTargetZ = null;
      if (this.ufoFlyingHomeActive) {
        this.ufoFlyingHomeActive = false;
        ufoTelemetryDirty = true;
      }
      if (isCapytorio && this.getCapytorioCameraMode() === 'oblique') {
        inputX = this.moveInput.x;
        inputZ = this.moveInput.z;
      } else {
        const yaw = this.surfaceCamYaw;
        const fwdX = Math.sin(yaw);
        const fwdZ = Math.cos(yaw);
        const rightX = -Math.cos(yaw);
        const rightZ = Math.sin(yaw);
        inputX = rightX * this.moveInput.x - fwdX * this.moveInput.z;
        inputZ = rightZ * this.moveInput.x - fwdZ * this.moveInput.z;
      }
    } else if (this.ufoAirFlightTargetX !== null && this.ufoAirFlightTargetZ !== null) {
      const dx = this.ufoAirFlightTargetX - state.airPosX;
      const dz = this.ufoAirFlightTargetZ - state.airPosZ;
      const dist = Math.hypot(dx, dz);
      const arriveDist = Math.max(1.2, Math.min(36.0, maxSpeed * 0.015));
      if (dist <= arriveDist) {
        state.airPosX = this.ufoAirFlightTargetX;
        state.airPosZ = this.ufoAirFlightTargetZ;
        state.airVelX = 0;
        state.airVelZ = 0;
        this.ufoAirFlightTargetX = null;
        this.ufoAirFlightTargetZ = null;
        if (this.ufoFlyingHomeActive) {
          this.ufoFlyingHomeActive = false;
          ufoTelemetryDirty = true;
          this.callbacks.onModeNotification?.(
            isCapytorio ? 'Arrived at Landing Pad (0, 0).' : 'Arrived at Home Pad.'
          );
        }
      } else {
        const decelDist = Math.max(14.0, maxSpeed * 0.45);
        const throttle = Math.min(1, dist / decelDist);
        inputX = (dx / dist) * throttle;
        inputZ = (dz / dist) * throttle;
      }
    }

    const targetAirWorldY =
      preEval.padSurfaceY +
      (targetAirCamPose
        ? targetAirCamPose.ufoTargetRelY
        : computeAirFlightAltitudeForCamera(28.0 * camDistScale, state.airCruiseAltitudeY));

    const sample = stepAirFlightKinematics(
      state,
      inputX,
      inputZ,
      maxSpeed,
      dt,
      this.ufoFlightSample,
      targetAirWorldY
    );

    if (!isCapytorio) {
      // Keep Sanctuary UFO within archipelago bounds
      const maxSanctuaryR = FOREST_UNIFIED_ISLAND_BEACH_OUTER_RADIUS + 42;
      const dxC = state.airPosX - FOREST_UNIFIED_ISLAND_CENTER_X;
      const dzC = state.airPosZ - FOREST_UNIFIED_ISLAND_CENTER_Z;
      const dC = Math.hypot(dxC, dzC);
      if (dC > maxSanctuaryR) {
        state.airPosX = FOREST_UNIFIED_ISLAND_CENTER_X + (dxC / dC) * maxSanctuaryR;
        state.airPosZ = FOREST_UNIFIED_ISLAND_CENTER_Z + (dzC / dC) * maxSanctuaryR;
        sample.vesselX = state.airPosX;
        sample.vesselZ = state.airPosZ;
      }
    }

    // 3. Derive live camera pose directly from the UFO's actual post-step altitude so the camera
    // ALWAYS follows the UFO with zero height-jump lag and zero off-screen drift.
    const evalRes = this.evaluateUfoLandingAt(state.airPosX, state.airPosZ, isCapytorio);
    const liveUfoRelY = Math.max(0, state.airPosY - evalRes.padSurfaceY);
    const liveCamPose = isCapytorio
      ? computeCameraPoseForUfoAltitude(
          Math.max(6.0, liveUfoRelY),
          CAPYTORIO_OBLIQUE_PITCH_RAD,
          this.ufoLiveCamPoseScratch
        )
      : null;

    if (liveCamPose) {
      this.ufoLiveAltPoseScratch.altitudeRadius = liveCamPose.altitudeRadius;
      this.ufoLiveAltPoseScratch.distScale =
        liveCamPose.altitudeRadius / CAPYTORIO_OBLIQUE_BASE_RADIUS_M;
      this.ufoLiveAltPoseScratch.logAlt = Math.log10(Math.max(1.0, liveCamPose.altitudeRadius));
      this.ufoLiveAltPoseScratch.pitchRad = liveCamPose.pitchRad;
      this.ufoLiveAltPoseScratch.dy = liveCamPose.camDy;
      this.ufoLiveAltPoseScratch.dz = liveCamPose.camDz;
    }

    const liveAltRadius = liveCamPose?.altitudeRadius ?? 28 * camDistScale;
    const isLowEnoughToLand = !isCapytorio || isUfoCloseEnoughToLand(liveAltRadius);
    const canLandNow = evalRes.canLand && isLowEnoughToLand;
    const canEnterOrbitNow = isCapytorio ? isUfoHighEnoughForOrbit(liveAltRadius) : true;

    this.ufoAltitudeMetersCached = liveUfoRelY;
    this.ufoAltitudeTelemetryAccum += dt;
    const nextAltLabel = formatUfoAltitudeMeters(liveUfoRelY);
    if (nextAltLabel !== this.ufoLastPublishedAltLabel && this.ufoAltitudeTelemetryAccum >= 0.08) {
      this.ufoLastPublishedAltLabel = nextAltLabel;
      this.ufoAltitudeTelemetryAccum = 0;
      ufoTelemetryDirty = true;
    }

    state.canLandAtCurrentSpot = canLandNow;
    if (
      canLandNow !== this.ufoCanLandHereCached ||
      canEnterOrbitNow !== this.ufoCanEnterOrbitCached ||
      ufoTelemetryDirty
    ) {
      this.ufoCanLandHereCached = canLandNow;
      this.ufoCanEnterOrbitCached = canEnterOrbitNow;
      this.ufoLastPublishedAltLabel = nextAltLabel;
      this.syncUfoDomDataset();
      this.emitTelemetry();
    }
    const reticle = this.ensureUfoLandingReticleMesh();
    reticle.visible = isLowEnoughToLand;
    if (isLowEnoughToLand) {
      reticle.position.set(evalRes.padX, evalRes.padSurfaceY + 0.16, evalRes.padZ);
      const pulse = 1.0 + Math.sin(elapsedSec * 5.0) * 0.045;
      const reticleScale = Math.max(1.0, Math.min(18.0, liveAltRadius * 0.03)) * pulse;
      reticle.scale.setScalar(reticleScale);
      if (this.ufoLandingReticleMat) {
        this.ufoLandingReticleMat.color.setHex(evalRes.canLand ? 0x34d399 : 0xfb7185);
      }
    }

    // 4. Step supersonic atmospheric re-entry heating & sync UFO 3D vessel mesh
    const airVertSpeedMps =
      dt > 0.002
        ? THREE.MathUtils.clamp((liveUfoRelY - this.prevAirFlightAltMeters) / dt, -25_000, 25_000)
        : 0;
    this.prevAirFlightAltMeters = liveUfoRelY;
    if (isCapytorio) {
      const pIn = this.orbitalPhysicsInputScratch;
      pIn.logScaleMeters = Math.log10(Math.max(10, liveAltRadius));
      pIn.altitudeMeters = liveUfoRelY;
      pIn.verticalSpeedMps = airVertSpeedMps;
      pIn.steerX = inputX;
      pIn.steerZ = inputZ;
      pIn.isOrbitalAscent = false;
      pIn.isAutoLanding = false;
      pIn.isPlanetaryOrbit = false;
      pIn.isCapytorioContext = true;
      pIn.isHemisphereSlewing = false;
      pIn.idleLookMs = 0;
      pIn.atmospherePressureHpa = getCapytorioPlanetOrbitSpec(
        this.activeCapytorioPlanetId
      ).pressureHpa;
      stepOrbitalAndReentryPhysics(this.orbitalNavState, pIn, dt);
      AudioService.updateReentryAudio(
        this.orbitalNavState.reentryHeat01,
        this.orbitalNavState.machNumber,
        true
      );
    } else {
      resetOrbitalNavigationState(this.orbitalNavState);
      AudioService.updateReentryAudio(0, 0, false);
    }

    if (this.chronoVessel) {
      this.chronoVessel.setMode('chase_pod');
      this.chronoVessel.root.visible = true;
      this.chronoVessel.root.matrixWorldAutoUpdate = true;
      this.chronoVessel.root.position.set(sample.vesselX, sample.vesselY, sample.vesselZ);
      this.chronoVessel.root.scale.setScalar(sample.vesselScale);
      _vesselEuler.set(sample.vesselPitch, sample.vesselYaw, sample.vesselRoll);
      this.chronoVessel.root.quaternion.setFromEuler(_vesselEuler);
      this.chronoVessel.setPilotVisible(true);
      this.chronoVessel.setLandingGear(0);
      this.chronoVessel.setGroundedState(false, sample.thrusterPower);
      this.chronoVessel.setReentryHeat(
        this.orbitalNavState.reentryHeat01,
        this.orbitalNavState.machNumber,
        this.orbitalNavState.buffet01
      );
      this.chronoVessel.update(dt, 0, 0, 0);
      this.dockedChronoVesselVisible = true;
    }
    this.heroCapy.visible = false;
    this.heroCapy.matrixWorldAutoUpdate = false;
    const originX = isCapytorio ? CAPYTORIO_WORLD_ORIGIN_X : 0;
    const originZ = isCapytorio ? CAPYTORIO_WORLD_ORIGIN_Z : 0;
    this.heroLocalPos.set(state.airPosX - originX, evalRes.padSurfaceY, state.airPosZ - originZ);
    this.heroCapy.position.set(state.airPosX, evalRes.padSurfaceY, state.airPosZ);

    // 5. Camera strictly follows live UFO coordinates & altitude + live terrain/factory streaming
    if (isCapytorio && liveCamPose) {
      this.surfaceCamYaw = Math.PI;
      this.surfaceCamPitch = liveCamPose.pitchRad;
      // Direct lock to the already-smoothed UFO kinematics eliminates both vertical height-jump
      // lag and high-speed horizontal drift that could push the UFO off the top of the screen.
      this.camera.position.set(
        state.airPosX,
        evalRes.padSurfaceY + liveCamPose.camHeightAboveGround,
        state.airPosZ + liveCamPose.camDz
      );
      _lookTarget.set(
        state.airPosX,
        evalRes.padSurfaceY,
        state.airPosZ + liveCamPose.lookTargetOffsetZ
      );
      this.camera.lookAt(_lookTarget);
      const orbitFocalBlend = smoothstep01(5.2, 6.2, this.ufoLiveAltPoseScratch.logAlt);
      const planetFocalZ = state.airPosZ + liveCamPose.lookTargetOffsetZ * orbitFocalBlend;
      this.syncCapytorioHighAltitudePlanetSurface(
        dt,
        state.airPosX,
        0,
        planetFocalZ,
        this.ufoLiveAltPoseScratch
      );
      if (this.capytorioEngine) {
        const ufoGx = worldToCapytorioGridX(state.airPosX);
        const ufoGz = worldToCapytorioGridZ(state.airPosZ);
        let ufoTileChanged = false;
        if (
          ufoGx !== this.capytorioEngine.hoveredGx ||
          ufoGz !== this.capytorioEngine.hoveredGz
        ) {
          this.capytorioEngine.hoveredGx = ufoGx;
          this.capytorioEngine.hoveredGz = ufoGz;
          ufoTileChanged = true;
        }
        if (this.capytorioEngine.inspectedTile !== null) {
          this.capytorioEngine.clearInspection();
          ufoTileChanged = true;
        }
        this.syncCapytorioConfigMultipliers();
        if (!this.capytorioSimPaused) {
          if (this.capytorioUniverse) {
            this.capytorioUniverse.stepFixedUps(dt, 1, this.capytorioStepCallbacks);
          } else {
            this.capytorioEngine.step(dt, this.capytorioStepCallbacks);
          }
          this.noteCapytorioSimulationStepped(dt);
          this.advanceCapytorioSimRenderTime(dt);
        }
        const ufoViewportH =
          typeof window !== 'undefined' &&
          Number.isFinite(window.innerHeight) &&
          window.innerHeight > 0
            ? window.innerHeight
            : 1080;
        const ufoViewportAspect =
          Number.isFinite(this.camera.aspect) && this.camera.aspect > 0
            ? this.camera.aspect
            : typeof window !== 'undefined' &&
                Number.isFinite(window.innerWidth) &&
                window.innerWidth > 0
              ? window.innerWidth / ufoViewportH
              : 16 / 9;
        this.ensureCapytorioRenderer()?.sync(
          this.capytorioEngine,
          state.airPosX,
          state.airPosZ,
          this.capytorioSimPaused ? 0 : dt,
          this.capytorioSimRenderTimeSec,
          true,
          liveAltRadius,
          this.camera.quaternion,
          this.camera.fov,
          ufoViewportH,
          ufoViewportAspect,
          this.camera
        );
        this.capytorioUiAccum += dt;
        if (this.capytorioUiAccum >= (ufoTileChanged ? 0.06 : 0.15)) {
          this.capytorioUiAccum = 0;
          this.emitCapytorioSnapshot();
        }
      }
    } else {
      this.camera.position.set(
        state.airPosX,
        evalRes.padSurfaceY + Math.max(28.0 * camDistScale, liveUfoRelY + 20.0),
        state.airPosZ + 22.0 * camDistScale
      );
      _lookTarget.set(state.airPosX, evalRes.padSurfaceY + liveUfoRelY * 0.45, state.airPosZ);
      this.camera.lookAt(_lookTarget);
    }

    if (this.lastPublishedUfoPhase !== 'air_flight') {
      this.lastPublishedUfoPhase = 'air_flight';
      this.syncUfoDomDataset();
      this.emitTelemetry();
    }
  }

  public boardParkedUfoAndLaunch(
    targetLogMeters: number = UFO_ORBIT_TARGET_LOG_METERS
  ): boolean {
    if (this.seamlessZoomActive || this.cosmicStage !== 'playing') return false;
    if (this.ufoFlightState.phase !== 'parked_on_ground') return false;
    if (this.currentMode !== this.ufoFlightState.site.id) return false;
    this.capytorioAutoLandAirDiveActive = false;
    this.capytorioAutoLandAirDiveElapsedSec = 0;
    this.capytorioWalkHomeFastDiveHeld = false;

    if (this.placementGhost.active) {
      this.cancelBuildingPlacementGhost(true);
    }
    this.exitAnatomyExplorer(true);
    if (this.yuzuGhostRunActive) {
      this.yuzuGhostRunActive = false;
      this.yuzuGhostRunElapsedSec = 0;
      this.yuzuGhostRecorder.stopRun();
    }

    const clampedTarget = THREE.MathUtils.clamp(
      targetLogMeters,
      MIN_UNIVERSE_LOG_METERS,
      MAX_UNIVERSE_LOG_METERS
    );
    const started = beginBoardingSequence(
      this.ufoFlightState,
      this.heroCapy.position.x,
      this.heroCapy.position.y,
      this.heroCapy.position.z,
      this.heroYaw,
      clampedTarget
    );
    if (!started) return false;

    if (this.currentMode === 'capytorio') {
      this.flushCapytorioAutosave();
      AudioService.updateCapytorioAmbient(0, 0, false);
      AudioService.updateCapytorioBioBeeHum(0, false, false);
    }

    this.moveInput.x = 0;
    this.moveInput.z = 0;
    this.isJumping = false;
    this.pointerTargetX = null;
    this.heroVelocity.set(0, 0, 0);
    this.nearParkedUfoCached = false;
    this.ufoCinematicCamStartPos.copy(this.camera.position);
    AudioService.playJump();
    NativeBridge.haptic('tick');
    this.syncUfoDomDataset();
    this.emitTelemetry();
    this.callbacks.onUniverseScaleChange?.(this.getUniverseScaleTelemetry());
    return true;
  }

  public isCapytorioOrbitalFlightActive(): boolean {
    if (!this.seamlessZoomActive) return false;
    if (this.autoLandAtForestPending) {
      return this.autoLandTargetMode === 'capytorio';
    }
    if (this.interplanetaryFlight.active) {
      return this.interplanetaryFlight.toPlanet !== 'earth';
    }
    if (this.activeOrbitalPlanetId === 'earth') {
      return false;
    }
    return (
      this.lastLaunchSourceMode === 'capytorio' ||
      isCapytorioPlanetId(this.activeOrbitalPlanetId)
    );
  }

  public isPlanetaryUfoOrbitActive(): boolean {
    if (!this.seamlessZoomActive) return false;
    return (
      this.launchedFromSurfaceOrbit ||
      this.isCapytorioOrbitalFlightActive() ||
      this.interplanetaryFlight.active ||
      (this.autoLandAtForestPending && this.autoLandTargetMode === 'sanctuary')
    );
  }

  public getActiveOrbitalPlanetId(): OrbitalPlanetId {
    return this.activeOrbitalPlanetId;
  }

  public getActiveCapytorioPlanetId(): CapytorioPlanetId {
    return this.activeCapytorioPlanetId;
  }

  public getCurrentPlanetHemisphere(): PlanetHemisphereId {
    if (this.autoLandAtForestPending) {
      return this.autoLandTargetMode === 'sanctuary' ? 'forest' : 'capytorio';
    }
    return this.activeOrbitalPlanetId === 'earth' ? 'forest' : 'capytorio';
  }

  /**
   * Switches the active Capytorio planetary surface (terrain kernel, multi-surface simulation,
   * orbital globe textures, Rayleigh atmosphere & clouds) to any of the 5 Space Age planets.
   */
  public applyActiveCapytorioPlanetSurface(planetId: CapytorioPlanetId): void {
    const safePlanet: CapytorioPlanetId = isCapytorioPlanetId(planetId) ? planetId : 'capys_world';
    this.activeCapytorioPlanetId = safePlanet;
    this.activeOrbitalPlanetId = safePlanet;
    this.lastSyncedCapysWorldPlanetRev = -1;
    this.seamlessUniverse?.setFocusedOrbitalPlanet(safePlanet);
    if (this.capytorioController) {
      this.pendingCapytorioPlanetSurface = null;
      this.capytorioController.switchCapytorioPlanetSurface(safePlanet);
    } else {
      this.pendingCapytorioPlanetSurface = safePlanet;
      void this.ensureCapytorioLoaded().then(() => {
        if (!this.disposed && this.activeCapytorioPlanetId === safePlanet) {
          this.syncCapytorioOrbitalPyramidToGlobe(
            CAPYTORIO_WORLD_ORIGIN_X + this.heroLocalPos.x,
            CAPYTORIO_WORLD_ORIGIN_Z + this.heroLocalPos.z
          );
        }
      });
    }
    this.callbacks.onUniverseScaleChange?.(this.getUniverseScaleTelemetry());
  }

  /**
   * Launches the UFO (if on the ground) and flies a smooth 3-phase interplanetary transfer arc
   * across the CapySol solar system into stable orbital capture around any of the 6 landable
   * planets (`earth` for Forest Games, or `capys_world`, `lava_world`, `swamp_world`, `zappy_world`, `penguin_world` for Capytorio).
   *
   * Note: Flying to Earth in orbit NEVER loads Forest Games until the player explicitly lands on Earth.
   */
  public flyToOrbitalPlanet(
    targetPlanetId: OrbitalPlanetId,
    options?: { autoLand?: boolean }
  ): void {
    if (this.disposed) return;
    const target: OrbitalPlanetId = isOrbitalPlanetId(targetPlanetId)
      ? targetPlanetId
      : 'capys_world';
    const isEarthTarget = target === 'earth';
    const autoLand = options?.autoLand === true;
    const spec = getOrbitalPlanetOrbitSpec(target);

    if (!isEarthTarget) {
      // Ensure Capytorio runtime + terrain worker are warm so Space Age globes stream live
      void this.ensureCapytorioLoaded().then(() => {
        if (!this.disposed && this.capytorioRenderer) {
          this.capytorioRenderer.planetarySurfaceLayer.requestPlanetMapForPlanet(
            target,
            true,
            false
          );
        }
      });
    }

    if (!this.seamlessZoomActive) {
      if (this.capytorioController?.isRemoteViewActive()) {
        this.capytorioController.exitRemoteView();
      }
      const launchSource: 'sanctuary' | 'capytorio' =
        this.currentMode === 'capytorio' ? 'capytorio' : 'sanctuary';
      this.launchIntoCosmos(UFO_ORBIT_TARGET_LOG_METERS, launchSource);
    }

    this.autoLandAtForestPending = false;
    this.surfaceCameraOrbitReturnMode = null;
    this.autoZoomDirection = 0;
    this.cruiseVelocityLogPerSec = 0;
    this.targetCruiseVelocityLogPerSec = 0;
    this.launchedFromSurfaceOrbit = true;
    this.lastLaunchSourceMode = isEarthTarget ? 'sanctuary' : 'capytorio';
    this.orbitalHemisphereSlewTargetYaw = null;
    this.orbitalAscentFromSurfaceActive = false;

    // Already orbiting the target planet: settle neatly into orbital view (or land immediately)
    if (target === this.activeOrbitalPlanetId && !this.interplanetaryFlight.active) {
      this.interplanetaryAutoLandOnArrival = false;
      this.seamlessUniverse.setInterplanetarySolarFocus(target, target, 1.0, false);
      this.seamlessUniverse.setFocusedOrbitalPlanet(target);
      if (!isEarthTarget) {
        this.capytorioRenderer?.planetarySurfaceLayer.requestPlanetMapForPlanet(target, true, false);
      }
      if (autoLand) {
        if (isEarthTarget) {
          this.engageForestLanding({ rapidFromUniverse: false });
        } else {
          this.engageCapytorioLanding({ rapidFromUniverse: false, planetId: target });
        }
        return;
      }
      this.targetLogScaleMeters = INTERPLANETARY_ARRIVAL_ORBIT_LOG;
      AudioService.playUiClick('select');
      this.callbacks.onModeNotification?.(
        isEarthTarget
          ? `Orbiting Earth · Forest Games Home World (${spec.gravityMps2} m/s²)`
          : `Orbiting ${spec.name} · ${spec.gravityMps2} m/s² · ${spec.solarPowerPct}% solar`
      );
      this.callbacks.onUniverseScaleChange?.(this.getUniverseScaleTelemetry());
      return;
    }

    // Begin smooth interplanetary departure -> heliocentric cruise -> orbital capture
    const fromPlanet = this.activeOrbitalPlanetId;
    this.interplanetaryAutoLandOnArrival = autoLand;
    this.lastPublishedInterplanetaryPct = -1;
    startInterplanetaryTransfer(
      this.interplanetaryFlight,
      fromPlanet,
      target,
      this.currentLogScaleMeters,
      INTERPLANETARY_ARRIVAL_ORBIT_LOG
    );
    this.seamlessUniverse.setInterplanetarySolarFocus(fromPlanet, target, 0.0, true);
    if (!isEarthTarget) {
      this.capytorioRenderer?.planetarySurfaceLayer.requestPlanetMapForPlanet(target, true, false);
    }
    AudioService.playCosmicWarp(1.32);
    this.callbacks.onModeNotification?.(
      `Transfer burn: ${getOrbitalPlanetOrbitSpec(fromPlanet).name} -> ${spec.name} (${spec.semiMajorAu.toFixed(2)} AU)`
    );
    this.callbacks.onUniverseScaleChange?.(this.getUniverseScaleTelemetry());
  }

  /**
   * Launches the UFO (if on the ground) and flies a smooth 3-phase interplanetary transfer arc
   * across the CapySol solar system into stable orbital capture around any of the 5 Space Age
   * planets (`capys_world`, `lava_world`, `swamp_world`, `zappy_world`, `penguin_world`).
   */
  public flyToCapytorioPlanet(
    targetPlanetId: CapytorioPlanetId,
    options?: { autoLand?: boolean }
  ): void {
    const safeTarget: CapytorioPlanetId = isCapytorioPlanetId(targetPlanetId)
      ? targetPlanetId
      : 'capys_world';
    this.flyToOrbitalPlanet(safeTarget, options);
  }

  public getActiveTopLevelGame(): TopLevelGameMode {
    return resolveTopLevelGameMode(
      this.seamlessZoomActive,
      this.currentMode,
      this.isCapytorioOrbitalFlightActive()
    );
  }

  private cancelIdleCapytorioAutosave(): void {
    if (this.capytorioIdleSaveCancel) {
      this.capytorioIdleSaveCancel();
      this.capytorioIdleSaveCancel = null;
    }
  }

  private noteCapytorioSimulationStepped(dt: number): void {
    if (!this.capytorioEngine) return;
    const bgCheckpointVer = this.capytorioUniverse?.getBackgroundCheckpointVersion() ?? 0;
    const bgAdvanced = bgCheckpointVer !== this.lastSeenBgCheckpointVersion;
    if (bgAdvanced) {
      this.lastSeenBgCheckpointVersion = bgCheckpointVer;
    }
    if (
      bgAdvanced ||
      this.capytorioEngine.machines.size > 0 ||
      this.capytorioEngine.craftingQueue.length > 0
    ) {
      this.capytorioSimDirty = true;
      this.capytorioSimSaveTimer += dt;
    }
  }

  private serializeCapytorioUniverse(): CapytorioSerializedState {
    if (this.capytorioUniverse) {
      const ctrl = this.capytorioController;
      return this.capytorioUniverse.serializeUniverse(
        ctrl
          ? {
              physicalSurfaceId: ctrl.getPhysicalSurfaceId(),
              viewedSurfaceId: ctrl.getViewedSurfaceId(),
              remoteViewActive: ctrl.isRemoteViewActive(),
            }
          : undefined
      );
    }
    return this.capytorioEngine!.serialize();
  }

  private scheduleIdleCapytorioAutosave(): void {
    if (
      this.disposed ||
      this.simLabSandboxActive ||
      !this.capytorioEngine ||
      (!this.capytorioAutoSaveDirty && !this.capytorioSimDirty) ||
      ProgressionService.isAutosavePaused()
    ) {
      return;
    }
    if (this.capytorioIdleSaveCancel) {
      return;
    }
    const runSave = () => {
      this.capytorioIdleSaveCancel = null;
      if (
        this.disposed ||
        this.simLabSandboxActive ||
        !this.capytorioEngine ||
        (!this.capytorioAutoSaveDirty && !this.capytorioSimDirty) ||
        ProgressionService.isAutosavePaused()
      ) {
        return;
      }
      this.capytorioAutoSaveDirty = false;
      this.capytorioAutoSaveTimer = 0;
      this.capytorioSimDirty = false;
      this.capytorioSimSaveTimer = 0;
      const serialized = this.serializeCapytorioUniverse();
      this.callbacks.onCapytorioFactorySaved?.(serialized, false);
    };
    const win = typeof window !== 'undefined' ? window : null;
    const reqIdle =
      win &&
      typeof (
        win as unknown as {
          requestIdleCallback?: (cb: () => void, opts?: { timeout?: number }) => number;
        }
      ).requestIdleCallback === 'function'
        ? (
            win as unknown as {
              requestIdleCallback: (cb: () => void, opts?: { timeout?: number }) => number;
              cancelIdleCallback?: (id: number) => void;
            }
          )
        : null;
    if (reqIdle) {
      const idleId = reqIdle.requestIdleCallback(runSave, { timeout: 2000 });
      this.capytorioIdleSaveCancel = () => reqIdle.cancelIdleCallback?.(idleId);
    } else if (win) {
      const timeoutId = win.setTimeout(runSave, 0);
      this.capytorioIdleSaveCancel = () => win.clearTimeout(timeoutId);
    } else {
      runSave();
    }
  }

  public flushCapytorioAutosave(): boolean {
    this.cancelIdleCapytorioAutosave();
    if (
      this.simLabSandboxActive ||
      !this.capytorioEngine ||
      (!this.capytorioAutoSaveDirty && !this.capytorioSimDirty) ||
      ProgressionService.isAutosavePaused()
    ) {
      return false;
    }
    this.capytorioAutoSaveDirty = false;
    this.capytorioAutoSaveTimer = 0;
    this.capytorioSimDirty = false;
    this.capytorioSimSaveTimer = 0;
    const serialized = this.serializeCapytorioUniverse();
    this.callbacks.onCapytorioFactorySaved?.(serialized, true);
    return true;
  }

  public serializeCapytorioStateIfLoaded(): PlayerStats['capytorioFactory'] {
    if (this.simLabSandboxActive) {
      return this.simLabStash?.savedPlayerFactory;
    }
    if (!this.capytorioEngine) return undefined;
    return this.serializeCapytorioUniverse();
  }

  public clearCapytorioDirtyFlag(): void {
    this.cancelIdleCapytorioAutosave();
    this.capytorioAutoSaveDirty = false;
    this.capytorioAutoSaveTimer = 0;
    this.capytorioSimDirty = false;
    this.capytorioSimSaveTimer = 0;
  }

  private ensureCosmicBuilderLoaded(): Promise<CosmicUniverseBuilder | null> {
    if (this.disposed) return Promise.resolve(null);
    if (this.cosmicBuilder) return Promise.resolve(this.cosmicBuilder);
    if (!this.cosmicBuilderLoadPromise) {
      this.cosmicBuilderLoadPromise = import('@universe/CosmicUniverseBuilder')
        .then((mod) => {
          if (this.disposed) return null;
          const builder = new mod.CosmicUniverseBuilder(
            this.isSoftwareGl,
            this.isLowMemDevice,
            false
          );
          installFastMatrixCull(builder.rootGroup);
          builder.setOrbitTimeScale(this.orbitTimeScale);
          this.scene.add(builder.rootGroup);
          this.cosmicBuilder = builder;

          const legacyCosmic =
            !this.seamlessZoomActive &&
            this.cosmicStage !== 'playing' &&
            this.cosmicStage !== 'capy_selection';
          builder.setSuspended(!legacyCosmic);
          builder.rootGroup.visible = legacyCosmic;
          builder.rootGroup.matrixWorldAutoUpdate = legacyCosmic;
          if (legacyCosmic) {
            if (this.cosmicStage === 'galaxy_view') {
              builder.populateGalaxyView(this.selectedGalaxyIndex);
            } else if (this.cosmicStage === 'star_system_view') {
              builder.populateStarSystemView(this.selectedGalaxyIndex, this.selectedStarIndex);
            } else if (this.cosmicStage === 'planet_orbit') {
              builder.populatePlanetOrbitView(
                this.selectedGalaxyIndex,
                this.selectedStarIndex,
                this.selectedPlanetIndex
              );
            }
            builder.syncStageVisibility(this.cosmicStage);
            this.emitCosmicState();
            this.gpuEngine?.render();
          }
          return builder;
        })
        .catch(() => {
          this.cosmicBuilderLoadPromise = null;
          return null;
        });
    }
    return this.cosmicBuilderLoadPromise;
  }

  private hideAllSurfaceWorldsForInfiniteZoom(): void {
    this.worldBaseGroup.visible = false;
    this.worldBaseGroup.matrixWorldAutoUpdate = false;
    if (this.oceanMesh) {
      this.oceanMesh.visible = false;
    }
    this.archipelagoStructuresGroup.visible = false;
    this.archipelagoStructuresGroup.matrixWorldAutoUpdate = false;
    if (this.worldEnv) {
      this.worldEnv.mountainMesh.visible = false;
      this.setSkyDomeAlpha(0.0);
    }
    this.sanctuaryGroup.visible = false;
    this.sanctuaryGroup.matrixWorldAutoUpdate = false;
    this.sporeGroup.visible = false;
    this.sporeGroup.matrixWorldAutoUpdate = false;
    this.capytorioGroup.visible = false;
    this.capytorioGroup.matrixWorldAutoUpdate = false;
    this.runnerGroup.visible = false;
    this.runnerGroup.matrixWorldAutoUpdate = false;
    this.fallGuysGroup.visible = false;
    this.fallGuysGroup.matrixWorldAutoUpdate = false;
    if (this.seamlessUniverse) {
      this.seamlessUniverse.forestGroveGroup.visible = false;
      this.seamlessUniverse.forestGroveGroup.matrixWorldAutoUpdate = false;
    }
    if (this.vfxEngine) {
      this.vfxEngine.rootGroup.visible = false;
      this.vfxEngine.rootGroup.matrixWorldAutoUpdate = false;
    }
    this.selectableCapyGroup.visible = false;
    this.selectableCapyGroup.matrixWorldAutoUpdate = false;
    this.heroCapy.visible = false;
    this.heroCapy.matrixWorldAutoUpdate = false;
    if (this.dachshundGroup) {
      this.dachshundGroup.visible = false;
      this.dachshundGroup.matrixWorldAutoUpdate = false;
    }
    this.descentRingsGroup.visible = false;
    this.descentRingsGroup.matrixWorldAutoUpdate = false;
  }

  /**
   * Switches cleanly into standalone Infinite Zoom (Multiverse -> Planck)
   * with all Forest Games islands, weather, ocean, and Capytorio factory paused & hidden.
   */
  public enterInfiniteZoom(targetLogMeters?: number, immediate: boolean = true): void {
    if (this.disposed) return;
    if (this.simLabSandboxActive) {
      this.exitCapytorioSimLabSandbox({ restoreMode: false });
    }
    this.exitAnatomyExplorer(true);
    if (this.placementGhost.active) {
      this.cancelBuildingPlacementGhost(true);
    }
    if (this.yuzuGhostRunActive) {
      this.yuzuGhostRunActive = false;
      this.yuzuGhostRunElapsedSec = 0;
      this.yuzuGhostRecorder.stopRun();
    }
    this.stopCapytorioStarterTutorial(false);
    this.flushCapytorioAutosave();
    AudioService.updateCapytorioAmbient(0, 0, false);
      AudioService.updateCapytorioBioBeeHum(0, false, false);
    AudioService.setAmbientMode('cosmic');

    this.autoLandAtForestPending = false;
    this.orbitalAscentFromSurfaceActive = false;
    this.lastLaunchSourceMode = 'sanctuary';
    this.autoLandTargetMode = 'sanctuary';
    this.activeOrbitalPlanetId = 'earth';
    this.seamlessUniverse?.setInterplanetarySolarFocus('earth', 'earth', 1.0, false);
    this.seamlessUniverse?.setFocusedOrbitalPlanet('earth');
    this.capytorioPlanetFadeActive = false;
    this.dockedChronoVesselVisible = false;
    this.nearParkedUfoCached = false;
    this.hideUfoLandingReticle();
    this.ufoAirFlightTargetX = null;
    this.ufoAirFlightTargetZ = null;
    this.ufoFlyingHomeActive = false;
    this.capytorioWalkHomeActive = false;
    this.ufoCanEnterOrbitCached = false;
    this.launchedFromSurfaceOrbit = false;
    this.orbitalHemisphereSlewTargetYaw = null;
    this.ufoFlightState.phase = 'orbit_flight';
    this.ufoFlightState.phaseElapsedSec = 0;
    this.autoZoomDirection = 0;
    this.cruiseVelocityLogPerSec = 0;
    this.targetCruiseVelocityLogPerSec = 0;
    this.continuousZoomHoldDir = 0;
    this.continuousZoomHoldElapsedSec = 0;
    this.rapidReturnToGroundActive = false;
    this.surfaceCameraOrbitReturnMode = null;
    this.vesselMode = this.vesselMode === 'telescope_first_person' ? 'telescope_first_person' : 'chase_pod';
    this.chronoVessel?.setMode(this.vesselMode);
    this.chronoVessel?.setPilotVisible(true);
    this.chronoVessel?.setLandingGear(0);
    this.chronoVessel?.setGroundedState(false, null);

    const resolvedLog =
      typeof targetLogMeters === 'number' && Number.isFinite(targetLogMeters)
        ? THREE.MathUtils.clamp(targetLogMeters, MIN_UNIVERSE_LOG_METERS, MAX_UNIVERSE_LOG_METERS)
        : this.seamlessZoomActive
          ? this.currentLogScaleMeters
          : 7.1;

    this.hideAllSurfaceWorldsForInfiniteZoom();
    this.setSeamlessLogScale(resolvedLog, immediate);
    this.syncUfoDomDataset();
    this.emitTelemetry();
  }

  /**
   * Switches cleanly into standalone Forest Games (unified single island:
   * Sanctuary, Spore Lagoon, Number Stampede, Yuzu Mountain) with Infinite Zoom and Capytorio paused & hidden.
   */
  public enterForestGames(
    subMode: ForestSubMode = 'sanctuary',
    instant: boolean = true,
    targetCoords?: { x: number; z: number; hasCoords?: boolean; zoom?: number }
  ): void {
    if (this.disposed) return;
    if (this.simLabSandboxActive) {
      this.exitCapytorioSimLabSandbox({ restoreMode: false });
    }
    this.exitAnatomyExplorer(true);
    this.stopCapytorioStarterTutorial(false);
    this.flushCapytorioAutosave();
    AudioService.updateCapytorioAmbient(0, 0, false);
      AudioService.updateCapytorioBioBeeHum(0, false, false);
    AudioService.updateCosmicAmbient(0, false);
    AudioService.updateReentryAudio(0, 0, false);
    AudioService.setAmbientMode('forest');
    resetOrbitalNavigationState(this.orbitalNavState);
    this.chronoVessel?.setReentryHeat(0, 0, 0);
    this.autoZoomDirection = 0;
    this.cruiseVelocityLogPerSec = 0;
    this.targetCruiseVelocityLogPerSec = 0;
    this.continuousZoomHoldDir = 0;
    this.continuousZoomHoldElapsedSec = 0;
    this.rapidReturnToGroundActive = false;
    this.surfaceCameraOrbitReturnMode = null;
    this.autoLandAtForestPending = false;
    this.orbitalAscentFromSurfaceActive = false;
    this.capytorioPlanetFadeActive = false;
    this.activeOrbitalPlanetId = 'earth';
    this.seamlessUniverse?.setInterplanetarySolarFocus('earth', 'earth', 1.0, false);
    this.seamlessUniverse?.setFocusedOrbitalPlanet('earth');
    this.seamlessZoomActive = false;
    this.seamlessUniverse?.hide();
    this.ensurePhysicsInitialized();
    if (typeof targetCoords?.zoom === 'number' && Number.isFinite(targetCoords.zoom) && targetCoords.zoom > 0) {
      this.settings.cameraDistance = THREE.MathUtils.clamp(
        targetCoords.zoom,
        SURFACE_ANATOMY_ZOOM_MIN_DIST,
        SURFACE_ZOOM_ORBIT_THRESHOLD - 0.05
      );
    }
    this.currentMode = subMode;
    this.setCosmicStage('playing', { skipCameraSnap: true, skipRender: true });
    this.switchMode(subMode, instant);
    if (targetCoords?.hasCoords) {
      this.setForestLocation(targetCoords.x, targetCoords.z);
    } else if (typeof targetCoords?.zoom === 'number' && Number.isFinite(targetCoords.zoom) && targetCoords.zoom > 0) {
      this.snapCameraToCurrentZone();
    }
    this.syncUfoDomDataset();
    this.emitTelemetry();
    this.callbacks.onUniverseScaleChange?.(this.getUniverseScaleTelemetry());
  }

  /**
   * Resets Capytorio's oblique zoom distance cleanly back to ground level so re-entering
   * Capytorio from orbit never snaps back up to the previous high-altitude zoom.
   */
  private resetCapytorioZoomToGroundLevel(): void {
    this.capytorioObliqueZoomDist = THREE.MathUtils.clamp(
      this.settings.cameraDistance ?? 1.0,
      CAPYTORIO_ZOOM_MIN_DIST,
      1.6
    );
    this.capytorioPlanetFadeActive = false;
  }

  private applyRestoredCapytorioZoom(zoom: number | undefined): boolean {
    if (typeof zoom !== 'number' || !Number.isFinite(zoom) || zoom <= 0) return false;
    const maxCapytorioWalkZoom = Math.max(
      CAPYTORIO_ORBIT_HANDOFF_DIST,
      CAPYTORIO_WALK_MAX_ZOOM_DIST
    );
    this.capytorioObliqueZoomDist = THREE.MathUtils.clamp(
      zoom,
      CAPYTORIO_ANATOMY_ZOOM_MIN_DIST,
      maxCapytorioWalkZoom
    );
    this.capytorioPlanetFadeActive = false;
    if (this.capytorioObliqueZoomDist <= 2.2) {
      const prec = this.capytorioObliqueZoomDist < CAPYTORIO_ZOOM_MIN_DIST ? 1000 : 100;
      this.settings.cameraDistance = Math.round(this.capytorioObliqueZoomDist * prec) / prec;
    }
    return true;
  }

  /**
   * Switches cleanly into standalone Capytorio factory mode on Capys World (or active Space Age planet)
   * with Earth's Forest Games and Infinite Zoom paused, hidden, and never loaded unless explicitly flown to.
   */
  public enterCapytorio(
    instant: boolean = true,
    targetCoords?: { gx: number; gz: number; hasCoords?: boolean; zoom?: number }
  ): void {
    if (this.disposed) return;
    this.forestHydrationCancel?.();
    this.forestHydrationCancel = null;
    this.exitAnatomyExplorer(true);
    AudioService.updateCosmicAmbient(0, false);
    AudioService.updateReentryAudio(0, 0, false);
    AudioService.setAmbientMode('capytorio');
    resetOrbitalNavigationState(this.orbitalNavState);
    this.chronoVessel?.setReentryHeat(0, 0, 0);
    this.autoZoomDirection = 0;
    this.cruiseVelocityLogPerSec = 0;
    this.targetCruiseVelocityLogPerSec = 0;
    this.continuousZoomHoldDir = 0;
    this.continuousZoomHoldElapsedSec = 0;
    this.rapidReturnToGroundActive = false;
    this.surfaceCameraOrbitReturnMode = null;
    this.autoLandAtForestPending = false;
    this.autoLandRapidUniverseActive = false;
    this.capytorioLandingPadDeployPending = false;
    this.capytorioLandingPadDeployBurstEmitted = false;
    this.orbitalAscentFromSurfaceActive = false;
    this.capytorioRenderer?.setLandingPadDeployProgress(1.0);
    this.resetCapytorioZoomToGroundLevel();
    if (this.interplanetaryFlight.active) {
      cancelInterplanetaryTransfer(this.interplanetaryFlight);
      this.interplanetaryAutoLandOnArrival = false;
    }
    this.activeOrbitalPlanetId = this.activeCapytorioPlanetId;
    this.seamlessUniverse?.setInterplanetarySolarFocus(
      this.activeCapytorioPlanetId,
      this.activeCapytorioPlanetId,
      1.0,
      false
    );
    this.seamlessUniverse?.setFocusedOrbitalPlanet(this.activeCapytorioPlanetId);
    this.seamlessZoomActive = false;
    this.seamlessUniverse?.hide();
    this.currentMode = 'capytorio';
    this.setCosmicStage('playing', { skipCameraSnap: true, skipRender: true });
    this.switchMode('capytorio', instant);
    const restoredZoom = this.applyRestoredCapytorioZoom(targetCoords?.zoom);
    if (targetCoords?.hasCoords && (targetCoords.gx !== 0 || targetCoords.gz !== 0)) {
      this.setCapytorioLocation(targetCoords.gx, targetCoords.gz);
    } else if (restoredZoom) {
      this.snapCameraToCurrentZone();
      if (this.capytorioEngine) {
        const initPose = evaluateCapytorioAltitudePose(this.capytorioObliqueZoomDist);
        this.ensureCapytorioRenderer()?.sync(
          this.capytorioEngine,
          CAPYTORIO_WORLD_ORIGIN_X + this.heroLocalPos.x,
          CAPYTORIO_WORLD_ORIGIN_Z + this.heroLocalPos.z,
          0.016,
          this.worldEnv?.elapsedSeconds ?? 0,
          true,
          this.getCapytorioCameraMode() === 'oblique' ? initPose.altitudeRadius : 26
        );
      }
    }
    this.syncUfoDomDataset();
    this.emitTelemetry();
    this.callbacks.onUniverseScaleChange?.(this.getUniverseScaleTelemetry());
  }

  /**
   * Moves the player (or flying UFO) directly to a Capytorio grid tile `(gx, gz)`
   * and snaps the camera and chunk renderer cleanly to that coordinate.
   */
  public setCapytorioLocation(gx: number, gz: number): void {
    if (this.disposed || this.currentMode !== 'capytorio') return;
    const safeGx = Number.isFinite(gx) ? Math.round(gx) : 0;
    const safeGz = Number.isFinite(gz) ? Math.round(gz) : 0;
    const isHomePad = safeGx === 0 && safeGz === 0;
    const targetWorldX = isHomePad ? CAPYTORIO_WORLD_ORIGIN_X : capytorioGridToWorldX(safeGx);
    const targetWorldZ = isHomePad
      ? CAPYTORIO_WORLD_ORIGIN_Z + (this.ufoFlightState.phase === 'air_flight' ? 0 : 4.35)
      : capytorioGridToWorldZ(safeGz);

    this.heroVelocity.set(0, 0, 0);
    this.pointerTargetX = null;
    this.zoneTransition.active = false;
    this.heroLocalPos.set(
      targetWorldX - CAPYTORIO_WORLD_ORIGIN_X,
      0,
      targetWorldZ - CAPYTORIO_WORLD_ORIGIN_Z
    );
    this.heroCapy.position.set(targetWorldX, 0, targetWorldZ);

    if (this.ufoFlightState.phase === 'air_flight') {
      this.ufoFlightState.airPosX = targetWorldX;
      this.ufoFlightState.airPosZ = targetWorldZ;
      this.ufoAirFlightTargetX = null;
      this.ufoAirFlightTargetZ = null;
      this.ufoFlyingHomeActive = false;
    }

    this.snapCameraToCurrentZone();
    if (this.capytorioEngine) {
      const initPose = evaluateCapytorioAltitudePose(this.capytorioObliqueZoomDist);
      this.ensureCapytorioRenderer()?.sync(
        this.capytorioEngine,
        targetWorldX,
        targetWorldZ,
        0.016,
        this.worldEnv?.elapsedSeconds ?? 0,
        true,
        this.getCapytorioCameraMode() === 'oblique' ? initPose.altitudeRadius : 26
      );
      this.capytorioEngine.setHeroRuntimeState(
        this.heroLocalPos.x,
        this.heroLocalPos.z,
        this.heroLocalPos.y
      );
      this.emitCapytorioSnapshot();
    }
    this.emitTelemetry();
    if (this.isSoftwareGl && this.cosmicStage === 'playing') {
      this.renderImmediateFrame(0.016);
    }
  }

  /**
   * Moves the player directly to local coordinates `(x, z)` within the active Forest Games district.
   */
  public setForestLocation(x: number, z: number): void {
    if (this.disposed || !isForestGameMode(this.currentMode)) return;
    const safeX = Number.isFinite(x) ? THREE.MathUtils.clamp(x, -240, 240) : 0;
    const safeZ = Number.isFinite(z) ? THREE.MathUtils.clamp(z, -240, 240) : 0;
    const zone = ZONE_LOCATIONS[this.currentMode];
    const baseY = this.currentMode === 'fallguys' ? 0.6 : 0;

    this.heroVelocity.set(0, 0, 0);
    this.pointerTargetX = null;
    this.zoneTransition.active = false;
    this.heroLocalPos.set(safeX, baseY, safeZ);
    this.heroCapy.position.set(zone.x + safeX, baseY, zone.z + safeZ);

    if (this.currentMode === 'sanctuary') {
      this.resetDachshundTrail();
      this.updateDachshundTransforms(0);
    }
    this.snapCameraToCurrentZone();
    this.emitTelemetry();
    if (this.isSoftwareGl && this.cosmicStage === 'playing') {
      this.renderImmediateFrame(0.016);
    }
  }

  /**
   * Navigates immediately to a parsed URL hash route (`#factory,gx,gz,zoom`, `#blueprint`, `#capytorio,...`, `#zoom,level`, `#forest,...`).
   */
  public applyUrlHashRoute(route: UrlHashRoute): void {
    if (this.disposed) return;
    if (route.kind === 'simlab') {
      if (this.seamlessZoomActive || this.currentMode !== 'capytorio' || this.cosmicStage !== 'playing') {
        this.enterCapytorio(true);
      }
      return;
    }
    if (route.kind === 'factory') {
      if (route.visualTheme && this.settings.capytorioVisualTheme !== route.visualTheme) {
        this.settings = {
          ...this.settings,
          capytorioVisualTheme: route.visualTheme,
        };
        this.applyCapytorioBioSettingsToLoadedSurfaces();
        this.capytorioRenderer?.setVisualTheme(route.visualTheme);
        if (this.capytorioEngine) {
          this.emitCapytorioSnapshot();
        }
      }
      if (!this.seamlessZoomActive && this.currentMode === 'capytorio' && this.cosmicStage === 'playing') {
        this.applyRestoredCapytorioZoom(route.zoom);
        if (route.hasCoords) {
          this.setCapytorioLocation(route.gx, route.gz);
        }
      } else {
        this.enterCapytorio(true, {
          gx: route.gx,
          gz: route.gz,
          hasCoords: route.hasCoords,
          zoom: route.zoom,
        });
      }
      return;
    }

    if (route.kind === 'zoom') {
      this.enterInfiniteZoom(route.logMeters, true);
      return;
    }

    if (
      !this.seamlessZoomActive &&
      this.currentMode === route.subMode &&
      this.cosmicStage === 'playing'
    ) {
      if (typeof route.zoom === 'number' && Number.isFinite(route.zoom) && route.zoom > 0) {
        this.settings.cameraDistance = THREE.MathUtils.clamp(
          route.zoom,
          SURFACE_ANATOMY_ZOOM_MIN_DIST,
          SURFACE_ZOOM_ORBIT_THRESHOLD - 0.05
        );
      }
      if (route.hasCoords) {
        this.setForestLocation(route.x, route.z);
      } else if (typeof route.zoom === 'number' && Number.isFinite(route.zoom) && route.zoom > 0) {
        this.snapCameraToCurrentZone();
      }
    } else {
      this.enterForestGames(route.subMode, true, {
        x: route.x,
        z: route.z,
        hasCoords: route.hasCoords,
        zoom: route.zoom,
      });
    }
  }

  /**
   * Returns the current live location formatted as a `UrlHashRoute` for URL fragment persistence.
   * Called on low-frequency UI sync ticks and navigation events (never in per-frame hot paths).
   */
  public getCurrentUrlHashRoute(): UrlHashRoute {
    if (this.seamlessZoomActive || this.cosmicStage !== 'playing') {
      const resolved = resolveUniverseBandForLogMeters(this.currentLogScaleMeters);
      return {
        kind: 'zoom',
        bandId: resolved.bandId,
        logMeters: this.currentLogScaleMeters,
        hasLevel: true,
        isExactBand: resolved.isExactBand,
      };
    }

    if (this.currentMode === 'capytorio') {
      const visualTheme = this.settings.capytorioVisualTheme === 'classic' ? 'classic' : 'bio';
      const liveZoom =
        Number.isFinite(this.capytorioObliqueZoomDist) && this.capytorioObliqueZoomDist > 0
          ? this.capytorioObliqueZoomDist
          : 1.0;
      if (this.ufoFlightState.phase === 'air_flight') {
        return {
          kind: 'factory',
          gx: worldToCapytorioGridX(this.ufoFlightState.airPosX),
          gz: worldToCapytorioGridZ(this.ufoFlightState.airPosZ),
          hasCoords: true,
          visualTheme,
          zoom: liveZoom,
        };
      }
      // Keep `#factory,0,0,<zoom>` / `#capytorio,0,0,<zoom>` stable when standing at the default Landing Pad spawn spot
      if (Math.hypot(this.heroLocalPos.x, this.heroLocalPos.z - 4.35) < 0.85) {
        return {
          kind: 'factory',
          gx: 0,
          gz: 0,
          hasCoords: true,
          visualTheme,
          zoom: liveZoom,
        };
      }
      return {
        kind: 'factory',
        gx: worldToCapytorioGridX(CAPYTORIO_WORLD_ORIGIN_X + this.heroLocalPos.x),
        gz: worldToCapytorioGridZ(CAPYTORIO_WORLD_ORIGIN_Z + this.heroLocalPos.z),
        hasCoords: true,
        visualTheme,
        zoom: liveZoom,
      };
    }

    const subMode: ForestSubMode = isForestGameMode(this.currentMode)
      ? this.currentMode
      : 'sanctuary';
    const forestZoom =
      Number.isFinite(this.settings.cameraDistance) && (this.settings.cameraDistance ?? 0) > 0
        ? this.settings.cameraDistance
        : 1.0;
    return {
      kind: 'forest',
      subMode,
      x: Math.round(this.heroLocalPos.x),
      z: Math.round(this.heroLocalPos.z),
      hasCoords: true,
      zoom: forestZoom,
    };
  }

  private beginSurfaceTouchdownFromDescent(targetMode: 'sanctuary' | 'capytorio'): void {
    this.ensureSurfaceReadyForMode(targetMode, 'playing');
    const site = this.getActiveLandingSite(targetMode);
    const curVesselX = this.chronoVessel ? this.chronoVessel.root.position.x : site.padX;
    const curVesselY = this.chronoVessel
      ? this.chronoVessel.root.position.y
      : computeUfoApproachY(site.padSurfaceY, CHRONO_VESSEL_ONE_TO_ONE_SCALE);
    const curVesselZ = this.chronoVessel ? this.chronoVessel.root.position.z : site.padZ;
    const curVesselYaw = this.cosmicOrbitYaw;
    const savedCamX = this.camera.position.x;
    const savedCamY = this.camera.position.y;
    const savedCamZ = this.camera.position.z;

    this.autoZoomDirection = 0;
    this.cruiseVelocityLogPerSec = 0;
    this.targetCruiseVelocityLogPerSec = 0;
    this.autoLandAtForestPending = false;
    this.autoLandRapidUniverseActive = false;
    this.orbitalAscentFromSurfaceActive = false;
    this.descentRingsGroup.visible = false;
    this.descentRingsGroup.matrixWorldAutoUpdate = false;
    this.setSkyDomeAlpha(1.0);

    // Prepare target mode without snapping hero or camera away from the descending UFO
    if (this.currentMode !== targetMode) {
      this.currentMode = targetMode;
      this.callbacks.onPortalEntered?.(targetMode);
    }
    this.physicsBridge?.setActiveDistrict(targetMode);
    if (targetMode === 'capytorio') {
      this.settings.capytorioCameraMode = 'oblique';
      this.resetCapytorioZoomToGroundLevel();
      if (this.capytorioEngine) {
        const initPose = evaluateCapytorioAltitudePose(this.capytorioObliqueZoomDist);
        const capyRenderer = this.ensureCapytorioRenderer();
        capyRenderer?.setLandingPadDeployProgress(
          computeLandingPadDeployProgress01('touchdown', 0, this.capytorioLandingPadDeployPending)
        );
        capyRenderer?.sync(
          this.capytorioEngine,
          CAPYTORIO_WORLD_ORIGIN_X,
          CAPYTORIO_WORLD_ORIGIN_Z + 4.35,
          0.016,
          this.worldEnv?.elapsedSeconds ?? 0,
          true,
          initPose.altitudeRadius
        );
        this.emitCapytorioSnapshot();
      } else {
        void this.ensureCapytorioLoaded();
      }
    }

    beginFinalTouchdown(
      this.ufoFlightState,
      site,
      curVesselX,
      curVesselY,
      curVesselZ,
      curVesselYaw,
      CHRONO_VESSEL_ONE_TO_ONE_SCALE
    );

    const isCapytorioTarget = targetMode === 'capytorio';
    const showRemoteDistricts = !this.isSoftwareGl && !isCapytorioTarget;
    this.setCosmicStage('playing', { skipCameraSnap: true, skipRender: true });
    this.worldBaseGroup.visible = true;
    this.worldBaseGroup.matrixWorldAutoUpdate = true;
    if (this.oceanMesh) {
      this.oceanMesh.visible = !isCapytorioTarget;
    }
    this.archipelagoStructuresGroup.visible = !isCapytorioTarget;
    this.archipelagoStructuresGroup.matrixWorldAutoUpdate = !isCapytorioTarget;
    if (this.worldEnv) {
      this.worldEnv.mountainMesh.visible = !isCapytorioTarget;
    }
    this.sanctuaryGroup.visible = targetMode === 'sanctuary' || showRemoteDistricts;
    this.sanctuaryGroup.matrixWorldAutoUpdate = this.sanctuaryGroup.visible;
    this.sporeGroup.visible = showRemoteDistricts;
    this.sporeGroup.matrixWorldAutoUpdate = showRemoteDistricts;
    this.capytorioGroup.visible = isCapytorioTarget;
    this.capytorioGroup.matrixWorldAutoUpdate = isCapytorioTarget;
    this.runnerGroup.visible = showRemoteDistricts;
    this.runnerGroup.matrixWorldAutoUpdate = showRemoteDistricts;
    this.fallGuysGroup.visible = showRemoteDistricts;
    this.fallGuysGroup.matrixWorldAutoUpdate = showRemoteDistricts;
    if (this.seamlessUniverse) {
      this.seamlessUniverse.forestGroveGroup.visible = false;
      this.seamlessUniverse.forestGroveGroup.matrixWorldAutoUpdate = false;
    }
    if (this.dachshundGroup) {
      this.dachshundGroup.visible = false;
    }

    this.heroCapy.visible = false;
    this.heroCapy.matrixWorldAutoUpdate = false;
    this.heroVelocity.set(0, 0, 0);
    this.moveInput.x = 0;
    this.moveInput.z = 0;
    this.isJumping = false;
    this.dockedChronoVesselVisible = true;
    this.vesselMode = 'chase_pod';
    this.chronoVessel?.setMode('chase_pod');
    this.chronoVessel?.setPilotVisible(true);
    this.chronoVessel?.setLandingGear(0);
    this.chronoVessel?.setGroundedState(false, 0.9);
    if (this.chronoVessel) {
      this.chronoVessel.root.visible = true;
      this.chronoVessel.root.matrixWorldAutoUpdate = true;
      this.chronoVessel.root.position.set(curVesselX, curVesselY, curVesselZ);
      this.chronoVessel.root.scale.setScalar(CHRONO_VESSEL_ONE_TO_ONE_SCALE);
    }

    this.camera.position.set(savedCamX, savedCamY, savedCamZ);
    this.ufoCinematicCamStartPos.set(savedCamX, savedCamY, savedCamZ);
    this.camera.lookAt(curVesselX, curVesselY + 0.35, curVesselZ);
    if (this.worldEnv) {
      const handoffFar = computeEffectiveCameraFar(
        this.settings.drawDistance ?? 650,
        this.settings.gpuQualityPreset ?? 'high',
        true,
        CAPYBARA_FOREST_LOG_METERS
      );
      this.worldEnv.skyMesh.position.set(this.camera.position.x, 0, this.camera.position.z);
      this.worldEnv.skyMesh.scale.setScalar(handoffFar.skyScale);
    }
    this.syncUfoDomDataset();
    this.emitTelemetry();
    this.callbacks.onUniverseScaleChange?.(this.getUniverseScaleTelemetry());
  }

  private tickUfoSurfaceSequence(dt: number): boolean {
    const sample = stepUfoFlightSequence(this.ufoFlightState, dt, this.ufoFlightSample);
    const site = this.ufoFlightState.site;
    const isCapytorio = site.id === 'capytorio';
    const originX = isCapytorio ? CAPYTORIO_WORLD_ORIGIN_X : 0;
    const originZ = isCapytorio ? CAPYTORIO_WORLD_ORIGIN_Z : 0;

    if (isCapytorio) {
      if (this.capytorioEngine) {
        this.syncCapytorioConfigMultipliers();
        if (!this.capytorioSimPaused) {
          if (this.capytorioUniverse) {
            this.capytorioUniverse.stepFixedUps(dt, 1, this.capytorioStepCallbacks);
          } else {
            this.capytorioEngine.step(dt, this.capytorioStepCallbacks);
          }
          this.noteCapytorioSimulationStepped(dt);
          this.advanceCapytorioSimRenderTime(dt);
        }
        const padDeploy01 = computeLandingPadDeployProgress01(
          sample.phase,
          sample.phaseProgress01,
          this.capytorioLandingPadDeployPending
        );
        if (
          this.capytorioLandingPadDeployPending &&
          padDeploy01 > 0.04 &&
          !this.capytorioLandingPadDeployBurstEmitted
        ) {
          this.capytorioLandingPadDeployBurstEmitted = true;
          AudioService.playCapytorioPlace('landing_pad');
          this.vfxEngine?.emitBurst(
            CAPYTORIO_WORLD_ORIGIN_X,
            0.3,
            CAPYTORIO_WORLD_ORIGIN_Z,
            'citrus_burst',
            16,
            0x38bdf8
          );
        }
        const camToPadAlt = Math.max(
          10,
          Math.hypot(
            this.camera.position.x - site.padX,
            this.camera.position.y - site.padSurfaceY,
            this.camera.position.z - site.padZ
          )
        );
        const capyRenderer = this.ensureCapytorioRenderer();
        capyRenderer?.setLandingPadDeployProgress(padDeploy01);
        capyRenderer?.sync(
          this.capytorioEngine,
          site.padX,
          site.padZ,
          this.capytorioSimPaused ? 0 : dt,
          this.capytorioSimRenderTimeSec,
          true,
          camToPadAlt
        );
      } else {
        void this.ensureCapytorioLoaded();
      }
    }

    if (this.chronoVessel) {
      this.chronoVessel.setMode('chase_pod');
      this.chronoVessel.root.visible = sample.vesselVisible;
      this.chronoVessel.root.matrixWorldAutoUpdate = sample.vesselVisible;
      this.chronoVessel.root.position.set(sample.vesselX, sample.vesselY, sample.vesselZ);
      this.chronoVessel.root.scale.setScalar(sample.vesselScale);
      _vesselEuler.set(sample.vesselPitch, sample.vesselYaw, sample.vesselRoll);
      this.chronoVessel.root.quaternion.setFromEuler(_vesselEuler);
      this.chronoVessel.setPilotVisible(sample.pilotInVesselVisible);
      this.chronoVessel.setLandingGear(sample.landingGear01);
      this.chronoVessel.setGroundedState(sample.groundedIdle, sample.thrusterPower);
      this.chronoVessel.update(dt, 0, 0, 0);
      this.dockedChronoVesselVisible = sample.vesselVisible;
    }

    this.heroCapy.visible = sample.heroVisible;
    this.heroCapy.matrixWorldAutoUpdate = sample.heroVisible;
    if (sample.heroVisible) {
      this.heroCapy.position.set(sample.heroX, sample.heroY, sample.heroZ);
      this.heroLocalPos.set(sample.heroX - originX, sample.heroY, sample.heroZ - originZ);
      this.heroYaw = sample.heroYaw;
      this.heroCapy.rotation.y = sample.heroYaw;
      this.animateCapyLegs(this.heroCapy, dt, 10, 1, 0, false, sample.heroAirborne);
      if (sample.heroSquashImpulse !== 0) {
        this.heroSoftSquashVel += sample.heroSquashImpulse;
      }
    }
    if (this.dachshundGroup && (sample.phase === 'touchdown' || sample.phase === 'boarding' || sample.phase === 'liftoff')) {
      this.dachshundGroup.visible = false;
    }

    if (sample.justTouchedDown) {
      AudioService.playUfoTouchdown();
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.14);
      if (this.vfxEngine) {
        this.vfxEngine.emitBurst(
          site.padX,
          site.padSurfaceY + 0.16,
          site.padZ,
          'citrus_burst',
          14,
          0x38bdf8
        );
      }
    }
    if (sample.justStartedDisembark) {
      if (isCapytorio && this.capytorioLandingPadDeployPending) {
        this.capytorioLandingPadDeployPending = false;
        this.capytorioLandingPadDeployBurstEmitted = false;
        this.capytorioRenderer?.setLandingPadDeployProgress(1.0);
      }
      AudioService.playJump();
      if (this.vfxEngine) {
        this.vfxEngine.emitBurst(
          site.padX,
          sample.vesselY + 0.3,
          site.padZ,
          'citrus_burst',
          8,
          0xfbbf24
        );
      }
    }
    if (sample.justFinishedDisembark) {
      AudioService.playFootstep('turf');
      this.vesselMode = 'landed';
      this.chronoVessel?.setMode('landed');
      this.isGrounded = true;
      this.physicsBridge?.setActiveDistrict(isCapytorio ? 'capytorio' : this.currentMode);
      this.heroVelocity.set(0, 0, 0);
      this.heroLocalPos.set(
        site.disembarkX - originX,
        site.disembarkGroundY,
        site.disembarkZ - originZ
      );
      this.heroCapy.position.set(site.disembarkX, site.disembarkGroundY, site.disembarkZ);
      this.syncDachshundVisibility();
      if (!isCapytorio) {
        this.resetDachshundTrail();
        this.updateDachshundTransforms(0);
      }
      // Align follow camera seamlessly to current camera look vector so zero snap occurs on control handoff
      const dx = this.camera.position.x - site.disembarkX;
      const dy = this.camera.position.y - (site.disembarkGroundY + 1.0);
      const dz = this.camera.position.z - site.disembarkZ;
      const horizDist = Math.max(0.1, Math.hypot(dx, dz));
      this.surfaceCamYaw = Math.atan2(dx, dz) + Math.PI;
      this.surfaceCamPitch = THREE.MathUtils.clamp(Math.atan2(dy, horizDist), 0.18, 0.95);
      this.nearParkedUfoCached = isNearParkedUfo(
        site.disembarkX,
        site.disembarkZ,
        site.padX,
        site.padZ,
        UFO_TOUCH_BOARDING_RADIUS
      );
      // Persist the UFO's new parked location across the map
      if (isCapytorio) {
        this.customCapytorioUfoSite = { ...site };
      } else {
        this.customSanctuaryUfoSite = { ...site };
      }
      if (this.vfxEngine) {
        this.vfxEngine.emitBurst(
          site.disembarkX,
          site.disembarkGroundY + 0.15,
          site.disembarkZ,
          'citrus_burst',
          10,
          0x4ade80
        );
      }
      this.callbacks.onModeNotification?.(
        'UFO Landed! Walk up to touch your UFO and press [E] to fly anywhere on the map.'
      );
      this.syncUfoDomDataset();
      this.emitTelemetry();
      this.callbacks.onUniverseScaleChange?.(this.getUniverseScaleTelemetry());
    }
    if (sample.justEnteredCockpit) {
      AudioService.playCoin();
      if (this.vfxEngine) {
        this.vfxEngine.emitBurst(
          site.padX,
          sample.vesselY + 0.35,
          site.padZ,
          'citrus_burst',
          10,
          0x38bdf8
        );
      }
    }
    if (sample.justIgnitedLiftoff) {
      AudioService.playUfoLiftoff();
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.22);
      if (this.vfxEngine) {
        this.vfxEngine.emitBurst(
          site.padX,
          site.padSurfaceY + 0.2,
          site.padZ,
          'citrus_burst',
          20,
          0x06b6d4
        );
      }
    }

    if (sample.justEnteredAirFlight) {
      if (isCapytorio && this.getCapytorioCameraMode() === 'oblique') {
        if (this.capytorioObliqueZoomDist < 3.0) {
          this.capytorioObliqueZoomDist = 3.2;
        }
      }
      const startEval = this.evaluateUfoLandingAt(
        this.ufoFlightState.airPosX,
        this.ufoFlightState.airPosZ,
        isCapytorio
      );
      const startUfoRelY = Math.max(6.0, this.ufoFlightState.airPosY - startEval.padSurfaceY);
      const startLivePose = isCapytorio
        ? computeCameraPoseForUfoAltitude(
            startUfoRelY,
            CAPYTORIO_OBLIQUE_PITCH_RAD,
            this.ufoLiveCamPoseScratch
          )
        : null;
      if (startLivePose) {
        this.ufoLiveAltPoseScratch.altitudeRadius = startLivePose.altitudeRadius;
        this.ufoLiveAltPoseScratch.distScale =
          startLivePose.altitudeRadius / CAPYTORIO_OBLIQUE_BASE_RADIUS_M;
        this.ufoLiveAltPoseScratch.logAlt = Math.log10(Math.max(1.0, startLivePose.altitudeRadius));
        this.ufoLiveAltPoseScratch.pitchRad = startLivePose.pitchRad;
        this.ufoLiveAltPoseScratch.dy = startLivePose.camDy;
        this.ufoLiveAltPoseScratch.dz = startLivePose.camDz;
      }
      this.ufoAltitudeMetersCached = startUfoRelY;
      this.ufoLastPublishedAltLabel = formatUfoAltitudeMeters(startUfoRelY);
      this.ufoAltitudeTelemetryAccum = 0;
      this.ufoCanLandHereCached =
        startEval.canLand &&
        (!isCapytorio || (startLivePose ? isUfoCloseEnoughToLand(startLivePose.altitudeRadius) : true));
      this.ufoCanEnterOrbitCached = true;
      this.ufoFlyingHomeActive = false;
      this.ufoAirFlightTargetX = null;
      this.ufoAirFlightTargetZ = null;
      if (isCapytorio && this.capytorioEngine) {
        this.capytorioEngine.clearInspection();
        this.capytorioEngine.hoveredGx = worldToCapytorioGridX(this.ufoFlightState.airPosX);
        this.capytorioEngine.hoveredGz = worldToCapytorioGridZ(this.ufoFlightState.airPosZ);
        this.emitCapytorioSnapshot();
      }
      this.callbacks.onModeNotification?.(
        'UFO Airborne! Use WASD or tap anywhere on the map to fast-travel · Press [E] to Land.'
      );
      this.lastPublishedUfoPhase = 'air_flight';
      this.syncUfoDomDataset();
      this.emitTelemetry();
      return false;
    }

    if (sample.justEnteredOrbitAscent) {
      // Seamless handoff from vertical ground liftoff straight into orbital space climb!
      const dx = this.camera.position.x - site.padX;
      const dy = this.camera.position.y - (site.padSurfaceY + 1.15);
      const dz = this.camera.position.z - site.padZ;
      const horiz = Math.max(0.1, Math.hypot(dx, dz));
      this.cosmicOrbitYaw = Math.atan2(dx, dz);
      this.cosmicOrbitPitch = THREE.MathUtils.clamp(Math.atan2(dy, horiz), 0.22, 0.95);
      this.lastLaunchSourceMode = site.id;
      this.seamlessZoomActive = true;
      this.orbitalAscentFromSurfaceActive = true;
      this.autoLandAtForestPending = false;
      this.dockedChronoVesselVisible = false;
      this.nearParkedUfoCached = false;
      this.currentLogScaleMeters = UFO_LIFTOFF_ORBIT_HANDOFF_LOG;
      this.targetLogScaleMeters = this.ufoFlightState.launchTargetLogMeters;
      this.autoZoomDirection = 0;
      this.cruiseVelocityLogPerSec = 0;
      this.targetCruiseVelocityLogPerSec = 0;
      this.vesselMode = 'chase_pod';
      this.chronoVessel?.setMode('chase_pod');
      this.chronoVessel?.setPilotVisible(true);
      this.chronoVessel?.setLandingGear(0);
      this.chronoVessel?.setGroundedState(false, null);
      this.performanceLog.notifyTransitionWarmup(4);
      this.syncUfoDomDataset();
      this.emitTelemetry();
      this.callbacks.onUniverseScaleChange?.(this.getUniverseScaleTelemetry());
      return true;
    }

    // Smooth camera framing during touchdown, disembark, boarding, and liftoff
    if (isCapytorio && this.getCapytorioCameraMode() === 'oblique') {
      const isArrivalShowcase = sample.phase === 'touchdown' || sample.phase === 'disembark';
      const targetZoom =
        sample.phase === 'liftoff' && this.ufoFlightState.flightMode === 'local_air'
          ? Math.max(this.capytorioObliqueZoomDist, 3.2)
          : isArrivalShowcase
            ? Math.min(Math.max(this.capytorioObliqueZoomDist, 0.85), 1.15)
            : Math.min(Math.max(this.capytorioObliqueZoomDist, 1.0), 3.6);
      const pose = evaluateCapytorioAltitudePose(targetZoom);
      this.ufoCinematicCamTargetPos.set(
        sample.cameraFocusX,
        site.padSurfaceY + pose.dy,
        sample.cameraFocusZ + pose.dz
      );
      this.ufoCinematicCamLookAt.set(
        sample.cameraFocusX,
        sample.cameraFocusY,
        sample.cameraFocusZ
      );
      const camLerp = 1 - Math.exp(-(isArrivalShowcase ? 4.2 : 5.5) * dt);
      this.camera.position.lerp(this.ufoCinematicCamTargetPos, camLerp);
      this.camera.lookAt(this.ufoCinematicCamLookAt);
      this.syncCapytorioHighAltitudePlanetSurface(
        dt,
        sample.cameraFocusX,
        site.padSurfaceY,
        sample.cameraFocusZ,
        pose
      );
    } else {
      const camYaw = site.id === 'capytorio' ? 0.22 : 0.42;
      const distScale = this.settings.cameraDistance || 1.0;
      if (sample.phase === 'liftoff') {
        const isLocalAir = this.ufoFlightState.flightMode === 'local_air';
        const liftPull = isLocalAir ? 14.0 + sample.phaseProgress01 * 8.0 : 9.5 + sample.phaseProgress01 * 14.0;
        const liftHeight = isLocalAir ? 8.0 + sample.phaseProgress01 * 12.0 : 3.2 + sample.phaseProgress01 * 9.5;
        this.ufoCinematicCamTargetPos.set(
          site.padX + Math.sin(camYaw) * liftPull,
          site.padSurfaceY + liftHeight,
          site.padZ + Math.cos(camYaw) * liftPull
        );
        this.ufoCinematicCamLookAt.set(sample.vesselX, sample.vesselY + 0.3, sample.vesselZ);
      } else {
        const dist = (sample.phase === 'boarding' ? 8.2 : 9.4) * distScale;
        const elev = (sample.phase === 'boarding' ? 3.8 : 4.5) * distScale;
        this.ufoCinematicCamTargetPos.set(
          sample.cameraFocusX + Math.sin(camYaw) * dist,
          Math.max(site.padSurfaceY + 2.4, sample.cameraFocusY + elev),
          sample.cameraFocusZ + Math.cos(camYaw) * dist
        );
        this.ufoCinematicCamLookAt.set(sample.cameraFocusX, sample.cameraFocusY, sample.cameraFocusZ);
      }
      const camLerp = 1 - Math.exp(-3.8 * dt);
      this.camera.position.lerp(this.ufoCinematicCamTargetPos, camLerp);
      this.camera.lookAt(this.ufoCinematicCamLookAt);
    }

    if (this.lastPublishedUfoPhase !== sample.phase) {
      this.lastPublishedUfoPhase = sample.phase;
      this.syncUfoDomDataset();
      this.emitTelemetry();
      this.callbacks.onUniverseScaleChange?.(this.getUniverseScaleTelemetry());
    }
    return false;
  }

  private syncDockedVesselPose(dt: number, allowDockedInZone: boolean): void {
    if (!this.chronoVessel) return;
    const site = this.ufoFlightState.site;
    const zoneMatchesSite =
      allowDockedInZone &&
      this.ufoFlightState.phase === 'parked_on_ground' &&
      this.currentMode === site.id;

    if (!zoneMatchesSite) {
      if (!this.seamlessZoomActive && !this.isUfoSequenceActive()) {
        this.chronoVessel.root.visible = false;
        this.chronoVessel.root.matrixWorldAutoUpdate = false;
      }
      this.dockedChronoVesselVisible = false;
      if (this.nearParkedUfoCached) {
        this.nearParkedUfoCached = false;
        this.syncUfoDomDataset();
        this.emitTelemetry();
      }
      return;
    }

    const restY = computeUfoRestingY(site.padSurfaceY, CHRONO_VESSEL_ONE_TO_ONE_SCALE);
    this.dockedChronoVesselVisible = true;
    this.chronoVessel.setMode('chase_pod');
    this.chronoVessel.setPilotVisible(false);
    this.chronoVessel.setLandingGear(1.0);
    this.chronoVessel.setGroundedState(true, 0.04);
    this.chronoVessel.root.visible = true;
    this.chronoVessel.root.matrixWorldAutoUpdate = true;
    this.chronoVessel.root.position.set(site.padX, restY, site.padZ);
    this.chronoVessel.root.scale.setScalar(CHRONO_VESSEL_ONE_TO_ONE_SCALE);
    _vesselEuler.set(0, site.padYaw, 0);
    this.chronoVessel.root.quaternion.setFromEuler(_vesselEuler);
    this.chronoVessel.update(dt, 0, 0, 0);

    const nearNow = isNearParkedUfo(
      this.heroCapy.position.x,
      this.heroCapy.position.z,
      site.padX,
      site.padZ,
      UFO_TOUCH_BOARDING_RADIUS
    );
    if (nearNow !== this.nearParkedUfoCached) {
      this.nearParkedUfoCached = nearNow;
      this.syncUfoDomDataset();
      this.emitTelemetry();
    }
  }

  public triggerDash(): boolean {
    if (this.seamlessZoomActive || this.cosmicStage !== 'playing' || this.isAnatomyExplorerActive()) {
      return false;
    }
    if (this.heroDashCooldown > 0) return false;

    const hasGlowTail = this.stats.activeMutations.includes('glow_tail');
    this.heroDashCooldown = hasGlowTail ? 0.9 : 1.35;
    this.heroDashActiveTimer = 0.22;

    if (this.settings.cameraFollowBehind !== false) {
      const sign = this.isWalkingBackward ? -1 : 1;
      this.heroDashDirX = Math.sin(this.heroYaw) * sign;
      this.heroDashDirZ = Math.cos(this.heroYaw) * sign;
    } else if (Math.abs(this.moveInput.x) > 0.05 || Math.abs(this.moveInput.z) > 0.05) {
      const len = Math.hypot(this.moveInput.x, this.moveInput.z) || 1;
      this.heroDashDirX = this.moveInput.x / len;
      this.heroDashDirZ = this.moveInput.z / len;
    } else {
      this.heroDashDirX = Math.sin(this.heroYaw);
      this.heroDashDirZ = Math.cos(this.heroYaw);
    }

    this.heroVelocity.x += this.heroDashDirX * 14.5;
    this.heroVelocity.z += this.heroDashDirZ * 14.5;
    this.heroSoftSquashVel -= 1.6;
    AudioService.playDashWhoosh();
    NativeBridge.haptic('tick');

    if (this.vfxEngine) {
      this.vfxEngine.emitBurst(
        this.heroCapy.position.x,
        Math.max(0.3, this.heroCapy.position.y + 0.35),
        this.heroCapy.position.z,
        'citrus_burst',
        8,
        0x38bdf8
      );
    }
    this.emitTelemetry();
    return true;
  }

  public triggerGroundPound(): boolean {
    if (this.seamlessZoomActive || this.cosmicStage !== 'playing' || this.isAnatomyExplorerActive()) {
      return false;
    }
    if (this.isGroundPounding) return false;
    const isAirborne = !this.isGrounded && !this.isSwimmingInPool && this.heroLocalPos.y > 0.25;
    if (!isAirborne) return false;

    this.isGroundPounding = true;
    this.heroVelocity.y = -24.5;
    this.heroSoftSquashVel += 1.4;
    AudioService.playDashWhoosh();
    NativeBridge.haptic('tick');
    this.emitTelemetry();
    return true;
  }

  private handleGroundPoundImpact(wx: number, wy: number, wz: number, inWater: boolean): void {
    this.isGroundPounding = false;
    this.heroSoftSquashVel -= 2.8;
    this.addCameraTrauma(0.34);
    AudioService.playSplash();
    NativeBridge.haptic('success');

    if (this.vfxEngine) {
      this.vfxEngine.emitBurst(
        wx,
        Math.max(0.15, wy + 0.2),
        wz,
        'xpbd_launch',
        14,
        inWater ? 0x38bdf8 : 0xfacc15
      );
    }

    if (inWater && this.physicsBridge?.fluidSolver) {
      this.physicsBridge.fluidSolver.writeGpuWakeParams(
        wx,
        wz,
        24.0,
        this.gpuWakeParamsScratch
      );
      this.gpuEngine?.setGpuWakeParams(
        this.gpuWakeParamsScratch[0],
        this.gpuWakeParamsScratch[1],
        Math.max(0.14, this.gpuWakeParamsScratch[2]),
        1.0
      );
      if (this.homePool) {
        this.worldEnv.triggerPondSplashBurst(this.homePool, 10);
      }
    }

    // Scatter nearby rolling fruits & knock down 1 nearby tree fruit playfully
    if (this.currentMode === 'sanctuary') {
      for (let i = 0; i < this.physicsFruits.length; i++) {
        const f = this.physicsFruits[i];
        if (!f.active || f.inPond) continue;
        const dx = f.x - this.heroLocalPos.x;
        const dz = f.z - this.heroLocalPos.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.05 && d < 6.5) {
          const push = (1 - d / 6.5) * 6.5;
          f.vx += (dx / d) * push;
          f.vz += (dz / d) * push;
          f.vy += 2.2;
        }
      }
      for (let t = 0; t < this.sanctuaryTrees.length; t++) {
        const tr = this.sanctuaryTrees[t];
        if (Math.hypot(tr.x - this.heroLocalPos.x, tr.z - this.heroLocalPos.z) < 7.2) {
          this.bumpTreeAndSpawnFruits(tr, 0.5, 0.5);
          break;
        }
      }
    }

    this.registerArcadeCombo(inWater ? 'Splash Belly-Flop!' : 'Ground Pound!', 1);
    this.callbacks.onBountyEvent?.('ground_pound_splash', 1);
    this.callbacks.onModeNotification?.(
      inWater ? 'Belly-Flop Splash Wave! +1 DNA!' : 'Shockwave Belly-Flop! +1 DNA!'
    );
  }

  private applyFogSetting() {
    this.scene.fog = null;
  }

  private buildGpuConfigFromSettings(s: CapyGameSettings): GpuPipelineConfig {
    return {
      qualityPreset: s.gpuQualityPreset ?? 'high',
      postProcessingEnabled: s.gpuPostProcessing !== false,
      visualFilterPreset: s.gpuVisualFilter ?? 'natural_pbr',
      toneMapping: s.gpuToneMapping ?? 'agx',
      exposure: s.gpuExposure ?? 1.02,
      textureFilter: s.gpuTextureFilter ?? 'trilinear_aniso',
      anisotropyLevel: s.gpuAnisotropy ?? 8,
      shadowQuality: s.gpuShadowQuality ?? 'pcf_soft',
      shadowThrottleMode: 'full',
      antiAliasing: s.gpuAntiAliasing ?? 'msaa_fxaa',
      resolutionScale: s.gpuResolutionScale ?? 1.0,
      bloomEnabled: s.gpuBloomEnabled !== false,
      bloomStrength: s.gpuBloomStrength ?? 0.15,
      ssaoEnabled: s.gpuSsaoEnabled !== false,
      sharpenAmount: s.gpuSharpenAmount ?? 0.26,
      drawDistance: s.drawDistance ?? 650,
    };
  }

  private canPromoteShadowsOnHardware(): boolean {
    if (this.isSoftwareGl || this.adaptiveShadowPromotionLockedOut) return false;
    if (typeof navigator !== 'undefined' && /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent)) {
      return false;
    }
    return true;
  }

  private buildEffectiveGpuConfig(s: CapyGameSettings, mitigationLevel: number): GpuPipelineConfig {
    const out = this.effectiveGpuConfigScratch;
    out.qualityPreset = s.gpuQualityPreset ?? 'high';
    out.postProcessingEnabled = s.gpuPostProcessing !== false;
    out.visualFilterPreset = s.gpuVisualFilter ?? 'natural_pbr';
    out.toneMapping = s.gpuToneMapping ?? 'agx';
    out.exposure = s.gpuExposure ?? 1.02;
    out.textureFilter = s.gpuTextureFilter ?? 'trilinear_aniso';
    out.anisotropyLevel = s.gpuAnisotropy ?? 8;
    out.shadowQuality = s.gpuShadowQuality ?? 'pcf_soft';
    out.shadowThrottleMode = 'full';
    out.antiAliasing = s.gpuAntiAliasing ?? 'msaa_fxaa';
    out.resolutionScale = s.gpuResolutionScale ?? 1.0;
    out.bloomEnabled = s.gpuBloomEnabled !== false;
    out.bloomStrength = s.gpuBloomStrength ?? 0.15;
    out.ssaoEnabled = s.gpuSsaoEnabled !== false;
    out.sharpenAmount = s.gpuSharpenAmount ?? 0.26;
    out.drawDistance = s.drawDistance ?? 650;

    if (mitigationLevel !== 0 && s.lock60FpsGovernor !== false) {
      const allowPromotion = !this.isSoftwareGl;
      const allowShadowPromotion = this.canPromoteShadowsOnHardware();
      const m = computeAdaptiveGpuMitigation(
        out,
        s.autoCapyLod !== false,
        s.manualCapyLodTier ?? 3,
        mitigationLevel,
        this.adaptiveMitigationResult,
        allowPromotion,
        allowShadowPromotion
      );
      out.postProcessingEnabled = m.postProcessingEnabled;
      out.ssaoEnabled = m.ssaoEnabled;
      out.bloomEnabled = m.bloomEnabled;
      if (m.bloomStrength !== undefined) {
        out.bloomStrength = m.bloomStrength;
      }
      out.shadowQuality = m.shadowQuality;
      out.shadowThrottleMode = m.shadowThrottleMode ?? 'full';
      out.antiAliasing = m.antiAliasing;
      out.resolutionScale = m.resolutionScale;
    } else {
      this.adaptiveMitigationResult.level = 0;
      this.adaptiveMitigationResult.maxCapyLodTier = s.autoCapyLod !== false ? 3 : (s.manualCapyLodTier ?? 3);
      this.adaptiveMitigationResult.disabledFeatures.length = 0;
      if (this.adaptiveMitigationResult.promotedFeatures) {
        this.adaptiveMitigationResult.promotedFeatures.length = 0;
      }
    }
    return out;
  }

  public static getPresetPatchForGpuQuality(preset: GpuQualityPreset): Partial<CapyGameSettings> {
    return getPresetPatchForGpuQuality(preset);
  }

  public updateSettings(newSettings: CapyGameSettings) {
    const prevManualTime = this.settings.timeOfDayHours ?? 9.5;
    const prevCamDist = this.settings.cameraDistance ?? 1.0;
    const prevCapytorioCam = this.getCapytorioCameraMode();
    const manualTimeChanged =
      typeof newSettings.timeOfDayHours === 'number' &&
      Math.abs(newSettings.timeOfDayHours - prevManualTime) > 0.01;
    this.settings = newSettings;
    if (Math.abs((newSettings.cameraDistance ?? 1.0) - prevCamDist) > 0.001) {
      this.capytorioObliqueZoomDist = THREE.MathUtils.clamp(
        newSettings.cameraDistance ?? 1.0,
        CAPYTORIO_ANATOMY_ZOOM_MIN_DIST,
        Math.max(CAPYTORIO_ORBIT_HANDOFF_DIST, CAPYTORIO_WALK_MAX_ZOOM_DIST)
      );
    }
    const nextCapytorioCam = this.getCapytorioCameraMode();
    if (nextCapytorioCam !== prevCapytorioCam && this.currentMode === 'capytorio') {
      this.setCapytorioCameraMode(nextCapytorioCam);
    }
    const nextBeltSpill = Boolean(newSettings.capytorioBeltEndSpill);
    const nextFreeBuild = Boolean(newSettings.capytorioFreeBuildMode);
    const nextPeacefulDogs = Boolean(newSettings.capytorioPeacefulSausageDogs);
    const nextMaxDogLength = newSettings.capytorioMaxSausageDogLength ?? 24;
    if (this.capytorioEngine) {
      let capytorioSettingChanged = false;
      if (this.capytorioEngine.beltEndSpillEnabled !== nextBeltSpill) {
        this.capytorioEngine.beltEndSpillEnabled = nextBeltSpill;
        capytorioSettingChanged = true;
      }
      if (this.capytorioEngine.freeBuildMode !== nextFreeBuild) {
        this.capytorioEngine.freeBuildMode = nextFreeBuild;
        capytorioSettingChanged = true;
      }
      if (this.capytorioEngine.sausageDogSystem?.isPeacefulMode() !== nextPeacefulDogs) {
        this.capytorioEngine.setPeacefulSausageDogs(nextPeacefulDogs);
        capytorioSettingChanged = true;
      }
      if (this.capytorioEngine.maxSausageDogLength !== nextMaxDogLength) {
        this.capytorioEngine.setMaxSausageDogLength(nextMaxDogLength);
        capytorioSettingChanged = true;
      }
      const nextBioSettings = this.buildCapytorioBioWorldSettings(newSettings);
      const curBio = this.capytorioEngine.bioSettings;
      if (
        curBio.visualTheme !== nextBioSettings.visualTheme ||
        curBio.honeyFuel !== nextBioSettings.honeyFuel ||
        curBio.dogWorkShifts !== nextBioSettings.dogWorkShifts ||
        curBio.dogLeashMining !== nextBioSettings.dogLeashMining ||
        curBio.rippleOrePhysics !== nextBioSettings.rippleOrePhysics ||
        curBio.deepDigQuality !== nextBioSettings.deepDigQuality ||
        curBio.beeConstruction !== nextBioSettings.beeConstruction
      ) {
        this.applyCapytorioBioSettingsToLoadedSurfaces(nextBioSettings);
        capytorioSettingChanged = true;
      }
      if (capytorioSettingChanged) {
        this.emitCapytorioSnapshot();
      }
    }
    if (this.capytorioRenderer) {
      this.capytorioRenderer.setVisualTheme(
        newSettings.capytorioVisualTheme === 'classic' ? 'classic' : 'bio'
      );
      if (newSettings.capytorioLod) {
        this.capytorioRenderer.setLodSettings(newSettings.capytorioLod);
      }
    }
    this.performanceLog.lock60FpsEnabled = newSettings.lock60FpsGovernor !== false;
    this.performanceLog.fpsTarget = newSettings.fpsTarget ?? 60;
    this.performanceLog.maxFpsLimit = newSettings.maxFpsLimit ?? 60;
    this.flightTrajectory = newSettings.flightTrajectory === 'straight' ? 'straight' : 'spiral';

    // Reset adaptive degradation & headroom promotion whenever user explicitly changes graphics/FPS settings
    this.adaptiveMitigationLevel = 0;
    this.adaptiveLowPerfStreak = 0;
    this.adaptiveRecoveryAccumSec = 0;
    this.adaptivePromotionAccumSec = 0;
    this.pendingAdaptiveGpuConfig = null;
    this.performanceLog.activeGovernorTier = 0;
    this.performanceLog.disabledFeatures = [];
    this.performanceLog.promotedFeatures = [];
    this.performanceLog.notifyTransitionWarmup(2);

    this.camera.fov = newSettings.fov || 58;
    this.camera.updateProjectionMatrix();
    this.applyFogSetting();
    this.gpuEngine?.applyConfig(this.buildEffectiveGpuConfig(newSettings, 0));
    this.gpuEngine?.render();
    if (!newSettings.autoCapyLod && newSettings.manualCapyLodTier !== undefined) {
      this.applyGlobalCapyLodTier(newSettings.manualCapyLodTier);
    } else if (newSettings.autoCapyLod !== false && this.currentCapyLodTier < 3) {
      this.applyGlobalCapyLodTier(3);
    }
    if (
      this.worldEnv &&
      (this.cosmicStage === 'playing' ||
        this.cosmicStage === 'capy_selection' ||
        this.seamlessZoomActive)
    ) {
      if (manualTimeChanged && typeof newSettings.timeOfDayHours === 'number') {
        const prevCaster = this.worldEnv.activeShadowCaster;
        this.worldEnv.timeOfDayHours = ((newSettings.timeOfDayHours % 24) + 24) % 24;
        const nextPhaseIsNight =
          this.worldEnv.timeOfDayHours < 3.6 || this.worldEnv.timeOfDayHours >= 20.4;
        if ((prevCaster === 'sun') === nextPhaseIsNight) {
          this.performanceLog.notifyTransitionWarmup(4);
        }
      }
      const isPerfMode = newSettings.gpuQualityPreset === 'performance';
      const exposureScale = (this.settings.gpuExposure ?? 1.12) / 1.12;
      this.worldEnv.tickAtmosphereAndWeather(
        0.016,
        this.settings.dayNightAutoCycle !== false,
        this.settings.timeOfDayHours ?? 9.5,
        this.settings.weatherMode ?? 'auto',
        this.heroCapy.position.x,
        this.heroCapy.position.z,
        this.scene,
        this.renderer,
        false,
        this.homePool?.lanternLight,
        exposureScale,
        this.proceduralConfig.world.dayCycleSpeed ?? 1.0,
        this.proceduralConfig.graphics.fogDensity ?? 1.0,
        isPerfMode,
        this.camera.position.x,
        this.camera.position.y,
        this.camera.position.z
      );
      this.updateBioluminescentNightGlow();
      if (manualTimeChanged && this.gpuEngine) {
        this.gpuEngine.updateLightingAndShadowCascade(
          0.016,
          this.heroCapy.position.x,
          this.heroCapy.position.y,
          this.heroCapy.position.z,
          0,
          !this.seamlessZoomActive || this.currentLogScaleMeters <= 3.1,
          this.worldEnv.currentNightFactor,
          this.worldEnv.currentSunDir,
          this.worldEnv.currentMoonDir,
          this.worldEnv.activeShadowCaster,
          this.worldEnv.getDayPhaseLabel(),
          this.worldEnv.timeOfDayHours,
          this.worldEnv.currentIblEnvIntensity
        );
      }
    }
    this.applySurfaceDrawDistanceAndCulling(
      this.cosmicStage === 'playing' ||
        this.cosmicStage === 'capy_selection' ||
        (this.seamlessZoomActive && this.currentLogScaleMeters <= 3.1)
    );
    if (manualTimeChanged) {
      this.invalidateZoomThumbnails('capybara_forest');
    }
    this.emitTelemetry();
  }

  private applySurfaceDrawDistanceAndCulling(isSurfaceVisible: boolean): void {
    const isPerfMode = this.settings.gpuQualityPreset === 'performance';
    const drawDist = this.settings.drawDistance ?? 650;
    const farInfo = computeEffectiveCameraFar(
      drawDist,
      this.settings.gpuQualityPreset ?? 'high',
      isSurfaceVisible,
      this.currentLogScaleMeters
    );

    const activeFlightMode: 'sanctuary' | 'capytorio' = this.autoLandAtForestPending
      ? this.autoLandTargetMode
      : this.lastLaunchSourceMode;
    const suppressArchipelagoForCapytorio =
      (this.seamlessZoomActive &&
        (this.autoLandAtForestPending || this.orbitalAscentFromSurfaceActive) &&
        activeFlightMode === 'capytorio') ||
      this.currentMode === 'capytorio';

    const targetCapytorioAltRadius =
      this.ufoFlightState.phase === 'air_flight'
        ? this.ufoLiveAltPoseScratch.altitudeRadius
        : this.capytorioObliqueZoomDist * CAPYTORIO_OBLIQUE_BASE_RADIUS_M;
    const liveCamAltY = Math.max(0, this.camera.position.y);
    const activeCapytorioAltRadius = Math.max(targetCapytorioAltRadius, liveCamAltY);
    const viewingSpacePlatform =
      isSurfaceVisible &&
      this.cosmicStage === 'playing' &&
      !this.seamlessZoomActive &&
      this.isViewingCapytorioSpacePlatform();

    if (viewingSpacePlatform) {
      const desiredNear = Math.max(0.08, Math.min(2.0, activeCapytorioAltRadius * 0.008));
      const desiredFar = Math.max(farInfo.cameraFar, activeCapytorioAltRadius * 64.0, 28000);
      if (
        Math.abs(this.camera.near - desiredNear) > desiredNear * 0.08 ||
        Math.abs(this.camera.far - desiredFar) > Math.max(1.0, desiredFar * 0.05)
      ) {
        this.camera.near = desiredNear;
        this.camera.far = desiredFar;
        this.camera.updateProjectionMatrix();
      }
      this.setSkyDomeAlpha(0);
      this.setSceneBackgroundHex(0x02040a);
      if (this.worldEnv) {
        this.worldEnv.mountainMesh.visible = false;
        this.worldEnv.cloudGroup.visible = false;
      }
      if (this.oceanMesh) {
        this.oceanMesh.visible = false;
      }
      this.archipelagoStructuresGroup.visible = false;
      this.archipelagoStructuresGroup.matrixWorldAutoUpdate = false;
      if (this.seamlessUniverse) {
        this.seamlessUniverse.forestGroveGroup.visible = false;
        this.seamlessUniverse.forestGroveGroup.matrixWorldAutoUpdate = false;
      }
      return;
    }

    if (this.spacePlatformLightingActive) {
      this.restorePlanetaryLightingAfterSpacePlatform();
    }

    const isCapytorioObliqueHighAlt =
      isSurfaceVisible &&
      this.cosmicStage === 'playing' &&
      !this.seamlessZoomActive &&
      !this.heroAnatomyCameraState.active &&
      this.currentMode === 'capytorio' &&
      this.getCapytorioCameraMode() === 'oblique' &&
      activeCapytorioAltRadius > 55;

    if (isCapytorioObliqueHighAlt) {
      const pose =
        this.ufoFlightState.phase === 'air_flight'
          ? this.ufoLiveAltPoseScratch
          : evaluateCapytorioAltitudePose(activeCapytorioAltRadius / CAPYTORIO_OBLIQUE_BASE_RADIUS_M);
      // Keep camera.near <= 4m during UFO air flight so the close-to-camera UFO (20..36m away) never near-clips
      const desiredNear =
        this.ufoFlightState.phase === 'air_flight'
          ? Math.max(0.25, Math.min(pose.altitudeRadius * 0.004, 4.0))
          : Math.max(0.08, pose.altitudeRadius * 0.012);
      const desiredFar = Math.max(farInfo.cameraFar, pose.altitudeRadius * 36.0);
      if (
        Math.abs(this.camera.near - desiredNear) > desiredNear * 0.08 ||
        Math.abs(this.camera.far - desiredFar) > Math.max(1.0, desiredFar * 0.05)
      ) {
        this.camera.near = desiredNear;
        this.camera.far = desiredFar;
        this.camera.updateProjectionMatrix();
      }
      // Keep 10m..32km 100% genuine Factorio clipmaps + drifting clouds before activating orbital globe
      this.capytorioPlanetFadeActive = pose.altitudeRadius > CAPYTORIO_HIGH_ALT_GLOBE_ACTIVATE_M;
      const skyAlpha = 1.0 - smoothstep01(3.85, 4.95, pose.logAlt);
      this.setSkyDomeAlpha(skyAlpha);
      if (this.worldEnv) {
        this.worldEnv.skyMesh.position.set(this.camera.position.x, 0, this.camera.position.z);
        this.worldEnv.skyMesh.scale.setScalar(Math.max(1.0, (desiredFar * 0.72) / 720));
        this.worldEnv.mountainMesh.visible = false;
        this.worldEnv.cloudGroup.visible = false;
      }
      if (this.oceanMesh) {
        this.oceanMesh.visible = !suppressArchipelagoForCapytorio && pose.logAlt <= 3.65;
        if (this.oceanMesh.visible) {
          this.oceanMesh.position.x = Math.round(this.camera.position.x / 32) * 32;
          this.oceanMesh.position.z = Math.round(this.camera.position.z / 32) * 32;
        }
      }
      this.archipelagoStructuresGroup.visible = !suppressArchipelagoForCapytorio;
      this.archipelagoStructuresGroup.matrixWorldAutoUpdate = !suppressArchipelagoForCapytorio;
      if (this.seamlessUniverse) {
        this.seamlessUniverse.forestGroveGroup.visible = false;
        this.seamlessUniverse.forestGroveGroup.matrixWorldAutoUpdate = false;
      }
    } else {
      if (this.capytorioPlanetFadeActive && !this.seamlessZoomActive) {
        this.capytorioPlanetFadeActive = false;
        if (this.camera.near !== 0.1) {
          this.camera.near = 0.1;
          this.camera.far = farInfo.cameraFar;
          this.camera.updateProjectionMatrix();
        }
        if (this.cosmicStage === 'playing' || this.cosmicStage === 'capy_selection') {
          this.setSkyDomeAlpha(1.0);
          this.setSceneBackgroundHex(
            this.currentMode === 'sanctuary' || this.currentMode === 'capytorio'
              ? (this.activeBiome?.skyHex ?? 0x38bdf8)
              : 0x38bdf8
          );
        }
        if (this.oceanMesh) {
          this.oceanMesh.visible = isSurfaceVisible && !suppressArchipelagoForCapytorio;
        }
        this.seamlessUniverse?.hide();
      }

      const heroNearDist = this.heroCapy
        ? Math.hypot(
            this.camera.position.x - this.heroCapy.position.x,
            this.camera.position.y - (this.heroCapy.position.y + 0.78),
            this.camera.position.z - this.heroCapy.position.z
          )
        : 10;
      const nearRefDist =
        this.heroAnatomyCameraState.active && !this.seamlessZoomActive
          ? Math.min(
              heroNearDist,
              this.heroAnatomyCameraState.radiusM * Math.max(0.5, this.heroCapy?.scale.y || 1)
            )
          : heroNearDist;
      const desiredSurfaceNear =
        !this.seamlessZoomActive && nearRefDist < 4.2
          ? Math.max(0.012, Math.min(0.1, nearRefDist * 0.022))
          : 0.1;
      if (!this.seamlessZoomActive) {
        if (
          Math.abs(this.camera.far - farInfo.cameraFar) > 0.5 ||
          Math.abs(this.camera.near - desiredSurfaceNear) > 0.002
        ) {
          this.camera.near = desiredSurfaceNear;
          this.camera.far = farInfo.cameraFar;
          this.camera.updateProjectionMatrix();
        }
      }

      if (this.worldEnv) {
        this.worldEnv.skyMesh.position.set(this.camera.position.x, 0, this.camera.position.z);
        if (!this.seamlessZoomActive) {
          this.worldEnv.skyMesh.scale.setScalar(farInfo.skyScale);
        }
        // Forest World sits on the opposite hemisphere: never render Sanctuary's mountain ring on Capytorio's map
        this.worldEnv.mountainMesh.visible =
          isSurfaceVisible &&
          farInfo.showMountains &&
          !suppressArchipelagoForCapytorio &&
          this.currentMode !== 'capytorio';
        this.worldEnv.cloudGroup.visible = false;
      }

      if (this.oceanMesh) {
        const showOcean = isSurfaceVisible && !suppressArchipelagoForCapytorio;
        this.oceanMesh.visible = showOcean;
        if (showOcean) {
          this.oceanMesh.position.x = Math.round(this.camera.position.x / 32) * 32;
          this.oceanMesh.position.z = Math.round(this.camera.position.z / 32) * 32;
        }
      }
      const showArchStructures = isSurfaceVisible && !suppressArchipelagoForCapytorio;
      this.archipelagoStructuresGroup.visible = showArchStructures;
      this.archipelagoStructuresGroup.matrixWorldAutoUpdate = showArchStructures;

      if (this.seamlessUniverse) {
        // forestGroveGroup is the Infinite Zoom woodland transition glade; during ground Forest
        // gameplay Sanctuary already renders its own trees/capys, so keep forestGroveGroup culled.
        const showForestGrove =
          isSurfaceVisible &&
          !suppressArchipelagoForCapytorio &&
          (this.currentMode !== 'capytorio' || this.zoneTransition.active) &&
          this.seamlessZoomActive &&
          this.currentLogScaleMeters >= -0.85 &&
          this.currentLogScaleMeters <= 3.1;
        this.seamlessUniverse.forestGroveGroup.visible = showForestGrove;
        this.seamlessUniverse.forestGroveGroup.matrixWorldAutoUpdate = showForestGrove;
      }
    }

    if (isSurfaceVisible && this.cosmicStage === 'playing' && !this.seamlessZoomActive) {
      if (!this.zoneTransition.active) {
        const camX = this.camera.position.x;
        const camZ = this.camera.position.z;
        const districtDrawDist = Math.min(drawDist, 66);

        const visSanctuary =
          !suppressArchipelagoForCapytorio &&
          shouldRenderDistrict(
            ZONE_LOCATIONS.sanctuary.x,
            ZONE_LOCATIONS.sanctuary.z,
            40,
            camX,
            camZ,
            districtDrawDist,
            this.currentMode === 'sanctuary'
          );
        const visSpore =
          !suppressArchipelagoForCapytorio &&
          shouldRenderDistrict(
            ZONE_LOCATIONS.spore.x,
            ZONE_LOCATIONS.spore.z,
            44,
            camX,
            camZ,
            districtDrawDist,
            this.currentMode === 'spore'
          );
        const visCapytorio = this.currentMode === 'capytorio';
        const visRunner =
          !suppressArchipelagoForCapytorio &&
          shouldRenderDistrict(
            ZONE_LOCATIONS.runner.x,
            ZONE_LOCATIONS.runner.z - 43,
            64,
            camX,
            camZ,
            districtDrawDist,
            this.currentMode === 'runner'
          );
        const visFallGuys =
          !suppressArchipelagoForCapytorio &&
          shouldRenderDistrict(
            ZONE_LOCATIONS.fallguys.x,
            ZONE_LOCATIONS.fallguys.z - 28,
            48,
            camX,
            camZ,
            districtDrawDist,
            this.currentMode === 'fallguys'
          );

        // Proximity-triggered lazy district hydration when walking toward neighboring districts
        if (this.forestBuildersMod) {
          let hydratedNeighbor = false;
          if (visSanctuary && !this.sanctuaryBuilt) {
            this.ensureSanctuaryBuilt();
            hydratedNeighbor = true;
          }
          if (visSpore && !this.sporeBuilt) {
            this.ensureSporeBuilt();
            hydratedNeighbor = true;
          }
          if (visRunner && !this.runnerBuilt) {
            this.ensureRunnerBuilt();
            hydratedNeighbor = true;
          }
          if (visFallGuys && !this.fallGuysBuilt) {
            this.ensureFallGuysBuilt();
            hydratedNeighbor = true;
          }
          if (hydratedNeighbor && this.physicsInitialized) {
            this.syncWorldPhysicsColliders();
          }
        }

        this.sanctuaryGroup.visible = visSanctuary && this.sanctuaryBuilt;
        this.sanctuaryGroup.matrixWorldAutoUpdate = this.sanctuaryGroup.visible;
        this.sporeGroup.visible = visSpore && this.sporeBuilt;
        this.sporeGroup.matrixWorldAutoUpdate = this.sporeGroup.visible;
        this.capytorioGroup.visible = visCapytorio;
        this.capytorioGroup.matrixWorldAutoUpdate = visCapytorio;
        this.runnerGroup.visible = visRunner && this.runnerBuilt;
        this.runnerGroup.matrixWorldAutoUpdate = this.runnerGroup.visible;
        this.fallGuysGroup.visible = visFallGuys && this.fallGuysBuilt;
        this.fallGuysGroup.matrixWorldAutoUpdate = this.fallGuysGroup.visible;
      } else if (suppressArchipelagoForCapytorio) {
        this.sanctuaryGroup.visible = false;
        this.sanctuaryGroup.matrixWorldAutoUpdate = false;
        this.sporeGroup.visible = false;
        this.sporeGroup.matrixWorldAutoUpdate = false;
        this.runnerGroup.visible = false;
        this.runnerGroup.matrixWorldAutoUpdate = false;
        this.fallGuysGroup.visible = false;
        this.fallGuysGroup.matrixWorldAutoUpdate = false;
      }
    }
  }

  private buildSharedArchipelagoBase() {
    this.forestBuildersMod?.buildSharedArchipelagoBaseOnHost(this.getForestBuilderHost());
  }

  public switchMode(mode: PlayStyle, instant: boolean = false) {
    if (this.disposed) return;
    if (mode !== 'capytorio' && this.simLabSandboxActive) {
      this.exitCapytorioSimLabSandbox({ restoreMode: false });
    }
    this.performanceLog.notifyTransitionWarmup(8);
    this.adaptiveLowPerfStreak = 0;
    if (mode === 'capytorio') {
      this.forestHydrationCancel?.();
      this.forestHydrationCancel = null;
      this.activeOrbitalPlanetId = this.activeCapytorioPlanetId;
    } else {
      this.activeOrbitalPlanetId = 'earth';
    }
    this.capytorioAutoLandAirDiveActive = false;
    this.capytorioAutoLandAirDiveElapsedSec = 0;
    this.capytorioWalkHomeFastDiveHeld = false;
    this.ensureSurfaceReadyForMode(mode, this.cosmicStage);
    if (mode !== 'sanctuary' && this.placementGhost.active) {
      this.cancelBuildingPlacementGhost();
    }
    if (mode !== 'fallguys' && this.yuzuGhostRunActive) {
      this.yuzuGhostRunActive = false;
      this.yuzuGhostRunElapsedSec = 0;
      this.yuzuGhostRecorder.stopRun();
    }
    const prevWorldPos = _samplePos.copy(this.heroCapy.position);
    const prevMode = this.currentMode;
    this.currentMode = mode;
    if (prevMode === 'capytorio' && mode !== 'capytorio') {
      this.flushCapytorioAutosave();
    }
    if (mode !== 'capytorio') {
      AudioService.updateCapytorioAmbient(0, 0, false);
      AudioService.updateCapytorioBioBeeHum(0, false, false);
    }
    this.physicsBridge?.setActiveDistrict(mode);

    // Strictly isolate standalone Capytorio from unified Forest Games island meshes, ocean & mountains
    const showForestIsland = mode !== 'capytorio';
    this.worldBaseGroup.visible = true;
    this.worldBaseGroup.matrixWorldAutoUpdate = true;
    if (this.oceanMesh) {
      this.oceanMesh.visible = showForestIsland;
    }
    this.archipelagoStructuresGroup.visible = showForestIsland;
    this.archipelagoStructuresGroup.matrixWorldAutoUpdate = showForestIsland;
    if (this.worldEnv) {
      const switchFarInfo = computeEffectiveCameraFar(
        this.settings.drawDistance ?? 650,
        this.settings.gpuQualityPreset ?? 'high',
        true,
        this.currentLogScaleMeters
      );
      this.worldEnv.mountainMesh.visible = showForestIsland && switchFarInfo.showMountains;
    }
    this.sanctuaryGroup.visible = showForestIsland && mode === 'sanctuary' && this.sanctuaryBuilt;
    this.sanctuaryGroup.matrixWorldAutoUpdate = this.sanctuaryGroup.visible;
    this.sporeGroup.visible = showForestIsland && mode === 'spore' && this.sporeBuilt;
    this.sporeGroup.matrixWorldAutoUpdate = this.sporeGroup.visible;
    this.capytorioGroup.visible = !showForestIsland;
    this.capytorioGroup.matrixWorldAutoUpdate = !showForestIsland;
    this.runnerGroup.visible = showForestIsland && mode === 'runner' && this.runnerBuilt;
    this.runnerGroup.matrixWorldAutoUpdate = this.runnerGroup.visible;
    this.fallGuysGroup.visible = showForestIsland && mode === 'fallguys' && this.fallGuysBuilt;
    this.fallGuysGroup.matrixWorldAutoUpdate = this.fallGuysGroup.visible;
    if (this.seamlessUniverse) {
      this.seamlessUniverse.forestGroveGroup.visible = false;
      this.seamlessUniverse.forestGroveGroup.matrixWorldAutoUpdate = false;
    }

    this.heroVelocity.set(0, 0, 0);
    this.pointerTargetX = null;
    this.heroCapy.scale.setScalar(1.0);
    this.heroCapy.visible = true;
    this.heroCapy.matrixWorldAutoUpdate = true;
    resetWaterSwimState(this.heroWaterSwimState);
    resetUndergroundBeltTransitState(this.heroTunnelTransit);
    resetInserterHeroPickupState(this.heroInserterPickup);
    this.heroInserterIdleTimer = 0;
    this.heroLastHandledInserterId = -1;
    if (this.capytorioEngine) {
      this.capytorioEngine.heroPlayfulInserterPose.active = false;
      this.capytorioEngine.heroPlayfulInserterPose.inserterId = -1;
    }
    this.heroTunnelDustTimer = 0;
    if (this.heroCapy.userData.head) {
      this.heroCapy.userData.head.rotation.set(0, 0, 0);
    }
    this.portalCooldown = 2.0;

    if (mode !== 'capytorio' && !this.isUfoSequenceActive()) {
      this.hideUfoLandingReticle();
      this.ufoAirFlightTargetX = null;
      this.ufoAirFlightTargetZ = null;
      this.ufoFlyingHomeActive = false;
      this.ufoCanEnterOrbitCached = false;
      this.dockedChronoVesselVisible = false;
      this.nearParkedUfoCached = false;
      if (this.chronoVessel) {
        this.chronoVessel.root.visible = false;
        this.chronoVessel.root.matrixWorldAutoUpdate = false;
      }
      this.syncUfoDomDataset();
    }

    if (mode === 'sanctuary') {
      this.heroLocalPos.set(0, 0, 4);
      this.heroYaw = Math.PI;
      this.setSceneBackgroundHex(this.activeBiome?.skyHex ?? 0x38bdf8);
      this.syncDachshundVisibility();
      this.resetDachshundTrail();
      this.updateDachshundTransforms(0);
      this.callbacks.onModeNotification?.(
        'Bump matching citrus trees to shake fruits loose · Eat fitting fruits to grow · Roam the unified island into Lagoon, Stampede & Yuzu Mountain!'
      );
    } else if (mode === 'spore') {
      this.syncDachshundVisibility();
      this.heroLocalPos.set(0, 0, 0);
      this.heroYaw = Math.PI;
      this.setSceneBackgroundHex(0x0ea5e9);
      this.resetSporeGame();
      this.callbacks.onModeNotification?.(
        'Moved to Spore Lagoon (-110, -110) • Eat Yuzu Plankton & DNA Helixes to grow!'
      );
    } else if (mode === 'capytorio') {
      if (this.capytorioObliqueZoomDist > 2.2) {
        this.resetCapytorioZoomToGroundLevel();
      }
      if (!this.isUfoSequenceActive()) {
        setParkedOnGroundImmediate(
          this.ufoFlightState,
          this.getActiveLandingSite('capytorio'),
          CHRONO_VESSEL_ONE_TO_ONE_SCALE
        );
        this.syncUfoDomDataset();
      }
      this.syncDachshundVisibility();
      this.heroLocalPos.set(0, 0, 4.35);
      this.heroYaw = Math.PI;
      this.setSceneBackgroundHex(this.activeBiome?.skyHex ?? 0x38bdf8);
      if (this.capytorioEngine) {
        const initPose = evaluateCapytorioAltitudePose(this.capytorioObliqueZoomDist);
        this.ensureCapytorioRenderer()?.sync(
          this.capytorioEngine,
          CAPYTORIO_WORLD_ORIGIN_X,
          CAPYTORIO_WORLD_ORIGIN_Z + 4.35,
          0.016,
          this.worldEnv?.elapsedSeconds ?? 0,
          true,
          this.getCapytorioCameraMode() === 'oblique' ? initPose.altitudeRadius : 26
        );
        this.emitCapytorioSnapshot();
      } else {
        void this.ensureCapytorioLoaded();
      }
      this.callbacks.onModeNotification?.(
        'Capytorio Frontier (+1200, 0) • Blank infinite ore field! Click to place Drills [1], Belts [2], Furnaces [4] & Generators [6].'
      );
    } else if (mode === 'runner') {
      this.heroLocalPos.set(0, 0, 0);
      this.heroYaw = Math.PI;
      this.setSceneBackgroundHex(0x38bdf8);
      this.resetRunnerGame();
      this.callbacks.onModeNotification?.(
        'Moved to Number Stampede (-110, +135) • Steer through + and × gates to multiply your herd!'
      );
    } else if (mode === 'fallguys') {
      this.heroLocalPos.set(0, 0.6, 0);
      this.heroYaw = Math.PI;
      this.setSceneBackgroundHex(0x60a5fa);
      this.resetFallGuysGame(false);
      this.callbacks.onModeNotification?.(
        'Moved to Yuzu Mountain (+110, +135) • Race rival Capys past hammers & see-saws to the Crown!'
      );
    }

    this.heroCapy.rotation.set(0, this.heroYaw, 0);

    const zone = ZONE_LOCATIONS[mode];
    const targetWorldPos = _tempVec3.set(
      zone.x + this.heroLocalPos.x,
      this.heroLocalPos.y,
      zone.z + this.heroLocalPos.z
    );

    if (!instant && prevWorldPos.distanceTo(targetWorldPos) > 5) {
      this.zoneTransition.active = true;
      this.zoneTransition.elapsed = 0;
      this.zoneTransition.fromWorldPos.copy(prevWorldPos);
      this.zoneTransition.toWorldPos.copy(targetWorldPos);
    } else {
      this.zoneTransition.active = false;
      this.heroCapy.position.copy(targetWorldPos);
      this.snapCameraToCurrentZone();
    }

    this.syncDistrictNpcVisibility();
    if (this.cosmicStage === 'playing') {
      this.applySurfaceDrawDistanceAndCulling(true);
    }

    this.emitTelemetry();
    if (this.cosmicStage === 'playing') {
      if (!this.isSoftwareGl) {
        this.tick(0.016);
      } else if (instant) {
        this.renderImmediateFrame(0.016);
      }
    }
  }

  public renderImmediateFrame(dt: number = 0.016): void {
    if (this.disposed) return;
    if (this.cosmicStage === 'playing') {
      this.applySurfaceDrawDistanceAndCulling(true);
      if (this.homePool) {
        _cachedPoolSpec.x = this.homePool.centerX;
        _cachedPoolSpec.z = this.homePool.centerZ;
        _cachedPoolSpec.radius = this.homePool.basinRadius;
      }
      const heroGroundY = sampleContiguousGroundY(
        this.heroCapy.position.x,
        this.heroCapy.position.z,
        this.homePool ? _cachedPoolSpec : null,
        this.physicsBridge?.getSeeSawTiltAngle() ?? 0,
        this.currentMode
      );
      this.gpuEngine?.updateLightingAndShadowCascade(
        dt,
        this.heroCapy.position.x,
        this.heroCapy.position.y,
        this.heroCapy.position.z,
        heroGroundY,
        this.heroCapy.visible,
        this.worldEnv.currentNightFactor,
        this.worldEnv.currentSunDir,
        this.worldEnv.currentMoonDir,
        this.worldEnv.activeShadowCaster,
        this.worldEnv.getDayPhaseLabel(),
        this.worldEnv.timeOfDayHours,
        this.worldEnv.currentIblEnvIntensity
      );
      this.updateHeadLineOfSightTransparency(dt);
    }
    this.renderSceneFrame(dt);
  }

  private snapCameraToCurrentZone() {
    const zone = ZONE_LOCATIONS[this.currentMode];
    const wx = zone.x + this.heroLocalPos.x;
    const wy = this.heroLocalPos.y;
    const wz = zone.z + this.heroLocalPos.z;
    const distScale = this.settings.cameraDistance || 1.0;
    this.mouselookLastActiveTimeMs = -100000;

    if (this.currentMode === 'capytorio') {
      if (this.getCapytorioCameraMode() === 'oblique') {
        const pose = evaluateCapytorioAltitudePose(this.capytorioObliqueZoomDist);
        this.surfaceCamYaw = Math.PI;
        this.surfaceCamPitch = pose.pitchRad;
        this.camera.position.set(wx, wy + pose.dy, wz + pose.dz);
        this.camera.lookAt(wx, wy + 0.15, wz);
        this.syncCapytorioHighAltitudePlanetSurface(0.016, wx, wy, wz, pose);
      } else {
        this.surfaceCamYaw = Math.PI;
        this.surfaceCamPitch = 0.66;
        this.camera.position.set(wx, wy + 13.5 * distScale, wz + 16.5 * distScale);
        this.camera.lookAt(wx, wy + 0.5, wz - 2.0);
        if (!this.seamlessZoomActive && this.capytorioPlanetFadeActive) {
          this.capytorioPlanetFadeActive = false;
          this.seamlessUniverse?.hide();
        }
      }
    } else if (this.currentMode === 'runner') {
      this.surfaceCamYaw = Math.PI;
      this.surfaceCamPitch = 0.46;
      this.camera.position.set(wx, wy + 5.8 * distScale, wz + 10.2 * distScale);
      this.camera.lookAt(wx, wy + 1.2, wz - 12);
    } else if (this.settings.cameraFollowBehind) {
      const camDist = 11.5 * distScale;
      const camHeight = 6.8 * distScale;
      this.surfaceCamYaw = this.heroYaw;
      this.surfaceCamPitch = Math.atan2(Math.max(0.5, camHeight - 1.25), camDist);
      this.camera.position.set(
        wx - Math.sin(this.heroYaw) * camDist,
        wy + camHeight,
        wz - Math.cos(this.heroYaw) * camDist
      );
      this.camera.lookAt(
        wx + Math.sin(this.heroYaw) * 3.5,
        wy + 1.2,
        wz + Math.cos(this.heroYaw) * 3.5
      );
    } else {
      const camDist = 12.0 * distScale;
      const camHeight = 7.5 * distScale;
      this.surfaceCamYaw = Math.PI;
      this.surfaceCamPitch = Math.atan2(Math.max(0.5, camHeight - 1.25), camDist);
      this.camera.position.set(wx, wy + camHeight, wz + camDist);
      this.camera.lookAt(wx, wy + 1.0, wz - 2);
    }
    if (this.cosmicStage === 'playing') {
      this.updateHeadLineOfSightTransparency(1.0);
    }
  }

  public updateStats(newStats: PlayerStats) {
    const skinChanged = this.stats.activeSkin !== newStats.activeSkin;
    const hatChanged = this.stats.activeHat !== newStats.activeHat;
    const mutationsChanged =
      this.stats.activeMutations.length !== newStats.activeMutations.length ||
      this.stats.activeMutations.some((m, idx) => m !== newStats.activeMutations[idx]);

    this.stats = newStats;

    if (skinChanged || hatChanged || mutationsChanged) {
      if (skinChanged) {
        this.activeHeadOrangeIndex =
          CapyModelGenerator.skinDefaultOrangeIndex[newStats.activeSkin] ?? 0;
      }
      if (this.heroCapyBuilt) {
        const activeOrange = HEAD_ORANGE_VARIETIES[this.activeHeadOrangeIndex];
        CapyModelGenerator.updateCapyAppearance(
          this.heroCapy,
          newStats.activeHat,
          newStats.activeSkin,
          newStats.activeMutations,
          activeOrange.colorHex
        );
      }
      if (skinChanged) {
        this.syncDachshundSkinAndOrange();
      }
      this.updateBioluminescentNightGlow();
    }
  }

  // ============================================================================
  // INTERACTIVE RAYCAST BUILDING PLACEMENT GHOST (SANCTUARY ISLAND)
  // ============================================================================
  public getPlacementGhostState(): PlacementGhostStatus {
    return {
      active: this.placementGhost.active,
      type: this.placementGhost.type,
      name: this.placementGhost.name,
      x: this.placementGhost.x,
      z: this.placementGhost.z,
      valid: this.placementGhost.valid,
    };
  }

  public startBuildingPlacementGhost(
    type: BuildingType,
    name: string,
    description: string
  ) {
    this.cancelBuildingPlacementGhost(true);
    if (this.zoneTransition.active) {
      this.zoneTransition.active = false;
      this.syncDachshundVisibility();
      this.snapCameraToCurrentZone();
    }

    const previewRoot = new THREE.Group();
    previewRoot.name = 'BuildingPlacementGhost';
    previewRoot.userData.ignoreCameraFade = true;

    const model = CapyModelGenerator.createBuildingByType(type, 1);
    const ghostMats: THREE.MeshStandardMaterial[] = [];
    model.traverse((node) => {
      node.userData.ignoreCameraFade = true;
      const mesh = node as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        // Dispose any unshared original materials replaced by the translucent ghost material
        const origMat = mesh.material;
        if (Array.isArray(origMat)) {
          for (let i = 0; i < origMat.length; i++) {
            if (origMat[i] && !origMat[i].userData?.sharedAsset) {
              origMat[i].dispose();
            }
          }
        } else if (origMat && !origMat.userData?.sharedAsset) {
          origMat.dispose();
        }
        const ghostMat = new THREE.MeshStandardMaterial({
          color: 0x10b981,
          emissive: 0x059669,
          emissiveIntensity: 0.72,
          transparent: true,
          opacity: 0.56,
          roughness: 0.32,
          depthWrite: false,
        });
        mesh.material = ghostMat;
        ghostMats.push(ghostMat);
      }
    });
    previewRoot.add(model);

    const bRad = type === 'trampoline_pad' ? 1.65 : 2.05;
    const ringGeo = new THREE.RingGeometry(bRad * 0.84, bRad * 1.04, 36);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x10b981,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.rotation.x = -Math.PI / 2;
    ringMesh.position.y = 0.08;
    ringMesh.userData.ignoreCameraFade = true;
    previewRoot.add(ringMesh);

    const defaultSpot = this.findClearBuildingSpot(this.stats.buildings.length);
    previewRoot.position.set(defaultSpot.x, 0, defaultSpot.z);
    this.sanctuaryGroup.add(previewRoot);

    this.placementGhost = {
      active: true,
      type,
      name,
      description,
      x: defaultSpot.x,
      z: defaultSpot.z,
      valid: this.isStaticSpotClearForBuilding(defaultSpot.x, defaultSpot.z, bRad, -1),
      group: previewRoot,
      ringMat,
      ghostMats,
    };
    this.syncPlacementGhostTint();
    this.callbacks.onPlacementGhostChange?.(this.getPlacementGhostState());
  }

  public cancelBuildingPlacementGhost(silent: boolean = false) {
    if (this.placementGhost.group) {
      this.sanctuaryGroup.remove(this.placementGhost.group);
      disposeObject3DTree(this.placementGhost.group);
      this.placementGhost.ghostMats.forEach((m) => m.dispose());
      this.placementGhost.ringMat?.dispose();
    }
    this.placementGhost = {
      active: false,
      type: null,
      name: '',
      description: '',
      x: 0,
      z: 0,
      valid: false,
      group: null,
      ringMat: null,
      ghostMats: [],
    };
    if (!silent) {
      this.callbacks.onPlacementGhostChange?.(this.getPlacementGhostState());
    }
  }

  private syncPlacementGhostTint() {
    const isValid = this.placementGhost.valid;
    const colorHex = isValid ? 0x10b981 : 0xf43f5e;
    const emissiveHex = isValid ? 0x059669 : 0xe11d48;
    for (let i = 0; i < this.placementGhost.ghostMats.length; i++) {
      const m = this.placementGhost.ghostMats[i];
      m.color.setHex(colorHex);
      m.emissive.setHex(emissiveHex);
    }
    if (this.placementGhost.ringMat) {
      this.placementGhost.ringMat.color.setHex(colorHex);
    }
  }

  public updateBuildingPlacementGhostFromNdc(ndcX: number, ndcY: number): boolean {
    if (
      !this.placementGhost.active ||
      !this.placementGhost.group ||
      !this.placementGhost.type ||
      this.currentMode !== 'sanctuary'
    ) {
      return false;
    }

    _pointerNdc.set(ndcX, ndcY);
    _raycaster.setFromCamera(_pointerNdc, this.camera);
    const hit = _raycaster.ray.intersectPlane(_sanctuaryGroundPlane, _ghostWorldHit);
    if (!hit) return false;

    let lx = _ghostWorldHit.x - ZONE_LOCATIONS.sanctuary.x;
    let lz = _ghostWorldHit.z - ZONE_LOCATIONS.sanctuary.z;
    const radial = Math.hypot(lx, lz);
    const bRad = this.placementGhost.type === 'trampoline_pad' ? 1.65 : 2.05;
    const maxR = 28.8 - bRad;
    if (radial > maxR && radial > 0.001) {
      lx = (lx / radial) * maxR;
      lz = (lz / radial) * maxR;
    }

    const rx = +lx.toFixed(2);
    const rz = +lz.toFixed(2);
    const valid = this.isStaticSpotClearForBuilding(rx, rz, bRad, -1);

    const changed =
      Math.abs(rx - this.placementGhost.x) > 0.04 ||
      Math.abs(rz - this.placementGhost.z) > 0.04 ||
      valid !== this.placementGhost.valid;

    this.placementGhost.x = rx;
    this.placementGhost.z = rz;
    this.placementGhost.valid = valid;
    this.placementGhost.group.position.set(rx, 0, rz);
    this.syncPlacementGhostTint();

    if (changed) {
      this.callbacks.onPlacementGhostChange?.(this.getPlacementGhostState());
    }
    return valid;
  }

  private getEffectiveSpeedMultiplier(): number {
    const upgBonus = (this.stats.upgrades.speedBoost - 1) * 0.15;
    const { speedBonus } = ProgressionService.getMutationBonuses(this.stats);
    const heroSpeed = this.activeHeroSpec?.speedMultiplier ?? 1.0;

    // Cozy Onsen proximity aura (+18% + 4% per level above 1 inside 10.5m)
    let onsenBonus = 0;
    if (this.currentMode === 'sanctuary') {
      let bestOnsenLvl = 0;
      for (let i = 0; i < this.stats.buildings.length; i++) {
        const b = this.stats.buildings[i];
        if (b.type === 'hot_spring') {
          if (Math.hypot(this.heroLocalPos.x - b.x, this.heroLocalPos.z - b.z) <= 10.5) {
            bestOnsenLvl = Math.max(bestOnsenLvl, b.level || 1);
          }
        }
      }
      if (bestOnsenLvl > 0) {
        onsenBonus = 0.18 + 0.04 * (bestOnsenLvl - 1);
      }
    }

    const cfgMult = this.proceduralConfig?.player?.moveSpeedMultiplier ?? 1.0;
    return (1 + upgBonus + speedBonus + onsenBonus) * heroSpeed * cfgMult;
  }

  private getEffectiveMagnetRadius(): number {
    const base = 2.4 + ((this.stats.upgrades.yuzuMagnet || 1) - 1) * 0.9;
    const { magnetBonus } = ProgressionService.getMutationBonuses(this.stats);
    const heroMagnet = this.activeHeroSpec?.magnetMultiplier ?? 1.0;
    return base * (1 + magnetBonus) * heroMagnet;
  }

  // ============================================================================
  // COSMIC GENESIS, MULTI-SCALE UNIVERSE ZOOM & HERO CAPYBARA SELECTION
  // ============================================================================
  private buildSelectableCapyHeroCircle() {
    this.forestBuildersMod?.buildSelectableCapyHeroCircleOnHost(this.getForestBuilderHost());
  }

  public setCosmicStage(
    stage: CosmicStage,
    options?: { skipCameraSnap?: boolean; skipRender?: boolean }
  ) {
    if (this.disposed) return;
    if (stage !== 'playing') {
      this.exitAnatomyExplorer(true);
      if (this.placementGhost.active) {
        this.cancelBuildingPlacementGhost(true);
      }
      if (this.yuzuGhostRunActive) {
        this.yuzuGhostRunActive = false;
        this.yuzuGhostRunElapsedSec = 0;
        this.yuzuGhostRecorder.stopRun();
      }
    }
    if (stage === 'playing' || stage === 'capy_selection') {
      this.ensureSurfaceReadyForMode(this.currentMode, stage);
    }
    this.cosmicStage = stage;
    this.seamlessZoomActive = false;
    this.autoZoomDirection = 0;
    this.performanceLog.notifyTransitionWarmup(5);
    if (this.vfxEngine) {
      const showVfx = stage === 'playing' || stage === 'capy_selection';
      this.vfxEngine.rootGroup.visible = showVfx;
      this.vfxEngine.rootGroup.matrixWorldAutoUpdate = showVfx;
    }
    if (this.seamlessUniverse) {
      this.seamlessUniverse.hide();
      this.seamlessUniverse.forestGroveGroup.visible = false;
      this.seamlessUniverse.forestGroveGroup.matrixWorldAutoUpdate = false;
    }
    const legacyCosmic = stage !== 'playing' && stage !== 'capy_selection';
    if (legacyCosmic && !this.cosmicBuilder) {
      void this.ensureCosmicBuilderLoaded();
    }
    if (this.cosmicBuilder) {
      this.cosmicBuilder.setSuspended(!legacyCosmic);
      this.cosmicBuilder.rootGroup.visible = legacyCosmic;
      this.cosmicBuilder.rootGroup.matrixWorldAutoUpdate = legacyCosmic;
    }
    if (stage === 'playing') {
      const keepActiveUfo = this.isUfoSequenceActive() || this.isUfoAirFlightActive();
      this.vesselMode = keepActiveUfo ? 'chase_pod' : 'landed';
      this.descentRingsGroup.visible = false;
      this.descentRingsGroup.matrixWorldAutoUpdate = false;
      this.setSkyDomeAlpha(1.0);
      if (!keepActiveUfo) {
        if (this.currentMode === 'capytorio') {
          setParkedOnGroundImmediate(
            this.ufoFlightState,
            this.getActiveLandingSite('capytorio'),
            CHRONO_VESSEL_ONE_TO_ONE_SCALE
          );
          this.syncUfoDomDataset();
          this.syncDockedVesselPose(0.016, true);
        } else {
          this.dockedChronoVesselVisible = false;
          this.nearParkedUfoCached = false;
          if (this.chronoVessel) {
            this.chronoVessel.root.visible = false;
            this.chronoVessel.root.matrixWorldAutoUpdate = false;
          }
          this.syncUfoDomDataset();
        }
      }
    } else {
      this.flushCapytorioAutosave();
      AudioService.updateCapytorioAmbient(0, 0, false);
      AudioService.updateCapytorioBioBeeHum(0, false, false);
      this.dockedChronoVesselVisible = false;
      this.nearParkedUfoCached = false;
      this.descentRingsGroup.visible = false;
      this.descentRingsGroup.matrixWorldAutoUpdate = false;
      if (stage === 'capy_selection') {
        this.setSkyDomeAlpha(1.0);
      }
      this.syncUfoDomDataset();
    }
    const isSurfaceStage = stage === 'capy_selection' || stage === 'playing';
    const stageFarInfo = computeEffectiveCameraFar(
      this.settings.drawDistance ?? 650,
      this.settings.gpuQualityPreset ?? 'high',
      isSurfaceStage,
      stage === 'playing' ? CAPYBARA_FOREST_LOG_METERS : 28.0
    );
    if (this.camera.near !== 0.1 || Math.abs(this.camera.far - stageFarInfo.cameraFar) > 0.5) {
      this.camera.near = 0.1;
      this.camera.far = stageFarInfo.cameraFar;
      this.camera.updateProjectionMatrix();
    }

    const stageLogMap: Record<CosmicStage, number> = {
      singularity: MAX_UNIVERSE_LOG_METERS,
      big_bang: 27.2,
      universe_flight: 23.1,
      galaxy_view: 21.0,
      star_system_view: 12.9,
      planet_orbit: 7.1,
      planet_descent: 4.9,
      capy_selection: 0.95,
      playing: CAPYBARA_FOREST_LOG_METERS,
    };
    this.currentLogScaleMeters = stageLogMap[stage];
    this.targetLogScaleMeters = stageLogMap[stage];
    this.cosmicUiTelemetryAccum = 0;

    const showArchipelagoStage = isSurfaceStage && !(stage === 'playing' && this.currentMode === 'capytorio');
    const showCapytorioStage = stage === 'playing' && this.currentMode === 'capytorio';
    this.worldBaseGroup.visible = isSurfaceStage;
    this.worldBaseGroup.matrixWorldAutoUpdate = isSurfaceStage;
    if (this.oceanMesh) {
      this.oceanMesh.visible = showArchipelagoStage;
    }
    this.archipelagoStructuresGroup.visible = showArchipelagoStage;
    this.archipelagoStructuresGroup.matrixWorldAutoUpdate = showArchipelagoStage;
    this.sanctuaryGroup.visible = showArchipelagoStage;
    this.sanctuaryGroup.matrixWorldAutoUpdate = showArchipelagoStage;
    this.sporeGroup.visible = showArchipelagoStage;
    this.sporeGroup.matrixWorldAutoUpdate = showArchipelagoStage;
    this.capytorioGroup.visible = showCapytorioStage;
    this.capytorioGroup.matrixWorldAutoUpdate = showCapytorioStage;
    this.runnerGroup.visible = showArchipelagoStage;
    this.runnerGroup.matrixWorldAutoUpdate = showArchipelagoStage;
    this.fallGuysGroup.visible = showArchipelagoStage;
    this.fallGuysGroup.matrixWorldAutoUpdate = showArchipelagoStage;

    this.selectableCapyGroup.visible = stage === 'capy_selection';
    this.selectableCapyGroup.matrixWorldAutoUpdate = stage === 'capy_selection';
    const showHeroForStage =
      stage === 'playing' &&
      !this.isUfoSequenceActive() &&
      !(this.currentMode === 'capytorio' && this.capytorioController?.isHeroHiddenByRemoteView());
    this.heroCapy.visible = showHeroForStage;
    this.heroCapy.matrixWorldAutoUpdate = showHeroForStage;
    this.syncDachshundVisibility();
    this.applySurfaceDrawDistanceAndCulling(isSurfaceStage);

    if (stage === 'singularity') {
      this.setSceneBackgroundHex(0x000000);
      this.cosmicCamPos.set(0, 0, 26);
      this.cosmicCamLook.set(0, 0, 0);
      this.camera.position.copy(this.cosmicCamPos);
      this.camera.lookAt(this.cosmicCamLook);
    } else if (stage === 'big_bang') {
      this.setSceneBackgroundHex(0x020617);
      this.cosmicOrbitYaw = 0.16;
      this.cosmicOrbitPitch = 0.24;
      this.cosmicZoomMultiplier = 1.0;
      this.cosmicCamPos.set(0, 26, 128);
      this.cosmicCamLook.set(0, 0, 0);
    } else if (stage === 'universe_flight') {
      this.setSceneBackgroundHex(0x020617);
      this.cosmicOrbitYaw = 0;
      this.cosmicOrbitPitch = 0.25;
      this.cosmicZoomMultiplier = 1.0;
      this.cosmicCamPos.set(0, 32, 155);
      this.cosmicCamLook.set(0, 0, 0);
    } else if (stage === 'galaxy_view') {
      this.setSceneBackgroundHex(0x030712);
      this.cosmicBuilder?.populateGalaxyView(this.selectedGalaxyIndex);
      this.cosmicOrbitYaw = 0;
      this.cosmicOrbitPitch = 0.38;
      this.cosmicCamPos.set(0, 26, 68);
      this.cosmicCamLook.set(0, 0, 0);
    } else if (stage === 'star_system_view') {
      this.setSceneBackgroundHex(0x030712);
      this.cosmicBuilder?.populateStarSystemView(this.selectedGalaxyIndex, this.selectedStarIndex);
      this.cosmicOrbitYaw = 0;
      this.cosmicOrbitPitch = 0.42;
      this.cosmicCamPos.set(0, 28, 66);
      this.cosmicCamLook.set(0, 0, 0);
    } else if (stage === 'planet_orbit') {
      this.setSceneBackgroundHex(0x020617);
      this.cosmicBuilder?.populatePlanetOrbitView(
        this.selectedGalaxyIndex,
        this.selectedStarIndex,
        this.selectedPlanetIndex
      );
      this.cosmicOrbitYaw = 0;
      this.cosmicOrbitPitch = 0.2;
      this.cosmicCamPos.set(0, 6, 30);
      this.cosmicCamLook.set(0, 0, 0);
    } else if (stage === 'planet_descent') {
      this.cosmicDescentElapsed = 0;
      this.storySurfaceRevealed = false;
      _storyDescentStartCam.copy(this.camera.position);
      _storyDescentStartLook.copy(this.cosmicCamLook);
      this.setSkyDomeAlpha(0);
    } else if (stage === 'capy_selection') {
      this.setSceneBackgroundHex(this.activeBiome.skyHex);
      this.camera.position.copy(_storySelectionCamPos);
      this.camera.lookAt(_storySelectionLook);
    } else if (stage === 'playing') {
      this.setSceneBackgroundHex(
        this.currentMode === 'sanctuary' ? this.activeBiome.skyHex : 0x38bdf8
      );
      if (!options?.skipCameraSnap) {
        this.snapCameraToCurrentZone();
      }
    }

    this.cosmicBuilder?.syncStageVisibility(stage);
    this.applyFogSetting();

    this.emitCosmicState();
    this.callbacks.onUniverseScaleChange?.(this.getUniverseScaleTelemetry());
    if (!options?.skipRender) {
      this.gpuEngine.render();
    }
  }

  public triggerBigBang() {
    if (this.cosmicStage !== 'singularity') return;
    AudioService.playBigBang();
    this.setCosmicStage('big_bang');
  }

  public skipToUniverseFlight() {
    AudioService.playCosmicWarp(1.0);
    this.setCosmicStage('universe_flight');
  }

  public pulseGravityWave() {
    this.cosmicBuilder?.triggerGravityWaveBurst(0, 0, 0);
    AudioService.playCosmicWarp(1.15);
    this.emitCosmicState();
  }

  public adjustGravityConstant(delta: number) {
    this.cosmicBuilder?.adjustGravityConstant(delta);
    AudioService.playUiClick('tap');
    this.emitCosmicState();
  }

  public setStellarColorMode(mode: StellarColorMappingMode) {
    this.cosmicBuilder?.setStellarColorMode(mode);
    AudioService.playUiClick('select');
    this.emitCosmicState();
  }

  public cycleStellarColorMode() {
    this.cosmicBuilder?.cycleStellarColorMode();
    AudioService.playUiClick('select');
    this.emitCosmicState();
  }

  public pickRandomTrackedStar(): number {
    if (!this.cosmicBuilder) return 0;
    const idx = this.cosmicBuilder.pickRandomTrackedStar();
    const ts = this.cosmicBuilder.getTrackedStarTelemetry();
    this.selectedGalaxyIndex = ts.hostGalaxyIndex;
    this.selectedStarIndex = ts.hostStarSystemIndex;
    AudioService.playUiClick('select');
    this.emitCosmicState();
    return idx;
  }

  public toggleFollowTrackedStar(): boolean {
    if (!this.cosmicBuilder) return false;
    const following = this.cosmicBuilder.toggleCameraFollowingTrackedStar();
    AudioService.playUiClick(following ? 'toggle_on' : 'toggle_off');
    this.emitCosmicState();
    return following;
  }

  public triggerSupernovaOnTrackedStar() {
    this.cosmicBuilder?.triggerTrackedStarSupernova();
    AudioService.playBigBang();
    this.emitCosmicState();
  }

  public followTrackedStarToPlanet() {
    if (!this.cosmicBuilder) return;
    const ts = this.cosmicBuilder.getTrackedStarTelemetry();
    this.selectedGalaxyIndex = THREE.MathUtils.clamp(
      ts.hostGalaxyIndex,
      0,
      COSMIC_GALAXIES.length - 1
    );
    const galaxy = COSMIC_GALAXIES[this.selectedGalaxyIndex] || COSMIC_GALAXIES[0];
    this.selectedStarIndex = THREE.MathUtils.clamp(
      ts.hostStarSystemIndex,
      0,
      galaxy.starSystems.length - 1
    );
    this.selectedPlanetIndex = 0;
    this.selectedLandingIndex = 0;
    AudioService.playCosmicWarp(1.45);
    this.setCosmicStage('planet_orbit');
  }

  public selectGalaxy(index: number) {
    this.selectedGalaxyIndex = THREE.MathUtils.clamp(index, 0, COSMIC_GALAXIES.length - 1);
    this.selectedStarIndex = 0;
    this.selectedPlanetIndex = 0;
    this.selectedLandingIndex = 0;
    AudioService.playCosmicWarp(1.05);
    this.setCosmicStage('galaxy_view');
  }

  public selectStarSystem(index: number) {
    const galaxy = COSMIC_GALAXIES[this.selectedGalaxyIndex] || COSMIC_GALAXIES[0];
    this.selectedStarIndex = clampStarSystemIndex(index, galaxy.starSystems.length);
    const star = galaxy.starSystems[this.selectedStarIndex] || galaxy.starSystems[0];
    const habitableIdx = star.planets.findIndex((p) => p.landingSpots.length > 0);
    this.selectedPlanetIndex = habitableIdx >= 0 ? habitableIdx : 0;
    this.selectedLandingIndex = 0;
    AudioService.playCosmicWarp(1.25);
    this.setCosmicStage('star_system_view');
    this.callbacks.onOrbitTelemetryChange?.(this.getOrbitTelemetry());
  }

  public setOrbitTimeScale(scaleId: OrbitTimeScaleId) {
    this.orbitTimeScale = scaleId;
    this.cosmicBuilder?.setOrbitTimeScale(scaleId);
    this.seamlessUniverse.setOrbitTimeScale(scaleId);
    this.callbacks.onOrbitTelemetryChange?.(this.getOrbitTelemetry());
  }

  public getOrbitTimeScale(): OrbitTimeScaleId {
    return this.orbitTimeScale;
  }

  public getOrbitTelemetry(): OrbitTelemetry {
    if (!this.cosmicBuilder) {
      return {
        scaleId: this.orbitTimeScale,
        multiplier: 1,
        simElapsedYears: 0,
        simElapsedDays: 0,
        earthOrbitDurationSec: 60,
      };
    }
    return this.cosmicBuilder.getOrbitTelemetry(this.selectedPlanetIndex);
  }

  public selectAsteroidBelt() {
    const galaxy = COSMIC_GALAXIES[this.selectedGalaxyIndex] || COSMIC_GALAXIES[0];
    const star = galaxy.starSystems[this.selectedStarIndex] || galaxy.starSystems[0];
    const belt = star.asteroidBelt;
    const name = belt?.name || 'Main Asteroid Belt';
    const sub = belt?.subtitle || '2.8 AU · 1,200 Planetesimals';
    this.callbacks.onModeNotification?.(`${name} · ${sub}`);
    AudioService.playUiClick('select');
  }

  public selectPlanet(index: number) {
    const galaxy = COSMIC_GALAXIES[this.selectedGalaxyIndex] || COSMIC_GALAXIES[0];
    const star = galaxy.starSystems[this.selectedStarIndex] || galaxy.starSystems[0];
    this.selectedPlanetIndex = THREE.MathUtils.clamp(index, 0, star.planets.length - 1);
    this.selectedLandingIndex = 0;
    AudioService.playCosmicWarp(1.45);
    this.setCosmicStage('planet_orbit');
  }

  public selectLandingSpot(index: number) {
    const galaxy = COSMIC_GALAXIES[this.selectedGalaxyIndex] || COSMIC_GALAXIES[0];
    const star = galaxy.starSystems[this.selectedStarIndex] || galaxy.starSystems[0];
    const planet = star.planets[this.selectedPlanetIndex] || star.planets[0];
    this.selectedLandingIndex = THREE.MathUtils.clamp(index, 0, planet.landingSpots.length - 1);
    const spot = planet.landingSpots[this.selectedLandingIndex] || planet.landingSpots[0];

    this.pendingLandingPlayStyle = spot.targetPlayStyle ?? 'sanctuary';
    this.applyPlanetaryBiome(spot.biome);
    AudioService.playCosmicWarp(1.75);
    this.setCosmicStage('planet_descent');
  }

  public applyPlanetaryBiome(biome: PlanetaryBiomeConfig) {
    this.activeBiome = biome;
    if (this.oceanMesh) {
      (this.oceanMesh.material as THREE.MeshStandardMaterial).color.setHex(biome.oceanHex);
    }
    if (this.sanctuaryIslandMesh) {
      (this.sanctuaryIslandMesh.material as THREE.MeshStandardMaterial).color.setHex(
        biome.islandGrassHex
      );
    }
    if (this.sanctuaryBeachMesh) {
      (this.sanctuaryBeachMesh.material as THREE.MeshStandardMaterial).color.setHex(
        biome.beachSandHex
      );
    }
    if (this.sanctuaryDecorMesh && biome.floraPaletteHexes.length > 0) {
      for (let i = 0; i < 48; i++) {
        _colorHelper.setHex(biome.floraPaletteHexes[i % biome.floraPaletteHexes.length]);
        this.sanctuaryDecorMesh.setColorAt(i, _colorHelper);
      }
      if (this.sanctuaryDecorMesh.instanceColor) {
        this.sanctuaryDecorMesh.instanceColor.needsUpdate = true;
      }
    }
    this.applyFogSetting();
  }

  public getProceduralConfig(): ProceduralGameConfig {
    return cloneProceduralConfig(this.proceduralConfig);
  }

  public getVramResourceTelemetry(): {
    geometries: number;
    textures: number;
    programs: number;
  } {
    const info = this.renderer.info;
    return {
      geometries: info.memory.geometries,
      textures: info.memory.textures,
      programs: 'programs' in info && Array.isArray(info.programs) ? info.programs.length : 0,
    };
  }

  public setVesselMode(mode: ChronoVesselViewMode): void {
    this.vesselMode = mode;
    this.chronoVessel?.setMode(mode);
    this.callbacks.onUniverseScaleChange?.(this.getUniverseScaleTelemetry());
  }

  public getVesselMode(): ChronoVesselViewMode {
    return this.vesselMode;
  }

  public isVesselFlying(): boolean {
    return this.seamlessZoomActive || this.cosmicStage !== 'playing';
  }

  public adjustVesselThrottle(wheelDelta: number, justLaunched: boolean = false): number {
    if (!this.seamlessZoomActive) {
      this.launchIntoCosmos(this.currentLogScaleMeters);
    }
    const nextTarget = computeOrbitalZoomThrottleStep(
      this.targetCruiseVelocityLogPerSec,
      wheelDelta,
      justLaunched
    );

    this.targetCruiseVelocityLogPerSec = nextTarget;
    if (justLaunched && wheelDelta < 0) {
      this.cruiseVelocityLogPerSec = Math.max(0.45, nextTarget * 0.7);
    }
    if (Math.abs(nextTarget) < 0.03) {
      this.autoZoomDirection = 0;
    } else if (nextTarget < 0) {
      this.autoZoomDirection = -1;
    } else {
      this.autoZoomDirection = 1;
    }
    this.targetLogScaleMeters = this.currentLogScaleMeters;

    this.callbacks.onUniverseScaleChange?.(this.getUniverseScaleTelemetry());
    return this.targetCruiseVelocityLogPerSec;
  }

  public setCruiseVelocity(velLogPerSec: number): void {
    if (Math.abs(velLogPerSec) < 0.03) {
      this.autoZoomDirection = 0;
      this.targetCruiseVelocityLogPerSec = 0;
      this.cruiseVelocityLogPerSec = 0;
      this.targetLogScaleMeters = this.currentLogScaleMeters;
    } else if (velLogPerSec < 0) {
      this.autoZoomDirection = -1;
      this.targetCruiseVelocityLogPerSec = THREE.MathUtils.clamp(velLogPerSec, -2.5, -0.05);
      this.targetLogScaleMeters = this.currentLogScaleMeters;
      if (this.cruiseVelocityLogPerSec >= -0.02) {
        this.cruiseVelocityLogPerSec = this.targetCruiseVelocityLogPerSec * 0.45;
      }
    } else {
      this.autoZoomDirection = 1;
      this.targetCruiseVelocityLogPerSec = THREE.MathUtils.clamp(velLogPerSec, 0.05, 2.5);
      this.targetLogScaleMeters = this.currentLogScaleMeters;
      if (this.cruiseVelocityLogPerSec <= 0.02) {
        this.cruiseVelocityLogPerSec = this.targetCruiseVelocityLogPerSec * 0.45;
      }
    }
    if (this.autoZoomDirection !== 0 && !this.seamlessZoomActive) {
      this.launchIntoCosmos(this.currentLogScaleMeters);
    }
    this.callbacks.onUniverseScaleChange?.(this.getUniverseScaleTelemetry());
  }

  public stepFlightThrottle(direction: -1 | 1): number {
    const nextCruiseVel = stepFlightSpeedGear(this.targetCruiseVelocityLogPerSec, direction);
    this.setCruiseVelocity(nextCruiseVel);
    if (Math.abs(nextCruiseVel) < 0.03) {
      AudioService.playSplash();
    } else {
      AudioService.playCosmicWarp(direction > 0 ? 1.08 : 0.92);
    }
    return nextCruiseVel;
  }

  public setForwardFlightSpeed(forwardSpeed: number): void {
    const clampedForward = clampForwardFlightSpeed(forwardSpeed);
    if (clampedForward > 0.03) {
      this.lastPlayingForwardSpeed = clampedForward;
    }
    this.setCruiseVelocity(clampedForward === 0 ? 0 : -clampedForward);
  }

  public applyMediaSpeedControl(action: MediaSpeedAction): number {
    const nextVel = stepMediaSpeedControl(
      this.targetCruiseVelocityLogPerSec,
      action,
      this.lastPlayingForwardSpeed
    );
    if (nextVel < -0.03) {
      this.lastPlayingForwardSpeed = Math.abs(nextVel);
    }
    this.setCruiseVelocity(nextVel);
    if (Math.abs(nextVel) < 0.03) {
      AudioService.playSplash();
    } else {
      AudioService.playCosmicWarp(nextVel < 0 ? 1.12 : 0.9);
    }
    return nextVel;
  }

  public setFlightTrajectory(mode: FlightTrajectoryMode): void {
    this.flightTrajectory = mode === 'spiral' ? 'spiral' : 'straight';
    AudioService.playUiClick('select');
    this.callbacks.onUniverseScaleChange?.(this.getUniverseScaleTelemetry());
  }

  public engageAutoLanding(): void {
    // Forest Games is a standalone mode — switch cleanly without injecting a playable landing detour into Infinite Zoom
    this.enterForestGames('sanctuary', true);
  }

  public engageForestLanding(options?: { rapidFromUniverse?: boolean }): void {
    // Forest Games lives strictly on Earth — if orbiting another planet (e.g. Capys World), fly the UFO to Earth first!
    if (this.activeOrbitalPlanetId !== 'earth') {
      this.flyToOrbitalPlanet('earth', { autoLand: true });
      return;
    }
    if (this.interplanetaryFlight.active) {
      cancelInterplanetaryTransfer(this.interplanetaryFlight);
      this.interplanetaryAutoLandOnArrival = false;
      this.seamlessUniverse.setInterplanetarySolarFocus('earth', 'earth', 1.0, false);
    }
    if (
      this.seamlessZoomActive &&
      this.autoLandAtForestPending &&
      this.autoLandTargetMode === 'sanctuary'
    ) {
      return;
    }
    const rapidFromUniverse = options?.rapidFromUniverse ?? false;
    this.autoLandRapidUniverseActive = rapidFromUniverse;
    this.autoLandTargetMode = 'sanctuary';
    this.lastLaunchSourceMode = 'sanctuary';
    this.launchedFromSurfaceOrbit = true;
    this.surfaceCameraOrbitReturnMode = null;
    this.orbitalHemisphereSlewTargetYaw = null;
    this.cosmicOrbitYaw = 0;
    this.ensurePhysicsInitialized();
    this.engageForestLandingDescent();
  }

  public engageCapytorioLanding(options?: {
    rapidFromUniverse?: boolean;
    deployLandingPadOnTouchdown?: boolean;
    planetId?: CapytorioPlanetId;
  }): void {
    const requestedPlanet: CapytorioPlanetId =
      options?.planetId && isCapytorioPlanetId(options.planetId)
        ? options.planetId
        : this.activeCapytorioPlanetId;
    const rapidFromUniverse = options?.rapidFromUniverse ?? true;
    if (
      !rapidFromUniverse &&
      this.activeOrbitalPlanetId !== requestedPlanet
    ) {
      this.flyToOrbitalPlanet(requestedPlanet, { autoLand: true });
      return;
    }
    if (requestedPlanet !== this.activeCapytorioPlanetId) {
      this.applyActiveCapytorioPlanetSurface(requestedPlanet);
    } else if (this.activeOrbitalPlanetId !== requestedPlanet) {
      this.activeOrbitalPlanetId = requestedPlanet;
      this.seamlessUniverse.setFocusedOrbitalPlanet(requestedPlanet);
      this.seamlessUniverse.setInterplanetarySolarFocus(
        requestedPlanet,
        requestedPlanet,
        1.0,
        false
      );
    }
    if (this.interplanetaryFlight.active) {
      cancelInterplanetaryTransfer(this.interplanetaryFlight);
      this.interplanetaryAutoLandOnArrival = false;
      this.seamlessUniverse.setInterplanetarySolarFocus(
        this.activeCapytorioPlanetId,
        this.activeCapytorioPlanetId,
        1.0,
        false
      );
    }
    if (
      this.seamlessZoomActive &&
      this.autoLandAtForestPending &&
      this.autoLandTargetMode === 'capytorio'
    ) {
      return;
    }
    const deployLandingPad = options?.deployLandingPadOnTouchdown ?? false;
    if (deployLandingPad) {
      this.customCapytorioUfoSite = null;
      this.capytorioLandingPadDeployPending = true;
      this.capytorioLandingPadDeployBurstEmitted = false;
      this.capytorioRenderer?.setLandingPadDeployProgress(0.0);
    } else {
      this.capytorioLandingPadDeployPending = false;
      this.capytorioLandingPadDeployBurstEmitted = false;
      this.capytorioRenderer?.setLandingPadDeployProgress(1.0);
    }
    this.autoLandRapidUniverseActive = rapidFromUniverse;
    this.capytorioAutoLandAirDiveActive = false;
    this.capytorioAutoLandAirDiveElapsedSec = 0;
    this.autoLandTargetMode = 'capytorio';
    this.lastLaunchSourceMode = 'capytorio';
    this.surfaceCameraOrbitReturnMode = null;
    this.orbitalHemisphereSlewTargetYaw = null;
    this.cosmicOrbitYaw = 0;
    void this.ensureCapytorioLoaded();
    this.engageForestLandingDescent();
  }

  private engageForestLandingDescent(): void {
    this.ensureSurfaceReadyForMode(this.autoLandTargetMode, 'playing');
    const site = this.getActiveLandingSite(this.autoLandTargetMode);
    this.seamlessZoomActive = true;
    this.autoLandAtForestPending = true;
    this.orbitalAscentFromSurfaceActive = false;
    this.orbitalAscentAnchorX = null;
    this.orbitalAscentAnchorZ = null;
    this.dockedChronoVesselVisible = false;
    this.nearParkedUfoCached = false;
    if (this.autoLandTargetMode === 'capytorio') {
      this.descentRingsGroup.visible = false;
      this.descentRingsGroup.matrixWorldAutoUpdate = false;
    }
    this.vesselMode = 'chase_pod';
    this.chronoVessel?.setMode('chase_pod');
    this.chronoVessel?.setPilotVisible(true);
    this.chronoVessel?.setLandingGear(0);
    this.chronoVessel?.setGroundedState(false, null);
    beginOrbitalDescent(this.ufoFlightState, site, CHRONO_VESSEL_ONE_TO_ONE_SCALE);

    // When rapid-diving from the initial cosmic scene into Capytorio, preserve high universe scales
    // so the player races cleanly through galaxies -> solar system -> Capys World -> clouds -> surface!
    this.currentLogScaleMeters = this.autoLandRapidUniverseActive
      ? resolveRapidUniverseDescentStartLog(this.currentLogScaleMeters)
      : resolveSmoothDescentStartLog(this.currentLogScaleMeters);
    const delta = CAPYBARA_FOREST_LOG_METERS - this.currentLogScaleMeters;
    const dir: -1 | 1 = delta >= 0 ? 1 : -1;
    const landingSpeed = this.autoLandRapidUniverseActive
      ? computeRapidUniverseDescentLogSpeed(
          this.currentLogScaleMeters,
          CAPYBARA_FOREST_LOG_METERS
        )
      : computeOrbitalDescentLogSpeed(
          this.currentLogScaleMeters,
          CAPYBARA_FOREST_LOG_METERS
        );
    this.autoZoomDirection = dir;
    this.targetCruiseVelocityLogPerSec = dir * landingSpeed;
    this.cruiseVelocityLogPerSec =
      dir * Math.max(0.75, Math.min(landingSpeed, Math.abs(this.cruiseVelocityLogPerSec) || landingSpeed));
    this.targetLogScaleMeters = CAPYBARA_FOREST_LOG_METERS;
    AudioService.playCosmicWarp(1.25);
    this.syncUfoDomDataset();
    this.callbacks.onUniverseScaleChange?.(this.getUniverseScaleTelemetry());
  }

  public launchIntoCosmos(
    targetLogMeters: number = 22.0,
    sourceMode: 'sanctuary' | 'capytorio' = 'sanctuary',
    startLogMeters?: number
  ): void {
    this.capytorioAutoLandAirDiveActive = false;
    this.capytorioAutoLandAirDiveElapsedSec = 0;
    this.capytorioWalkHomeFastDiveHeld = false;
    if (this.placementGhost.active) {
      this.cancelBuildingPlacementGhost(true);
    }
    this.flushCapytorioAutosave();
    AudioService.updateCapytorioAmbient(0, 0, false);
      AudioService.updateCapytorioBioBeeHum(0, false, false);
    const clampedTarget = THREE.MathUtils.clamp(
      targetLogMeters,
      MIN_UNIVERSE_LOG_METERS,
      MAX_UNIVERSE_LOG_METERS
    );
    this.lastLaunchSourceMode = sourceMode;
    this.launchedFromSurfaceOrbit = true;
    this.orbitalHemisphereSlewTargetYaw = null;
    this.capytorioPlanetFadeActive = false;
    const launchPlanet: OrbitalPlanetId =
      sourceMode === 'capytorio' ? this.activeCapytorioPlanetId : 'earth';
    this.activeOrbitalPlanetId = launchPlanet;
    this.seamlessUniverse?.setInterplanetarySolarFocus(launchPlanet, launchPlanet, 1.0, false);
    this.seamlessUniverse?.setFocusedOrbitalPlanet(launchPlanet);
    if (!this.seamlessZoomActive) {
      this.seamlessZoomActive = true;
      this.orbitalAscentFromSurfaceActive = true;
      this.dockedChronoVesselVisible = false;
      this.nearParkedUfoCached = false;
      this.ufoFlightState.phase = 'orbit_flight';
      this.ufoFlightState.phaseElapsedSec = 0;
      if (typeof startLogMeters === 'number' && Number.isFinite(startLogMeters)) {
        this.currentLogScaleMeters = THREE.MathUtils.clamp(
          startLogMeters,
          CAPYBARA_FOREST_LOG_METERS,
          MAX_UNIVERSE_LOG_METERS
        );
      } else {
        this.currentLogScaleMeters =
          sourceMode === 'capytorio'
            ? Math.max(CAPYTORIO_ORBIT_HANDOFF_LOG_METERS, this.currentLogScaleMeters)
            : Math.max(CAPYBARA_FOREST_LOG_METERS, this.currentLogScaleMeters);
      }
      this.performanceLog.notifyTransitionWarmup(4);
      this.cosmicOrbitYaw = 0;
      if (sourceMode === 'capytorio') {
        this.cosmicOrbitPitch =
          typeof startLogMeters === 'number' && Number.isFinite(startLogMeters)
            ? THREE.MathUtils.clamp(this.surfaceCamPitch, 0.25, 1.54)
            : 1.18;
      } else {
        this.cosmicOrbitPitch = THREE.MathUtils.clamp(this.surfaceCamPitch, 0.16, 1.05);
      }
    }
    this.resetDescentRings();
    this.autoLandAtForestPending = false;
    this.autoLandTargetMode = sourceMode;
    this.vesselMode = 'chase_pod';
    this.chronoVessel?.setMode('chase_pod');
    this.chronoVessel?.setPilotVisible(true);
    this.chronoVessel?.setLandingGear(0);
    this.chronoVessel?.setGroundedState(false, null);
    this.targetLogScaleMeters = clampedTarget;
    this.autoZoomDirection = 0;
    if (sourceMode === 'capytorio') {
      this.syncCapytorioOrbitalPyramidToGlobe(
        CAPYTORIO_WORLD_ORIGIN_X + this.heroLocalPos.x,
        CAPYTORIO_WORLD_ORIGIN_Z + this.heroLocalPos.z
      );
      this.capytorioRenderer?.planetarySurfaceLayer.requestSolarSystemOverviewPlanetMaps();
    }
    AudioService.playCosmicWarp(1.1);
    this.syncUfoDomDataset();
    this.callbacks.onUniverseScaleChange?.(this.getUniverseScaleTelemetry());
  }

  public applyProceduralConfig(
    cfg: ProceduralGameConfig,
    regenerate: boolean = false
  ): void {
    this.proceduralConfig = cloneProceduralConfig(cfg);
    this.proceduralPrng = mulberry32(this.proceduralConfig.meta.seed);

    const oceanHex = parseHexColorString(cfg.universe.planetBiome.oceanColorHex, 0x0284c7);
    const landHex = parseHexColorString(cfg.universe.planetBiome.landColorHex, 0x4ade80);
    const atmoHex = parseHexColorString(cfg.universe.planetBiome.atmosphereColorHex, 0x38bdf8);
    const grassPrimaryHex = parseHexColorString(cfg.world.grassPrimaryHex, 0x4d9b3b);
    const waterHex = parseHexColorString(cfg.world.waterColorHex, 0x06b6d4);
    const cherenkovHex = parseHexColorString(cfg.player.vesselCherenkovHex, 0x06b6d4);
    const brassHex = parseHexColorString(cfg.player.vesselBrassHex, 0xeab308);
    const canopyHex = parseHexColorString(cfg.player.vesselCanopyHex, 0x38bdf8);
    const furPrimaryHex = parseHexColorString(cfg.player.furPrimaryHex, 0xb47442);
    const furSecondaryHex = parseHexColorString(cfg.player.furSecondaryHex, 0x6d3f1d);

    this.seamlessUniverse.applyProceduralConfig({
      bigBangSpeed: cfg.universe.bigBangSpeed,
      fineStructureInverse: cfg.universe.fineStructureInverse,
      oceanColorHex: oceanHex,
      landColorHex: landHex,
      atmosphereColorHex: atmoHex,
      cloudDensity: cfg.universe.planetBiome.cloudDensity,
      ringSystemEnabled: cfg.universe.planetBiome.ringSystemEnabled,
      grassPrimaryHex,
      waterColorHex: waterHex,
    });

    const heroIdx = PLAYABLE_CAPY_HEROES.findIndex((h) => h.id === cfg.player.heroArchetypeId);
    if (heroIdx >= 0) {
      this.selectedCapyHeroIndex = heroIdx;
      this.activeHeroSpec = PLAYABLE_CAPY_HEROES[heroIdx];
    }
    const resolvedSkin = cfg.player.activeSkin || this.activeHeroSpec.skin || 'classic';
    const resolvedHat = cfg.player.activeHat || this.activeHeroSpec.hat || 'yuzu';
    this.activeHeadOrangeIndex = CapyModelGenerator.skinDefaultOrangeIndex[resolvedSkin] ?? 0;
    const pilotOrange = HEAD_ORANGE_VARIETIES[this.activeHeadOrangeIndex] ?? HEAD_ORANGE_VARIETIES[0];

    this.stats.activeSkin = resolvedSkin;
    this.stats.activeHat = resolvedHat;
    this.syncDachshundSkinAndOrange(furPrimaryHex);

    this.chronoVessel?.applyConfig({
      vesselScale: cfg.player.vesselScale,
      vesselCherenkovHex: cherenkovHex,
      vesselBrassHex: brassHex,
      vesselCanopyHex: canopyHex,
      furPrimaryHex,
      furSecondaryHex,
      pilotHat: resolvedHat,
      pilotOrangeHex: pilotOrange.colorHex,
    });

    if (
      this.seamlessZoomActive &&
      this.vesselMode !== 'landed' &&
      (cfg.player.startingVesselMode === 'chase_pod' ||
        cfg.player.startingVesselMode === 'telescope_first_person')
    ) {
      this.vesselMode = cfg.player.startingVesselMode;
      this.chronoVessel?.setMode(cfg.player.startingVesselMode);
    }

    const trampolineLevelSum = Math.max(1, this.getBuildingLevelSum('trampoline_pad'));
    this.physicsBridge?.setPhysicsTuning({
      seesawStiffnessScale: cfg.districts.fallguys.seesawStiffness,
      waterWaveSpeedScale: cfg.world.waterWaveSpeed,
      fluidViscosityScale: cfg.universe.fluidViscosity,
      trampolineBoostMultiplier: 1.0 + Math.max(0, trampolineLevelSum - 1) * 0.1,
    });

    if (this.oceanMesh) {
      (this.oceanMesh.material as THREE.MeshPhysicalMaterial).color.setHex(oceanHex);
    }
    if (this.sanctuaryIslandMesh) {
      (this.sanctuaryIslandMesh.material as THREE.MeshStandardMaterial).color.setHex(
        grassPrimaryHex
      );
    }
    if (this.sporeWaterMat) {
      this.sporeWaterMat.color.setHex(waterHex);
    }
    if (this.homePool?.waterMesh) {
      (this.homePool.waterMesh.material as THREE.MeshPhysicalMaterial).color.setHex(waterHex);
    }

    this.activeBiome = {
      ...this.activeBiome,
      skyHex: atmoHex,
      fogHex: atmoHex,
      oceanHex,
      islandGrassHex: grassPrimaryHex,
      gravityMultiplier: cfg.player.gravityScale,
    };

    // Update GPU exposure / bloom / palette & atmosphere time/weather
    this.gpuEngine?.applyConfig({
      exposure: cfg.graphics.exposure,
      bloomStrength: cfg.graphics.bloomIntensity,
    });
    this.settings = {
      ...this.settings,
      gpuExposure: cfg.graphics.exposure,
      gpuBloomStrength: cfg.graphics.bloomIntensity,
      astrophysicsPalette: cfg.graphics.astrophysicsPalette,
      timeOfDayHours: cfg.world.timeOfDayHours,
      weatherMode: cfg.world.weather,
    };

    if (cfg.economy.unlockAllSectors || cfg.economy.unlockAllInstruments) {
      this.allFeaturesUnlockedOverride = true;
    }

    // Update companion buddy count visibility immediately
    const desiredBuddies = this.getDesiredBuddyCount();
    for (let i = 0; i < this.sanctuaryCapys.length; i++) {
      const vis = i < desiredBuddies;
      this.sanctuaryCapys[i].capy.visible = vis;
      this.sanctuaryCapys[i].capy.matrixWorldAutoUpdate = vis;
    }

    // Seed starting snake length if greater than current and reset starting conditions on regenerate
    if (regenerate) {
      // Regenerate Sanctuary wildflowers & pebbles deterministically with proceduralPrng
      if (this.sanctuaryDecorMesh) {
        const grassAccHex = parseHexColorString(cfg.world.grassAccentHex, 0x7cc444);
        const palette = [grassAccHex, 0xfef08a, 0xf472b6, 0x93c5fd, 0xd8b4fe];
        let placed = 0;
        let cand = 0;
        while (placed < 64 && cand < 360) {
          const r = 4.2 + this.proceduralPrng() * 27.5;
          const theta = this.proceduralPrng() * Math.PI * 2;
          const px = Math.cos(theta) * r;
          const pz = Math.sin(theta) * r;
          cand++;
          if (Math.hypot(px, pz) > 31.8) continue;
          if (this.homePool && Math.hypot(px - this.homePool.centerX, pz - this.homePool.centerZ) < 5.6) continue;
          if (Math.hypot(px - CHRONO_PAD_X, pz - CHRONO_PAD_Z) < 3.6) continue;
          let hitsStatic = false;
          for (let t = 0; t < this.sanctuaryTrees.length; t++) {
            const tr = this.sanctuaryTrees[t];
            if (Math.hypot(px - tr.x, pz - tr.z) < tr.trunkRadius + 0.85) {
              hitsStatic = true;
              break;
            }
          }
          if (hitsStatic) continue;
          _dummyObj.position.set(px, 0.05, pz);
          _dummyObj.scale.setScalar(0.65 + this.proceduralPrng() * 0.65);
          _dummyObj.rotation.set(0, theta, 0);
          _dummyObj.updateMatrix();
          this.sanctuaryDecorMesh.setMatrixAt(placed, _dummyObj.matrix);
          _colorHelper.setHex(palette[placed % palette.length]);
          this.sanctuaryDecorMesh.setColorAt(placed, _colorHelper);
          placed++;
        }
        this.sanctuaryDecorMesh.count = placed;
        this.sanctuaryDecorMesh.instanceMatrix.needsUpdate = true;
        if (this.sanctuaryDecorMesh.instanceColor) {
          this.sanctuaryDecorMesh.instanceColor.needsUpdate = true;
        }
      }

      // Re-seed all minigame pools deterministically without allocating new meshes/textures
      if (this.sporePoolsInitialized) this.resetSporeGame();
      if (this.runnerPoolsInitialized) this.refreshRunnerCircuitGates();
      if (this.fallGuysInitialized) this.resetFallGuysGame(false);
      if (this.surfaceWorldsBuilt) {
        this.sanitizeBuildingNonClipping();
        this.refreshSanctuaryBuildings();
      } else {
        this.pendingProceduralConfigSync = true;
      }
    }

    this.applyFogSetting();
    this.invalidateZoomThumbnails();
    this.emitTelemetry();
    this.callbacks.onUniverseScaleChange?.(this.getUniverseScaleTelemetry());
  }

  public selectCapyHero(index: number, confirmAndPlay: boolean = false) {
    this.ensureSurfaceReadyForMode('sanctuary', 'capy_selection');
    this.selectedCapyHeroIndex = THREE.MathUtils.clamp(
      index,
      0,
      PLAYABLE_CAPY_HEROES.length - 1
    );
    this.activeHeroSpec = PLAYABLE_CAPY_HEROES[this.selectedCapyHeroIndex];

    // Update 3D selection ring highlights
    this.selectableCapyRings.forEach((ring, idx) => {
      const mat = ring.material as THREE.MeshBasicMaterial;
      const isSelected = idx === this.selectedCapyHeroIndex;
      mat.color.setHex(isSelected ? 0xfacc15 : 0x38bdf8);
      mat.opacity = isSelected ? 0.95 : 0.38;
      ring.scale.setScalar(isSelected ? 1.18 : 1.0);
    });

    // Synchronize Head Orange color & Dachshund coat with selected Capybara hero
    this.activeHeadOrangeIndex =
      CapyModelGenerator.skinDefaultOrangeIndex[this.activeHeroSpec.skin] ?? 0;
    const heroOrange = HEAD_ORANGE_VARIETIES[this.activeHeadOrangeIndex];

    if (this.heroCapyBuilt) {
      CapyModelGenerator.updateCapyAppearance(
        this.heroCapy,
        this.activeHeroSpec.hat,
        this.activeHeroSpec.skin,
        this.activeHeroSpec.mutations,
        heroOrange.colorHex
      );
    }
    this.stats.activeSkin = this.activeHeroSpec.skin;
    this.stats.activeHat = this.activeHeroSpec.hat;
    this.syncDachshundSkinAndOrange();

    AudioService.playUiClick('select');

    if (confirmAndPlay) {
      AudioService.playPrestigeFanfare();
      this.setCosmicStage('playing');
      this.resetDachshundTrail();
      this.updateDachshundTransforms(0);
      const landingTarget = this.pendingLandingPlayStyle;
      this.pendingLandingPlayStyle = 'sanctuary';
      if (landingTarget && landingTarget !== 'sanctuary') {
        this.switchMode(landingTarget, true);
      }
    } else {
      this.emitCosmicState();
    }
  }

  public confirmSelectedCapyHero() {
    this.selectCapyHero(this.selectedCapyHeroIndex, true);
  }

  public stepCosmicBack() {
    if (this.cosmicStage === 'capy_selection') {
      this.setCosmicStage('planet_orbit');
    } else if (this.cosmicStage === 'planet_orbit') {
      this.setCosmicStage('star_system_view');
    } else if (this.cosmicStage === 'star_system_view') {
      this.setCosmicStage('galaxy_view');
    } else if (this.cosmicStage === 'galaxy_view') {
      this.setCosmicStage('universe_flight');
    }
  }

  public handleCanvasTapRaycast(ndcX: number, ndcY: number): boolean {
    if (this.seamlessZoomActive) {
      if (computeSolarSystemMapBlend(this.currentLogScaleMeters) > 0.1) {
        _pointerNdc.set(ndcX, ndcY);
        _raycaster.setFromCamera(_pointerNdc, this.camera);
        const solarHit = this.seamlessUniverse.raycastSolarSystemPlanet(_raycaster);
        if (solarHit) {
          if (solarHit.orbitalPlanetId) {
            this.flyToOrbitalPlanet(solarHit.orbitalPlanetId, { autoLand: false });
          } else {
            this.setSeamlessLogScale(solarHit.targetLogMeters, false);
          }
          return true;
        }
      }
      if (Math.abs(this.currentLogScaleMeters - CAPYBARA_FOREST_LOG_METERS) <= 0.9) {
        this.resumeSurfacePlayFromForest(false);
        this.isJumping = true;
        return true;
      }
      if (this.currentLogScaleMeters >= 26.5 && this.cosmicStage === 'singularity') {
        this.triggerBigBang();
        return true;
      }
      return false;
    }
    if (this.cosmicStage === 'singularity') {
      this.triggerBigBang();
      return true;
    }
    _pointerNdc.set(ndcX, ndcY);
    _raycaster.setFromCamera(_pointerNdc, this.camera);

    if (this.cosmicStage === 'big_bang') {
      const perturbed = this.cosmicBuilder
        ? this.cosmicBuilder.handleBigBangRaycastPerturbation(_raycaster, this.camera)
        : false;
      if (perturbed) {
        AudioService.playCosmicWarp(1.12);
        this.emitCosmicState();
        return true;
      }
      return false;
    }

    if (this.cosmicStage === 'capy_selection') {
      const hits = _raycaster.intersectObjects(this.selectableCapyHitMeshes, false);
      if (hits.length > 0) {
        const idx = hits[0].object.userData?.index;
        if (typeof idx === 'number') {
          this.selectCapyHero(idx, false);
          return true;
        }
      }
      return false;
    }

    if (this.cosmicStage !== 'playing' && this.cosmicBuilder) {
      const hits = _raycaster.intersectObjects(this.cosmicBuilder.clickableObjects, false);
      if (hits.length > 0) {
        const { cosmicType, index } = hits[0].object.userData || {};
        if (cosmicType === 'galaxy' && typeof index === 'number') {
          this.selectGalaxy(index);
          return true;
        }
        if (cosmicType === 'star' && typeof index === 'number') {
          this.selectStarSystem(index);
          return true;
        }
        if (cosmicType === 'planet' && typeof index === 'number') {
          this.selectPlanet(index);
          return true;
        }
        if (cosmicType === 'asteroid_belt') {
          this.selectAsteroidBelt();
          return true;
        }
        if (cosmicType === 'landing' && typeof index === 'number') {
          this.selectLandingSpot(index);
          return true;
        }
      }
    }

    // Interactive Sanctuary Building Placement Ghost confirmation on canvas tap
    if (
      this.cosmicStage === 'playing' &&
      this.currentMode === 'sanctuary' &&
      this.placementGhost.active &&
      this.placementGhost.type
    ) {
      this.updateBuildingPlacementGhostFromNdc(ndcX, ndcY);
      if (this.placementGhost.valid) {
        const { type, name, x, z, description } = this.placementGhost;
        this.cancelBuildingPlacementGhost();
        this.callbacks.onBuildingGhostConfirmed?.(type, name, x, z, description);
      } else {
        AudioService.playSplash();
        this.callbacks.onModeNotification?.(
          'Placement blocked — choose open meadow turf clear of trees & Home Pool'
        );
      }
      return true;
    }

    // While flying in the UFO, clicking/tapping the ground flies straight to that spot!
    if (
      this.cosmicStage === 'playing' &&
      !this.seamlessZoomActive &&
      this.ufoFlightState.phase === 'air_flight'
    ) {
      if (_raycaster.ray.intersectPlane(_capyGroundPlane, _capyGroundHit)) {
        this.setUfoAirFlightDestination(_capyGroundHit.x, _capyGroundHit.z);
        return true;
      }
    }

    return false;
  }

  private emitCosmicState() {
    this.callbacks.onCosmicStateChange?.(
      this.cosmicStage,
      this.selectedGalaxyIndex,
      this.selectedStarIndex,
      this.selectedPlanetIndex,
      this.selectedLandingIndex,
      this.selectedCapyHeroIndex,
      this.cosmicBuilder ? this.cosmicBuilder.getFlashIntensity() : 0
    );
  }

  // ============================================================================
  // 1. PHOTOREALISTIC SANCTUARY, HOME POOL & EXPONENTIAL FRUIT TREES (WORLD 0, 0)
  // ============================================================================
  private buildSanctuary() {
    this.forestBuildersMod?.buildSanctuaryOnHost(this.getForestBuilderHost());
  }

  /**
   * Checks whether a candidate Sanctuary structure footprint at (x, z) is completely clear of
   * the Home Pool (basin, boulders, tap post & overflow apron), all 8 procedural trees
   * (flared buttress roots & crowns), portals, Hero spawn, and existing structures.
   */
  public isStaticSpotClearForBuilding(
    x: number,
    z: number,
    buildingRadius: number = 2.05,
    ignoreBuildingIndex: number = -1
  ): boolean {
    return isSanctuarySpotClear(
      {
        chronoPadX: CHRONO_PAD_X,
        chronoPadZ: CHRONO_PAD_Z,
        homePool: this.homePool,
        trees: this.sanctuaryTrees,
        portals: this.sanctuaryPortals,
        buildings: this.stats.buildings,
      },
      x,
      z,
      buildingRadius,
      ignoreBuildingIndex
    );
  }

  public findClearBuildingSpot(preferredIdx: number = 0): { x: number; z: number } {
    return findClearSanctuarySpot(
      {
        chronoPadX: CHRONO_PAD_X,
        chronoPadZ: CHRONO_PAD_Z,
        homePool: this.homePool,
        trees: this.sanctuaryTrees,
        portals: this.sanctuaryPortals,
        buildings: this.stats.buildings,
      },
      preferredIdx,
      2.05,
      -1,
      0.42
    );
  }

  private sanitizeBuildingNonClipping() {
    const ctx = {
      chronoPadX: CHRONO_PAD_X,
      chronoPadZ: CHRONO_PAD_Z,
      homePool: this.homePool,
      trees: this.sanctuaryTrees,
      portals: this.sanctuaryPortals,
      buildings: this.stats.buildings,
    };
    for (let i = 0; i < this.stats.buildings.length; i++) {
      const b = this.stats.buildings[i];
      const bRad = getSanctuaryBuildingRadius(b.type);
      if (!isSanctuarySpotClear(ctx, b.x, b.z, bRad, i)) {
        const spot = findClearSanctuarySpot(ctx, i * 7, bRad, i, 0.35);
        b.x = spot.x;
        b.z = spot.z;
      }
    }
  }

  public refreshSanctuaryBuildings() {
    const toRemove: THREE.Object3D[] = [];
    this.sanctuaryGroup.children.forEach((child) => {
      if (child.name.startsWith('building_')) toRemove.push(child);
    });
    toRemove.forEach((c) => {
      this.sanctuaryGroup.remove(c);
      disposeObject3DTree(c);
    });
    this.sanctuaryBuildingMeshes = [];

    // Guarantee zero overlap between buildings (including legacy saved coordinates), trees & Home Pool
    this.sanitizeBuildingNonClipping();

    this.stats.buildings.forEach((b) => {
      const bMesh = CapyModelGenerator.createBuildingByType(b.type, b.level);
      bMesh.name = `building_${b.id}`;
      bMesh.position.set(b.x, 0, b.z);
      const levelScale = 1 + Math.min(0.5, (b.level - 1) * 0.08);
      bMesh.scale.setScalar(levelScale);
      bMesh.userData.buildingType = b.type;
      bMesh.userData.__occluderRoot = bMesh;
      this.sanctuaryBuildingMeshes.push(bMesh);
      this.sanctuaryGroup.add(bMesh);
      // Freeze static Sanctuary building sub-meshes (keep trampoline pads dynamic for XPBD bounce squash)
      if (b.type !== 'trampoline_pad') {
        bMesh.updateMatrixWorld(true);
        bMesh.traverse((node) => {
          node.updateMatrix();
          node.matrixAutoUpdate = false;
        });
      }
    });

    const desiredBuddies = this.getDesiredBuddyCount();
    for (let i = 0; i < this.sanctuaryCapys.length; i++) {
      const vis = i < desiredBuddies;
      this.sanctuaryCapys[i].capy.visible = vis;
      this.sanctuaryCapys[i].capy.matrixWorldAutoUpdate = vis;
    }
    const trampSum = Math.max(1, this.getBuildingLevelSum('trampoline_pad'));
    this.physicsBridge?.setPhysicsTuning({
      trampolineBoostMultiplier: 1.0 + Math.max(0, trampSum - 1) * 0.1,
    });

    this.syncWorldPhysicsColliders();
    this.invalidateZoomThumbnails('capybara_forest');
  }

  public syncWorldPhysicsColliders() {
    if (!this.physicsBridge) return;
    const circles: StaticCircleColliderSpec[] = [];
    const boxes: StaticBoxColliderSpec[] = [];
    const softPads: Array<{ id: string; wx: number; wy: number; wz: number; radius: number }> = [
      {
        id: 'fallguys_launch_pad',
        wx: ZONE_LOCATIONS.fallguys.x,
        wy: 0.5,
        wz: ZONE_LOCATIONS.fallguys.z - 46.0,
        radius: 4.5,
      },
    ];

    for (let t = 0; t < this.sanctuaryTrees.length; t++) {
      const tr = this.sanctuaryTrees[t];
      circles.push({
        id: `tree_${t}`,
        wx: tr.x,
        wz: tr.z,
        radius: tr.trunkRadius,
        height: 4.5,
        restitution: 0.35,
        kind: 'tree',
      });
    }

    if (this.homePool) {
      this.physicsBridge.setHomePoolSpec({
        x: this.homePool.centerX,
        z: this.homePool.centerZ,
        radius: this.homePool.basinRadius,
        waterY: this.homePool.waterMesh.position.y,
      });
      for (let r = 0; r < this.homePool.rimColliders.length; r++) {
        const rock = this.homePool.rimColliders[r];
        circles.push({
          id: `rim_${r}`,
          wx: rock.x,
          wz: rock.z,
          radius: rock.radius,
          height: 1.4,
          restitution: 0.25,
          kind: 'boulder',
        });
      }
    }

    for (let bIdx = 0; bIdx < this.stats.buildings.length; bIdx++) {
      const b = this.stats.buildings[bIdx];
      if (b.type === 'trampoline_pad') {
        softPads.push({
          id: `pad_${b.id}`,
          wx: b.x,
          wy: 0.12,
          wz: b.z,
          radius: 1.95,
        });
      } else {
        circles.push({
          id: `bld_${b.id}`,
          wx: b.x,
          wz: b.z,
          radius: 1.48,
          height: 3.5,
          restitution: 0.2,
          kind: 'building',
        });
      }
    }
    this.physicsBridge.syncStaticWorldColliders(circles, boxes, softPads);
  }

  public getPhysicsTelemetry(): PhysicsEngineTelemetry {
    return this.physicsBridge.getTelemetry();
  }

  public getGpuEngineTelemetry(): GpuEngineTelemetry {
    return this.gpuEngine.getTelemetry();
  }

  public getPerformanceLogSnapshot(): PerformanceLogSnapshot {
    return this.performanceLog.getSnapshot(Date.now());
  }

  public clearPerformanceLog(): void {
    this.performanceLog.clear(Date.now());
  }

  public isPerformanceAnalysisEnabled(): boolean {
    return this.profiler.isEnabled();
  }

  /** Steps the adaptive GPU mitigation tier down one effective level (shared by idle recovery & CPU-bound unwind). */
  private stepAdaptiveMitigationDown(nowMs: number): void {
    this.adaptiveRecoveryAccumSec = 0;
    this.adaptiveLastStepMs = nowMs;
    const baseCfg = this.buildGpuConfigFromSettings(this.settings);
    const prevLevel = findPrevEffectiveMitigationLevel(
      this.adaptiveMitigationLevel,
      baseCfg,
      this.settings.autoCapyLod !== false,
      this.settings.manualCapyLodTier ?? 3
    );
    this.adaptiveMitigationLevel = prevLevel;
    const effCfg = this.buildEffectiveGpuConfig(this.settings, prevLevel);
    // Queue for start of next rAF before render() so recovery never flashes black
    this.pendingAdaptiveGpuConfig = effCfg;
    this.performanceLog.activeGovernorTier = prevLevel;
    this.performanceLog.disabledFeatures = this.adaptiveMitigationResult.disabledFeatures.slice();
    this.performanceLog.promotedFeatures = (this.adaptiveMitigationResult.promotedFeatures ?? []).slice();
    this.performanceLog.notifyTransitionWarmup(2);
  }

  public setPerformanceAnalysisEnabled(enabled: boolean): void {
    this.profiler.setEnabled(enabled);
  }

  public getPerformanceAnalysisSnapshot(): PerformanceAnalysisSnapshot {
    return this.profiler.getTelemetrySnapshot();
  }

  public formatPerformanceAnalysisReport(): string {
    return this.formatAnalysisReportWithSystemSummary();
  }

  /**
   * Shared SYSTEM SUMMARY lines (build/version/commit, URL/channel, device, GPU, scene, governor) so every
   * pasted telemetry report identifies exactly which build, page, and hardware produced it.
   */
  private buildSystemSummaryLines(): string[] {
    const extra: string[] = [];
    try {
      const gpu = this.gpuEngine?.getTelemetry();
      if (gpu) {
        extra.push(
          `GPU: ${gpu.backendLabel} | ${gpu.gpuRenderer || 'Default'}${gpu.isSoftwareGl ? ' [SOFTWARE GL]' : ''} | Preset ${gpu.qualityPreset}`
        );
        extra.push(
          `Memory: JS Heap ${
            gpu.jsHeapUsedMB !== null ? `${gpu.jsHeapUsedMB}/${gpu.jsHeapTotalMB ?? '?'}MB` : 'n/a'
          } | Est VRAM ${gpu.estimatedTotalVramMB}MB${gpu.lowMemoryModeActive ? ' [LEAN MEM]' : ''}`
        );
      }
    } catch {
      // GPU telemetry unavailable (headless/tests)
    }
    const perf = this.performanceLog.getSnapshot(Date.now());
    const capLabel = perf.maxFpsLimit > 0 ? `${perf.maxFpsLimit}` : 'Unlim';
    extra.push(
      `Scene: ${this.currentMode}${this.seamlessZoomActive ? ` · ${this.cosmicStage}` : ''} | Target ${perf.fpsTarget} FPS (Cap ${capLabel}) | AutoOpt ${
        perf.autoOptimizerEnabled ? `ON T${perf.activeGovernorTier}` : 'OFF'
      }`
    );
    if (this.capytorioEngine) {
      extra.push(
        `Capytorio: Peaceful Dogs ${this.capytorioEngine.peacefulSausageDogs ? 'ON' : 'OFF'} | Active Dogs ${
          this.capytorioEngine.sausageDogSystem?.getActiveDogs().length ?? 0
        } (Far LOD ${this.capytorioEngine.sausageDogSystem?.getFarLodDogCount?.() ?? 0})`
      );
    }
    return formatSystemSummaryLines({ extraLines: extra });
  }

  private formatAnalysisReportWithSystemSummary(): string {
    const report = this.profiler.formatAnalysisReport();
    const nl = report.indexOf('\n');
    const header = nl >= 0 ? report.slice(0, nl) : report;
    const body = nl >= 0 ? report.slice(nl + 1) : '';
    return [
      header,
      'SYSTEM SUMMARY:',
      ...this.buildSystemSummaryLines(),
      '----------------------------------------',
      body,
    ].join('\n');
  }

  /**
   * Single unified performance log (replaces the former Summary / Analysis / Detail tabs): system summary,
   * pacing summary, CPU/GPU profiler analysis with the Capytorio district breakdown, scene context, graphics
   * pipeline, RAM/VRAM metrics, and the grouped incident log. Built on demand only (never per frame).
   */
  public generatePerformanceDebugReport(): string {
    const perf = this.performanceLog.getSnapshot(Date.now());
    const gpu = this.gpuEngine.getTelemetry();
    const rInfo = (this.renderer as unknown as {
      info?: {
        render?: { calls?: number; triangles?: number; lines?: number; points?: number; frame?: number };
        memory?: { geometries?: number; textures?: number };
      };
    })?.info;

    const capLabel = perf.maxFpsLimit > 0 ? `${perf.maxFpsLimit}` : 'Unlim';
    const disabledStr =
      perf.disabledFeatures.length > 0 ? perf.disabledFeatures.join(', ') : 'None (Full Quality)';

    const lines: string[] = [];
    lines.push('=== CAPYGAME PERFORMANCE LOG ===');
    lines.push('--- SYSTEM SUMMARY ---');
    lines.push(...this.buildSystemSummaryLines());
    lines.push('');
    lines.push('--- PERFORMANCE SUMMARY ---');
    lines.push(`Target: ${perf.fpsTarget} FPS | Max Cap: ${capLabel} | Auto GPU Optimizer: ${perf.autoOptimizerEnabled ? `ON Tier ${perf.activeGovernorTier}` : 'OFF'}`);
    lines.push(`FPS: Live ${perf.liveFps} | Avg ${perf.avgFps} | Min ${perf.minFps} | Dropped Frames ${perf.droppedFramesCount}`);
    if (perf.simUpsActive) {
      lines.push(
        `Sim UPS: Live ${perf.liveUps ?? 60} | Avg ${perf.avgUps ?? 60} / Target ${perf.targetUps ?? 60} | Avg Tick ${(perf.avgSimTickMs ?? 0).toFixed(2)}ms${perf.upsBudgetThrottled ? ' [BUDGET THROTTLED]' : ''} | Sleeping ${perf.sleepingMachinesPct ?? 0}% | Belt Lines ${perf.activeBeltLines ?? 0} | Off-Thread Planets ${perf.backgroundPlanetsOffThread ?? 0}`
      );
    }
    lines.push(`Frame Time: Avg ${perf.avgFrameMs}ms | P95 ${perf.p95FrameMs}ms | Max Spike ${perf.maxFrameMs}ms`);
    lines.push(`Active GPU Reductions: ${disabledStr}`);
    lines.push(`Alerts: ${perf.alertCount} | Last: ${perf.lastAlertSummary ?? 'None'}`);
    lines.push('');
    lines.push('--- CPU/GPU PROFILER ANALYSIS ---');
    if (!this.profiler.isEnabled()) {
      lines.push('Profiler is off: enable Performance Analysis in Settings for per-module CPU/GPU timings.');
    } else {
      lines.push(...this.profiler.formatAnalysisSectionLines());
    }
    lines.push('');
    lines.push('--- SCENE & SCALE CONTEXT ---');
    lines.push(`Mode: ${this.currentMode} | Cosmic Stage: ${this.cosmicStage} | Seamless Zoom: ${this.seamlessZoomActive ? 'ON' : 'OFF'}`);
    lines.push(`Scale: ${this.currentLogScaleMeters.toFixed(2)} log-m (Target ${this.targetLogScaleMeters.toFixed(2)}) | Cosmic Age: ${computeCosmicAgeGyr(this.currentLogScaleMeters).toFixed(2)} Gyr`);
    lines.push(`Vessel: ${this.vesselMode} | Cruise: ${this.cruiseVelocityLogPerSec.toFixed(2)} log/s (Dir ${this.autoZoomDirection})`);
    lines.push(`Buildings: ${this.stats.buildings.length} | Capy Heroes: ${PLAYABLE_CAPY_HEROES.length}`);
    lines.push('');
    lines.push('--- GRAPHICS PIPELINE & GPU TELEMETRY ---');
    lines.push(`Backend: ${gpu.backendLabel} | Renderer: ${gpu.gpuRenderer} | Software GL: ${gpu.isSoftwareGl}`);
    lines.push(`Quality Preset: ${gpu.qualityPreset} | Tone Mapping: ${gpu.toneMapping} (Exposure ${gpu.exposure.toFixed(2)})`);
    lines.push(`Shadows: ${gpu.shadowCasterMode.toUpperCase()} (Map ${gpu.shadowMapSize}px, Quality ${gpu.shadowQuality})`);
    lines.push(`Bloom: ${gpu.bloomEnabled ? 'ON' : 'OFF'} | SSAO/GTAO: ${gpu.ssaoEnabled ? 'ON' : 'OFF'} | PostProcessing: ${gpu.postProcessingActive ? 'ON' : 'OFF'} | Filter: ${gpu.visualFilterLabel}`);
    lines.push(`Anti-Aliasing: ${gpu.antiAliasing} (MSAA ${gpu.msaaSamples}) | Render Scale: ${gpu.resolutionScale}x (DPR ${gpu.effectivePixelRatio}) | Anisotropy: ${gpu.activeAnisotropy}/${gpu.maxHardwareAnisotropy}`);
    lines.push('');
    lines.push('--- THREE.JS RAM & VRAM METRICS ---');
    lines.push(`Draw Calls: ${gpu.drawCalls} | Triangles: ${(rInfo?.render?.triangles ?? gpu.triangles).toLocaleString()} | Lines: ${rInfo?.render?.lines ?? 0} | Points: ${rInfo?.render?.points ?? 0}`);
    lines.push(`Geometries: ${rInfo?.memory?.geometries ?? gpu.geometriesInVram} (~${gpu.estimatedGeoVramMB} MB) | Textures: ${rInfo?.memory?.textures ?? gpu.texturesInVram} (~${gpu.estimatedTexVramMB} MB) | FBO/Shadow Targets: ~${gpu.estimatedRenderTargetVramMB} MB`);
    lines.push(`Estimated Total VRAM: ~${gpu.estimatedTotalVramMB} MB | Shader Programs: ${gpu.shaderPrograms}`);
    lines.push(
      `JS Heap RAM: ${gpu.jsHeapUsedMB !== null ? `${gpu.jsHeapUsedMB} MB used / ${gpu.jsHeapTotalMB ?? '?'} MB total` : 'Not exposed by browser'} | Lean Memory Mode: ${gpu.lowMemoryModeActive ? 'ON' : 'OFF'}`
    );
    lines.push('');
    lines.push('--- INCIDENT LOG (GROUPED) ---');
    if (perf.entries.length === 0) {
      lines.push(`Zero frame drops recorded (steady ${perf.fpsTarget} FPS target).`);
    } else {
      perf.entries.forEach((e, idx) => {
        const rep = e.repeatCount && e.repeatCount > 1 ? ` [x${e.repeatCount}]` : '';
        const fpsRange = e.minFps && e.maxFps && e.minFps !== e.maxFps ? `${e.minFps}-${e.maxFps}` : `${e.fps}`;
        const timeRange = e.lastElapsedLabel && e.lastElapsedLabel !== e.elapsedLabel ? `${e.elapsedLabel}-${e.lastElapsedLabel}` : e.elapsedLabel;
        lines.push(`[${idx + 1}]${rep} T+${timeRange} | ${fpsRange} FPS (Spike ${e.maxFrameMs ?? e.frameMs} ms) | ${e.severity.toUpperCase()} | ${e.stageLabel}`);
        lines.push(`    Cause: ${e.cause} -> ${e.mitigation}`);
        if (e.hotspotSummary) {
          lines.push(`    Culprit: ${e.hotspotSummary}`);
        }
      });
    }
    lines.push('=== END OF REPORT ===');

    return lines.join('\n');
  }

  private buildAlertDiagnosticSnapshot(
    severity: 'warn' | 'critical',
    fps: number,
    effectiveMs: number,
    workMs: number,
    stageLabel: string,
    cause: string,
    mitigation: string
  ): { hotspotSummary: string; diagnosticReport: string } {
    const nowMs = Date.now();
    const perf = this.performanceLog.getSnapshot(nowMs);
    const gpu = this.gpuEngine.getTelemetry();
    const rInfo = (this.renderer as unknown as {
      info?: {
        render?: { calls?: number; triangles?: number; lines?: number; points?: number };
        memory?: { geometries?: number; textures?: number };
      };
    })?.info;

    const drawCalls = rInfo?.render?.calls ?? gpu.drawCalls;
    const triangles = rInfo?.render?.triangles ?? gpu.triangles;
    const profilerOn = this.profiler.isEnabled();
    const hotspotSummary = profilerOn
      ? this.profiler.getSpikeCulpritSummary(effectiveMs, workMs, drawCalls, triangles)
      : `CPU Work ${workMs.toFixed(1)}ms / Wall ${effectiveMs.toFixed(1)}ms (${drawCalls} draws)`;

    const effTarget = this.performanceLog.getEffectiveTargetFps();
    const budgetMs = 1000 / Math.max(24, effTarget);
    const gpuTimerMs =
      profilerOn && this.profiler.isGpuTimerAvailable() ? this.profiler.getAvgGpuExecutionMs() : 0;
    const avgGpuSubmitMs =
      profilerOn && !this.profiler.isGpuTimerAvailable()
        ? this.profiler.getAvgPhaseMs('gpu_render_submit')
        : 0;
    const bottleneck = classifyGovernorBottleneck(
      budgetMs,
      workMs,
      gpuTimerMs,
      profilerOn ? this.profiler.getAvgTotalCpuMs() : workMs,
      effectiveMs,
      avgGpuSubmitMs
    );
    const bottleneckLabel =
      bottleneck === 'gpu'
        ? 'GPU-BOUND'
        : bottleneck === 'cpu_gpu_headroom'
          ? 'CPU-BOUND (GPU headroom available)'
          : 'MIXED / VSYNC / GC STALL';

    const lines: string[] = [];
    lines.push('=== CAPYGAME FRAME DROP ALERT DIAGNOSTIC ===');
    lines.push(
      `Severity: ${severity.toUpperCase()} | Stage: ${stageLabel} | Spike: ${effectiveMs.toFixed(1)}ms (${fps} FPS vs ${effTarget} FPS target / ${budgetMs.toFixed(1)}ms budget)`
    );
    lines.push(`Primary Culprit: ${hotspotSummary}`);
    lines.push(`Bottleneck Classification: ${bottleneckLabel}`);
    lines.push(`Trigger: ${cause} -> ${mitigation}`);
    lines.push(
      `Active Auto-Opt: ${perf.autoOptimizerEnabled ? `ON Tier ${perf.activeGovernorTier}` : 'OFF'} | Reductions: ${
        perf.disabledFeatures.length > 0 ? perf.disabledFeatures.join(', ') : 'None (Full Quality)'
      }`
    );
    lines.push('');
    lines.push('--- SPIKE FRAME INSTANT CPU/GPU BREAKDOWN ---');
    if (profilerOn) {
      lines.push(...this.profiler.formatSpikeFrameBreakdownLines(effectiveMs, workMs));
    } else {
      lines.push(`Wall ${effectiveMs.toFixed(1)}ms | Main-Thread Work ${workMs.toFixed(1)}ms (Profiler OFF)`);
    }
    lines.push('');
    lines.push('--- ROLLING CPU/GPU PROFILER ANALYSIS (LAST 60 FRAMES) ---');
    if (profilerOn) {
      lines.push(...this.profiler.formatAnalysisSectionLines());
    } else {
      lines.push('Profiler is off: enable Performance Analysis in Settings for per-module timings.');
    }
    lines.push('');
    lines.push('--- SCENE & CAPYTORIO CONTEXT ---');
    lines.push(
      `Mode: ${this.currentMode} | Cosmic Stage: ${this.cosmicStage} | Seamless Zoom: ${this.seamlessZoomActive ? 'ON' : 'OFF'} | Scale: ${this.currentLogScaleMeters.toFixed(2)} log-m`
    );
    if (this.currentMode === 'capytorio' && this.capytorioEngine) {
      const altMeters = Math.round(
        this.getCapytorioCameraMode() === 'oblique' ? 26 * this.capytorioObliqueZoomDist : 26
      );
      const dogCount = this.capytorioEngine.sausageDogSystem?.getActiveDogs().length ?? 0;
      const lodTel = this.capytorioRenderer?.fillLodTelemetry({
        smoothedFps: fps,
        effectiveTargetFps: 60,
        detectedRefreshHz: 60,
        qualityTier: 0,
        tierLabel: 'Full Detail',
        viewDistanceScale: 1,
        dynamicFpsScaling: this.settings.capytorioLod?.dynamicFpsScaling !== false,
      });
      lines.push(
        `Capytorio: Surface ${this.capytorioEngine.surfaceId} | Camera ${this.getCapytorioCameraMode()} (~${altMeters}m alt) | Machines ${this.capytorioEngine.machines.size} | Spilled Items ${this.capytorioEngine.spilledItems.length} | Active Dogs ${dogCount}`
      );
      if (lodTel) {
        lines.push(
          `Capytorio LOD: Preset ${this.settings.capytorioLod?.preset ?? 'auto'} | Tier ${lodTel.qualityTier} (${lodTel.tierLabel}, ${Math.round(lodTel.viewDistanceScale * 100)}%) | Target ${lodTel.effectiveTargetFps} FPS (Display ~${lodTel.detectedRefreshHz} Hz)`
        );
      }
      if (perf.simUpsActive) {
        lines.push(
          `Sim UPS: Live ${perf.liveUps ?? 60} / Avg ${perf.avgUps ?? 60} (Tick ${(perf.avgSimTickMs ?? 0).toFixed(2)}ms) | Sleeping ${perf.sleepingMachinesPct ?? 0}% | Belt Lines ${perf.activeBeltLines ?? 0} | BG Planets ${perf.backgroundPlanetsOffThread ?? 0}`
        );
      }
    }
    lines.push('');
    lines.push('--- GPU PIPELINE, DRAW CALLS & MEMORY ---');
    lines.push(`Backend: ${gpu.backendLabel} | Renderer: ${gpu.gpuRenderer} | Software GL: ${gpu.isSoftwareGl}`);
    lines.push(
      `Preset: ${gpu.qualityPreset} | AA: ${gpu.antiAliasing} (MSAA ${gpu.msaaSamples}) | Scale: ${gpu.resolutionScale}x (DPR ${gpu.effectivePixelRatio}) | Aniso: ${gpu.activeAnisotropy}/${gpu.maxHardwareAnisotropy}`
    );
    lines.push(
      `Shadows: ${gpu.shadowCasterMode.toUpperCase()} (${gpu.shadowMapSize}px, ${gpu.shadowQuality}) | PostFX: ${gpu.postProcessingActive ? 'ON' : 'OFF'} | SSAO: ${gpu.ssaoEnabled ? 'ON' : 'OFF'} | Bloom: ${gpu.bloomEnabled ? 'ON' : 'OFF'}`
    );
    lines.push(
      `Draw Calls: ${drawCalls} | Triangles: ${triangles.toLocaleString()} | Lines: ${rInfo?.render?.lines ?? 0} | Points: ${rInfo?.render?.points ?? 0}`
    );
    lines.push(
      `VRAM Est: ~${gpu.estimatedTotalVramMB} MB (Geo ${rInfo?.memory?.geometries ?? gpu.geometriesInVram} / Tex ${rInfo?.memory?.textures ?? gpu.texturesInVram} / FBO ~${gpu.estimatedRenderTargetVramMB} MB) | Shaders: ${gpu.shaderPrograms}`
    );
    lines.push(
      `JS Heap: ${gpu.jsHeapUsedMB !== null ? `${gpu.jsHeapUsedMB} MB / ${gpu.jsHeapTotalMB ?? '?'} MB` : 'Not exposed'}`
    );
    lines.push('');
    lines.push('--- SYSTEM SUMMARY ---');
    lines.push(...this.buildSystemSummaryLines());
    lines.push('=== END OF ALERT DIAGNOSTIC ===');

    return {
      hotspotSummary,
      diagnosticReport: lines.join('\n'),
    };
  }

  public setLock60Fps(enabled: boolean): void {
    this.performanceLog.lock60FpsEnabled = enabled;
    this.settings = { ...this.settings, lock60FpsGovernor: enabled };
    if (!enabled && this.adaptiveMitigationLevel !== 0) {
      this.adaptiveMitigationLevel = 0;
      this.adaptiveLowPerfStreak = 0;
      this.adaptiveRecoveryAccumSec = 0;
      this.adaptivePromotionAccumSec = 0;
      this.pendingAdaptiveGpuConfig = null;
      this.performanceLog.activeGovernorTier = 0;
      this.performanceLog.disabledFeatures = [];
      this.performanceLog.promotedFeatures = [];
      this.gpuEngine?.applyConfig(this.buildEffectiveGpuConfig(this.settings, 0));
      this.gpuEngine?.render();
      if (this.settings.autoCapyLod !== false) {
        this.applyGlobalCapyLodTier(3);
      }
      this.performanceLog.notifyTransitionWarmup(2);
    }
    ProgressionService.saveSettings(this.settings);
  }

  public recordSyntheticLagSpike(frameMs: number): void {
    const stageStr = this.seamlessZoomActive
      ? this.seamlessUniverse.getBandById(
          UNIVERSE_SCALE_BANDS[findNearestScaleBandIndex(this.currentLogScaleMeters)].id
        ).title
      : this.currentMode;
    this.pendingAlertWorkMs = Math.min(frameMs, 4.0);
    this.pendingAlertStageStr = stageStr;
    this.performanceLog.recordSyntheticLagSpike(
      frameMs,
      stageStr,
      this.performanceLog.lock60FpsEnabled
        ? 'Stepped LOD & PostFX load down to restore 60 FPS'
        : 'Logged frame drop alert',
      Date.now(),
      this.boundBuildAlertDiagnostics
    );
  }

  // ============================================================================
  // 2. SPORE EVOLUTION LAGOON (AT WORLD -75, -75)
  // ============================================================================
  private buildSporeWorld() {
    this.forestBuildersMod?.buildSporeWorldOnHost(this.getForestBuilderHost());
  }

  private initSporePools() {
    this.forestBuildersMod?.initSporePoolsOnHost(this.getForestBuilderHost());
  }

  private resetSporeGame() {
    this.sporeMass = 10 + (this.stats.evolutionStage - 1) * 5;
    this.sporeDnaEarned = 0;
    this.initSporePools();

    const targetOrbs = Math.min(
      MAX_SPORE_ORBS,
      Math.max(6, Math.round(this.proceduralConfig.districts.spore.planktonCount))
    );
    const targetCritters = Math.min(
      MAX_SPORE_CRITTERS,
      Math.max(2, Math.round(this.proceduralConfig.districts.spore.critterCount))
    );

    for (let i = 0; i < this.sporeOrbs.length; i++) {
      const orb = this.sporeOrbs[i];
      if (i < targetOrbs) {
        orb.active = true;
        orb.mesh.visible = true;
        const angle = this.proceduralPrng() * Math.PI * 2;
        const rad = 2 + this.proceduralPrng() * 30;
        orb.mesh.position.set(Math.cos(angle) * rad, 0.45, Math.sin(angle) * rad);
      } else {
        orb.active = false;
        orb.mesh.visible = false;
      }
    }

    for (let i = 0; i < this.sporeCritters.length; i++) {
      const critter = this.sporeCritters[i];
      if (i < targetCritters) {
        critter.active = true;
        critter.mesh.visible = true;
        critter.mesh.matrixWorldAutoUpdate = true;
        const angle = (i / targetCritters) * Math.PI * 2 + this.proceduralPrng() * 0.4;
        const rad = 8 + this.proceduralPrng() * 18;
        critter.mesh.position.set(Math.cos(angle) * rad, 0, Math.sin(angle) * rad);
        critter.vel.set(
          (this.proceduralPrng() - 0.5) * 5,
          0,
          (this.proceduralPrng() - 0.5) * 5
        );
        critter.changeDirTimer = 2 + this.proceduralPrng() * 3;
      } else {
        critter.active = false;
        critter.mesh.visible = false;
        critter.mesh.matrixWorldAutoUpdate = false;
      }
    }
  }

  private spawnSporeOrb() {
    for (let i = 0; i < this.sporeOrbs.length; i++) {
      const orb = this.sporeOrbs[i];
      if (!orb.active) {
        orb.active = true;
        orb.mesh.visible = true;
        const angle = this.proceduralPrng() * Math.PI * 2;
        const rad = 2 + this.proceduralPrng() * 30;
        orb.mesh.position.set(Math.cos(angle) * rad, 0.45, Math.sin(angle) * rad);
        return;
      }
    }
  }

  // ============================================================================
  // 3. CAPYTORIO INFINITE FACTORY (FAR HEMISPHERE AT WORLD +1200, 0 — LAZY LOADED)
  // ============================================================================
  public async ensureCapytorioLoaded(): Promise<CapytorioFactoryEngine | null> {
    if (this.capytorioEngine) return this.capytorioEngine;
    if (this.disposed) return null;
    if (!this.capytorioLoadPromise) {
      const latestStats = ProgressionService.loadStats();
      this.stats = latestStats;
      const hydrateRequiredTiers = async (
        runtime: CapytorioRuntimeBundle,
        saved: PlayerStats['capytorioFactory'] | null | undefined,
        pendingPlanet: CapytorioPlanetId | null
      ) => {
        const tiers = extractCapytorioRequiredTiers(saved, pendingPlanet);
        const tierLoads: Promise<unknown>[] = [];
        if (tiers.rails) tierLoads.push(runtime.ensureRailsTierLoaded());
        if (tiers.space) tierLoads.push(runtime.ensureSpaceTierLoaded());
        for (const pid of tiers.planets) {
          tierLoads.push(runtime.ensurePlanetTierLoaded(pid));
        }
        if (tierLoads.length > 0) {
          await Promise.all(tierLoads);
        }
      };

      this.capytorioLoadPromise = Promise.all([
        loadCapytorioRuntime(),
        ProgressionService.hydrateOverflowFactoryAsync(latestStats),
      ])
        .then(async ([runtime, hydratedOverflow]) => {
          if (this.disposed) return null;
          this.capytorioRuntime = runtime;
          const initialFactory =
            hydratedOverflow?.capytorioFactory ??
            latestStats.capytorioFactory ??
            this.stats.capytorioFactory ??
            null;
          await hydrateRequiredTiers(runtime, initialFactory, this.pendingCapytorioPlanetSurface);
          if (this.disposed) return null;
          if (!this.capytorioController) {
            this.capytorioController = new runtime.CapytorioPlayController(
              this as unknown as CapytorioHostBridge
            );
            this.capytorioController.wireM2StepCallbacks(this.capytorioStepCallbacks);
          }
          if (!this.capytorioEngine) {
            const sharedSpaceEngine = runtime.createSpacePlatformEngine();
            if (sharedSpaceEngine && initialFactory?.spacePlatforms) {
              sharedSpaceEngine.hydrate(initialFactory.spacePlatforms);
            }
            this.capytorioEngine = new runtime.CapytorioFactoryEngine(
              null,
              runtime.createFactoryExtensions(sharedSpaceEngine)
            );
            this.capytorioEngine.beltEndSpillEnabled = Boolean(
              this.settings.capytorioBeltEndSpill
            );
            this.capytorioEngine.freeBuildMode = Boolean(
              this.settings.capytorioFreeBuildMode
            );
            this.capytorioEngine.setPeacefulSausageDogs(
              Boolean(this.settings.capytorioPeacefulSausageDogs)
            );
            this.capytorioEngine.setMaxSausageDogLength(
              this.settings.capytorioMaxSausageDogLength ?? 24
            );
            this.capytorioEngine.bioInstantBuildBypass = false;
            this.capytorioEngine.bioDogShiftBypass = false;
            const initialBioSettings = this.buildCapytorioBioWorldSettings(this.settings);
            this.capytorioEngine.applyBioWorldSettings(initialBioSettings);
            this.capytorioRenderer?.setVisualTheme(initialBioSettings.visualTheme);
            this.capytorioUniverse = new runtime.CapytorioUniverseManager(
              this.capytorioEngine,
              initialFactory?.universe?.activeSurfaceId ?? 'capys_world',
              sharedSpaceEngine
            );
            if (initialFactory) {
              this.capytorioUniverse.hydrateUniverse(initialFactory, (sid, props, init) => {
                const eng = new runtime.CapytorioFactoryEngine(
                  init ?? null,
                  runtime.createFactoryExtensions(sharedSpaceEngine),
                  { surfaceId: sid, surfaceProperties: props, preserveActiveMapGen: true }
                );
                eng.surfaceId = sid;
                eng.surfaceProperties = props;
                eng.beltEndSpillEnabled = Boolean(this.settings.capytorioBeltEndSpill);
                eng.freeBuildMode = Boolean(this.settings.capytorioFreeBuildMode);
                eng.setPeacefulSausageDogs(Boolean(this.settings.capytorioPeacefulSausageDogs));
                eng.setMaxSausageDogLength(this.settings.capytorioMaxSausageDogLength ?? 24);
                eng.applyBioWorldSettings(initialBioSettings);
                return eng;
              });
              this.capytorioEngine = this.capytorioUniverse.getActiveEngine();
              this.applyCapytorioBioSettingsToLoadedSurfaces(initialBioSettings);
              this.capytorioController?.syncAfterUniverseHydrate();
            }
            if (this.pendingCapytorioPlanetSurface) {
              const targetPlanet = this.pendingCapytorioPlanetSurface;
              this.pendingCapytorioPlanetSurface = null;
              const currentPhysical = this.capytorioUniverse?.getPhysicalSurfaceId();
              const currentActive = this.capytorioUniverse?.getActiveSurfaceId();
              const remoteActive = this.capytorioController?.isRemoteViewActive() ?? false;
              if (
                currentPhysical !== targetPlanet ||
                currentActive !== targetPlanet ||
                remoteActive
              ) {
                this.capytorioController?.switchCapytorioPlanetSurface(targetPlanet);
              }
            }
            runtime.ensureLiveCapytorioLuaSync();
            this.unsubscribeCapytorioLua?.();
            this.unsubscribeCapytorioLua = runtime.subscribeCapytorioLuaChanges(() => {
              this.emitCapytorioSnapshot();
            });
          }
          const capytorioActiveOrDescending =
            this.currentMode === 'capytorio' ||
            this.capytorioGroup.visible ||
            (this.autoLandAtForestPending && this.autoLandTargetMode === 'capytorio');
          if (capytorioActiveOrDescending) {
            const initPose = evaluateCapytorioAltitudePose(this.capytorioObliqueZoomDist);
            const focusLocalX = this.capytorioController?.isRemoteViewActive()
              ? this.capytorioController.getRemoteCamLocalX()
              : this.heroLocalPos.x;
            const focusLocalZ = this.capytorioController?.isRemoteViewActive()
              ? this.capytorioController.getRemoteCamLocalZ()
              : this.heroLocalPos.z;
            this.ensureCapytorioRenderer()?.sync(
              this.capytorioEngine,
              CAPYTORIO_WORLD_ORIGIN_X + focusLocalX,
              CAPYTORIO_WORLD_ORIGIN_Z + focusLocalZ,
              0.016,
              this.worldEnv?.elapsedSeconds ?? 0,
              this.capytorioGroup.visible,
              this.getCapytorioCameraMode() === 'oblique' ? initPose.altitudeRadius : 26
            );
          }
          this.emitCapytorioSnapshot();
          this.emitTelemetry();
          this.performanceLog.notifyTransitionWarmup(8);
          this.adaptiveLowPerfStreak = 0;
          return this.capytorioEngine;
        })
        .catch((err) => {
          this.capytorioLoadPromise = null;
          console.error('[Capytorio] Failed to lazy-load factory runtime:', err);
          return null;
        });
    }
    return this.capytorioLoadPromise;
  }

  private buildCapytorioBioWorldSettings(settings: CapyGameSettings = this.settings) {
    return {
      visualTheme: (settings.capytorioVisualTheme === 'classic' ? 'classic' : 'bio') as
        | 'classic'
        | 'bio',
      honeyFuel: settings.capytorioBioHoneyFuel !== false,
      dogWorkShifts: Boolean(settings.capytorioBioDogWorkShifts),
      dogLeashMining: settings.capytorioBioDogLeashMining !== false,
      rippleOrePhysics: settings.capytorioBioRippleOrePhysics !== false,
      deepDigQuality: settings.capytorioBioDeepDigQuality !== false,
      beeConstruction: settings.capytorioBioBeeConstruction !== false,
    };
  }

  private applyCapytorioBioSettingsToLoadedSurfaces(
    bioSettings = this.buildCapytorioBioWorldSettings(this.settings)
  ): void {
    if (this.capytorioUniverse) {
      for (const surfaceId of this.capytorioUniverse.listSurfaces()) {
        this.capytorioUniverse.getSurfaceEngine(surfaceId)?.applyBioWorldSettings(bioSettings);
      }
    }
    this.capytorioEngine?.applyBioWorldSettings(bioSettings);
  }

  private ensureCapytorioRenderer(): Capytorio3DRenderer | null {
    return this.capytorioController ? this.capytorioController.ensureCapytorioRenderer() : null;
  }

  private buildCapytorioWorld() {
    this.capytorioController?.buildCapytorioWorld();
  }

  public getCapytorioSnapshot(): CapytorioUiSnapshot | null {
    return this.capytorioEngine ? this.capytorioEngine.getUiSnapshot() : null;
  }

  public getCapytorioController() {
    return this.capytorioController;
  }

  private emitCapytorioSnapshot(): void {
    this.capytorioController?.emitCapytorioSnapshot();
  }

  private markCapytorioDirty(): void {
    if (this.simLabSandboxActive) {
      this.emitCapytorioSnapshot();
      return;
    }
    this.capytorioController?.markCapytorioDirty();
  }

  public isSimLabSandboxActive(): boolean {
    return this.simLabSandboxActive;
  }

  public isSimLabTinkerEnabled(): boolean {
    return this.simLabTinkerEnabled;
  }

  public getSimLabPlaybackController() {
    return this.simLabController;
  }

  public tickSimLabSandbox(dt: number): void {
    if (!this.simLabSandboxActive || !this.simLabController) return;
    this.simLabController.tick(dt);
  }

  private async ensureSimLabSandboxMounted(): Promise<
    import('../capytorio/simlab/SimLabPlaybackController').SimLabPlaybackController | null
  > {
    if (this.disposed) return null;
    if (this.simLabSandboxActive && this.simLabController) {
      return this.simLabController;
    }
    if (this.simLabMountPromise) {
      return this.simLabMountPromise;
    }

    const mountTask = (async () => {
      await this.ensureCapytorioLoaded();
      if (this.disposed || !this.capytorioRuntime) return null;
      const rt = this.capytorioRuntime;

      // Ensure rails & space 3D tiers are ready so railway & orbital tests render natively
      await Promise.all([
        rt.ensureRailsTierLoaded().catch(() => null),
        rt.ensureSpaceTierLoaded().catch(() => null),
      ]);
      if (this.disposed) return null;

      if (!this.simLabSandboxActive) {
        // Flush and stash the player's real factory & global mapgen before touching any runtime handle
        this.flushCapytorioAutosave();
        this.stopCapytorioStarterTutorial(false);
        const savedPlayerFactory = this.capytorioEngine
          ? this.serializeCapytorioUniverse()
          : undefined;
        const savedMapPlanet = rt.getActiveCapytorioPlanet();
        const savedMapGen = rt.cloneCapytorioMapGenConfig(rt.getActiveCapytorioMapGen());

        this.simLabStash = {
          capytorioUniverse: this.capytorioUniverse,
          capytorioEngine: this.capytorioEngine,
          savedPlayerFactory,
          activeCapytorioPlanetId: this.activeCapytorioPlanetId,
          mapGenPlanetId: savedMapPlanet,
          mapGenConfig: savedMapGen,
          heroLocalX: this.heroLocalPos.x,
          heroLocalY: this.heroLocalPos.y,
          heroLocalZ: this.heroLocalPos.z,
          heroYaw: this.heroYaw,
          capytorioObliqueZoomDist: this.capytorioObliqueZoomDist,
          currentMode: this.currentMode,
          seamlessZoomActive: this.seamlessZoomActive,
          currentLogScaleMeters: this.currentLogScaleMeters,
        };

        // Switch viewport into Capytorio 3D mode (instant) before swapping the sandbox engine
        if (this.currentMode !== 'capytorio' || this.seamlessZoomActive || this.cosmicStage !== 'playing') {
          this.enterCapytorio(true);
        }

        const sandboxSpaceEngine = rt.createSpacePlatformEngine();
        const sandboxEngine = new rt.CapytorioFactoryEngine(
          null,
          rt.createFactoryExtensions(sandboxSpaceEngine)
        );
        sandboxEngine.freeBuildMode = true;
        sandboxEngine.altModeEnabled = true;
        const sandboxUniverse = new rt.CapytorioUniverseManager(
          sandboxEngine,
          'capys_world',
          sandboxSpaceEngine
        );

        this.simLabSandboxActive = true;
        this.simLabTinkerEnabled = false;
        this.capytorioUniverse = sandboxUniverse;
        this.capytorioEngine = sandboxEngine;
        this.clearCapytorioDirtyFlag();
        this.ensureCapytorioRenderer();
        this.emitCapytorioSnapshot();
      }

      if (!this.simLabController) {
        const mod = await import('../capytorio/simlab/SimLabPlaybackController');
        if (this.disposed || !this.simLabSandboxActive) return null;
        this.simLabController = new mod.SimLabPlaybackController(
          {
            getSandboxEngine: () =>
              this.simLabSandboxActive && !this.disposed ? this.capytorioEngine : null,
            getRenderer: () =>
              this.simLabSandboxActive && !this.disposed ? this.ensureCapytorioRenderer() : null,
            focusCameraOnTile: (gx: number, gz: number, zoomDist?: number) => {
              if (!this.simLabSandboxActive || this.disposed) return;
              const lx = gx * CAPYTORIO_TILE_SIZE;
              const lz = gz * CAPYTORIO_TILE_SIZE;
              this.heroLocalPos.set(lx, 0, lz);
              this.heroCapy.position.set(
                CAPYTORIO_WORLD_ORIGIN_X + lx,
                0,
                CAPYTORIO_WORLD_ORIGIN_Z + lz
              );
              if (typeof zoomDist === 'number' && Number.isFinite(zoomDist)) {
                this.capytorioObliqueZoomDist = Math.max(0.65, Math.min(2.2, zoomDist));
              } else {
                this.capytorioObliqueZoomDist = 1.15;
              }
              this.snapCameraToCurrentZone();
            },
            setTinkerModeEnabled: (enabled: boolean) => {
              if (!this.simLabSandboxActive || this.disposed) return;
              this.simLabTinkerEnabled = enabled;
            },
            emitHudSnapshot: () => {
              if (!this.simLabSandboxActive || this.disposed) return;
              this.emitCapytorioSnapshot();
            },
          },
          (snap) => {
            if (!this.simLabSandboxActive || this.disposed) return;
            this.callbacks.onSimLabSnapshot?.(snap);
          }
        );
      }

      return this.simLabController;
    })().finally(() => {
      if (this.simLabMountPromise === mountTask) {
        this.simLabMountPromise = null;
      }
    });

    this.simLabMountPromise = mountTask;
    return mountTask;
  }

  public async launchCapytorioSimLabTest(
    suiteId: string,
    testIdOrSlug: string,
    options?: { playlist?: boolean; tutorialSeed?: number }
  ): Promise<void> {
    const ctrl = await this.ensureSimLabSandboxMounted();
    if (!ctrl || this.disposed || !this.simLabSandboxActive || ctrl !== this.simLabController) return;
    await ctrl.startTest(suiteId, testIdOrSlug, options);
  }

  public async launchCapytorioSimLabPlaylist(suiteId: string): Promise<void> {
    const ctrl = await this.ensureSimLabSandboxMounted();
    if (!ctrl || this.disposed || !this.simLabSandboxActive || ctrl !== this.simLabController) return;
    await ctrl.startPlaylist(suiteId);
  }

  public exitCapytorioSimLabSandbox(options?: { restoreMode?: boolean }): void {
    if (!this.simLabSandboxActive) return;
    const restoreMode = options?.restoreMode !== false;

    this.simLabController?.dispose();
    this.simLabController = null;
    this.simLabTinkerEnabled = false;

    const sandboxUniverse = this.capytorioUniverse;
    const stash = this.simLabStash;
    this.simLabStash = null;
    this.simLabSandboxActive = false;

    if (sandboxUniverse && sandboxUniverse !== stash?.capytorioUniverse) {
      sandboxUniverse.dispose();
    }

    const rt = this.capytorioRuntime;
    if (stash) {
      if (rt) {
        rt.setActiveCapytorioPlanet(stash.mapGenPlanetId);
        rt.setActiveCapytorioMapGen(
          stash.mapGenConfig as Parameters<typeof rt.setActiveCapytorioMapGen>[0],
          stash.mapGenPlanetId
        );
      }
      this.activeCapytorioPlanetId = stash.activeCapytorioPlanetId;
      this.capytorioUniverse = stash.capytorioUniverse;
      this.capytorioEngine = stash.capytorioEngine;
      this.heroLocalPos.set(stash.heroLocalX, stash.heroLocalY, stash.heroLocalZ);
      this.heroYaw = stash.heroYaw;
      this.capytorioObliqueZoomDist = stash.capytorioObliqueZoomDist;

      const renderer = this.capytorioRenderer;
      if (renderer) {
        renderer.setAutopilotTargetBeacon(null, null, 'build', 0);
        renderer.setTutorialArchitecturalZones?.('off', null);
        if (this.capytorioEngine) {
          this.capytorioEngine.setMapSearchHighlights([]);
          renderer.sync(
            this.capytorioEngine,
            CAPYTORIO_WORLD_ORIGIN_X + this.heroLocalPos.x,
            CAPYTORIO_WORLD_ORIGIN_Z + this.heroLocalPos.z,
            0.016,
            this.worldEnv?.elapsedSeconds ?? 0,
            this.capytorioGroup.visible
          );
        }
      }

      if (restoreMode) {
        if (stash.seamlessZoomActive) {
          this.enterInfiniteZoom(stash.currentLogScaleMeters, true);
        } else if (stash.currentMode !== 'capytorio') {
          this.switchMode(stash.currentMode, true);
        } else {
          this.snapCameraToCurrentZone();
        }
      }
    }

    this.clearCapytorioDirtyFlag();
    this.callbacks.onSimLabSnapshot?.(null);
    this.emitCapytorioSnapshot();
  }

  public hydrateCapytorioFromStats(
    nextStats: PlayerStats,
    options?: { markDirty?: boolean }
  ): void {
    if (this.simLabSandboxActive) {
      this.exitCapytorioSimLabSandbox({ restoreMode: false });
    }
    this.stats = nextStats;
    if (!this.capytorioEngine) return;
    this.stopCapytorioStarterTutorial(false);
    const hydrateSaved = (saved: NonNullable<PlayerStats['capytorioFactory']>) => {
      const rt = this.capytorioRuntime;
      if (this.capytorioUniverse && rt) {
        const sharedSpace = this.capytorioUniverse.spacePlatformEngine;
        this.capytorioUniverse.hydrateUniverse(saved, (sid, props, init) => {
          const eng = new rt.CapytorioFactoryEngine(
            init ?? null,
            rt.createFactoryExtensions(sharedSpace),
            { surfaceId: sid, surfaceProperties: props, preserveActiveMapGen: true }
          );
          eng.surfaceId = sid;
          eng.surfaceProperties = props;
          eng.beltEndSpillEnabled = Boolean(this.settings.capytorioBeltEndSpill);
          eng.freeBuildMode = Boolean(this.settings.capytorioFreeBuildMode);
          eng.setPeacefulSausageDogs(Boolean(this.settings.capytorioPeacefulSausageDogs));
          eng.setMaxSausageDogLength(this.settings.capytorioMaxSausageDogLength ?? 24);
          return eng;
        });
        this.capytorioEngine = this.capytorioUniverse.getActiveEngine();
        this.capytorioController?.syncAfterUniverseHydrate();
        // Ensure any lazy tiers required by imported/restored saves attach cleanly
        const tiers = extractCapytorioRequiredTiers(saved);
        if (tiers.rails && rt.isRailsTierLoaded?.() === false) {
          void this.capytorioController?.ensureRailsTierAttachedAsync();
        }
        if (tiers.space && rt.isSpaceTierLoaded?.() === false) {
          void this.capytorioController?.ensureSpaceTierAttachedAsync();
        }
        for (const pid of tiers.planets) {
          if (rt.isPlanetTierLoaded?.(pid) === false) {
            void this.capytorioController?.ensurePlanetTierAttachedAsync(pid);
          }
        }
      } else {
        this.capytorioEngine?.hydrate(saved);
      }
    };
    if (nextStats.capytorioFactory) {
      hydrateSaved(nextStats.capytorioFactory);
    } else if (nextStats.capytorioFactoryOverflow) {
      void ProgressionService.hydrateOverflowFactoryAsync(nextStats).then((hydratedStats) => {
        if (this.disposed || !this.capytorioEngine || this.stats !== nextStats) return;
        if (hydratedStats.capytorioFactory) {
          hydrateSaved(hydratedStats.capytorioFactory);
        } else {
          if (this.capytorioController?.isRemoteViewActive()) {
            this.capytorioController.exitRemoteView();
          }
          if (this.capytorioUniverse) {
            this.capytorioEngine = this.capytorioUniverse.resetUniverseToSingleSurface('capys_world');
            this.capytorioController?.syncAfterUniverseHydrate();
          }
          this.capytorioEngine.resetToBlankStarterField();
        }
        if (options?.markDirty === false) {
          this.clearCapytorioDirtyFlag();
          this.emitCapytorioSnapshot();
        } else {
          this.markCapytorioDirty();
        }
      });
      return;
    } else {
      if (this.capytorioController?.isRemoteViewActive()) {
        this.capytorioController.exitRemoteView();
      }
      if (this.capytorioUniverse) {
        this.capytorioEngine = this.capytorioUniverse.resetUniverseToSingleSurface('capys_world');
        this.capytorioController?.syncAfterUniverseHydrate();
      }
      this.capytorioEngine.resetToBlankStarterField();
    }
    if (options?.markDirty === false) {
      this.clearCapytorioDirtyFlag();
      this.emitCapytorioSnapshot();
    } else {
      this.markCapytorioDirty();
    }
  }

  public resetCapytorioToBlankField(): void {
    this.capytorioController?.resetCapytorioToBlankField();
  }

  public applyCapytorioMapGenConfig(config: CapytorioMapGenConfig, resetFactory: boolean = true, options?: ApplyCapytorioMapGenOptions): CapytorioMapGenConfig | null {
    return this.capytorioController ? this.capytorioController.applyCapytorioMapGenConfig(config, resetFactory, options) : null;
  }

  // --- Interactive Capytorio Autopilot Tutorials (Lazily Loaded) ---
  public async startCapytorioStarterTutorial(tutorialKind: CapytorioAutopilotTutorialKind = 'starter_factory'): Promise<StarterTutorialSnapshot | null> {
    if (this.simLabSandboxActive) {
      this.exitCapytorioSimLabSandbox({ restoreMode: false });
    }
    await this.ensureCapytorioLoaded();
    return this.capytorioController ? this.capytorioController.startCapytorioStarterTutorial(tutorialKind) : null;
  }

  public pauseCapytorioStarterTutorial(): void {
    this.capytorioController?.pauseCapytorioStarterTutorial();
  }

  public pauseCapytorioStarterTutorialByInput(): void {
    this.capytorioController?.pauseCapytorioStarterTutorialByInput();
  }

  public resumeCapytorioStarterTutorial(): void {
    this.capytorioController?.resumeCapytorioStarterTutorial();
  }

  public setCapytorioStarterTutorialSpeed(speed: StarterTutorialSpeed): void {
    this.capytorioController?.setCapytorioStarterTutorialSpeed(speed);
  }

  public queueCapytorioSciencePrereqs(): boolean {
    return this.capytorioController ? this.capytorioController.queueCapytorioSciencePrereqs() : false;
  }

  public skipCapytorioTutorialTransit(): void {
    this.capytorioController?.skipCapytorioTutorialTransit();
  }

  public stopCapytorioStarterTutorial(notifyTakeover: boolean = false): void {
    this.capytorioController?.stopCapytorioStarterTutorial(notifyTakeover);
  }

  public getCapytorioStarterTutorialSnapshot(): StarterTutorialSnapshot | null {
    return (
      this.capytorioController?.getCapytorioStarterTutorialSnapshot() ??
      (this.capytorioStarterTutorial ? this.capytorioStarterTutorial.getSnapshot() : null)
    );
  }

  public updateCapytorioHoverFromNdc(ndcX: number, ndcY: number): void {
    if (this.isAnatomyExplorerActive()) return;
    this.capytorioController?.updateCapytorioHoverFromNdc(ndcX, ndcY);
  }

  public setCapytorioInspectDragActive(active: boolean): void {
    this.capytorioController?.setCapytorioInspectDragActive(active);
  }

  public clearCapytorioPointerHover(): void {
    this.capytorioController?.clearCapytorioPointerHover();
  }

  public isNdcInsideCapytorioBlueprint(ndcX: number, ndcY: number, paddingTiles: number = 0): boolean {
    return this.capytorioController ? this.capytorioController.isNdcInsideCapytorioBlueprint(ndcX, ndcY, paddingTiles) : false;
  }

  public unlockCapytorioBlueprintAnchor(): void {
    this.capytorioController?.unlockCapytorioBlueprintAnchor();
  }

  public inspectCapytorioTile(gx: number, gz: number): void {
    if (this.isAnatomyExplorerActive()) return;
    this.capytorioController?.inspectCapytorioTile(gx, gz);
  }

  public clearCapytorioInspection(): void {
    this.capytorioController?.clearCapytorioInspection();
  }

  public mineCapytorioTileAt(gx: number, gz: number): CapytorioItemId | null {
    if (this.isAnatomyExplorerActive()) return null;
    return this.capytorioController ? this.capytorioController.mineCapytorioTileAt(gx, gz) : null;
  }

  public raycastCapytorioGridFloat(ndcX: number, ndcY: number): { gx: number; gz: number; fGx: number; fGz: number } | null {
    return this.capytorioController ? this.capytorioController.raycastCapytorioGridFloat(ndcX, ndcY) : null;
  }

  public projectCapytorioSelectionBoxToViewportInto(
    startFGx: number,
    startFGz: number,
    endFGx: number,
    endFGz: number,
    viewport: { left: number; top: number; width: number; height: number },
    outXY: Float32Array
  ): number {
    return this.capytorioController
      ? this.capytorioController.projectCapytorioSelectionBoxToViewportInto(
          startFGx,
          startFGz,
          endFGx,
          endFGz,
          viewport,
          outXY
        )
      : 0;
  }

  public projectCapytorioSelectionLassoToViewportInto(
    points: ReadonlyArray<{ gx: number; gz: number }>,
    viewport: { left: number; top: number; width: number; height: number },
    outXY: Float32Array
  ): number {
    return this.capytorioController
      ? this.capytorioController.projectCapytorioSelectionLassoToViewportInto(points, viewport, outXY)
      : 0;
  }

  public setCapytorioClipboardMode(mode: CapytorioClipboardToolState, shape?: CapytorioSelectionShape): void {
    this.capytorioController?.setCapytorioClipboardMode(mode, shape);
  }

  public clearCapytorioClipboard(): void {
    this.capytorioController?.clearCapytorioClipboard();
  }

  public rotateCapytorioBlueprint(ccw: boolean = false): boolean {
    return this.capytorioController ? this.capytorioController.rotateCapytorioBlueprint(ccw) : false;
  }

  public flipCapytorioBlueprintHorizontal(): boolean {
    return this.capytorioController ? this.capytorioController.flipCapytorioBlueprintHorizontal() : false;
  }

  public flipCapytorioBlueprintVertical(): boolean {
    return this.capytorioController ? this.capytorioController.flipCapytorioBlueprintVertical() : false;
  }

  public activateLastCapytorioBlueprint(): boolean {
    return this.capytorioController ? this.capytorioController.activateLastCapytorioBlueprint() : false;
  }

  public selectCapytorioBlueprint(id: string): CapytorioSavedBlueprint | null {
    return this.capytorioController ? this.capytorioController.selectCapytorioBlueprint(id) : null;
  }

  public applyCapytorioBlueprintParameters(values: Record<string, string>): boolean {
    return this.capytorioController
      ? this.capytorioController.applyCapytorioBlueprintParameters(values)
      : false;
  }

  public deleteCapytorioBlueprint(id: string): boolean {
    return this.capytorioController ? this.capytorioController.deleteCapytorioBlueprint(id) : false;
  }

  public clearCapytorioBlueprintLibrary(): void {
    this.capytorioController?.clearCapytorioBlueprintLibrary();
  }

  public buildCapytorioSampleStarterMall(): {
    ok: boolean;
    placedCount: number;
    clearedCount: number;
    message: string;
  } {
    return this.capytorioController ? this.capytorioController.buildCapytorioSampleStarterMall() : { ok: false, placedCount: 0, clearedCount: 0, message: 'Capytorio loading' };
  }

  public async importCapytorioFactorioBlueprintString(rawInput: string) {
    await this.ensureCapytorioLoaded();
    return this.capytorioController ? this.capytorioController.importCapytorioFactorioBlueprintString(rawInput) : { ok: false, kind: 'blueprint' as const, blueprints: [], importedEntityCount: 0, skippedTotalCount: 0, skippedEntities: [], migratedLegacyCount: 0, unmappedRecipes: [], unmappedRecipeTotalCount: 0, addedIds: [], error: 'Factory engine is unavailable.' };
  }

  public async exportCapytorioBlueprintToFactorioString(id: string) {
    await this.ensureCapytorioLoaded();
    return this.capytorioController ? this.capytorioController.exportCapytorioBlueprintToFactorioString(id) : { ok: false, label: '', encoded: '', entityCount: 0, error: 'Factory engine is unavailable.' };
  }

  public async exportCapytorioFactoryToFactorioString(label?: string) {
    await this.ensureCapytorioLoaded();
    return this.capytorioController ? this.capytorioController.exportCapytorioFactoryToFactorioString(label) : { ok: false, label: '', encoded: '', entityCount: 0, error: 'Factory engine is unavailable.' };
  }

  public async exportCapytorioBlueprintBookToFactorioString(bookLabel?: string) {
    await this.ensureCapytorioLoaded();
    return this.capytorioController ? this.capytorioController.exportCapytorioBlueprintBookToFactorioString(bookLabel) : { ok: false, label: '', encoded: '', blueprintCount: 0, entityCount: 0, error: 'Factory engine is unavailable.' };
  }

  public undoCapytorioCut(): { restoredCount: number } {
    return this.capytorioController ? this.capytorioController.undoCapytorioCut() : { restoredCount: 0 };
  }

  public demolishCapytorioTileAt(gx: number, gz: number): CapytorioMachineType | null {
    return this.capytorioController ? this.capytorioController.demolishCapytorioTileAt(gx, gz) : null;
  }

  public moveCapytorioMachineAt(
    gx: number,
    gz: number
  ): { ok: boolean; label?: string; anchorGx?: number; anchorGz?: number; reason?: string } {
    return this.capytorioController
      ? this.capytorioController.moveCapytorioMachineAt(gx, gz)
      : { ok: false, reason: 'Factory engine is unavailable' };
  }

  public previewCapytorioSelectionBox(gxA: number, gzA: number, gxB: number, gzB: number): number {
    return this.capytorioController ? this.capytorioController.previewCapytorioSelectionBox(gxA, gzA, gxB, gzB) : 0;
  }

  public previewCapytorioSelectionLasso(points: ReadonlyArray<{ gx: number; gz: number }>): number {
    return this.capytorioController ? this.capytorioController.previewCapytorioSelectionLasso(points) : 0;
  }

  public setCapytorioDeconstructFilters(patch: {
    buildings?: boolean;
    trees?: boolean;
    groundItems?: boolean;
  }): void {
    this.capytorioController?.setCapytorioDeconstructFilters(patch);
  }

  public focusCapytorioMapTile(
    gx: number,
    gz: number,
    options?: { openRemoteView?: boolean }
  ): 'ufo' | 'remote' | false {
    if (!Number.isFinite(gx) || !Number.isFinite(gz)) return false;
    if (
      this.currentMode === 'capytorio' &&
      this.isUfoAirFlightActive() &&
      !this.capytorioController?.isHeroHiddenByRemoteView?.()
    ) {
      if (this.capytorioController?.isRemoteViewActive?.()) {
        this.capytorioController.exitRemoteView();
      }
      const wx = capytorioGridToWorldX(gx);
      const wz = capytorioGridToWorldZ(gz);
      if (this.setUfoAirFlightDestination(wx, wz)) {
        this.capytorioAutoLandAirDiveActive = false;
        this.capytorioAutoLandAirDiveElapsedSec = 0;
        return 'ufo';
      }
    }
    if (!this.capytorioController) return false;
    return this.capytorioController.focusMapTile(gx, gz, options) ? 'remote' : false;
  }

  public searchCapytorioMap(
    query: string,
    options?: {
      category?: 'all' | 'resource' | 'building' | 'recipe';
      scanRadiusTiles?: number;
      maxResults?: number;
      maxNewChunksPerScan?: number;
      timeBudgetExceeded?: boolean;
    }
  ): CapytorioMapSearchResponse | null {
    return this.capytorioController ? this.capytorioController.searchMap(query, options) : null;
  }

  public getCapytorioMapSearchViewportInfo(minRadiusTiles?: number) {
    return this.capytorioController
      ? this.capytorioController.getMapSearchViewportInfo(minRadiusTiles)
      : null;
  }

  public subscribeCapytorioMapSearchUpdates(listener: () => void): () => void {
    return this.capytorioController
      ? this.capytorioController.subscribeMapSearchUpdates(listener)
      : () => {};
  }

  public getCapytorioStatsHistorySnapshot(
    surfaceId?: import('../capytorio/sim/CapytorioSurfaceState').CapytorioSurfaceId | null,
    windowId: import('../capytorio/networks/CapytorioStatsHistory').CapytorioStatsWindowId = '1m'
  ): import('../capytorio/networks/CapytorioStatsHistory').CapytorioStatsHistorySnapshot | null {
    if (this.capytorioUniverse) {
      return this.capytorioUniverse.getSurfaceStatsHistorySnapshot(surfaceId, windowId);
    }
    return this.capytorioEngine ? this.capytorioEngine.getStatsHistorySnapshot(windowId) : null;
  }

  public listCapytorioSurfaces(): import('../capytorio/sim/CapytorioSurfaceState').CapytorioSurfaceSummary[] {
    return this.capytorioUniverse ? this.capytorioUniverse.listSurfaceSummaries() : [];
  }

  public refreshCapytorioMapPins(
    pins: ReadonlyArray<CapytorioMapSearchPin>
  ): CapytorioMapSearchPin[] {
    return this.capytorioController ? this.capytorioController.refreshMapPins(pins) : [...pins];
  }

  public setCapytorioMapSearchHighlights(
    highlights: ReadonlyArray<CapytorioMapSearchHighlight>
  ): void {
    this.capytorioController?.setMapSearchHighlights(highlights);
  }

  public commitCapytorioSelectionBox(gxA: number, gzA: number, gxB: number, gzB: number): {
    count: number;
    mode: 'copy' | 'cut' | 'deconstruct' | 'belt_cleanup';
    demolishedBuildings?: number;
    choppedTrees?: number;
    collectedGroundItems?: number;
    cleanupBroken?: number;
    cleanupUnused?: number;
  } {
    return this.capytorioController ? this.capytorioController.commitCapytorioSelectionBox(gxA, gzA, gxB, gzB) : { count: 0, mode: 'copy' };
  }

  public commitCapytorioSelectionLasso(points: ReadonlyArray<{ gx: number; gz: number }>): {
    count: number;
    mode: 'copy' | 'cut' | 'deconstruct' | 'belt_cleanup';
    demolishedBuildings?: number;
    choppedTrees?: number;
    collectedGroundItems?: number;
    cleanupBroken?: number;
    cleanupUnused?: number;
  } {
    return this.capytorioController ? this.capytorioController.commitCapytorioSelectionLasso(points) : { count: 0, mode: 'copy' };
  }

  public beginCapytorioHistoryBatch(label: string): void {
    this.capytorioController?.beginCapytorioHistoryBatch(label);
  }

  public commitCapytorioHistoryBatch(labelOverride?: string): void {
    this.capytorioController?.commitCapytorioHistoryBatch(labelOverride);
  }

  public undoCapytorioAction(): { ok: boolean; label: string; changedCount: number } {
    return this.capytorioController ? this.capytorioController.undoCapytorioAction() : { ok: false, label: '', changedCount: 0 };
  }

  public redoCapytorioAction(): { ok: boolean; label: string; changedCount: number } {
    return this.capytorioController ? this.capytorioController.redoCapytorioAction() : { ok: false, label: '', changedCount: 0 };
  }

  public setCapytorioBlueprintAnchorFromNdc(ndcX: number, ndcY: number): { gx: number; gz: number } | null {
    return this.capytorioController ? this.capytorioController.setCapytorioBlueprintAnchorFromNdc(ndcX, ndcY) : null;
  }

  public placeCapytorioBlueprintAtPositionedGhost(): {
    ok: boolean;
    placedCount: number;
    updatedRecipesCount: number;
    skippedCount: number;
    message: string;
  } {
    return this.capytorioController ? this.capytorioController.placeCapytorioBlueprintAtPositionedGhost() : { ok: false, placedCount: 0, updatedRecipesCount: 0, skippedCount: 0, message: 'Capytorio loading' };
  }

  public pasteCapytorioBlueprintAtNdc(ndcX: number, ndcY: number): { ok: boolean; placedCount: number; updatedRecipesCount: number; skippedCount: number; message: string } {
    return this.capytorioController ? this.capytorioController.pasteCapytorioBlueprintAtNdc(ndcX, ndcY) : { ok: false, placedCount: 0, updatedRecipesCount: 0, skippedCount: 0, message: 'Capytorio loading' };
  }

  public beginCapytorioBlueprintStampDrag(ndcX: number, ndcY: number): { ok: boolean; applied: number } {
    if (this.isAnatomyExplorerActive()) return { ok: false, applied: 0 };
    return this.capytorioController ? this.capytorioController.beginCapytorioBlueprintStampDrag(ndcX, ndcY) : { ok: false, applied: 0 };
  }

  public stepCapytorioBlueprintStampDrag(ndcX: number, ndcY: number): { appliedDelta: number } {
    if (this.isAnatomyExplorerActive()) return { appliedDelta: 0 };
    return this.capytorioController ? this.capytorioController.stepCapytorioBlueprintStampDrag(ndcX, ndcY) : { appliedDelta: 0 };
  }

  public endCapytorioBlueprintStampDrag(): {
    ok: boolean;
    stampCount: number;
    placedCount: number;
    updatedRecipesCount: number;
    skippedCount: number;
    message: string;
  } {
    return this.capytorioController
      ? this.capytorioController.endCapytorioBlueprintStampDrag()
      : { ok: false, stampCount: 0, placedCount: 0, updatedRecipesCount: 0, skippedCount: 0, message: '' };
  }

  public handleCapytorioPrimaryClick(ndcX: number, ndcY: number): { ok: boolean; message?: string; inspected?: boolean; openInspectorModal?: boolean } {
    if (this.isAnatomyExplorerActive()) return { ok: false };
    return this.capytorioController ? this.capytorioController.handleCapytorioPrimaryClick(ndcX, ndcY) : { ok: false };
  }

  public hasCapytorioDemolishableAtNdc(ndcX: number, ndcY: number): boolean {
    if (this.isAnatomyExplorerActive()) return false;
    return this.capytorioController ? this.capytorioController.hasCapytorioDemolishableAtNdc(ndcX, ndcY) : false;
  }

  public handleCapytorioSecondaryClick(ndcX: number, ndcY: number): boolean {
    if (this.isAnatomyExplorerActive()) return false;
    return this.capytorioController ? this.capytorioController.handleCapytorioSecondaryClick(ndcX, ndcY) : false;
  }

  public commandCapytorioHeroPathToNdc(ndcX: number, ndcY: number): boolean {
    if (this.isAnatomyExplorerActive()) return false;
    return this.capytorioController ? this.capytorioController.commandHeroPathToNdc(ndcX, ndcY) : false;
  }

  public commandForestHeroWalkToNdc(ndcX: number, ndcY: number): boolean {
    if (
      this.currentMode === 'capytorio' ||
      this.cosmicStage !== 'playing' ||
      this.seamlessZoomActive ||
      this.isAnatomyExplorerActive() ||
      this.ufoFlightState.phase !== 'parked_on_ground'
    ) {
      return false;
    }
    _pointerNdc.set(ndcX, ndcY);
    _raycaster.setFromCamera(_pointerNdc, this.camera);
    this.forestGroundPlaneScratch.constant = -this.heroLocalPos.y;
    if (!_raycaster.ray.intersectPlane(this.forestGroundPlaneScratch, this.forestGroundHitScratch)) {
      return false;
    }
    const zone = ZONE_LOCATIONS[this.currentMode];
    const targetLx = this.forestGroundHitScratch.x - zone.x;
    const targetLz = this.forestGroundHitScratch.z - zone.z;
    if (!Number.isFinite(targetLx) || !Number.isFinite(targetLz)) {
      return false;
    }
    if (Math.hypot(targetLx - this.heroLocalPos.x, targetLz - this.heroLocalPos.z) <= 0.45) {
      this.forestAutoWalkActive = false;
      return false;
    }
    this.forestAutoWalkTargetX = targetLx;
    this.forestAutoWalkTargetZ = targetLz;
    this.forestAutoWalkActive = true;
    return true;
  }

  public toggleCapytorioInspectPipetteMode(): boolean {
    return this.capytorioController ? this.capytorioController.toggleInspectPipetteMode() : false;
  }

  public cycleCapytorioInspectMode(): 'inspect' | 'inspect_pipette' | 'unselected' {
    return this.capytorioController ? this.capytorioController.cycleInspectMode() : 'inspect';
  }

  public setCapytorioTool(tool: string, promoteToRecent: boolean = false): void {
    this.capytorioController?.setCapytorioTool(tool, promoteToRecent);
  }

  public rotateCapytorioDirection(ccw: boolean = false): CapytorioDirection {
    return this.capytorioController ? this.capytorioController.rotateCapytorioDirection(ccw) : 0;
  }

  public rotateCapytorioMachineAt(gx: number, gz: number, ccw: boolean = false): CapytorioDirection | null {
    return this.capytorioController ? this.capytorioController.rotateCapytorioMachineAt(gx, gz, ccw) : null;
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
    return this.capytorioController ? this.capytorioController.flipCapytorioBuilding(axis) : null;
  }

  public flipCapytorioMachineAt(
    gx: number,
    gz: number,
    axis: 'horizontal' | 'vertical' = 'horizontal'
  ): boolean | null {
    return this.capytorioController ? this.capytorioController.flipCapytorioMachineAt(gx, gz, axis) : null;
  }

  public openCapytorioPediaAtNdc(ndcX: number, ndcY: number): { pediaId: string; info: CapytorioTileInspection } | null {
    return this.capytorioController ? this.capytorioController.openCapytorioPediaAtNdc(ndcX, ndcY) : null;
  }

  public getCapytorioCameraMode(): 'oblique' | 'chase' {
    return this.settings.capytorioCameraMode === 'chase' ? 'chase' : 'oblique';
  }

  public setCapytorioCameraMode(mode: 'oblique' | 'chase'): void {
    this.settings.capytorioCameraMode = mode;
    if (mode === 'chase' && this.capytorioObliqueZoomDist > SURFACE_ZOOM_ORBIT_THRESHOLD) {
      this.capytorioObliqueZoomDist = Math.min(2.2, this.settings.cameraDistance || 1.0);
    }
    if (this.currentMode === 'capytorio') {
      this.surfaceCamYaw = Math.PI;
      this.surfaceCamPitch = mode === 'oblique' ? CAPYTORIO_OBLIQUE_PITCH_RAD : 0.66;
      if (mode === 'oblique') {
        this.mouselookLastActiveTimeMs = -100000;
      } else if (!this.seamlessZoomActive) {
        this.capytorioPlanetFadeActive = false;
        this.seamlessUniverse?.hide();
      }
      if (this.isSoftwareGl) {
        this.snapCameraToCurrentZone();
        this.renderImmediateFrame(0.016);
      }
    }
    AudioService.playCoin();
  }

  public toggleCapytorioCameraMode(): 'oblique' | 'chase' {
    const next = this.getCapytorioCameraMode() === 'oblique' ? 'chase' : 'oblique';
    this.setCapytorioCameraMode(next);
    return next;
  }

  public getCapytorioBeltEndSpill(): boolean {
    return Boolean(this.settings.capytorioBeltEndSpill);
  }

  public setCapytorioBeltEndSpill(enabled: boolean): void {
    const next = Boolean(enabled);
    this.settings.capytorioBeltEndSpill = next;
    if (this.capytorioEngine) {
      this.capytorioEngine.beltEndSpillEnabled = next;
    }
    AudioService.playCapytorioUiClick(next ? 'alt_on' : 'alt_off');
    this.emitCapytorioSnapshot();
  }

  public getCapytorioFreeBuildMode(): boolean {
    return Boolean(this.settings.capytorioFreeBuildMode);
  }

  public setCapytorioFreeBuildMode(enabled: boolean): void {
    const next = Boolean(enabled);
    this.settings.capytorioFreeBuildMode = next;
    if (this.capytorioEngine) {
      this.capytorioEngine.freeBuildMode = next;
    }
    AudioService.playCapytorioUiClick(next ? 'alt_on' : 'alt_off');
    this.emitCapytorioSnapshot();
  }

  public grantCapytorioFreeItem(itemId: CapytorioItemId, count: number = 10): boolean {
    return this.capytorioController
      ? this.capytorioController.grantCapytorioFreeItem(itemId, count)
      : false;
  }

  public setCapytorioAutoCollectChests(enabled: boolean): void {
    const next = Boolean(enabled);
    this.settings.capytorioAutoCollectChests = next;
    AudioService.playCapytorioUiClick(next ? 'alt_on' : 'alt_off');
  }

  public setCapytorioPeacefulSausageDogs(enabled: boolean): void {
    const next = Boolean(enabled);
    this.settings.capytorioPeacefulSausageDogs = next;
    if (this.capytorioEngine) {
      this.capytorioEngine.setPeacefulSausageDogs(next);
      this.emitCapytorioSnapshot();
    }
    AudioService.playCapytorioUiClick(next ? 'alt_on' : 'alt_off');
  }

  public setCapytorioLodSettings(next: CapytorioLodSettings): void {
    this.settings.capytorioLod = next;
    this.capytorioRenderer?.setLodSettings(next);
  }

  public setCapytorioAssemblerRecipe(recipeId: CapytorioRecipeId): boolean {
    return this.capytorioController ? this.capytorioController.setCapytorioAssemblerRecipe(recipeId) : false;
  }

  public selectCapytorioTech(techId: CapytorioTechId): boolean {
    return this.capytorioController ? this.capytorioController.selectCapytorioTech(techId) : false;
  }

  public enqueueCapytorioTech(techId: CapytorioTechId): { ok: boolean; reason?: string } {
    return this.capytorioController
      ? this.capytorioController.enqueueCapytorioTech(techId)
      : { ok: false, reason: 'Factory engine unavailable' };
  }

  public removeQueuedCapytorioTech(techId: CapytorioTechId): boolean {
    return this.capytorioController ? this.capytorioController.removeQueuedCapytorioTech(techId) : false;
  }

  private tryPickupBeltOrFloorTileWithFx(gx: number, gz: number): {
    total: number;
    source: 'belt' | 'floor' | null;
    items: Array<{ item: CapytorioItemId; count: number }>;
  } {
    return this.capytorioController ? this.capytorioController.tryPickupBeltOrFloorTileWithFx(gx, gz) : { total: 0, source: null, items: [] };
  }

  public pickupCapytorioBeltOrFloorAtCursorOrHero(): {
    total: number;
    source: 'belt' | 'floor' | null;
    items: Array<{ item: CapytorioItemId; count: number }>;
  } {
    return this.capytorioController ? this.capytorioController.pickupCapytorioBeltOrFloorAtCursorOrHero() : { total: 0, source: null, items: [] };
  }

  public mineOrPickupCapytorioAtCursorOrHero(): {
    kind: 'belt_pickup' | 'floor_pickup' | 'mine' | 'chop' | 'none';
    total: number;
    itemId: CapytorioItemId | null;
    blockedReason?: string;
    throttled?: boolean;
  } {
    if (this.isAnatomyExplorerActive()) return { kind: 'none', total: 0, itemId: null };
    return this.capytorioController ? this.capytorioController.mineOrPickupCapytorioAtCursorOrHero() : { kind: 'none', total: 0, itemId: null };
  }

  public handMineCapytorioAtCursorOrHero(): CapytorioItemId | null {
    return this.capytorioController ? this.capytorioController.handMineCapytorioAtCursorOrHero() : null;
  }

  public pocketCraftCapytorioRecipe(recipeId: CapytorioRecipeId, batches: number = 1): boolean {
    return this.capytorioController ? this.capytorioController.pocketCraftCapytorioRecipe(recipeId, batches) : false;
  }

  public feedScienceCapytorio(): number {
    return this.capytorioController ? this.capytorioController.feedScienceCapytorio() : 0;
  }

  public installCapytorioModule(
    gx: number,
    gz: number,
    moduleItemId: CapytorioItemId,
    quality?: import('../capytorio/networks/CapytorioQualitySystem').CapytorioQualityId
  ): { ok: boolean; reason?: string } {
    return this.capytorioController
      ? this.capytorioController.installCapytorioModule(gx, gz, moduleItemId, quality)
      : { ok: false, reason: 'Capytorio loading' };
  }

  public removeCapytorioModule(gx: number, gz: number, slotIndex: number): CapytorioItemId | null {
    return this.capytorioController ? this.capytorioController.removeCapytorioModule(gx, gz, slotIndex) : null;
  }

  public setCapytorioRecipeQuality(quality: string, gx?: number, gz?: number): boolean {
    return this.capytorioController ? this.capytorioController.setCapytorioRecipeQuality(quality, gx, gz) : false;
  }

  public connectCapytorioCircuitWire(
    gxA: number,
    gzA: number,
    gxB: number,
    gzB: number,
    color: 'red' | 'green'
  ): boolean {
    return this.capytorioController
      ? this.capytorioController.connectCapytorioCircuitWire(gxA, gzA, gxB, gzB, color)
      : false;
  }

  public disconnectCapytorioCircuitWire(
    gxA: number,
    gzA: number,
    gxB: number,
    gzB: number,
    color?: 'red' | 'green'
  ): boolean {
    return this.capytorioController
      ? this.capytorioController.disconnectCapytorioCircuitWire(gxA, gzA, gxB, gzB, color)
      : false;
  }

  public setCapytorioMachineCircuitConfig(gx: number, gz: number, patch: Record<string, unknown>): boolean {
    return this.capytorioController
      ? this.capytorioController.setCapytorioMachineCircuitConfig(gx, gz, patch)
      : false;
  }

  public setCapytorioLogisticChestConfig(gx: number, gz: number, config: Record<string, unknown>): boolean {
    return this.capytorioController
      ? this.capytorioController.setCapytorioLogisticChestConfig(gx, gz, config)
      : false;
  }

  public applyCapytorioDeconstructionPlanner(
    minGx: number,
    minGz: number,
    maxGx: number,
    maxGz: number,
    filter?: { depletedMinersOnly?: boolean; entityVariants?: string[] }
  ): number {
    return this.capytorioController
      ? this.capytorioController.applyCapytorioDeconstructionPlanner(minGx, minGz, maxGx, maxGz, filter)
      : 0;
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
    return this.capytorioController
      ? this.capytorioController.applyCapytorioUpgradePlanner(minGx, minGz, maxGx, maxGz, mappings)
      : 0;
  }

  public equipCapytorioArmor(armorId: string | null): boolean {
    return this.capytorioController ? this.capytorioController.equipCapytorioArmor(armorId) : false;
  }

  public installCapytorioEquipmentModule(moduleId: string, x?: number, y?: number): boolean {
    return this.capytorioController
      ? this.capytorioController.installCapytorioEquipmentModule(moduleId, x, y)
      : false;
  }

  public removeCapytorioEquipmentModule(xOrIndex: number, y?: number): string | null {
    return this.capytorioController
      ? this.capytorioController.removeCapytorioEquipmentModule(xOrIndex, y)
      : null;
  }

  public triggerCapytorioDischargeDefense(
    vehicleId?: number
  ): { ok: boolean; dogsAffected: number; reason?: string } {
    return this.capytorioController
      ? this.capytorioController.triggerCapytorioDischargeDefense(vehicleId)
      : { ok: false, dogsAffected: 0, reason: 'Capytorio loading' };
  }

  public setCapytorioVehicleSelectedWeapon(vehicleId: number, weaponIndex: number): boolean {
    return this.capytorioController
      ? this.capytorioController.setVehicleSelectedWeapon(vehicleId, weaponIndex)
      : false;
  }

  public repairCapytorioMachine(gx: number, gz: number): { ok: boolean; reason?: string; restored: number; overclockSec: number } {
    return this.capytorioController ? this.capytorioController.repairCapytorioMachine(gx, gz) : { ok: false, reason: 'Capytorio loading', restored: 0, overclockSec: 0 };
  }

  public collectAllCapytorioOutputs(): number {
    return this.capytorioController ? this.capytorioController.collectAllCapytorioOutputs() : 0;
  }

  public handleCapytorioDragPaint(ndcX: number, ndcY: number, prevPlacedGx: number | null, prevPlacedGz: number | null, alignPrevTile: boolean): {
    placed: boolean;
    gx: number;
    gz: number;
    tool: string;
  } {
    return this.capytorioController ? this.capytorioController.handleCapytorioDragPaint(ndcX, ndcY, prevPlacedGx, prevPlacedGz, alignPrevTile) : { placed: false, gx: 0, gz: 0, tool: 'inspect' };
  }

  public isCapytorioBeltToolSelected(): boolean {
    return this.capytorioController ? this.capytorioController.isCapytorioBeltToolSelected() : false;
  }

  public isCapytorioUndergroundBeltToolSelected(): boolean {
    return this.capytorioController ? this.capytorioController.isCapytorioUndergroundBeltToolSelected() : false;
  }

  public isCapytorioUndergroundPipeToolSelected(): boolean {
    return this.capytorioController ? this.capytorioController.isCapytorioUndergroundPipeToolSelected() : false;
  }

  public isCapytorioElectricPoleToolSelected(): boolean {
    return this.capytorioController ? this.capytorioController.isCapytorioElectricPoleToolSelected() : false;
  }

  public isCapytorioPipeToolSelected(): boolean {
    return this.capytorioController ? this.capytorioController.isCapytorioPipeToolSelected() : false;
  }

  public isCapytorioRailToolSelected(): boolean {
    return this.capytorioController ? this.capytorioController.isCapytorioRailToolSelected() : false;
  }

  public toggleCapytorioRailLayer(): 'ground' | 'elevated' {
    return this.capytorioController ? this.capytorioController.toggleCapytorioRailLayer() : 'ground';
  }

  public toggleCapytorioRailGhostMode(): boolean {
    return this.capytorioController ? this.capytorioController.toggleCapytorioRailGhostMode() : false;
  }

  public rotateCapytorioRailPlannerTarget(ccw: boolean = false): number | null {
    return this.capytorioController ? this.capytorioController.rotateCapytorioRailPlannerTarget(ccw) : null;
  }

  public cancelCapytorioRailGhostPlanner(): boolean {
    return this.capytorioController ? this.capytorioController.cancelCapytorioRailGhostPlanner() : false;
  }

  public confirmCapytorioRailGhost(): {
    ok: boolean;
    placedCount: number;
    isGhost: boolean;
    message: string;
  } {
    return this.capytorioController
      ? this.capytorioController.confirmCapytorioRailGhost()
      : { ok: false, placedCount: 0, isGhost: false, message: 'Rail planner unavailable' };
  }

  public buildCapytorioRailGhosts(): { built: number; remaining: number } {
    return this.capytorioController
      ? this.capytorioController.buildCapytorioRailGhosts()
      : { built: 0, remaining: 0 };
  }

  public setCapytorioBeltPlannerMode(
    mode: import('../capytorio/belt/CapytorioBeltPlannerContracts').BeltPlannerMode
  ): import('../capytorio/belt/CapytorioBeltPlannerContracts').BeltPlannerMode {
    return this.capytorioController
      ? this.capytorioController.setCapytorioBeltPlannerMode(mode)
      : 'off';
  }

  public setCapytorioBeltNetworkScope(
    scope: import('../capytorio/belt/CapytorioBeltPlannerContracts').BeltNetworkScope
  ): void {
    this.capytorioController?.setCapytorioBeltNetworkScope(scope);
  }

  public setCapytorioBeltNetworkFilterItem(itemId: CapytorioItemId | null): void {
    this.capytorioController?.setCapytorioBeltNetworkFilterItem(itemId);
  }

  public setCapytorioBeltPlannerOptions(patch: {
    tierMode?: import('../capytorio/belt/CapytorioBeltPlannerContracts').BeltPlannerTierMode;
    replaceExisting?: boolean;
    ghostMode?: boolean;
    chainMode?: boolean;
    elbowBias?: import('../capytorio/belt/CapytorioBeltPlannerContracts').BeltPlannerElbowBias;
    fixBroken?: boolean;
    removeUnused?: boolean;
    keepBeltsWithItems?: boolean;
    pruneDeadEndSpurs?: boolean;
  }): void {
    this.capytorioController?.setCapytorioBeltPlannerOptions(patch);
  }

  public suggestCapytorioOptimalBelts(): {
    ok: boolean;
    savingsTiles: number;
    savingsTurns: number;
    fixedBrokenCount: number;
    message: string;
  } {
    return this.capytorioController
      ? this.capytorioController.suggestCapytorioOptimalBelts()
      : {
          ok: false,
          savingsTiles: 0,
          savingsTurns: 0,
          fixedBrokenCount: 0,
          message: 'Belt planner unavailable',
        };
  }

  public startCapytorioBeltRerouteFromInspected(): { ok: boolean; label: string } {
    return this.capytorioController
      ? this.capytorioController.startCapytorioBeltRerouteFromInspected()
      : { ok: false, label: '' };
  }

  public resetCapytorioBeltPlannerStart(): boolean {
    return this.capytorioController
      ? this.capytorioController.resetCapytorioBeltPlannerStart()
      : false;
  }

  public beginCapytorioBeltRouteDrag(gx: number, gz: number): boolean {
    return this.capytorioController
      ? this.capytorioController.beginCapytorioBeltRouteDrag(gx, gz)
      : false;
  }

  public previewCapytorioBeltRouteEndFromNdc(ndcX: number, ndcY: number): boolean {
    return this.capytorioController
      ? this.capytorioController.previewCapytorioBeltRouteEndFromNdc(ndcX, ndcY)
      : false;
  }

  public lockCapytorioBeltRouteEndFromNdc(ndcX: number, ndcY: number): {
    ok: boolean;
    message: string;
  } {
    return this.capytorioController
      ? this.capytorioController.lockCapytorioBeltRouteEndFromNdc(ndcX, ndcY)
      : { ok: false, message: '' };
  }

  public traceCapytorioBeltsForInspectedMachine(): { ok: boolean; message: string } {
    return this.capytorioController
      ? this.capytorioController.traceCapytorioBeltsForInspectedMachine()
      : { ok: false, message: 'Belt planner unavailable' };
  }

  public upgradeCapytorioBeltNetworkTier(forceGhost?: boolean): { ok: boolean; message: string } {
    return this.capytorioController
      ? this.capytorioController.upgradeCapytorioBeltNetworkTier(forceGhost)
      : { ok: false, message: 'Belt planner unavailable' };
  }

  public scanCapytorioBeltCleanupVisibleScreen(): {
    ok: boolean;
    broken: number;
    unused: number;
    message: string;
  } {
    return this.capytorioController
      ? this.capytorioController.scanCapytorioBeltCleanupVisibleScreen()
      : { ok: false, broken: 0, unused: 0, message: 'Belt planner unavailable' };
  }

  public scanCapytorioBeltCleanupSurface(): {
    ok: boolean;
    broken: number;
    unused: number;
    message: string;
  } {
    return this.capytorioController
      ? this.capytorioController.scanCapytorioBeltCleanupSurface()
      : { ok: false, broken: 0, unused: 0, message: 'Belt planner unavailable' };
  }

  public cycleCapytorioBeltPlannerElbow():
    | import('../capytorio/belt/CapytorioBeltPlannerContracts').BeltPlannerElbowBias
    | null {
    return this.capytorioController
      ? this.capytorioController.cycleCapytorioBeltPlannerElbow()
      : null;
  }

  public swapCapytorioBeltPlannerEndpoints(): boolean {
    return this.capytorioController
      ? this.capytorioController.swapCapytorioBeltPlannerEndpoints()
      : false;
  }

  public confirmCapytorioBeltPlanner(forceGhost?: boolean): { ok: boolean; message: string } {
    return this.capytorioController
      ? this.capytorioController.confirmCapytorioBeltPlanner(forceGhost)
      : { ok: false, message: 'Belt planner unavailable' };
  }

  public cancelCapytorioBeltPlanner(): boolean {
    return this.capytorioController
      ? this.capytorioController.cancelCapytorioBeltPlanner()
      : false;
  }

  public clearCapytorioRailGhosts(): number {
    return this.capytorioController ? this.capytorioController.clearCapytorioRailGhosts() : 0;
  }

  public toggleCapytorioVehicleEmbark(): { embarked: boolean; label: string } {
    return this.capytorioController
      ? this.capytorioController.toggleCapytorioVehicleEmbark()
      : { embarked: false, label: 'No vehicle nearby' };
  }

  public embarkCapytorioTrain(trainId?: number): boolean {
    return this.capytorioController ? this.capytorioController.embarkTrain(trainId) : false;
  }

  public disembarkCapytorioTrain(): boolean {
    return this.capytorioController ? this.capytorioController.disembarkTrain() : false;
  }

  public coupleCapytorioTrain(
    trainId?: number,
    targetTrainId?: number
  ): { coupled: boolean; carCount: number; message: string } {
    return this.capytorioController
      ? this.capytorioController.coupleCapytorioTrain(trainId, targetTrainId)
      : { coupled: false, carCount: 0, message: 'Rail network unavailable' };
  }

  public decoupleCapytorioTrain(
    trainId?: number,
    splitAfterCarIndex?: number
  ): { decoupled: boolean; message: string } {
    return this.capytorioController
      ? this.capytorioController.decoupleCapytorioTrain(trainId, splitAfterCarIndex)
      : { decoupled: false, message: 'Rail network unavailable' };
  }

  public refuelCapytorioTrain(
    trainId?: number
  ): { inserted: number; itemId: string | null; message: string } {
    return this.capytorioController
      ? this.capytorioController.refuelCapytorioTrain(trainId)
      : { inserted: 0, itemId: null, message: 'Rail network unavailable' };
  }

  public setCapytorioTrainSteerBias(bias: -1 | 0 | 1): void {
    this.capytorioController?.setCapytorioTrainSteerBias(bias);
  }

  public flushCapytorioFluidAt(gx: number, gz: number, boxIndex?: number): boolean {
    return this.capytorioController ? this.capytorioController.flushCapytorioFluidAt(gx, gz, boxIndex) : false;
  }

  public canStartCapytorioBeltReorientDragAtNdc(ndcX: number, ndcY: number, requireInspectedOrRotated: boolean = false): { ok: boolean; gx: number; gz: number } {
    return this.capytorioController ? this.capytorioController.canStartCapytorioBeltReorientDragAtNdc(ndcX, ndcY, requireInspectedOrRotated) : { ok: false, gx: 0, gz: 0 };
  }

  public beginCapytorioSmartBeltDrag(ndcX: number, ndcY: number, allowPlace: boolean = true, forceGhost: boolean = false): boolean {
    return this.capytorioController ? this.capytorioController.beginCapytorioSmartBeltDrag(ndcX, ndcY, allowPlace, forceGhost) : false;
  }

  public stepCapytorioSmartBeltDrag(ndcX: number, ndcY: number): { changed: boolean; placedDelta: number; reorientedDelta: number } {
    return this.capytorioController ? this.capytorioController.stepCapytorioSmartBeltDrag(ndcX, ndcY) : { changed: false, placedDelta: 0, reorientedDelta: 0 };
  }

  public endCapytorioSmartBeltDrag(): { placedCount: number; reorientedCount: number; handledRail?: boolean; railMessage?: string } {
    return this.capytorioController ? this.capytorioController.endCapytorioSmartBeltDrag() : { placedCount: 0, reorientedCount: 0 };
  }

  public isCapytorioSurfaceTileToolSelected(): boolean {
    return this.capytorioController ? this.capytorioController.isCapytorioSurfaceTileToolSelected() : false;
  }

  public isCapytorioLinearBuildToolSelected(): boolean {
    return this.capytorioController ? this.capytorioController.isCapytorioLinearBuildToolSelected() : false;
  }

  public beginCapytorioLinearOrTileDrag(
    ndcX: number,
    ndcY: number,
    mode: 'linear_build_drag' | 'tile_paint_drag'
  ): boolean {
    return this.capytorioController
      ? this.capytorioController.beginCapytorioLinearOrTileDrag(ndcX, ndcY, mode)
      : false;
  }

  public stepCapytorioLinearOrTileDrag(
    ndcX: number,
    ndcY: number
  ): { changed: boolean; placedDelta: number } {
    return this.capytorioController
      ? this.capytorioController.stepCapytorioLinearOrTileDrag(ndcX, ndcY)
      : { changed: false, placedDelta: 0 };
  }

  public endCapytorioLinearOrTileDrag(): { placedCount: number; label: string } {
    return this.capytorioController
      ? this.capytorioController.endCapytorioLinearOrTileDrag()
      : { placedCount: 0, label: '' };
  }

  public setCapytorioInspectorCamOffsetZ(offsetMeters: number): void {
    this.capytorioInspectorCamOffsetTargetZ = Number.isFinite(offsetMeters)
      ? Math.max(-18, Math.min(18, offsetMeters))
      : 0;
  }

  public handleCapytorioDragDemolish(ndcX: number, ndcY: number): boolean {
    return this.capytorioController ? this.capytorioController.handleCapytorioDragDemolish(ndcX, ndcY) : false;
  }

  public pipetteCapytorioAtCursor(): {
    tool: string;
    picked: boolean;
    label: string;
  } {
    return this.capytorioController ? this.capytorioController.pipetteCapytorioAtCursor() : { tool: 'inspect', picked: false, label: '' };
  }

  public returnToCapytorioBeacon(): void {
    if (this.isAnatomyExplorerActive()) return;
    this.capytorioController?.returnToCapytorioBeacon();
  }

  public fuelCapytorioGenerator(gx: number, gz: number, maxAmount: number = 5): number {
    return this.capytorioController ? this.capytorioController.fuelCapytorioGenerator(gx, gz, maxAmount) : 0;
  }

  public insertInputsCapytorioMachine(gx: number, gz: number, batches: number = 4): number {
    return this.capytorioController ? this.capytorioController.insertInputsCapytorioMachine(gx, gz, batches) : 0;
  }

  public takeCapytorioLandingPadItems(itemId?: CapytorioItemId): number {
    return this.capytorioController ? this.capytorioController.takeCapytorioLandingPadItems(itemId) : 0;
  }

  public depositCapytorioLandingPadItems(itemId?: CapytorioItemId): number {
    return this.capytorioController ? this.capytorioController.depositCapytorioLandingPadItems(itemId) : 0;
  }

  public takeCapytorioKennelItems(
    gx: number,
    gz: number,
    itemId?: CapytorioItemId
  ): number {
    return this.capytorioController
      ? this.capytorioController.takeCapytorioKennelItems(gx, gz, itemId)
      : 0;
  }

  public depositCapytorioKennelItems(
    gx: number,
    gz: number,
    itemId?: CapytorioItemId
  ): number {
    return this.capytorioController
      ? this.capytorioController.depositCapytorioKennelItems(gx, gz, itemId)
      : 0;
  }

  public depositCapytorioChestItem(
    gx: number,
    gz: number,
    itemId: CapytorioItemId,
    count?: number
  ): number {
    return this.capytorioController
      ? this.capytorioController.depositCapytorioChestItem(gx, gz, itemId, count)
      : 0;
  }

  public withdrawCapytorioChestItem(
    gx: number,
    gz: number,
    itemId: CapytorioItemId,
    count?: number
  ): number {
    return this.capytorioController
      ? this.capytorioController.withdrawCapytorioChestItem(gx, gz, itemId, count)
      : 0;
  }

  public takeOutputsCapytorioMachine(gx: number, gz: number): number {
    return this.capytorioController ? this.capytorioController.takeOutputsCapytorioMachine(gx, gz) : 0;
  }

  public launchCapytorioRocket(): {
    ok: boolean;
    reason?: string;
    rocketLaunches: number;
    foundedPlatformId?: string;
    deliveredCount?: number;
  } {
    return this.capytorioController
      ? this.capytorioController.launchCapytorioRocket()
      : { ok: false, reason: 'Capytorio loading', rocketLaunches: 0 };
  }

  public isCapytorioRemoteViewActive(): boolean {
    return this.capytorioController ? this.capytorioController.isRemoteViewActive() : false;
  }

  public toggleCapytorioRemoteView(): boolean {
    return this.capytorioController ? this.capytorioController.toggleRemoteView() : false;
  }

  public openCapytorioRemoteViewSurface(surfaceId: string): { ok: boolean; reason?: string } {
    return this.capytorioController
      ? this.capytorioController.openRemoteViewSurface(surfaceId)
      : { ok: false, reason: 'Capytorio loading' };
  }

  public exitCapytorioRemoteView(): boolean {
    return this.capytorioController ? this.capytorioController.exitRemoteView() : false;
  }

  public loadCapytorioRocketSiloCargo(
    gx: number,
    gz: number,
    itemId: CapytorioItemId,
    count: number = 1
  ): { ok: boolean; loaded: number; reason?: string } {
    return this.capytorioController
      ? this.capytorioController.loadRocketSiloCargo(gx, gz, itemId, count)
      : { ok: false, loaded: 0, reason: 'Capytorio loading' };
  }

  public launchCapytorioRocketSiloAt(
    gx: number,
    gz: number
  ): { ok: boolean; reason?: string; foundedPlatformId?: string; deliveredCount?: number } {
    return this.capytorioController
      ? this.capytorioController.launchRocketSiloAt(gx, gz)
      : { ok: false, reason: 'Capytorio loading' };
  }

  public setCapytorioRocketSiloAutoFulfill(gx: number, gz: number, enabled: boolean): boolean {
    return this.capytorioController
      ? this.capytorioController.setRocketSiloAutoFulfill(gx, gz, enabled)
      : false;
  }

  public setCapytorioRocketSiloTargetPlatform(
    gx: number,
    gz: number,
    platformId: string | null
  ): boolean {
    return this.capytorioController
      ? this.capytorioController.setRocketSiloTargetPlatform(gx, gz, platformId)
      : false;
  }

  public setCapytorioOrbitalRequestAt(
    gx: number,
    gz: number,
    itemId: CapytorioItemId,
    minCount: number
  ): boolean {
    return this.capytorioController
      ? this.capytorioController.setOrbitalRequestAt(gx, gz, itemId, minCount)
      : false;
  }

  public setCapytorioSpacePlatformDestination(
    surfaceId: string,
    destinationPlanetId: CapytorioSpaceLocationId | null
  ): { ok: boolean; reason?: string } {
    return this.capytorioController
      ? this.capytorioController.setSpacePlatformDestination(surfaceId, destinationPlanetId)
      : { ok: false, reason: 'Capytorio loading' };
  }

  public setCapytorioSpacePlatformSchedule(
    surfaceId: string,
    stops: readonly CapytorioSpaceRouteStop[],
    paused?: boolean
  ): boolean {
    return this.capytorioController
      ? this.capytorioController.setSpacePlatformSchedule(surfaceId, stops, paused)
      : false;
  }

  public renameCapytorioSpacePlatform(surfaceId: string, name: string): boolean {
    return this.capytorioController
      ? this.capytorioController.renameSpacePlatform(surfaceId, name)
      : false;
  }

  public toggleCapytorioAltMode(): boolean {
    return this.capytorioController ? this.capytorioController.toggleCapytorioAltMode() : false;
  }

  public copyCapytorioEntitySettingsAtTile(gx: number, gz: number): { ok: boolean; label?: string; reason?: string } {
    return this.capytorioController ? this.capytorioController.copyCapytorioEntitySettingsAtTile(gx, gz) : { ok: false, reason: 'Capytorio loading' };
  }

  public pasteCapytorioEntitySettingsAtTile(gx: number, gz: number): { ok: boolean; label?: string; reason?: string } {
    return this.capytorioController ? this.capytorioController.pasteCapytorioEntitySettingsAtTile(gx, gz) : { ok: false, reason: 'Capytorio loading' };
  }

  public copyCapytorioEntitySettingsAtNdc(ndcX: number, ndcY: number): { ok: boolean; label?: string; reason?: string } {
    return this.capytorioController ? this.capytorioController.copyCapytorioEntitySettingsAtNdc(ndcX, ndcY) : { ok: false, reason: 'Capytorio loading' };
  }

  public pasteCapytorioEntitySettingsAtNdc(ndcX: number, ndcY: number): { ok: boolean; label?: string; reason?: string } {
    return this.capytorioController ? this.capytorioController.pasteCapytorioEntitySettingsAtNdc(ndcX, ndcY) : { ok: false, reason: 'Capytorio loading' };
  }

  public setCapytorioSplitterConfig(gx: number, gz: number, config: {
      inputPriority?: CapytorioSplitterPriority;
      outputPriority?: CapytorioSplitterPriority;
      filterItem?: CapytorioItemId | null;
    }): boolean {
    return this.capytorioController ? this.capytorioController.setCapytorioSplitterConfig(gx, gz, config) : false;
  }

  public setCapytorioInserterConfig(gx: number, gz: number, config: {
      filterMode?: CapytorioInserterFilterMode;
      filters?: CapytorioItemId[];
      stackLimit?: number | null;
      spoilPriority?: 'none' | 'spoiled_first' | 'freshest_first';
    }): boolean {
    return this.capytorioController ? this.capytorioController.setCapytorioInserterConfig(gx, gz, config) : false;
  }

  public setCapytorioPumpFilter(
    gx: number,
    gz: number,
    fluidId: import('../capytorio/core/CapytorioData').CapytorioFluidId | null
  ): boolean {
    return this.capytorioController ? this.capytorioController.setCapytorioPumpFilter(gx, gz, fluidId) : false;
  }

  public setCapytorioChestSlotLimit(gx: number, gz: number, slotLimit: number | null): boolean {
    return this.capytorioController ? this.capytorioController.setCapytorioChestSlotLimit(gx, gz, slotLimit) : false;
  }

  public enqueueCapytorioPocketCraft(recipeId: CapytorioRecipeId, batches: number = 1): { ok: boolean; queuedBatches: number; reason?: string } {
    return this.capytorioController ? this.capytorioController.enqueueCapytorioPocketCraft(recipeId, batches) : { ok: false, queuedBatches: 0, reason: 'Capytorio loading' };
  }

  public cancelCapytorioCraftQueueItem(uid: number): boolean {
    return this.capytorioController ? this.capytorioController.cancelCapytorioCraftQueueItem(uid) : false;
  }

  // ============================================================================
  // 4. NUMBER RUNNER STAMPEDE (AT WORLD -75, +75)
  // ============================================================================
  private buildRunner() {
    this.initRunnerPools();
    this.resetRunnerGame();
  }

  private getCachedRunnerBannerTexture(
    labelText: string,
    subText: string,
    bgHex: string,
    accentHex: string
  ): THREE.CanvasTexture {
    const key = `${labelText}|${subText}|${bgHex}|${accentHex}`;
    const existing = this.runnerBannerTextureCache.get(key);
    if (existing) return existing;
    const tex = CapyModelGenerator.createTextBannerTexture(
      labelText,
      subText,
      bgHex,
      accentHex
    );
    this.runnerBannerTextureCache.set(key, tex);
    return tex;
  }

  private initRunnerPools() {
    this.forestBuildersMod?.initRunnerPoolsOnHost(this.getForestBuilderHost());
  }

  private resetRunnerGame() {
    this.initRunnerPools();
    const rCfg = this.proceduralConfig.districts.runner;
    this.runnerDistance = 0;
    this.runnerSpeed = rCfg.laneSpeed;
    this.runnerCapyCount = Math.max(
      1,
      rCfg.startingHerdCount +
        (this.stats.upgrades.herdSize - 1) +
        (this.activeHeroSpec?.herdBonus ?? 0)
    );

    this.refreshRunnerCircuitGates();
    this.syncRunnerHerdVisuals();
  }

  private syncRunnerHerdVisuals() {
    const desiredVisualCount = Math.min(
      MAX_RUNNER_HERD,
      Math.max(0, this.runnerCapyCount - 1)
    );
    for (let i = 0; i < this.runnerHerdMeshes.length; i++) {
      const vis = i < desiredVisualCount;
      this.runnerHerdMeshes[i].visible = vis;
      this.runnerHerdMeshes[i].matrixWorldAutoUpdate = vis;
    }
  }

  private spawnRunnerTrackSegment(zPos: number) {
    this.forestBuildersMod?.spawnRunnerTrackSegmentOnHost(this.getForestBuilderHost(), zPos);
  }

  private spawnRunnerGatePair(_zPos: number) {
    // Gate pairs are pre-allocated once in initRunnerPools() and mutated in-place by refreshRunnerCircuitGates()
  }

  // ============================================================================
  // 5. FALL GUYS CHAOS PARKOUR (AT WORLD +75, +75)
  // ============================================================================
  private buildFallGuys() {
    this.resetFallGuysGame(true);
  }

  private resetFallGuysGame(resetRound: boolean = false) {
    const fCfg = this.proceduralConfig.districts.fallguys;
    if (resetRound) {
      this.fallGuysCrowns = 0;
      this.fallGuysRound = 1;
    }

    if (!this.fallGuysInitialized) {
      this.forestBuildersMod?.initFallGuysArenaOnHost(this.getForestBuilderHost());
    }

    // In-place round reset (zero geometry/material allocations!)
    for (let i = 0; i < this.spinningObstacles.length; i++) {
      const obs = this.spinningObstacles[i];
      obs.speed = obs.dir * (2.2 + this.fallGuysRound * 0.25) * fCfg.hammerSpeedMultiplier;
    }
    for (let i = 0; i < this.seeSaws.length; i++) {
      this.seeSaws[i].phase = 0;
      this.seeSaws[i].mesh.rotation.z = 0;
    }
    for (let i = 0; i < this.fallGuysRivals.length; i++) {
      const rival = this.fallGuysRivals[i];
      rival.capy.position.set(rival.laneOffset, 0.6, 1.5);
      rival.speed = 5.8 + this.proceduralPrng() * 2.4;
      const rivalVis = i < fCfg.rivalCount;
      rival.capy.visible = rivalVis;
      rival.capy.matrixWorldAutoUpdate = rivalVis;
    }
    this.yuzuGhostRunActive = false;
    this.yuzuGhostRunElapsedSec = 0;
    this.yuzuGhostRecorder.stopRun();
    this.syncGhostToStartPose();
    this.physicsBridge?.resetSeeSaw();
  }

  private syncGhostToStartPose(): void {
    if (!this.fallGuysGhostCapy) return;
    if (
      this.yuzuBestGhostRun &&
      sampleGhostRunAtTime(this.yuzuBestGhostRun, 0, this.yuzuGhostPoseScratch)
    ) {
      this.fallGuysGhostCapy.position.set(
        this.yuzuGhostPoseScratch.x,
        this.yuzuGhostPoseScratch.y,
        this.yuzuGhostPoseScratch.z
      );
      this.fallGuysGhostCapy.rotation.set(0, this.yuzuGhostPoseScratch.yaw, 0);
      this.resetCapyLegs(this.fallGuysGhostCapy, 0.016);
      this.fallGuysGhostCapy.visible = true;
      this.fallGuysGhostCapy.matrixWorldAutoUpdate = true;
    } else {
      this.fallGuysGhostCapy.visible = false;
      this.fallGuysGhostCapy.matrixWorldAutoUpdate = false;
    }
  }

  public reloadYuzuBestGhostFromStorage(): void {
    this.yuzuBestGhostRun = loadBestYuzuGhostRun();
    if (!this.yuzuGhostRunActive) {
      this.syncGhostToStartPose();
    }
  }

  public getYuzuGhostStatus(): {
    hasPersonalBest: boolean;
    bestTimeSec: number | null;
    bestFrameCount: number;
    runActive: boolean;
    runElapsedSec: number;
    ghostVisible: boolean;
  } {
    return {
      hasPersonalBest: Boolean(this.yuzuBestGhostRun),
      bestTimeSec: this.yuzuBestGhostRun
        ? +(this.yuzuBestGhostRun.durationMs / 1000).toFixed(2)
        : null,
      bestFrameCount: this.yuzuBestGhostRun?.frameCount ?? 0,
      runActive: this.yuzuGhostRunActive,
      runElapsedSec: +this.yuzuGhostRunElapsedSec.toFixed(2),
      ghostVisible: Boolean(this.fallGuysGhostCapy?.visible),
    };
  }

  // ============================================================================
  // DYNAMIC 60 FPS CAPYBARA DETAIL GOVERNOR & DACHSHUND-SNAKE SPINE ENGINE
  // ============================================================================
  public getCapyLodTier(): CapyLodTier {
    return this.currentCapyLodTier;
  }

  public getMouthMaxFruitRadius(): number {
    // Starts at 0.40m (40cm); 'tusks' mutation widens capacity by +22%, scaled by proceduralConfig.player.mouthCapacityMultiplier
    const hasTusks =
      this.stats.activeMutations.includes('tusks') ||
      Boolean(this.activeHeroSpec?.mutations?.includes('tusks'));
    const tusksBonus = hasTusks ? 1.22 : 1.0;
    const cfgMult = this.proceduralConfig.player.mouthCapacityMultiplier;
    return +(
      0.4 *
      (1 + 0.48 * Math.log(1 + this.eatenFruitMass)) *
      tusksBonus *
      cfgMult
    ).toFixed(3);
  }

  public syncLogarithmicBodyLength(silent: boolean = false) {
    this.fruitsCarried = Math.max(1, this.fruitsCarried);
    if (this.fruitsCarried === 1) {
      this.eatenFruitMass = 0;
    }

    // Strictly linear body growth: 1 base orange on head ONLY, +1 back segment & +1 back-mounted orange per collected fruit
    const lin = computeLinearDachshundState(
      this.fruitsCarried,
      DACHSHUND_SEGMENT_SPACING,
      MAX_DACHSHUND_SEGMENTS,
      SANE_HERO_LINK_DIST,
      SANE_CABOOSE_LINK_DIST
    );
    this.logarithmicLengthMeters = lin.lengthMeters;
    const targetSegments = lin.bodySegments;

    if (targetSegments > this.snakeSegmentCount) {
      this.growDachshundBody(targetSegments - this.snakeSegmentCount, true);
    } else if (targetSegments < this.snakeSegmentCount) {
      this.snakeSegmentCount = targetSegments;
      for (let i = targetSegments; i < this.dachshundSegments.length; i++) {
        this.dachshundSegments[i].visible = false;
      }
    }

    // Strict 1-orange-on-head invariant: extra collected fruits sit along the Capybara's back segments!
    if (this.heroCapyBuilt) {
      CapyModelGenerator.setHeadFruitStackCount(this.heroCapy, 1);
    }
    const variety =
      HEAD_ORANGE_VARIETIES[this.activeHeadOrangeIndex] ?? HEAD_ORANGE_VARIETIES[0];
    for (let i = 0; i < this.dachshundSegments.length; i++) {
      const showBackFruit = i < this.snakeSegmentCount && i < lin.collectedBackFruits;
      CapyModelGenerator.setDachshundSegmentFruitState(
        this.dachshundSegments[i],
        showBackFruit,
        variety.colorHex,
        variety.emissiveHex
      );
    }

    if (!silent) {
      this.emitTelemetry();
    }
  }

  public getCapySnakeTelemetry(): CapySnakeTelemetry {
    const variety =
      HEAD_ORANGE_VARIETIES[this.activeHeadOrangeIndex] ?? HEAD_ORANGE_VARIETIES[0];
    let groundRolling = 0;
    for (let i = 0; i < this.physicsFruits.length; i++) {
      const f = this.physicsFruits[i];
      if (f.active && !f.inPond) groundRolling++;
    }
    return {
      bodySegments: this.snakeSegmentCount,
      bestSegments: this.bestSnakeSegments,
      lengthMeters: this.logarithmicLengthMeters,
      orangesCollected: this.orangesCollectedCount,
      fruitsCarried: this.fruitsCarried,
      mouthMaxRadiusCm: Math.round(this.getMouthMaxFruitRadius() * 100),
      groundRollingFruits: groundRolling,
      pondFruits: this.pondFruitCount,
      pondOverflowing: this.pondOverflowing,
      pondMessPercent: Math.round(this.pondMessLevel * 100),
      headOrangeName: variety.name,
      headOrangeCss: variety.cssColor,
      headOrangeHex: variety.colorHex,
      fps: Math.round(this.rollingFps),
      lodTier: this.currentCapyLodTier,
      lodLabel: CapyModelGenerator.LOD_LABELS[this.currentCapyLodTier],
      trianglesPerCapy: CapyModelGenerator.LOD_TRIANGLE_ESTIMATES[this.currentCapyLodTier],
      autoLodEnabled: this.settings.autoCapyLod !== false,
      timeOfDayHours: +(this.worldEnv?.timeOfDayHours ?? 9.5).toFixed(2),
      dayPhaseLabel: this.worldEnv ? this.worldEnv.getDayPhaseLabel() : 'Daylight',
      weather: this.worldEnv ? this.worldEnv.activeWeather : 'clear',
      weatherLabel: this.worldEnv ? this.worldEnv.getWeatherLabel() : 'Clear Skies',
      groundedFeet: this.groundedFeetCount,
      totalFeet: this.totalFeetCount,
      isWalkingBackward: this.isWalkingBackward,
      isStuckNoFooting: this.isStuckNoFooting,
      occludedObjectsFaded: this.occludedObjectsFadedCount,
      capytorioLod: this.capytorioRenderer
        ? this.capytorioRenderer.fillLodTelemetry({
            smoothedFps: Math.round(this.rollingFps),
            effectiveTargetFps: 60,
            detectedRefreshHz: 60,
            qualityTier: 0,
            tierLabel: 'Full Detail',
            viewDistanceScale: 1,
            dynamicFpsScaling: this.settings.capytorioLod?.dynamicFpsScaling !== false,
          } as CapytorioLodTelemetrySnapshot)
        : undefined,
    };
  }

  public applyGlobalCapyLodTier(tier: CapyLodTier) {
    if (this.currentCapyLodTier === tier && (!this.heroCapyBuilt || this.heroCapy.userData.lodTier === tier)) return;
    this.currentCapyLodTier = tier;

    if (this.heroCapyBuilt) {
      CapyModelGenerator.applyLodTier(this.heroCapy, tier);
    }
    if (this.dachshundCaboose) {
      CapyModelGenerator.applyCabooseLodTier(this.dachshundCaboose, tier);
    }
    for (let i = 0; i < this.dachshundSegments.length; i++) {
      CapyModelGenerator.applySegmentLodTier(this.dachshundSegments[i], tier);
    }
    const npcTier = this.getNpcCapyLodTier();
    for (let i = 0; i < this.sanctuaryCapys.length; i++) {
      CapyModelGenerator.applyLodTier(this.sanctuaryCapys[i].capy, npcTier);
    }
    for (let i = 0; i < this.sporeCritters.length; i++) {
      CapyModelGenerator.applyLodTier(this.sporeCritters[i].mesh, npcTier);
    }
    for (let i = 0; i < this.runnerHerdMeshes.length; i++) {
      CapyModelGenerator.applyLodTier(this.runnerHerdMeshes[i], npcTier);
    }
    for (let i = 0; i < this.fallGuysRivals.length; i++) {
      CapyModelGenerator.applyLodTier(this.fallGuysRivals[i].capy, npcTier);
    }
    const selChildren = this.selectableCapyGroup.children;
    for (let i = 0; i < selChildren.length; i++) {
      const capy = selChildren[i].children[0] as CapyMeshGroup | undefined;
      if (capy?.userData) CapyModelGenerator.applyLodTier(capy, npcTier);
    }
  }

  /**
   * Feeds a live or simulated FPS measurement into the FPS Capybara LOD governor.
   * Scales Capybara anatomical & bristle-fur detail down if FPS dips below target * 0.9, and
   * scales detail back up toward Tier 3 (Ultra) when smooth headroom holds.
   */
  public ingestFpsSample(fpsSample: number, stepSeconds: number = 0.4) {
    const clampedFps = THREE.MathUtils.clamp(fpsSample, 15, 240);
    this.rollingFps = this.rollingFps * 0.78 + clampedFps * 0.22;

    if (this.settings.autoCapyLod === false) {
      return;
    }

    const effTarget = this.performanceLog.getEffectiveTargetFps();
    this.lodGovernorAccum += stepSeconds;
    if (this.lodGovernorAccum < 0.35) return;
    this.lodGovernorAccum = 0;

    if (this.rollingFps < effTarget * 0.91) {
      this.lodLowFpsStreak++;
      this.lodHighFpsStreak = 0;
      if (this.lodLowFpsStreak >= 1 && this.currentCapyLodTier > 0) {
        const nextTier = (this.currentCapyLodTier - 1) as CapyLodTier;
        this.applyGlobalCapyLodTier(nextTier);
      }
    } else if (this.rollingFps >= effTarget * 0.96) {
      this.lodHighFpsStreak++;
      this.lodLowFpsStreak = 0;
      const presetMaxTier: CapyLodTier =
        this.settings.gpuQualityPreset === 'performance' ? 1 : 3;
      const maxTier =
        this.adaptiveMitigationLevel > 0
          ? (Math.min(presetMaxTier, this.adaptiveMitigationResult.maxCapyLodTier) as CapyLodTier)
          : presetMaxTier;
      if (this.lodHighFpsStreak >= 2 && this.currentCapyLodTier < maxTier) {
        this.lodHighFpsStreak = 0;
        const nextTier = (this.currentCapyLodTier + 1) as CapyLodTier;
        this.applyGlobalCapyLodTier(nextTier);
      }
    } else {
      this.lodLowFpsStreak = 0;
    }
  }

  private syncDachshundVisibility() {
    const activeInSanctuary =
      this.cosmicStage === 'playing' &&
      this.currentMode === 'sanctuary' &&
      !this.zoneTransition.active;
    this.dachshundGroup.visible = activeInSanctuary;
    this.dachshundGroup.matrixWorldAutoUpdate = activeInSanctuary;
    if (this.heroCapy?.userData?.rearAssemblyGroup) {
      this.heroCapy.userData.rearAssemblyGroup.visible = !activeInSanctuary;
    }
  }

  private syncDachshundSkinAndOrange(overrideFurHex?: number) {
    const variety =
      HEAD_ORANGE_VARIETIES[this.activeHeadOrangeIndex] ?? HEAD_ORANGE_VARIETIES[0];
    const customFurHex =
      typeof overrideFurHex === 'number'
        ? overrideFurHex
        : parseHexColorString(
            this.proceduralConfig.player.furPrimaryHex,
            CapyModelGenerator.skinColors[this.stats.activeSkin] ?? CapyModelGenerator.skinColors.classic
          );
    const furColor = customFurHex;

    if (this.heroCapyBuilt) {
      CapyModelGenerator.setHeadOrangeColor(
        this.heroCapy,
        variety.colorHex,
        variety.emissiveHex
      );
      CapyModelGenerator.updateCapyAppearance(
        this.heroCapy,
        this.stats.activeHat,
        this.stats.activeSkin,
        this.stats.activeMutations,
        variety.colorHex,
        customFurHex
      );
      CapyModelGenerator.setHeadFruitStackCount(this.heroCapy, 1);
    }

    const heroBodyMat = this.heroCapyBuilt
      ? ((this.heroCapy.getObjectByName('capyBody') as THREE.Mesh | undefined)
          ?.material as THREE.MeshStandardMaterial | undefined)
      : undefined;

    const backFruitCount = Math.max(0, this.fruitsCarried - 1);
    for (let i = 0; i < this.dachshundSegments.length; i++) {
      const seg = this.dachshundSegments[i];
      CapyModelGenerator.setDachshundSegmentFruitState(
        seg,
        i < this.snakeSegmentCount && i < backFruitCount,
        variety.colorHex,
        variety.emissiveHex
      );
      seg.userData.bodyMat.roughness = this.stats.activeSkin === 'golden' ? 0.42 : 0.78;
      seg.userData.bodyMat.metalness = this.stats.activeSkin === 'golden' ? 0.34 : 0.02;
      if (heroBodyMat?.map) {
        seg.userData.bodyMat.map = heroBodyMat.map;
        const pSeg = seg.userData.bodyMat as THREE.MeshPhysicalMaterial;
        const pHero = heroBodyMat as THREE.MeshPhysicalMaterial;
        if (pSeg.sheenColor && pHero.sheenColor) {
          pSeg.sheen = pHero.sheen;
          pSeg.sheenRoughness = pHero.sheenRoughness;
          pSeg.sheenColor.copy(pHero.sheenColor);
        }
        seg.userData.bodyMat.needsUpdate = true;
      }
    }
    if (this.dachshundCaboose && heroBodyMat?.map && furColor) {
      this.dachshundCaboose.userData.bodyMat.map = heroBodyMat.map;
      this.dachshundCaboose.userData.bodyMat.roughness =
        this.stats.activeSkin === 'golden' ? 0.42 : 0.78;
      this.dachshundCaboose.userData.bodyMat.metalness =
        this.stats.activeSkin === 'golden' ? 0.34 : 0.02;
      const pCab = this.dachshundCaboose.userData.bodyMat as THREE.MeshPhysicalMaterial;
      const pHero = heroBodyMat as THREE.MeshPhysicalMaterial;
      if (pCab.sheenColor && pHero.sheenColor) {
        pCab.sheen = pHero.sheen;
        pCab.sheenRoughness = pHero.sheenRoughness;
        pCab.sheenColor.copy(pHero.sheenColor);
      }
      this.dachshundCaboose.userData.bodyMat.needsUpdate = true;
    }

    // Re-tint the 5 Matching Trees to match the hero's Head Orange variety,
    // and keep the 3 contrasting trees on distinct varieties
    let altCounter = 1;
    for (let t = 0; t < this.sanctuaryTrees.length; t++) {
      const tree = this.sanctuaryTrees[t];
      if (tree.matchesPlayerHead) {
        tree.varietyIndex = this.activeHeadOrangeIndex;
      } else {
        tree.varietyIndex =
          (this.activeHeadOrangeIndex + altCounter) % HEAD_ORANGE_VARIETIES.length;
        altCounter++;
      }
      const tv = HEAD_ORANGE_VARIETIES[tree.varietyIndex] ?? variety;
      tree.ringMat.color.setHex(tv.colorHex);
      tree.ringMat.emissive.setHex(tv.emissiveHex);
      for (let s = 0; s < tree.slots.length; s++) {
        const slot = tree.slots[s];
        slot.fruitMat.emissive.setHex(tv.emissiveHex);
        this.worldEnv.applyProceduralFruitGrowthVisuals(slot, tv.colorHex);
      }
    }
  }

  public growDachshundBody(count: number = 1, silent: boolean = false) {
    const variety =
      HEAD_ORANGE_VARIETIES[this.activeHeadOrangeIndex] ?? HEAD_ORANGE_VARIETIES[0];
    for (let c = 0; c < count; c++) {
      if (this.snakeSegmentCount >= MAX_DACHSHUND_SEGMENTS) break;
      const segIdx = this.snakeSegmentCount;
      this.snakeSegmentCount++;
      if (segIdx < this.dachshundSegments.length) {
        this.dachshundSegments[segIdx].visible = true;
      } else {
        const seg = CapyModelGenerator.createDachshundSegment(
          this.stats.activeSkin,
          variety.colorHex,
          segIdx,
          this.currentCapyLodTier
        );
        seg.userData.__occluderRoot = seg;
        seg.userData.__isDachshundSegment = true;
        this.dachshundGroup.add(seg);
        this.dachshundSegments.push(seg);
      }

      // Initialize newly added spine node cleanly behind the preceding segment!
      if (this.spineInitialized) {
        const prevNode = segIdx; // 0 = hero, segIdx = previous segment
        const prevYaw = prevNode === 0 ? this.heroYaw : this.spineYaw[prevNode];
        const prevX = prevNode === 0 ? this.heroLocalPos.x : this.spineX[prevNode];
        const prevY = prevNode === 0 ? this.heroLocalPos.y : this.spineY[prevNode];
        const prevZ = prevNode === 0 ? this.heroLocalPos.z : this.spineZ[prevNode];
        const linkDist = prevNode === 0 ? SANE_HERO_LINK_DIST : DACHSHUND_SEGMENT_SPACING;
        const nodeIdx = segIdx + 1;
        this.spineX[nodeIdx] = prevX - Math.sin(prevYaw) * linkDist;
        this.spineY[nodeIdx] = prevY;
        this.spineZ[nodeIdx] = prevZ - Math.cos(prevYaw) * linkDist;
        this.spineYaw[nodeIdx] = prevYaw;

        const cabNode = this.snakeSegmentCount + 1;
        this.spineX[cabNode] = this.spineX[nodeIdx] - Math.sin(prevYaw) * SANE_CABOOSE_LINK_DIST;
        this.spineY[cabNode] = prevY;
        this.spineZ[cabNode] = this.spineZ[nodeIdx] - Math.cos(prevYaw) * SANE_CABOOSE_LINK_DIST;
        this.spineYaw[cabNode] = prevYaw;
      }
    }
    if (this.snakeSegmentCount > this.bestSnakeSegments) {
      this.bestSnakeSegments = this.snakeSegmentCount;
    }
    if (!silent) {
      this.emitTelemetry();
    }
  }

  public spawnPhysicsFruit(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    radius: number,
    varietyIndex: number,
    inPond: boolean = false,
    pickupDelay: number = 0.08
  ): PhysicsFruit {
    const v = HEAD_ORANGE_VARIETIES[varietyIndex] ?? HEAD_ORANGE_VARIETIES[0];

    // Reuse an inactive fruit slot or recycle the oldest non-pond fruit in-place (zero allocations!)
    let slot: PhysicsFruit | null = null;
    for (let i = 0; i < this.physicsFruits.length; i++) {
      if (!this.physicsFruits[i].active) {
        slot = this.physicsFruits[i];
        break;
      }
    }

    if (!slot && this.physicsFruits.length >= MAX_PHYSICS_FRUITS) {
      slot = this.physicsFruits.find((f) => !f.inPond) ?? this.physicsFruits[0];
    }

    let mesh: CollectibleOrangeGroup;
    if (slot) {
      mesh = slot.mesh;
      if (mesh.userData.fruitMat) {
        mesh.userData.fruitMat.color.setHex(v.colorHex);
        mesh.userData.fruitMat.emissive.setHex(v.emissiveHex);
      }
      if (mesh.userData.haloMat) {
        mesh.userData.haloMat.color.setHex(v.colorHex);
      }
      mesh.userData.rollGroup?.rotation.set(0, 0, 0);
      mesh.userData.squashGroup?.scale.set(1, 1, 1);
      mesh.visible = true;
    } else {
      mesh = CapyModelGenerator.createCollectibleOrange(v.colorHex, v.emissiveHex, 0.28);
      mesh.userData.__occluderRoot = mesh;
      this.fruitsGroup.add(mesh);
    }

    mesh.scale.setScalar(radius / 0.28);
    mesh.position.set(x, y, z);

    if (slot) {
      slot.active = true;
      slot.inPond = inPond;
      slot.x = x;
      slot.y = y;
      slot.z = z;
      slot.vx = vx;
      slot.vy = vy;
      slot.vz = vz;
      slot.radius = radius;
      slot.varietyIndex = varietyIndex;
      slot.squash = 0.16;
      slot.squashVel = -1.8;
      slot.pickupDelay = pickupDelay;
      slot.bobPhase = this.proceduralPrng() * Math.PI * 2;
      return slot;
    }

    const created: PhysicsFruit = {
      active: true,
      inPond,
      x,
      y,
      z,
      vx,
      vy,
      vz,
      radius,
      varietyIndex,
      squash: 0.16,
      squashVel: -1.8,
      pickupDelay,
      bobPhase: this.proceduralPrng() * Math.PI * 2,
      mesh,
    };
    this.physicsFruits.push(created);
    return created;
  }

  public bumpTreeAndSpawnFruits(
    tree: ExponentialFruitTree,
    impactDirX: number,
    impactDirZ: number
  ): number {
    if (tree.bumpCooldown > 0) return 0;
    tree.bumpCooldown = 0.48;

    // Elastic trunk & canopy sway impulse away from the bumping Capybara + AAA camera trauma & leaf/citrus burst
    const swayImpulse = 1.65 / Math.sqrt(tree.scale);
    tree.swayVelX += impactDirX * swayImpulse;
    tree.swayVelZ += impactDirZ * swayImpulse;
    this.heroSoftSquashVel -= 2.8;
    AudioService.playBrickHit(0.75 + 0.1 / tree.scale);
    this.addCameraTrauma(tree.varietyIndex === this.activeHeadOrangeIndex ? 0.38 : 0.18);
    NativeBridge.haptic(tree.varietyIndex === this.activeHeadOrangeIndex ? 'success' : 'tick');
    this.vfxEngine?.emitBurst(
      tree.x,
      1.6 * tree.scale,
      tree.z,
      'citrus_burst',
      8,
      HEAD_ORANGE_VARIETIES[tree.varietyIndex]?.colorHex
    );

    // STRICT RULE: Only spawn new fruits when bumping into a MATCHING tree!
    if (tree.varietyIndex !== this.activeHeadOrangeIndex) {
      const targetVariety = HEAD_ORANGE_VARIETIES[this.activeHeadOrangeIndex];
      this.callbacks.onModeNotification?.(
        `Non-matching tree swayed — bump a matching ${targetVariety.name} tree to shake fruits loose!`
      );
      return 0;
    }

    let dropped = 0;
    for (let s = 0; s < tree.slots.length; s++) {
      const slot = tree.slots[s];
      if (slot.growth >= 0.72) {
        const wx = tree.x + slot.localOffset.x;
        const wy = Math.max(tree.fruitRadius + 0.35, slot.localOffset.y);
        const wz = tree.z + slot.localOffset.z;

        // Shake ripe fruit off branch with realistic outward + downward velocity
        const outAngle = Math.atan2(slot.localOffset.z, slot.localOffset.x);
        const radialSpeed = 1.15 + (s % 3) * 0.45;
        const vx = Math.cos(outAngle) * radialSpeed - impactDirX * 0.65;
        const vz = Math.sin(outAngle) * radialSpeed - impactDirZ * 0.65;
        const vy = 0.8 + (s % 2) * 0.6;

        this.spawnPhysicsFruit(
          wx,
          wy,
          wz,
          vx,
          vy,
          vz,
          tree.fruitRadius,
          tree.varietyIndex,
          false,
          0.08
        );

        // Reset branch bud to 4-stage procedural blossom (0.06) so it regrows live on the tree!
        slot.growth = 0.06;
        this.worldEnv.applyProceduralFruitGrowthVisuals(
          slot,
          HEAD_ORANGE_VARIETIES[tree.varietyIndex]?.colorHex ?? 0xff7a00
        );
        dropped++;
      }
    }

    if (dropped > 0) {
      const v = HEAD_ORANGE_VARIETIES[tree.varietyIndex];
      const cm = Math.round(tree.fruitRadius * 100);
      this.callbacks.onBountyEvent?.('shake_citrus_trees', 1);
      this.callbacks.onModeNotification?.(
        `Shook Tier ${tree.tier + 1} ${v.name} Tree! ${dropped} ripe ${cm}cm fruits fell & started rolling!`
      );
      this.emitTelemetry();
    } else {
      this.callbacks.onModeNotification?.(
        `Fruits on this Tier ${tree.tier + 1} tree are still ripening — watch the green buds grow!`
      );
    }

    return dropped;
  }

  public knockFruitOffBack(spawnX: number, spawnZ: number, pushX: number, pushZ: number) {
    if (this.fruitsCarried <= 1 || this.buddyBumpCooldown > 0) return;
    this.buddyBumpCooldown = 0.55;

    const prevCount = this.fruitsCarried;
    this.fruitsCarried = Math.max(1, this.fruitsCarried - 1);
    if (this.fruitsCarried === 1) {
      this.eatenFruitMass = 0;
    } else {
      this.eatenFruitMass = Math.max(
        0,
        this.eatenFruitMass * ((this.fruitsCarried - 1) / Math.max(1, prevCount - 1))
      );
    }
    this.syncLogarithmicBodyLength(true);

    // Pop a 3D physics fruit off the Capybara's back that bounces and rolls away!
    const norm = Math.hypot(pushX, pushZ) || 1;
    const nx = pushX / norm;
    const nz = pushZ / norm;
    this.spawnPhysicsFruit(
      spawnX + nx * 0.55,
      1.05,
      spawnZ + nz * 0.55,
      nx * 4.2,
      5.4,
      nz * 4.2,
      0.24,
      this.activeHeadOrangeIndex,
      false,
      1.15
    );

    this.heroSoftSquashVel -= 3.2;
    AudioService.playSplash();
    this.callbacks.onModeNotification?.(
      `Bumped another Capybara! Fruit knocked off your back — shrunk to ${this.logarithmicLengthMeters.toFixed(1)}m (${this.snakeSegmentCount} segs)`
    );
    this.emitTelemetry();
  }

  private resetDachshundTrail() {
    const backX = -Math.sin(this.heroYaw);
    const backZ = -Math.cos(this.heroYaw);
    const step = 0.14;
    const seedPoints = 420;
    this.snakePathCount = seedPoints;
    this.snakePathHead = seedPoints - 1;

    for (let i = 0; i < seedPoints; i++) {
      const distBehind = (seedPoints - 1 - i) * step;
      this.snakePathX[i] = this.heroLocalPos.x + backX * distBehind;
      this.snakePathY[i] = this.heroLocalPos.y;
      this.snakePathZ[i] = this.heroLocalPos.z + backZ * distBehind;
    }

    // Initialize explicit articulated solid-rod spine nodes straight behind Hero
    this.spineX[0] = this.heroLocalPos.x;
    this.spineY[0] = this.heroLocalPos.y;
    this.spineZ[0] = this.heroLocalPos.z;
    this.spineYaw[0] = this.heroYaw;

    let accumDist = 0;
    const totalNodes = this.snakeSegmentCount + 2;
    for (let n = 1; n < totalNodes; n++) {
      const linkLen =
        n === 1
          ? SANE_HERO_LINK_DIST
          : n === totalNodes - 1
            ? SANE_CABOOSE_LINK_DIST
            : DACHSHUND_SEGMENT_SPACING;
      accumDist += linkLen;
      this.spineX[n] = this.heroLocalPos.x + backX * accumDist;
      this.spineY[n] = this.heroLocalPos.y;
      this.spineZ[n] = this.heroLocalPos.z + backZ * accumDist;
      this.spineYaw[n] = this.heroYaw;
    }
    this.heroVelocity.set(0, 0, 0);
    this.isGrounded = this.heroLocalPos.y <= 0.05;
    this.isStuckNoFooting = false;
    this.spineInitialized = true;
  }

  private recordSnakeBreadcrumb() {
    const lastX = this.snakePathX[this.snakePathHead];
    const lastY = this.snakePathY[this.snakePathHead];
    const lastZ = this.snakePathZ[this.snakePathHead];
    const dx = this.heroLocalPos.x - lastX;
    const dy = this.heroLocalPos.y - lastY;
    const dz = this.heroLocalPos.z - lastZ;
    const distSq = dx * dx + dy * dy + dz * dz;

    if (distSq >= 0.012) {
      this.snakePathHead = (this.snakePathHead + 1) % SNAKE_PATH_CAPACITY;
      this.snakePathX[this.snakePathHead] = this.heroLocalPos.x;
      this.snakePathY[this.snakePathHead] = this.heroLocalPos.y;
      this.snakePathZ[this.snakePathHead] = this.heroLocalPos.z;
      if (this.snakePathCount < SNAKE_PATH_CAPACITY) {
        this.snakePathCount++;
      }
    }
  }

  /**
   * Biomechanical 2-joint quadruped limb animation powered by evaluateRealisticLimbPose:
   * - Asymmetric 58% stance / 42% swing duty cycle with plantar grip and genuine knee clearance.
   * - Reverses kinematics cleanly when `walkDir === -1` (walking backwards led by caboose).
   */
  private animateArticulatedLimb(
    limbRoot: THREE.Group,
    phase: number,
    walkDir: 1 | -1 = 1,
    hipAmp: number = 0.38,
    strideScale: number = 1.0
  ) {
    const pose = evaluateRealisticLimbPose(
      phase,
      walkDir,
      hipAmp,
      strideScale,
      this._limbPoseScratch
    );
    const lowerJoint = limbRoot.userData?.lowerJoint as THREE.Group | undefined;
    const pawGroup = limbRoot.userData?.pawGroup as THREE.Group | undefined;
    limbRoot.rotation.x = pose.hipPitch;
    if (lowerJoint) lowerJoint.rotation.x = pose.kneePitch;
    if (pawGroup) pawGroup.rotation.x = pose.anklePitch;
  }

  private resetArticulatedLimb(limbRoot: THREE.Group) {
    limbRoot.rotation.x = 0;
    const lowerJoint = limbRoot.userData?.lowerJoint as THREE.Group | undefined;
    const pawGroup = limbRoot.userData?.pawGroup as THREE.Group | undefined;
    if (lowerJoint) lowerJoint.rotation.x = 0;
    if (pawGroup) pawGroup.rotation.x = 0;
  }

  private getLimbVerticalDrop(limbRoot: THREE.Group, restHipHeight: number): number {
    const hipA = limbRoot.rotation.x;
    const lowerJoint = limbRoot.userData?.lowerJoint as THREE.Group | undefined;
    const kneeA = lowerJoint ? lowerJoint.rotation.x : 0;
    const upperLen = restHipHeight * 0.49;
    const lowerLen = restHipHeight * 0.51;
    return upperLen * Math.cos(hipA) + lowerLen * Math.cos(hipA + kneeA);
  }

  private getSupportSurfaceY(localX: number, localZ: number): number {
    const zone = ZONE_LOCATIONS[this.currentMode];
    const wx = zone.x + localX;
    const wz = zone.z + localZ;

    if (this.currentMode === 'sanctuary') {
      for (let i = 0; i < this.stats.buildings.length; i++) {
        const b = this.stats.buildings[i];
        if (b.type === 'trampoline_pad' && Math.hypot(localX - b.x, localZ - b.z) < 1.85) {
          const comp = this.physicsBridge?.getSoftPadCompression(`pad_${b.id}`) ?? 0;
          return 0.24 * (1 - comp);
        }
      }
    }

    const poolSpec = this.homePool
      ? {
          x: this.homePool.centerX,
          z: this.homePool.centerZ,
          radius: this.homePool.basinRadius,
        }
      : null;
    const seeSawTilt = this.physicsBridge?.getSeeSawTiltAngle() ?? 0;
    return sampleContiguousGroundY(wx, wz, poolSpec, seeSawTilt, this.currentMode);
  }

  /**
   * Evaluates 3D foot sole ground contact across Hero front legs, every active Dachshund segment's
   * mid-legs, and the Hindquarters Caboose rear legs.
   * If 0 feet touch the ground (and not swimming), the Capybara has zero walking traction and gets stuck!
   */
  private evaluateFootContactsAndTraction() {
    const activeDachshund =
      this.currentMode === 'sanctuary' && !this.zoneTransition.active;
    let grounded = 0;
    let total = 0;
    const contactTol = 0.085;

    // 1. Hero Front Feet (FL, FR)
    const cosH = Math.cos(this.heroYaw);
    const sinH = Math.sin(this.heroYaw);
    const frontLegs: Array<[THREE.Group, number, number]> = [
      [this.heroCapy.userData.legFL, -0.27, 0.34],
      [this.heroCapy.userData.legFR, 0.27, 0.34],
    ];
    for (let i = 0; i < frontLegs.length; i++) {
      const [leg, lx, lz] = frontLegs[i];
      const fx = this.heroLocalPos.x + lx * cosH + lz * sinH;
      const fz = this.heroLocalPos.z - lx * sinH + lz * cosH;
      const drop = this.getLimbVerticalDrop(leg, 0.53);
      const soleY = this.heroLocalPos.y + 0.53 - drop;
      const groundY = this.getSupportSurfaceY(fx, fz);
      total++;
      if (soleY <= groundY + contactTol) grounded++;
    }

    if (activeDachshund) {
      // 2. Every Active Dachshund Segment's Walking Feet (midLegL, midLegR)
      for (let s = 0; s < this.snakeSegmentCount; s++) {
        const seg = this.dachshundSegments[s];
        if (!seg || !seg.visible) continue;
        const syaw = this.spineYaw[s + 1];
        const cosS = Math.cos(syaw);
        const sinS = Math.sin(syaw);
        const segY = this.spineY[s + 1];
        const segX = this.spineX[s + 1];
        const segZ = this.spineZ[s + 1];

        const segLegs: Array<[THREE.Group, number]> = [
          [seg.userData.midLegL, -0.27],
          [seg.userData.midLegR, 0.27],
        ];
        for (let k = 0; k < 2; k++) {
          const [leg, lx] = segLegs[k];
          const fx = segX + lx * cosS;
          const fz = segZ - lx * sinS;
          const drop = this.getLimbVerticalDrop(leg, 0.49);
          const soleY = segY + 0.49 - drop;
          const groundY = this.getSupportSurfaceY(fx, fz);
          total++;
          if (soleY <= groundY + contactTol) grounded++;
        }
      }

      // 3. Hindquarters Caboose Rear Feet (legBL, legBR)
      if (this.dachshundCaboose && this.dachshundCaboose.visible) {
        const cabNode = this.snakeSegmentCount + 1;
        const cyaw = this.spineYaw[cabNode];
        const cosC = Math.cos(cyaw);
        const sinC = Math.sin(cyaw);
        const cy = this.spineY[cabNode];
        const cx = this.spineX[cabNode];
        const cz = this.spineZ[cabNode];
        const rearLegs: Array<[THREE.Group, number, number]> = [
          [this.dachshundCaboose.userData.legBL, -0.27, -0.06],
          [this.dachshundCaboose.userData.legBR, 0.27, -0.06],
        ];
        for (let k = 0; k < 2; k++) {
          const [leg, lx, lz] = rearLegs[k];
          const fx = cx + lx * cosC + lz * sinC;
          const fz = cz - lx * sinC + lz * cosC;
          const drop = this.getLimbVerticalDrop(leg, 0.53);
          const soleY = cy + 0.53 - drop;
          const groundY = this.getSupportSurfaceY(fx, fz);
          total++;
          if (soleY <= groundY + contactTol) grounded++;
        }
      }
    } else {
      // Non-Dachshund 4-legged mode rear feet on heroCapy
      const rearLegs: Array<[THREE.Group, number, number]> = [
        [this.heroCapy.userData.legBL, -0.27, -0.34],
        [this.heroCapy.userData.legBR, 0.27, -0.34],
      ];
      for (let i = 0; i < rearLegs.length; i++) {
        const [leg, lx, lz] = rearLegs[i];
        const fx = this.heroLocalPos.x + lx * cosH + lz * sinH;
        const fz = this.heroLocalPos.z - lx * sinH + lz * cosH;
        const drop = this.getLimbVerticalDrop(leg, 0.53);
        const soleY = this.heroLocalPos.y + 0.53 - drop;
        const groundY = this.getSupportSurfaceY(fx, fz);
        total++;
        if (soleY <= groundY + contactTol) grounded++;
      }
    }

    this.groundedFeetCount = grounded;
    this.totalFeetCount = Math.max(4, total);
    this.isStuckNoFooting = !this.isSwimmingInPool && grounded === 0;
  }

  private updateDachshundTransforms(
    dt: number,
    isMoving: boolean = false,
    walkDir: 1 | -1 = 1,
    leaderDisp: number = 0
  ) {
    if (!this.spineInitialized) {
      this.resetDachshundTrail();
    }

    const totalNodes = this.snakeSegmentCount + 2;
    const isAirborneSearch = !this.isGrounded && !this.isSwimmingInPool;
    const strideScale = isMoving
      ? Math.min(1.22, Math.max(0.45, leaderDisp > 0.002 ? leaderDisp / Math.max(0.004, dt * 7.2) : 0.85))
      : 0;

    // Apply spine positions, yaws, terrain slope pitch, slight solid squash (<= 6%), and realistic 2-joint gaits
    for (let i = 0; i < this.dachshundSegments.length; i++) {
      const seg = this.dachshundSegments[i];
      if (i >= this.snakeSegmentCount) {
        seg.visible = false;
        continue;
      }
      seg.visible = true;
      const nodeIdx = i + 1;
      const sx = this.spineX[nodeIdx];
      const syPos = this.spineY[nodeIdx];
      const sz = this.spineZ[nodeIdx];
      const syaw = this.spineYaw[nodeIdx];

      seg.position.set(sx, syPos, sz);
      seg.rotation.order = 'YXZ';
      seg.rotation.y = syaw;

      // Align body segment pitch smoothly to both terrain slope and 3D spinal jump arc!
      if (this.suspendedFootTestHeight === null) {
        const fwdX = Math.sin(syaw) * 0.48;
        const fwdZ = Math.cos(syaw) * 0.48;
        const fY = this.getSupportSurfaceY(sx + fwdX, sz + fwdZ);
        const rY = this.getSupportSurfaceY(sx - fwdX, sz - fwdZ);
        const terrainPitch = computeTerrainPitchAngle(fY, rY, 0.96, 0.38);
        const prevIdx = nodeIdx - 1;
        const nextIdx = Math.min(totalNodes - 1, nodeIdx + 1);
        const spineHoriz = Math.max(
          0.35,
          Math.hypot(this.spineX[prevIdx] - this.spineX[nextIdx], this.spineZ[prevIdx] - this.spineZ[nextIdx])
        );
        const spineArcPitch = computeTerrainPitchAngle(
          this.spineY[prevIdx],
          this.spineY[nextIdx],
          spineHoriz,
          0.42
        );
        seg.rotation.x = Math.abs(spineArcPitch) > Math.abs(terrainPitch) ? spineArcPitch : terrainPitch;
      } else {
        seg.rotation.x = 0;
      }

      // Stiff solid-body elastic response (clamped strictly to +-6% slight squash!)
      this.segSoftSquashVel[i] +=
        (-135 * this.segSoftSquash[i] - 15.0 * this.segSoftSquashVel[i]) * dt;
      this.segSoftSquash[i] = THREE.MathUtils.clamp(
        this.segSoftSquash[i] + this.segSoftSquashVel[i] * dt,
        -MAX_SOLID_SQUASH,
        MAX_SOLID_SQUASH
      );
      const sy = 1 - this.segSoftSquash[i];
      const sxz = 1 / Math.sqrt(Math.max(0.85, sy));
      seg.scale.set(sxz, sy, sxz);

      if (isMoving) {
        seg.userData.walkCycle = this.heroCapy.userData.walkCycle - (i + 1) * 0.92;
        const segPhase = seg.userData.walkCycle;
        this.animateArticulatedLimb(seg.userData.midLegL, segPhase, walkDir, 0.37, strideScale);
        const leftRoll = this._limbPoseScratch.pelvicRoll;
        this.animateArticulatedLimb(
          seg.userData.midLegR,
          segPhase + Math.PI,
          walkDir,
          0.37,
          strideScale
        );
        seg.rotation.z = leftRoll * 0.85;
      } else {
        seg.rotation.z = 0;
        this.resetArticulatedLimb(seg.userData.midLegL);
        this.resetArticulatedLimb(seg.userData.midLegR);
      }
    }

    // Position Hindquarters Caboose at spine node N + 1 with realistic reverse/forward rear gait & whip tail wag
    if (this.dachshundCaboose) {
      const cabNode = totalNodes - 1;
      const cx = this.spineX[cabNode];
      const cyPos = this.spineY[cabNode];
      const cz = this.spineZ[cabNode];
      const cyaw = this.spineYaw[cabNode];

      this.dachshundCaboose.position.set(cx, cyPos, cz);
      this.dachshundCaboose.rotation.order = 'YXZ';
      this.dachshundCaboose.rotation.y = cyaw;

      if (this.suspendedFootTestHeight === null) {
        const fwdX = Math.sin(cyaw) * 0.42;
        const fwdZ = Math.cos(cyaw) * 0.42;
        const fY = this.getSupportSurfaceY(cx + fwdX, cz + fwdZ);
        const rY = this.getSupportSurfaceY(cx - fwdX, cz - fwdZ);
        const terrainPitch = computeTerrainPitchAngle(fY, rY, 0.84, 0.38);
        const prevIdx = Math.max(0, cabNode - 1);
        const cabHoriz = Math.max(
          0.35,
          Math.hypot(this.spineX[prevIdx] - cx, this.spineZ[prevIdx] - cz)
        );
        const spineArcPitch = computeTerrainPitchAngle(
          this.spineY[prevIdx],
          cyPos,
          cabHoriz,
          0.42
        );
        this.dachshundCaboose.rotation.x =
          Math.abs(spineArcPitch) > Math.abs(terrainPitch) ? spineArcPitch : terrainPitch;
      } else {
        this.dachshundCaboose.rotation.x = 0;
      }

      const lastIdx = Math.max(0, this.snakeSegmentCount - 1);
      const cSy = 1 - (this.segSoftSquash[lastIdx] || 0) * 0.85;
      const cSxz = 1 / Math.sqrt(Math.max(0.85, cSy));
      this.dachshundCaboose.scale.set(cSxz, cSy, cSxz);

      if (isMoving) {
        const rearPhase = this.heroCapy.userData.walkCycle - (this.snakeSegmentCount + 1) * 0.92;
        this.dachshundCaboose.userData.walkCycle = rearPhase;
        this.animateArticulatedLimb(
          this.dachshundCaboose.userData.legBL,
          rearPhase + Math.PI,
          walkDir,
          0.40,
          isAirborneSearch ? 0.9 : strideScale
        );
        this.animateArticulatedLimb(
          this.dachshundCaboose.userData.legBR,
          rearPhase,
          walkDir,
          0.40,
          isAirborneSearch ? 0.9 : strideScale
        );
        this.dachshundCaboose.rotation.z = this._limbPoseScratch.pelvicRoll;
        this.dachshundCaboose.userData.tailGroup.rotation.y =
          Math.sin(this.heroCapy.userData.walkCycle * 1.45) * 0.32;
      } else {
        this.dachshundCaboose.rotation.z = 0;
        this.dachshundCaboose.userData.tailGroup.rotation.y =
          Math.sin(performance.now() * 0.0035) * 0.12;
        this.resetArticulatedLimb(this.dachshundCaboose.userData.legBL);
        this.resetArticulatedLimb(this.dachshundCaboose.userData.legBR);
      }
    }
  }

  /**
   * Camera-to-Head Line-of-Sight Occlusion Transparency (95% Screen Clear + Faint Edge Outline):
   * Casts 4 sightline rays from the active camera to the Capybara's head & signature orange stack.
   * Any occluding object goes 100% transparent (`alpha = 0.0`, discarded) across 95% of the screen,
   * showing only a faint translucent outline (`alpha <= 0.25`) fading in around the outer edges so
   * the player still knows something is there without anything blocking their view.
   */
  private isDescendantOf(obj: THREE.Object3D, ancestor: THREE.Object3D): boolean {
    let cur: THREE.Object3D | null = obj;
    while (cur) {
      if (cur === ancestor) return true;
      cur = cur.parent;
    }
    return false;
  }

  private resolveOccluderRoot(target: THREE.Object3D): THREE.Object3D {
    let bestRoot: THREE.Object3D = target;
    let cur: THREE.Object3D | null = target;
    while (cur) {
      if (cur.userData?.__occluderRoot) {
        bestRoot = cur.userData.__occluderRoot as THREE.Object3D;
      }
      cur = cur.parent;
    }
    return bestRoot;
  }

  private getOrBuildOccluderFadeMeshes(root: THREE.Object3D): THREE.Mesh[] {
    let cached = root.userData.__cachedFadeMeshes as THREE.Mesh[] | undefined;
    if (cached) return cached;
    cached = [];
    const stack: THREE.Object3D[] = [root];
    while (stack.length > 0) {
      const node = stack.pop()!;
      if (node.userData?.ignoreCameraFade) continue;
      const asMesh = node as THREE.Mesh;
      if (asMesh.isMesh) {
        const singleMat = Array.isArray(asMesh.material)
          ? asMesh.material[0]
          : asMesh.material;
        const isInvisibleHitbox =
          singleMat &&
          singleMat.userData.__origOpacity === undefined &&
          singleMat.opacity === 0;
        if (!isInvisibleHitbox) {
          cached.push(asMesh);
        }
      }
      for (let i = 0; i < node.children.length; i++) {
        stack.push(node.children[i]);
      }
    }
    root.userData.__cachedFadeMeshes = cached;
    return cached;
  }

  private markObjectHierarchyOccluded(target: THREE.Object3D) {
    const root = this.resolveOccluderRoot(target);
    if (this.currentFrameOccludedEntities.has(root)) return;
    const meshes = this.getOrBuildOccluderFadeMeshes(root);
    let addedAny = false;
    for (let i = 0; i < meshes.length; i++) {
      const m = meshes[i];
      if (!m.visible) continue;
      if (!this.currentFrameOccluders.has(m)) {
        this.currentFrameOccluders.add(m);
        this.currentFrameOccluderList.push(m);
      }
      addedAny = true;
    }
    if (addedAny) {
      this.currentFrameOccludedEntities.add(root);
    }
  }

  private prewarmOccluderShaderPrograms() {
    if (this.isSoftwareGl) return;
    const roots: THREE.Object3D[] = [];
    for (let i = 0; i < this.sanctuaryTrees.length; i++) {
      roots.push(this.sanctuaryTrees[i].rootGroup);
    }
    for (let i = 0; i < this.sanctuaryPortals.length; i++) {
      roots.push(this.sanctuaryPortals[i].mesh);
    }
    for (let i = 0; i < this.sanctuaryBuildingMeshes.length; i++) {
      roots.push(this.sanctuaryBuildingMeshes[i]);
    }
    if (this.homePool) {
      roots.push(this.homePool.tapFixtureGroup);
    }

    const swappedSamples: THREE.Mesh[] = [];
    for (let r = 0; r < roots.length; r++) {
      const meshes = this.getOrBuildOccluderFadeMeshes(roots[r]);
      for (let m = 0; m < meshes.length; m++) {
        const mesh = meshes[m];
        this.prepareMeshForOcclusionFade(mesh);
        if (!this.isSoftwareGl && r === 0 && mesh.userData.__occMaterial) {
          mesh.material = mesh.userData.__occMaterial;
          swappedSamples.push(mesh);
        }
      }
    }

    const restoreSamples = () => {
      for (let i = 0; i < swappedSamples.length; i++) {
        const mesh = swappedSamples[i];
        if (mesh.userData.__origMaterial) {
          mesh.material = mesh.userData.__origMaterial;
        }
      }
    };

    if (!this.isSoftwareGl && swappedSamples.length > 0) {
      let cancelHandle: (() => void) | null = null;
      cancelHandle = scheduleSafeAsyncShaderCompile({
        renderer: this.renderer,
        targets: swappedSamples,
        camera: this.camera,
        targetScene: this.scene,
        isDisposed: () => this.disposed,
        dedupeByProgram: true,
        stepDelayMs: 120,
        onComplete: () => {
          if (cancelHandle) {
            this.activeCompileCancels.delete(cancelHandle);
          }
          restoreSamples();
        },
      });
      this.activeCompileCancels.add(cancelHandle);
    } else if (swappedSamples.length > 0) {
      restoreSamples();
    }
  }

  private prepareMeshForOcclusionFade(mesh: THREE.Mesh) {
    if (mesh.userData.__occluderPrepared) return;
    mesh.userData.__origMaterial = mesh.material;
    if (Array.isArray(mesh.material)) {
      mesh.userData.__occMaterial = mesh.material.map((m) => {
        const occMat = m.clone();
        delete occMat.userData.__occUniforms;
        occMat.userData.__origTransparent = m.transparent;
        occMat.userData.__origOpacity = m.opacity;
        occMat.userData.__origDepthWrite = m.depthWrite;
        installSightlineEdgeFadeShader(occMat);
        return occMat;
      });
    } else if (mesh.material) {
      const orig = mesh.material;
      const occMat = orig.clone();
      delete occMat.userData.__occUniforms;
      occMat.userData.__origTransparent = orig.transparent;
      occMat.userData.__origOpacity = orig.opacity;
      occMat.userData.__origDepthWrite = orig.depthWrite;
      installSightlineEdgeFadeShader(occMat);
      mesh.userData.__occMaterial = occMat;
    }
    mesh.userData.__occluderPrepared = true;
  }

  private setMeshOccluderBlend(
    mesh: THREE.Mesh,
    targetBlend: number,
    rate: number
  ): boolean {
    this.prepareMeshForOcclusionFade(mesh);
    const occMatProp = mesh.userData.__occMaterial;
    if (!occMatProp) return true;
    const origMatProp = mesh.userData.__origMaterial;
    let mats: THREE.Material[];
    if (Array.isArray(occMatProp)) {
      mats = occMatProp;
    } else {
      this.occMatSingleScratch.length = 1;
      this.occMatSingleScratch[0] = occMatProp;
      mats = this.occMatSingleScratch;
    }
    let origMats: THREE.Material[];
    if (Array.isArray(origMatProp)) {
      origMats = origMatProp;
    } else {
      this.origMatSingleScratch.length = 1;
      this.origMatSingleScratch[0] = origMatProp;
      origMats = this.origMatSingleScratch;
    }
    let allRestored = true;

    for (let i = 0; i < mats.length; i++) {
      const mat = mats[i];
      if (!mat) continue;
      const origMat = origMats[i];
      if (
        origMat &&
        'color' in mat &&
        'color' in origMat &&
        (mat as THREE.MeshStandardMaterial).color &&
        (origMat as THREE.MeshStandardMaterial).color
      ) {
        (mat as THREE.MeshStandardMaterial).color.copy(
          (origMat as THREE.MeshStandardMaterial).color
        );
      }

      const uniforms = installSightlineEdgeFadeShader(mat);
      const origOpacity =
        (mat.userData.__origOpacity as number | undefined) ?? 1.0;

      const curBlend = uniforms.uCapyOccBlend.value;
      const nextBlend = curBlend + (targetBlend - curBlend) * rate;

      const origDepthWrite = Boolean(mat.userData.__origDepthWrite ?? true);
      const origTransparent = Boolean(mat.userData.__origTransparent ?? false);
      mat.transparent = origTransparent;

      if (targetBlend > 0.5) {
        allRestored = false;
        const snapped = nextBlend > 0.985 ? 1.0 : nextBlend;
        uniforms.uCapyOccBlend.value = snapped;
        mat.opacity = origOpacity;
        mat.depthWrite = origTransparent
          ? shouldEnableOccluderDepthWrite(snapped, origDepthWrite)
          : origDepthWrite;
        const vis = Math.round(THREE.MathUtils.lerp(origOpacity, 0.25, snapped) * 10000) * 0.0001;
        mat.userData.__occBlend = snapped;
        mat.userData.__centerScreenOpacity = vis;
        mat.userData.__edgeOutlineMaxOpacity = vis;
      } else if (nextBlend <= 0.015) {
        uniforms.uCapyOccBlend.value = 0.0;
        mat.opacity = origOpacity;
        mat.depthWrite = origTransparent
          ? shouldEnableOccluderDepthWrite(0.0, origDepthWrite)
          : origDepthWrite;
        mat.userData.__occBlend = 0.0;
        mat.userData.__centerScreenOpacity = origOpacity;
        mat.userData.__edgeOutlineMaxOpacity = origOpacity;
      } else {
        allRestored = false;
        uniforms.uCapyOccBlend.value = nextBlend;
        mat.depthWrite = origTransparent
          ? shouldEnableOccluderDepthWrite(nextBlend, origDepthWrite)
          : origDepthWrite;
        const vis = Math.round(THREE.MathUtils.lerp(origOpacity, 0.25, nextBlend) * 10000) * 0.0001;
        mat.userData.__occBlend = nextBlend;
        mat.userData.__centerScreenOpacity = vis;
        mat.userData.__edgeOutlineMaxOpacity = vis;
      }
    }

    if (allRestored) {
      if (mesh.userData.__origMaterial) {
        mesh.material = mesh.userData.__origMaterial;
      }
    } else if (mesh.material !== occMatProp) {
      mesh.material = occMatProp;
    }

    return allRestored;
  }

  public evaluateOccluderScreenAlpha(
    mesh: THREE.Mesh,
    sUvX: number,
    sUvY: number,
    fragViewDepth?: number
  ): number {
    const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    const u = mat?.userData?.__occUniforms;
    if (!u) return mat?.opacity ?? 1.0;
    return evaluateSightlineEdgeAlphaAtScreenUv(
      sUvX,
      sUvY,
      u.uCapyOccBlend.value,
      u.uCapyOccBounds.value.x,
      u.uCapyOccBounds.value.y,
      u.uCapyOccBounds.value.z,
      SHARED_OCCLUDER_VIEWPORT.x,
      SHARED_OCCLUDER_VIEWPORT.y,
      SHARED_OCCLUDER_HEAD_CLIP.x,
      SHARED_OCCLUDER_HEAD_CLIP.y,
      fragViewDepth,
      SHARED_OCCLUDER_TAIL_CLIP.x,
      SHARED_OCCLUDER_TAIL_CLIP.y,
      SHARED_OCCLUDER_HEAD_CLIP.w
    );
  }

  private blocksPlayerCorridor(
    sx: number,
    sy: number,
    sz: number,
    radius: number
  ): boolean {
    return (
      doesSphereBlockPlayerSightline(
        sx,
        sy,
        sz,
        radius,
        this.occCamX,
        this.occCamY,
        this.occCamZ,
        this.occHeadX,
        this.occHeadY,
        this.occHeadZ,
        0.35
      ) ||
      doesSphereBlockPlayerSightline(
        sx,
        sy,
        sz,
        radius,
        this.occCamX,
        this.occCamY,
        this.occCamZ,
        this.occTorsoX,
        this.occTorsoY,
        this.occTorsoZ,
        0.35
      )
    );
  }

  private isRightInFrontOfLens(
    sx: number,
    sy: number,
    sz: number,
    radius: number
  ): boolean {
    const relX = sx - this.occCamX;
    const relY = sy - this.occCamY;
    const relZ = sz - this.occCamZ;
    const fwd = relX * _camForward.x + relY * _camForward.y + relZ * _camForward.z;
    const maxLensDepth = Math.min(2.6, Math.max(0.4, this.occPlayerPlaneDepth - 0.35));
    if (fwd <= -radius * 0.45 || fwd >= maxLensDepth) return false;
    const clampedFwd = Math.max(0, fwd);
    const px = relX - _camForward.x * clampedFwd;
    const py = relY - _camForward.y * clampedFwd;
    const pz = relZ - _camForward.z * clampedFwd;
    const lensRadius = radius + 0.55;
    return px * px + py * py + pz * pz <= lensRadius * lensRadius;
  }

  public updateHeadLineOfSightTransparency(dt: number) {
    this.currentFrameOccluders.clear();
    this.currentFrameOccluderList.length = 0;
    this.currentFrameOccludedEntities.clear();

    this.renderer.getDrawingBufferSize(_rendererSizeVec2);
    if (_rendererSizeVec2.x > 10 && _rendererSizeVec2.y > 10) {
      SHARED_OCCLUDER_VIEWPORT.set(
        _rendererSizeVec2.x,
        _rendererSizeVec2.y
      );
    } else if (this.cachedViewportWidth > 10 && this.cachedViewportHeight > 10) {
      const pr = this.renderer.getPixelRatio() || 1;
      SHARED_OCCLUDER_VIEWPORT.set(
        this.cachedViewportWidth * pr,
        this.cachedViewportHeight * pr
      );
    }

    const skipCapytorioObliqueFade =
      this.currentMode === 'capytorio' && this.getCapytorioCameraMode() !== 'chase';
    if (
      this.cosmicStage === 'playing' &&
      this.heroCapy.visible &&
      !this.zoneTransition.active &&
      !skipCapytorioObliqueFade
    ) {
      this.camera.updateMatrixWorld();
      this.heroCapy.updateWorldMatrix(true, true);
      const activeGroup =
        this.currentMode === 'sanctuary'
          ? this.sanctuaryGroup
          : this.currentMode === 'spore'
            ? this.sporeGroup
            : this.currentMode === 'capytorio'
              ? this.capytorioGroup
              : this.currentMode === 'runner'
                ? this.runnerGroup
                : this.fallGuysGroup;
      activeGroup.updateMatrixWorld();
      this.heroCapy.userData.head.getWorldPosition(_headWorldPos);
      _headWorldPos.y += 0.16;
      this.heroCapy.getWorldPosition(_heroTorsoWorldPos);
      _heroTorsoWorldPos.y += 0.38;

      // Extract orthonormal camera basis directly from camera.matrixWorld (zero allocation)
      const me = this.camera.matrixWorld.elements;
      _camRight.set(me[0], me[1], me[2]).normalize();
      _camUp.set(me[4], me[5], me[6]).normalize();
      _camForward.set(-me[8], -me[9], -me[10]).normalize();

      const camX = this.camera.position.x;
      const camY = this.camera.position.y;
      const camZ = this.camera.position.z;

      _rayDir.subVectors(_headWorldPos, this.camera.position);
      const centerDist = _rayDir.length();
      const headDepth = Math.max(
        0.5,
        (_headWorldPos.x - camX) * _camForward.x +
          (_headWorldPos.y - camY) * _camForward.y +
          (_headWorldPos.z - camZ) * _camForward.z
      );
      const torsoDepth = Math.max(
        0.5,
        (_heroTorsoWorldPos.x - camX) * _camForward.x +
          (_heroTorsoWorldPos.y - camY) * _camForward.y +
          (_heroTorsoWorldPos.z - camZ) * _camForward.z
      );

      _occProjectedNdc.copy(_headWorldPos).project(this.camera);
      const headUvX = _occProjectedNdc.x * 0.5 + 0.5;
      const headUvY = _occProjectedNdc.y * 0.5 + 0.5;
      SHARED_OCCLUDER_HEAD_UV.set(headUvX, headUvY);

      _occProjectedNdc.copy(_heroTorsoWorldPos).project(this.camera);
      const tailUvX = _occProjectedNdc.x * 0.5 + 0.5;
      const tailUvY = _occProjectedNdc.y * 0.5 + 0.5;

      // Large aspect-invariant cutout radius covering Capybara + immediate play area (~2.25m clearance)
      const halfFovRad = THREE.MathUtils.degToRad(this.camera.fov * 0.5);
      const viewHeightWorld =
        (2.0 * headDepth * Math.tan(halfFovRad)) / Math.max(0.25, this.camera.zoom);
      const safeAspect = Math.max(
        0.25,
        SHARED_OCCLUDER_VIEWPORT.x / Math.max(10, SHARED_OCCLUDER_VIEWPORT.y)
      );
      const minDimWorldSpan = Math.max(0.5, viewHeightWorld * Math.min(1.0, safeAspect));
      const heroScale = Math.max(0.75, this.heroCapy.scale.x || 1.0);
      const innerRadiusNorm = THREE.MathUtils.clamp(
        (2.25 * heroScale) / minDimWorldSpan,
        0.24,
        0.36
      );
      SHARED_OCCLUDER_HEAD_CLIP.set(headUvX, headUvY, headDepth, innerRadiusNorm);
      SHARED_OCCLUDER_TAIL_CLIP.set(tailUvX, tailUvY, torsoDepth, 0.08);

      const torsoX = _heroTorsoWorldPos.x;
      const torsoY = _heroTorsoWorldPos.y;
      const torsoZ = _heroTorsoWorldPos.z;
      const headX = _headWorldPos.x;
      const headY = _headWorldPos.y;
      const headZ = _headWorldPos.z;

      const horizDx = headX - camX;
      const horizDz = headZ - camZ;
      const horizLen = Math.hypot(horizDx, horizDz);
      const horizDirX = horizLen > 0.1 ? horizDx / horizLen : 0;
      const horizDirZ = horizLen > 0.1 ? horizDz / horizLen : -1;
      const playerPlaneDepth = Math.max(0.6, Math.min(headDepth, torsoDepth));
      this.occCamX = camX;
      this.occCamY = camY;
      this.occCamZ = camZ;
      this.occHeadX = headX;
      this.occHeadY = headY;
      this.occHeadZ = headZ;
      this.occTorsoX = torsoX;
      this.occTorsoY = torsoY;
      this.occTorsoZ = torsoZ;
      this.occPlayerPlaneDepth = playerPlaneDepth;

      if (centerDist > 0.45) {
        _occluderCandidates.length = 0;

        if (this.currentMode === 'sanctuary') {
          const zx = ZONE_LOCATIONS.sanctuary.x;
          const zz = ZONE_LOCATIONS.sanctuary.z;

          // 1. Procedural Exponential Fruit Trees: trigger ONLY if blocking Capybara corridor or right in front of lens.
          //    Side trees stay 100% solid unless their actual mesh enters the sightline/near-lens rays.
          for (let i = 0; i < this.sanctuaryTrees.length; i++) {
            const tr = this.sanctuaryTrees[i];
            const wx = zx + tr.x;
            const wz = zz + tr.z;
            const cr = tr.crownRadius;
            const th = tr.trunkHeight;
            const horizProj = (wx - camX) * horizDirX + (wz - camZ) * horizDirZ;
            const inFrontOfPlayer = horizLen > 0.5 && horizProj < horizLen - 0.25;
            if (!inFrontOfPlayer || horizProj <= -cr * 0.85) continue;

            const trunkCheckRadius = Math.max(0.28, tr.trunkRadius * 1.05);
            const blocksTrunkOrLens =
              this.isRightInFrontOfLens(wx, th * 0.65, wz, Math.max(0.75, cr * 0.58)) ||
              this.blocksPlayerCorridor(wx, th * 0.34, wz, trunkCheckRadius) ||
              this.blocksPlayerCorridor(wx, th * 0.68, wz, trunkCheckRadius * 0.92);

            if (blocksTrunkOrLens) {
              this.markObjectHierarchyOccluded(tr.rootGroup);
            } else {
              const candRadius = cr + 0.9;
              if (
                distSqPointToSegment2D(wx, wz, camX, camZ, headX, headZ) <=
                candRadius * candRadius
              ) {
                tr.rootGroup.userData.__isSanctuaryTree = true;
                _occluderCandidates.push(tr.rootGroup);
              }
            }
          }

          // 2. Home Pool Wooden Tap Post ONLY (rim stones & water surface have ignoreCameraFade = true)
          if (this.homePool) {
            const postWx =
              zx + this.homePool.centerX - this.homePool.basinRadius + 0.72;
            const postWz = zz + this.homePool.centerZ;
            const postProj =
              (postWx - camX) * horizDirX + (postWz - camZ) * horizDirZ;
            if (postProj > -0.6 && postProj < horizLen - 0.25) {
              if (
                this.isRightInFrontOfLens(postWx, 1.45, postWz, 0.85) ||
                this.blocksPlayerCorridor(postWx, 1.55, postWz, 0.72)
              ) {
                this.markObjectHierarchyOccluded(this.homePool.tapFixtureGroup);
              } else if (
                distSqPointToSegment2D(postWx, postWz, camX, camZ, headX, headZ) <=
                2.56
              ) {
                _occluderCandidates.push(this.homePool.tapFixtureGroup);
              }
            }
          }

          // 3. Tall Sanctuary Buildings ONLY (skip ground-level hot_spring & trampoline_pad!)
          for (let i = 0; i < this.sanctuaryBuildingMeshes.length; i++) {
            const bm = this.sanctuaryBuildingMeshes[i];
            const bType = bm.userData.buildingType as string | undefined;
            if (
              bm.userData?.ignoreCameraFade ||
              bType === 'hot_spring' ||
              bType === 'trampoline_pad'
            ) {
              continue;
            }
            const wx = zx + bm.position.x;
            const wz = zz + bm.position.z;
            const s = bm.scale.x || 1.0;
            const bRadius = 1.9 * s;
            const bHeight = 3.2 * s;
            const horizProj = (wx - camX) * horizDirX + (wz - camZ) * horizDirZ;
            if (horizLen <= 0.5 || horizProj <= -bRadius || horizProj >= horizLen - 0.25) {
              continue;
            }

            const blocks =
              this.isRightInFrontOfLens(wx, bHeight * 0.55, wz, bRadius * 0.85) ||
              this.blocksPlayerCorridor(wx, bHeight * 0.45, wz, bRadius * 0.78) ||
              this.blocksPlayerCorridor(wx, bHeight * 0.85, wz, bRadius * 0.82);

            if (blocks) {
              this.markObjectHierarchyOccluded(bm);
            } else {
              const candR = bRadius + 0.9;
              if (
                distSqPointToSegment2D(wx, wz, camX, camZ, headX, headZ) <=
                candR * candR
              ) {
                _occluderCandidates.push(bm);
              }
            }
          }

          // 4. World Portals: only when blocking sightline or right in front of lens
          for (let i = 0; i < this.sanctuaryPortals.length; i++) {
            const p = this.sanctuaryPortals[i];
            const wx = zx + p.x;
            const wz = zz + p.z;
            const horizProj = (wx - camX) * horizDirX + (wz - camZ) * horizDirZ;
            if (horizProj <= -1.8 || horizProj >= horizLen - 0.25) continue;
            if (
              this.isRightInFrontOfLens(wx, 2.2, wz, 1.65) ||
              this.blocksPlayerCorridor(wx, 2.1, wz, 1.65) ||
              this.blocksPlayerCorridor(wx, 3.6, wz, 1.45)
            ) {
              this.markObjectHierarchyOccluded(p.mesh);
            } else if (
              distSqPointToSegment2D(wx, wz, camX, camZ, headX, headZ) <= 6.25
            ) {
              _occluderCandidates.push(p.mesh);
            }
          }

          // 5. Large Elevated Physics Fruits directly crossing sightline or lens
          for (let i = 0; i < this.physicsFruits.length; i++) {
            const f = this.physicsFruits[i];
            if (!f.active || f.radius < 0.35) continue;
            const wx = zx + f.x;
            const wz = zz + f.z;
            const horizProj = (wx - camX) * horizDirX + (wz - camZ) * horizDirZ;
            if (horizProj <= -f.radius || horizProj >= horizLen - 0.25) continue;
            if (
              (f.radius >= 0.48 || f.y > 0.75) &&
              (this.isRightInFrontOfLens(wx, f.y, wz, f.radius * 0.95) ||
                this.blocksPlayerCorridor(wx, f.y, wz, f.radius * 0.95))
            ) {
              this.markObjectHierarchyOccluded(f.mesh);
            } else {
              const rF = f.radius + 0.65;
              if (
                distSqPointToSegment2D(wx, wz, camX, camZ, headX, headZ) <=
                rF * rF
              ) {
                _occluderCandidates.push(f.mesh);
              }
            }
          }

          // 6. Wandering Sanctuary Capybara Buddies ONLY if directly crossing sightline or lens
          for (let i = 0; i < this.sanctuaryCapys.length; i++) {
            const buddy = this.sanctuaryCapys[i].capy;
            if (!buddy.visible) continue;
            const wx = zx + buddy.position.x;
            const wz = zz + buddy.position.z;
            const horizProj = (wx - camX) * horizDirX + (wz - camZ) * horizDirZ;
            if (horizProj <= -0.8 || horizProj >= horizLen - 0.25) continue;
            if (this.isRightInFrontOfLens(wx, 0.7, wz, 0.75)) {
              this.markObjectHierarchyOccluded(buddy);
            } else if (
              distSqPointToSegment2D(wx, wz, camX, camZ, headX, headZ) <= 1.69
            ) {
              _occluderCandidates.push(buddy);
            }
          }

          // 7. Coiled Trailing Dachshund Segments (idx >= 2): only fade if directly crossing sightline rays
          for (let i = 2; i < this.snakeSegmentCount; i++) {
            const seg = this.dachshundSegments[i];
            if (
              seg &&
              seg.visible &&
              distSqPointToSegment2D(
                zx + seg.position.x,
                zz + seg.position.z,
                camX,
                camZ,
                headX,
                headZ
              ) <= 1.44
            ) {
              _occluderCandidates.push(seg);
            }
          }
        } else if (this.currentMode === 'capytorio') {
          this.capytorioRenderer?.collectOccluderCandidates(
            _occluderCandidates,
            this.getCapytorioCameraMode() === 'chase'
          );
        } else {
          const oz = ZONE_LOCATIONS[this.currentMode];
          for (let i = 0; i < activeGroup.children.length; i++) {
            const child = activeGroup.children[i];
            if (!child.visible || child.userData?.ignoreCameraFade || child.position.y <= -0.15) {
              continue;
            }
            const wx = oz.x + child.position.x;
            const wz = oz.z + child.position.z;
            const horizProj = (wx - camX) * horizDirX + (wz - camZ) * horizDirZ;
            if (horizProj <= -1.2 || horizProj >= horizLen - 0.25) continue;
            if (
              distSqPointToSegment2D(wx, wz, camX, camZ, headX, headZ) <= 7.84
            ) {
              if (!child.userData.__occluderRoot) {
                child.userData.__occluderRoot = child;
              }
              _occluderCandidates.push(child);
            }
          }
        }

        if (_occluderCandidates.length > 0) {
          // Cast 7 focused sightline rays around Capybara + immediate play area AND 5 tight central
          // near-lens rays (<= 2.6m from camera). Off-center side props never trigger.
          const TOTAL_PLAYER_RAYS = 7;
          const NEAR_LENS_RAYS = 5;

          for (let r = 0; r < TOTAL_PLAYER_RAYS + NEAR_LENS_RAYS; r++) {
            let maxRayDist = 0;
            if (r < TOTAL_PLAYER_RAYS) {
              if (r === 6) {
                _rayTargetPos.copy(_heroTorsoWorldPos);
              } else {
                _rayTargetPos.copy(_headWorldPos);
                if (r === 1) {
                  _rayTargetPos.y += 0.36;
                } else if (r === 2) {
                  _rayTargetPos.addScaledVector(_camRight, 0.65);
                } else if (r === 3) {
                  _rayTargetPos.addScaledVector(_camRight, -0.65);
                } else if (r === 4) {
                  _rayTargetPos.y += 0.62;
                } else if (r === 5) {
                  _rayTargetPos.copy(_heroTorsoWorldPos);
                  _rayTargetPos.y += 0.15;
                }
              }
              _rayDir.subVectors(_rayTargetPos, this.camera.position);
              const dist = _rayDir.length();
              if (dist <= 0.45) continue;
              _rayDir.multiplyScalar(1 / dist);
              maxRayDist = Math.max(0.12, dist - 0.3);
            } else {
              const lensIdx = r - TOTAL_PLAYER_RAYS;
              const ndcX = lensIdx === 1 ? -0.22 : lensIdx === 2 ? 0.22 : 0.0;
              const ndcY = lensIdx === 3 ? -0.22 : lensIdx === 4 ? 0.22 : 0.0;
              _occProjectedNdc.set(ndcX, ndcY, 0.5).unproject(this.camera);
              _rayDir.subVectors(_occProjectedNdc, this.camera.position);
              const dLen = _rayDir.length();
              if (dLen <= 0.001) continue;
              _rayDir.multiplyScalar(1 / dLen);
              const forwardDot =
                _rayDir.x * _camForward.x +
                _rayDir.y * _camForward.y +
                _rayDir.z * _camForward.z;
              if (forwardDot <= 0.35) continue;
              const maxAllowedPlayer = (playerPlaneDepth - 0.35) / forwardDot;
              maxRayDist = Math.min(2.6 / forwardDot, Math.max(0.12, maxAllowedPlayer));
              if (maxRayDist <= 0.15) continue;
            }

            _occluderRaycaster.set(this.camera.position, _rayDir);
            _occluderRaycaster.near = 0.05;
            _occluderRaycaster.far = maxRayDist;

            _rayHits.length = 0;
            _occluderRaycaster.intersectObjects(_occluderCandidates, true, _rayHits);

            for (let h = 0; h < _rayHits.length; h++) {
              const hitObj = _rayHits[h].object as THREE.Mesh;
              if (!hitObj || !hitObj.isMesh || !hitObj.visible) continue;
              if (hitObj.userData?.ignoreCameraFade) continue;
              if (this.isDescendantOf(hitObj, this.heroCapy)) continue;
              const resolvedRoot = this.resolveOccluderRoot(hitObj);
              if (resolvedRoot.userData?.__isDachshundSegment && r > 1 && r < TOTAL_PLAYER_RAYS) {
                continue;
              }
              this.markObjectHierarchyOccluded(resolvedRoot);
            }
          }
        }
      }
    }

    const fadeOutRate = Math.min(1, dt * 14);
    const restoreRate = Math.min(1, dt * 10);

    for (let i = 0; i < this.currentFrameOccluderList.length; i++) {
      const mesh = this.currentFrameOccluderList[i];
      if (!mesh.userData.__inOccluderList) {
        mesh.userData.__inOccluderList = true;
        this.fadedOccluderMeshes.push(mesh);
      }
      this.setMeshOccluderBlend(mesh, 1.0, fadeOutRate);
    }

    for (let i = this.fadedOccluderMeshes.length - 1; i >= 0; i--) {
      const mesh = this.fadedOccluderMeshes[i];
      if (this.currentFrameOccluders.has(mesh)) continue;
      const restored = this.setMeshOccluderBlend(mesh, 0.0, restoreRate);
      if (restored) {
        mesh.userData.__inOccluderList = false;
        this.fadedOccluderMeshes.splice(i, 1);
      }
    }

    this.occludedObjectsFadedCount = this.currentFrameOccludedEntities.size;
  }

  // ============================================================================
  // PER-FRAME GAME LOOP (SHARED WORLD + 60 FPS LOD GOVERNOR + ATMOSPHERE/WEATHER)
  // ============================================================================
  public tick(delta: number, rawFrameDt?: number) {
    if (this.disposed || this.isPausedState) return;
    this.profiler.beginFrame();
    const tickStartMs = performance.now();
    const dt = Number.isFinite(delta) && delta > 0 ? Math.min(delta, 0.1) : 0.016;
    const anatomyWorldFrozen = this.isAnatomyExplorerActive() && this.heroCapyBuilt;
    if (!anatomyWorldFrozen) {
      if (this.portalCooldown > 0) this.portalCooldown -= dt;
      if (this.snakeSelfHitCooldown > 0) this.snakeSelfHitCooldown -= dt;
      if (this.buddyBumpCooldown > 0) this.buddyBumpCooldown -= dt;
      if (this.mouthFullNotifyCooldown > 0) this.mouthFullNotifyCooldown -= dt;
      if (this.sporeLargeCritterKnockbackCd > 0) this.sporeLargeCritterKnockbackCd -= dt;
      if (this.heroDashCooldown > 0) this.heroDashCooldown = Math.max(0, this.heroDashCooldown - dt);
      if (this.heroDashActiveTimer > 0) this.heroDashActiveTimer = Math.max(0, this.heroDashActiveTimer - dt);
      if (tickComboDecay(this.comboState, dt)) {
        if (!this.comboState.active) {
          this.emitTelemetry();
        }
      }
    }

    // Monitor live frame rate to dynamically scale Capybara mesh detail at smooth 60 FPS
    const measuredFps = this.isSoftwareGl
      ? 60
      : 1 / Math.max(0.004, rawFrameDt ?? delta);
    this.ingestFpsSample(measuredFps, dt);

    // Clean simulation pausing: only run the active standalone game's world/weather/water/factory loops
    const activeGame = this.getActiveTopLevelGame();
    const isCapytorioOrbital = this.isCapytorioOrbitalFlightActive();
    const simMask = evaluateActiveSimulationSubsystems(activeGame, isCapytorioOrbital);
    const isPerfMode = this.settings.gpuQualityPreset === 'performance';
    const exposureScale = (this.settings.gpuExposure ?? 1.02) / 1.02;

    if (!anatomyWorldFrozen) {
      if (
        simMask.runForestWeatherAndWater &&
        (this.cosmicStage === 'capy_selection' ||
          this.cosmicStage === 'playing' ||
          this.cosmicStage === 'planet_descent')
      ) {
        this.profiler.startPhase('world_simulation');
        const rippleTex = RealisticWorldEnvironment.getWaterRippleTexture();
        const waveMult = this.proceduralConfig.world.waterWaveSpeed ?? 1.0;
        rippleTex.offset.x = (rippleTex.offset.x + dt * 0.032 * waveMult) % 1;
        rippleTex.offset.y = (rippleTex.offset.y + dt * 0.021 * waveMult) % 1;

        if (!isPerfMode || (this.bgDistrictFrameCounter & 1) === 0) {
          if (this.physicsBridge?.fluidSolver) {
            this.physicsBridge.fluidSolver.writeGpuWakeParams(
              this.heroCapy.position.x,
              this.heroCapy.position.z,
              Math.hypot(this.heroVelocity.x, this.heroVelocity.z),
              this.gpuWakeParamsScratch
            );
            this.gpuEngine?.setGpuWakeParams(
              this.gpuWakeParamsScratch[0],
              this.gpuWakeParamsScratch[1],
              this.gpuWakeParamsScratch[2],
              this.gpuWakeParamsScratch[3]
            );
          }
          const fluidBytes = this.physicsBridge?.fluidSolver.packRippleTextureBytes();
          const rippleDataTex =
            this.sporeRippleTexture ??
            RealisticWorldEnvironment.createWaterRippleDataTexture();
          if (fluidBytes && rippleDataTex.image?.data instanceof Uint8Array) {
            rippleDataTex.image.data.set(fluidBytes);
            rippleDataTex.needsUpdate = true;
          }
        }
        const sporeWaterUniforms = this.sporeWaterMat?.userData?.__waterUniforms as
          | { uWaterTime?: { value: number } }
          | undefined;
        if (sporeWaterUniforms?.uWaterTime) {
          sporeWaterUniforms.uWaterTime.value += dt * waveMult;
        }

        if (this.chronoPad && this.chronoPad.group.visible) {
          const heroNearPad =
            this.currentMode === 'sanctuary' &&
            Math.hypot(
              this.heroLocalPos.x - this.chronoPad.wx,
              this.heroLocalPos.z - this.chronoPad.wz
            ) <=
              this.chronoPad.radius + 0.6;
          this.chronoPad.update(
            dt,
            !this.seamlessZoomActive || heroNearPad,
            parseHexColorString(this.proceduralConfig.player.vesselCherenkovHex, 0x06b6d4)
          );
        }

        this.worldEnv.tickAtmosphereAndWeather(
          dt,
          this.settings.dayNightAutoCycle !== false,
          this.settings.timeOfDayHours ?? 9.5,
          this.settings.weatherMode ?? 'auto',
          this.heroCapy.position.x,
          this.heroCapy.position.z,
          this.scene,
          this.renderer,
          false,
          this.homePool?.lanternLight,
          exposureScale,
          this.proceduralConfig.world.dayCycleSpeed ?? 1.0,
          this.proceduralConfig.graphics.fogDensity ?? 1.0,
          isPerfMode,
          this.camera.position.x,
          this.camera.position.y,
          this.camera.position.z
        );
        if (!isPerfMode) {
          this.worldEnv.tickTrees(this.sanctuaryTrees, dt);
        }
        this.updateBioluminescentNightGlow();
        this.profiler.endPhase('world_simulation');
      } else if (
        activeGame === 'capytorio' &&
        !isCapytorioOrbital &&
        this.cosmicStage === 'playing'
      ) {
        // Standalone Capytorio surface play: clear solar lighting only (no Forest weather, ripples, or woodland trees)
        const capyAtmoDt = this.capytorioSimPaused ? 0 : dt;
        const capyAutoDayNight = !this.capytorioSimPaused && this.settings.dayNightAutoCycle !== false;
        this.profiler.startPhase('world_simulation');
        this.worldEnv.tickAtmosphereAndWeather(
          capyAtmoDt,
          capyAutoDayNight,
          this.settings.timeOfDayHours ?? 9.5,
          'clear',
          this.heroCapy.position.x,
          this.heroCapy.position.z,
          this.scene,
          this.renderer,
          false,
          undefined,
          exposureScale,
          this.proceduralConfig.world.dayCycleSpeed ?? 1.0,
          0,
          true,
          this.camera.position.x,
          this.camera.position.y,
          this.camera.position.z
        );
        this.profiler.endPhase('world_simulation');
      } else if (
        isCapytorioOrbital &&
        this.currentLogScaleMeters >= -0.85 &&
        this.currentLogScaleMeters <= 4.15
      ) {
        // Capytorio orbital liftoff/landing: maintain daylight sky lighting for smooth planet-to-factory blend
        const capyAtmoDt = this.capytorioSimPaused ? 0 : dt;
        const capyAutoDayNight = !this.capytorioSimPaused && this.settings.dayNightAutoCycle !== false;
        this.profiler.startPhase('world_simulation');
        this.worldEnv.tickAtmosphereAndWeather(
          capyAtmoDt,
          capyAutoDayNight,
          this.settings.timeOfDayHours ?? 9.5,
          'clear',
          this.heroCapy.position.x,
          this.heroCapy.position.z,
          this.scene,
          this.renderer,
          false,
          undefined,
          exposureScale,
          this.proceduralConfig.world.dayCycleSpeed ?? 1.0,
          0,
          true,
          this.camera.position.x,
          this.camera.position.y,
          this.camera.position.z
        );
        this.profiler.endPhase('world_simulation');
      }
    }

    // 0. Handle Seamless 65-Orders-of-Magnitude Universe Zoom (+30 Multiverse <-> +0.8 Glade <-> -35 Planck)
    if (this.seamlessZoomActive) {
      this.profiler.startPhase('cosmic_universe');
      this.tickSeamlessUniverse(dt);
      this.profiler.endPhase('cosmic_universe');

      const activeBandId = UNIVERSE_SCALE_BANDS[findNearestScaleBandIndex(this.currentLogScaleMeters)].id;
      this.trackSettledBandForThumbnail(activeBandId, dt);

      const orbBlend = computeOrbitalSurfaceBlend(
        this.currentLogScaleMeters,
        this.isSoftwareGl,
        _orbitalBlendScratch
      );
      this.profiler.startPhase('gpu_shadow_cascade');
      this.gpuEngine.updateLightingAndShadowCascade(
        dt,
        _seamlessFocalPos.x,
        _seamlessFocalPos.y,
        _seamlessFocalPos.z,
        0,
        isCapytorioOrbital && orbBlend.inSurfaceWindow && orbBlend.terrestrialBlend > 0.25,
        this.worldEnv.currentNightFactor,
        this.worldEnv.currentSunDir,
        this.worldEnv.currentMoonDir,
        this.worldEnv.activeShadowCaster,
        this.worldEnv.getDayPhaseLabel(),
        this.worldEnv.timeOfDayHours,
        this.worldEnv.currentIblEnvIntensity
      );
      this.profiler.endPhase('gpu_shadow_cascade');
      this.renderSceneFrame(rawFrameDt, tickStartMs);
      return;
    }

    // 1. Handle Cosmic Stages & Capybara Selection before active gameplay
    if (this.cosmicStage !== 'playing') {
      this.profiler.startPhase('cosmic_universe');
      this.tickCosmicExperience(dt);
      this.profiler.endPhase('cosmic_universe');

      this.profiler.startPhase('gpu_shadow_cascade');
      this.gpuEngine.updateLightingAndShadowCascade(
        dt,
        this.heroCapy.position.x,
        this.heroCapy.position.y,
        this.heroCapy.position.z,
        0,
        this.cosmicStage === 'capy_selection',
        this.worldEnv.currentNightFactor,
        this.worldEnv.currentSunDir,
        this.worldEnv.currentMoonDir,
        this.worldEnv.activeShadowCaster,
        this.worldEnv.getDayPhaseLabel(),
        this.worldEnv.timeOfDayHours,
        this.worldEnv.currentIblEnvIntensity
      );
      this.profiler.endPhase('gpu_shadow_cascade');

      this.profiler.startPhase('sightline_occlusion');
      this.updateHeadLineOfSightTransparency(dt);
      this.profiler.endPhase('sightline_occlusion');

      this.renderSceneFrame(rawFrameDt, tickStartMs);
      return;
    }

    // Fast World Zone Glide when moving between games in the shared 3D world
    if (this.zoneTransition.active) {
      this.syncDachshundVisibility();
      this.zoneTransition.elapsed += dt;
      const t = Math.min(1, this.zoneTransition.elapsed / this.zoneTransition.duration);
      const ease = 1 - Math.pow(1 - t, 3);
      this.heroCapy.position.lerpVectors(
        this.zoneTransition.fromWorldPos,
        this.zoneTransition.toWorldPos,
        ease
      );
      // Slight arc in the air while zipping across the archipelago
      this.heroCapy.position.y += Math.sin(t * Math.PI) * 6.5;
      this.animateCapyLegs(this.heroCapy, dt, 22);

      const distScale = this.settings.cameraDistance || 1.0;
      _camTarget.set(
        this.heroCapy.position.x,
        this.heroCapy.position.y + 8.5 * distScale,
        this.heroCapy.position.z + 12.5 * distScale
      );
      this.camera.position.lerp(_camTarget, 0.35);
      this.camera.lookAt(this.heroCapy.position);

      if (t >= 1) {
        this.zoneTransition.active = false;
        this.syncDachshundVisibility();
        if (this.currentMode === 'sanctuary') {
          this.resetDachshundTrail();
          this.updateDachshundTransforms(0);
        }
        this.snapCameraToCurrentZone();
      }
      this.applySurfaceDrawDistanceAndCulling(true);

      if (this.homePool) {
        _cachedPoolSpec.x = this.homePool.centerX;
        _cachedPoolSpec.z = this.homePool.centerZ;
        _cachedPoolSpec.radius = this.homePool.basinRadius;
      }
      const glideGroundY = sampleContiguousGroundY(
        this.heroCapy.position.x,
        this.heroCapy.position.z,
        this.homePool ? _cachedPoolSpec : null,
        this.physicsBridge?.getSeeSawTiltAngle() ?? 0
      );
      this.profiler.startPhase('gpu_shadow_cascade');
      this.gpuEngine.updateLightingAndShadowCascade(
        dt,
        this.heroCapy.position.x,
        this.heroCapy.position.y,
        this.heroCapy.position.z,
        glideGroundY,
        true,
        this.worldEnv.currentNightFactor,
        this.worldEnv.currentSunDir,
        this.worldEnv.currentMoonDir,
        this.worldEnv.activeShadowCaster,
        this.worldEnv.getDayPhaseLabel(),
        this.worldEnv.timeOfDayHours,
        this.worldEnv.currentIblEnvIntensity
      );
      this.profiler.endPhase('gpu_shadow_cascade');

      this.profiler.startPhase('sightline_occlusion');
      this.updateHeadLineOfSightTransparency(dt);
      this.profiler.endPhase('sightline_occlusion');

      this.renderSceneFrame(rawFrameDt, tickStartMs);
      return;
    }

    // Handle active UFO surface cinematics (touchdown, pilot disembark, boarding, liftoff)
    if (this.cosmicStage === 'playing' && this.isUfoSequenceActive()) {
      const handedOffToOrbit = this.tickUfoSurfaceSequence(dt);
      if (handedOffToOrbit) {
        this.tickSeamlessUniverse(0.016);
      }
      if (this.homePool) {
        _cachedPoolSpec.x = this.homePool.centerX;
        _cachedPoolSpec.z = this.homePool.centerZ;
        _cachedPoolSpec.radius = this.homePool.basinRadius;
      }
      const focusX = this.chronoVessel ? this.chronoVessel.root.position.x : this.heroCapy.position.x;
      const focusY = this.chronoVessel ? this.chronoVessel.root.position.y : this.heroCapy.position.y;
      const focusZ = this.chronoVessel ? this.chronoVessel.root.position.z : this.heroCapy.position.z;
      const padGroundY = sampleContiguousGroundY(
        focusX,
        focusZ,
        this.homePool ? _cachedPoolSpec : null,
        this.physicsBridge?.getSeeSawTiltAngle() ?? 0,
        this.currentMode
      );
      this.profiler.startPhase('gpu_shadow_cascade');
      this.gpuEngine.updateLightingAndShadowCascade(
        dt,
        focusX,
        focusY,
        focusZ,
        padGroundY,
        true,
        this.worldEnv.currentNightFactor,
        this.worldEnv.currentSunDir,
        this.worldEnv.currentMoonDir,
        this.worldEnv.activeShadowCaster,
        this.worldEnv.getDayPhaseLabel(),
        this.worldEnv.timeOfDayHours,
        this.worldEnv.currentIblEnvIntensity,
        this.computeDynamicShadowHalfExtent()
      );
      this.profiler.endPhase('gpu_shadow_cascade');

      this.profiler.startPhase('vfx_particles');
      this.updateAaaCameraFeelAndWorldVfx(dt, padGroundY);
      this.profiler.endPhase('vfx_particles');

      this.renderSceneFrame(rawFrameDt, tickStartMs);
      return;
    }

    // Drive smooth 60 FPS continuous Zoom Out / Zoom In button hold on the surface
    if (this.cosmicStage === 'playing' && this.continuousZoomHoldDir !== 0 && !this.seamlessZoomActive) {
      this.tickContinuousSurfaceZoomHold(dt);
      if (this.seamlessZoomActive) {
        this.tickSeamlessUniverse(0.016);
        this.renderSceneFrame(rawFrameDt, tickStartMs);
        return;
      }
    }

    // Handle active local-air UFO fast-travel flight over the surface map
    if (this.cosmicStage === 'playing' && this.isUfoAirFlightActive()) {
      this.tickUfoAirFlight(dt);
      this.applySurfaceDrawDistanceAndCulling(true);
      const ufoX = this.ufoFlightState.airPosX;
      const ufoY = this.ufoFlightState.airPosY;
      const ufoZ = this.ufoFlightState.airPosZ;
      this.profiler.startPhase('gpu_shadow_cascade');
      this.gpuEngine.updateLightingAndShadowCascade(
        dt,
        ufoX,
        ufoY,
        ufoZ,
        0,
        true,
        this.worldEnv.currentNightFactor,
        this.worldEnv.currentSunDir,
        this.worldEnv.currentMoonDir,
        this.worldEnv.activeShadowCaster,
        this.worldEnv.getDayPhaseLabel(),
        this.worldEnv.timeOfDayHours,
        this.worldEnv.currentIblEnvIntensity,
        this.computeDynamicShadowHalfExtent()
      );
      this.profiler.endPhase('gpu_shadow_cascade');

      this.profiler.startPhase('vfx_particles');
      this.updateAaaCameraFeelAndWorldVfx(dt, 0);
      this.profiler.endPhase('vfx_particles');

      this.renderSceneFrame(rawFrameDt, tickStartMs);
      return;
    }

    // Pause the outside world & freeze player locomotion while zoomed into 3D internal anatomy,
    // keeping internal living physiology (heart, lungs, blood flow, nerve impulses) alive!
    if (this.isAnatomyExplorerActive() && this.heroCapyBuilt) {
      this.tickFrozenAnatomyExplorer(dt);
      this.renderSceneFrame(rawFrameDt, tickStartMs);
      return;
    }

    // Tick ALL 5 minigame ecosystems simultaneously in the unified contiguous world,
    // plus active player physics & seamless overland district handover!
    this.profiler.startPhase('district_gameplay');
    this.tickContiguousUnifiedWorld(dt);
    this.profiler.endPhase('district_gameplay');

    // Update texel-snapped directional solar & lunar shadow cascade across all 5 districts
    if (this.homePool) {
      _cachedPoolSpec.x = this.homePool.centerX;
      _cachedPoolSpec.z = this.homePool.centerZ;
      _cachedPoolSpec.radius = this.homePool.basinRadius;
    }
    const heroGroundY = sampleContiguousGroundY(
      this.heroCapy.position.x,
      this.heroCapy.position.z,
      this.homePool ? _cachedPoolSpec : null,
      this.physicsBridge?.getSeeSawTiltAngle() ?? 0,
      this.currentMode
    );
    this.profiler.startPhase('gpu_shadow_cascade');
    if (this.isViewingCapytorioSpacePlatform() && this.seamlessUniverse) {
      const capyZone = ZONE_LOCATIONS.capytorio;
      const platX = capyZone.x + (this.capytorioController?.getRemoteCamLocalX() ?? 0);
      const platZ = capyZone.z + (this.capytorioController?.getRemoteCamLocalZ() ?? 0);
      this.seamlessUniverse.getSpacePlatformSunDir(_tempVec3);
      this.gpuEngine.updateLightingAndShadowCascade(
        dt,
        platX,
        0,
        platZ,
        0,
        false,
        0.0,
        _tempVec3,
        this.worldEnv.currentMoonDir,
        'sun',
        'Orbit',
        12.0,
        0.58,
        this.computeDynamicShadowHalfExtent()
      );
    } else {
      this.gpuEngine.updateLightingAndShadowCascade(
        dt,
        this.heroCapy.position.x,
        this.heroCapy.position.y,
        this.heroCapy.position.z,
        heroGroundY,
        this.heroCapy.visible,
        this.worldEnv.currentNightFactor,
        this.worldEnv.currentSunDir,
        this.worldEnv.currentMoonDir,
        this.worldEnv.activeShadowCaster,
        this.worldEnv.getDayPhaseLabel(),
        this.worldEnv.timeOfDayHours,
        this.worldEnv.currentIblEnvIntensity,
        this.computeDynamicShadowHalfExtent()
      );
    }
    this.profiler.endPhase('gpu_shadow_cascade');

    // AAA Velocity-Reactive Dynamic FOV, Quadratic Camera Trauma & Zero-Allocation GPU VFX Step
    this.profiler.startPhase('vfx_particles');
    this.updateAaaCameraFeelAndWorldVfx(dt, heroGroundY);
    this.profiler.endPhase('vfx_particles');

    // Ensure nothing ever blocks the camera's sightline to the player's Capybara head!
    this.profiler.startPhase('sightline_occlusion');
    this.updateHeadLineOfSightTransparency(dt);
    this.profiler.endPhase('sightline_occlusion');

    if (this.cosmicStage === 'playing') {
      this.syncDockedVesselPose(
        dt,
        this.currentMode === 'sanctuary' || this.currentMode === 'capytorio'
      );
    }

    this.telemetryTimer += dt;
    const capyAltChanged =
      this.currentMode === 'capytorio' &&
      !this.seamlessZoomActive &&
      Math.abs(Math.max(0, this.camera.position.y) - this.lastPublishedViewAltY) >
        Math.max(0.5, this.lastPublishedViewAltY * 0.02);
    const telemetryInterval =
      capyAltChanged ? 0.08 : this.comboState.active || this.heroDashCooldown > 0 ? 0.11 : 0.25;
    if (this.telemetryTimer >= telemetryInterval) {
      this.telemetryTimer = 0;
      this.profiler.startPhase('telemetry_hud');
      this.emitTelemetry();
      this.profiler.endPhase('telemetry_hud');
    }

    if (this.cosmicStage === 'playing' && this.currentMode === 'sanctuary') {
      this.trackSettledBandForThumbnail('capybara_forest', dt);
    }

    this.renderSceneFrame(rawFrameDt, tickStartMs);
  }

  private renderSceneFrame(rawFrameDt?: number, tickStartMs?: number) {
    if (this.isSoftwareGl && rawFrameDt === undefined) {
      const now = performance.now();
      if (now - this.lastSoftwareRenderMs < 30) {
        this.scene.updateMatrixWorld();
        this.camera.updateMatrixWorld();
        return;
      }
      this.lastSoftwareRenderMs = now;
    } else if (this.isSoftwareGl) {
      this.lastSoftwareRenderMs = performance.now();
    }

    this.applySurfaceDrawDistanceAndCulling(
      this.seamlessZoomActive
        ? this.currentLogScaleMeters <= 2.75
        : this.cosmicStage === 'playing' || this.cosmicStage === 'capy_selection'
    );

    this.profiler.startPhase('scene_graph_matrices');
    this.scene.updateMatrixWorld();
    this.camera.updateMatrixWorld();
    this.profiler.endPhase('scene_graph_matrices');

    // Apply any queued adaptive GPU optimizer change strictly BEFORE render() so canvas
    // pixelRatio/setSize adjustments are immediately redrawn in the same rAF (zero black flash!).
    if (this.pendingAdaptiveGpuConfig) {
      const nextGpuCfg = this.pendingAdaptiveGpuConfig;
      this.pendingAdaptiveGpuConfig = null;
      this.gpuEngine.applyConfig(nextGpuCfg);
    }

    // Matrices were just updated cleanly above; suppress redundant internal
    // scene.updateMatrixWorld() inside WebGPURenderer._renderScene / WebGLRenderer.render.
    const prevSceneMatrixAuto = this.scene.matrixWorldAutoUpdate;
    const prevCamMatrixAuto = this.camera.matrixWorldAutoUpdate;
    this.scene.matrixWorldAutoUpdate = false;
    this.camera.matrixWorldAutoUpdate = false;
    this.profiler.beginGpuRender();
    this.gpuEngine.setCrispOverlayActive(
      Boolean(this.capytorioGroup.visible && this.capytorioRenderer?.hasVisibleAltOverlay())
    );
    try {
      this.gpuEngine.render();
      if (this.pendingThumbnailBandId !== null) {
        const captureBand = this.pendingThumbnailBandId;
        this.pendingThumbnailBandId = null;
        this.captureScaleBandThumbnail(captureBand);
      }
    } finally {
      this.profiler.endGpuRender();
      this.scene.matrixWorldAutoUpdate = prevSceneMatrixAuto;
      this.camera.matrixWorldAutoUpdate = prevCamMatrixAuto;
    }

    const endMs = performance.now();
    const workMs = tickStartMs !== undefined ? endMs - tickStartMs : 4.0;
    const intervalMs = (rawFrameDt ?? 0.01667) * 1000;
    const stageStr = this.seamlessZoomActive
      ? this.seamlessUniverse.getBandById(
          UNIVERSE_SCALE_BANDS[findNearestScaleBandIndex(this.currentLogScaleMeters)].id
        ).title
      : ZONE_LOCATIONS[this.currentMode]?.title || this.currentMode;

    const nowMs = Date.now();
    const effTarget = this.performanceLog.getEffectiveTargetFps();
    const budgetMs = 1000 / effTarget;
    const nextLodTier = Math.max(0, this.currentCapyLodTier - 1);
    const activeOptLabel =
      this.performanceLog.disabledFeatures.length > 0
        ? this.performanceLog.disabledFeatures[this.performanceLog.disabledFeatures.length - 1]
        : 'GPU Auto-Opt';
    const mitigation =
      this.performanceLog.lock60FpsEnabled && this.currentCapyLodTier > 0
        ? (LOD_REASON_LABELS[nextLodTier] ?? 'LOD->T0')
        : this.performanceLog.lock60FpsEnabled
          ? activeOptLabel
          : 'Monitoring Only';

    this.profiler.startPhase('telemetry_hud');
    if (this.currentMode === 'capytorio' && this.capytorioUniverse && this.capytorioEngine) {
      const upsTel = this.capytorioUniverse.getUpsTelemetry();
      const effStats = this.capytorioEngine.getSimulationEfficiencyStats();
      this.performanceLog.setSimulationUpsTelemetry(
        true,
        this.capytorioSimPaused ? 0 : upsTel.liveUps,
        this.capytorioSimPaused ? 0 : upsTel.avgUps,
        upsTel.targetUps,
        this.capytorioSimPaused ? 0 : upsTel.avgTickMs,
        this.capytorioSimPaused ? false : upsTel.budgetThrottled,
        effStats.sleepingPct,
        this.capytorioSimPaused ? 0 : effStats.awakeBeltLines,
        this.capytorioUniverse.getOffThreadBackgroundSurfaceCount()
      );
    } else {
      this.performanceLog.setSimulationUpsTelemetry(false, 60, 60, 60, 0, false, 0, 0, 0);
    }
    const currentProgramCount = this.renderer.info.programs?.length ?? 0;
    const compiledNewShadersThisFrame = currentProgramCount > this.lastKnownProgramCount;
    if (compiledNewShadersThisFrame) {
      this.lastKnownProgramCount = currentProgramCount;
      // One-time WebGL2 shader compilation is not a steady-state GPU fill-rate bottleneck;
      // suppress governor escalation for a full cooldown window so transient shader-compile
      // spikes never misclassify as sustained GPU fill-rate bottlenecks.
      this.performanceLog.notifyTransitionWarmup(8);
      this.adaptiveLowPerfStreak = 0;
      this.adaptiveLastStepMs = nowMs;
    }
    this.pendingAlertWorkMs = workMs;
    this.pendingAlertStageStr = stageStr;
    const res = this.performanceLog.recordFrame(
      workMs,
      intervalMs,
      this.isSoftwareGl,
      stageStr,
      nowMs,
      mitigation,
      this.boundBuildAlertDiagnostics
    );

    if (this.settings.lock60FpsGovernor !== false && !compiledNewShadersThisFrame) {
      // GPU feature tiers (SSAO/Bloom/Scale/Shadows/AA) only help when the GPU is the bottleneck.
      const profilerOn = this.profiler.isEnabled();
      const gpuTimerMs =
        profilerOn && this.profiler.isGpuTimerAvailable()
          ? this.profiler.getAvgGpuExecutionMs()
          : 0;
      const avgWorkMs = this.performanceLog.getAvgWorkMs();
      const avgFrameMs = this.performanceLog.getAvgFrameMs();
      const avgCpuMs = profilerOn ? this.profiler.getAvgTotalCpuMs() : 0;
      const avgGpuSubmitMs =
        profilerOn && !this.profiler.isGpuTimerAvailable()
          ? this.profiler.getAvgPhaseMs('gpu_render_submit')
          : 0;
      const governorBottleneck = classifyGovernorBottleneck(
        budgetMs,
        avgWorkMs,
        gpuTimerMs,
        avgCpuMs,
        avgFrameMs,
        avgGpuSubmitMs
      );
      const gpuBound = governorBottleneck === 'gpu';
      const promotedUnderLoad =
        this.adaptiveMitigationLevel < 0 &&
        (res.shouldReduceLoad || avgWorkMs > 14.5 || avgFrameMs > budgetMs * 1.06);

      if (res.shouldReduceLoad || promotedUnderLoad) {
        this.adaptivePromotionAccumSec = 0;
        if (
          governorBottleneck === 'cpu_gpu_headroom' &&
          this.adaptiveMitigationLevel > 1 &&
          !this.isSoftwareGl
        ) {
          // CPU-bound with clear GPU headroom: unwind GPU feature tiers (keep the CPU-helpful LOD cap tier).
          this.adaptiveRecoveryAccumSec += intervalMs / 1000;
          if (this.adaptiveRecoveryAccumSec >= 10.0 && nowMs - this.adaptiveLastStepMs >= 10000) {
            this.stepAdaptiveMitigationDown(nowMs);
          }
        } else {
          this.adaptiveRecoveryAccumSec = 0;
        }
        if (
          !this.isSoftwareGl &&
          this.adaptiveMitigationLevel >= 0 &&
          this.settings.autoCapyLod !== false &&
          this.currentCapyLodTier > 0
        ) {
          this.applyGlobalCapyLodTier((this.currentCapyLodTier - 1) as CapyLodTier);
        }
        const cooldownMs = this.adaptiveMitigationLevel < 0 ? 1500 : 2600;
        if (!this.isSoftwareGl && nowMs - this.adaptiveLastStepMs >= cooldownMs) {
          // Only accumulate escalation streak when the next tier can actually help:
          // CPU-bound frames may reach Tier 1 (LOD cap), and promoted tiers (< 0) always step back cleanly.
          if (this.adaptiveMitigationLevel < 0 || gpuBound || this.adaptiveMitigationLevel < 1) {
            this.adaptiveLowPerfStreak++;
          } else {
            this.adaptiveLowPerfStreak = 0;
          }
          const requiredStreak = this.adaptiveMitigationLevel < 0 ? 2 : 3;
          if (this.adaptiveLowPerfStreak >= requiredStreak) {
            this.adaptiveLowPerfStreak = 0;
            const prevTier = this.adaptiveMitigationLevel;
            const baseCfg = this.buildGpuConfigFromSettings(this.settings);
            const allowShadowPromotion = this.canPromoteShadowsOnHardware();
            const nextLevel = findNextEffectiveMitigationLevel(
              this.adaptiveMitigationLevel,
              baseCfg,
              this.settings.autoCapyLod !== false,
              this.settings.manualCapyLodTier ?? 3,
              true,
              allowShadowPromotion
            );
            // Stepping back from promoted tiers (< 0 -> <= 0) always allowed; positive GPU degradation (>=2) needs GPU bottleneck.
            if (
              nextLevel > this.adaptiveMitigationLevel &&
              (nextLevel <= 0 || gpuBound || nextLevel <= 1)
            ) {
              // Once-per-session hysteresis lock so Level -3 soft shadows never oscillate
              if (prevTier <= -3 && nextLevel > -3) {
                this.adaptiveShadowPromotionLockedOut = true;
              }
              this.adaptiveMitigationLevel = nextLevel;
              this.adaptiveLastStepMs = nowMs;
              const effCfg = this.buildEffectiveGpuConfig(this.settings, nextLevel);
              // Queue for start of next rAF before render() so setSize/setPixelRatio never flashes black
              this.pendingAdaptiveGpuConfig = effCfg;
              if (
                this.settings.autoCapyLod !== false &&
                this.currentCapyLodTier > this.adaptiveMitigationResult.maxCapyLodTier
              ) {
                this.applyGlobalCapyLodTier(this.adaptiveMitigationResult.maxCapyLodTier);
              }
              this.performanceLog.activeGovernorTier = nextLevel;
              this.performanceLog.disabledFeatures = this.adaptiveMitigationResult.disabledFeatures.slice();
              this.performanceLog.promotedFeatures = (this.adaptiveMitigationResult.promotedFeatures ?? []).slice();
              this.performanceLog.notifyTransitionWarmup(2);
              this.profiler.recordAction(
                nextLevel < 0
                  ? `Auto GPU Opt +${Math.abs(nextLevel)}`
                  : `Auto GPU Opt Tier ${nextLevel}`,
                0,
                nextLevel < 0
                  ? this.performanceLog.promotedFeatures.join(', ')
                  : this.performanceLog.disabledFeatures.join(', ')
              );
            }
          }
        }
      } else {
        this.adaptiveLowPerfStreak = 0;
        if (this.adaptiveMitigationLevel > 0 && !this.isSoftwareGl) {
          this.adaptivePromotionAccumSec = 0;
          this.adaptiveRecoveryAccumSec += intervalMs / 1000;
          if (
            this.adaptiveRecoveryAccumSec >= 10.0 &&
            nowMs - this.adaptiveLastStepMs >= 10000 &&
            this.performanceLog.getAvgFrameMs() <= budgetMs * 0.85
          ) {
            this.stepAdaptiveMitigationDown(nowMs);
          }
        } else if (this.adaptiveMitigationLevel <= 0 && !this.isSoftwareGl) {
          // Smart Auto-Opt Headroom Promotion (0 -> -1 -> -2 -> -3) when vsync frame delivery is
          // steady and actual JS+GL work time (and GPU timer when available) has clear headroom.
          const p95FrameMs = this.performanceLog.getP95FrameMs();
          const p95WorkMs = this.performanceLog.getP95WorkMs();
          const curLevel = this.adaptiveMitigationLevel;
          const allowShadowPromotion = this.canPromoteShadowsOnHardware();
          const minTargetLevel = allowShadowPromotion ? -3 : -2;
          if (curLevel > minTargetLevel) {
            const avgThresh = curLevel === 0 ? 11.0 : curLevel === -1 ? 10.5 : 9.5;
            const p95Thresh = curLevel === -2 ? 12.0 : 13.0;
            const holdSec = curLevel === -2 ? 6.0 : 4.0;
            const steadyFrameDelivery =
              avgFrameMs <= budgetMs * 1.05 && p95FrameMs <= budgetMs * 1.15;
            const hasWorkAndGpuHeadroom =
              avgWorkMs < avgThresh &&
              p95WorkMs < p95Thresh &&
              (gpuTimerMs <= 0 || gpuTimerMs < avgThresh);
            if (steadyFrameDelivery && hasWorkAndGpuHeadroom) {
              this.adaptivePromotionAccumSec += intervalMs / 1000;
              if (
                this.adaptivePromotionAccumSec >= holdSec &&
                nowMs - this.adaptiveLastStepMs >= holdSec * 1000
              ) {
                this.adaptivePromotionAccumSec = 0;
                const baseCfg = this.buildGpuConfigFromSettings(this.settings);
                const nextPromo = findNextEffectivePromotionLevel(
                  curLevel,
                  baseCfg,
                  this.settings.autoCapyLod !== false,
                  this.settings.manualCapyLodTier ?? 3,
                  allowShadowPromotion
                );
                if (nextPromo < curLevel) {
                  this.adaptiveMitigationLevel = nextPromo;
                  this.adaptiveLastStepMs = nowMs;
                  const effCfg = this.buildEffectiveGpuConfig(this.settings, nextPromo);
                  this.pendingAdaptiveGpuConfig = effCfg;
                  this.performanceLog.activeGovernorTier = nextPromo;
                  this.performanceLog.disabledFeatures = this.adaptiveMitigationResult.disabledFeatures.slice();
                  this.performanceLog.promotedFeatures = (this.adaptiveMitigationResult.promotedFeatures ?? []).slice();
                  this.performanceLog.notifyTransitionWarmup(2);
                  this.profiler.recordAction(
                    `Auto GPU Opt +${Math.abs(nextPromo)}`,
                    0,
                    this.performanceLog.promotedFeatures.join(', ')
                  );
                }
              }
            } else {
              this.adaptivePromotionAccumSec = 0;
            }
          }
        }
      }
    }
    this.profiler.endPhase('telemetry_hud');

    this.profiler.endFrame();
  }

  /**
   * Modulates bioluminescent mutations (`glow_tail`), Sacred Capy Pagoda (`zen_pagoda`) lanterns,
   * 3D World Portals, Spore Lagoon bio-orbs, and the Sanctuary Art Easel gallery lamp smoothly
   * across Day, Crimson Dusk, and Midnight across all 5 PlayStyle worlds (zero allocations).
   */
  private updateBioluminescentNightGlow() {
    const night = this.worldEnv ? this.worldEnv.currentNightFactor : 0;
    const dusk = this.worldEnv ? this.worldEnv.currentDuskFactor : 0;
    const glowBoost = Math.max(night, dusk * 0.68);
    const pulse =
      0.92 + 0.08 * Math.sin((this.worldEnv?.elapsedSeconds || 0) * 3.1);

    // Powered Nightvision equipment lifts Capytorio nocturnal ambient visibility cleanly
    if (
      this.currentMode === 'capytorio' &&
      this.worldEnv &&
      night > 0.05 &&
      this.capytorioEngine?.isNightVisionActive()
    ) {
      const nvFloor = 0.28 + night * 0.22;
      if (this.worldEnv.ambientLight.intensity < nvFloor) {
        this.worldEnv.ambientLight.intensity = nvFloor;
      }
      if (this.worldEnv.hemiLight.intensity < 0.55) {
        this.worldEnv.hemiLight.intensity = 0.55;
      }
    }

    // 1. Hero Bioluminescent Tail (`glow_tail`) Volumetric Aura + Emissive Plume across all 5 worlds
    const hasGlowTail =
      this.stats.activeMutations.includes('glow_tail') ||
      (this.cosmicStage === 'playing' &&
        Boolean(this.activeHeroSpec?.mutations?.includes('glow_tail')));
    if (this.heroTailAuraMesh) {
      this.heroTailAuraMesh.visible = hasGlowTail;
    }
    if (this.heroTailAuraMat) {
      this.heroTailAuraMat.opacity = hasGlowTail
        ? (0.08 + glowBoost * 0.42) * pulse
        : 0;
    }

    const mutGroup = this.heroCapy?.userData?.mutationGroup as THREE.Group | undefined;
    if (mutGroup?.children) {
      for (let i = 0; i < mutGroup.children.length; i++) {
        const child = mutGroup.children[i] as THREE.Mesh;
        if (child.userData?.isBioluminescentTail && child.isMesh) {
          const mat = child.material as THREE.MeshStandardMaterial;
          if (mat && mat.emissive !== undefined) {
            mat.emissiveIntensity = (0.72 + glowBoost * 2.35) * pulse;
          }
        }
      }
    }

    // 2. Sacred Capy Pagoda (`zen_pagoda`) Shoji Windows, Lanterns & Courtyard Halo
    for (let i = 0; i < this.sanctuaryBuildingMeshes.length; i++) {
      const bm = this.sanctuaryBuildingMeshes[i];
      if (bm.userData?.buildingType === 'zen_pagoda') {
        const pGlow = bm.userData.pagodaGlowMat as
          | THREE.MeshBasicMaterial
          | undefined;
        const pMat = bm.userData.pagodaLanternMat as
          | THREE.MeshStandardMaterial
          | undefined;
        if (pGlow) {
          pGlow.opacity = (0.01 + glowBoost * 0.34) * pulse;
        }
        if (pMat) {
          pMat.emissiveIntensity = (0.1 + glowBoost * 2.15) * pulse;
        }
      }
    }

    // 3. 3D World Portals (Vortex + Capital Beacons + Stone Frame)
    for (let i = 0; i < this.sanctuaryPortals.length; i++) {
      const pm = this.sanctuaryPortals[i].mesh;
      const beaconMat = pm.userData?.beaconMat as
        | THREE.MeshStandardMaterial
        | undefined;
      const frameMat = pm.userData?.frameMat as
        | THREE.MeshStandardMaterial
        | undefined;
      if (beaconMat) {
        beaconMat.emissiveIntensity = (0.28 + glowBoost * 1.95) * pulse;
      }
      if (frameMat) {
        frameMat.emissiveIntensity = 0.08 + glowBoost * 0.85;
      }
    }

    // 3b. Grand Promenade Causeway Lantern Bollards (4 Overland Bridges)
    if (this.causewayLanternMat) {
      this.causewayLanternMat.emissiveIntensity = (0.1 + glowBoost * 2.15) * pulse;
    }

    // 4. Spore Lagoon Bio-Orbs (O(1) shared-material intensity modulation)
    if (this.sporeOrbPlanktonMat) {
      this.sporeOrbPlanktonMat.emissiveIntensity = 0.42 + glowBoost * 1.45;
    }
    if (this.sporeOrbDnaMat) {
      this.sporeOrbDnaMat.emissiveIntensity = 0.65 + glowBoost * 1.45;
    }
  }

  private tickCosmicExperience(dt: number) {
    if (!this.cosmicBuilder) {
      void this.ensureCosmicBuilderLoaded();
      return;
    }
    const shouldAdvance = this.cosmicBuilder.tick(dt, this.cosmicStage, this.camera);
    if (shouldAdvance && this.cosmicStage === 'big_bang') {
      this.setCosmicStage('universe_flight');
      return;
    }

    if (this.cosmicStage === 'big_bang') {
      // Free 3D orbital camera during the Big Bang explosion & N-Body/Fluid galaxy formation
      const nowMs = performance.now();
      const idleDrift =
        !this.mouselookLocked && nowMs - this.mouselookLastActiveTimeMs > 3200 ? 0.14 : 0;
      this.cosmicOrbitYaw += (idleDrift - this.moveInput.x * 1.45) * dt;
      this.cosmicOrbitPitch = THREE.MathUtils.clamp(
        this.cosmicOrbitPitch + this.moveInput.z * 0.95 * dt,
        -0.75,
        1.2
      );

      const isFollowingStar = this.cosmicBuilder.isCameraFollowingTrackedStar();
      const baseDist = isFollowingStar ? 68 : 138;
      const radius = Math.max(14, baseDist * this.cosmicZoomMultiplier);
      if (isFollowingStar) {
        this.cosmicBuilder.getTrackedStarWorldPosition(_lookTarget);
      } else {
        _lookTarget.set(0, 0, 0);
      }
      this.cosmicCamLook.lerp(_lookTarget, 1 - Math.exp(-6.5 * dt));

      _camTarget.set(
        this.cosmicCamLook.x +
          Math.sin(this.cosmicOrbitYaw) * Math.cos(this.cosmicOrbitPitch) * radius,
        this.cosmicCamLook.y + Math.sin(this.cosmicOrbitPitch) * radius,
        this.cosmicCamLook.z +
          Math.cos(this.cosmicOrbitYaw) * Math.cos(this.cosmicOrbitPitch) * radius
      );
      this.camera.position.lerp(_camTarget, 1 - Math.exp(-5.5 * dt));
      this.camera.lookAt(this.cosmicCamLook);
      const coalFrac = this.cosmicBuilder.getCosmicSimTelemetry().coalescencePercent / 100;
      const liveBangLog = THREE.MathUtils.lerp(27.6, 23.4, coalFrac);
      this.currentLogScaleMeters = liveBangLog;
      this.targetLogScaleMeters = liveBangLog;
      this.seamlessTelemetryAccum += dt;
      if (this.seamlessTelemetryAccum >= 0.25) {
        this.seamlessTelemetryAccum = 0;
        this.callbacks.onUniverseScaleChange?.(this.getUniverseScaleTelemetry());
      }
      this.cosmicUiTelemetryAccum += dt;
      if (this.cosmicUiTelemetryAccum >= 0.085) {
        this.cosmicUiTelemetryAccum = 0;
        this.emitCosmicState();
      }
      return;
    }

    if (
      this.cosmicStage === 'universe_flight' ||
      this.cosmicStage === 'galaxy_view' ||
      this.cosmicStage === 'star_system_view' ||
      this.cosmicStage === 'planet_orbit'
    ) {
      // Free 3D flight / orbital steering with touch drag or WASD
      this.cosmicOrbitYaw -= this.moveInput.x * 1.45 * dt;
      this.cosmicOrbitPitch = THREE.MathUtils.clamp(
        this.cosmicOrbitPitch + this.moveInput.z * 0.95 * dt,
        -0.55,
        1.15
      );

      const isFollowingStar =
        this.cosmicStage === 'universe_flight' &&
        this.cosmicBuilder.isCameraFollowingTrackedStar();

      let baseRadius = isFollowingStar ? 64 : 155;
      if (this.cosmicStage === 'galaxy_view') baseRadius = 68;
      else if (this.cosmicStage === 'star_system_view') baseRadius = 82;
      else if (this.cosmicStage === 'planet_orbit') baseRadius = 28;
      const radius = Math.max(10, baseRadius * this.cosmicZoomMultiplier);

      if (isFollowingStar) {
        this.cosmicBuilder.getTrackedStarWorldPosition(_lookTarget);
      } else {
        _lookTarget.set(0, 0, 0);
      }
      this.cosmicCamLook.lerp(_lookTarget, 1 - Math.exp(-6.0 * dt));

      _camTarget.set(
        this.cosmicCamLook.x +
          Math.sin(this.cosmicOrbitYaw) * Math.cos(this.cosmicOrbitPitch) * radius,
        this.cosmicCamLook.y + Math.sin(this.cosmicOrbitPitch) * radius,
        this.cosmicCamLook.z +
          Math.cos(this.cosmicOrbitYaw) * Math.cos(this.cosmicOrbitPitch) * radius
      );
      this.camera.position.lerp(_camTarget, 1 - Math.exp(-6.0 * dt));
      this.camera.lookAt(this.cosmicCamLook);
      this.cosmicUiTelemetryAccum += dt;
      if (this.cosmicUiTelemetryAccum >= 0.085) {
        this.cosmicUiTelemetryAccum = 0;
        if (this.cosmicStage === 'universe_flight') {
          this.emitCosmicState();
        } else if (this.cosmicStage === 'star_system_view') {
          this.callbacks.onOrbitTelemetryChange?.(this.getOrbitTelemetry());
        }
      }
      return;
    }

    if (this.cosmicStage === 'planet_descent') {
      this.cosmicDescentElapsed += dt;
      const descentDuration = this.isSoftwareGl ? 0.65 : 1.55;
      const t = Math.min(1.0, this.cosmicDescentElapsed / descentDuration);
      const ease = smoothstep01(0.0, 1.0, t);

      if (t >= 0.40 && !this.storySurfaceRevealed) {
        this.storySurfaceRevealed = true;
        const isCapytorioStory = this.currentMode === 'capytorio';
        this.worldBaseGroup.visible = true;
        this.worldBaseGroup.matrixWorldAutoUpdate = true;
        this.sanctuaryGroup.visible = !isCapytorioStory;
        this.sanctuaryGroup.matrixWorldAutoUpdate = !isCapytorioStory;
        this.sporeGroup.visible = !isCapytorioStory;
        this.sporeGroup.matrixWorldAutoUpdate = !isCapytorioStory;
        this.capytorioGroup.visible = isCapytorioStory;
        this.capytorioGroup.matrixWorldAutoUpdate = isCapytorioStory;
        this.runnerGroup.visible = !isCapytorioStory;
        this.runnerGroup.matrixWorldAutoUpdate = !isCapytorioStory;
        this.fallGuysGroup.visible = !isCapytorioStory;
        this.fallGuysGroup.matrixWorldAutoUpdate = !isCapytorioStory;
        this.selectableCapyGroup.visible = !isCapytorioStory;
        this.selectableCapyGroup.matrixWorldAutoUpdate = !isCapytorioStory;
        this.applySurfaceDrawDistanceAndCulling(true);
      }

      if (this.cosmicBuilder) {
        const showOrbitalGlobe = t < 0.72;
        this.cosmicBuilder.rootGroup.visible = showOrbitalGlobe;
        this.cosmicBuilder.rootGroup.matrixWorldAutoUpdate = showOrbitalGlobe;
      }

      const skyAlpha = smoothstep01(0.40, 0.92, t);
      this.setSkyDomeAlpha(skyAlpha);

      const surfaceLightBlend = smoothstep01(0.40, 0.96, t);
      if (this.worldEnv) {
        if (surfaceLightBlend <= 0.01) {
          this.worldEnv.ambientLight.intensity = 0.08;
          this.worldEnv.hemiLight.intensity = 0.24;
          this.worldEnv.sunLight.intensity = 1.55;
          this.worldEnv.moonLight.intensity = 0.0;
        } else {
          this.worldEnv.ambientLight.intensity = THREE.MathUtils.lerp(
            0.08,
            this.worldEnv.lastAmbientIntensity,
            surfaceLightBlend
          );
          this.worldEnv.hemiLight.intensity = THREE.MathUtils.lerp(
            0.24,
            this.worldEnv.lastHemiIntensity,
            surfaceLightBlend
          );
          this.worldEnv.sunLight.intensity = THREE.MathUtils.lerp(
            1.55,
            this.worldEnv.lastSunIntensity,
            surfaceLightBlend
          );
          this.worldEnv.moonLight.intensity = THREE.MathUtils.lerp(
            0.0,
            this.worldEnv.lastMoonIntensity,
            surfaceLightBlend
          );
          this.renderer.toneMappingExposure = THREE.MathUtils.lerp(
            this.settings.gpuExposure ?? 1.02,
            this.worldEnv.lastExposure,
            surfaceLightBlend
          );
        }
      }

      // Smoothly sweep camera along curved atmospheric plunge from landing beacon to selection meadow
      this.cosmicBuilder.getLandingBeaconWorldPosition(this.selectedLandingIndex, _tempVec3);
      const beaconApproachWeight = Math.sin(Math.min(1, t / 0.65) * Math.PI);
      const handoff = smoothstep01(0.28, 1.0, t);
      _camTarget
        .copy(_storyDescentStartCam)
        .lerp(_tempVec3.multiplyScalar(1.35), beaconApproachWeight * 0.48)
        .lerp(_storySelectionCamPos, handoff);
      this.camera.position.copy(_camTarget);

      _lookTarget.copy(_storyDescentStartLook).lerp(_storySelectionLook, smoothstep01(0.22, 0.95, t));
      this.camera.lookAt(_lookTarget);

      // Blend sky color smoothly from deep space into horizon atmosphere with zero allocations
      _colorHelper.setHex(0x020617);
      _colorHelper2.setHex(this.activeBiome.skyHex);
      _colorHelper.lerp(_colorHelper2, smoothstep01(0.18, 0.92, t));
      if (this.scene.background instanceof THREE.Color) {
        this.scene.background.copy(_colorHelper);
      } else {
        this.scene.background = _colorHelper.clone();
      }

      const liveDescentLog = THREE.MathUtils.lerp(4.9, 0.95, ease);
      this.currentLogScaleMeters = liveDescentLog;
      this.targetLogScaleMeters = liveDescentLog;
      this.cosmicUiTelemetryAccum += dt;
      if (this.cosmicUiTelemetryAccum >= 0.085 || t >= 1.0) {
        this.cosmicUiTelemetryAccum = 0;
        this.callbacks.onUniverseScaleChange?.(this.getUniverseScaleTelemetry());
      }

      if (t >= 1.0) {
        this.setCosmicStage('capy_selection');
      }
      return;
    }

    if (this.cosmicStage === 'capy_selection') {
      // Gently animate the 6 selectable Capybaras in the planetary meadow
      const children = this.selectableCapyGroup.children;
      for (let i = 0; i < children.length; i++) {
        const node = children[i];
        const capy = node.children[0] as CapyMeshGroup | undefined;
        if (capy && capy.userData?.legFL) {
          if (i === this.selectedCapyHeroIndex) {
            this.animateCapyLegs(capy, dt, 10);
            capy.position.y = Math.abs(Math.sin(performance.now() * 0.005)) * 0.28;
          } else {
            this.resetCapyLegs(capy);
            capy.position.y = 0;
          }
        }
      }
    }
  }

  private static isSnakeTelemetryEqual(a: CapySnakeTelemetry | null, b: CapySnakeTelemetry): boolean {
    if (!a) return false;
    if (
      a.bodySegments !== b.bodySegments ||
      a.bestSegments !== b.bestSegments ||
      a.lengthMeters !== b.lengthMeters ||
      a.orangesCollected !== b.orangesCollected ||
      a.fruitsCarried !== b.fruitsCarried ||
      a.mouthMaxRadiusCm !== b.mouthMaxRadiusCm ||
      a.groundRollingFruits !== b.groundRollingFruits ||
      a.pondFruits !== b.pondFruits ||
      a.pondOverflowing !== b.pondOverflowing ||
      a.pondMessPercent !== b.pondMessPercent ||
      a.groundedFeet !== b.groundedFeet ||
      a.totalFeet !== b.totalFeet ||
      a.isWalkingBackward !== b.isWalkingBackward ||
      a.isStuckNoFooting !== b.isStuckNoFooting ||
      a.occludedObjectsFaded !== b.occludedObjectsFaded ||
      a.headOrangeName !== b.headOrangeName ||
      a.headOrangeCss !== b.headOrangeCss ||
      a.headOrangeHex !== b.headOrangeHex ||
      a.timeOfDayHours !== b.timeOfDayHours ||
      a.dayPhaseLabel !== b.dayPhaseLabel ||
      a.weather !== b.weather ||
      a.weatherLabel !== b.weatherLabel ||
      a.fps !== b.fps ||
      a.lodTier !== b.lodTier ||
      a.lodLabel !== b.lodLabel ||
      a.trianglesPerCapy !== b.trianglesPerCapy ||
      a.autoLodEnabled !== b.autoLodEnabled
    ) {
      return false;
    }
    const al = a.capytorioLod;
    const bl = b.capytorioLod;
    if (al === bl) return true;
    if (!al || !bl) return false;
    return (
      al.smoothedFps === bl.smoothedFps &&
      al.effectiveTargetFps === bl.effectiveTargetFps &&
      al.detectedRefreshHz === bl.detectedRefreshHz &&
      al.qualityTier === bl.qualityTier &&
      al.tierLabel === bl.tierLabel &&
      al.viewDistanceScale === bl.viewDistanceScale &&
      al.dynamicFpsScaling === bl.dynamicFpsScaling
    );
  }

  private static isModeTelemetryEqual(a: LiveModeTelemetry | null, b: LiveModeTelemetry): boolean {
    if (!a) return false;
    if (
      a.mode !== b.mode ||
      a.primaryLabel !== b.primaryLabel ||
      a.primaryValue !== b.primaryValue ||
      a.secondaryLabel !== b.secondaryLabel ||
      a.secondaryValue !== b.secondaryValue ||
      a.zoneCoordsLabel !== b.zoneCoordsLabel ||
      a.dashCooldownFrac !== b.dashCooldownFrac ||
      a.canDive !== b.canDive ||
      a.ufoFlightPhase !== b.ufoFlightPhase ||
      a.nearParkedUfo !== b.nearParkedUfo ||
      a.ufoCanLandHere !== b.ufoCanLandHere ||
      a.ufoCanEnterOrbit !== b.ufoCanEnterOrbit ||
      a.ufoFlyingHome !== b.ufoFlyingHome ||
      a.ufoAltitudeMeters !== b.ufoAltitudeMeters ||
      a.viewAltitudeMeters !== b.viewAltitudeMeters ||
      a.anatomyLayerLabel !== b.anatomyLayerLabel ||
      a.anatomyHeartBpm !== b.anatomyHeartBpm ||
      a.pawMaxTempC !== b.pawMaxTempC ||
      a.anatomyExplorerActive !== b.anatomyExplorerActive ||
      a.anatomySelectedSubsystem !== b.anatomySelectedSubsystem
    ) {
      return false;
    }
    const ac = a.arcadeCombo;
    const bc = b.arcadeCombo;
    if (ac === bc) return true;
    if (!ac || !bc) return false;
    return (
      ac.active === bc.active &&
      ac.count === bc.count &&
      ac.multiplier === bc.multiplier &&
      ac.timeRemainingSec === bc.timeRemainingSec &&
      ac.maxWindowSec === bc.maxWindowSec &&
      ac.feverActive === bc.feverActive &&
      ac.lastActionLabel === bc.lastActionLabel
    );
  }

  private emitTelemetry() {
    const zone = ZONE_LOCATIONS[this.currentMode];
    const coords = `(${zone.x}, ${zone.z})`;
    const snake = this.getCapySnakeTelemetry();
    if (!PlayStyleManager.isSnakeTelemetryEqual(this.lastEmittedSnakeTelemetry, snake)) {
      this.lastEmittedSnakeTelemetry = snake;
      this.callbacks.onSnakeTelemetryUpdate?.(snake);
    }

    this.comboTelemetryScratch.active = this.comboState.active;
    this.comboTelemetryScratch.count = this.comboState.count;
    this.comboTelemetryScratch.multiplier = this.comboState.multiplier;
    this.comboTelemetryScratch.timeRemainingSec = +this.comboState.timeRemainingSec.toFixed(2);
    this.comboTelemetryScratch.maxWindowSec = COMBO_WINDOW_SEC;
    this.comboTelemetryScratch.feverActive = this.comboState.feverActive;
    this.comboTelemetryScratch.lastActionLabel = this.comboState.lastActionLabel;

    const arcadeCombo = this.comboState.active ? { ...this.comboTelemetryScratch } : undefined;
    const dashCooldownFrac = +THREE.MathUtils.clamp(this.heroDashCooldown / 1.35, 0, 1).toFixed(2);
    const canDive =
      this.cosmicStage === 'playing' &&
      !this.seamlessZoomActive &&
      !this.isGrounded &&
      !this.isSwimmingInPool &&
      !this.isGroundPounding &&
      this.heroLocalPos.y > 0.25;

    const ufoFlightPhase = this.ufoFlightState.phase;
    const nearParkedUfo = this.nearParkedUfoCached;
    const ufoCanLandHere = this.ufoCanLandHereCached;
    const ufoCanEnterOrbit = this.ufoCanEnterOrbitCached;
    const ufoFlyingHome = this.ufoFlyingHomeActive || this.capytorioWalkHomeActive;
    const ufoAltitudeMeters = this.ufoAltitudeMetersCached;
    const viewAltitudeMeters =
      ufoFlightPhase === 'air_flight'
        ? Math.max(0, ufoAltitudeMeters)
        : Math.max(0, this.camera.position.y);
    this.lastPublishedViewAltY = viewAltitudeMeters;
    const anatomyExplorerActive = this.isAnatomyExplorerActive();
    const anatomySelectedSubsystem = anatomyExplorerActive
      ? this.heroAnatomyCameraState.selectedSubsystem
      : undefined;
    const anatomyLayerLabel =
      !this.seamlessZoomActive && this.heroAnatomyCutaway.active
        ? this.heroAnatomyCutaway.layerLabel
        : undefined;
    const anatomyHeartBpm =
      anatomyLayerLabel || anatomyExplorerActive
        ? Math.round(this.heroSkeletalState.pose.heartBpm)
        : undefined;
    const pawMaxTempC =
      this.currentMode === 'capytorio' && this.heroSkeletalState.events.maxPawTempC >= 110
        ? Math.round(this.heroSkeletalState.events.maxPawTempC)
        : undefined;

    let nextLive: LiveModeTelemetry | null = null;
    if (this.currentMode === 'sanctuary') {
      nextLive = {
        mode: 'sanctuary',
        primaryLabel: 'Dachshund Body',
        primaryValue: `${snake.lengthMeters}m (${snake.bodySegments})`,
        secondaryLabel: 'Head Orange',
        secondaryValue: snake.headOrangeName,
        zoneCoordsLabel: coords,
        arcadeCombo,
        dashCooldownFrac,
        canDive,
        ufoFlightPhase,
        nearParkedUfo,
        ufoCanLandHere,
        ufoCanEnterOrbit,
        ufoFlyingHome,
        ufoAltitudeMeters,
        anatomyLayerLabel,
        anatomyHeartBpm,
        anatomyExplorerActive,
        anatomySelectedSubsystem,
      };
    } else if (this.currentMode === 'spore') {
      nextLive = {
        mode: 'spore',
        primaryLabel: 'Spore Mass',
        primaryValue: `${Math.round(this.sporeMass)} kg`,
        secondaryLabel: 'DNA Harvested',
        secondaryValue: `+${this.sporeDnaEarned}`,
        zoneCoordsLabel: coords,
        arcadeCombo,
        dashCooldownFrac,
        canDive,
        ufoFlightPhase,
        nearParkedUfo,
        ufoCanLandHere,
        ufoCanEnterOrbit,
        ufoFlyingHome,
        ufoAltitudeMeters,
        anatomyLayerLabel,
        anatomyHeartBpm,
        anatomyExplorerActive,
        anatomySelectedSubsystem,
      };
    } else if (this.currentMode === 'capytorio') {
      const snap = this.capytorioEngine?.getUiSnapshot();
      nextLive = {
        mode: 'capytorio',
        primaryLabel: 'Items Produced',
        primaryValue: snap ? `${snap.totalProduced} (${snap.machineCount}m)` : 'Loading…',
        secondaryLabel: 'Power Grid',
        secondaryValue: snap
          ? `${snap.powerSupplyMw.toFixed(1)}/${snap.powerDemandMw.toFixed(1)} MW`
          : '0.0/0.0 MW',
        zoneCoordsLabel: coords,
        arcadeCombo,
        dashCooldownFrac,
        canDive,
        ufoFlightPhase,
        nearParkedUfo,
        ufoCanLandHere,
        ufoCanEnterOrbit,
        ufoFlyingHome,
        ufoAltitudeMeters,
        viewAltitudeMeters,
        anatomyLayerLabel,
        anatomyHeartBpm,
        pawMaxTempC,
        anatomyExplorerActive,
        anatomySelectedSubsystem,
      };
    } else if (this.currentMode === 'runner') {
      nextLive = {
        mode: 'runner',
        primaryLabel: 'Capy Herd',
        primaryValue: `${this.runnerCapyCount} Capys`,
        secondaryLabel: 'Distance',
        secondaryValue: `${Math.round(this.runnerDistance)}m`,
        zoneCoordsLabel: coords,
        arcadeCombo,
        dashCooldownFrac,
        canDive,
        ufoFlightPhase,
        nearParkedUfo,
        ufoCanLandHere,
        ufoCanEnterOrbit,
        ufoFlyingHome,
        ufoAltitudeMeters,
        anatomyLayerLabel,
        anatomyHeartBpm,
        anatomyExplorerActive,
        anatomySelectedSubsystem,
      };
    } else if (this.currentMode === 'fallguys') {
      const pbLabel = this.yuzuBestGhostRun
        ? ` · PB ${(this.yuzuBestGhostRun.durationMs / 1000).toFixed(2)}s`
        : '';
      const runLabel = this.yuzuGhostRunActive
        ? `R${this.fallGuysRound} · ${this.yuzuGhostRunElapsedSec.toFixed(1)}s${pbLabel}`
        : `Round ${this.fallGuysRound}${pbLabel}`;
      nextLive = {
        mode: 'fallguys',
        primaryLabel: 'Crowns Won',
        primaryValue: this.fallGuysCrowns,
        secondaryLabel: this.yuzuBestGhostRun ? 'Run / Ghost PB' : 'Course Round',
        secondaryValue: runLabel,
        zoneCoordsLabel: coords,
        arcadeCombo,
        dashCooldownFrac,
        canDive,
        ufoFlightPhase,
        nearParkedUfo,
        ufoCanLandHere,
        ufoCanEnterOrbit,
        ufoFlyingHome,
        ufoAltitudeMeters,
        anatomyLayerLabel,
        anatomyHeartBpm,
        anatomyExplorerActive,
        anatomySelectedSubsystem,
      };
    }
    if (nextLive && !PlayStyleManager.isModeTelemetryEqual(this.lastEmittedModeTelemetry, nextLive)) {
      this.lastEmittedModeTelemetry = nextLive;
      this.callbacks.onTelemetryUpdate(nextLive);
    }
  }

  private animateCapyLegs(
    capy: CapyMeshGroup,
    dt: number,
    speedFactor: number = 12,
    walkDir: 1 | -1 = 1,
    planarDisp?: number,
    hasWalkIntent: boolean = true,
    isAirborne: boolean = false,
    isSwimming: boolean = false
  ) {
    if (typeof planarDisp === 'number') {
      capy.userData.walkCycle = advanceDisplacementCoupledGaitPhase(
        capy.userData.walkCycle,
        planarDisp,
        dt,
        {
          hasWalkIntent,
          isAirborne,
          isSwimming,
          strideRadius: 0.23,
          fallbackRateRadPerSec: speedFactor * 0.78,
        }
      );
    } else {
      capy.userData.walkCycle += dt * speedFactor;
    }
    const phase = capy.userData.walkCycle;
    const strideScale =
      typeof planarDisp === 'number'
        ? Math.min(1.25, Math.max(0.45, planarDisp > 0.002 ? planarDisp / Math.max(0.004, dt * 7.2) : 0.85))
        : 1.0;

    // Diagonal quadruped trot/walk gait with 2-joint knee/carpus flexion & flat stance planting
    this.animateArticulatedLimb(capy.userData.legFL, phase, walkDir, 0.39, strideScale);
    const frontRoll = this._limbPoseScratch.pelvicRoll;
    this.animateArticulatedLimb(capy.userData.legBR, phase, walkDir, 0.39, strideScale);
    this.animateArticulatedLimb(capy.userData.legFR, phase + Math.PI, walkDir, 0.39, strideScale);
    this.animateArticulatedLimb(capy.userData.legBL, phase + Math.PI, walkDir, 0.39, strideScale);

    capy.rotation.order = 'YXZ';
    capy.rotation.z = frontRoll * 0.75;

    // Subtle ear bob & natural eyelid blink at LOD Tier 2+
    if (capy.userData.lodTier >= 2) {
      const earFlutter = Math.sin(capy.userData.walkCycle * 0.5) * 0.08;
      capy.userData.earL.rotation.z = -0.32 + earFlutter;
      capy.userData.earR.rotation.z = 0.32 - earFlutter;

      capy.userData.blinkTimer -= dt;
      if (capy.userData.blinkTimer <= 0) {
        const blinkScale = capy.userData.blinkTimer > -0.11 ? 1.0 : 0.15;
        capy.userData.eyelidL.scale.y = blinkScale;
        capy.userData.eyelidR.scale.y = blinkScale;
        if (capy.userData.blinkTimer <= -0.12) {
          capy.userData.blinkTimer = 2.4 + Math.random() * 3.0;
          capy.userData.eyelidL.scale.y = 0.15;
          capy.userData.eyelidR.scale.y = 0.15;
        }
      }
    }
  }

  private resetCapyLegs(capy: CapyMeshGroup, dt: number = 0.016) {
    capy.rotation.z = 0;
    this.resetArticulatedLimb(capy.userData.legFL);
    this.resetArticulatedLimb(capy.userData.legFR);
    this.resetArticulatedLimb(capy.userData.legBL);
    this.resetArticulatedLimb(capy.userData.legBR);

    if (capy.userData.lodTier >= 2) {
      capy.userData.blinkTimer -= dt;
      if (capy.userData.blinkTimer <= 0) {
        const blinkScale = capy.userData.blinkTimer > -0.11 ? 1.0 : 0.15;
        capy.userData.eyelidL.scale.y = blinkScale;
        capy.userData.eyelidR.scale.y = blinkScale;
        if (capy.userData.blinkTimer <= -0.12) {
          capy.userData.blinkTimer = 2.6 + Math.random() * 3.2;
          capy.userData.eyelidL.scale.y = 0.15;
          capy.userData.eyelidR.scale.y = 0.15;
        }
      }
    }
  }

  /**
   * Shared movement & camera helper supporting:
   * - Behind-the-Capybara Chase Camera (with forward & true back-led backward walking!)
   * - Fixed World-Angle Camera
   * - Foot-Contact Walking Traction: if `enforceFootTraction` is true and 0 feet touch the ground
   *   (and not swimming in water), walking propulsion is 0 (player gets stuck while feet paddle in air!).
   */
  private applyPlayerMovementAndCamera(
    dt: number,
    speed: number,
    _baseCamHeight: number,
    _baseCamDist: number,
    enforceFootTraction: boolean = false,
    deferBidirectionalSpine: boolean = false
  ): {
    forwardInput: number;
    walkDir: 1 | -1;
    hasWalkIntent: boolean;
    tractionMult: number;
    effectiveSpeed: number;
  } {
    const turnSens = this.settings.turnSensitivity || 1.0;
    const tractionMult =
      enforceFootTraction && this.isStuckNoFooting ? 0.0 : 1.0;

    const hasManualInput =
      Math.abs(this.moveInput.x) > 0.04 || Math.abs(this.moveInput.z) > 0.04;
    if (
      this.forestAutoWalkActive &&
      (this.currentMode === 'capytorio' ||
        hasManualInput ||
        this.ufoFlightState.phase !== 'parked_on_ground' ||
        this.seamlessZoomActive)
    ) {
      this.forestAutoWalkActive = false;
    }

    if (this.forestAutoWalkActive && this.currentMode !== 'capytorio') {
      const dx = this.forestAutoWalkTargetX - this.heroLocalPos.x;
      const dz = this.forestAutoWalkTargetZ - this.heroLocalPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= 0.45) {
        this.forestAutoWalkActive = false;
        this.resetCapyLegs(this.heroCapy, dt);
        _moveIntentScratch.forwardInput = 0;
        _moveIntentScratch.walkDir = 1;
        _moveIntentScratch.hasWalkIntent = false;
        _moveIntentScratch.tractionMult = tractionMult;
        _moveIntentScratch.effectiveSpeed = speed * tractionMult;
        return _moveIntentScratch;
      }
      this.isWalkingBackward = false;
      const targetYaw = Math.atan2(dx, dz);
      const effectiveSpeed = speed * tractionMult;
      if (tractionMult > 0) {
        this.heroYaw = dampShortestAngle(this.heroYaw, targetYaw, 10.0 * turnSens, dt);
        this.heroCapy.rotation.y = this.heroYaw;
      }
      if (deferBidirectionalSpine) {
        _moveIntentScratch.forwardInput = 1;
        _moveIntentScratch.walkDir = 1;
        _moveIntentScratch.hasWalkIntent = true;
        _moveIntentScratch.tractionMult = tractionMult;
        _moveIntentScratch.effectiveSpeed = effectiveSpeed;
        return _moveIntentScratch;
      }
      const stepDist = Math.min(dist, effectiveSpeed * dt);
      if (tractionMult > 0) {
        this.heroLocalPos.x += (dx / dist) * stepDist + this.heroVelocity.x * dt;
        this.heroLocalPos.z += (dz / dist) * stepDist + this.heroVelocity.z * dt;
      }
      this.animateCapyLegs(this.heroCapy, dt, 14, 1);
      _moveIntentScratch.forwardInput = 1;
      _moveIntentScratch.walkDir = 1;
      _moveIntentScratch.hasWalkIntent = true;
      _moveIntentScratch.tractionMult = tractionMult;
      _moveIntentScratch.effectiveSpeed = effectiveSpeed;
      return _moveIntentScratch;
    }

    const useObliqueFactorioMove =
      this.currentMode === 'capytorio' && this.getCapytorioCameraMode() === 'oblique';
    if (this.settings.cameraFollowBehind && !useObliqueFactorioMove) {
      const forwardRaw = -this.moveInput.z;
      const isReversing = forwardRaw < -0.04;
      this.isWalkingBackward = isReversing;
      const walkDir: 1 | -1 = isReversing ? -1 : 1;

      const forwardInput =
        forwardRaw +
        (Math.abs(forwardRaw) < 0.05 && Math.abs(this.moveInput.x) > 0.1 ? 0.25 : 0);

      const hasWalkIntent =
        Math.abs(forwardInput) > 0.04 || Math.abs(this.moveInput.x) > 0.05;

      const dirPace = isReversing ? 0.78 : 1.0;
      const effectiveSpeed = speed * dirPace * tractionMult;

      if (deferBidirectionalSpine) {
        // Sanctuary bidirectional locomotion moves either Hero (forward) or Caboose (backward) as leader
        _moveIntentScratch.forwardInput = forwardInput;
        _moveIntentScratch.walkDir = walkDir;
        _moveIntentScratch.hasWalkIntent = hasWalkIntent;
        _moveIntentScratch.tractionMult = tractionMult;
        _moveIntentScratch.effectiveSpeed = effectiveSpeed;
        return _moveIntentScratch;
      }

      if (Math.abs(this.moveInput.x) > 0.02 && tractionMult > 0) {
        const yawRate = isReversing ? 2.1 : 2.6;
        this.heroYaw -= this.moveInput.x * yawRate * turnSens * dt;
      } else if (
        Math.abs(forwardRaw) > 0.04 &&
        tractionMult > 0 &&
        this.settings.mouselookEnabled !== false &&
        (this.mouselookLocked || performance.now() - this.mouselookLastActiveTimeMs < 2400)
      ) {
        this.heroYaw = dampShortestAngle(this.heroYaw, this.surfaceCamYaw, 9.0 * turnSens, dt);
      }

      const moveVx = Math.sin(this.heroYaw) * forwardInput * effectiveSpeed;
      const moveVz = Math.cos(this.heroYaw) * forwardInput * effectiveSpeed;

      this.heroLocalPos.x += (moveVx + this.heroVelocity.x) * dt;
      this.heroLocalPos.z += (moveVz + this.heroVelocity.z) * dt;
      this.heroCapy.rotation.y = this.heroYaw;

      if (hasWalkIntent) {
        this.animateCapyLegs(this.heroCapy, dt, isReversing ? 12 : 14, walkDir);
      } else {
        this.resetCapyLegs(this.heroCapy, dt);
      }

      _moveIntentScratch.forwardInput = forwardInput;
      _moveIntentScratch.walkDir = walkDir;
      _moveIntentScratch.hasWalkIntent = hasWalkIntent;
      _moveIntentScratch.tractionMult = tractionMult;
      _moveIntentScratch.effectiveSpeed = effectiveSpeed;
      return _moveIntentScratch;
    } else {
      this.isWalkingBackward = false;
      const hasWalkIntent =
        Math.abs(this.moveInput.x) > 0.04 || Math.abs(this.moveInput.z) > 0.04;
      const effectiveSpeed = speed * tractionMult;
      if (deferBidirectionalSpine) {
        _moveIntentScratch.forwardInput = hasWalkIntent ? 1 : 0;
        _moveIntentScratch.walkDir = 1;
        _moveIntentScratch.hasWalkIntent = hasWalkIntent;
        _moveIntentScratch.tractionMult = tractionMult;
        _moveIntentScratch.effectiveSpeed = effectiveSpeed;
        return _moveIntentScratch;
      }
      const moveVx = this.moveInput.x * effectiveSpeed;
      const moveVz = this.moveInput.z * effectiveSpeed;
      this.heroLocalPos.x += (moveVx + this.heroVelocity.x) * dt;
      this.heroLocalPos.z += (moveVz + this.heroVelocity.z) * dt;

      if (hasWalkIntent) {
        if (tractionMult > 0) {
          this.heroYaw = Math.atan2(this.moveInput.x, this.moveInput.z);
          this.heroCapy.rotation.y = this.heroYaw;
        }
        this.animateCapyLegs(this.heroCapy, dt, 14, 1);
      } else {
        this.resetCapyLegs(this.heroCapy, dt);
      }

      _moveIntentScratch.forwardInput = hasWalkIntent ? 1 : 0;
      _moveIntentScratch.walkDir = 1;
      _moveIntentScratch.hasWalkIntent = hasWalkIntent;
      _moveIntentScratch.tractionMult = tractionMult;
      _moveIntentScratch.effectiveSpeed = effectiveSpeed;
      return _moveIntentScratch;
    }
  }

  private updateWorldHeroAndCamera(
    dt: number,
    baseCamHeight: number,
    baseCamDist: number
  ) {
    const zone = ZONE_LOCATIONS[this.currentMode];
    const wx = zone.x + this.heroLocalPos.x;
    const wy = this.heroLocalPos.y;
    const wz = zone.z + this.heroLocalPos.z;

    this.heroCapy.position.set(wx, wy, wz);

    if (this.heroAnatomyCameraState.active && !this.seamlessZoomActive) {
      const pose = stepAnatomyExplorerCamera(
        this.heroAnatomyCameraState,
        dt,
        wx,
        wy,
        wz,
        this.heroYaw,
        this.heroCapy.scale.y || 1.0,
        this.heroAnatomyCamPoseScratch
      );
      this.camera.position.set(pose.camX, pose.camY, pose.camZ);
      _lookTarget.set(pose.lookX, pose.lookY, pose.lookZ);
      this.camera.lookAt(_lookTarget);
      return;
    }

    const distScale = this.settings.cameraDistance || 1.0;

    if (this.currentMode === 'capytorio' && this.getCapytorioCameraMode() === 'oblique') {
      const targetPose = evaluateCapytorioAltitudePose(this.capytorioObliqueZoomDist);
      const remoteViewOn = Boolean(this.capytorioController?.isRemoteViewActive());
      const lerpAlpha = 1 - Math.exp(-10.0 * dt);
      this.capytorioInspectorCamOffsetCurZ = THREE.MathUtils.lerp(
        this.capytorioInspectorCamOffsetCurZ,
        this.capytorioInspectorCamOffsetTargetZ,
        lerpAlpha
      );
      if (Math.abs(this.capytorioInspectorCamOffsetCurZ) < 0.002 && this.capytorioInspectorCamOffsetTargetZ === 0) {
        this.capytorioInspectorCamOffsetCurZ = 0;
      }
      const camWx = remoteViewOn
        ? zone.x + (this.capytorioController?.getRemoteCamLocalX() ?? 0)
        : this.smartDragFollowActive
          ? zone.x + this.smartDragCamAnchorX
          : wx;
      const camWz =
        (remoteViewOn
          ? zone.z + (this.capytorioController?.getRemoteCamLocalZ() ?? 0)
          : this.smartDragFollowActive
            ? zone.z + this.smartDragCamAnchorZ
            : wz) + this.capytorioInspectorCamOffsetCurZ;
      const anatomyFocusBlend = 1.0 - THREE.MathUtils.smoothstep(targetPose.altitudeRadius, 1.4, 6.0);
      const focusY = wy + THREE.MathUtils.lerp(0.15, 0.78, anatomyFocusBlend);
      const pitchSin = Math.max(0.45, Math.sin(this.surfaceCamPitch || targetPose.pitchRad));
      const curCamAlt = Math.max(0.25, (this.camera.position.y - focusY) / pitchSin);

      // Smooth altitude in log-space above 55 m so zooming across 6 orders of magnitude
      // (26 m -> 12,610 km low orbit) and Hold-Home fast dives feel silky-smooth with zero scale lag
      let activePose = targetPose;
      if (targetPose.altitudeRadius > 55 || curCamAlt > 55) {
        const safeCurAlt = Math.max(0.25, curCamAlt);
        const safeTargetAlt = Math.max(0.25, targetPose.altitudeRadius);
        const nextAlt = Math.exp(
          THREE.MathUtils.lerp(Math.log(safeCurAlt), Math.log(safeTargetAlt), lerpAlpha)
        );
        activePose = evaluateCapytorioAltitudePose(nextAlt / CAPYTORIO_OBLIQUE_BASE_RADIUS_M);
        this.camera.position.set(
          THREE.MathUtils.lerp(this.camera.position.x, camWx, lerpAlpha),
          focusY + activePose.dy,
          THREE.MathUtils.lerp(this.camera.position.z, camWz + activePose.dz, lerpAlpha)
        );
      } else {
        _camTarget.set(camWx, focusY + targetPose.dy, camWz + targetPose.dz);
        this.camera.position.lerp(_camTarget, lerpAlpha);
      }
      this.surfaceCamYaw = Math.PI;
      this.surfaceCamPitch = activePose.pitchRad;
      _lookTarget.set(camWx, focusY, camWz);
      this.camera.lookAt(_lookTarget);
      this.syncCapytorioHighAltitudePlanetSurface(dt, camWx, wy, camWz, activePose);
      return;
    }

    const camDist = baseCamDist * distScale;
    const camHeight = baseCamHeight * distScale;
    const rawOrbitRadius = Math.hypot(camDist, Math.max(0.12, camHeight - 0.78));
    const closeAnatomyBlend = 1.0 - THREE.MathUtils.smoothstep(rawOrbitRadius, 1.0, 4.2);
    const lookBaseY = wy + THREE.MathUtils.lerp(1.25, 0.78, closeAnatomyBlend);
    const defaultHeightOffset = THREE.MathUtils.lerp(
      Math.max(0.5, camHeight - 1.25),
      Math.max(0.08, rawOrbitRadius * 0.36),
      closeAnatomyBlend
    );
    const defaultPitch = Math.atan2(defaultHeightOffset, Math.max(0.22, camDist));
    const orbitRadius = Math.max(0.26, Math.hypot(camDist, defaultHeightOffset));

    const nowMs = performance.now();
    const mouselookActive =
      this.settings.mouselookEnabled !== false &&
      (this.mouselookLocked || nowMs - this.mouselookLastActiveTimeMs < 2400);

    if (this.settings.cameraFollowBehind) {
      if (!mouselookActive) {
        this.surfaceCamYaw = dampShortestAngle(this.surfaceCamYaw, this.heroYaw, 6.0, dt);
        this.surfaceCamPitch = THREE.MathUtils.damp(this.surfaceCamPitch, defaultPitch, 4.5, dt);
      }
    } else if (this.settings.mouselookEnabled === false) {
      this.surfaceCamYaw = dampShortestAngle(this.surfaceCamYaw, Math.PI, 6.0, dt);
      this.surfaceCamPitch = THREE.MathUtils.damp(this.surfaceCamPitch, defaultPitch, 4.5, dt);
    }

    const cosPitch = Math.cos(this.surfaceCamPitch);
    const sinPitch = Math.sin(this.surfaceCamPitch);
    const minHoriz = THREE.MathUtils.lerp(2.2, 0.20, closeAnatomyBlend);
    const horizDist = Math.max(minHoriz, cosPitch * orbitRadius);
    const rawCamY = lookBaseY + sinPitch * orbitRadius;
    const minCamY = wy + THREE.MathUtils.lerp(0.55, 0.24, closeAnatomyBlend);
    const clampedCamY = Math.max(minCamY, rawCamY);
    const lookUpLift = Math.max(0, -sinPitch) * 5.2 * (1.0 - closeAnatomyBlend);

    _camTarget.set(
      wx - Math.sin(this.surfaceCamYaw) * horizDist,
      clampedCamY,
      wz - Math.cos(this.surfaceCamYaw) * horizDist
    );
    const camSmooth = mouselookActive ? 18.0 : 8.0;
    this.camera.position.lerp(_camTarget, 1 - Math.exp(-camSmooth * dt));

    const baseLookAhead = this.settings.cameraFollowBehind && !mouselookActive ? 3.5 : 1.8;
    const lookAhead = baseLookAhead * (1.0 - closeAnatomyBlend);
    _lookTarget.set(
      wx + Math.sin(this.surfaceCamYaw) * lookAhead,
      lookBaseY + lookUpLift,
      wz + Math.cos(this.surfaceCamYaw) * lookAhead
    );
    this.camera.lookAt(_lookTarget);
  }

  private ensureHeroAnatomyRigLoaded(): void {
    if (this.heroAnatomyRig || this.heroAnatomyLoading || this.disposed || !this.heroCapyBuilt) {
      return;
    }
    this.heroAnatomyLoading = true;
    import('./CapyAnatomyRig')
      .then(({ CapyAnatomyRig }) => {
        this.heroAnatomyLoading = false;
        if (this.disposed || !this.heroCapyBuilt) return;
        this.heroAnatomyRig = new CapyAnatomyRig(this.heroCapy);
      })
      .catch(() => {
        this.heroAnatomyLoading = false;
      });
  }

  public isAnatomyExplorerActive(): boolean {
    return (
      !this.disposed &&
      !this.seamlessZoomActive &&
      this.cosmicStage === 'playing' &&
      this.heroAnatomyCameraState.active
    );
  }

  public getAnatomySelectedSubsystem(): AnatomySubsystemId {
    return this.heroAnatomyCameraState.selectedSubsystem;
  }

  public focusAnatomySubsystem(
    subsystemId: AnatomySubsystemId,
    preserveSeededPose: boolean = false
  ): boolean {
    if (
      this.disposed ||
      this.seamlessZoomActive ||
      this.cosmicStage !== 'playing' ||
      !this.heroCapyBuilt ||
      this.isUfoSequenceActive() ||
      this.isUfoAirFlightActive()
    ) {
      return false;
    }
    const wasActive = this.heroAnatomyCameraState.active;
    if (!wasActive) {
      this.anatomyPreExplorerCameraDist = this.settings.cameraDistance ?? 1.0;
      this.anatomyPreExplorerCapytorioDist = this.capytorioObliqueZoomDist;
      const seed = this.heroAnatomySeedScratch;
      seed.camX = this.camera.position.x;
      seed.camY = this.camera.position.y;
      seed.camZ = this.camera.position.z;
      seed.heroWx = this.heroCapy.position.x;
      seed.heroWy = this.heroCapy.position.y;
      seed.heroWz = this.heroCapy.position.z;
      seed.heroYaw = this.heroYaw;
      seed.heroScale = this.heroCapy.scale.y || 1.0;
      this.isJumping = false;
      this.moveInput.x = 0;
      this.moveInput.z = 0;
      this.pointerTargetX = null;
      this.capytorioController?.clearCapytorioPointerHover();
      if (this.placementGhost.active) {
        this.cancelBuildingPlacementGhost(true);
      }
    }
    this.ensureHeroAnatomyRigLoaded();
    focusAnatomySubsystem(
      this.heroAnatomyCameraState,
      subsystemId,
      wasActive ? undefined : this.heroAnatomySeedScratch,
      preserveSeededPose,
      this.camera.aspect
    );
    this.callbacks.onAnatomyExplorerStateChange?.(
      true,
      this.heroAnatomyCameraState.selectedSubsystem
    );
    this.emitTelemetry();
    return true;
  }

  /**
   * Auto-engages 3D Anatomy Explorer cleanly when surface zoom-in crosses below
   * `ANATOMY_AUTO_ENGAGE_RADIUS_M` (4.5 m), preserving the player's current viewing angle
   * so the entire Capybara remains comfortably framed while organs become transparent.
   */
  private engageAnatomyExplorerFromZoomIn(nextScaledRadiusM: number): boolean {
    if (this.isAnatomyExplorerActive()) return true;
    const preCapDist = this.capytorioObliqueZoomDist;
    const preCamDist = this.settings.cameraDistance ?? 1.0;
    const entered = this.focusAnatomySubsystem('overview', true);
    if (!entered) return false;
    // Keep pre-crossing gameplay zoom so explicit Exit restores cleanly outside < 4.5 m
    this.anatomyPreExplorerCapytorioDist = preCapDist;
    this.anatomyPreExplorerCameraDist = preCamDist;
    const clampedTarget = THREE.MathUtils.clamp(
      nextScaledRadiusM,
      ANATOMY_CAMERA_MIN_RADIUS_M,
      ANATOMY_AUTO_ENGAGE_RADIUS_M - 0.05
    );
    this.heroAnatomyCameraState.targetRadiusM = clampedTarget;
    return true;
  }

  /**
   * Zero-GC frozen-world anatomy tick: keeps player locomotion and the outside world completely
   * paused while stepping 3D orbit/pan/zoom (+ WASD camera pan) and animating living internal
   * physiology (heart lub-dub, lungs/diaphragm breathing, blood flow, peristalsis, nerve pulses).
   */
  private tickFrozenAnatomyExplorer(dt: number): void {
    const safeDt = Math.min(Math.max(dt, 0), 0.08);
    // Optional WASD / Arrow camera pan in hero-local camera plane — NEVER moves the player!
    if (Math.abs(this.moveInput.x) > 1e-4 || Math.abs(this.moveInput.z) > 1e-4) {
      panAnatomyCameraByMoveInput(
        this.heroAnatomyCameraState,
        this.moveInput.x,
        this.moveInput.z,
        safeDt
      );
    }

    const heroScale = this.heroCapy.scale.y || 1.0;
    const camPose = stepAnatomyExplorerCamera(
      this.heroAnatomyCameraState,
      safeDt,
      this.heroCapy.position.x,
      this.heroCapy.position.y,
      this.heroCapy.position.z,
      this.heroYaw,
      heroScale,
      this.heroAnatomyCamPoseScratch
    );
    this.camera.position.set(camPose.camX, camPose.camY, camPose.camZ);
    this.camera.lookAt(camPose.lookX, camPose.lookY, camPose.lookZ);

    // Suppress trauma and ease FOV cleanly back to base while inspecting internal biology
    if (this.cameraTrauma > 0) {
      this.cameraTrauma = 0;
    }
    const baseFov = this.settings.fov || 58;
    if (Math.abs(this.camera.fov - baseFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, baseFov, 8, safeDt);
      this.camera.updateProjectionMatrix();
    }

    // Keep living internal physiology animated (zero locomotion speed / zero hot-hop displacement)
    const skel = this.heroSkeletalState;
    const pose = skel.pose;
    const bpm = Math.max(82, pose.heartBpm || 96);
    skel.breathPhase = (skel.breathPhase + safeDt * 0.42 * Math.PI * 2) % (Math.PI * 2);
    skel.peristalsisPhase = (skel.peristalsisPhase + safeDt * 1.45) % (Math.PI * 2);
    skel.heartPhase = (skel.heartPhase + safeDt * (bpm / 60)) % 1.0;
    const s1 = Math.exp(-Math.pow((skel.heartPhase - 0.14) / 0.055, 2));
    const s2 = 0.58 * Math.exp(-Math.pow((skel.heartPhase - 0.34) / 0.048, 2));
    pose.breathPhase = skel.breathPhase;
    pose.ribExpansion01 = 0.5 + 0.5 * Math.sin(skel.breathPhase);
    pose.heartBpm = bpm;
    pose.heartPulse01 = Math.min(1, s1 + s2);
    pose.peristalsisPhase = skel.peristalsisPhase;
    this.updateHeroAnatomyCutawayAndRig(safeDt, pose, false);

    // Keep shadow cascade tightened to macro close-up precision during frozen anatomy inspection
    const heroGroundY = sampleContiguousGroundY(
      this.heroCapy.position.x,
      this.heroCapy.position.z,
      this.homePool ? _cachedPoolSpec : null,
      this.physicsBridge?.getSeeSawTiltAngle() ?? 0,
      this.currentMode
    );
    this.gpuEngine.updateLightingAndShadowCascade(
      safeDt,
      this.heroCapy.position.x,
      this.heroCapy.position.y,
      this.heroCapy.position.z,
      heroGroundY,
      this.heroCapy.visible,
      this.worldEnv.currentNightFactor,
      this.worldEnv.currentSunDir,
      this.worldEnv.currentMoonDir,
      this.worldEnv.activeShadowCaster,
      this.worldEnv.getDayPhaseLabel(),
      this.worldEnv.timeOfDayHours,
      this.worldEnv.currentIblEnvIntensity,
      this.computeDynamicShadowHalfExtent()
    );
  }

  public exitAnatomyExplorer(restorePreZoom: boolean = true): void {
    if (!this.heroAnatomyCameraState.active) return;

    const heroScale = Math.max(0.5, this.heroCapy?.scale.y || 1.0);
    const isCapytorioOblique =
      this.currentMode === 'capytorio' && this.getCapytorioCameraMode() === 'oblique';
    const minSafeCapytorioZoom =
      ((ANATOMY_AUTO_ENGAGE_RADIUS_M + 0.75) * heroScale) / CAPYTORIO_OBLIQUE_BASE_RADIUS_M;
    const zoomOutCapytorioFloor =
      ((ANATOMY_CAMERA_MAX_RADIUS_M + 0.75) * heroScale) / CAPYTORIO_OBLIQUE_BASE_RADIUS_M;

    // Sync Forest/Chase camera angles to exiting anatomy angle so handoff never whips
    this.surfaceCamYaw = this.heroYaw + this.heroAnatomyCameraState.yawRad + Math.PI;
    this.surfaceCamPitch = THREE.MathUtils.clamp(
      this.heroAnatomyCameraState.pitchRad,
      -0.38,
      1.18
    );

    if (isCapytorioOblique) {
      if (restorePreZoom) {
        this.capytorioObliqueZoomDist = Math.max(
          minSafeCapytorioZoom,
          this.anatomyPreExplorerCapytorioDist ?? 0.55
        );
      } else {
        this.capytorioObliqueZoomDist = Math.max(
          zoomOutCapytorioFloor,
          Math.min(this.capytorioObliqueZoomDist, zoomOutCapytorioFloor + 0.02)
        );
      }
      // Preserve pre-explorer Forest/Chase cameraDistance (>= 0.45) so Forest Games never inherits a 0.15 Capytorio oblique value
      this.settings.cameraDistance = Math.max(
        0.45,
        this.anatomyPreExplorerCameraDist ?? this.settings.cameraDistance ?? 1.0
      );
    } else {
      const baseRadius = Math.max(8.0, this.getForestAutoEngageBaseRadius(heroScale));
      const safeForestFloor = Math.max(
        0.45,
        Math.min(0.95, ((ANATOMY_AUTO_ENGAGE_RADIUS_M + 0.85) * heroScale) / baseRadius)
      );
      const zoomOutForestFloor = Math.max(
        0.58,
        Math.min(0.95, ((ANATOMY_CAMERA_MAX_RADIUS_M + 0.85) * heroScale) / baseRadius)
      );
      if (restorePreZoom) {
        this.settings.cameraDistance = Math.max(
          safeForestFloor,
          this.anatomyPreExplorerCameraDist ?? 1.0
        );
      } else {
        this.settings.cameraDistance = zoomOutForestFloor;
      }
    }

    this.isJumping = false;
    this.anatomyPreExplorerCameraDist = null;
    this.anatomyPreExplorerCapytorioDist = null;
    exitAnatomyExplorer(this.heroAnatomyCameraState);
    this.callbacks.onAnatomyExplorerStateChange?.(false, 'overview');
    this.emitTelemetry();
  }

  public orbitAnatomyCamera(deltaPxX: number, deltaPxY: number): void {
    if (!this.isAnatomyExplorerActive()) return;
    orbitAnatomyCameraDelta(this.heroAnatomyCameraState, deltaPxX, deltaPxY);
  }

  public panAnatomyCamera(deltaPxX: number, deltaPxY: number): void {
    if (!this.isAnatomyExplorerActive()) return;
    panAnatomyCameraScreenDelta(this.heroAnatomyCameraState, deltaPxX, deltaPxY);
  }

  public zoomAnatomyCamera(delta: number): number {
    if (!this.isAnatomyExplorerActive()) {
      const isCapytorioOblique =
        this.currentMode === 'capytorio' && this.getCapytorioCameraMode() === 'oblique';
      return isCapytorioOblique
        ? this.capytorioObliqueZoomDist
        : (this.settings.cameraDistance ?? 1.0);
    }
    const shouldExit = zoomAnatomyCameraStep(this.heroAnatomyCameraState, delta);
    if (shouldExit) {
      this.exitAnatomyExplorer(false);
      const isCapytorioOblique =
        this.currentMode === 'capytorio' && this.getCapytorioCameraMode() === 'oblique';
      return isCapytorioOblique
        ? this.capytorioObliqueZoomDist
        : (this.settings.cameraDistance ?? 1.0);
    }
    return this.heroAnatomyCameraState.targetRadiusM;
  }

  private updateHeroAnatomyCutawayAndRig(
    dt: number,
    pose: CapySkeletalSimState['pose'],
    useHeatPipeAvoidance: boolean
  ): void {
    const scale = this.heroCapy.scale.y || 1.0;
    const camDistToHero = Math.hypot(
      this.camera.position.x - this.heroCapy.position.x,
      this.camera.position.y - (this.heroCapy.position.y + 0.78 * scale),
      this.camera.position.z - this.heroCapy.position.z
    );
    const scaledCamDist = camDistToHero / Math.max(0.5, scale);
    const explorerActive = !this.seamlessZoomActive && this.heroAnatomyCameraState.active;
    if (!this.seamlessZoomActive && (scaledCamDist < 9.5 || explorerActive)) {
      this.ensureHeroAnatomyRigLoaded();
    }
    // Keep the full transparent Capybara cutaway crisp even when framed out at 3.5-5.6 m on portrait phones
    const effectiveRevealDist = explorerActive
      ? Math.min(scaledCamDist, this.heroAnatomyCameraState.radiusM, 3.5)
      : scaledCamDist;
    evaluateAnatomyZoomReveal(
      this.seamlessZoomActive ? 100 : effectiveRevealDist,
      this.heroAnatomyCutaway
    );
    applyAnatomySubsystemHighlight(
      this.heroAnatomyCutaway,
      explorerActive ? this.heroAnatomyCameraState.selectedSubsystem : 'overview',
      this.heroAnatomyCameraState.highlightPulseRad,
      this.heroAnatomyHighlightScratch
    );
    if (this.heroAnatomyRig) {
      this.heroAnatomyRig.update(
        dt,
        pose,
        this.heroAnatomyCutaway,
        this.heroAnatomyHighlightScratch
      );
    }

    const anatomyActiveNow =
      !this.seamlessZoomActive && (this.heroAnatomyCutaway.active || explorerActive);
    const hotPawsNow =
      useHeatPipeAvoidance && this.heroSkeletalState.events.maxPawTempC >= 110;
    this.heroAnatomyTelemetryAccum += dt;
    if (
      anatomyActiveNow !== this.lastPublishedAnatomyActive ||
      hotPawsNow !== this.lastPublishedHotPaws ||
      ((anatomyActiveNow || hotPawsNow) && this.heroAnatomyTelemetryAccum >= 0.2)
    ) {
      this.heroAnatomyTelemetryAccum = 0;
      this.lastPublishedAnatomyActive = anatomyActiveNow;
      this.lastPublishedHotPaws = hotPawsNow;
      this.emitTelemetry();
    }
  }

  private tickHeroAnatomyOverlayForSubMode(dt: number): void {
    if (!this.heroCapyBuilt) return;
    const scale = this.heroCapy.scale.y || 1.0;
    const camDistToHero = Math.hypot(
      this.camera.position.x - this.heroCapy.position.x,
      this.camera.position.y - (this.heroCapy.position.y + 0.78 * scale),
      this.camera.position.z - this.heroCapy.position.z
    );
    const scaledCamDist = camDistToHero / Math.max(0.5, scale);
    if (
      !this.heroAnatomyCameraState.active &&
      !this.heroAnatomyCutaway.active &&
      (this.seamlessZoomActive || scaledCamDist >= 9.5)
    ) {
      return;
    }
    const state = this.heroSkeletalState;
    const pose = state.pose;
    const bpm = Math.max(82, pose.heartBpm || 96);
    state.breathPhase = (state.breathPhase + dt * 0.42 * Math.PI * 2) % (Math.PI * 2);
    state.peristalsisPhase = (state.peristalsisPhase + dt * 1.45) % (Math.PI * 2);
    state.heartPhase = (state.heartPhase + dt * (bpm / 60)) % 1.0;
    const s1 = Math.exp(-Math.pow((state.heartPhase - 0.14) / 0.055, 2));
    const s2 = 0.58 * Math.exp(-Math.pow((state.heartPhase - 0.34) / 0.048, 2));
    pose.breathPhase = state.breathPhase;
    pose.ribExpansion01 = 0.5 + 0.5 * Math.sin(state.breathPhase);
    pose.heartBpm = bpm;
    pose.heartPulse01 = Math.min(1, s1 + s2);
    pose.peristalsisPhase = state.peristalsisPhase;
    this.updateHeroAnatomyCutawayAndRig(dt, pose, false);
  }

  /**
   * Steps real biomechanical Capybara skeletal movement, analytical 2-bone IK foot placement,
   * hot heat-pipe avoidance/hopping, thermal steam VFX, and progressive deep-zoom internal anatomy.
   */
  public applyHeroSkeletalAndAnatomyTick(
    dt: number,
    heroVelX: number,
    heroVelZ: number,
    isAirborne: boolean,
    isSwimming: boolean,
    hasWalkIntent: boolean,
    walkDir: 1 | -1 = 1,
    useHeatPipeAvoidance: boolean = false,
    allowHeadOverride: boolean = true
  ): void {
    if (!this.heroCapyBuilt || !this.heroCapy?.userData?.legFL) return;

    if (this.heroHotSizzleAudioCooldown > 0) {
      this.heroHotSizzleAudioCooldown = Math.max(0, this.heroHotSizzleAudioCooldown - dt);
    }

    const scale = this.heroCapy.scale.y || 1.0;
    const sp = this.heroSkeletalParamsScratch;
    sp.dt = dt;
    sp.heroWx = this.heroCapy.position.x;
    sp.heroWy = this.heroLocalPos.y;
    sp.heroWz = this.heroCapy.position.z;
    sp.heroYaw = this.heroYaw;
    sp.heroVelX = heroVelX;
    sp.heroVelZ = heroVelZ;
    sp.heroScale = scale;
    sp.isAirborne = isAirborne;
    sp.isSwimming = isSwimming;
    sp.hasWalkIntent = hasWalkIntent;
    sp.walkDir = walkDir;
    sp.sampleGroundY = this.heroWorldGroundSampler;
    sp.heatPipeLookup = useHeatPipeAvoidance && this.capytorioEngine ? this.heroHeatPipeLookup : null;
    const pose = stepCapySkeletalLocomotion(this.heroSkeletalState, sp);

    const ud = this.heroCapy.userData;
    for (let i = 0; i < 4; i++) {
      const leg = i === 0 ? ud.legFL : i === 1 ? ud.legFR : i === 2 ? ud.legBL : ud.legBR;
      if (!leg) continue;
      leg.rotation.order = 'ZXY';
      leg.rotation.x = pose.hipPitch[i];
      leg.rotation.z = pose.hipRoll[i];
      const lowerJoint = leg.userData?.lowerJoint as THREE.Group | undefined;
      const pawGroup = leg.userData?.pawGroup as THREE.Group | undefined;
      const toeGroup = leg.userData?.toeGroup as THREE.Group | undefined;
      if (lowerJoint) lowerJoint.rotation.x = pose.kneePitch[i];
      if (pawGroup) pawGroup.rotation.x = pose.anklePitch[i];
      if (toeGroup) toeGroup.rotation.x = -pose.toeFlex[i];
    }

    // Apply skeletal torso bounce, uneven-ground posture, and reactive hot-pipe hops
    this.heroCapy.position.y += pose.bodyOffsetY * 0.65 + pose.hotHopHeightY;
    this.heroCapy.rotation.order = 'YXZ';
    this.heroCapy.rotation.x += pose.thoraxPitch * 0.55 + pose.hotHopPitchRad;
    this.heroCapy.rotation.z += pose.thoraxRoll * 0.65 + pose.hotHopRollRad;

    if (allowHeadOverride && this.heroCapy.userData.head) {
      this.heroCapy.userData.head.rotation.set(pose.headPitch, pose.headYaw, pose.headRoll);
    }

    if (this.heroCapy.userData.lodTier >= 2) {
      const earBaseFlutter =
        pose.hotUrgency01 > 0.12
          ? Math.sin(pose.breathPhase * 4.5) * (0.14 + pose.hotUrgency01 * 0.14)
          : Math.sin(this.heroSkeletalState.gaitCycle * 0.5) * 0.05;
      this.heroCapy.userData.earL.rotation.z = -0.32 + earBaseFlutter;
      this.heroCapy.userData.earR.rotation.z = 0.32 - earBaseFlutter;

      this.heroCapy.userData.blinkTimer -= dt;
      if (this.heroCapy.userData.blinkTimer <= 0) {
        const blinkScale = this.heroCapy.userData.blinkTimer > -0.11 ? 1.0 : 0.15;
        this.heroCapy.userData.eyelidL.scale.y = blinkScale;
        this.heroCapy.userData.eyelidR.scale.y = blinkScale;
        if (this.heroCapy.userData.blinkTimer <= -0.12) {
          this.heroCapy.userData.blinkTimer = 2.4 + Math.random() * 3.0;
          this.heroCapy.userData.eyelidL.scale.y = 0.15;
          this.heroCapy.userData.eyelidR.scale.y = 0.15;
        }
      }
    }

    // Emit sizzling steam puffs, sparks, and audio when paws contact hot heat pipes
    const ev = this.heroSkeletalState.events;
    if (useHeatPipeAvoidance && ev.sizzleFootMask !== 0) {
      for (let i = 0; i < 4; i++) {
        if ((ev.sizzleFootMask & (1 << i)) === 0) continue;
        const fx = pose.footWorldX[i];
        const fy = pose.footWorldY[i];
        const fz = pose.footWorldZ[i];
        this.vfxEngine?.emitBurst(fx, fy + 0.05, fz, 'turf_dust', 5, 0xf8fafc);
        if (pose.hotUrgency01 > 0.45) {
          this.vfxEngine?.emitBurst(fx, fy + 0.04, fz, 'citrus_burst', 2, 0xfb923c);
        }
      }
      if (this.heroHotSizzleAudioCooldown <= 0) {
        AudioService.playHotPipeSizzle(Math.max(0.35, pose.hotUrgency01));
        this.heroHotSizzleAudioCooldown = 0.24;
      }
    }
    if (useHeatPipeAvoidance && ev.hotHopTriggered && this.heroHotSizzleAudioCooldown <= 0.18) {
      AudioService.playJump();
    }

    // Gentle idle escape sidestep when player stops directly over a hot copper bar
    if (
      useHeatPipeAvoidance &&
      !hasWalkIntent &&
      !isAirborne &&
      !isSwimming &&
      (ev.idleEscapeNudgeX !== 0 || ev.idleEscapeNudgeZ !== 0)
    ) {
      const nudgeSpeed = 1.95 * dt;
      const prevLx = this.heroLocalPos.x;
      const prevLz = this.heroLocalPos.z;
      this.heroLocalPos.x += ev.idleEscapeNudgeX * nudgeSpeed;
      this.heroLocalPos.z += ev.idleEscapeNudgeZ * nudgeSpeed;
      this.capytorioController?.resolveCapytorioHeroCollisions(
        CAPYTORIO_WORLD_ORIGIN_X,
        CAPYTORIO_WORLD_ORIGIN_Z,
        prevLx,
        prevLz
      );
      const zone = ZONE_LOCATIONS[this.currentMode];
      this.heroCapy.position.x = zone.x + this.heroLocalPos.x;
      this.heroCapy.position.z = zone.z + this.heroLocalPos.z;
    }

    // Progressive deep-zoom internal Capybara anatomy reveal & 3D subsystem spotlighting
    this.updateHeroAnatomyCutawayAndRig(dt, pose, useHeatPipeAvoidance);

    // Suppress unused helper lint while keeping reset ready for teleports
    void FOOT_FL;
    void FOOT_FR;
    void FOOT_BL;
    void FOOT_BR;
    void snapCapySkeletalFeetToHero;
  }

  // --- 1. SANCTUARY: SOLID SLIGHTLY-SQUASHABLE SPINE, REVERSE WALKING & ZERO-CLIPPING PBD ---
  private pushCircleOutOfStaticObstacle(
    cx: number,
    cz: number,
    cRadius: number,
    ox: number,
    oz: number,
    oRadius: number,
    slideBiasOnDeadCenter: boolean = false
  ): { x: number; z: number; hit: boolean; nx: number; nz: number } {
    let dx = cx - ox;
    let dz = cz - oz;
    let dist = Math.hypot(dx, dz);
    const minSep = cRadius + oRadius;
    if (dist >= minSep) {
      return { x: cx, z: cz, hit: false, nx: 0, nz: 0 };
    }
    if (dist < 0.0001) {
      dx = 1;
      dz = 0;
      dist = 1;
    }
    const nx = dx / dist;
    const nz = dz / dist;
    let outX = ox + nx * minSep;
    let outZ = oz + nz * minSep;

    if (slideBiasOnDeadCenter && Math.abs(dx) < 0.16) {
      outX += dx >= 0 ? 0.085 : -0.085;
    }
    return { x: outX, z: outZ, hit: true, nx, nz };
  }

  private resolveSpineNodeStaticObstacles(
    nodeIdx: number,
    radius: number,
    triggerHeroTreeBump: boolean
  ) {
    let x = this.spineX[nodeIdx];
    let z = this.spineZ[nodeIdx];
    const slideBias = nodeIdx === 0 && !this.isWalkingBackward;

    // 1. All 8 Procedural Exponential Tree Trunks
    for (let t = 0; t < this.sanctuaryTrees.length; t++) {
      const tree = this.sanctuaryTrees[t];
      const res = this.pushCircleOutOfStaticObstacle(
        x,
        z,
        radius,
        tree.x,
        tree.z,
        tree.trunkRadius,
        slideBias
      );
      if (res.hit) {
        x = res.x;
        z = res.z;
        if (nodeIdx === 0) {
          this.heroSoftSquashVel -= 1.2;
          if (triggerHeroTreeBump) {
            this.bumpTreeAndSpawnFruits(tree, -res.nx, -res.nz);
          }
        } else if (nodeIdx <= this.snakeSegmentCount) {
          this.segSoftSquashVel[nodeIdx - 1] -= 1.1;
        }
      }
    }

    // 2. Home Pool Basalt Rim Boulders & Cedar Tap Post
    if (this.homePool) {
      const rims = this.homePool.rimColliders;
      for (let r = 0; r < rims.length; r++) {
        const rock = rims[r];
        const res = this.pushCircleOutOfStaticObstacle(
          x,
          z,
          radius,
          rock.x,
          rock.z,
          rock.radius
        );
        if (res.hit) {
          x = res.x;
          z = res.z;
          if (nodeIdx === 0) this.heroSoftSquashVel -= 1.1;
        }
      }
    }

    // 3. Placed Sanctuary Structures (excluding flat trampoline pads)
    for (let bIdx = 0; bIdx < this.stats.buildings.length; bIdx++) {
      const b = this.stats.buildings[bIdx];
      if (b.type === 'trampoline_pad') continue;
      const res = this.pushCircleOutOfStaticObstacle(x, z, radius, b.x, b.z, 1.48);
      if (res.hit) {
        x = res.x;
        z = res.z;
      }
    }

    // 4. Promenade Gateway Arch Stone Pillars (wide 5.3m clear archway so players walk straight onto bridges!)
    for (let pIdx = 0; pIdx < this.sanctuaryPortals.length; pIdx++) {
      const p = this.sanctuaryPortals[pIdx];
      const cosR = Math.cos(p.rotY);
      const sinR = Math.sin(p.rotY);
      for (const side of [-2.85, 2.85]) {
        const px = p.x + cosR * side;
        const pz = p.z - sinR * side;
        const res = this.pushCircleOutOfStaticObstacle(x, z, radius, px, pz, 0.42);
        if (res.hit) {
          x = res.x;
          z = res.z;
        }
      }
    }

    // 5. Parked UFO saucer hull (prevents hero & dachshund segments from clipping through UFO)
    if (
      this.ufoFlightState.phase === 'parked_on_ground' &&
      this.ufoFlightState.site.id === 'sanctuary' &&
      this.chronoVessel?.root.visible
    ) {
      const site = this.ufoFlightState.site;
      if (
        resolveCircleCirclePush(
          x,
          z,
          radius,
          site.padX,
          site.padZ,
          UFO_HULL_COLLISION_RADIUS,
          this.collisionPushScratch
        )
      ) {
        x = this.collisionPushScratch.x;
        z = this.collisionPushScratch.z;
      }
    }

    // Open-world exploration: no artificial perimeter wall clamping on Dachshund segments
    this.spineX[nodeIdx] = x;
    this.spineZ[nodeIdx] = z;
  }

  /**
   * Bidirectional Articulated Solid-Rod Spine & Collision Solver:
   * - Forward mode: Hero (node 0) leads and solves 0 -> cabNode.
   * - Backward mode (`isWalkingBackward`): **Caboose (node `totalNodes - 1`) IS the leader!**
   *   Links solve in reverse (`cabNode -> 0`) so middle segments & head trail naturally behind
   *   the reversing hindquarters leader without folding or jackknifing!
   */
  private solveArticulatedSpineAndSolidCollisions(
    dt: number,
    _forwardInput: number,
    _speed: number
  ) {
    if (!this.spineInitialized) {
      this.resetDachshundTrail();
    }

    const totalNodes = this.snakeSegmentCount + 2;
    const cabNode = totalNodes - 1;
    const heroR = 0.68;
    const segR = 0.48;
    const cabooseR = 0.54;
    const buddyR = 0.58;

    if (!this.isWalkingBackward) {
      // Forward mode: Node 0 (Hero) leads
      this.spineX[0] = this.heroLocalPos.x;
      this.spineY[0] = this.heroLocalPos.y;
      this.spineZ[0] = this.heroLocalPos.z;
      this.spineYaw[0] = this.heroYaw;
    }

    // Compute clean ground/water support heights & couple 3D spine vertically so jumps stay attached!
    for (let n = 0; n < totalNodes; n++) {
      if (this.suspendedFootTestHeight !== null) {
        _spineSupportY[n] = this.suspendedFootTestHeight;
        this.spineY[n] = this.suspendedFootTestHeight;
      } else {
        const surfY = this.getSupportSurfaceY(this.spineX[n], this.spineZ[n]);
        _spineSupportY[n] =
          this.homePool &&
          Math.hypot(
            this.spineX[n] - this.homePool.centerX,
            this.spineZ[n] - this.homePool.centerZ
          ) <
            this.homePool.basinRadius - 0.32
            ? this.homePool.waterMesh.position.y - 0.34
            : surfY < OPEN_OCEAN_SURFACE_Y + 0.12
              ? Math.max(surfY, OPEN_OCEAN_SURFACE_Y - 0.34)
              : surfY;
      }
    }

    if (this.suspendedFootTestHeight === null) {
      solveSpineVerticalCoupling(
        this.spineX,
        this.spineY,
        this.spineZ,
        _spineSupportY,
        totalNodes,
        this.isWalkingBackward,
        dt,
        DACHSHUND_SEGMENT_SPACING,
        SANE_HERO_LINK_DIST,
        SANE_CABOOSE_LINK_DIST,
        0.44
      );
    }

    // 4-Iteration Bidirectional 3D Solid-Rod & Multi-Body Non-Clipping Solver
    for (let iter = 0; iter < 4; iter++) {
      // Pass A: Bidirectional Inextensible Solid-Rod Distance + Anti-Jackknife Bend-Angle Clamping
      solveBidirectionalSpinePass(
        this.spineX,
        this.spineZ,
        this.spineYaw,
        totalNodes,
        this.isWalkingBackward,
        DACHSHUND_SEGMENT_SPACING,
        SANE_HERO_LINK_DIST,
        SANE_CABOOSE_LINK_DIST,
        MAX_SPINE_BEND_RAD,
        true
      );

      // Pass B: Pairwise Solid Non-Clipping Between Non-Adjacent Spine Segments (|i - j| >= 2)
      for (let i = 0; i < totalNodes; i++) {
        const rI = i === 0 ? heroR : i === totalNodes - 1 ? cabooseR : segR;
        for (let j = i + 2; j < totalNodes; j++) {
          const rJ = j === totalNodes - 1 ? cabooseR : segR;
          const minSep = (rI + rJ) * 0.82;
          const dx = this.spineX[i] - this.spineX[j];
          const dz = this.spineZ[i] - this.spineZ[j];
          const dist = Math.hypot(dx, dz);
          if (dist < minSep) {
            const nx = dist > 0.0001 ? dx / dist : 1;
            const nz = dist > 0.0001 ? dz / dist : 0;
            const push = (minSep - dist) * 0.5;
            this.spineX[i] += nx * push;
            this.spineZ[i] += nz * push;
            this.spineX[j] -= nx * push;
            this.spineZ[j] -= nz * push;
            if (i === 0) this.heroSoftSquashVel -= 0.8;
            else if (i <= this.snakeSegmentCount) this.segSoftSquashVel[i - 1] -= 0.8;
            if (j <= this.snakeSegmentCount) this.segSoftSquashVel[j - 1] -= 0.8;
          }
        }
      }

      // Pass C: All Spine Nodes vs Static Obstacles (Trees, Pool Boulders, Buildings, Portals)
      if (this.isWalkingBackward) {
        // Resolve from trailing head forward toward leading caboose so leading node takes final contact authority
        for (let n = 0; n < totalNodes; n++) {
          const rN = n === 0 ? heroR : n === cabNode ? cabooseR : segR;
          this.resolveSpineNodeStaticObstacles(n, rN, iter === 0 && n === 0);
        }
      } else {
        for (let n = cabNode; n >= 0; n--) {
          const rN = n === 0 ? heroR : n === cabNode ? cabooseR : segR;
          this.resolveSpineNodeStaticObstacles(n, rN, iter === 0 && n === 0);
        }
      }

      // Pass C2: Obstacle reaction propagation from active leader tail/head back through rigid rod
      solveBidirectionalSpinePass(
        this.spineX,
        this.spineZ,
        this.spineYaw,
        totalNodes,
        this.isWalkingBackward,
        DACHSHUND_SEGMENT_SPACING,
        SANE_HERO_LINK_DIST,
        SANE_CABOOSE_LINK_DIST,
        MAX_SPINE_BEND_RAD,
        false
      );

      // Pass D: Wandering Capybara Buddies vs Static Obstacles, Each Other & Entire Solid Spine
      for (let i = 0; i < this.sanctuaryCapys.length; i++) {
        if (!this.sanctuaryCapys[i].capy.visible) continue;
        const bA = this.sanctuaryCapys[i].capy.position;
        for (let t = 0; t < this.sanctuaryTrees.length; t++) {
          const tree = this.sanctuaryTrees[t];
          const res = this.pushCircleOutOfStaticObstacle(
            bA.x,
            bA.z,
            buddyR,
            tree.x,
            tree.z,
            tree.trunkRadius
          );
          if (res.hit) {
            bA.x = res.x;
            bA.z = res.z;
          }
        }
        if (this.homePool) {
          const resPool = this.pushCircleOutOfStaticObstacle(
            bA.x,
            bA.z,
            buddyR,
            this.homePool.centerX,
            this.homePool.centerZ,
            this.homePool.basinRadius + 0.55
          );
          if (resPool.hit) {
            bA.x = resPool.x;
            bA.z = resPool.z;
          }
        }
        for (let bIdx = 0; bIdx < this.stats.buildings.length; bIdx++) {
          const bld = this.stats.buildings[bIdx];
          if (bld.type === 'trampoline_pad') continue;
          const resBld = this.pushCircleOutOfStaticObstacle(
            bA.x,
            bA.z,
            buddyR,
            bld.x,
            bld.z,
            1.48
          );
          if (resBld.hit) {
            bA.x = resBld.x;
            bA.z = resBld.z;
          }
        }
        for (let j = i + 1; j < this.sanctuaryCapys.length; j++) {
          if (!this.sanctuaryCapys[j].capy.visible) continue;
          const bB = this.sanctuaryCapys[j].capy.position;
          const dx = bA.x - bB.x;
          const dz = bA.z - bB.z;
          const dist = Math.hypot(dx, dz);
          const minSep = buddyR * 2;
          if (dist < minSep) {
            const nx = dist > 0.0001 ? dx / dist : 1;
            const nz = dist > 0.0001 ? dz / dist : 0;
            const push = (minSep - dist) * 0.5;
            bA.x += nx * push;
            bA.z += nz * push;
            bB.x -= nx * push;
            bB.z -= nz * push;
            this.buddySoftSquashVel[i] -= 0.9;
            this.buddySoftSquashVel[j] -= 0.9;
          }
        }

        // Solid 3D collision between Buddy and every node of Player's Capybara spine (0..totalNodes-1)
        for (let n = 0; n < totalNodes; n++) {
          if (Math.abs(this.spineY[n] - bA.y) > 0.68) continue;
          const rN = n === 0 ? heroR : n === totalNodes - 1 ? cabooseR : segR;
          const dx = this.spineX[n] - bA.x;
          const dz = this.spineZ[n] - bA.z;
          const dist = Math.hypot(dx, dz);
          const minSep = rN + buddyR;
          if (dist < minSep) {
            const nx = dist > 0.0001 ? dx / dist : 1;
            const nz = dist > 0.0001 ? dz / dist : 0;
            const overlap = minSep - dist;
            this.spineX[n] += nx * overlap * 0.45;
            this.spineZ[n] += nz * overlap * 0.45;
            bA.x -= nx * overlap * 0.55;
            bA.z -= nz * overlap * 0.55;
            this.buddySoftSquashVel[i] -= 1.2;
            if (n === 0) this.heroSoftSquashVel -= 1.2;
            else if (n <= this.snakeSegmentCount) this.segSoftSquashVel[n - 1] -= 1.2;
            if (iter === 0) {
              this.knockFruitOffBack(this.spineX[n], this.spineZ[n], nx, nz);
            }
          }
        }
      }
    }

    if (this.suspendedFootTestHeight === null) {
      solveSpineVerticalCoupling(
        this.spineX,
        this.spineY,
        this.spineZ,
        _spineSupportY,
        totalNodes,
        this.isWalkingBackward,
        dt,
        DACHSHUND_SEGMENT_SPACING,
        SANE_HERO_LINK_DIST,
        SANE_CABOOSE_LINK_DIST,
        0.44
      );
    }

    // Write back constrained Hero position & aligned forward orientation from spine node 0!
    this.heroLocalPos.x = this.spineX[0];
    this.heroLocalPos.y = this.spineY[0];
    this.heroLocalPos.z = this.spineZ[0];
    if (this.isWalkingBackward) {
      this.heroYaw = dampShortestAngle(this.heroYaw, this.spineYaw[0], 18, dt);
      this.heroCapy.rotation.y = this.heroYaw;
    }

    // Stiff Solid-Body Slight Elastic Squash (strictly <= 6% deformation!)
    this.heroSoftSquashVel +=
      (-135 * this.heroSoftSquash - 15.0 * this.heroSoftSquashVel) * dt;
    this.heroSoftSquash = THREE.MathUtils.clamp(
      this.heroSoftSquash + this.heroSoftSquashVel * dt,
      -MAX_SOLID_SQUASH,
      MAX_SOLID_SQUASH
    );
    const hSy = 1 - this.heroSoftSquash;
    const hSxz = 1 / Math.sqrt(Math.max(0.85, hSy));
    this.heroCapy.scale.set(hSxz, hSy, hSxz);

    for (let i = 0; i < this.sanctuaryCapys.length; i++) {
      if (!this.sanctuaryCapys[i].capy.visible) continue;
      this.buddySoftSquashVel[i] +=
        (-135 * this.buddySoftSquash[i] - 15.0 * this.buddySoftSquashVel[i]) * dt;
      this.buddySoftSquash[i] = THREE.MathUtils.clamp(
        this.buddySoftSquash[i] + this.buddySoftSquashVel[i] * dt,
        -MAX_SOLID_SQUASH,
        MAX_SOLID_SQUASH
      );
      const bSy = 0.84 * (1 - this.buddySoftSquash[i]);
      const bSxz = 0.84 / Math.sqrt(Math.max(0.85, 1 - this.buddySoftSquash[i]));
      this.sanctuaryCapys[i].capy.scale.set(bSxz, bSy, bSxz);
    }
  }

  private tickPhysicsFruitsAndMouthCheck(dt: number) {
    const mouthMaxR = this.getMouthMaxFruitRadius();
    const magnetRad = this.getEffectiveMagnetRadius();
    const pool = this.homePool;

    // 1. Integrate gravity, ground bounce, 3-axis rolling spin, pond buoyancy & mouth eating
    for (let i = 0; i < this.physicsFruits.length; i++) {
      const f = this.physicsFruits[i];
      if (!f.active) continue;
      if (f.pickupDelay > 0) f.pickupDelay -= dt;
      f.bobPhase += dt * 3.4;

      // Check if fruit entered the sunken Home Pool water
      if (pool) {
        const dPool = Math.hypot(f.x - pool.centerX, f.z - pool.centerZ);
        if (dPool < pool.basinRadius - f.radius - 0.12 && f.y <= pool.waterMesh.position.y + f.radius + 0.35) {
          f.inPond = true;
        }
      }

      if (f.inPond && pool) {
        // Floating & bobbing buoyantly inside the Home Pool!
        const waterY = pool.waterMesh.position.y;
        const targetFloatY = waterY - f.radius * 0.22 + Math.sin(f.bobPhase) * 0.032;
        f.vy += (targetFloatY - f.y) * 24 * dt;
        f.vy *= Math.exp(-5.5 * dt);
        // Gentle circulation away from the pouring tap water stream
        const dxTap = f.x - pool.tapStreamWorldX;
        const dzTap = f.z - pool.tapStreamWorldZ;
        const dTap = Math.hypot(dxTap, dzTap);
        if (dTap < 1.35 && dTap > 0.001) {
          f.vx += (dxTap / dTap) * 1.8 * dt;
          f.vz += (dzTap / dTap) * 1.8 * dt;
        }
        f.vx *= Math.exp(-2.2 * dt);
        f.vz *= Math.exp(-2.2 * dt);
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        f.z += f.vz * dt;

        // Confine floating pond fruit inside the stone basin walls (zero clipping!)
        const dxC = f.x - pool.centerX;
        const dzC = f.z - pool.centerZ;
        const dC = Math.hypot(dxC, dzC);
        const maxPoolR = Math.max(0.4, pool.basinRadius - f.radius - 0.26);
        if (dC > maxPoolR && dC > 0.0001) {
          const nx = dxC / dC;
          const nz = dzC / dC;
          f.x = pool.centerX + nx * maxPoolR;
          f.z = pool.centerZ + nz * maxPoolR;
          const vDot = f.vx * nx + f.vz * nz;
          if (vDot > 0) {
            f.vx -= 1.45 * vDot * nx;
            f.vz -= 1.45 * vDot * nz;
          }
        }
        f.mesh.userData.haloRing.visible = false;
      } else {
        // Realistic Gravity Fall, Restitution Ground Bounce & 3D Rolling Angular Velocity (omega = v / r)
        f.mesh.userData.haloRing.visible = true;
        f.vy -= 22.5 * dt;
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        f.z += f.vz * dt;

        const groundY = f.radius;
        if (f.y <= groundY) {
          f.y = groundY;
          if (f.vy < -1.1) {
            const impactSpeed = Math.min(12, -f.vy);
            f.vy = -f.vy * 0.44;
            f.squashVel -= impactSpeed * 0.48;
          } else {
            f.vy = 0;
            // Subtle island meadow crown slope acceleration so dropped fruits roll naturally!
            const rDist = Math.hypot(f.x, f.z);
            if (rDist > 0.2 && rDist < 31) {
              f.vx += (f.x / rDist) * 0.22 * dt;
              f.vz += (f.z / rDist) * 0.22 * dt;
            }
            // Rolling grass friction
            const drag = Math.exp(-1.35 * dt);
            f.vx *= drag;
            f.vz *= drag;
          }
        }

        // Clamp inside island shoreline
        const dShore = Math.hypot(f.x, f.z);
        const maxShore = 33.2 - f.radius;
        if (dShore > maxShore && dShore > 0.001) {
          const nx = f.x / dShore;
          const nz = f.z / dShore;
          f.x = nx * maxShore;
          f.z = nz * maxShore;
          f.vx *= -0.5;
          f.vz *= -0.5;
        }

        // Non-clipping against tree trunks & pool rim boulders
        for (let t = 0; t < this.sanctuaryTrees.length; t++) {
          const tree = this.sanctuaryTrees[t];
          const res = this.pushCircleOutOfStaticObstacle(
            f.x,
            f.z,
            f.radius,
            tree.x,
            tree.z,
            tree.trunkRadius
          );
          if (res.hit) {
            f.x = res.x;
            f.z = res.z;
            const vDot = f.vx * res.nx + f.vz * res.nz;
            if (vDot < 0) {
              f.vx -= 1.5 * vDot * res.nx;
              f.vz -= 1.5 * vDot * res.nz;
              f.squashVel -= 1.2;
            }
          }
        }
        if (pool) {
          const rims = pool.rimColliders;
          for (let r = 0; r < rims.length; r++) {
            const rock = rims[r];
            const res = this.pushCircleOutOfStaticObstacle(
              f.x,
              f.z,
              f.radius,
              rock.x,
              rock.z,
              rock.radius
            );
            if (res.hit) {
              f.x = res.x;
              f.z = res.z;
              const vDot = f.vx * res.nx + f.vz * res.nz;
              if (vDot < 0) {
                f.vx -= 1.5 * vDot * res.nx;
                f.vz -= 1.5 * vDot * res.nz;
              }
            }
          }
        }

        // Gentle mouth attraction ONLY when fruit matches Head Orange AND fits in mouth!
        if (
          f.pickupDelay <= 0 &&
          f.varietyIndex === this.activeHeadOrangeIndex &&
          f.radius <= mouthMaxR &&
          f.y <= f.radius + 0.9
        ) {
          const noseX = this.heroLocalPos.x + Math.sin(this.heroYaw) * 0.55;
          const noseZ = this.heroLocalPos.z + Math.cos(this.heroYaw) * 0.55;
          const dNose = Math.hypot(noseX - f.x, noseZ - f.z);
          if (dNose < magnetRad && dNose > 0.01) {
            const pull = 7.5 * dt;
            f.vx += ((noseX - f.x) / dNose) * pull;
            f.vz += ((noseZ - f.z) / dNose) * pull;
          }
        }
      }

      // True 3-axis rolling rotation (axis = UP x velocity, angle = speed * dt / radius)
      const hSpeed = Math.hypot(f.vx, f.vz);
      if (hSpeed > 0.015) {
        _rollAxis.set(f.vz / hSpeed, 0, -f.vx / hSpeed);
        f.mesh.userData.rollGroup.rotateOnWorldAxis(
          _rollAxis,
          (hSpeed * dt) / Math.max(0.12, f.radius)
        );
      }

      // Soft-body squash-and-stretch spring on each fruit
      f.squashVel += (-78 * f.squash - 8.5 * f.squashVel) * dt;
      f.squash = THREE.MathUtils.clamp(f.squash + f.squashVel * dt, -0.32, 0.32);
      const fSy = 1 - f.squash;
      const fSxz = 1 / Math.sqrt(Math.max(0.55, fSy));
      f.mesh.userData.squashGroup.scale.set(fSxz, fSy, fSxz);
      f.mesh.position.set(f.x, f.y, f.z);
    }

    // 2. Pairwise Fruit-vs-Fruit 3D Non-Clipping Elastic Collisions (both on ground & in pond!)
    for (let i = 0; i < this.physicsFruits.length; i++) {
      const a = this.physicsFruits[i];
      if (!a.active) continue;
      for (let j = i + 1; j < this.physicsFruits.length; j++) {
        const b = this.physicsFruits[j];
        if (!b.active) continue;
        const dx = a.x - b.x;
        const dy = a.y - b.y;
        const dz = a.z - b.z;
        const dist = Math.hypot(dx, dy, dz);
        const minSep = a.radius + b.radius;
        if (dist < minSep) {
          const nx = dist > 0.0001 ? dx / dist : 1;
          const ny = dist > 0.0001 ? dy / dist : 0;
          const nz = dist > 0.0001 ? dz / dist : 0;
          const overlap = minSep - dist;
          const massA = a.radius * a.radius * a.radius;
          const massB = b.radius * b.radius * b.radius;
          const invTotal = 1 / (massA + massB);
          a.x += nx * overlap * (massB * invTotal);
          a.z += nz * overlap * (massB * invTotal);
          b.x -= nx * overlap * (massA * invTotal);
          b.z -= nz * overlap * (massA * invTotal);
          if (a.inPond && b.inPond) {
            a.y += ny * overlap * 0.25;
            b.y -= ny * overlap * 0.25;
          }

          const rvx = a.vx - b.vx;
          const rvz = a.vz - b.vz;
          const relNormal = rvx * nx + rvz * nz;
          if (relNormal < 0) {
            const impulse = -(1.55 * relNormal) * invTotal;
            a.vx += impulse * massB * nx;
            a.vz += impulse * massB * nz;
            b.vx -= impulse * massA * nx;
            b.vz -= impulse * massA * nz;
            a.squashVel -= 1.1;
            b.squashVel -= 1.1;
          }
          a.mesh.position.set(a.x, a.y, a.z);
          b.mesh.position.set(b.x, b.y, b.z);
        }
      }
    }

    // 3. Hero Capybara Mouth-Size Eating vs Physical Soft-Body Push for Oversized Fruits!
    const noseX = this.heroLocalPos.x + Math.sin(this.heroYaw) * 0.55;
    const noseZ = this.heroLocalPos.z + Math.cos(this.heroYaw) * 0.55;

    for (let i = 0; i < this.physicsFruits.length; i++) {
      const f = this.physicsFruits[i];
      if (!f.active || f.inPond) continue;

      const dMouth = Math.min(
        Math.hypot(noseX - f.x, noseZ - f.z),
        Math.hypot(this.heroLocalPos.x - f.x, this.heroLocalPos.z - f.z)
      );
      const contactDist = 0.72 + f.radius;

      if (dMouth < contactDist && Math.abs(this.heroLocalPos.y + 0.45 - f.y) < 1.35 + f.radius) {
        if (
          canEatSanctuaryFruit(
            f.pickupDelay,
            f.varietyIndex,
            this.activeHeadOrangeIndex,
            f.radius,
            mouthMaxR
          )
        ) {
          // Fruit fits in mouth! Return slot to pool and grow logarithmically!
          f.active = false;
          f.mesh.visible = false;

          const massGain = computeSanctuaryFruitMassGain(f.radius);
          this.orangesCollectedCount++;
          this.fruitsCarried++;
          this.eatenFruitMass += massGain;
          this.heroSoftSquashVel += 2.6;
          this.syncLogarithmicBodyLength(true);

          AudioService.playCoin();
          this.awardProgress(
            2,
            'sanctuary',
            this.bestSnakeSegments * 10 + this.orangesCollectedCount
          );
          this.registerArcadeCombo('Yuzu Chomp!');
          this.callbacks.onBountyEvent?.('collect_yuzu', 1);
          const variety = HEAD_ORANGE_VARIETIES[this.activeHeadOrangeIndex];
          const onBack = Math.max(0, this.fruitsCarried - 1);
          this.callbacks.onModeNotification?.(
            `Chomped ${Math.round(f.radius * 100)}cm ${variety.name}! Sausage body: ${this.logarithmicLengthMeters.toFixed(1)}m (${this.snakeSegmentCount} segs · ${onBack} on back)`
          );
          this.emitTelemetry();
        } else {
          // Oversized fruit (or still in brief knock-off cooldown): NEVER clip — push & roll away physically!
          const dx = f.x - this.heroLocalPos.x;
          const dz = f.z - this.heroLocalPos.z;
          const dist = Math.hypot(dx, dz) || 1;
          const nx = dx / dist;
          const nz = dz / dist;
          const minSep = 0.7 + f.radius;
          if (dist < minSep) {
            const overlap = minSep - dist;
            // Heavy giant fruits also push the Capybara back slightly!
            const capyShare = f.radius > 0.65 ? 0.35 : 0.12;
            this.heroLocalPos.x -= nx * overlap * capyShare;
            this.heroLocalPos.z -= nz * overlap * capyShare;
            f.x += nx * overlap * (1 - capyShare);
            f.z += nz * overlap * (1 - capyShare);
            f.vx += nx * (4.8 / Math.max(0.5, f.radius));
            f.vz += nz * (4.8 / Math.max(0.5, f.radius));
            f.squashVel -= 2.2;
            this.heroSoftSquashVel -= 1.6;
            f.mesh.position.set(f.x, f.y, f.z);
          }

          if (f.radius > mouthMaxR && this.mouthFullNotifyCooldown <= 0) {
            this.mouthFullNotifyCooldown = 1.4;
            AudioService.playBrickHit(0.65);
            this.callbacks.onModeNotification?.(
              `Fruit too big for your mouth (${Math.round(f.radius * 100)}cm > ${Math.round(mouthMaxR * 100)}cm max) — eat smaller fruits to grow first!`
            );
          }
        }
      }
    }
  }

  private tickHomePoolTapAndOverflow(dt: number) {
    const pool = this.homePool;
    if (!pool) return;

    // 1. Check if Hero Capybara is swimming inside the Home Pool under the running Tap Water stream
    // Only evaluate hero-local Home Pool / tap-wash logic while in Sanctuary so local coordinates in other districts never false-trigger!
    if (this.currentMode === 'sanctuary') {
      const inHomePool = isHeroInHomePoolBasin(
        this.heroLocalPos.x,
        this.heroLocalPos.y,
        this.heroLocalPos.z,
        pool.centerX,
        pool.centerZ,
        pool.basinRadius,
        pool.waterMesh.position.y
      );
      if (inHomePool) {
        this.isSwimmingInPool = true;
      }

      if (inHomePool) {
        const dTap = computeDistanceToHomePoolTap(
          this.heroLocalPos.x,
          this.heroLocalPos.z,
          this.heroYaw,
          pool.tapStreamWorldX,
          pool.tapStreamWorldZ
        );

        // Putting head under the running tap water washes extra fruits off your back into the pool until 1 Head Orange is left!
        if (dTap < 1.12 && this.fruitsCarried > 1) {
          this.tapWashAccum += dt;
          while (this.tapWashAccum >= 0.16 && this.fruitsCarried > 1) {
            this.tapWashAccum -= 0.16;
            const washRes = stepTapWashFruitDropInto(
              _tapWashDropScratch,
              this.fruitsCarried,
              this.eatenFruitMass
            );
            this.fruitsCarried = washRes.nextCarried;
            this.eatenFruitMass = washRes.nextEatenMass;
            this.syncLogarithmicBodyLength(true);

            // Drop the washed fruit into the pond water!
            const angle = Math.random() * Math.PI * 2;
            this.spawnPhysicsFruit(
              pool.tapStreamWorldX + Math.cos(angle) * 0.25,
              pool.waterMesh.position.y + 0.55,
              pool.tapStreamWorldZ + Math.sin(angle) * 0.25,
              Math.cos(angle) * 1.9 + 1.2,
              -2.6,
              Math.sin(angle) * 1.9,
              0.25,
              this.activeHeadOrangeIndex,
              true,
              999
            );
            this.worldEnv.triggerPondSplashBurst(pool, 6);
            AudioService.playSplash();

            if (this.fruitsCarried === 1) {
              this.callbacks.onModeNotification?.(
                'Tap water washed all back fruits into your Home Pool — 1 signature Head Orange left!'
              );
            } else {
              this.callbacks.onModeNotification?.(
                `Tap water washing fruits off your back into the pool... (${this.fruitsCarried - 1} left on back)`
              );
            }
            this.emitTelemetry();
          }
        } else {
          this.tapWashAccum = 0;
        }
      } else {
        this.tapWashAccum = 0;
      }
    } else {
      this.tapWashAccum = 0;
    }

    // 2. Compute Pond Fruit Count, Water Displacement & Overflow Splash-Out Mess!
    let count = 0;
    let volUnits = 0;
    for (let i = 0; i < this.physicsFruits.length; i++) {
      const f = this.physicsFruits[i];
      if (f.active && f.inPond) {
        count++;
        volUnits += Math.pow(f.radius / 0.24, 2.2);
      }
    }
    this.pondFruitCount = count;
    this.pondDisplacedVolume = volUnits;

    const wasOverflowing = this.pondOverflowing;
    this.pondOverflowing =
      count >= POND_OVERFLOW_FRUIT_THRESHOLD || volUnits >= POND_OVERFLOW_FRUIT_THRESHOLD;

    if (this.pondOverflowing) {
      if (!wasOverflowing) {
        this.pondMessLevel = Math.max(this.pondMessLevel, 0.38);
        this.worldEnv.triggerPondSplashBurst(pool, 28);
        AudioService.playSplash();
        this.callbacks.onModeNotification?.(
          `Too many fruits in your Home Pool (${count} fruits)! Water is splashing out and making a muddy mess!`
        );
        this.emitTelemetry();
      }
      this.pondMessLevel = Math.min(1.0, this.pondMessLevel + dt * 0.38);
      this.pondSplashTimer += dt;
      if (this.pondSplashTimer >= 0.26) {
        this.pondSplashTimer = 0;
        this.worldEnv.triggerPondSplashBurst(pool, 12);
      }
    }

    const displacedRise = Math.min(0.24, volUnits * 0.032);
    this.worldEnv.updateHomePoolEffects(
      pool,
      dt,
      displacedRise,
      this.pondOverflowing,
      this.pondMessLevel
    );
  }

  /**
   * Seamlessly re-bases `currentMode` and `heroLocalPos` when the player physically walks
   * across a Grand Promenade Causeway into another minigame district (zero teleport, zero velocity cut!).
   */
  private syncOverlandDistrictFromWorldPos(wx: number, wy: number, wz: number) {
    if (this.currentMode === 'capytorio') return;
    const nextDistrict = classifyDistrictAtWorldPos(wx, wz, this.currentMode);
    if (nextDistrict === this.currentMode || nextDistrict === 'capytorio') return;

    const prevMode = this.currentMode;
    this.currentMode = nextDistrict;
    this.physicsBridge.setActiveDistrict(nextDistrict);

    const nextZone = ZONE_LOCATIONS[nextDistrict];
    this.heroLocalPos.set(wx - nextZone.x, wy, wz - nextZone.z);

    if (prevMode === 'spore' && nextDistrict !== 'spore') {
      this.heroCapy.scale.setScalar(1.0);
    }

    if (nextDistrict === 'sanctuary') {
      this.syncDachshundVisibility();
      this.resetDachshundTrail();
      this.updateDachshundTransforms(0);
      this.callbacks.onModeNotification?.(
        'Walked into Capy Sanctuary (0, 0) • Orchard, Home Pool & Sandbox Builder active!'
      );
    } else {
      this.syncDachshundVisibility();
      if (nextDistrict === 'spore') {
        this.callbacks.onModeNotification?.(
          'Walked into Spore Lagoon (-110, -110) • Swim, chomp Yuzu Plankton & splice DNA!'
        );
      } else if (nextDistrict === 'runner') {
        this.callbacks.onModeNotification?.(
          'Walked into Number Stampede (-110, +135) • Sprint the blue math lanes or explore freely!'
        );
      } else if (nextDistrict === 'fallguys') {
        this.callbacks.onModeNotification?.(
          'Walked into Yuzu Mountain (+110, +135) • Dodge kinetic hammers, tilt the see-saw & claim the Crown!'
        );
      }
    }

    this.callbacks.onPortalEntered?.(nextDistrict);
    this.emitTelemetry();
  }

  /**
   * Unified Contiguous World & Multi-Threaded Physics Engine Step:
   * 1. Ticks active player physics, swept CCD, fluid buoyancy & XPBD soft bodies in the current district
   * 2. Ticks ALL 4 other minigame ecosystems simultaneously in the background so the entire world is alive
   * 3. Detects overland walking across any of the 4 Grand Promenade Causeways for zero-cut handover
   */
  private tickContiguousUnifiedWorld(dt: number) {
    this.physicsBridge?.setActiveDistrict(this.currentMode);
    // Standalone Capytorio mode: run ONLY the Capytorio factory & character loop; Forest Games remain paused
    if (this.currentMode === 'capytorio') {
      this.tickCapytorio(dt);
      return;
    }

    // Standalone Forest Games (Unified Island): run the 4 Forest mini-games only; Capytorio remains completely paused
    const fz = ZONE_LOCATIONS.fallguys;
    for (let i = 0; i < this.spinningObstacles.length; i++) {
      const obs = this.spinningObstacles[i];
      obs.mesh.rotation.y += obs.speed * dt;
      if (this.hammerWorldScratch[i]) {
        this.hammerWorldScratch[i].wx = fz.x + obs.mesh.position.x;
        this.hammerWorldScratch[i].wz = fz.z + obs.mesh.position.z;
        this.hammerWorldScratch[i].angleY = obs.mesh.rotation.y;
        this.hammerWorldScratch[i].angularSpeed = obs.speed;
      }
    }

    // Step background Forest mini-game areas on the unified island with distance striding
    this.bgDistrictFrameCounter = (this.bgDistrictFrameCounter + 1) & 0x3fffffff;
    const curZone = ZONE_LOCATIONS[this.currentMode];
    const hWx = curZone.x + this.heroLocalPos.x;
    const hWz = curZone.z + this.heroLocalPos.z;
    const camWx = this.camera.position.x;
    const camWz = this.camera.position.z;

    this.stepBgDistrictMode('sanctuary', this.sanctuaryGroup, dt, hWx, hWz, camWx, camWz);
    this.stepBgDistrictMode('spore', this.sporeGroup, dt, hWx, hWz, camWx, camWz);
    this.stepBgDistrictMode('runner', this.runnerGroup, dt, hWx, hWz, camWx, camWz);
    this.stepBgDistrictMode('fallguys', this.fallGuysGroup, dt, hWx, hWz, camWx, camWz);

    // Step player + active Forest mini-game
    if (this.currentMode === 'sanctuary') {
      this.tickSanctuary(dt);
    } else if (this.currentMode === 'spore') {
      this.tickSpore(dt);
    } else if (this.currentMode === 'runner') {
      this.tickRunner(dt);
    } else if (this.currentMode === 'fallguys') {
      this.tickFallGuys(dt);
    }

    // Synchronize XPBD soft-body visual compression on mushroom pads (zero per-frame string allocation)
    for (let i = 0; i < this.sanctuaryBuildingMeshes.length; i++) {
      const bm = this.sanctuaryBuildingMeshes[i];
      if (bm.userData?.buildingType === 'trampoline_pad') {
        let padId = bm.userData.softPadId as string | undefined;
        if (!padId) {
          padId = `pad_${bm.name.replace('building_', '')}`;
          bm.userData.softPadId = padId;
        }
        const comp = this.physicsBridge.getSoftPadCompression(padId);
        if (comp > 0.001) {
          const lateralPoisson = 1.0 / Math.sqrt(Math.max(0.55, 1.0 - comp));
          bm.scale.set(lateralPoisson, Math.max(0.58, 1.0 - comp), lateralPoisson);
        } else if (bm.scale.x !== 1 || bm.scale.y !== 1 || bm.scale.z !== 1) {
          bm.scale.set(1, 1, 1);
        }
      }
    }

    // Evaluate seamless overland district transition across the unified Forest island
    const activeZone = ZONE_LOCATIONS[this.currentMode];
    const heroWx = activeZone.x + this.heroLocalPos.x;
    const heroWy = this.heroLocalPos.y;
    const heroWz = activeZone.z + this.heroLocalPos.z;
    this.syncOverlandDistrictFromWorldPos(heroWx, heroWy, heroWz);
  }

  private stepBgDistrictMode(
    mode: PlayStyle,
    group: THREE.Group,
    dt: number,
    hWx: number,
    hWz: number,
    camWx: number,
    camWz: number
  ): void {
    if (this.currentMode === mode || !group.visible) {
      this.bgDistrictDtAccum[mode] = 0;
      return;
    }
    const zLoc = ZONE_LOCATIONS[mode];
    const dHeroSq = (hWx - zLoc.x) * (hWx - zLoc.x) + (hWz - zLoc.z) * (hWz - zLoc.z);
    const dCamSq = (camWx - zLoc.x) * (camWx - zLoc.x) + (camWz - zLoc.z) * (camWz - zLoc.z);
    const stride = computeDistrictTickStride(Math.min(dHeroSq, dCamSq));
    this.bgDistrictDtAccum[mode] += dt;
    if (this.bgDistrictFrameCounter % stride === 0) {
      const stepDt = Math.min(0.25, this.bgDistrictDtAccum[mode]);
      this.bgDistrictDtAccum[mode] = 0;
      if (mode === 'sanctuary') this.tickSanctuaryAmbientOnly(stepDt);
      else if (mode === 'spore') this.tickSporeEcosystemOnly(stepDt);
      else if (mode === 'runner') this.tickRunnerEcosystemOnly(stepDt);
      else if (mode === 'fallguys') this.tickFallGuysEcosystemOnly(stepDt);
    }
  }

  private tickSanctuaryAmbientOnly(dt: number) {
    for (let i = 0; i < this.sanctuaryCapys.length; i++) {
      const buddy = this.sanctuaryCapys[i];
      if (!buddy.capy.visible) continue;
      buddy.stateTimer -= dt;
      if (buddy.stateTimer <= 0) {
        buddy.stateTimer = 4 + this.proceduralPrng() * 5;
        const rad = 6.5 + this.proceduralPrng() * 19.5;
        const ang = this.proceduralPrng() * Math.PI * 2;
        let tx = Math.cos(ang) * rad;
        let tz = Math.sin(ang) * rad;
        if (Math.hypot(tx - CHRONO_PAD_X, tz - CHRONO_PAD_Z) < 4.8) {
          tx = -tx;
        }
        buddy.target.set(tx, 0, tz);
      }
      _tempVec3.subVectors(buddy.target, buddy.capy.position);
      if (_tempVec3.length() > 0.35) {
        _tempVec3.normalize();
        buddy.capy.position.addScaledVector(_tempVec3, 2.15 * dt);
        buddy.capy.rotation.y = Math.atan2(_tempVec3.x, _tempVec3.z);
        this.animateCapyLegs(buddy.capy, dt, 7, 1);
      }
    }
    this.tickHomePoolTapAndOverflow(dt);
  }

  private tickSporeEcosystemOnly(dt: number) {
    for (let i = 0; i < this.sporeOrbs.length; i++) {
      const orb = this.sporeOrbs[i];
      if (!orb.active) continue;
      orb.mesh.rotation.y += dt * 2.2;
    }
    for (let i = 0; i < this.sporeCritters.length; i++) {
      const critter = this.sporeCritters[i];
      if (!critter.active) continue;
      critter.changeDirTimer -= dt;
      if (critter.changeDirTimer <= 0) {
        critter.changeDirTimer = 2 + this.proceduralPrng() * 3;
        critter.vel.set(
          (this.proceduralPrng() - 0.5) * 6,
          0,
          (this.proceduralPrng() - 0.5) * 6
        );
      }
      critter.mesh.position.addScaledVector(critter.vel, dt);
      critter.mesh.position.x = THREE.MathUtils.clamp(critter.mesh.position.x, -32, 32);
      critter.mesh.position.z = THREE.MathUtils.clamp(critter.mesh.position.z, -32, 32);
      critter.mesh.rotation.y = Math.atan2(critter.vel.x, critter.vel.z);
      this.animateCapyLegs(critter.mesh, dt, 9);
    }
  }

  private syncCapytorioConfigMultipliers(): void {
    if (!this.capytorioEngine) return;
    const cCfg = this.proceduralConfig.districts.capytorio;
    const upgradeBoost = 1 + (Math.max(1, this.stats.upgrades.paddleSize) - 1) * 0.15;
    this.capytorioEngine.configCraftSpeedMult = cCfg.craftSpeedMultiplier * upgradeBoost;
    this.capytorioEngine.configBeltSpeedMult =
      cCfg.beltSpeedMultiplier * (1 + (Math.max(1, this.stats.upgrades.paddleSize) - 1) * 0.08);
    this.capytorioEngine.configOreRichnessMult = cCfg.oreRichnessMultiplier;
  }

  private tickRunnerEcosystemOnly(dt: number) {
    for (let i = 0; i < this.runnerHerdMeshes.length; i++) {
      if (!this.runnerHerdMeshes[i].visible) continue;
      this.animateCapyLegs(this.runnerHerdMeshes[i], dt, 10);
    }
  }

  private tickFallGuysEcosystemOnly(dt: number) {
    const seeSawTilt = this.physicsBridge.getSeeSawTiltAngle();
    for (let i = 0; i < this.seeSaws.length; i++) {
      this.seeSaws[i].mesh.rotation.z = seeSawTilt;
    }
    for (let i = 0; i < this.fallGuysRivals.length; i++) {
      const rival = this.fallGuysRivals[i];
      if (!rival.capy.visible) continue;
      rival.capy.position.z -= rival.speed * dt;
      rival.capy.position.x =
        rival.laneOffset + Math.sin(rival.capy.position.z * 0.35) * 1.1;
      this.animateCapyLegs(rival.capy, dt, 14);
      if (rival.capy.position.z < -60) {
        rival.capy.position.z = 0;
      }
    }
  }

  private tickSanctuary(dt: number) {
    this.syncDachshundVisibility();

    if (!this.spineInitialized) {
      this.resetDachshundTrail();
    }

    const totalNodes = this.snakeSegmentCount + 2;
    const cabNode = totalNodes - 1;

    const pool = this.homePool;
    const dPoolCenter = pool
      ? Math.hypot(this.heroLocalPos.x - pool.centerX, this.heroLocalPos.z - pool.centerZ)
      : 999;
    const inPoolBasin = pool
      ? dPoolCenter < pool.basinRadius - 0.32 &&
        this.heroLocalPos.y <= pool.waterMesh.position.y - 0.18
      : false;
    this.isSwimmingInPool = inPoolBasin || this.lastOceanFluidActive;

    // 1. Evaluate 3D foot sole ground contact BEFORE applying walking propulsion!
    this.evaluateFootContactsAndTraction();

    const swimSpeedMult = this.isSwimmingInPool ? 0.86 : 1.0;
    const speed = this.baseHeroSpeed * this.getEffectiveSpeedMultiplier() * swimSpeedMult;
    const lengthZoomFactor = 1 + Math.min(0.78, (this.snakeSegmentCount - 1) * 0.035);
    const camHeight = 6.8 * lengthZoomFactor;
    const camDist = 11.5 * lengthZoomFactor;

    const { forwardInput, walkDir, hasWalkIntent, tractionMult, effectiveSpeed } =
      this.applyPlayerMovementAndCamera(dt, speed, camHeight, camDist, true, true);

    const turnSens = this.settings.turnSensitivity || 1.0;
    const leaderIdx = this.isWalkingBackward ? cabNode : 0;
    const prevLeaderX = this.isWalkingBackward ? this.spineX[cabNode] : this.heroLocalPos.x;
    const prevLeaderZ = this.isWalkingBackward ? this.spineZ[cabNode] : this.heroLocalPos.z;

    const airborneInSanctuary =
      !this.isGrounded && !this.isSwimmingInPool && this.suspendedFootTestHeight === null;
    if (airborneInSanctuary) {
      // Subtle aerodynamic drag + gentle mid-air directional control while preserving forward leap arc
      const airDamp = Math.exp(-0.85 * dt);
      this.heroVelocity.x *= airDamp;
      this.heroVelocity.z *= airDamp;
      if (hasWalkIntent && !this.isWalkingBackward) {
        const steerYaw = this.settings.cameraFollowBehind
          ? this.heroYaw - this.moveInput.x * 1.4 * turnSens * dt
          : Math.atan2(this.moveInput.x, this.moveInput.z);
        this.heroYaw = steerYaw;
        this.heroCapy.rotation.y = steerYaw;
        this.heroVelocity.x += Math.sin(steerYaw) * speed * 1.6 * dt;
        this.heroVelocity.z += Math.cos(steerYaw) * speed * 1.6 * dt;
      }
    }

    if (this.isWalkingBackward) {
      // BACKWARD WALKING: Back hindquarters (Caboose) IS the leader! Steer & propel cabNode directly.
      if (Math.abs(this.moveInput.x) > 0.02 && tractionMult > 0) {
        this.spineYaw[cabNode] += this.moveInput.x * 2.1 * turnSens * dt;
      }
      const cabYaw = this.spineYaw[cabNode];
      const cabVx = Math.sin(cabYaw) * forwardInput * effectiveSpeed;
      const cabVz = Math.cos(cabYaw) * forwardInput * effectiveSpeed;
      this.spineX[cabNode] += (cabVx + this.heroVelocity.x) * dt;
      this.spineZ[cabNode] += (cabVz + this.heroVelocity.z) * dt;
    } else {
      // FORWARD WALKING: Front Hero Capybara (node 0) IS the leader.
      if (this.settings.cameraFollowBehind) {
        if (Math.abs(this.moveInput.x) > 0.02 && tractionMult > 0) {
          this.heroYaw -= this.moveInput.x * 2.6 * turnSens * dt;
        } else if (
          Math.abs(-this.moveInput.z) > 0.04 &&
          tractionMult > 0 &&
          this.settings.mouselookEnabled !== false &&
          (this.mouselookLocked || performance.now() - this.mouselookLastActiveTimeMs < 2400)
        ) {
          this.heroYaw = dampShortestAngle(this.heroYaw, this.surfaceCamYaw, 9.0 * turnSens, dt);
        }
        const moveVx = Math.sin(this.heroYaw) * forwardInput * effectiveSpeed;
        const moveVz = Math.cos(this.heroYaw) * forwardInput * effectiveSpeed;
        this.heroLocalPos.x += (moveVx + this.heroVelocity.x) * dt;
        this.heroLocalPos.z += (moveVz + this.heroVelocity.z) * dt;
      } else {
        const moveVx = this.moveInput.x * effectiveSpeed;
        const moveVz = this.moveInput.z * effectiveSpeed;
        this.heroLocalPos.x += (moveVx + this.heroVelocity.x) * dt;
        this.heroLocalPos.z += (moveVz + this.heroVelocity.z) * dt;
        if (hasWalkIntent && tractionMult > 0) {
          this.heroYaw = Math.atan2(this.moveInput.x, this.moveInput.z);
        }
      }
      this.heroCapy.rotation.y = this.heroYaw;
    }

    const activeLeaderX = this.isWalkingBackward ? this.spineX[cabNode] : this.heroLocalPos.x;
    const activeLeaderY = this.isWalkingBackward ? this.spineY[cabNode] : this.heroLocalPos.y;
    const activeLeaderZ = this.isWalkingBackward ? this.spineZ[cabNode] : this.heroLocalPos.z;

    // 2. Step Rapier3D Wasm + Shallow-Water Fluid Buoyancy + XPBD Soft-Body Pads at ACTIVE leader!
    if (this.suspendedFootTestHeight !== null) {
      this.heroLocalPos.y = this.suspendedFootTestHeight;
      this.spineY[cabNode] = this.suspendedFootTestHeight;
      this.heroVelocity.set(0, 0, 0);
      this.isGrounded = false;
      this.lastOceanFluidActive = false;
    } else {
      const gravityScale =
        (this.activeBiome?.gravityMultiplier ?? 1.0) *
        (this.proceduralConfig.player.gravityScale ?? 1.0);
      const hasWings = this.stats.activeMutations.includes('wings');
      const heroJumpScale =
        (this.activeHeroSpec?.jumpMultiplier ?? 1.0) *
        (hasWings ? 1.15 : 1.0) *
        (this.proceduralConfig.player.jumpImpulseMultiplier ?? 1.0);
      const wasAirborne = !this.isGrounded;
      const prevVy = this.heroVelocity.y;
      const canJumpSanctuary =
        this.coyoteGroundedTimer > 0 ||
        this.groundedFeetCount > 0 ||
        this.isSwimmingInPool ||
        this.isGrounded;

      let jumpImpulseY = 0;
      if (this.isJumping) {
        if (canJumpSanctuary) {
          // Crisp realistic hop (~1.0–1.45m peak under g=24) with true forward leap propulsion along heading!
          const dampedJumpScale = 1 + (heroJumpScale - 1) * 0.42;
          jumpImpulseY =
            (6.4 + Math.min(1.1, (this.stats.upgrades.bounciness - 1) * 0.35)) * dampedJumpScale;
          const launchYaw = this.isWalkingBackward ? this.spineYaw[cabNode] : this.heroYaw;
          const leapDir = this.isWalkingBackward ? -1 : 1;
          const leapSpeed = hasWalkIntent ? Math.max(speed * 1.18, 7.2) : Math.max(speed * 0.9, 5.8);
          this.heroVelocity.x = Math.sin(launchYaw) * leapSpeed * leapDir;
          this.heroVelocity.z = Math.cos(launchYaw) * leapSpeed * leapDir;
          this.isGrounded = false;
          this.coyoteGroundedTimer = 0;
          this.heroSoftSquashVel -= 1.5;
          AudioService.playJump();
        }
        this.isJumping = false;
      }

      _charStepInputScratch.wx = prevLeaderX;
      _charStepInputScratch.wy = activeLeaderY;
      _charStepInputScratch.wz = prevLeaderZ;
      _charStepInputScratch.vx = 0;
      _charStepInputScratch.vy = this.heroVelocity.y;
      _charStepInputScratch.vz = 0;
      _charStepInputScratch.desiredMoveVx = (activeLeaderX - prevLeaderX) / Math.max(0.001, dt);
      _charStepInputScratch.desiredMoveVz = (activeLeaderZ - prevLeaderZ) / Math.max(0.001, dt);
      _charStepInputScratch.radius = leaderIdx === cabNode ? 0.54 : 0.68;
      _charStepInputScratch.halfHeight = 0.25;
      _charStepInputScratch.jumpImpulseY = jumpImpulseY;
      _charStepInputScratch.gravityScale = gravityScale;
      _charStepInputScratch.dt = dt;
      const physStep = this.physicsBridge.stepContiguousCharacterAndWorld(
        _charStepInputScratch,
        0,
        this.hammerWorldScratch
      );
      this.lastOceanFluidActive = physStep.inFluid;
      const leaderPoolDist = pool
        ? Math.hypot(activeLeaderX - pool.centerX, activeLeaderZ - pool.centerZ)
        : 999;
      const leaderInPool = pool ? leaderPoolDist < pool.basinRadius - 0.32 : false;
      this.isSwimmingInPool =
        inPoolBasin ||
        (leaderInPool && Boolean(pool && activeLeaderY <= pool.waterMesh.position.y - 0.18)) ||
        (!leaderInPool && physStep.inFluid);

      if (leaderInPool && pool) {
        const targetPoolY =
          pool.waterMesh.position.y -
          0.34 +
          Math.sin(performance.now() * 0.0045) * 0.035;
        this.heroVelocity.y -= 24 * gravityScale * dt;
        const nextY = activeLeaderY + this.heroVelocity.y * dt;
        if (nextY <= targetPoolY) {
          this.spineY[leaderIdx] = targetPoolY;
          if (!this.isWalkingBackward) this.heroLocalPos.y = targetPoolY;
          this.heroVelocity.y = 0;
          if (this.heroDashActiveTimer <= 0) {
            this.heroVelocity.x = 0;
            this.heroVelocity.z = 0;
          } else {
            const dDecay = Math.exp(-4.5 * dt);
            this.heroVelocity.x *= dDecay;
            this.heroVelocity.z *= dDecay;
          }
          this.isGrounded = true;
          this.isSwimmingInPool = true;
          this.coyoteGroundedTimer = 0.14;
          if (this.isGroundPounding) {
            this.handleGroundPoundImpact(activeLeaderX, targetPoolY, activeLeaderZ, true);
          }
        } else {
          this.spineY[leaderIdx] = nextY;
          if (!this.isWalkingBackward) this.heroLocalPos.y = nextY;
          this.isGrounded = false;
          this.isSwimmingInPool = nextY <= pool.waterMesh.position.y - 0.18;
          this.coyoteGroundedTimer = Math.max(0, this.coyoteGroundedTimer - dt);
        }
      } else {
        this.spineY[leaderIdx] = physStep.wy;
        if (!this.isWalkingBackward) this.heroLocalPos.y = physStep.wy;
        this.heroVelocity.y = physStep.vy;
        if (physStep.grounded || physStep.inFluid) {
          this.coyoteGroundedTimer = 0.14;
        } else {
          this.coyoteGroundedTimer = Math.max(0, this.coyoteGroundedTimer - dt);
        }
        if (physStep.grounded) {
          this.isGrounded = true;
          if (this.heroDashActiveTimer <= 0) {
            this.heroVelocity.x = 0;
            this.heroVelocity.z = 0;
          } else {
            const dDecay = Math.exp(-4.5 * dt);
            this.heroVelocity.x *= dDecay;
            this.heroVelocity.z *= dDecay;
          }
          if (wasAirborne && prevVy < -3.0) {
            this.heroSoftSquashVel += Math.min(2.2, -prevVy * 0.16);
          }
          if (this.isGroundPounding) {
            this.handleGroundPoundImpact(
              activeLeaderX,
              physStep.wy,
              activeLeaderZ,
              physStep.inFluid
            );
          }
        } else if (this.isGroundPounding && physStep.inFluid) {
          this.handleGroundPoundImpact(activeLeaderX, physStep.wy, activeLeaderZ, true);
        }
        if (physStep.trampolineBoostY > 0) {
          // Gentle joyful Sanctuary mushroom hop (~1.4–2.1m high) with forward leap arc (zero sky-rocket disconnect)
          this.isGroundPounding = false;
          this.coyoteGroundedTimer = 0;
          const clampedHopVy = Math.min(9.8, Math.max(7.8, physStep.trampolineBoostY * 0.52));
          this.heroVelocity.y = clampedHopVy;
          const launchYaw = this.isWalkingBackward ? this.spineYaw[cabNode] : this.heroYaw;
          const leapDir = this.isWalkingBackward ? -1 : 1;
          this.heroVelocity.x = Math.sin(launchYaw) * Math.max(speed * 0.92, 5.8) * leapDir;
          this.heroVelocity.z = Math.cos(launchYaw) * Math.max(speed * 0.92, 5.8) * leapDir;
          this.isGrounded = false;
          this.heroSoftSquashVel -= 1.8;
          AudioService.playJump();
          this.awardProgress(1, 'sanctuary', this.bestSnakeSegments * 10);
          this.registerArcadeCombo('Mushroom Bounce!');
          this.callbacks.onBountyEvent?.('mushroom_bounce', 1);
          this.callbacks.onModeNotification?.('XPBD Soft-Body Mushroom Bounce! +1 Spore DNA!');
        }
      }
    }

    // Active Sanctuary yuzu_orchard building perk: periodic ripe citrus auto-drop
    const orchardLvl = this.getBuildingLevelSum('yuzu_orchard');
    if (orchardLvl > 0) {
      this.orchardAutoDropTimer += dt;
      const dropInterval = Math.max(4, 14 - orchardLvl * 1.5);
      if (this.orchardAutoDropTimer >= dropInterval) {
        this.orchardAutoDropTimer = 0;
        let dropped = false;
        for (let t = 0; t < this.sanctuaryTrees.length && !dropped; t++) {
          const tree = this.sanctuaryTrees[t];
          if (tree.varietyIndex !== this.activeHeadOrangeIndex) continue;
          for (let s = 0; s < tree.slots.length; s++) {
            const slot = tree.slots[s];
            if (slot.growth >= 0.72) {
              const wx = tree.x + slot.localOffset.x;
              const wy = Math.max(tree.fruitRadius + 0.35, slot.localOffset.y);
              const wz = tree.z + slot.localOffset.z;
              const ang = Math.atan2(slot.localOffset.z, slot.localOffset.x);
              this.spawnPhysicsFruit(
                wx,
                wy,
                wz,
                Math.cos(ang) * 1.2,
                0.7,
                Math.sin(ang) * 1.2,
                tree.fruitRadius,
                tree.varietyIndex,
                false,
                0.08
              );
              slot.growth = 0.06;
              this.worldEnv.applyProceduralFruitGrowthVisuals(
                slot,
                HEAD_ORANGE_VARIETIES[tree.varietyIndex]?.colorHex ?? 0xff7a00
              );
              dropped = true;
              break;
            }
          }
        }
        if (!dropped) {
          for (let b = 0; b < this.stats.buildings.length; b++) {
            const bld = this.stats.buildings[b];
            if (bld.type === 'yuzu_orchard') {
              const ang = this.proceduralPrng() * Math.PI * 2;
              this.spawnPhysicsFruit(
                bld.x + Math.cos(ang) * 1.5,
                2.2,
                bld.z + Math.sin(ang) * 1.5,
                Math.cos(ang) * 1.1,
                0.9,
                Math.sin(ang) * 1.1,
                0.24,
                this.activeHeadOrangeIndex,
                false,
                0.08
              );
              break;
            }
          }
        }
      }
    } else {
      this.orchardAutoDropTimer = 0;
    }

    // Check hot_spring building presence for buddy attraction
    let hotSpringRef: { x: number; z: number } | null = null;
    for (let b = 0; b < this.stats.buildings.length; b++) {
      if (this.stats.buildings[b].type === 'hot_spring') {
        hotSpringRef = this.stats.buildings[b];
        break;
      }
    }

    // Ambient Capybara buddies wandering around the orchard (or basking near hot_spring)
    for (let i = 0; i < this.sanctuaryCapys.length; i++) {
      const buddy = this.sanctuaryCapys[i];
      if (!buddy.capy.visible) continue;
      buddy.stateTimer -= dt;
      if (buddy.stateTimer <= 0) {
        buddy.stateTimer = 4 + this.proceduralPrng() * 5;
        if (hotSpringRef && this.proceduralPrng() < 0.48) {
          const ang = this.proceduralPrng() * Math.PI * 2;
          const r = 2.0 + this.proceduralPrng() * 1.8;
          buddy.target.set(
            hotSpringRef.x + Math.cos(ang) * r,
            0,
            hotSpringRef.z + Math.sin(ang) * r
          );
        } else {
          const rad = 6.5 + this.proceduralPrng() * 19.5;
          const ang = this.proceduralPrng() * Math.PI * 2;
          buddy.target.set(Math.cos(ang) * rad, 0, Math.sin(ang) * rad);
        }
      }
      _tempVec3.subVectors(buddy.target, buddy.capy.position);
      if (_tempVec3.length() > 0.35) {
        _tempVec3.normalize();
        buddy.capy.position.addScaledVector(_tempVec3, 2.15 * dt);
        buddy.capy.rotation.y = Math.atan2(_tempVec3.x, _tempVec3.z);
        this.animateCapyLegs(buddy.capy, dt, 7, 1);
      } else {
        this.resetCapyLegs(buddy.capy, dt);
      }
    }

    // 3. Solve Bidirectional Solid-Rod Spine, True Back-Led Backward Walking & Multi-Body Non-Clipping!
    this.solveArticulatedSpineAndSolidCollisions(dt, forwardInput, speed);

    const movedLeaderDist = this.isWalkingBackward
      ? Math.hypot(this.spineX[cabNode] - prevLeaderX, this.spineZ[cabNode] - prevLeaderZ)
      : Math.hypot(this.heroLocalPos.x - prevLeaderX, this.heroLocalPos.z - prevLeaderZ);
    this.lastSanctuaryLeaderDisp = movedLeaderDist;

    const isAirborneSearch = !this.isGrounded && !this.isSwimmingInPool;
    const shouldAnimateSpineFeet =
      movedLeaderDist > 0.0018 || (hasWalkIntent && (isAirborneSearch || this.isSwimmingInPool));

    if (shouldAnimateSpineFeet || (hasWalkIntent && !this.isStuckNoFooting && movedLeaderDist > 0.0008)) {
      this.animateCapyLegs(
        this.heroCapy,
        dt,
        this.isWalkingBackward ? 12 : 14,
        walkDir,
        movedLeaderDist,
        hasWalkIntent,
        isAirborneSearch,
        this.isSwimmingInPool
      );
    } else {
      this.resetCapyLegs(this.heroCapy, dt);
    }

    if (this.suspendedFootTestHeight === null) {
      const fwdX = Math.sin(this.heroYaw) * 0.45;
      const fwdZ = Math.cos(this.heroYaw) * 0.45;
      const fY = this.getSupportSurfaceY(this.heroLocalPos.x + fwdX, this.heroLocalPos.z + fwdZ);
      const rY = this.getSupportSurfaceY(this.heroLocalPos.x - fwdX, this.heroLocalPos.z - fwdZ);
      const terrainPitch = computeTerrainPitchAngle(fY, rY, 0.9, 0.38);
      const neckHoriz = Math.max(
        0.35,
        Math.hypot(this.spineX[0] - this.spineX[1], this.spineZ[0] - this.spineZ[1])
      );
      const jumpPitch =
        !this.isGrounded && Math.abs(this.heroVelocity.y) > 0.3
          ? THREE.MathUtils.clamp(-this.heroVelocity.y * 0.038, -0.34, 0.34)
          : computeTerrainPitchAngle(this.spineY[0], this.spineY[1], neckHoriz, 0.36);
      this.heroCapy.rotation.order = 'YXZ';
      this.heroCapy.rotation.x = Math.abs(jumpPitch) > Math.abs(terrainPitch) ? jumpPitch : terrainPitch;
    } else {
      this.heroCapy.rotation.x = 0;
    }

    this.recordSnakeBreadcrumb();
    this.updateDachshundTransforms(
      dt,
      shouldAnimateSpineFeet || (hasWalkIntent && !this.isStuckNoFooting && movedLeaderDist > 0.0008),
      walkDir,
      movedLeaderDist
    );

    // Refresh foot contact telemetry after final segment & limb poses are applied
    this.evaluateFootContactsAndTraction();

    // 4. Tick 3D falling/bouncing/rolling fruits, mouth-size check, and Home Pool tap-wash & overflow splash mess!
    this.tickPhysicsFruitsAndMouthCheck(dt);
    this.tickHomePoolTapAndOverflow(dt);

    this.spineX[0] = this.heroLocalPos.x;
    this.spineZ[0] = this.heroLocalPos.z;

    this.updateWorldHeroAndCamera(dt, camHeight, camDist);

    const inHomePool = Boolean(
      pool &&
        Math.hypot(this.heroLocalPos.x - pool.centerX, this.heroLocalPos.z - pool.centerZ) <
          pool.basinRadius - 0.32
    );
    const swimWaterY =
      inHomePool && pool
        ? pool.waterMesh.position.y
        : this.lastOceanFluidActive
          ? this.heroLocalPos.y + 0.34
          : this.heroLocalPos.y;
    const sanctuaryZone = ZONE_LOCATIONS[this.currentMode];
    this.applyHeroSkeletalAndAnatomyTick(
      dt,
      this.heroVelocity.x,
      this.heroVelocity.z,
      isAirborneSearch,
      this.isSwimmingInPool,
      hasWalkIntent,
      walkDir,
      false,
      !this.isSwimmingInPool
    );
    this.applyHeroWaterSwimEffects(
      this.isSwimmingInPool,
      movedLeaderDist > 0.002,
      dt,
      sanctuaryZone.x + this.heroLocalPos.x,
      sanctuaryZone.z + this.heroLocalPos.z,
      swimWaterY,
      swimWaterY - this.heroLocalPos.y,
      this.heroCapy.scale.y || 1.0,
      this.heroCapy.scale.x || 1.0,
      this.heroCapy.scale.y || 1.0,
      this.heroCapy.scale.z || 1.0,
      false
    );
  }

  // --- 2. SPORE EVOLUTION LAGOON TICK (CONTIGUOUS WALK-IN / SWIM-OUT) ---
  private tickSpore(dt: number) {
    const zone = ZONE_LOCATIONS.spore;
    const sCfg = this.proceduralConfig.districts.spore;
    const growthMult = sCfg.growthRateMultiplier;
    const hasGlowTail = this.stats.activeMutations.includes('glow_tail');
    const hasShell = this.stats.activeMutations.includes('shell');
    if (this.sporeDashCooldown > 0) this.sporeDashCooldown -= dt;

    let speed = this.baseHeroSpeed * 1.15 * this.getEffectiveSpeedMultiplier();
    let dashVx = 0;
    let dashVz = 0;
    if (this.isJumping && this.sporeDashCooldown <= 0) {
      this.sporeDashCooldown = (hasGlowTail ? 0.6 : 1.0) * sCfg.dashCooldownSec;
      this.isJumping = false;
      AudioService.playChomp();
      speed *= 2.1;
      dashVx = Math.sin(this.heroYaw) * 16.0;
      dashVz = Math.cos(this.heroYaw) * 16.0;
    } else if (this.isJumping) {
      this.isJumping = false;
    }

    const heroScale = Math.min(2.6, 0.85 + Math.log10(Math.max(10, this.sporeMass)) * 0.48);
    this.heroCapy.scale.setScalar(heroScale);

    const prevLx = this.heroLocalPos.x;
    const prevLz = this.heroLocalPos.z;
    this.applyPlayerMovementAndCamera(dt, speed, 7.5 + heroScale * 2.2, 11.0 + heroScale * 1.8);

    // applyPlayerMovementAndCamera already integrated heroVelocity.x/z into heroLocalPos; subtract it so
    // PhysicsWorldBridge does not double-integrate knockback alongside vx/vz.
    const desiredVx =
      (this.heroLocalPos.x - prevLx) / Math.max(0.001, dt) - this.heroVelocity.x + dashVx;
    const desiredVz =
      (this.heroLocalPos.z - prevLz) / Math.max(0.001, dt) - this.heroVelocity.z + dashVz;

    // Step contiguous physics with Shallow-Water Lagoon Buoyancy & NW Promenade Causeway continuity
    _charStepInputScratch.wx = zone.x + prevLx;
    _charStepInputScratch.wy = this.heroLocalPos.y;
    _charStepInputScratch.wz = zone.z + prevLz;
    _charStepInputScratch.vx = this.heroVelocity.x;
    _charStepInputScratch.vy = this.heroVelocity.y;
    _charStepInputScratch.vz = this.heroVelocity.z;
    _charStepInputScratch.desiredMoveVx = desiredVx;
    _charStepInputScratch.desiredMoveVz = desiredVz;
    _charStepInputScratch.radius = 0.68;
    _charStepInputScratch.halfHeight = 0.25;
    _charStepInputScratch.jumpImpulseY = 0;
    _charStepInputScratch.gravityScale = this.proceduralConfig.player.gravityScale ?? 1.0;
    _charStepInputScratch.dt = dt;
    const phys = this.physicsBridge.stepContiguousCharacterAndWorld(
      _charStepInputScratch,
      0,
      this.hammerWorldScratch
    );

    this.heroLocalPos.set(phys.wx - zone.x, phys.wy, phys.wz - zone.z);
    this.heroVelocity.set(phys.vx, phys.vy, phys.vz);
    this.isSwimmingInPool = phys.inFluid;

    const magnetRad = this.getEffectiveMagnetRadius() * heroScale;
    for (let i = 0; i < this.sporeOrbs.length; i++) {
      const orb = this.sporeOrbs[i];
      if (!orb.active) continue;
      orb.mesh.rotation.y += dt * 2.5;
      const orbEval = evaluateSporeOrbPickupInto(
        _sporeOrbPickupScratch,
        this.heroLocalPos.x,
        this.heroLocalPos.z,
        orb.mesh.position.x,
        orb.mesh.position.z,
        heroScale,
        magnetRad,
        orb.value,
        orb.isDna,
        growthMult
      );
      if (orbEval.shouldMagnetPull) {
        _tempVec3.subVectors(this.heroLocalPos, orb.mesh.position).normalize();
        orb.mesh.position.addScaledVector(_tempVec3, 14 * dt);
      }
      if (orbEval.collected) {
        this.sporeMass += orbEval.massGain;
        this.sporeDnaEarned += orbEval.dnaGain;
        AudioService.playCoin();
        this.awardProgress(orbEval.dnaGain, 'spore', Math.round(this.sporeMass));
        if (orb.isDna) {
          this.registerArcadeCombo('DNA Plankton');
          this.callbacks.onBountyEvent?.('spore_chomp', 1);
        }
        const angle = this.proceduralPrng() * Math.PI * 2;
        const rad = 4 + this.proceduralPrng() * 28;
        orb.mesh.position.set(Math.cos(angle) * rad, 0.45, Math.sin(angle) * rad);
      }
    }

    for (let i = 0; i < this.sporeCritters.length; i++) {
      const critter = this.sporeCritters[i];
      if (!critter.active) continue;
      critter.changeDirTimer -= dt;
      if (critter.changeDirTimer <= 0) {
        critter.changeDirTimer = 2 + this.proceduralPrng() * 3;
        critter.vel.set(
          (this.proceduralPrng() - 0.5) * 6,
          0,
          (this.proceduralPrng() - 0.5) * 6
        );
      }
      critter.mesh.position.addScaledVector(critter.vel, dt);
      critter.mesh.position.x = THREE.MathUtils.clamp(critter.mesh.position.x, -32, 32);
      critter.mesh.position.z = THREE.MathUtils.clamp(critter.mesh.position.z, -32, 32);
      critter.mesh.rotation.y = Math.atan2(critter.vel.x, critter.vel.z);
      this.animateCapyLegs(critter.mesh, dt, 10);

      const critterEval = evaluateSporeCritterCollisionInto(
        _sporeCritterCollisionScratch,
        this.heroLocalPos.x,
        this.heroLocalPos.z,
        critter.mesh.position.x,
        critter.mesh.position.z,
        heroScale,
        critter.scale,
        growthMult,
        hasShell,
        this.sporeLargeCritterKnockbackCd
      );
      if (critterEval.outcome === 'eat') {
        AudioService.playChomp();
        this.sporeMass += critterEval.massGain;
        this.sporeDnaEarned += critterEval.dnaGain;
        this.awardProgress(critterEval.dnaGain, 'spore', Math.round(this.sporeMass));
        this.registerArcadeCombo('Spore Chomp!');
        this.callbacks.onBountyEvent?.('spore_chomp', 1);
        this.callbacks.onModeNotification?.('Chomped Spore Critter! +18 Mass & +5 DNA!');
        const ang = this.proceduralPrng() * Math.PI * 2;
        critter.mesh.position.set(Math.cos(ang) * 26, 0, Math.sin(ang) * 26);
      } else if (critterEval.outcome === 'knockback') {
        this.sporeLargeCritterKnockbackCd = 0.9;
        this.heroVelocity.x += critterEval.knockbackVx;
        this.heroVelocity.z += critterEval.knockbackVz;
        AudioService.playSplash();
        this.addCameraTrauma(0.28);
        this.callbacks.onModeNotification?.(
          hasShell
            ? 'Apex Predator deflected by Armored Shell!'
            : 'Too small for that predator — eat plankton to grow bigger!'
        );
      }
    }

    this.updateWorldHeroAndCamera(dt, 7.5 + heroScale * 2.2, 11.0 + heroScale * 1.8);
    this.tickHeroAnatomyOverlayForSubMode(dt);
  }

  /**
   * Shared zero-allocation water entry leap + plop splash, head-only swimming buoyancy,
   * exit leap, and wet-dog fur shake visual/VFX/audio controller for both Capytorio and Forest Games.
   */
  private applyHeroWaterSwimEffects(
    inWater: boolean,
    isMoving: boolean,
    dt: number,
    heroWx: number,
    heroWz: number,
    waterSurfaceWorldY: number,
    waterSurfaceOffsetY: number,
    heroScale: number,
    baseScaleX: number = heroScale,
    baseScaleY: number = heroScale,
    baseScaleZ: number = heroScale,
    animateSwimPaddle: boolean = true
  ): void {
    const swim = stepWaterSwimAnimation(
      this.heroWaterSwimState,
      inWater,
      isMoving,
      dt,
      waterSurfaceOffsetY,
      heroScale
    );

    if (swim.eventEnterJump) {
      AudioService.playJump();
    }
    if (swim.eventPlopSplash) {
      AudioService.playWaterPlop();
      this.vfxEngine?.emitBurst(heroWx, waterSurfaceWorldY + 0.06, heroWz, 'water_splash', 18, 0xbae6fd);
      this.vfxEngine?.emitBurst(heroWx, waterSurfaceWorldY + 0.04, heroWz, 'water_splash', 8, 0x38bdf8);
    }
    if (swim.eventWakeSplash) {
      const wakeWx = heroWx - Math.sin(this.heroYaw) * 0.42 * heroScale;
      const wakeWz = heroWz - Math.cos(this.heroYaw) * 0.42 * heroScale;
      this.vfxEngine?.emitBurst(wakeWx, waterSurfaceWorldY + 0.03, wakeWz, 'water_splash', 3, 0xbae6fd);
    }
    if (swim.eventExitJump) {
      AudioService.playJump();
      AudioService.playSplash();
      this.vfxEngine?.emitBurst(heroWx, waterSurfaceWorldY + 0.08, heroWz, 'water_splash', 12, 0x7dd3fc);
    }
    if (swim.eventShakeStart) {
      AudioService.playFurShake();
    }
    if (swim.eventShakeDroplets) {
      this.vfxEngine?.emitBurst(
        heroWx,
        this.heroCapy.position.y + 0.78 * heroScale,
        heroWz,
        'water_splash',
        6,
        0xe0f2fe
      );
    }

    if (animateSwimPaddle && swim.phase === 'swimming') {
      this.animateCapyLegs(
        this.heroCapy,
        dt,
        isMoving ? 14 : 6,
        1,
        undefined,
        true,
        false,
        true
      );
    }

    this.heroCapy.rotation.order = 'YXZ';
    if (swim.phase !== 'dry') {
      this.heroCapy.position.y += swim.offsetY;
      this.heroCapy.rotation.x += swim.pitchRad;
      this.heroCapy.rotation.z += swim.rollRad;
      if (swim.phase === 'shaking_off' && swim.rollRad !== 0) {
        // Pivot the axial roll around the spine/head centerline (y ≈ 0.92 * scale)
        // so the body rolls smoothly like a wet dog without swinging the head side-to-side.
        const pivotShift = Math.sin(swim.rollRad) * 0.92 * heroScale;
        this.heroCapy.position.x += pivotShift * Math.cos(this.heroYaw);
        this.heroCapy.position.z -= pivotShift * Math.sin(this.heroYaw);
      }
      if (this.heroCapy.userData.head) {
        this.heroCapy.userData.head.rotation.x = swim.headPitchRad;
        this.heroCapy.userData.head.rotation.z = swim.headRollRad;
      }
      if (this.heroCapy.userData.lodTier >= 2) {
        this.heroCapy.userData.earL.rotation.z = -0.32 + swim.earFlapRad;
        this.heroCapy.userData.earR.rotation.z = 0.32 - swim.earFlapRad;
      }
      if (swim.squashY !== 1) {
        const invSqrtSq = 1 / Math.sqrt(Math.max(0.5, swim.squashY));
        this.heroCapy.scale.set(
          baseScaleX * invSqrtSq,
          baseScaleY * swim.squashY,
          baseScaleZ * invSqrtSq
        );
      } else {
        this.heroCapy.scale.set(baseScaleX, baseScaleY, baseScaleZ);
      }
    } else {
      if (this.heroCapy.userData.head) {
        this.heroCapy.userData.head.rotation.x = 0;
        this.heroCapy.userData.head.rotation.z = 0;
      }
      this.heroCapy.scale.set(baseScaleX, baseScaleY, baseScaleZ);
    }
  }

  /**
   * Emergency/abort safe surface eject for underground belt transit: guarantees the Capybara
   * immediately returns to a clear, dry walkable surface tile with `heroCapy.visible = true`
   * if the exit tunnel is deconstructed, rotated, or escaped mid-transit.
   */
  private popHeroSafelyToCapytorioSurface(preferredLocalX: number, preferredLocalZ: number): void {
    this.capytorioController?.popHeroSafelyToCapytorioSurface(preferredLocalX, preferredLocalZ);
  }

  // --- 3. CAPYTORIO INFINITE FACTORY TICK (CONVEYOR GLIDE, AUTO-COLLECT & 3D INSTANCED SYNC) ---
  private tickCapytorio(dt: number) {
    this.capytorioController?.tickCapytorio(dt);
  }

  /**
   * Zero-allocation sub-stepped 3-pass collision resolver preventing the player capybara from
   * clipping through solid Capytorio factory buildings and the parked UFO hull while allowing
   * smooth squeezing through sideways and diagonal gaps between adjacent buildings.
   */
  private resolveCapytorioHeroCollisions(originX: number, originZ: number, prevLocalX: number = this.heroLocalPos.x, prevLocalZ: number = this.heroLocalPos.z): void {
    this.capytorioController?.resolveCapytorioHeroCollisions(originX, originZ, prevLocalX, prevLocalZ);
  }

  // --- 4. NUMBER STAMPEDE TICK (BOUNDED CIRCUIT WITH SIDE RETURN BOARDWALKS) ---
  private tickRunner(dt: number) {
    const zone = ZONE_LOCATIONS.runner;
    const prevLx = this.heroLocalPos.x;
    let prevLz = this.heroLocalPos.z;

    const onBoostTrack =
      Math.abs(this.heroLocalPos.x) <= 4.35 &&
      this.heroLocalPos.z <= 2.5 &&
      this.heroLocalPos.z >= -86.0 &&
      this.moveInput.z <= 0.3;

    if (onBoostTrack) {
      if (this.pointerTargetX !== null) {
        const targetX = THREE.MathUtils.clamp(this.pointerTargetX * 5.6, -6.5, 6.5);
        this.heroLocalPos.x = THREE.MathUtils.lerp(
          this.heroLocalPos.x,
          targetX,
          1 - Math.exp(-15 * dt)
        );
      } else {
        const steerSpeed = 13.5 * this.getEffectiveSpeedMultiplier();
        this.heroLocalPos.x += this.moveInput.x * steerSpeed * dt;
      }

      const speed = this.runnerSpeed * (1 + Math.min(0.45, this.runnerDistance / 1500));
      this.runnerDistance += speed * dt;
      this.heroLocalPos.z -= speed * dt;

      const steerYaw = this.settings.cameraFollowBehind ? -this.moveInput.x * 0.22 : 0;
      this.heroYaw = Math.PI + steerYaw;
      this.heroCapy.rotation.y = this.heroYaw;
      this.animateCapyLegs(this.heroCapy, dt, 18);

      // Bounded circuit turnaround at localZ <= -85.5: refresh math gates & loop cleanly to track head (z = 0)!
      if (this.heroLocalPos.z <= -85.5) {
        this.heroLocalPos.z = 0.0;
        prevLz = 0.0;
        this.refreshRunnerCircuitGates();
      }
    } else {
      // Free 2D walking on the east/west wooden boardwalks & north forecourt back to SW Causeway!
      const walkSpeed = 10.5 * this.getEffectiveSpeedMultiplier();
      this.applyPlayerMovementAndCamera(dt, walkSpeed, 6.2, 10.2);
    }

    const hasWings = this.stats.activeMutations.includes('wings');
    const hasShell = this.stats.activeMutations.includes('shell');
    const jumpBoost =
      (hasWings ? 1.18 : 1.0) *
      (this.proceduralConfig.player.jumpImpulseMultiplier ?? 1.0);
    const runnerDashVx = this.heroDashActiveTimer > 0 ? this.heroDashDirX * 14.5 : 0;
    const runnerDashVz = this.heroDashActiveTimer > 0 ? this.heroDashDirZ * 14.5 : 0;
    const canJumpRunner = this.coyoteGroundedTimer > 0 || this.isGrounded;
    const jumpImpRunner = this.isJumping && canJumpRunner ? 10.0 * jumpBoost : 0;
    if (jumpImpRunner > 0) this.coyoteGroundedTimer = 0;
    _charStepInputScratch.wx = zone.x + prevLx;
    _charStepInputScratch.wy = this.heroLocalPos.y;
    _charStepInputScratch.wz = zone.z + prevLz;
    _charStepInputScratch.vx = 0;
    _charStepInputScratch.vy = this.heroVelocity.y;
    _charStepInputScratch.vz = 0;
    _charStepInputScratch.desiredMoveVx =
      (this.heroLocalPos.x - prevLx) / Math.max(0.001, dt) + runnerDashVx;
    _charStepInputScratch.desiredMoveVz =
      (this.heroLocalPos.z - prevLz) / Math.max(0.001, dt) + runnerDashVz;
    _charStepInputScratch.radius = 0.68;
    _charStepInputScratch.halfHeight = 0.25;
    _charStepInputScratch.jumpImpulseY = jumpImpRunner;
    _charStepInputScratch.gravityScale = this.proceduralConfig.player.gravityScale ?? 1.0;
    _charStepInputScratch.dt = dt;
    const phys = this.physicsBridge.stepContiguousCharacterAndWorld(
      _charStepInputScratch,
      0,
      this.hammerWorldScratch
    );
    this.isJumping = false;
    this.isGrounded = phys.grounded;
    this.isSwimmingInPool = phys.inFluid;
    this.coyoteGroundedTimer =
      phys.grounded || phys.inFluid ? 0.14 : Math.max(0, this.coyoteGroundedTimer - dt);
    this.heroLocalPos.set(phys.wx - zone.x, phys.wy, phys.wz - zone.z);
    this.heroVelocity.y = phys.vy;
    if (this.isGroundPounding && (phys.grounded || phys.inFluid)) {
      this.handleGroundPoundImpact(phys.wx, phys.wy, phys.wz, phys.inFluid);
    }

    // Update visible 3D Herd followers in formation around the hero
    for (let i = 0; i < this.runnerHerdMeshes.length; i++) {
      const mini = this.runnerHerdMeshes[i];
      if (!mini.visible) continue;
      const ring = Math.floor(i / 6) + 1;
      const angle = ((i % 6) / 6) * Math.PI * 2 + this.runnerDistance * 0.05;
      const offsetX = Math.cos(angle) * (0.75 * ring);
      const offsetZ = Math.sin(angle) * (0.65 * ring) + 0.9 * ring;
      mini.position.set(
        THREE.MathUtils.clamp(this.heroLocalPos.x + offsetX, -7.2, 7.2),
        this.heroLocalPos.y,
        this.heroLocalPos.z + offsetZ
      );
      this.animateCapyLegs(mini, dt, 18);
    }

    const wx = zone.x + this.heroLocalPos.x;
    const wz = zone.z + this.heroLocalPos.z;
    this.heroCapy.position.set(wx, this.heroLocalPos.y, wz);

    if (onBoostTrack && !this.heroAnatomyCameraState.active) {
      const distScale = this.settings.cameraDistance || 1.0;
      const camX = this.settings.cameraFollowBehind ? wx : zone.x + this.heroLocalPos.x * 0.45;
      this.camera.position.set(camX, 5.4 * distScale, wz + 9.8 * distScale);
      this.camera.lookAt(camX, 1.2, wz - 14);
    } else {
      this.updateWorldHeroAndCamera(dt, 6.2, 10.2);
    }
    this.tickHeroAnatomyOverlayForSubMode(dt);

    // Gate collisions
    const rCfg = this.proceduralConfig.districts.runner;
    for (let i = 0; i < this.runnerGates.length; i++) {
      const gate = this.runnerGates[i];
      if (
        !gate.triggered &&
        Math.abs(gate.z - this.heroLocalPos.z) < 1.45 &&
        Math.abs(gate.mesh.position.x - this.heroLocalPos.x) < 1.95
      ) {
        gate.triggered = true;
        gate.mesh.visible = false;
        const gateRes = applyStampedeGateInto(
          _stampedeGateResultScratch,
          this.runnerCapyCount,
          gate.type,
          gate.value,
          hasShell,
          rCfg.negativeGatePenaltyScale,
          this.runnerDistance
        );
        this.runnerCapyCount = gateRes.nextCapyCount;
        if (gate.type === 'multiply') {
          AudioService.playPrestigeFanfare();
        } else if (gate.type === 'add') {
          AudioService.playCoin();
        } else {
          AudioService.playSplash();
        }
        this.syncRunnerHerdVisuals();

        this.awardProgress(gateRes.dnaAward, 'runner', gateRes.score);
        if (gateRes.triggersCombo) {
          this.registerArcadeCombo(gate.type === 'multiply' ? 'Herd Multiply!' : 'Gate Boost');
          this.callbacks.onBountyEvent?.('runner_gates', 1);
        }
        this.callbacks.onModeNotification?.(
          `Stampede Herd: ${this.runnerCapyCount} Capybaras!`
        );
      }
    }
  }

  private refreshRunnerCircuitGates() {
    const maxMult = this.proceduralConfig.districts.runner.maxGateMultiplier;
    for (let i = 0; i < this.runnerGates.length; i++) {
      const g = this.runnerGates[i];
      const pairIdx = Math.floor(i / 2);
      const isLeft = i % 2 === 0;
      const spec = rollStampedeGateSpecInto(
        _stampedeGateRollScratch,
        pairIdx,
        isLeft,
        maxMult,
        this.proceduralPrng(),
        this.proceduralPrng()
      );

      g.type = spec.type;
      g.value = spec.value;
      g.triggered = false;
      g.mesh.visible = true;
      g.panelMat.map = this.getCachedRunnerBannerTexture(
        spec.label,
        spec.sub,
        spec.bg,
        spec.accent
      );
      g.panelMat.needsUpdate = true;
    }
  }

  // --- 5. YUZU MOUNTAIN PARKOUR TICK (RIGID HAMMER IMPULSES, TORQUE SEE-SAWS & XPBD LAUNCH PAD) ---
  private tickFallGuys(dt: number) {
    const zone = ZONE_LOCATIONS.fallguys;
    const prevLx = this.heroLocalPos.x;
    const prevLz = this.heroLocalPos.z;
    const hasWings = this.stats.activeMutations.includes('wings');
    const hasShell = this.stats.activeMutations.includes('shell');
    const jumpBoost =
      (hasWings ? 1.18 : 1.0) *
      (this.proceduralConfig.player.jumpImpulseMultiplier ?? 1.0);

    const speed = 9.8 * this.getEffectiveSpeedMultiplier();
    this.applyPlayerMovementAndCamera(dt, speed, 6.2, 10.2);

    let jumpImpulseY = 0;
    const canJumpFallGuys = this.coyoteGroundedTimer > 0 || this.isGrounded;
    if (this.isJumping && canJumpFallGuys) {
      jumpImpulseY = (11.5 + (this.stats.upgrades.bounciness - 1) * 1.0) * jumpBoost;
      this.isGrounded = false;
      this.coyoteGroundedTimer = 0;
      this.isJumping = false;
      AudioService.playJump();
    } else if (this.isJumping) {
      this.isJumping = false;
    }

    _charStepInputScratch.wx = zone.x + prevLx;
    _charStepInputScratch.wy = this.heroLocalPos.y;
    _charStepInputScratch.wz = zone.z + prevLz;
    _charStepInputScratch.vx = this.heroVelocity.x;
    _charStepInputScratch.vy = this.heroVelocity.y;
    _charStepInputScratch.vz = this.heroVelocity.z;
    _charStepInputScratch.desiredMoveVx =
      (this.heroLocalPos.x - prevLx) / Math.max(0.001, dt) - this.heroVelocity.x;
    _charStepInputScratch.desiredMoveVz =
      (this.heroLocalPos.z - prevLz) / Math.max(0.001, dt) - this.heroVelocity.z;
    _charStepInputScratch.radius = 0.68;
    _charStepInputScratch.halfHeight = 0.25;
    _charStepInputScratch.jumpImpulseY = jumpImpulseY;
    _charStepInputScratch.gravityScale = this.proceduralConfig.player.gravityScale ?? 1.0;
    _charStepInputScratch.dt = dt;
    const phys = this.physicsBridge.stepContiguousCharacterAndWorld(
      _charStepInputScratch,
      0,
      this.hammerWorldScratch
    );

    this.heroLocalPos.set(phys.wx - zone.x, phys.wy, phys.wz - zone.z);
    this.heroVelocity.set(phys.vx, phys.vy, phys.vz);
    if (phys.hammerImpulseY > 0 && hasShell) {
      this.heroVelocity.x *= 0.6;
      this.heroVelocity.y *= 0.65;
      this.heroVelocity.z *= 0.6;
    }
    this.isGrounded = phys.grounded;
    this.isSwimmingInPool = phys.inFluid;
    this.coyoteGroundedTimer =
      phys.grounded || phys.inFluid ? 0.14 : Math.max(0, this.coyoteGroundedTimer - dt);

    if (this.isGroundPounding && (phys.grounded || phys.inFluid)) {
      this.handleGroundPoundImpact(phys.wx, phys.wy, phys.wz, phys.inFluid);
    }

    if (phys.trampolineBoostY > 0) {
      this.isGroundPounding = false;
      this.coyoteGroundedTimer = 0;
      AudioService.playTrampolineLaunch();
      this.addCameraTrauma(0.46);
      NativeBridge.haptic('success');
      this.vfxEngine?.emitBurst(
        this.heroCapy.position.x,
        Math.max(0.2, this.heroCapy.position.y),
        this.heroCapy.position.z,
        'xpbd_launch',
        12
      );
    } else if (phys.hammerImpulseY > 0) {
      AudioService.playJump();
      this.addCameraTrauma(0.38);
      NativeBridge.haptic('warning');
      this.vfxEngine?.emitBurst(
        this.heroCapy.position.x,
        this.heroCapy.position.y + 0.3,
        this.heroCapy.position.z,
        'citrus_burst',
        8,
        0xef4444
      );
    }

    // Apply exact torque-coupled See-Saw tilt angle to visual plank mesh
    const seeSawTilt = this.physicsBridge.getSeeSawTiltAngle();
    for (let i = 0; i < this.seeSaws.length; i++) {
      this.seeSaws[i].mesh.rotation.z = seeSawTilt;
    }

    // AI Rival Bean-Capys racing forward
    for (let i = 0; i < this.fallGuysRivals.length; i++) {
      const rival = this.fallGuysRivals[i];
      if (!rival.capy.visible) continue;
      rival.capy.position.z -= rival.speed * dt;
      rival.capy.position.x =
        rival.laneOffset + Math.sin(rival.capy.position.z * 0.35) * 1.1;
      this.animateCapyLegs(rival.capy, dt, 14);
      if (rival.capy.position.z < -60) {
        rival.capy.position.z = 0;
      }
    }

    // Deterministic Input & Transform Ghost Racing on Yuzu Mountain
    if (!this.yuzuGhostRunActive && this.heroLocalPos.z <= -1.0 && this.heroLocalPos.z > -55.0) {
      this.yuzuGhostRunActive = true;
      this.yuzuGhostRunElapsedSec = 0;
      this.yuzuGhostRecorder.startRun();
    } else if (this.yuzuGhostRunActive && this.heroLocalPos.z > 2.5) {
      this.yuzuGhostRunActive = false;
      this.yuzuGhostRunElapsedSec = 0;
      this.yuzuGhostRecorder.stopRun();
      this.syncGhostToStartPose();
    }

    if (this.yuzuGhostRunActive) {
      this.yuzuGhostRunElapsedSec += dt;
      const planarSpeed =
        Math.hypot(this.heroLocalPos.x - prevLx, this.heroLocalPos.z - prevLz) /
        Math.max(0.001, dt);
      this.yuzuGhostRecorder.recordTick(
        this.yuzuGhostRunElapsedSec,
        this.heroLocalPos.x,
        this.heroLocalPos.y,
        this.heroLocalPos.z,
        this.heroYaw,
        this.moveInput.x,
        this.moveInput.z,
        this.isGrounded,
        planarSpeed > 0.4,
        !this.isGrounded
      );

      if (
        this.yuzuBestGhostRun &&
        this.fallGuysGhostCapy &&
        sampleGhostRunAtTime(
          this.yuzuBestGhostRun,
          this.yuzuGhostRunElapsedSec,
          this.yuzuGhostPoseScratch
        )
      ) {
        this.fallGuysGhostCapy.visible = true;
        this.fallGuysGhostCapy.matrixWorldAutoUpdate = true;
        this.fallGuysGhostCapy.position.set(
          this.yuzuGhostPoseScratch.x,
          this.yuzuGhostPoseScratch.y,
          this.yuzuGhostPoseScratch.z
        );
        this.fallGuysGhostCapy.rotation.set(0, this.yuzuGhostPoseScratch.yaw, 0);
        if (this.yuzuGhostPoseScratch.moving && !this.yuzuGhostPoseScratch.finished) {
          this.animateCapyLegs(this.fallGuysGhostCapy, dt, 14);
        } else {
          this.resetCapyLegs(this.fallGuysGhostCapy, dt);
        }
      }
    }

    // Check Golden Crown Finish Line at Z <= -57 & |X| <= 4.5
    if (isAtYuzuFinishLine(this.heroLocalPos.x, this.heroLocalPos.z)) {
      let ghostFinishNote = '';
      if (this.yuzuGhostRunActive) {
        const finishedRun = this.yuzuGhostRecorder.finalizeRun(
          this.yuzuGhostRunElapsedSec * 1000,
          this.heroLocalPos.x,
          this.heroLocalPos.y,
          this.heroLocalPos.z,
          this.heroYaw
        );
        if (finishedRun) {
          const savedRes = saveBestYuzuGhostRunIfFaster(finishedRun);
          this.yuzuBestGhostRun = savedRes.bestRun;
          const runSec = (finishedRun.durationMs / 1000).toFixed(2);
          const pbSec = (savedRes.bestRun.durationMs / 1000).toFixed(2);
          ghostFinishNote = savedRes.saved
            ? ` in ${runSec}s (NEW GHOST PB!)`
            : ` in ${runSec}s (Ghost PB: ${pbSec}s)`;
        }
      }

      this.fallGuysCrowns++;
      this.fallGuysRound++;
      AudioService.playPrestigeFanfare();
      const crownDna = computeYuzuCrownDnaReward(
        this.proceduralConfig.districts.fallguys.crownCoinReward
      );
      this.awardProgress(crownDna, 'fallguys', this.fallGuysCrowns);
      this.registerArcadeCombo('Golden Crown!', 0);
      this.callbacks.onBountyEvent?.('fallguys_crown', 1);
      this.callbacks.onModeNotification?.(
        `GOLDEN CROWN #${this.fallGuysCrowns} CLAIMED${ghostFinishNote}! Advancing to Round ${this.fallGuysRound}!`
      );
      this.heroLocalPos.set(0, 1.0, 0);
      this.heroYaw = Math.PI;
      this.resetFallGuysGame(false);
    }

    this.updateWorldHeroAndCamera(dt, 6.2, 10.2);
    this.tickHeroAnatomyOverlayForSubMode(dt);
  }

  // ============================================================================
  // SEAMLESS 63-ORDERS-OF-MAGNITUDE UNIVERSE ZOOM (+28 BIG BANG TO -35 PHOTON)
  // ============================================================================

  private tickSeamlessUniverse(dt: number) {
    // Smoothly damp cruiseVelocity toward targetCruiseVelocity with gentle aerospace momentum
    this.cruiseVelocityLogPerSec = THREE.MathUtils.damp(
      this.cruiseVelocityLogPerSec,
      this.targetCruiseVelocityLogPerSec,
      3.2,
      dt
    );

    const prevLogVal = this.currentLogScaleMeters;
    if (!this.heroCapyBuilt && prevLogVal <= 2.5) {
      this.ensureHeroCapyBuilt();
    }

    if (this.interplanetaryFlight.active) {
      stepInterplanetaryTransfer(this.interplanetaryFlight, dt);
      this.currentLogScaleMeters = this.interplanetaryFlight.currentLogScale;
      this.targetLogScaleMeters = this.interplanetaryFlight.currentLogScale;
      this.cruiseVelocityLogPerSec = 0;
      this.targetCruiseVelocityLogPerSec = 0;
      this.autoZoomDirection = 0;
      this.seamlessUniverse.setInterplanetarySolarFocus(
        this.interplanetaryFlight.fromPlanet,
        this.interplanetaryFlight.toPlanet,
        this.interplanetaryFlight.solarFocusT,
        this.interplanetaryFlight.active
      );
      if (this.interplanetaryFlight.justSwappedPlanet) {
        const destPlanet = this.interplanetaryFlight.toPlanet;
        if (destPlanet === 'earth') {
          this.activeOrbitalPlanetId = 'earth';
          this.seamlessUniverse.setFocusedOrbitalPlanet('earth');
        } else {
          this.applyActiveCapytorioPlanetSurface(destPlanet);
        }
      }
      const pct = Math.round(this.interplanetaryFlight.progress01 * 20) * 5;
      if (pct !== this.lastPublishedInterplanetaryPct) {
        this.lastPublishedInterplanetaryPct = pct;
        this.callbacks.onUniverseScaleChange?.(this.getUniverseScaleTelemetry());
      }
      if (this.interplanetaryFlight.justArrivedInOrbit) {
        const arrivedId = this.interplanetaryFlight.toPlanet;
        this.activeOrbitalPlanetId = arrivedId;
        const arrivedSpec = getOrbitalPlanetOrbitSpec(arrivedId);
        if (arrivedId !== 'earth') {
          this.capytorioUniverse?.markPlanetVisited(arrivedId);
        }
        this.seamlessUniverse.setInterplanetarySolarFocus(arrivedId, arrivedId, 1.0, false);
        this.seamlessUniverse.setFocusedOrbitalPlanet(arrivedId);
        this.cosmicOrbitYaw = 0;
        this.cosmicOrbitPitch = 0.36;
        this.targetLogScaleMeters = INTERPLANETARY_ARRIVAL_ORBIT_LOG;
        this.currentLogScaleMeters = INTERPLANETARY_ARRIVAL_ORBIT_LOG;
        this.lastPublishedInterplanetaryPct = -1;
        AudioService.playUiClick('select');
        this.callbacks.onModeNotification?.(
          arrivedId === 'earth'
            ? `Orbital capture complete · Earth (${arrivedSpec.gravityMps2} m/s² · Forest Games)`
            : `Orbital capture complete · ${arrivedSpec.name} (${arrivedSpec.gravityMps2} m/s² · ${arrivedSpec.solarPowerPct}% solar)`
        );
        this.callbacks.onUniverseScaleChange?.(this.getUniverseScaleTelemetry());
        if (this.interplanetaryAutoLandOnArrival) {
          this.interplanetaryAutoLandOnArrival = false;
          if (arrivedId === 'earth') {
            this.engageForestLanding({ rapidFromUniverse: false });
          } else {
            this.engageCapytorioLanding({ rapidFromUniverse: false, planetId: arrivedId });
          }
          return;
        }
      }
    } else if (this.continuousZoomHoldDir !== 0 && !this.autoLandAtForestPending) {
      this.continuousZoomHoldElapsedSec += dt;
      const holdVel = computeContinuousSpaceZoomLogSpeed(
        this.continuousZoomHoldDir,
        prevLogVal,
        CAPYBARA_FOREST_LOG_METERS,
        this.continuousZoomHoldElapsedSec,
        MAX_UNIVERSE_LOG_METERS,
        MIN_UNIVERSE_LOG_METERS
      );
      this.targetCruiseVelocityLogPerSec = holdVel;
      this.cruiseVelocityLogPerSec = THREE.MathUtils.damp(
        this.cruiseVelocityLogPerSec,
        holdVel,
        18.0,
        dt
      );
      this.autoZoomDirection = holdVel > 0.02 ? 1 : holdVel < -0.02 ? -1 : 0;
      let nextLog = prevLogVal + this.cruiseVelocityLogPerSec * dt;

      if (this.continuousZoomHoldDir === 1 && this.cruiseVelocityLogPerSec < -0.02) {
        if (
          this.surfaceCameraOrbitReturnMode === 'capytorio_walk' &&
          this.activeOrbitalPlanetId !== 'earth' &&
          nextLog < CAPYTORIO_ORBIT_HANDOFF_LOG_METERS
        ) {
          this.enterCapytorioWalkFromOrbit(nextLog);
          return;
        }
        if (
          this.surfaceCameraOrbitReturnMode === 'forest_walk' &&
          this.activeOrbitalPlanetId === 'earth' &&
          nextLog <= CAPYBARA_FOREST_LOG_METERS + 0.04
        ) {
          this.continuousZoomHoldDir = 0;
          this.continuousZoomHoldElapsedSec = 0;
          this.enterForestWalkFromOrbit();
          return;
        }
        if (
          this.launchedFromSurfaceOrbit &&
          this.surfaceCameraOrbitReturnMode === null &&
          nextLog < CAPYTORIO_ORBIT_HANDOFF_LOG_METERS
        ) {
          const curHemisphere = this.getCurrentPlanetHemisphere();
          if (curHemisphere === 'forest') {
            if (nextLog <= CAPYBARA_FOREST_LOG_METERS + 0.04) {
              this.continuousZoomHoldDir = 0;
              this.continuousZoomHoldElapsedSec = 0;
              this.engageForestLanding({ rapidFromUniverse: true });
              return;
            }
          } else if (this.isCapytorioOrbitAlignedForAirHandoff(nextLog)) {
            this.enterAirFlightFromOrbit(nextLog, this.cruiseVelocityLogPerSec);
            return;
          } else {
            nextLog = Math.max(
              CAPYTORIO_ORBIT_HANDOFF_LOG_METERS - 0.52,
              prevLogVal + (nextLog - prevLogVal) * 0.25
            );
          }
        }
        if (
          !this.launchedFromSurfaceOrbit &&
          this.surfaceCameraOrbitReturnMode === null &&
          this.rapidReturnToGroundActive &&
          prevLogVal > CAPYBARA_FOREST_LOG_METERS &&
          nextLog <= CAPYBARA_FOREST_LOG_METERS
        ) {
          this.currentLogScaleMeters = CAPYBARA_FOREST_LOG_METERS;
          this.targetLogScaleMeters = CAPYBARA_FOREST_LOG_METERS;
          this.targetCruiseVelocityLogPerSec = 0;
          this.cruiseVelocityLogPerSec = 0;
          this.autoZoomDirection = 0;
          this.rapidReturnToGroundActive = false;
          this.continuousZoomHoldDir = 0;
          this.continuousZoomHoldElapsedSec = 0;
        } else if (nextLog <= MIN_UNIVERSE_LOG_METERS) {
          this.currentLogScaleMeters = MIN_UNIVERSE_LOG_METERS;
          this.targetLogScaleMeters = MIN_UNIVERSE_LOG_METERS;
          this.targetCruiseVelocityLogPerSec = 0;
          this.cruiseVelocityLogPerSec = 0;
          this.autoZoomDirection = 0;
        } else {
          this.currentLogScaleMeters = nextLog;
          this.targetLogScaleMeters = nextLog;
        }
      } else if (nextLog >= MAX_UNIVERSE_LOG_METERS) {
        this.currentLogScaleMeters = MAX_UNIVERSE_LOG_METERS;
        this.targetLogScaleMeters = MAX_UNIVERSE_LOG_METERS;
        this.targetCruiseVelocityLogPerSec = 0;
        this.cruiseVelocityLogPerSec = 0;
        this.autoZoomDirection = 0;
      } else if (nextLog <= MIN_UNIVERSE_LOG_METERS) {
        this.currentLogScaleMeters = MIN_UNIVERSE_LOG_METERS;
        this.targetLogScaleMeters = MIN_UNIVERSE_LOG_METERS;
        this.targetCruiseVelocityLogPerSec = 0;
        this.cruiseVelocityLogPerSec = 0;
        this.autoZoomDirection = 0;
      } else {
        this.currentLogScaleMeters = nextLog;
        this.targetLogScaleMeters = nextLog;
      }
    } else if (this.autoLandAtForestPending) {
      // For Capytorio landings, race smoothly down to the unified ~11,180 km low-orbit boundary,
      // align overhead with zero camera cut, and hand off into the new air_flight zoom-in landing dive!
      if (this.autoLandTargetMode === 'capytorio') {
        const handoffLog = CAPYTORIO_ORBIT_HANDOFF_LOG_METERS;
        const deltaToHandoff = handoffLog - prevLogVal;
        const dir = deltaToHandoff >= 0 ? 1 : -1;
        const speed = this.autoLandRapidUniverseActive
          ? computeRapidUniverseDescentLogSpeed(prevLogVal, CAPYBARA_FOREST_LOG_METERS)
          : computeOrbitalDescentLogSpeed(prevLogVal, CAPYBARA_FOREST_LOG_METERS);
        this.targetCruiseVelocityLogPerSec = dir * speed;
        this.cruiseVelocityLogPerSec = THREE.MathUtils.damp(
          this.cruiseVelocityLogPerSec,
          this.targetCruiseVelocityLogPerSec,
          this.autoLandRapidUniverseActive ? 8.5 : 5.2,
          dt
        );
        let nextLog = prevLogVal + this.cruiseVelocityLogPerSec * dt;
        if (nextLog <= handoffLog) {
          if (this.isCapytorioOrbitAlignedForAirHandoff(nextLog)) {
            this.enterAirFlightFromOrbit(
              Math.min(nextLog, handoffLog - 0.004),
              this.cruiseVelocityLogPerSec
            );
            this.capytorioAutoLandAirDiveActive = true;
            this.capytorioAutoLandAirDiveElapsedSec = 0;
            return;
          }
          nextLog = Math.max(
            handoffLog - 0.52,
            prevLogVal + (nextLog - prevLogVal) * 0.25
          );
        }
        this.currentLogScaleMeters = nextLog;
        this.targetLogScaleMeters = CAPYBARA_FOREST_LOG_METERS;
      } else {
        // Smooth continuous descent deceleration from universe/orbit -> atmosphere -> Forest World pad approach
        const deltaToPad = CAPYBARA_FOREST_LOG_METERS - prevLogVal;
        const dir = deltaToPad >= 0 ? 1 : -1;
        const speed = this.autoLandRapidUniverseActive
          ? computeRapidUniverseDescentLogSpeed(prevLogVal, CAPYBARA_FOREST_LOG_METERS)
          : computeOrbitalDescentLogSpeed(prevLogVal, CAPYBARA_FOREST_LOG_METERS);
        this.targetCruiseVelocityLogPerSec = dir * speed;
        this.cruiseVelocityLogPerSec = THREE.MathUtils.damp(
          this.cruiseVelocityLogPerSec,
          this.targetCruiseVelocityLogPerSec,
          this.autoLandRapidUniverseActive ? 8.5 : 5.2,
          dt
        );
        const resist =
          !this.autoLandRapidUniverseActive && dir < 0 && prevLogVal < 5.25
            ? this.orbitalNavState.descentResistanceScale
            : 1.0;
        const step = this.cruiseVelocityLogPerSec * resist * dt;
        if (Math.abs(deltaToPad) <= Math.abs(step) + 0.02) {
          this.currentLogScaleMeters = CAPYBARA_FOREST_LOG_METERS;
          this.targetLogScaleMeters = CAPYBARA_FOREST_LOG_METERS;
          this.cruiseVelocityLogPerSec = 0;
          this.targetCruiseVelocityLogPerSec = 0;
        } else {
          this.currentLogScaleMeters = prevLogVal + step;
          this.targetLogScaleMeters = CAPYBARA_FOREST_LOG_METERS;
        }
      }
    } else if (this.orbitalAscentFromSurfaceActive && this.autoZoomDirection === 0) {
      // Smooth continuous climb from ground liftoff through sky & clouds all the way into planetary orbit
      const deltaToOrbit = this.targetLogScaleMeters - prevLogVal;
      const speed = computeOrbitalAscentLogSpeed(prevLogVal, this.targetLogScaleMeters);
      const dir = deltaToOrbit >= 0 ? 1 : -1;
      const step = dir * speed * dt;
      if (Math.abs(deltaToOrbit) <= Math.abs(step) + 0.02) {
        this.currentLogScaleMeters = this.targetLogScaleMeters;
        this.orbitalAscentFromSurfaceActive = false;
      } else {
        this.currentLogScaleMeters = prevLogVal + step;
      }
    } else {
      const cruisePaceMult = this.isCapytorioOrbitalFlightActive()
        ? 1.0
        : computeAdaptiveCruiseSpeedMultiplier(prevLogVal, this.spiralBandLogs);
      const activeVelocity = this.cruiseVelocityLogPerSec * cruisePaceMult;
      if (Math.abs(activeVelocity) > 0.02) {
        let nextLog = prevLogVal + activeVelocity * dt;
        if (
          this.launchedFromSurfaceOrbit &&
          !this.autoLandAtForestPending &&
          activeVelocity < -0.02 &&
          nextLog < CAPYTORIO_ORBIT_HANDOFF_LOG_METERS
        ) {
          if (
            this.surfaceCameraOrbitReturnMode === 'capytorio_walk' &&
            this.activeOrbitalPlanetId !== 'earth'
          ) {
            this.enterCapytorioWalkFromOrbit(nextLog);
            return;
          }
          if (
            this.surfaceCameraOrbitReturnMode === 'forest_walk' &&
            this.activeOrbitalPlanetId === 'earth'
          ) {
            if (nextLog <= CAPYBARA_FOREST_LOG_METERS + 0.04) {
              this.enterForestWalkFromOrbit();
              return;
            }
          } else {
            const curHemisphere = this.getCurrentPlanetHemisphere();
            if (curHemisphere === 'forest') {
              if (nextLog <= CAPYBARA_FOREST_LOG_METERS + 0.04) {
                this.engageForestLanding({ rapidFromUniverse: false });
                return;
              }
            } else if (this.isCapytorioOrbitAlignedForAirHandoff(nextLog)) {
              this.enterAirFlightFromOrbit(nextLog, activeVelocity);
              return;
            } else {
              nextLog = Math.max(
                CAPYTORIO_ORBIT_HANDOFF_LOG_METERS - 0.52,
                prevLogVal + (nextLog - prevLogVal) * 0.25
              );
            }
          }
        }
        if (nextLog >= MAX_UNIVERSE_LOG_METERS) {
          this.currentLogScaleMeters = MAX_UNIVERSE_LOG_METERS;
          this.targetLogScaleMeters = MAX_UNIVERSE_LOG_METERS;
          this.targetCruiseVelocityLogPerSec = 0;
          this.cruiseVelocityLogPerSec = 0;
          this.autoZoomDirection = 0;
        } else if (nextLog <= MIN_UNIVERSE_LOG_METERS) {
          this.currentLogScaleMeters = MIN_UNIVERSE_LOG_METERS;
          this.targetLogScaleMeters = MIN_UNIVERSE_LOG_METERS;
          this.targetCruiseVelocityLogPerSec = 0;
          this.cruiseVelocityLogPerSec = 0;
          this.autoZoomDirection = 0;
        } else {
          this.currentLogScaleMeters = nextLog;
          this.targetLogScaleMeters = nextLog;
        }
      } else {
        if (this.autoZoomDirection === 0 && Math.abs(this.targetCruiseVelocityLogPerSec) < 0.03) {
          this.cruiseVelocityLogPerSec = 0;
        }
        // Fly steadily through intervening space toward any chosen zoom target with adaptive wide-gap pacing
        let nextLog = stepSteadyLogScaleTowardTarget(
          prevLogVal,
          this.targetLogScaleMeters,
          dt,
          STEADY_TARGET_GLIDE_MAX_LOG_PER_SEC * cruisePaceMult
        );
        if (
          this.launchedFromSurfaceOrbit &&
          !this.autoLandAtForestPending &&
          nextLog < prevLogVal &&
          nextLog < CAPYTORIO_ORBIT_HANDOFF_LOG_METERS
        ) {
          if (
            this.surfaceCameraOrbitReturnMode === 'capytorio_walk' &&
            this.activeOrbitalPlanetId !== 'earth'
          ) {
            this.enterCapytorioWalkFromOrbit(nextLog);
            return;
          }
          if (
            this.surfaceCameraOrbitReturnMode === 'forest_walk' &&
            this.activeOrbitalPlanetId === 'earth'
          ) {
            if (nextLog <= CAPYBARA_FOREST_LOG_METERS + 0.04) {
              this.enterForestWalkFromOrbit();
              return;
            }
          } else {
            const curHemisphere = this.getCurrentPlanetHemisphere();
            if (curHemisphere === 'forest') {
              if (nextLog <= CAPYBARA_FOREST_LOG_METERS + 0.04) {
                this.engageForestLanding({ rapidFromUniverse: false });
                return;
              }
            } else if (this.isCapytorioOrbitAlignedForAirHandoff(nextLog)) {
              const glideVel = (nextLog - prevLogVal) / Math.max(0.004, dt);
              this.enterAirFlightFromOrbit(nextLog, glideVel);
              return;
            } else {
              nextLog = Math.max(
                CAPYTORIO_ORBIT_HANDOFF_LOG_METERS - 0.52,
                prevLogVal + (nextLog - prevLogVal) * 0.25
              );
            }
          }
        }
        this.currentLogScaleMeters = nextLog;
      }
    }

    const logVal = this.currentLogScaleMeters;
    if (logVal <= 10.5 && this.isCapytorioOrbitalFlightActive()) {
      this.syncCapytorioOrbitalPyramidToGlobe(
        CAPYTORIO_WORLD_ORIGIN_X + this.heroLocalPos.x,
        CAPYTORIO_WORLD_ORIGIN_Z + this.heroLocalPos.z
      );
    }
    const approachDamping = computeDescentApproachDampingFactor((prevLogVal + logVal) * 0.5);
    const isCapytorioSurfaceFlight = this.isCapytorioOrbitalFlightActive();
    const activeSurfaceFlightMode: 'sanctuary' | 'capytorio' = isCapytorioSurfaceFlight
      ? 'capytorio'
      : 'sanctuary';

    let spiralAngle = 0;
    let spiralAngularVel = 0;
    if (this.flightTrajectory === 'spiral') {
      const prevSpiral = computeSpiralOrbitAngleRadians(prevLogVal, this.spiralBandLogs);
      spiralAngle = computeSpiralOrbitAngleRadians(logVal, this.spiralBandLogs);
      // During Capytorio orbital flight, drop straight down over the factory without lateral spin
      const landingCorridorFactor = isCapytorioSurfaceFlight ? 0.0 : 1.0;
      const deltaSpiralYaw = (spiralAngle - prevSpiral) * approachDamping * landingCorridorFactor;
      this.cosmicOrbitYaw += deltaSpiralYaw;
      spiralAngularVel = dt > 0.0005 ? deltaSpiralYaw / dt : 0;
    }

    // Reset orbital descent rings when flying high out past stratosphere
    if (logVal > 5.3 && this.descentRingsHitCount > 0) {
      this.resetDescentRings();
    }

    // Seamless handoff from Capytorio orbital approach directly into physical UFO touchdown + pilot disembark
    if (
      this.autoLandAtForestPending &&
      Math.abs(logVal - CAPYBARA_FOREST_LOG_METERS) <= 0.14 &&
      Math.abs(this.targetLogScaleMeters - CAPYBARA_FOREST_LOG_METERS) <= 0.16
    ) {
      const targetMode = this.autoLandTargetMode;
      this.autoLandAtForestPending = false;
      this.autoLandTargetMode = 'sanctuary';
      this.beginSurfaceTouchdownFromDescent(targetMode);
      return;
    }

    const activeLandingSite = this.getActiveLandingSite(activeSurfaceFlightMode);

    // Keep Capytorio active before touchdown so the factory pad aligns under the approaching UFO
    if (this.autoLandAtForestPending && this.autoLandTargetMode === 'capytorio' && logVal <= 2.8) {
      this.currentMode = 'capytorio';
      this.physicsBridge?.setActiveDistrict('capytorio');
    }

    // Build Capytorio surface only for Capytorio orbital flight — never builds Forest districts or downloads physics worker
    if (isCapytorioSurfaceFlight) {
      this.ensureSurfaceReadyForMode('capytorio', 'playing');
    }

    const orbBlend = computeOrbitalSurfaceBlend(logVal, this.isSoftwareGl, _orbitalBlendScratch);
    const CAPYTORIO_ORBITAL_SURFACE_MAX_LOG = UFO_CAPYTORIO_ORBITAL_SURFACE_MAX_LOG;
    const isOrbitingEarth = this.activeOrbitalPlanetId === 'earth';
    const isForestOrbitalLanding =
      isOrbitingEarth &&
      this.autoLandAtForestPending &&
      this.autoLandTargetMode === 'sanctuary';
    const showCapytorioSurface =
      isCapytorioSurfaceFlight &&
      !isOrbitingEarth &&
      !isForestOrbitalLanding &&
      logVal >= -0.85 &&
      logVal <= CAPYTORIO_ORBITAL_SURFACE_MAX_LOG;
    const showForestLandingSurface =
      isForestOrbitalLanding && logVal >= -0.85 && logVal <= 3.15;
    const showPlayableSurface = showCapytorioSurface || showForestLandingSurface;

    if (showForestLandingSurface) {
      this.ensureSurfaceReadyForMode('sanctuary', 'playing');
    }

    if (this.cosmicBuilder) {
      this.cosmicBuilder.setSuspended(true);
      this.cosmicBuilder.rootGroup.visible = false;
      this.cosmicBuilder.rootGroup.matrixWorldAutoUpdate = false;
    }
    this.worldBaseGroup.visible = showPlayableSurface;
    this.worldBaseGroup.matrixWorldAutoUpdate = showPlayableSurface;

    // Strictly isolate hemispheres during orbital flight & landing:
    // Capytorio descent only reveals Capytorio; Forest descent only reveals Forest World!
    if (this.oceanMesh) {
      this.oceanMesh.visible = showForestLandingSurface;
    }
    this.archipelagoStructuresGroup.visible = showForestLandingSurface;
    this.archipelagoStructuresGroup.matrixWorldAutoUpdate = showForestLandingSurface;
    if (this.worldEnv) {
      this.worldEnv.mountainMesh.visible = showForestLandingSurface;
    }
    this.sanctuaryGroup.visible = showForestLandingSurface;
    this.sanctuaryGroup.matrixWorldAutoUpdate = showForestLandingSurface;
    this.seamlessUniverse.forestGroveGroup.visible = false;
    this.seamlessUniverse.forestGroveGroup.matrixWorldAutoUpdate = false;
    this.sporeGroup.visible = showForestLandingSurface;
    this.sporeGroup.matrixWorldAutoUpdate = showForestLandingSurface;
    this.runnerGroup.visible = showForestLandingSurface;
    this.runnerGroup.matrixWorldAutoUpdate = showForestLandingSurface;
    this.fallGuysGroup.visible = showForestLandingSurface;
    this.fallGuysGroup.matrixWorldAutoUpdate = showForestLandingSurface;
    this.capytorioGroup.visible = showCapytorioSurface;
    this.capytorioGroup.matrixWorldAutoUpdate = showCapytorioSurface;

    this.selectableCapyGroup.visible = false;
    this.selectableCapyGroup.matrixWorldAutoUpdate = false;
    // Pilot is seated inside the flying UFO during space flight, descent, and liftoff — never duplicate on ground!
    this.heroCapy.visible = false;
    this.heroCapy.matrixWorldAutoUpdate = false;
    if (this.vfxEngine) {
      this.vfxEngine.rootGroup.visible = showPlayableSurface;
      this.vfxEngine.rootGroup.matrixWorldAutoUpdate = showPlayableSurface;
    }
    if (this.dachshundGroup) {
      this.dachshundGroup.visible = false;
      this.dachshundGroup.matrixWorldAutoUpdate = false;
    }
    this.scene.fog = null;

    // Fade atmospheric sky dome continuously during explicit landing plunge
    const skyDomeAlpha = !showPlayableSurface
      ? 0.0
      : isCapytorioSurfaceFlight
        ? 1.0 - smoothstep01(3.05, 4.15, logVal)
        : smoothstep01(0.16, 0.86, orbBlend.terrestrialBlend);
    this.setSkyDomeAlpha(skyDomeAlpha);

    if (this.worldEnv) {
      const tb = orbBlend.terrestrialBlend;
      if (!showPlayableSurface || tb <= 0.005) {
        // Smoothly transition between deep-space key/fill rig and warm woodland daylight across Clouds -> Valley -> Glade -> Leaf
        const gladeDaylight =
          smoothstep01(4.9, 3.2, logVal) * smoothstep01(-3.4, -2.2, logVal);
        this.worldEnv.ambientLight.intensity = THREE.MathUtils.lerp(0.08, 0.24, gladeDaylight);
        _colorHelper.setHex(0x60a5fa).lerp(_colorHelper2.setHex(0xbae6fd), gladeDaylight);
        this.worldEnv.hemiLight.color.copy(_colorHelper);
        _colorHelper.setHex(0x0f172a).lerp(_colorHelper2.setHex(0x1e4620), gladeDaylight);
        this.worldEnv.hemiLight.groundColor.copy(_colorHelper);
        this.worldEnv.hemiLight.intensity = THREE.MathUtils.lerp(0.24, 0.72, gladeDaylight);
        this.worldEnv.sunLight.color.setHex(0xfffaf0);
        this.worldEnv.sunLight.intensity = THREE.MathUtils.lerp(1.55, 1.72, gladeDaylight);
        if (gladeDaylight > 0.05) {
          const sunDir = this.seamlessUniverse.getSharedSunDir();
          this.worldEnv.sunLight.position.set(
            THREE.MathUtils.lerp(sunDir.x * 90, 32, gladeDaylight),
            THREE.MathUtils.lerp(sunDir.y * 90, 62, gladeDaylight),
            THREE.MathUtils.lerp(sunDir.z * 90, 28, gladeDaylight)
          );
        } else if (logVal >= 3.5 && logVal <= 14.5) {
          const sunDir = this.seamlessUniverse.getSharedSunDir();
          this.worldEnv.sunLight.position.set(sunDir.x * 90, sunDir.y * 90, sunDir.z * 90);
        }
        this.worldEnv.moonLight.intensity = 0.0;
        if (this.homePool) this.homePool.lanternLight.intensity = 0.0;
        if (this.chronoPad) this.chronoPad.beaconLight.intensity = 0.0;
        this.renderer.toneMappingExposure = this.settings.gpuExposure ?? 1.02;
      } else if (tb < 0.995) {
        // Continuous crossfade between space lighting rig and live terrestrial atmosphere
        this.worldEnv.ambientLight.intensity = THREE.MathUtils.lerp(
          0.08,
          this.worldEnv.lastAmbientIntensity,
          tb
        );
        _colorHelper.setHex(0x60a5fa).lerp(this.worldEnv.hemiLight.color, tb);
        this.worldEnv.hemiLight.color.copy(_colorHelper);
        _colorHelper.setHex(0x0f172a).lerp(this.worldEnv.hemiLight.groundColor, tb);
        this.worldEnv.hemiLight.groundColor.copy(_colorHelper);
        this.worldEnv.hemiLight.intensity = THREE.MathUtils.lerp(
          0.24,
          this.worldEnv.lastHemiIntensity,
          tb
        );
        _colorHelper.setHex(0xfffaf0).lerp(this.worldEnv.sunLight.color, tb);
        this.worldEnv.sunLight.color.copy(_colorHelper);
        this.worldEnv.sunLight.intensity = THREE.MathUtils.lerp(
          1.55,
          this.worldEnv.lastSunIntensity,
          tb
        );
        this.worldEnv.moonLight.intensity = THREE.MathUtils.lerp(
          0.0,
          this.worldEnv.lastMoonIntensity,
          tb
        );
        this.renderer.toneMappingExposure = THREE.MathUtils.lerp(
          this.settings.gpuExposure ?? 1.02,
          this.worldEnv.lastExposure,
          tb
        );
      }
    }

    // Keep sanctuary companion Capybaras gently alive during explicit Sanctuary landing descent
    if (showPlayableSurface && !isCapytorioSurfaceFlight) {
      for (let i = 0; i < this.sanctuaryCapys.length; i++) {
        const buddy = this.sanctuaryCapys[i];
        if (!buddy.capy.visible) continue;
        buddy.stateTimer -= dt;
        if (buddy.stateTimer <= 0) {
          buddy.stateTimer = 4 + this.proceduralPrng() * 5;
          const rad = 6.5 + this.proceduralPrng() * 19.5;
          const ang = this.proceduralPrng() * Math.PI * 2;
          let tx = Math.cos(ang) * rad;
          let tz = Math.sin(ang) * rad;
          if (Math.hypot(tx - CHRONO_PAD_X, tz - CHRONO_PAD_Z) < 4.8) {
            tx = -tx;
          }
          buddy.target.set(tx, 0, tz);
        }
        _tempVec3.subVectors(buddy.target, buddy.capy.position);
        if (_tempVec3.length() > 0.35) {
          _tempVec3.normalize();
          buddy.capy.position.addScaledVector(_tempVec3, 1.85 * dt);
          buddy.capy.rotation.y = Math.atan2(_tempVec3.x, _tempVec3.z);
          this.animateCapyLegs(buddy.capy, dt, 6.5, 1);
        } else {
          this.resetCapyLegs(buddy.capy, dt);
        }
      }
    }

    // Free orbital camera steering with mouselook / drag / WASD across every cosmic & quantum scale.
    // Continuous C1-smooth pitch floor lifts cleanly across terrestrial dioramas and relaxes in cells/quantum.
    const horizonMinPitch = computeInfiniteZoomHorizonMinPitch(logVal, showPlayableSurface);
    const idleLookMs = performance.now() - this.mouselookLastActiveTimeMs;
    const isBasicComfortMode = !this.settings.advancedMode;
    const isPlanetaryOrbitUfo = this.isPlanetaryUfoOrbitActive();
    const orbitAltM = Math.pow(10, THREE.MathUtils.clamp(logVal, 0, 9));
    const prevOrbitAltM = Math.pow(10, THREE.MathUtils.clamp(prevLogVal, 0, 9));
    const orbitVertSpeedMps =
      dt > 0.002 ? THREE.MathUtils.clamp((orbitAltM - prevOrbitAltM) / dt, -40_000, 40_000) : 0;

    const pIn = this.orbitalPhysicsInputScratch;
    pIn.logScaleMeters = logVal;
    pIn.altitudeMeters = orbitAltM;
    pIn.verticalSpeedMps = orbitVertSpeedMps;
    pIn.steerX = this.moveInput.x;
    pIn.steerZ = this.moveInput.z;
    pIn.isOrbitalAscent = this.orbitalAscentFromSurfaceActive;
    pIn.isAutoLanding = this.autoLandAtForestPending;
    pIn.isPlanetaryOrbit = isPlanetaryOrbitUfo;
    pIn.isCapytorioContext = isCapytorioSurfaceFlight;
    pIn.isHemisphereSlewing = this.orbitalHemisphereSlewTargetYaw !== null;
    pIn.idleLookMs = idleLookMs;
    pIn.atmospherePressureHpa = getOrbitalPlanetOrbitSpec(
      this.activeOrbitalPlanetId
    ).pressureHpa;
    stepOrbitalAndReentryPhysics(this.orbitalNavState, pIn, dt);
    AudioService.updateReentryAudio(
      this.orbitalNavState.reentryHeat01,
      this.orbitalNavState.machNumber,
      this.seamlessZoomActive
    );

    const idleSpaceDrift =
      !isBasicComfortMode &&
      !this.mouselookLocked &&
      !this.launchedFromSurfaceOrbit &&
      idleLookMs > 3200
        ? 0.04 * approachDamping
        : 0;
    if (this.orbitalHemisphereSlewTargetYaw !== null) {
      if (Math.abs(this.moveInput.x) > 0.05) {
        this.orbitalHemisphereSlewTargetYaw = null;
      } else {
        const diff = normalizeAngleSigned(this.orbitalHemisphereSlewTargetYaw - this.cosmicOrbitYaw);
        // If exactly 180° opposite, sweep smoothly in positive longitude direction around the globe
        const signedSweep = Math.abs(Math.abs(diff) - Math.PI) < 0.02 ? Math.PI : diff;
        const maxStep = 1.95 * dt;
        if (Math.abs(signedSweep) <= maxStep) {
          this.cosmicOrbitYaw = this.orbitalHemisphereSlewTargetYaw;
          this.orbitalHemisphereSlewTargetYaw = null;
        } else {
          this.cosmicOrbitYaw += Math.sign(signedSweep) * maxStep;
        }
      }
    }

    const solarMapBlend = computeSolarSystemMapBlend(logVal);
    const useInertialPlanetaryPilot =
      isPlanetaryOrbitUfo &&
      logVal >= 4.7 &&
      logVal <= 8.15 &&
      this.orbitalHemisphereSlewTargetYaw === null;
    const maxOrbitPitchCap =
      solarMapBlend > 0.05 || isCapytorioSurfaceFlight
        ? 1.54
        : 1.18;
    if (useInertialPlanetaryPilot) {
      this.cosmicOrbitYaw += this.orbitalNavState.yawVel * dt;
      this.cosmicOrbitPitch = THREE.MathUtils.clamp(
        this.cosmicOrbitPitch + this.orbitalNavState.pitchVel * dt,
        horizonMinPitch,
        maxOrbitPitchCap
      );
    } else {
      this.cosmicOrbitYaw += (idleSpaceDrift - this.moveInput.x * 1.45) * dt;
      this.cosmicOrbitPitch = THREE.MathUtils.clamp(
        this.cosmicOrbitPitch + this.moveInput.z * 0.95 * dt,
        horizonMinPitch,
        maxOrbitPitchCap
      );
    }

    // Smooth top-down Solar System orbital chart tilt: eases seamlessly into overhead view when zooming
    // out past planet orbit (`9.2..13.7`), and returns smoothly to 3D perspective when continuing to Galaxy/Multiverse.
    if (
      solarMapBlend > 0.05 &&
      !this.interplanetaryFlight.active &&
      !this.mouselookLocked &&
      idleLookMs > 350 &&
      Math.abs(this.moveInput.z) < 0.05
    ) {
      const targetSolarPitch = THREE.MathUtils.lerp(
        0.32,
        SOLAR_MAP_TOP_DOWN_PITCH_RAD,
        solarMapBlend
      );
      this.cosmicOrbitPitch = THREE.MathUtils.damp(
        this.cosmicOrbitPitch,
        Math.max(horizonMinPitch, targetSolarPitch),
        2.8,
        dt
      );
    } else if (
      logVal > 13.7 &&
      logVal < 15.8 &&
      !this.mouselookLocked &&
      idleLookMs > 350 &&
      Math.abs(this.moveInput.z) < 0.05 &&
      this.cosmicOrbitPitch > 0.42
    ) {
      // Ease gracefully out of top-down Solar System view back into deep-space 3D Galaxy & Multiverse perspective
      this.cosmicOrbitPitch = THREE.MathUtils.damp(this.cosmicOrbitPitch, 0.32, 2.2, dt);
    }

    // Smooth gravity-turn pitchover during orbital ascent & tranquil horizon stabilization in orbit.
    // While orbiting freely in planetary orbit (`launchedFromSurfaceOrbit && !autoLandAtForestPending && logVal >= 5.15`),
    // never pull yaw back to Capytorio so the UFO glides naturally around the full 360° globe.
    const freePlanetaryOrbitActive =
      this.launchedFromSurfaceOrbit && !this.autoLandAtForestPending && logVal >= 5.15;
    const isFreeCapytorioOrbitCruise =
      isCapytorioSurfaceFlight &&
      !this.autoLandAtForestPending &&
      !this.orbitalAscentFromSurfaceActive &&
      logVal >= CAPYTORIO_ORBIT_HANDOFF_LOG_METERS - 0.15 &&
      logVal <= 9.5;
    if (
      solarMapBlend <= 0.05 &&
      !isFreeCapytorioOrbitCruise &&
      (isBasicComfortMode ||
        (isCapytorioSurfaceFlight &&
          (this.autoLandAtForestPending || this.orbitalAscentFromSurfaceActive)) ||
        (logVal <= 2.4 && approachDamping < 0.35)) &&
      !this.mouselookLocked &&
      idleLookMs > (this.orbitalAscentFromSurfaceActive ? 250 : 900)
    ) {
      if (Math.abs(this.moveInput.z) < 0.05) {
        const terrestrialComfortWeight =
          smoothstep01(5.8, 4.4, logVal) * smoothstep01(-3.6, -2.2, logVal);
        const spacePitchTarget = THREE.MathUtils.lerp(
          0.28,
          0.32,
          smoothstep01(5.5, 6.5, logVal) * smoothstep01(15.5, 14.0, logVal)
        );
        // Keep Capytorio orbital climb & descent smoothly overhead all the way through low orbit
        // (matching on-foot and UFO air-flight low-orbit framing) before easing gently in deep orbit.
        const keepOverheadCapytorioClimb =
          isCapytorioSurfaceFlight &&
          (this.orbitalAscentFromSurfaceActive || this.autoLandAtForestPending) &&
          logVal <= CAPYTORIO_ORBIT_HANDOFF_LOG_METERS + 0.15;
        const comfortPitchTarget = keepOverheadCapytorioClimb
          ? 1.54
          : isCapytorioSurfaceFlight
            ? this.orbitalNavState.gravityTurnPitchTarget
            : THREE.MathUtils.lerp(spacePitchTarget, 0.34, terrestrialComfortWeight);
        this.cosmicOrbitPitch = THREE.MathUtils.damp(
          this.cosmicOrbitPitch,
          Math.max(horizonMinPitch, comfortPitchTarget),
          this.orbitalAscentFromSurfaceActive ? 2.8 : isCapytorioSurfaceFlight ? 2.4 : 2.2,
          dt
        );
      }
      if (
        !freePlanetaryOrbitActive &&
        !this.orbitalAscentFromSurfaceActive &&
        this.orbitalHemisphereSlewTargetYaw === null &&
        (isCapytorioSurfaceFlight || this.flightTrajectory !== 'spiral' || approachDamping < 0.35) &&
        Math.abs(this.moveInput.x) < 0.05 &&
        logVal >= 0.4 &&
        logVal <= 14.8
      ) {
        const targetGuideYaw =
          isForestOrbitalLanding || isCapytorioSurfaceFlight
            ? 0.0
            : logVal <= 3.2
              ? 0.15
              : 0.06;
        const yawDelta = normalizeAngleSigned(targetGuideYaw - this.cosmicOrbitYaw);
        const dampRate = isCapytorioSurfaceFlight ? 2.4 : 1.8;
        this.cosmicOrbitYaw += yawDelta * (1 - Math.exp(-dampRate * dt));
      }
    }

    const updatedHemisphere = this.getCurrentPlanetHemisphere();
    if (updatedHemisphere !== this.lastPublishedPlanetHemisphere) {
      this.lastPublishedPlanetHemisphere = updatedHemisphere;
      this.callbacks.onUniverseScaleChange?.(this.getUniverseScaleTelemetry());
    }

    // Auto-discover active Forest Glade specimen when visiting Leaf & Fur scale
    if (logVal >= -2.6 && logVal <= -0.95) {
      this.notifyForestSpecimenDiscovered();
    }

    // Compute projective-invariant camera radius & smooth multi-sector focal anchor
    const canonicalRadius = 38.0;
    const chaseBaseDist = 11.4 * (this.settings.cameraDistance || 1.0);
    let camRadius = canonicalRadius;
    const surfaceFarInfo = computeEffectiveCameraFar(
      this.settings.drawDistance ?? 650,
      this.settings.gpuQualityPreset ?? 'high',
      showPlayableSurface,
      logVal
    );

    if (isCapytorioSurfaceFlight) {
      // Keep Capytorio orbital descent/ascent anchored coaxially over the factory (or UFO ascent spot)
      // from orbit to touchdown! Extend the Capytorio surface window to logVal = 5.22 so
      // factoryClusterFade (4.35..5.18) reaches 0 cleanly before capytorioGroup.visible turns off.
      const capyAnchorX =
        this.orbitalAscentAnchorX !== null
          ? this.orbitalAscentAnchorX
          : activeLandingSite.padX;
      const capyAnchorZ =
        this.orbitalAscentAnchorZ !== null
          ? this.orbitalAscentAnchorZ
          : activeLandingSite.padZ;
      _seamlessFocalPos.set(capyAnchorX, activeLandingSite.padSurfaceY + 1.15, capyAnchorZ);
      if (showCapytorioSurface) {
        const minLogAlt = Math.log10(Math.max(6.0, chaseBaseDist));
        const altFrac = THREE.MathUtils.clamp(
          (logVal - CAPYBARA_FOREST_LOG_METERS) /
            (CAPYTORIO_ORBITAL_SURFACE_MAX_LOG - CAPYBARA_FOREST_LOG_METERS),
          0,
          1
        );
        camRadius = Math.pow(
          10,
          THREE.MathUtils.lerp(minLogAlt, CAPYTORIO_ORBITAL_SURFACE_MAX_LOG, altFrac)
        );
        const desiredNear = THREE.MathUtils.clamp(camRadius * 0.004, 0.08, 4.0);
        const desiredFar = Math.max(surfaceFarInfo.cameraFar, camRadius * 36.0);
        if (
          Math.abs(this.camera.near - desiredNear) > Math.max(0.01, desiredNear * 0.08) ||
          Math.abs(this.camera.far - desiredFar) > Math.max(0.5, desiredFar * 0.05)
        ) {
          this.camera.near = desiredNear;
          this.camera.far = desiredFar;
          this.camera.updateProjectionMatrix();
        }
        if (this.capytorioEngine) {
          const capyRenderer = this.ensureCapytorioRenderer();
          capyRenderer?.setLandingPadDeployProgress(
            this.capytorioLandingPadDeployPending ? 0.0 : 1.0
          );
          capyRenderer?.sync(
            this.capytorioEngine,
            capyAnchorX,
            capyAnchorZ,
            dt,
            this.worldEnv?.elapsedSeconds ?? performance.now() * 0.001,
            true,
            camRadius
          );
        } else {
          void this.ensureCapytorioLoaded();
        }
      } else {
        const desiredNear = logVal > 14 ? 0.25 : 0.08;
        if (
          this.camera.near !== desiredNear ||
          Math.abs(this.camera.far - surfaceFarInfo.cameraFar) > 0.5
        ) {
          this.camera.near = desiredNear;
          this.camera.far = surfaceFarInfo.cameraFar;
          this.camera.updateProjectionMatrix();
        }
      }
    } else if (showPlayableSurface) {
      camRadius = computeContinuousDescentCamRadius(logVal, chaseBaseDist);
      const lowBlend = THREE.MathUtils.smoothstep(logVal, -0.85, -0.22);
      const highBlend = 1 - THREE.MathUtils.smoothstep(logVal, 1.85, 3.35);
      const anchorWeight = lowBlend * highBlend;
      _seamlessFocalPos.set(
        activeLandingSite.padX * anchorWeight,
        (activeLandingSite.padSurfaceY + 1.15) * anchorWeight,
        activeLandingSite.padZ * anchorWeight
      );
      if (this.camera.near !== 0.04 || Math.abs(this.camera.far - surfaceFarInfo.cameraFar) > 0.5) {
        this.camera.near = 0.04;
        this.camera.far = surfaceFarInfo.cameraFar;
        this.camera.updateProjectionMatrix();
      }
    } else {
      _seamlessFocalPos.set(0, 0, 0);
      const desiredNear = logVal > 14 ? 0.25 : 0.08;
      if (
        this.camera.near !== desiredNear ||
        Math.abs(this.camera.far - surfaceFarInfo.cameraFar) > 0.5
      ) {
        this.camera.near = desiredNear;
        this.camera.far = surfaceFarInfo.cameraFar;
        this.camera.updateProjectionMatrix();
      }
    }

    const effectiveGamma = this.isRealityRescalerUnlocked()
      ? (this.settings.realityScaleGamma ?? 1.0)
      : 1.0;
    const effectiveMarkers = Boolean(
      this.settings.showObjectMarkers && this.isObjectMarkersUnlocked()
    );
    const paletteMode: AstrophysicsPaletteMode =
      this.settings.astrophysicsPalette ?? 'natural';

    const suppressWoodlandForCapytorio =
      isCapytorioSurfaceFlight && this.activeOrbitalPlanetId !== 'earth';
    if (suppressWoodlandForCapytorio && logVal <= 8.6) {
      this.syncCapytorioOrbitalPyramidToGlobe(_seamlessFocalPos.x, _seamlessFocalPos.z);
    }

    const spiralPitchMod =
      this.flightTrajectory === 'spiral' && !isCapytorioSurfaceFlight
        ? Math.sin(spiralAngle) * 0.085 * approachDamping
        : 0;
    const spiralRadiusScale =
      this.flightTrajectory === 'spiral' && !isCapytorioSurfaceFlight
        ? 1.0 + Math.sin(spiralAngle * 2.0) * 0.07 * approachDamping
        : 1.0;
    // Smoothly align camera overhead as the UFO descends toward Capytorio's low-orbit handoff (~11,180 km)
    // so crossing into `air_flight` from any orbital angle has zero camera pitch, yaw, or globe snap.
    const capytorioDescentAlignTopLog = CAPYTORIO_ORBIT_HANDOFF_LOG_METERS + 1.05;
    const isDescendingTowardCapytorio =
      logVal < prevLogVal ||
      this.continuousZoomHoldDir === 1 ||
      this.cruiseVelocityLogPerSec < -0.02 ||
      this.targetLogScaleMeters < logVal - 0.01;
    if (
      isCapytorioSurfaceFlight &&
      updatedHemisphere === 'capytorio' &&
      logVal < capytorioDescentAlignTopLog &&
      (isDescendingTowardCapytorio || logVal < CAPYTORIO_ORBIT_HANDOFF_LOG_METERS)
    ) {
      const alignT = smoothstep01(
        capytorioDescentAlignTopLog,
        CAPYTORIO_ORBIT_HANDOFF_LOG_METERS,
        logVal
      );
      const alignRate = logVal <= CAPYTORIO_ORBIT_HANDOFF_LOG_METERS + 0.02 ? 8.2 : 2.6 + alignT * 5.6;
      const alignBlend = 1 - Math.exp(-alignRate * dt);
      this.cosmicOrbitPitch = THREE.MathUtils.lerp(this.cosmicOrbitPitch, 1.54, alignBlend);
      const shortestYaw = normalizeAngleSigned(-this.cosmicOrbitYaw);
      this.cosmicOrbitYaw += shortestYaw * alignBlend;
    }

    const effectiveOrbitPitch = THREE.MathUtils.clamp(
      this.cosmicOrbitPitch + spiralPitchMod,
      horizonMinPitch,
      isCapytorioSurfaceFlight || solarMapBlend > 0.05 ? 1.54 : 1.22
    );
    const effectiveCamRadius = camRadius * spiralRadiusScale;

    // Preserve seamless C1-continuous tangent-locked curved globe across Capytorio surface-to-orbit handoff,
    // relaxing smoothly to planet-centered orbital framing above 8.15 or when orbiting at oblique pitch angles.
    const pitchOverheadWeight = smoothstep01(0.95, 1.48, effectiveOrbitPitch);
    const lowAltTangentWeight = smoothstep01(6.55, 5.85, logVal);
    const capytorioTangentLockWeight = suppressWoodlandForCapytorio
      ? smoothstep01(
          CAPYTORIO_ORBIT_HANDOFF_LOG_METERS + 1.1,
          CAPYTORIO_ORBIT_HANDOFF_LOG_METERS + 0.02,
          logVal
        ) * Math.max(pitchOverheadWeight, lowAltTangentWeight)
      : 0.0;

    this.seamlessUniverse.updateForLogScale(
      logVal,
      dt,
      this.quantumFocusMode,
      _seamlessFocalPos,
      _seamlessSkyColor,
      effectiveGamma,
      effectiveMarkers,
      paletteMode,
      suppressWoodlandForCapytorio || showForestLandingSurface,
      suppressWoodlandForCapytorio,
      updatedHemisphere,
      capytorioTangentLockWeight
    );
    AudioService.updateCosmicAmbient(logVal, this.seamlessZoomActive && !showPlayableSurface);
    const universeScale = camRadius / canonicalRadius;
    this.seamlessUniverse.rootGroup.scale.setScalar(universeScale);

    // Blend background sky color cleanly across cosmic stratosphere -> daylight/night horizon during landing
    const skyColorBlend = isCapytorioSurfaceFlight ? skyDomeAlpha : orbBlend.terrestrialBlend;
    if (showPlayableSurface && skyColorBlend > 0.005) {
      if (this.worldEnv) {
        _colorHelper.copy(this.worldEnv.currentHorizonSkyColor);
      } else {
        _colorHelper.setHex(this.activeBiome?.skyHex ?? 0x38bdf8);
      }
      _seamlessSkyColor.lerp(_colorHelper, skyColorBlend);
    }
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.copy(_seamlessSkyColor);
    } else {
      this.scene.background = _seamlessSkyColor.clone();
    }

    _camTarget.set(
      _seamlessFocalPos.x +
        Math.sin(this.cosmicOrbitYaw) * Math.cos(effectiveOrbitPitch) * effectiveCamRadius,
      _seamlessFocalPos.y + Math.sin(effectiveOrbitPitch) * effectiveCamRadius,
      _seamlessFocalPos.z +
        Math.cos(this.cosmicOrbitYaw) * Math.cos(effectiveOrbitPitch) * effectiveCamRadius
    );
    this.camera.position.copy(_camTarget);
    this.camera.lookAt(_seamlessFocalPos);
    if (showCapytorioSurface && universeScale > 1.01) {
      this.seamlessUniverse.setCelestialBackdropTransform(universeScale, this.camera.position);
    } else if (this.seamlessUniverse.celestialBackdropGroup.scale.x !== 1.0) {
      this.seamlessUniverse.resetCelestialBackdropScale();
    }
    if (this.worldEnv && showPlayableSurface) {
      this.worldEnv.skyMesh.position.set(this.camera.position.x, 0, this.camera.position.z);
      this.worldEnv.skyMesh.scale.setScalar(
        isCapytorioSurfaceFlight
          ? Math.max(1.0, (this.camera.far * 0.72) / 720)
          : surfaceFarInfo.skyScale
      );
    }

    // Anchor Future Capybara Chrono-Vessel with seamless HUD -> True 1:1 Meter World Scale convergence!
    if (this.chronoVessel) {
      if (this.vesselMode === 'landed') {
        this.chronoVessel.root.visible = false;
        this.chronoVessel.root.matrixWorldAutoUpdate = false;
      } else {
        this.chronoVessel.root.visible = true;
        this.chronoVessel.root.matrixWorldAutoUpdate = true;
        this.camera.updateMatrixWorld();
        _camForward.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
        _camUp.set(0, 1, 0).applyQuaternion(this.camera.quaternion);
        _camRight.crossVectors(_camForward, _camUp).normalize();
        const approachPadY = computeUfoApproachY(
          activeLandingSite.padSurfaceY,
          CHRONO_VESSEL_ONE_TO_ONE_SCALE
        );
        // Offset anchor so computeVesselOneToOneTransform converges directly onto (padX, approachPadY, padZ)
        const vesselAnchorX = activeLandingSite.padX - 1.85;
        const vesselAnchorY = approachPadY - 0.96;
        const vesselAnchorZ = activeLandingSite.padZ + 0.55;
        const vt = computeVesselOneToOneTransform(
          showPlayableSurface ? logVal : Math.max(logVal, 3.5),
          this.vesselMode,
          this.camera.position.x,
          this.camera.position.y,
          this.camera.position.z,
          _camForward.x,
          _camForward.y,
          _camForward.z,
          _camUp.x,
          _camUp.y,
          _camUp.z,
          vesselAnchorX,
          vesselAnchorY,
          vesselAnchorZ
        );
        this.chronoVessel.setPilotVisible(true);
        this.chronoVessel.setLandingGear(0);
        this.chronoVessel.setGroundedState(false, null);
        this.chronoVessel.setReentryHeat(
          this.orbitalNavState.reentryHeat01,
          this.orbitalNavState.machNumber,
          this.orbitalNavState.buffet01
        );
        this.chronoVessel.root.position.set(vt.worldX, vt.worldY, vt.worldZ);
        this.chronoVessel.root.scale.setScalar(vt.uniformScale);

        const scaleVel =
          this.autoZoomDirection !== 0
            ? this.autoZoomDirection * Math.abs(this.cruiseVelocityLogPerSec)
            : (this.targetLogScaleMeters - this.currentLogScaleMeters) * 4.0;

        // Autopilot banking & nose lead when navigating off-center into Earth's Milky Way Orion-Cygnus Spur,
        // gliding along planetary Keplerian orbit, or sweeping along the 360-degree-per-band curved spiral trajectory!
        let navSteerX = useInertialPlanetaryPilot ? -this.orbitalNavState.bankRoll * 1.45 : 0;
        let navPitchZ = useInertialPlanetaryPilot ? this.orbitalNavState.bankPitch * 1.35 : 0;
        if (vt.worldSpaceBlend <= 0.001 && logVal >= 18.8 && logVal <= 21.1) {
          const armNav = this.seamlessUniverse.getSpiralArmNavigationState(_galaxyArmWorldDir);
          if (armNav.navActiveWeight > 0.005) {
            const dirSign = scaleVel > 0.08 ? -1 : 1;
            navSteerX = _galaxyArmWorldDir.dot(_camRight) * armNav.navActiveWeight * 1.15 * dirSign;
            navPitchZ = _galaxyArmWorldDir.dot(_camUp) * armNav.navActiveWeight * 0.85 * dirSign;
          }
        }
        if (this.flightTrajectory === 'spiral' && Math.abs(spiralAngularVel) > 0.02) {
          const spiralLead = THREE.MathUtils.clamp(spiralAngularVel * 0.28, -0.95, 0.95);
          navSteerX += spiralLead;
          navPitchZ += Math.cos(spiralAngle) * 0.16 * Math.min(1, Math.abs(spiralAngularVel));
        }

        const capytorioSaucerLevelBlend =
          isCapytorioSurfaceFlight && updatedHemisphere === 'capytorio'
            ? (1.0 - smoothstep01(CAPYTORIO_ORBIT_HANDOFF_LOG_METERS + 0.2, CAPYTORIO_ORBIT_HANDOFF_LOG_METERS + 1.4, logVal)) *
              smoothstep01(0.75, 1.38, effectiveOrbitPitch)
            : 0.0;
        const uprightVesselBlend = Math.max(vt.worldSpaceBlend, capytorioSaucerLevelBlend);
        if (uprightVesselBlend > 0.001) {
          if (capytorioSaucerLevelBlend > 0.001 && vt.worldSpaceBlend <= 0.001) {
            const yawErr = normalizeAngleSigned(this.cosmicOrbitYaw - this.ufoFlightState.airYaw);
            this.ufoFlightState.airYaw += yawErr * (1 - Math.exp(-3.2 * dt));
          }
          const targetVesselYaw =
            vt.worldSpaceBlend > 0.001 ? this.cosmicOrbitYaw : this.ufoFlightState.airYaw;
          _vesselEuler.set(0, targetVesselYaw, 0);
          _vesselUprightQuat.setFromEuler(_vesselEuler);
          this.chronoVessel.root.quaternion
            .copy(this.camera.quaternion)
            .slerp(_vesselUprightQuat, uprightVesselBlend);
        } else {
          this.chronoVessel.root.quaternion.copy(this.camera.quaternion);
          if (navSteerX !== 0 || navPitchZ !== 0) {
            _vesselNavEuler.set(navPitchZ * 0.34, -navSteerX * 0.42, -navSteerX * 0.22);
            _vesselNavQuat.setFromEuler(_vesselNavEuler);
            this.chronoVessel.root.quaternion.multiply(_vesselNavQuat);
          }
        }
        const bankDecay = Math.exp(-9.0 * dt);
        this.mouselookBankX = Math.abs(this.mouselookBankX * bankDecay) < 1e-4 ? 0 : this.mouselookBankX * bankDecay;
        this.mouselookPitchZ = Math.abs(this.mouselookPitchZ * bankDecay) < 1e-4 ? 0 : this.mouselookPitchZ * bankDecay;

        this.chronoVessel.update(
          dt,
          scaleVel,
          (useInertialPlanetaryPilot ? navSteerX : this.moveInput.x + navSteerX) + this.mouselookBankX,
          (useInertialPlanetaryPilot ? navPitchZ : this.moveInput.z + navPitchZ) + this.mouselookPitchZ
        );

        // Animate & check 6 Atmospheric Skydiving Descent Rings during explicit Sanctuary landing descent
        const showRings =
          this.autoLandAtForestPending && !isCapytorioSurfaceFlight && logVal >= 1.0 && logVal <= 5.2;
        this.descentRingsGroup.visible = showRings;
        this.descentRingsGroup.matrixWorldAutoUpdate = showRings;
        if (showRings && this.descentRingMeshes.length === DESCENT_RING_SPECS.length) {
          _ringVesselScratch.copy(this.chronoVessel.root.position);
          const nowPulse = performance.now() * 0.004;
          for (let i = 0; i < DESCENT_RING_SPECS.length; i++) {
            const spec = DESCENT_RING_SPECS[i];
            const mesh = this.descentRingMeshes[i];
            const deltaLog = logVal - spec.logMeters;
            const ringVisible =
              !this.descentRingHitFlags[i] && deltaLog >= -0.04 && deltaLog <= 1.15;
            mesh.visible = ringVisible;
            if (!ringVisible) continue;

            const distAlongCam = 8.4 + deltaLog * 18.0;
            const mat = mesh.material as THREE.MeshBasicMaterial;
            mat.opacity =
              smoothstep01(-0.04, 0.1, deltaLog) *
              (1.0 - smoothstep01(0.75, 1.15, deltaLog)) *
              0.84;
            _ringPosScratch
              .copy(this.camera.position)
              .addScaledVector(_camForward, distAlongCam)
              .addScaledVector(_camRight, spec.offsetX * 0.42 * smoothstep01(0.0, 0.65, deltaLog))
              .addScaledVector(_camUp, spec.offsetZ * 0.34 * smoothstep01(0.0, 0.65, deltaLog));
            mesh.position.copy(_ringPosScratch);
            mesh.lookAt(this.camera.position);
            mesh.rotateZ(nowPulse * 0.35 + i * 0.8);
            const ringScale =
              (spec.radiusMeters / 6.2) * (1.0 + Math.sin(nowPulse + i) * 0.05);
            mesh.scale.setScalar(ringScale);

            if (
              Math.abs(deltaLog) <= 0.22 &&
              _ringVesselScratch.distanceTo(_ringPosScratch) <= ringScale * 3.8 + 4.5
            ) {
              this.descentRingHitFlags[i] = true;
              this.descentRingsHitCount += 1;
              mesh.visible = false;
              AudioService.playDescentRingChime(i);
              NativeBridge.haptic('tick');
              this.awardProgress(2, 'sanctuary', this.descentRingsHitCount * 10);
              this.registerArcadeCombo('Descent Ring!', 0);
              this.callbacks.onModeNotification?.(
                `Orbital Descent Ring ${this.descentRingsHitCount}/${DESCENT_RING_SPECS.length}! +2 DNA`
              );
            }
          }
        }
      }
    }

    this.seamlessTelemetryAccum += dt;
    const telemetryInterval = solarMapBlend > 0.12 ? 0.033 : 0.08;
    if (this.seamlessTelemetryAccum >= telemetryInterval) {
      this.seamlessTelemetryAccum = 0;
      this.syncUfoDomDataset();
      this.callbacks.onUniverseScaleChange?.(this.getUniverseScaleTelemetry());
    }
  }

  public isObjectMarkersUnlocked(): boolean {
    return Boolean(this.stats.unlockedObjectMarkers || this.allFeaturesUnlockedOverride);
  }

  public isRealityRescalerUnlocked(): boolean {
    return Boolean(this.stats.unlockedRealityRescaler || this.allFeaturesUnlockedOverride);
  }

  public setAllFeaturesUnlocked(unlocked: boolean) {
    this.allFeaturesUnlockedOverride = unlocked;
    if (this.seamlessZoomActive) {
      this.tickSeamlessUniverse(0.001);
    }
    this.callbacks.onUniverseScaleChange?.(this.getUniverseScaleTelemetry());
  }

  public setRealityScaleGamma(gamma: number) {
    const clamped = THREE.MathUtils.clamp(gamma, 0.28, 1.0);
    this.settings = { ...this.settings, realityScaleGamma: clamped };
    ProgressionService.saveSettings(this.settings);
    if (this.seamlessZoomActive) {
      this.tickSeamlessUniverse(0.001);
    }
    this.invalidateZoomThumbnails();
    this.callbacks.onUniverseScaleChange?.(this.getUniverseScaleTelemetry());
  }

  public setShowObjectMarkers(show: boolean) {
    this.settings = { ...this.settings, showObjectMarkers: show };
    ProgressionService.saveSettings(this.settings);
    if (this.seamlessZoomActive) {
      this.tickSeamlessUniverse(0.001);
    }
    this.invalidateZoomThumbnails();
    this.callbacks.onUniverseScaleChange?.(this.getUniverseScaleTelemetry());
  }

  public setAstrophysicsPalette(palette: AstrophysicsPaletteMode) {
    this.settings = { ...this.settings, astrophysicsPalette: palette };
    ProgressionService.saveSettings(this.settings);
    if (this.seamlessZoomActive) {
      this.tickSeamlessUniverse(0.001);
    }
    this.invalidateZoomThumbnails();
    this.callbacks.onUniverseScaleChange?.(this.getUniverseScaleTelemetry());
  }

  public setGalaxyMorphology(morphology: GalaxyMorphology) {
    this.seamlessUniverse.setGalaxyMorphology(morphology);
    if (this.seamlessZoomActive) {
      this.tickSeamlessUniverse(0.001);
    }
    this.invalidateZoomThumbnails();
    this.callbacks.onUniverseScaleChange?.(this.getUniverseScaleTelemetry());
  }

  public getGalaxyMorphology(): GalaxyMorphology {
    return this.seamlessUniverse.getGalaxyMorphology();
  }

  private notifyForestSpecimenDiscovered(): void {
    const spec = this.seamlessUniverse.getActiveForestSpecimenSpec();
    if (this.lastDiscoveredSpecimenId === spec.id) {
      return;
    }
    this.lastDiscoveredSpecimenId = spec.id;
    this.callbacks.onForestSpecimenDiscovered?.(spec.id, spec.label);
  }

  public rerollForestSpecimen(specificId?: ForestMicroSpecimenId): void {
    const spec = this.seamlessUniverse.rerollForestSpecimen(specificId);
    this.lastDiscoveredSpecimenId = spec.id;
    this.callbacks.onForestSpecimenDiscovered?.(spec.id, spec.label);
    this.invalidateZoomThumbnails('leaf_fur_micro');
    this.callbacks.onUniverseScaleChange?.(this.getUniverseScaleTelemetry());
  }

  public invalidateZoomThumbnails(specificBandId?: UniverseScaleBandId): void {
    if (specificBandId) {
      delete this.thumbBandVersion[specificBandId];
      if (this.thumbSettledBandId === specificBandId) {
        this.thumbSettledAccumSec = 0.25;
      }
      return;
    }
    this.thumbStyleEpoch += 1;
    this.thumbSettledAccumSec = 0;
    this.callbacks.onZoomThumbnailsReset?.();
  }

  public requestCurrentBandThumbnail(): void {
    if (this.seamlessZoomActive) {
      const bandId = UNIVERSE_SCALE_BANDS[findNearestScaleBandIndex(this.currentLogScaleMeters)].id;
      this.pendingThumbnailBandId = bandId;
      return;
    }
    if (this.cosmicStage === 'playing' && this.currentMode === 'sanctuary') {
      this.pendingThumbnailBandId = 'capybara_forest';
    }
  }

  private trackSettledBandForThumbnail(bandId: UniverseScaleBandId, dt: number): void {
    if (this.thumbSettledBandId !== bandId) {
      this.thumbSettledBandId = bandId;
      this.thumbSettledAccumSec = 0;
      return;
    }
    if (this.thumbBandVersion[bandId] === this.thumbStyleEpoch) {
      return;
    }
    this.thumbSettledAccumSec += dt;
    if (this.thumbSettledAccumSec >= 0.28) {
      this.pendingThumbnailBandId = bandId;
    }
  }

  private captureScaleBandThumbnail(bandId: UniverseScaleBandId): void {
    if (typeof document === 'undefined' || !this.callbacks.onZoomThumbnailUpdated) return;
    const srcCanvas = this.renderer?.domElement;
    if (!srcCanvas || srcCanvas.width < 16 || srcCanvas.height < 16) return;
    if (!this.thumbCanvas) {
      this.thumbCanvas = document.createElement('canvas');
      this.thumbCanvas.width = 256;
      this.thumbCanvas.height = 160;
      this.thumbCtx = this.thumbCanvas.getContext('2d');
    }
    if (!this.thumbCtx) return;

    const dstW = 256;
    const dstH = 160;
    const targetAspect = dstW / dstH;
    const srcW = srcCanvas.width;
    const srcH = srcCanvas.height;
    const srcAspect = srcW / srcH;

    let sx = 0;
    let sy = 0;
    let sw = srcW;
    let sh = srcH;
    if (srcAspect > targetAspect) {
      sw = Math.round(srcH * targetAspect);
      sx = Math.round((srcW - sw) * 0.5);
    } else if (srcAspect < targetAspect) {
      sh = Math.round(srcW / targetAspect);
      sy = Math.round((srcH - sh) * 0.5);
    }

    try {
      if (this.thumbCaptureInFlight) return;
      this.thumbCtx.drawImage(srcCanvas, sx, sy, sw, sh, 0, 0, dstW, dstH);
      const captureEpoch = this.thumbStyleEpoch;
      if (typeof this.thumbCanvas.toBlob === 'function' && typeof FileReader !== 'undefined') {
        this.thumbCaptureInFlight = true;
        this.thumbCanvas.toBlob(
          (blob) => {
            if (!blob || this.disposed) {
              this.thumbCaptureInFlight = false;
              return;
            }
            const reader = new FileReader();
            reader.onloadend = () => {
              this.thumbCaptureInFlight = false;
              if (this.disposed || this.thumbStyleEpoch !== captureEpoch) return;
              const dataUrl = typeof reader.result === 'string' ? reader.result : '';
              if (dataUrl && dataUrl.startsWith('data:image/')) {
                this.thumbBandVersion[bandId] = captureEpoch;
                this.callbacks.onZoomThumbnailUpdated?.(bandId, dataUrl);
              }
            };
            reader.onerror = () => {
              this.thumbCaptureInFlight = false;
            };
            reader.readAsDataURL(blob);
          },
          'image/jpeg',
          0.8
        );
      } else {
        const dataUrl = this.thumbCanvas.toDataURL('image/jpeg', 0.8);
        if (dataUrl && dataUrl.startsWith('data:image/')) {
          this.thumbBandVersion[bandId] = captureEpoch;
          this.callbacks.onZoomThumbnailUpdated(bandId, dataUrl);
        }
      }
    } catch {
      this.thumbCaptureInFlight = false;
      // Ignore tainted-canvas or software fallback read errors cleanly
    }
  }

  public isSeamlessZoomActive(): boolean {
    return this.seamlessZoomActive;
  }

  public getUniverseScaleTelemetry(): UniverseScaleTelemetry {
    const bandIndex = findNearestScaleBandIndex(this.currentLogScaleMeters);
    const band = UNIVERSE_SCALE_BANDS[bandIndex];
    const expStr =
      this.currentLogScaleMeters >= 0
        ? `+${this.currentLogScaleMeters.toFixed(1)}`
        : this.currentLogScaleMeters.toFixed(1);
    const effectiveGamma = this.isRealityRescalerUnlocked()
      ? (this.settings.realityScaleGamma ?? 1.0)
      : 1.0;
    const effectiveMarkers = Boolean(
      this.seamlessZoomActive &&
        this.settings.showObjectMarkers &&
        this.isObjectMarkersUnlocked()
    );

    const vw = this.cachedViewportWidth || 1280;
    const vh = this.cachedViewportHeight || 800;
    let markersSnapshot: ProjectedObjectMarker[] = EMPTY_PROJECTED_MARKERS;
    if (effectiveMarkers) {
      const raw = this.seamlessUniverse.projectVisibleMarkers(
        this.camera,
        vw,
        vh,
        this.currentLogScaleMeters,
        true
      );
      if (raw.length > 0) {
        markersSnapshot = raw.map((m) => ({ ...m }));
      }
    }

    const solarMapBlend01 = this.seamlessZoomActive
      ? computeSolarSystemMapBlend(this.currentLogScaleMeters)
      : 0;
    const solarMapActive = solarMapBlend01 > 0.12;
    let solarPlanetsSnapshot: ProjectedObjectMarker[] = EMPTY_PROJECTED_MARKERS;
    let solarOrbitsSnapshot: SolarSystemOrbitLabel[] = EMPTY_SOLAR_ORBIT_LABELS;
    if (solarMapActive) {
      const projectedSolar = this.seamlessUniverse.projectSolarSystemMap(
        this.camera,
        vw,
        vh,
        this.currentLogScaleMeters,
        this.activeOrbitalPlanetId
      );
      if (projectedSolar.planets.length > 0) {
        solarPlanetsSnapshot = projectedSolar.planets.map((m) => ({ ...m }));
      }
      if (projectedSolar.orbits.length > 0) {
        solarOrbitsSnapshot = projectedSolar.orbits.map((o) => ({ ...o }));
      }
    }

    return {
      active: this.seamlessZoomActive,
      logScaleMeters: +this.currentLogScaleMeters.toFixed(2),
      targetLogScaleMeters: +this.targetLogScaleMeters.toFixed(2),
      scaleFormatted: formatPhysicalScaleMeters(this.currentLogScaleMeters),
      scientificLabel: `10^${expStr} m`,
      bandId: band.id,
      bandIndex,
      totalBands: UNIVERSE_SCALE_BANDS.length,
      bandTitle: band.title,
      bandSubtitle: band.subtitle,
      domain: band.domain,
      quantumFocus: this.quantumFocusMode,
      autoZoomDir: this.autoZoomDirection,
      realityScaleGamma: +effectiveGamma.toFixed(2),
      showObjectMarkers: effectiveMarkers,
      markers: markersSnapshot,
      solarMapActive,
      solarMapBlend01: +solarMapBlend01.toFixed(3),
      solarPlanets: solarPlanetsSnapshot,
      solarOrbitLabels: solarOrbitsSnapshot,
      cosmicAgeGyr: +computeCosmicAgeGyr(this.currentLogScaleMeters).toFixed(2),
      cruiseVelocityLogPerSec:
        this.autoZoomDirection === 0
          ? 0
          : +(this.autoZoomDirection * Math.abs(this.cruiseVelocityLogPerSec)).toFixed(2),
      vesselMode: this.vesselMode,
      flightTrajectory: this.flightTrajectory,
      fineStructureInverse: +(this.proceduralConfig.universe.fineStructureInverse ?? 137.036).toFixed(3),
      fineStructureAlpha: +(1.0 / (this.proceduralConfig.universe.fineStructureInverse ?? 137.036)).toFixed(6),
      galaxyMorphology: this.seamlessUniverse.getGalaxyMorphology(),
      forestSpecimenId: this.seamlessUniverse.getActiveForestSpecimenSpec().id,
      forestSpecimenLabel: this.seamlessUniverse.getActiveForestSpecimenSpec().label,
      descentRingsHit: this.descentRingsHitCount,
      descentRingsTotal:
        this.autoLandAtForestPending && this.autoLandTargetMode !== 'capytorio'
          ? DESCENT_RING_SPECS.length
          : 0,
      dockedOnChronoPad: this.dockedChronoVesselVisible,
      ufoFlightPhase: this.ufoFlightState.phase,
      nearParkedUfo: this.nearParkedUfoCached,
      activeGame: this.getActiveTopLevelGame(),
      isCapytorioOrbitalFlight: this.isCapytorioOrbitalFlightActive(),
      planetHemisphere: this.getCurrentPlanetHemisphere(),
      isPlanetaryUfoOrbit: this.isPlanetaryUfoOrbitActive(),
      orbitalSpeedKmS: +(this.orbitalNavState.orbitalSpeedMps / 1000).toFixed(2),
      reentryHeat01: +this.orbitalNavState.reentryHeat01.toFixed(3),
      reentryMach: +this.orbitalNavState.machNumber.toFixed(1),
      orbitedPlanetId: this.activeOrbitalPlanetId,
      orbitedPlanetName: getOrbitalPlanetOrbitSpec(this.activeOrbitalPlanetId).name,
      interplanetaryTransferActive: this.interplanetaryFlight.active,
      interplanetaryFromPlanetId: this.interplanetaryFlight.fromPlanet,
      interplanetaryToPlanetId: this.interplanetaryFlight.toPlanet,
      interplanetaryProgress01: +this.interplanetaryFlight.progress01.toFixed(3),
    };
  }

  public setSeamlessLogScale(nextLogMeters: number, immediate: boolean = false) {
    if (this.disposed) return;
    this.capytorioAutoLandAirDiveActive = false;
    this.capytorioAutoLandAirDiveElapsedSec = 0;
    this.capytorioWalkHomeFastDiveHeld = false;
    if (this.interplanetaryFlight.active) {
      cancelInterplanetaryTransfer(this.interplanetaryFlight);
      this.interplanetaryAutoLandOnArrival = false;
      this.seamlessUniverse.setInterplanetarySolarFocus(
        this.activeOrbitalPlanetId,
        this.activeOrbitalPlanetId,
        1.0,
        false
      );
    }
    if (this.placementGhost.active) {
      this.cancelBuildingPlacementGhost(true);
    }
    if (this.yuzuGhostRunActive) {
      this.yuzuGhostRunActive = false;
      this.yuzuGhostRunElapsedSec = 0;
      this.yuzuGhostRecorder.stopRun();
    }
    const clamped = THREE.MathUtils.clamp(
      nextLogMeters,
      MIN_UNIVERSE_LOG_METERS,
      MAX_UNIVERSE_LOG_METERS
    );
    if (!this.seamlessZoomActive) {
      this.seamlessZoomActive = true;
      this.performanceLog.notifyTransitionWarmup(4);
      this.vesselMode = 'chase_pod';
      this.chronoVessel?.setMode('chase_pod');
      this.cosmicOrbitPitch = Math.max(0.24, this.cosmicOrbitPitch);
      if (this.camera.zoom !== 1.0) {
        this.camera.zoom = 1.0;
        this.camera.updateProjectionMatrix();
      }
    }
    this.autoZoomDirection = 0;
    this.autoLandAtForestPending = false;
    this.targetLogScaleMeters = clamped;
    if (immediate) {
      this.performanceLog.notifyTransitionWarmup(5);
      this.currentLogScaleMeters = clamped;
      this.tickSeamlessUniverse(0.016);
      if (this.worldEnv && this.gpuEngine) {
        const inForestWindow =
          this.currentLogScaleMeters >= -0.85 && this.currentLogScaleMeters <= 2.85;
        this.gpuEngine.updateLightingAndShadowCascade(
          0.016,
          this.heroCapy.position.x,
          this.heroCapy.position.y,
          this.heroCapy.position.z,
          0,
          inForestWindow,
          this.worldEnv.currentNightFactor,
          this.worldEnv.currentSunDir,
          this.worldEnv.currentMoonDir,
          this.worldEnv.activeShadowCaster,
          this.worldEnv.getDayPhaseLabel(),
          this.worldEnv.timeOfDayHours,
          this.worldEnv.currentIblEnvIntensity
        );
        this.gpuEngine.setCrispOverlayActive(
          Boolean(this.capytorioGroup.visible && this.capytorioRenderer?.hasVisibleAltOverlay())
        );
        // Only render synchronously when paused; while running, let the active rAF loop render
        // on the very next frame to avoid blocking click handlers and double-rendering.
        if (this.isPausedState) {
          this.gpuEngine.render();
        }
      }
    }
    this.callbacks.onUniverseScaleChange?.(this.getUniverseScaleTelemetry());
  }

  /**
   * Smoothly zooms out from planetary orbit (or any space scale) into the top-down
   * labeled Solar System view where all planets and their orbits are visible and tappable.
   */
  public flyToSolarSystemMap(): boolean {
    if (this.disposed) return false;
    this.setSeamlessLogScale(SOLAR_MAP_VIEW_TARGET_LOG_METERS, false);
    AudioService.playCosmicWarp(1.06);
    NativeBridge.haptic('tick');
    return true;
  }

  public jumpToScaleBand(bandId: UniverseScaleBandId, immediate: boolean = false) {
    const spec = this.seamlessUniverse.getBandById(bandId);
    if (bandId === 'leaf_fur_micro' && !immediate) {
      this.seamlessUniverse.rerollForestSpecimen();
      this.invalidateZoomThumbnails('leaf_fur_micro');
    }
    if (bandId === 'single_electron') {
      this.quantumFocusMode = 'electron';
    } else if (bandId === 'single_photon') {
      this.quantumFocusMode = 'photon';
    } else if (spec.logMeters > -20.0) {
      this.quantumFocusMode = 'auto';
    }
    this.autoZoomDirection = 0;
    this.autoLandAtForestPending = false;
    AudioService.playCosmicWarp(1.08);
    this.setSeamlessLogScale(spec.logMeters, immediate);
  }

  public stepScaleBand(direction: -1 | 1) {
    const curIdx = findNearestScaleBandIndex(this.targetLogScaleMeters);
    // direction -1 = zoom IN to smaller scale (higher array index); +1 = zoom OUT to larger scale (lower index)
    const nextIdx = THREE.MathUtils.clamp(
      curIdx - direction,
      0,
      UNIVERSE_SCALE_BANDS.length - 1
    );
    this.jumpToScaleBand(UNIVERSE_SCALE_BANDS[nextIdx].id, false);
  }

  public setQuantumFocusMode(mode: QuantumFocusMode) {
    this.quantumFocusMode = mode;
    if (mode === 'electron') {
      this.setSeamlessLogScale(-23.0, false);
    } else if (mode === 'photon') {
      this.setSeamlessLogScale(-29.0, false);
    } else {
      this.callbacks.onUniverseScaleChange?.(this.getUniverseScaleTelemetry());
    }
    AudioService.playCoin();
  }

  public toggleAutoZoom(direction: -1 | 0 | 1) {
    this.autoLandAtForestPending = false;
    if (direction === 0 || this.autoZoomDirection === direction) {
      this.setCruiseVelocity(0);
    } else {
      if (!this.seamlessZoomActive) {
        this.launchIntoCosmos(this.currentLogScaleMeters);
      }
      this.setCruiseVelocity(direction * MEDIA_SPEED_GEARS[1]);
    }
    AudioService.playCoin();
    this.callbacks.onUniverseScaleChange?.(this.getUniverseScaleTelemetry());
  }

  public resumeSurfacePlayFromForest(snapCamera: boolean = true) {
    this.ensureSurfaceReadyForMode(this.currentMode, 'playing');
    this.autoZoomDirection = 0;
    this.cruiseVelocityLogPerSec = 0;
    this.targetCruiseVelocityLogPerSec = 0;
    this.autoLandAtForestPending = false;
    this.orbitalAscentFromSurfaceActive = false;
    this.vesselMode = 'landed';
    this.descentRingsGroup.visible = false;
    this.descentRingsGroup.matrixWorldAutoUpdate = false;
    this.setSkyDomeAlpha(1.0);
    if (this.currentMode === 'capytorio') {
      this.resetCapytorioZoomToGroundLevel();
    }
    const siteMode = this.currentMode === 'capytorio' ? 'capytorio' : 'sanctuary';
    setParkedOnGroundImmediate(
      this.ufoFlightState,
      this.getActiveLandingSite(siteMode),
      CHRONO_VESSEL_ONE_TO_ONE_SCALE
    );
    const savedCamPos = _tempVec3.copy(this.camera.position);
    AudioService.playCoin();
    this.setCosmicStage('playing');
    if (!snapCamera) {
      this.surfaceCamYaw = this.cosmicOrbitYaw + Math.PI;
      this.heroYaw = this.surfaceCamYaw;
      this.heroCapy.rotation.y = this.heroYaw;
      this.surfaceCamPitch = THREE.MathUtils.clamp(this.cosmicOrbitPitch, 0.14, 1.05);
      this.camera.position.copy(savedCamPos);
      this.camera.lookAt(
        this.heroCapy.position.x,
        this.heroCapy.position.y + 0.9,
        this.heroCapy.position.z
      );
    }
    this.syncUfoDomDataset();
    this.syncDockedVesselPose(
      0.016,
      this.currentMode === 'sanctuary' || this.currentMode === 'capytorio'
    );
  }

  public setMouselookLocked(locked: boolean): void {
    this.mouselookLocked = locked;
    if (locked) {
      this.mouselookLastActiveTimeMs = performance.now();
    }
  }

  public applyMouseLookDelta(deltaX: number, deltaY: number): void {
    if (this.settings.mouselookEnabled === false) return;
    if (deltaX === 0 && deltaY === 0) return;

    const sens = this.settings.mouselookSensitivity ?? 1.0;
    const invertY = Boolean(this.settings.invertMouseY);
    this.mouselookLastActiveTimeMs = performance.now();

    if (this.seamlessZoomActive) {
      const logVal = this.currentLogScaleMeters;
      const horizonMinPitch = computeInfiniteZoomHorizonMinPitch(logVal, false);
      const maxOrbitPitchCap =
        computeSolarSystemMapBlend(logVal) > 0.05 || this.isCapytorioOrbitalFlightActive()
          ? 1.54
          : 1.18;
      const res = computeMouseLookAngles(
        this.cosmicOrbitYaw,
        this.cosmicOrbitPitch,
        deltaX,
        deltaY,
        sens,
        invertY,
        horizonMinPitch,
        maxOrbitPitchCap
      );
      this.orbitalHemisphereSlewTargetYaw = null;
      this.cosmicOrbitYaw = res.yaw;
      this.cosmicOrbitPitch = res.pitch;
      this.mouselookBankX = THREE.MathUtils.clamp(
        this.mouselookBankX + THREE.MathUtils.clamp(deltaX * 0.012 * sens, -0.85, 0.85),
        -1.1,
        1.1
      );
      const ySign = invertY ? -1 : 1;
      this.mouselookPitchZ = THREE.MathUtils.clamp(
        this.mouselookPitchZ + THREE.MathUtils.clamp(deltaY * ySign * 0.01 * sens, -0.7, 0.7),
        -0.9,
        0.9
      );
      return;
    }

    if (this.cosmicStage !== 'playing') {
      if (
        this.cosmicStage === 'big_bang' ||
        this.cosmicStage === 'universe_flight' ||
        this.cosmicStage === 'galaxy_view' ||
        this.cosmicStage === 'star_system_view' ||
        this.cosmicStage === 'planet_orbit'
      ) {
        const minPitch = this.cosmicStage === 'big_bang' ? -0.75 : -0.55;
        const maxPitch = this.cosmicStage === 'big_bang' ? 1.2 : 1.15;
        const res = computeMouseLookAngles(
          this.cosmicOrbitYaw,
          this.cosmicOrbitPitch,
          deltaX,
          deltaY,
          sens,
          invertY,
          minPitch,
          maxPitch
        );
        this.cosmicOrbitYaw = res.yaw;
        this.cosmicOrbitPitch = res.pitch;
      }
      return;
    }

    if (this.currentMode === 'capytorio' && this.getCapytorioCameraMode() === 'oblique') {
      return;
    }

    const res = computeMouseLookAngles(
      this.surfaceCamYaw,
      this.surfaceCamPitch,
      deltaX,
      deltaY,
      sens,
      invertY,
      -0.38,
      1.18
    );
    this.surfaceCamYaw = res.yaw;
    this.surfaceCamPitch = res.pitch;
  }

  private syncCapytorioOrbitalPyramidToGlobe(
    anchorWorldX: number,
    anchorWorldZ: number,
    planetOverride?: CapytorioPlanetId
  ): void {
    if (!this.seamlessUniverse || !this.capytorioRenderer) return;
    const layer = this.capytorioRenderer.planetarySurfaceLayer;
    const activePlanet = planetOverride ?? this.activeCapytorioPlanetId;
    if (this.seamlessUniverse.getFocusedOrbitalPlanet() !== activePlanet) {
      this.seamlessUniverse.setFocusedOrbitalPlanet(activePlanet);
    }
    let bakedPlanetMap = layer.getBakedPlanetMap(activePlanet);
    const hasUploadedMap = this.seamlessUniverse.hasCapytorioPlanetSurfaceMap(activePlanet);
    if (!bakedPlanetMap && !hasUploadedMap) {
      // Instant ~4 ms 128x64 seed-faithful WASM overview so zooming out on Lava World/Zappy World/Swamp World/Penguin World
      // NEVER flashes a placeholder or Earth texture while the full 512x256 4-tier pyramid bakes off-thread.
      bakedPlanetMap = layer.ensurePlanetMapBakedSync(128, 64, activePlanet);
      layer.requestPlanetMapForPlanet(activePlanet, true, false);
    } else if (bakedPlanetMap && !bakedPlanetMap.regionalRgba) {
      layer.requestPlanetMapForPlanet(activePlanet, true, false);
    }
    const mapFingerprint = bakedPlanetMap
      ? bakedPlanetMap.revision * 65536 +
        bakedPlanetMap.width * 2 +
        (bakedPlanetMap.regionalRgba ? 1 : 0)
      : -1;
    if (
      bakedPlanetMap &&
      (!hasUploadedMap || this.lastSyncedCapysWorldPlanetRev !== mapFingerprint)
    ) {
      this.lastSyncedCapysWorldPlanetRev = mapFingerprint;
      this.seamlessUniverse.setCapytorioPlanetSurfaceMap(
        bakedPlanetMap.rgba,
        bakedPlanetMap.width,
        bakedPlanetMap.height,
        bakedPlanetMap.avgColorHex,
        bakedPlanetMap,
        activePlanet
      );
    }
    const outerRing = layer.getOuterRingProjectionInfo();
    const anchorTileOffsetX = (anchorWorldX - CAPYTORIO_WORLD_ORIGIN_X) / CAPYTORIO_TILE_SIZE;
    const anchorTileOffsetZ = (anchorWorldZ - CAPYTORIO_WORLD_ORIGIN_Z) / CAPYTORIO_TILE_SIZE;
    this.seamlessUniverse.setCapytorioDetailSurfaceTexture(
      outerRing.readyFraction > 0.01 ? outerRing.texture : null,
      outerRing.centerTileX,
      outerRing.centerTileZ,
      outerRing.spanTiles,
      anchorTileOffsetX,
      anchorTileOffsetZ
    );
  }

  private isViewingCapytorioSpacePlatform(): boolean {
    if (this.currentMode !== 'capytorio') return false;
    const viewedSurfaceId =
      this.capytorioController?.isRemoteViewActive()
        ? this.capytorioController.getViewedSurfaceId()
        : this.activeCapytorioPlanetId;
    return typeof viewedSurfaceId === 'string' && viewedSurfaceId.startsWith('space_platform');
  }

  private restorePlanetaryLightingAfterSpacePlatform(): void {
    this.spacePlatformLightingActive = false;
    if (!this.worldEnv) return;
    this.worldEnv.ambientLight.intensity = this.worldEnv.lastAmbientIntensity;
    this.worldEnv.hemiLight.intensity = this.worldEnv.lastHemiIntensity;
    this.worldEnv.hemiLight.color.setHex(0xbfe3ff);
    this.worldEnv.hemiLight.groundColor.setHex(0x1e2c1a);
    this.worldEnv.sunLight.intensity = this.worldEnv.lastSunIntensity;
    this.worldEnv.sunLight.color.setHex(0xffe8c2);
    this.worldEnv.moonLight.intensity = this.worldEnv.lastMoonIntensity;
  }

  private syncCapytorioHighAltitudePlanetSurface(
    dt: number,
    wx: number,
    wy: number,
    wz: number,
    pose: typeof _capytorioAltPose
  ): void {
    if (!this.seamlessUniverse || this.seamlessZoomActive) return;

    // Respect Remote View target surface: zero-gravity Space Platforms render in pitch-black
    // deep space with Milky Way starfield, sweeping orbital planet limb, live 3D CapySol solar
    // system transit ecliptic, and real vacuum directional sunlight + subtle planetshine.
    const viewedSurfaceId =
      this.capytorioController?.isRemoteViewActive()
        ? this.capytorioController.getViewedSurfaceId()
        : this.activeCapytorioPlanetId;
    if (viewedSurfaceId.startsWith('space_platform')) {
      this.capytorioPlanetFadeActive = true;
      this.setSkyDomeAlpha(0);
      _colorHelper.setHex(0x02040a);
      if (this.scene.background instanceof THREE.Color) {
        this.scene.background.copy(_colorHelper);
      } else {
        this.scene.background = _colorHelper.clone();
      }

      const spaceEngine =
        this.capytorioUniverse?.spacePlatformEngine ??
        this.capytorioEngine?.spacePlatformEngine ??
        null;
      const view = spaceEngine?.getRenderView(viewedSurfaceId) ?? null;
      const weights = this.seamlessUniverse.updateForSpacePlatformView(
        dt,
        wx,
        wz,
        pose.altitudeRadius,
        this.camera.position,
        this.camera.far,
        view
      );

      // Apply crisp vacuum sunlight scaled by CapySol solar distance + subtle planetshine bounce
      if (this.worldEnv) {
        this.spacePlatformLightingActive = true;
        const solarPct = view?.solarPowerPct ?? 300;
        this.worldEnv.sunLight.intensity = computeSpacePlatformSunLightIntensity(solarPct);
        this.worldEnv.sunLight.color.setHex(0xfff9ed);
        this.worldEnv.moonLight.intensity = 0;
        this.worldEnv.ambientLight.intensity = 0.2;
        this.worldEnv.hemiLight.intensity = 0.34 + weights.planetshineWeight * 0.22;
        this.worldEnv.hemiLight.color.setHex(0x1e293b);

        _colorHelper.setHex(0x0f172a);
        if (weights.planetshineWeight > 0.01 && weights.activeLimbId) {
          if (weights.activeLimbId === 'booped_planet') {
            _colorHelper2.setHex(0xbe123c);
          } else {
            const limbSpec = getCapytorioPlanetOrbitSpec(weights.activeLimbId);
            _colorHelper2.setHex(limbSpec.colorHex);
          }
          _colorHelper.lerp(_colorHelper2, weights.planetshineWeight * 0.55);
        }
        this.worldEnv.hemiLight.groundColor.copy(_colorHelper);
      }
      return;
    }

    if (this.spacePlatformLightingActive) {
      this.restorePlanetaryLightingAfterSpacePlatform();
    }

    const displayPlanet: CapytorioPlanetId = isCapytorioPlanetId(viewedSurfaceId)
      ? viewedSurfaceId
      : this.activeCapytorioPlanetId;
    if (this.seamlessUniverse.getFocusedOrbitalPlanet() !== displayPlanet) {
      this.seamlessUniverse.setFocusedOrbitalPlanet(displayPlanet);
    }
    // Keep ground, regional & lower stratosphere zoom (up to 32 km altitude) 100% pure generated
    // Factorio clipmap rings + drifting patchy clouds; activate the exact 1:1 curved planetary
    // pyramid underneath Ring 5 starting at 32 km so it reaches full opacity cleanly before Ring 5 fades.
    const skyAlpha = 1.0 - smoothstep01(3.85, 4.95, pose.logAlt);
    const pSpec = getCapytorioPlanetOrbitSpec(displayPlanet);
    if (pose.altitudeRadius <= CAPYTORIO_HIGH_ALT_GLOBE_ACTIVATE_M) {
      if (this.capytorioPlanetFadeActive) {
        this.capytorioPlanetFadeActive = false;
        this.seamlessUniverse.hide();
        if (this.oceanMesh) {
          this.oceanMesh.visible = false;
        }
      }
      this.setSkyDomeAlpha(displayPlanet === 'capys_world' ? skyAlpha : skyAlpha * 0.25);
      if (displayPlanet !== 'capys_world') {
        _colorHelper.setHex(pSpec.skyHorizonHex);
      } else if (this.worldEnv) {
        _colorHelper.copy(this.worldEnv.currentHorizonSkyColor);
      } else {
        _colorHelper.setHex(this.activeBiome?.skyHex ?? 0x38bdf8);
      }
      _seamlessSkyColor.setHex(displayPlanet !== 'capys_world' ? pSpec.skyTopHex : 0x0b1a36);
      _colorHelper.lerp(_seamlessSkyColor, 1.0 - skyAlpha);
      if (this.scene.background instanceof THREE.Color) {
        this.scene.background.copy(_colorHelper);
      } else {
        this.scene.background = _colorHelper.clone();
      }
      return;
    }

    this.capytorioPlanetFadeActive = true;
    this.syncCapytorioOrbitalPyramidToGlobe(wx, wz, displayPlanet);
    const effectiveGamma = this.isRealityRescalerUnlocked()
      ? (this.settings.realityScaleGamma ?? 1.0)
      : 1.0;
    const paletteMode: AstrophysicsPaletteMode =
      this.settings.astrophysicsPalette ?? 'natural';
    _seamlessFocalPos.set(wx, wy, wz);
    // Pass suppressWoodlandSurfaceLayers = true and forceSurfaceTangentLock = true so Sanctuary's
    // woodland layers stay hidden and the curved planet surface stays strictly tangent at y = 0
    // directly beneath the focal point across the full 32 km..260 km+ zoom range!
    this.seamlessUniverse.updateForLogScale(
      pose.logAlt,
      dt,
      'auto',
      _seamlessFocalPos,
      _seamlessSkyColor,
      effectiveGamma,
      false,
      paletteMode,
      true,
      true,
      'capytorio',
      true
    );
    const universeScale = pose.altitudeRadius / 38.0;
    this.seamlessUniverse.rootGroup.scale.setScalar(universeScale);
    this.seamlessUniverse.setCelestialBackdropTransform(universeScale, this.camera.position);
    this.seamlessUniverse.forestGroveGroup.visible = false;
    this.seamlessUniverse.forestGroveGroup.matrixWorldAutoUpdate = false;

    this.setSkyDomeAlpha(displayPlanet === 'capys_world' ? skyAlpha : skyAlpha * 0.25);
    if (displayPlanet !== 'capys_world') {
      _colorHelper.setHex(pSpec.skyHorizonHex);
    } else if (this.worldEnv) {
      _colorHelper.copy(this.worldEnv.currentHorizonSkyColor);
    } else {
      _colorHelper.setHex(this.activeBiome?.skyHex ?? 0x38bdf8);
    }
    _colorHelper.lerp(_seamlessSkyColor, 1.0 - skyAlpha);
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.copy(_colorHelper);
    } else {
      this.scene.background = _colorHelper.clone();
    }
  }

  public adjustZoom(delta: number): number {
    if (this.isUfoSequenceActive()) {
      const isCapytorioOblique =
        this.cosmicStage === 'playing' &&
        this.currentMode === 'capytorio' &&
        this.getCapytorioCameraMode() === 'oblique';
      return isCapytorioOblique
        ? this.capytorioObliqueZoomDist
        : (this.settings.cameraDistance ?? 1.0);
    }
    if (this.isVesselFlying()) {
      return this.adjustVesselThrottle(delta, false);
    }
    if (this.isAnatomyExplorerActive()) {
      return this.zoomAnatomyCamera(delta);
    }
    const isCapytorioOblique =
      this.cosmicStage === 'playing' &&
      this.currentMode === 'capytorio' &&
      this.getCapytorioCameraMode() === 'oblique';
    const allowAirUfoOrbit = this.isUfoAirFlightActive();
    const curDist = isCapytorioOblique
      ? this.capytorioObliqueZoomDist
      : (this.settings.cameraDistance ?? 1.0);
    const capytorioMinZoom = allowAirUfoOrbit
      ? CAPYTORIO_ZOOM_MIN_DIST
      : CAPYTORIO_ANATOMY_ZOOM_MIN_DIST;
    const step = isCapytorioOblique
      ? computeCapytorioZoomStep(curDist, delta, allowAirUfoOrbit, capytorioMinZoom)
      : computeSurfaceZoomStep(
          curDist,
          delta,
          this.cosmicStage === 'playing',
          this.currentMode === 'capytorio' ? allowAirUfoOrbit : true,
          SURFACE_ANATOMY_ZOOM_MIN_DIST
        );
    if (
      isCapytorioOblique &&
      allowAirUfoOrbit &&
      delta < 0 &&
      this.capytorioAutoLandAirDiveActive &&
      !this.capytorioLandingPadDeployPending
    ) {
      this.capytorioAutoLandAirDiveActive = false;
      this.capytorioAutoLandAirDiveElapsedSec = 0;
    }
    // Auto-land when zooming in to ground level while hovering over the Capytorio Landing Pad
    if (isCapytorioOblique && allowAirUfoOrbit && delta > 0) {
      const liveUfoRelY = Math.max(0, this.ufoFlightState.airPosY - UFO_CAPYTORIO_PAD_SURFACE_Y);
      if (
        shouldAutoLandOverCapytorioPad(
          this.ufoFlightState.airPosX,
          this.ufoFlightState.airPosZ,
          CAPYTORIO_WORLD_ORIGIN_X,
          CAPYTORIO_WORLD_ORIGIN_Z,
          curDist,
          step.nextDistance,
          CAPYTORIO_ZOOM_MIN_DIST,
          liveUfoRelY
        )
      ) {
        this.capytorioAirDescentCoastLogVel = 0;
        this.capytorioObliqueZoomDist = CAPYTORIO_ZOOM_MIN_DIST;
        this.landAirFlightUfo();
        return this.capytorioObliqueZoomDist;
      }
    }
    if (delta < 0 && step.launchToOrbit) {
      if (this.currentMode === 'capytorio' && allowAirUfoOrbit) {
        this.enterOrbitFromAirFlight(true);
        return this.adjustVesselThrottle(delta, true);
      } else if (this.currentMode !== 'capytorio') {
        this.enterOrbitFromForestWalk(step.launchTargetLogMeters);
        return this.adjustVesselThrottle(delta, true);
      }
    }
    if (isCapytorioOblique) {
      if (this.capytorioAirDescentCoastLogVel !== 0) {
        this.capytorioAirDescentCoastLogVel = 0;
      }
      if (
        delta > 0 &&
        this.cosmicStage === 'playing' &&
        !this.seamlessZoomActive &&
        !allowAirUfoOrbit &&
        this.heroCapyBuilt
      ) {
        const heroScale = Math.max(0.5, this.heroCapy?.scale.y || 1.0);
        const nextScaledDist = (step.nextDistance * CAPYTORIO_OBLIQUE_BASE_RADIUS_M) / heroScale;
        if (nextScaledDist < ANATOMY_AUTO_ENGAGE_RADIUS_M) {
          if (this.engageAnatomyExplorerFromZoomIn(nextScaledDist)) {
            return this.heroAnatomyCameraState.targetRadiusM;
          }
        }
      }
      this.capytorioObliqueZoomDist = step.nextDistance;
      this.capytorioController?.notifyUserManualZoom();
      if (step.nextDistance <= 2.2) {
        const prec = step.nextDistance < CAPYTORIO_ZOOM_MIN_DIST ? 1000 : 100;
        this.settings.cameraDistance = Math.round(step.nextDistance * prec) / prec;
        ProgressionService.saveSettings(this.settings);
      }
      return this.capytorioObliqueZoomDist;
    }
    if (
      delta > 0 &&
      this.cosmicStage === 'playing' &&
      !this.seamlessZoomActive &&
      !allowAirUfoOrbit &&
      this.heroCapyBuilt
    ) {
      const heroScale = Math.max(0.5, this.heroCapy?.scale.y || 1.0);
      const curCamDistToHero = Math.hypot(
        this.camera.position.x - this.heroCapy.position.x,
        this.camera.position.y - (this.heroCapy.position.y + 0.78 * heroScale),
        this.camera.position.z - this.heroCapy.position.z
      );
      const ratio = curDist > 1e-4 ? step.nextDistance / curDist : 1;
      const nextScaledDist = Math.min(
        (curCamDistToHero / heroScale) * ratio,
        (step.nextDistance * this.getForestAutoEngageBaseRadius(heroScale)) / heroScale
      );
      if (nextScaledDist < ANATOMY_AUTO_ENGAGE_RADIUS_M) {
        if (this.engageAnatomyExplorerFromZoomIn(nextScaledDist)) {
          return this.heroAnatomyCameraState.targetRadiusM;
        }
      }
    }
    this.settings.cameraDistance = step.nextDistance;
    this.updateSettings(this.settings);
    return this.settings.cameraDistance;
  }

  public addCameraTrauma(amount: number): void {
    this.cameraTrauma = Math.min(1.0, Math.max(0, this.cameraTrauma + amount));
  }

  public getCameraTrauma(): number {
    return this.cameraTrauma;
  }

  private updateAaaCameraFeelAndWorldVfx(dt: number, heroGroundY: number): void {
    const wx = this.heroCapy.position.x;
    const wy = this.heroCapy.position.y;
    const wz = this.heroCapy.position.z;

    let planarSpeed = 0;
    if (this.prevHeroPosInitialized) {
      const dx = wx - this.prevHeroWorldX;
      const dz = wz - this.prevHeroWorldZ;
      const rawSpeed = Math.hypot(dx, dz) / Math.max(0.001, dt);
      // Ignore instantaneous sector teleport jumps (> 42 m/s)
      planarSpeed = rawSpeed < 42 ? rawSpeed : 0;
    } else {
      this.prevHeroPosInitialized = true;
    }
    this.prevHeroWorldX = wx;
    this.prevHeroWorldZ = wz;

    // 1. Velocity-Reactive Dynamic Camera FOV (+0° to +5.4° smoothly damped; steady during
    // UFO air flight / cinematics, Capytorio oblique tactical view, and Anatomy Explorer)
    const baseFov = this.settings.fov || 58;
    const suppressDynamicFov =
      this.heroAnatomyCameraState.active ||
      this.isUfoAirFlightActive() ||
      this.isUfoSequenceActive() ||
      (this.currentMode === 'capytorio' && this.getCapytorioCameraMode() === 'oblique');
    const targetFovBoost = computeVelocityDynamicFovBoostDeg(
      planarSpeed,
      this.heroVelocity.y,
      suppressDynamicFov
    );
    this.dynamicFovOffset = THREE.MathUtils.lerp(
      this.dynamicFovOffset,
      targetFovBoost,
      1 - Math.exp(-7.5 * dt)
    );
    if (targetFovBoost === 0 && Math.abs(this.dynamicFovOffset) < 0.001) {
      this.dynamicFovOffset = 0;
    }
    const desiredFov = baseFov + this.dynamicFovOffset;
    if (Math.abs(this.camera.fov - desiredFov) > 0.04) {
      this.camera.fov = desiredFov;
      this.camera.updateProjectionMatrix();
    } else if (targetFovBoost === 0 && this.dynamicFovOffset === 0 && this.camera.fov !== baseFov) {
      this.camera.fov = baseFov;
      this.camera.updateProjectionMatrix();
    }

    // 2. Quadratic Trauma Screen-Shake (Squirrel Eiserloh GDC trauma^2 decay; steady in Anatomy Explorer)
    if (this.cameraTrauma > 0.001) {
      if (!this.heroAnatomyCameraState.active) {
        this.cameraShakePhase += dt * 38.0;
        const shakeMag = this.cameraTrauma * this.cameraTrauma * 0.24;
        this.camera.position.x += Math.sin(this.cameraShakePhase * 1.13) * shakeMag;
        this.camera.position.y += Math.cos(this.cameraShakePhase * 1.71) * shakeMag * 0.85;
      }
      this.cameraTrauma = Math.max(0, this.cameraTrauma - dt * 1.85);
    }

    // 3. Surface-Aware Sprint Dust / Cobblestone Puffs / Water Droplets & Foley Footsteps
    if (this.vfxEngine && this.heroCapy.visible) {
      const inWater =
        this.isSwimmingInPool ||
        heroGroundY < -0.18 ||
        (this.currentMode === 'spore' && wy <= 0.25);
      const rOrigin = Math.hypot(wx, wz);
      const onCauseway = !inWater && rOrigin > 35.5 && rOrigin < 76.0 && Math.abs(Math.abs(wx) - Math.abs(wz)) < 8.5;
      const stepSurface = this.vfxEngine.recordHeroMovementStep(
        wx,
        Math.max(heroGroundY, wy),
        wz,
        planarSpeed,
        dt,
        inWater,
        onCauseway
      );
      if (stepSurface && this.isGrounded) {
        AudioService.playFootstep(stepSurface);
      }

      this.vfxEngine.update(
        dt,
        this.worldEnv?.elapsedSeconds ?? 0,
        wx,
        wy,
        wz,
        this.worldEnv?.currentSunDir ?? this.gpuEngine.sunLight.position,
        this.worldEnv?.currentNightFactor ?? 0,
        this.settings.weatherMode === 'storm' ? 1 : this.settings.weatherMode === 'rain' ? 0.5 : 0,
        !this.seamlessZoomActive && this.cosmicStage === 'playing',
        this.settings.gpuQualityPreset === 'performance'
      );
    }
  }

  public handleResize(width: number, height: number) {
    if (this.disposed || width < 16 || height < 16) return;
    const safeW = Math.max(16, Math.floor(width));
    const safeH = Math.max(16, Math.floor(height));
    this.cachedViewportWidth = safeW;
    this.cachedViewportHeight = safeH;
    const curSize = this.renderer.getSize(_rendererSizeVec2);
    if (Math.floor(curSize.x) === safeW && Math.floor(curSize.y) === safeH) {
      return;
    }
    this.camera.aspect = safeW / safeH;
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
    this.renderer.setSize(safeW, safeH);
    this.gpuEngine?.handleResize(safeW, safeH);
    this.vfxEngine?.setPixelRatio(this.renderer.getPixelRatio());
    this.renderer.getDrawingBufferSize(_rendererSizeVec2);
    if (_rendererSizeVec2.x > 10 && _rendererSizeVec2.y > 10) {
      SHARED_OCCLUDER_VIEWPORT.set(_rendererSizeVec2.x, _rendererSizeVec2.y);
    }
    // Redraw immediately after setSize so the cleared canvas buffer never flashes black for a frame
    this.gpuEngine?.render();
  }

  public dispose() {
    this.disposed = true;
    this.unsubscribeCapytorioLua?.();
    this.unsubscribeCapytorioLua = null;
    this.deferredBootCancel?.();
    this.deferredBootCancel = null;
    this.forestHydrationCancel?.();
    this.forestHydrationCancel = null;
    this.idleWarmupCancel?.();
    this.idleWarmupCancel = null;
    if (this.activeCompileCancels.size > 0) {
      const pending = Array.from(this.activeCompileCancels);
      this.activeCompileCancels.clear();
      for (let i = 0; i < pending.length; i++) {
        pending[i]();
      }
    }
    this.cancelBuildingPlacementGhost(true);
    this.yuzuGhostRunActive = false;
    this.yuzuGhostRecorder.stopRun();
    this.exitCapytorioSimLabSandbox();
    this.stopCapytorioStarterTutorial(false);
    this.capytorioController?.cancelPendingUiSnapshot();
    this.flushCapytorioAutosave();
    ProgressionService.flushPendingSave();
    AudioService.dispose();
    this.physicsBridge?.dispose();
    this.capytorioUniverse?.dispose();
    this.cosmicBuilder?.dispose();
    this.seamlessUniverse?.dispose();
    this.chronoVessel?.dispose();
    this.chronoPad?.dispose();
    this.vfxEngine?.dispose();
    this.worldEnv?.dispose();
    this.profiler.dispose();
    this.gpuEngine?.dispose();
    this.runnerBannerTextureCache.forEach((tex) => tex.dispose());
    this.runnerBannerTextureCache.clear();
    this.sporeOrbSphereGeo?.dispose();
    this.sporeOrbDnaGeo?.dispose();
    this.sporeOrbPlanktonMat?.dispose();
    this.sporeOrbDnaMat?.dispose();
    this.sporeRippleTexture = null;
    this.sporeWaterMat?.dispose();
    this.capytorioRenderer?.dispose();
    this.heroAnatomyRig?.dispose();
    this.heroAnatomyRig = null;
    this.fallGuysGhostMat?.dispose();
    this.ufoLandingReticleGeo?.dispose();
    this.ufoLandingReticleMat?.dispose();
    disposeObject3DTree(this.scene);
    this.renderer.domElement.remove();
    this.renderer.dispose();
  }
}
