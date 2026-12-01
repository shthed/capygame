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
} from './CosmicUniverseBuilder';
import { SeamlessUniverseSimulator } from './SeamlessUniverseSimulator';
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
  dampShortestAngle,
  doesSphereBlockPlayerSightline,
  findNextEffectiveMitigationLevel,
  findPrevEffectiveMitigationLevel,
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
  TopLevelGameMode,
  UNIVERSE_SCALE_BANDS,
  UniverseScaleBandId,
  UniverseScaleTelemetry,
  ZONE_LOCATIONS,
  findNearestScaleBandIndex,
  formatPhysicalScaleMeters,
  isForestGameMode,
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
  GhostPoseScratch,
  QuantizedGhostRun,
  YuzuGhostRecorder,
  createGhostPoseScratch,
  loadBestYuzuGhostRun,
  sampleGhostRunAtTime,
  saveBestYuzuGhostRunIfFaster,
} from './physics/YuzuGhostRecorder';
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
import type { ForestBuilderHost } from './ForestDistrictBuilders';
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
  createAirFlightCameraPoseScratch,
  createCapytorioWalkHomeTargetScratch,
  createUfoFlightSample,
  createUfoFlightState,
  PLANET_HEMISPHERE_YAW_CAPYTORIO,
  PLANET_HEMISPHERE_YAW_FOREST,
  formatUfoAltitudeMeters,
  getTargetOrbitYawForHemisphere,
  getUfoLandingSiteSpec,
  isNearParkedUfo,
  isUfoCloseEnoughToLand,
  isUfoHighEnoughForOrbit,
  resolveCapytorioWalkHomeTarget,
  resolvePlanetHemisphereFromOrbitYaw,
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
  computeCircularOrbitalSpeedMps,
  createOrbitalNavigationState,
  resetOrbitalNavigationState,
  stepOrbitalAndReentryPhysics,
  type OrbitalPhysicsStepInput,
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
import { computeCosmicAgeGyr } from './SeamlessUniverseSimulator';
import {
  CAPYBARA_FOREST_LAUNCH_BASE_LOG,
  CAPYTORIO_OBLIQUE_BASE_RADIUS_M,
  CAPYTORIO_ORBIT_HANDOFF_DIST,
  CAPYTORIO_ORBIT_HANDOFF_LOG_METERS,
  CAPYTORIO_WALK_MAX_ZOOM_DIST,
  CAPYTORIO_ZOOM_MIN_DIST,
  FlightTrajectoryMode,
  MEDIA_SPEED_GEARS,
  MediaSpeedAction,
  STEADY_TARGET_GLIDE_MAX_LOG_PER_SEC,
  SURFACE_ZOOM_MIN_DIST,
  SURFACE_ZOOM_ORBIT_THRESHOLD,
  clampForwardFlightSpeed,
  computeAdaptiveCruiseSpeedMultiplier,
  computeCapytorioZoomStep,
  computeContinuousSpaceZoomLogSpeed,
  computeContinuousSurfaceZoomRate,
  computeInfiniteZoomHorizonMinPitch,
  computeOrbitalZoomThrottleStep,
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
  CapytorioDirection,
  CapytorioItemId,
  CapytorioMachineType,
  CapytorioRecipeId,
  CapytorioTechId,
} from './CapytorioData';
import type {
  CapytorioClipboardToolState,
  CapytorioFactoryEngine,
  CapytorioInserterFilterMode,
  CapytorioSavedBlueprint,
  CapytorioSelectionShape,
  CapytorioSerializedState,
  CapytorioSplitterPriority,
  CapytorioStepCallbacks,
  CapytorioTileInspection,
  CapytorioUiSnapshot,
  SmartBeltDragSession,
  SmartUndergroundBeltDragSession,
} from './CapytorioFactoryEngine';
import type { SmartPoleDragSession } from './capytorio/CapytorioElectricNetwork';
import type { SmartPipeDragSession } from './capytorio/CapytorioSmartDragPlanner';
import type { Capytorio3DRenderer } from './CapytorioMeshBuilder';
import type {
  ApplyCapytorioMapGenOptions,
  CapytorioMapGenConfig,
} from './capytorio/FactorioMapExchangeCodec';
import type {
  CapytorioAutopilotRunner,
  CapytorioAutopilotTutorialKind,
  StarterTutorialSnapshot,
  StarterTutorialSpeed,
} from './capytorio/CapytorioStarterTutorialRunner';
import {
  CAPYTORIO_TILE_SIZE_CONST as CAPYTORIO_TILE_SIZE,
  CAPYTORIO_WORLD_ORIGIN_X_CONST as CAPYTORIO_WORLD_ORIGIN_X,
  CAPYTORIO_WORLD_ORIGIN_Z_CONST as CAPYTORIO_WORLD_ORIGIN_Z,
  capytorioGridToWorldXLite as capytorioGridToWorldX,
  capytorioGridToWorldZLite as capytorioGridToWorldZ,
  worldToCapytorioGridXLite as worldToCapytorioGridX,
  worldToCapytorioGridZLite as worldToCapytorioGridZ,
} from './capytorio/CapytorioStateGuard';
import {
  getLoadedCapytorioRuntime,
  loadCapytorioRuntime,
  type CapytorioRuntimeBundle,
} from './capytorio/CapytorioModuleLoader';
import {
  findClearSanctuarySpot,
  getSanctuaryBuildingRadius,
  isSanctuarySpotClear,
} from './controllers/ForestPlacementMath';
import {
  isSurfaceUrlHashRoute,
  readInitialLocationRoute,
  resolveUniverseBandForLogMeters,
  type UrlHashRoute,
} from './UrlHashRoute';

const CAPYTORIO_OBLIQUE_PITCH_RAD = (68 * Math.PI) / 180;
const CAPYTORIO_HIGH_ORBIT_PITCH_RAD = (84 * Math.PI) / 180;
const _capytorioAltPose = {
  distScale: 1.0,
  altitudeRadius: CAPYTORIO_OBLIQUE_BASE_RADIUS_M,
  logAlt: Math.log10(CAPYTORIO_OBLIQUE_BASE_RADIUS_M),
  pitchRad: CAPYTORIO_OBLIQUE_PITCH_RAD,
  dy: Math.sin(CAPYTORIO_OBLIQUE_PITCH_RAD) * CAPYTORIO_OBLIQUE_BASE_RADIUS_M,
  dz: Math.cos(CAPYTORIO_OBLIQUE_PITCH_RAD) * CAPYTORIO_OBLIQUE_BASE_RADIUS_M,
};

function evaluateCapytorioAltitudePose(distScale: number) {
  const safeDist =
    Number.isFinite(distScale) && distScale > 0
      ? Math.max(CAPYTORIO_ZOOM_MIN_DIST, Math.min(CAPYTORIO_ORBIT_HANDOFF_DIST, distScale))
      : 1.0;
  const altitudeRadius = CAPYTORIO_OBLIQUE_BASE_RADIUS_M * safeDist;
  const logAlt = Math.log10(Math.max(1.0, altitudeRadius));
  const overheadBlend = THREE.MathUtils.smoothstep(logAlt, 2.0, 4.2);
  const pitchRad = THREE.MathUtils.lerp(
    CAPYTORIO_OBLIQUE_PITCH_RAD,
    CAPYTORIO_HIGH_ORBIT_PITCH_RAD,
    overheadBlend
  );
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
}

export class PlayStyleManager {
  public scene: THREE.Scene;
  public camera: THREE.PerspectiveCamera;
  public renderer: THREE.WebGLRenderer;
  public readonly isSoftwareGl: boolean;
  public readonly performanceLog = new PerformanceLogTracker();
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
  private adaptiveLowPerfStreak: number = 0;
  private pendingAdaptiveGpuConfig: GpuPipelineConfig | null = null;
  private readonly adaptiveMitigationResult: AdaptiveGpuMitigationResult = {
    level: 0,
    postProcessingEnabled: true,
    ssaoEnabled: true,
    bloomEnabled: true,
    shadowQuality: 'pcf_soft',
    antiAliasing: 'msaa_fxaa',
    resolutionScale: 1.0,
    maxCapyLodTier: 3,
    disabledFeatures: [],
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
  private readonly capytorioWalkHomeTargetScratch: CapytorioWalkHomeTargetScratch =
    createCapytorioWalkHomeTargetScratch();
  private ufoAltitudeMetersCached: number = 0;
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
  private ufoAirBoostHeld: boolean = false;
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
  private forestBuildersMod: typeof import('./ForestDistrictBuilders') | null = null;
  private forestBuildersPromise: Promise<typeof import('./ForestDistrictBuilders')> | null = null;
  private readonly chronoPadX: number = CHRONO_PAD_X;
  private readonly chronoPadZ: number = CHRONO_PAD_Z;

  // Dynamic Scale-Band Thumbnail Snapshot State (reusable 256x160 offscreen canvas, zero per-frame allocs)
  private thumbCanvas: HTMLCanvasElement | null = null;
  private thumbCtx: CanvasRenderingContext2D | null = null;
  private thumbStyleEpoch: number = 1;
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
  private lastPublishedPlanetHemisphere: PlanetHemisphereId = 'capytorio';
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
  private capytorioRuntime: CapytorioRuntimeBundle | null = null;
  private capytorioLoadPromise: Promise<CapytorioFactoryEngine | null> | null = null;
  private capytorioRenderer: Capytorio3DRenderer | null = null;
  private lastSyncedNauvisPlanetRev: number = -1;
  private capytorioUiAccum: number = 0;
  private capytorioAutoSaveDirty: boolean = false;
  private capytorioAutoSaveTimer: number = 0;
  private capytorioSimDirty: boolean = false;
  private capytorioSimSaveTimer: number = 0;
  private capytorioIdleSaveCancel: (() => void) | null = null;
  private pendingLandingPlayStyle: PlayStyle = 'sanctuary';
  private readonly capytorioStepCallbacks: CapytorioStepCallbacks;
  private activeSmartBeltDragSession: SmartBeltDragSession | null = null;
  private activeSmartUndergroundBeltDragSession: SmartUndergroundBeltDragSession | null = null;
  private activeSmartPoleDragSession: SmartPoleDragSession | null = null;
  private activeSmartPipeDragSession: SmartPipeDragSession | null = null;
  private smartDragFollowActive: boolean = false;
  private smartDragPointerNdcX: number = 0;
  private smartDragPointerNdcY: number = 0;
  private smartDragStartOffsetX: number = 0;
  private smartDragStartOffsetZ: number = 0;
  private smartDragCamAnchorX: number = 0;
  private smartDragCamAnchorZ: number = 0;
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
    if (m && isCapytorioMachineSolid(m.type, m.variantItemId)) return true;
    const r = 0.45;
    const gxPos = worldToCapytorioGridX(wx + r);
    const gxNeg = worldToCapytorioGridX(wx - r);
    const gzPos = worldToCapytorioGridZ(wz + r);
    const gzNeg = worldToCapytorioGridZ(wz - r);
    if (gxPos !== gx) {
      if (engine.isTileWater(gxPos, gz)) return true;
      const mp = engine.getMachineAt(gxPos, gz);
      if (mp && isCapytorioMachineSolid(mp.type, mp.variantItemId)) return true;
    }
    if (gxNeg !== gx) {
      if (engine.isTileWater(gxNeg, gz)) return true;
      const mn = engine.getMachineAt(gxNeg, gz);
      if (mn && isCapytorioMachineSolid(mn.type, mn.variantItemId)) return true;
    }
    if (gzPos !== gz) {
      if (engine.isTileWater(gx, gzPos)) return true;
      const mp = engine.getMachineAt(gx, gzPos);
      if (mp && isCapytorioMachineSolid(mp.type, mp.variantItemId)) return true;
    }
    if (gzNeg !== gz) {
      if (engine.isTileWater(gx, gzNeg)) return true;
      const mn = engine.getMachineAt(gx, gzNeg);
      if (mn && isCapytorioMachineSolid(mn.type, mn.variantItemId)) return true;
    }
    return false;
  };
  private heroPoleWeaveOffsetX: number = 0;
  private heroPoleWeaveOffsetZ: number = 0;
  private heroPoleWeaveRoll: number = 0;
  private heroPipeHopTimer: number = 0;
  private heroPipeHopDuration: number = 0.34;
  private heroLastPipeTileKey: string = '';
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
    // (Defer synthesizing 8 planetary PBR texture sets until surface worlds build so Multiverse boots instantly!)
    this.worldEnv = new RealisticWorldEnvironment(
      this.renderer,
      this.isSoftwareGl,
      ambientLight,
      hemiLight,
      dirLight,
      !skipCosmic
    );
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
    //    Keep all planetary surface groups hidden at Multiverse boot so Capytorio/Sanctuary never flicker!
    this.sanctuaryGroup.position.set(ZONE_LOCATIONS.sanctuary.x, 0, ZONE_LOCATIONS.sanctuary.z);
    this.sporeGroup.position.set(ZONE_LOCATIONS.spore.x, 0, ZONE_LOCATIONS.spore.z);
    // Capytorio3DRenderer manages world coordinates directly around (CAPYTORIO_WORLD_ORIGIN_X, 0, 0)
    this.capytorioGroup.position.set(0, 0, 0);
    this.runnerGroup.position.set(ZONE_LOCATIONS.runner.x, 0, ZONE_LOCATIONS.runner.z);
    this.fallGuysGroup.position.set(ZONE_LOCATIONS.fallguys.x, 0, ZONE_LOCATIONS.fallguys.z);

    this.worldBaseGroup.visible = skipCosmic;
    this.worldBaseGroup.matrixWorldAutoUpdate = skipCosmic;
    this.sanctuaryGroup.visible = skipCosmic;
    this.sanctuaryGroup.matrixWorldAutoUpdate = skipCosmic;
    this.sporeGroup.visible = skipCosmic;
    this.sporeGroup.matrixWorldAutoUpdate = skipCosmic;
    this.capytorioGroup.visible = skipCosmic;
    this.capytorioGroup.matrixWorldAutoUpdate = skipCosmic;
    this.runnerGroup.visible = skipCosmic;
    this.runnerGroup.matrixWorldAutoUpdate = skipCosmic;
    this.fallGuysGroup.visible = skipCosmic;
    this.fallGuysGroup.matrixWorldAutoUpdate = skipCosmic;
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

    this.physicsBridge = new PhysicsWorldBridge(!skipCosmic);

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
      this.ensureSurfaceWorldsBuilt();
      if (!this.isSoftwareGl) {
        this.schedulePostPaintAsyncCompile([
          this.chronoVessel.root,
          this.heroCapy,
          this.seamlessUniverse.celestialBackdropGroup,
        ]);
      }
      this.scheduleIdlePipelineWarmup();
      this.vesselMode = 'landed';
      this.chronoVessel.setMode('landed');
      if (initialHashRoute?.kind === 'factory') {
        this.enterCapytorio(true, {
          gx: initialHashRoute.gx,
          gz: initialHashRoute.gz,
          hasCoords: initialHashRoute.hasCoords,
        });
      } else if (initialHashRoute?.kind === 'forest') {
        this.chronoVessel.root.visible = false;
        this.enterForestGames(initialHashRoute.subMode, true, {
          x: initialHashRoute.x,
          z: initialHashRoute.z,
          hasCoords: initialHashRoute.hasCoords,
        });
      } else {
        this.switchMode(this.stats.selectedPlayStyle, true);
        this.chronoVessel.root.visible = false;
        this.setCosmicStage('playing');
      }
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
      if (!this.isSoftwareGl) {
        this.schedulePostPaintAsyncCompile([
          this.chronoVessel.root,
          this.seamlessUniverse.celestialBackdropGroup,
        ]);
      }
      this.emitCosmicState();
      this.callbacks.onUniverseScaleChange?.(this.getUniverseScaleTelemetry());
      this.scheduleDeferredBootWork();
    }
  }

  private schedulePostPaintAsyncCompile(targets: THREE.Object3D[]): void {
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

  private getNpcCapyLodTier(): CapyLodTier {
    return this.isSoftwareGl ? 0 : (Math.min(1, this.currentCapyLodTier) as CapyLodTier);
  }

  private getForestBuilderHost(): ForestBuilderHost {
    return this as unknown as ForestBuilderHost;
  }

  private ensureForestBuildersLoaded(): Promise<typeof import('./ForestDistrictBuilders')> {
    if (this.forestBuildersMod) {
      return Promise.resolve(this.forestBuildersMod);
    }
    if (!this.forestBuildersPromise) {
      this.forestBuildersPromise = import('./ForestDistrictBuilders').then((mod) => {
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
      this.sporeBuilt &&
      this.runnerBuilt &&
      this.fallGuysBuilt &&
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
    if (!this.sporeBuilt) {
      this.ensureSporeBuilt();
      return true;
    }
    if (!this.runnerBuilt) {
      this.ensureRunnerBuilt();
      return true;
    }
    if (!this.fallGuysBuilt) {
      this.ensureFallGuysBuilt();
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
    if (!this.isSoftwareGl && this.seamlessUniverse) {
      this.seamlessUniverse.ensureWoodlandGroveBuilt();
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

  private ensureSurfaceReadyForMode(mode: PlayStyle, stage?: CosmicStage): void {
    this.ensureHeroCapyBuilt();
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
    if (mode === 'capytorio') {
      // Standalone Capytorio never builds Forest districts or downloads the 4.24 MB Rapier3D worker
      this.buildCapytorioWorld();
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
      this.sanctuaryCapys[i].capy.visible = i < desiredBuddies;
    }

    const showSporeCritters = isForestPlaying && mode === 'spore';
    for (let i = 0; i < this.sporeCritters.length; i++) {
      const c = this.sporeCritters[i];
      c.mesh.visible = showSporeCritters && c.active;
    }

    const showRunnerHerd = isForestPlaying && mode === 'runner';
    const desiredRunnerHerd = showRunnerHerd
      ? Math.min(MAX_RUNNER_HERD, Math.max(0, this.runnerCapyCount - 1))
      : 0;
    for (let i = 0; i < this.runnerHerdMeshes.length; i++) {
      this.runnerHerdMeshes[i].visible = i < desiredRunnerHerd;
    }

    const showFallGuysRivals = isForestPlaying && mode === 'fallguys';
    const rivalCount = showFallGuysRivals
      ? this.proceduralConfig.districts.fallguys.rivalCount
      : 0;
    for (let i = 0; i < this.fallGuysRivals.length; i++) {
      this.fallGuysRivals[i].capy.visible = i < rivalCount;
    }
    if (this.fallGuysGhostCapy && !showFallGuysRivals) {
      this.fallGuysGhostCapy.visible = false;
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
      // Phase 0a: Upgrade fast 64x32 boot IBL to full prefiltered PMREM cubemap after Frame 1 paints
      if (!this.gpuEngine.isPmremUpgraded() && !this.isSoftwareGl) {
        this.gpuEngine.upgradeEnvironmentToPmrem();
        scheduleNext(45);
        return;
      }
      // Phase 0b: Build & pre-compile deferred heroCapy off the Frame-1 critical path
      if (!this.heroCapyBuilt) {
        this.ensureHeroCapyBuilt();
        scheduleNext(45);
        return;
      }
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

    // Collect one representative renderable per distinct Material so each idle tick compiles
    // only 1 unique shader program (~2-15ms) instead of stalling 15s compiling an entire subtree at once.
    const seenMatIds = new Set<string>();
    const queue: THREE.Object3D[] = [];
    const enqueueUniqueFrom = (root: THREE.Object3D | null | undefined) => {
      if (!root) return;
      root.traverse((obj) => {
        const rend = obj as THREE.Mesh;
        if (!rend.isMesh && !(obj as THREE.Points).isPoints && !(obj as THREE.Line).isLine && !(obj as THREE.Sprite).isSprite) {
          return;
        }
        const mat = rend.material;
        if (!mat) return;
        const mats = Array.isArray(mat) ? mat : [mat];
        let hasNewMat = false;
        for (let i = 0; i < mats.length; i++) {
          const m = mats[i];
          if (m && !seenMatIds.has(m.uuid)) {
            seenMatIds.add(m.uuid);
            hasNewMat = true;
          }
        }
        if (hasNewMat) {
          queue.push(obj);
        }
      });
    };

    enqueueUniqueFrom(this.chronoVessel?.root);
    enqueueUniqueFrom(this.seamlessUniverse.celestialBackdropGroup);
    enqueueUniqueFrom(this.heroCapy);
    enqueueUniqueFrom(this.sanctuaryGroup);
    enqueueUniqueFrom(this.worldBaseGroup);
    enqueueUniqueFrom(this.vfxEngine.rootGroup);
    enqueueUniqueFrom(this.worldEnv?.weatherMesh);
    enqueueUniqueFrom(this.worldEnv?.cloudGroup);
    enqueueUniqueFrom(this.chronoPad?.group);
    enqueueUniqueFrom(this.sporeWaterMesh);
    for (let i = 0; i < this.seamlessUniverse.rootGroup.children.length; i++) {
      enqueueUniqueFrom(this.seamlessUniverse.rootGroup.children[i]);
    }

    if (queue.length === 0) {
      this.gpuEngine?.markIdleWarmupComplete(true);
      return;
    }

    let index = 0;
    let timerId: number | null = null;
    let idleId: number | null = null;
    let cancelled = false;
    const stepDelayMs = this.isSoftwareGl ? 120 : 25;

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
            if (deadline.timeRemaining() > 4 || deadline.didTimeout) {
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
            scheduleNext();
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
    const comboMult =
      this.comboState.active && this.comboState.multiplier > 1
        ? 1 + (this.comboState.multiplier - 1) * 0.5
        : 1;
    const scaledDna =
      baseDna > 0 ? Math.max(1, Math.round(baseDna * pagodaMult * cfgMult * comboMult)) : 0;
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
    document.body.dataset.ufoPhase = this.ufoFlightState.phase;
    document.body.dataset.nearParkedUfo = this.nearParkedUfoCached ? 'true' : 'false';
    document.body.dataset.ufoCanLand = this.ufoCanLandHereCached ? 'true' : 'false';
    document.body.dataset.ufoCanEnterOrbit = this.ufoCanEnterOrbitCached ? 'true' : 'false';
    document.body.dataset.ufoFlyingHome =
      this.ufoFlyingHomeActive || this.capytorioWalkHomeActive ? 'true' : 'false';
    document.body.dataset.ufoAltitudeMeters = String(Math.round(this.ufoAltitudeMetersCached));
    document.body.dataset.logScale = this.currentLogScaleMeters.toFixed(2);
  }

  private computeDynamicShadowHalfExtent(): number {
    const camH = Math.max(12, Math.abs(this.camera.position.y));
    return THREE.MathUtils.clamp(Math.max(88, camH * 1.45), 88, 220);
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

  public setUfoAirBoost(held: boolean): void {
    this.ufoAirBoostHeld = held;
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
      const distToDisembark = Math.hypot(
        this.heroLocalPos.x - target.disembarkLocalX,
        this.heroLocalPos.z - target.disembarkLocalZ
      );
      if (distToUfo <= CAPYTORIO_WALK_HOME_ALREADY_AT_RADIUS || distToDisembark <= 1.4) {
        this.capytorioWalkHomeActive = false;
        this.callbacks.onModeNotification?.(
          target.isOnLandingPad ? 'Already at Home Landing Pad.' : 'Already at landed UFO.'
        );
        return true;
      }
      this.capytorioWalkHomeActive = true;
      AudioService.playCapytorioUiClick('tool');
      NativeBridge.haptic('tick');
      this.syncUfoDomDataset();
      this.emitTelemetry();
      this.callbacks.onModeNotification?.(
        target.isOnLandingPad ? 'Running back to Home Landing Pad…' : 'Running back to landed UFO…'
      );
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
   * Seamless reverse mirror of `enterOrbitFromAirFlight`: hands off from Capytorio orbital
   * spaceflight directly into high-altitude `air_flight` at the exact matching altitude and
   * horizontal anchor (never jumping straight to the ground).
   */
  private enterAirFlightFromOrbit(
    handoffLogMeters: number,
    incomingVelLogPerSec: number = 0
  ): void {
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

    this.continuousZoomHoldElapsedSec += dt;
    const dir = this.continuousZoomHoldDir;
    const isCapytorioOblique =
      this.currentMode === 'capytorio' && this.getCapytorioCameraMode() === 'oblique';
    const allowAirUfoOrbit = this.isUfoAirFlightActive();

    if (isCapytorioOblique) {
      const curDist = this.capytorioObliqueZoomDist;
      const rateLnPerSec = computeContinuousSurfaceZoomRate(dir, this.continuousZoomHoldElapsedSec, curDist);
      const nextDist = curDist * Math.exp(rateLnPerSec * dt);

      if (dir === -1 && nextDist >= CAPYTORIO_ORBIT_HANDOFF_DIST) {
        this.capytorioObliqueZoomDist = CAPYTORIO_ORBIT_HANDOFF_DIST;
        if (allowAirUfoOrbit) {
          this.enterOrbitFromAirFlight(true);
        } else {
          this.enterOrbitFromCapytorioWalk(true);
        }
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

      this.capytorioObliqueZoomDist = THREE.MathUtils.clamp(
        nextDist,
        CAPYTORIO_ZOOM_MIN_DIST,
        CAPYTORIO_ORBIT_HANDOFF_DIST
      );
      if (this.capytorioObliqueZoomDist <= 2.2) {
        this.settings.cameraDistance = Math.round(this.capytorioObliqueZoomDist * 100) / 100;
      }
      return;
    }

    // Forest Games / Chase surface camera
    const curDist = this.settings.cameraDistance ?? 1.0;
    const linearSpeed = dir === -1 ? 2.4 : -2.6;
    const nextDist = curDist + linearSpeed * dt;
    if (dir === -1 && nextDist >= SURFACE_ZOOM_ORBIT_THRESHOLD) {
      this.settings.cameraDistance = SURFACE_ZOOM_ORBIT_THRESHOLD;
      if (this.currentMode === 'capytorio' && allowAirUfoOrbit) {
        this.enterOrbitFromAirFlight(true);
      } else if (this.currentMode === 'capytorio') {
        this.enterOrbitFromCapytorioWalk(true);
      } else {
        this.enterOrbitFromForestWalk(CAPYBARA_FOREST_LAUNCH_BASE_LOG + 0.55);
      }
      return;
    }
    this.settings.cameraDistance =
      Math.round(THREE.MathUtils.clamp(nextDist, SURFACE_ZOOM_MIN_DIST, SURFACE_ZOOM_ORBIT_THRESHOLD) * 100) / 100;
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
      out.canLand = !blocked;
      out.padX = targetPadX;
      out.padSurfaceY = onHomePad ? UFO_CAPYTORIO_PAD_SURFACE_Y : 0.0;
      out.padZ = targetPadZ;
      out.disembarkGroundY = 0.0;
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

    // Apply gentle damped atmospheric entry momentum after crossing inward from orbit,
    // cushioned smoothly by supersonic aerodynamic heat resistance during peak heating.
    if (isCapytorio && Math.abs(this.capytorioAirDescentCoastLogVel) > 0.015) {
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
      ? computeAirFlightSpeedForAltitude(preLivePose?.altitudeRadius ?? 55, this.ufoAirBoostHeld)
      : 38 * (this.ufoAirBoostHeld ? 1.75 : 1.0);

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
      this.syncCapytorioHighAltitudePlanetSurface(
        dt,
        state.airPosX,
        0,
        state.airPosZ,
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
        this.capytorioEngine.step(dt, this.capytorioStepCallbacks);
        this.noteCapytorioSimulationStepped(dt);
        this.ensureCapytorioRenderer()?.sync(
          this.capytorioEngine,
          state.airPosX,
          state.airPosZ,
          dt,
          elapsedSec,
          true,
          liveAltRadius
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

    if (this.placementGhost.active) {
      this.cancelBuildingPlacementGhost(true);
    }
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
    if (this.autoLandAtForestPending && this.autoLandTargetMode === 'capytorio') {
      return true;
    }
    if (this.autoLandAtForestPending && this.autoLandTargetMode === 'sanctuary') {
      return false;
    }
    return this.lastLaunchSourceMode === 'capytorio';
  }

  public isPlanetaryUfoOrbitActive(): boolean {
    if (!this.seamlessZoomActive) return false;
    return (
      this.launchedFromSurfaceOrbit ||
      this.isCapytorioOrbitalFlightActive() ||
      (this.autoLandAtForestPending && this.autoLandTargetMode === 'sanctuary')
    );
  }

  public getCurrentPlanetHemisphere(): PlanetHemisphereId {
    if (this.autoLandAtForestPending) {
      return this.autoLandTargetMode === 'sanctuary' ? 'forest' : 'capytorio';
    }
    return resolvePlanetHemisphereFromOrbitYaw(this.cosmicOrbitYaw);
  }

  /**
   * Smoothly orbits the UFO 180 degrees around Capy-Earth to the opposite hemisphere
   * (Capytorio Industrial Continent <-> Forest World Sanctuary).
   */
  public orbitToPlanetHemisphere(target: PlanetHemisphereId): void {
    if (this.disposed) return;
    if (!this.seamlessZoomActive) {
      this.launchIntoCosmos(
        UFO_ORBIT_TARGET_LOG_METERS,
        this.currentMode === 'capytorio' ? 'capytorio' : 'sanctuary'
      );
    }
    this.autoLandAtForestPending = false;
    this.autoZoomDirection = 0;
    this.cruiseVelocityLogPerSec = 0;
    this.targetCruiseVelocityLogPerSec = 0;
    this.launchedFromSurfaceOrbit = true;
    this.orbitalHemisphereSlewTargetYaw = getTargetOrbitYawForHemisphere(target);
    if (this.currentLogScaleMeters < 6.45 || this.currentLogScaleMeters > 7.75) {
      this.targetLogScaleMeters = UFO_ORBIT_TARGET_LOG_METERS;
    }
    AudioService.playUiClick('select');
    this.callbacks.onModeNotification?.(
      target === 'forest'
        ? 'Orbiting to far hemisphere · Forest World (22.5°N 138.0°W)'
        : 'Orbiting to near hemisphere · Capytorio (22.5°N 42.0°E)'
    );
    this.callbacks.onUniverseScaleChange?.(this.getUniverseScaleTelemetry());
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
    if (this.capytorioEngine.machines.size > 0 || this.capytorioEngine.craftingQueue.length > 0) {
      this.capytorioSimDirty = true;
      this.capytorioSimSaveTimer += dt;
    }
  }

  private scheduleIdleCapytorioAutosave(): void {
    if (
      this.disposed ||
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
      this.callbacks.onCapytorioFactorySaved?.(this.capytorioEngine.serialize(), false);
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
    this.callbacks.onCapytorioFactorySaved?.(this.capytorioEngine.serialize(), true);
    return true;
  }

  public serializeCapytorioStateIfLoaded(): PlayerStats['capytorioFactory'] {
    if (!this.capytorioEngine) return undefined;
    return this.capytorioEngine.serialize();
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
      this.cosmicBuilderLoadPromise = import('./CosmicUniverseBuilder')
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
      this.vfxEngine.godRayGroup.visible = false;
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
    AudioService.setAmbientMode('cosmic');

    this.autoLandAtForestPending = false;
    this.orbitalAscentFromSurfaceActive = false;
    this.lastLaunchSourceMode = 'sanctuary';
    this.autoLandTargetMode = 'sanctuary';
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
    targetCoords?: { x: number; z: number; hasCoords?: boolean }
  ): void {
    if (this.disposed) return;
    this.stopCapytorioStarterTutorial(false);
    this.flushCapytorioAutosave();
    AudioService.updateCapytorioAmbient(0, 0, false);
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
    this.seamlessZoomActive = false;
    this.seamlessUniverse?.hide();
    this.currentMode = subMode;
    this.setCosmicStage('playing', { skipCameraSnap: true, skipRender: true });
    this.switchMode(subMode, instant);
    if (targetCoords?.hasCoords) {
      this.setForestLocation(targetCoords.x, targetCoords.z);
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

  /**
   * Switches cleanly into standalone Capytorio factory mode with Forest Games and Infinite Zoom paused & hidden,
   * while preserving Capytorio's parked UFO and orbital launch sequence.
   */
  public enterCapytorio(
    instant: boolean = true,
    targetCoords?: { gx: number; gz: number; hasCoords?: boolean }
  ): void {
    if (this.disposed) return;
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
    this.seamlessZoomActive = false;
    this.seamlessUniverse?.hide();
    this.currentMode = 'capytorio';
    this.setCosmicStage('playing', { skipCameraSnap: true, skipRender: true });
    this.switchMode('capytorio', instant);
    if (targetCoords?.hasCoords && (targetCoords.gx !== 0 || targetCoords.gz !== 0)) {
      this.setCapytorioLocation(targetCoords.gx, targetCoords.gz);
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
   * Navigates immediately to a parsed URL hash route (`#factory,gx,gz`, `#zoom,level`, `#forest,...`).
   */
  public applyUrlHashRoute(route: UrlHashRoute): void {
    if (this.disposed) return;
    if (route.kind === 'factory') {
      if (!this.seamlessZoomActive && this.currentMode === 'capytorio' && this.cosmicStage === 'playing') {
        this.setCapytorioLocation(route.gx, route.gz);
      } else {
        this.enterCapytorio(true, {
          gx: route.gx,
          gz: route.gz,
          hasCoords: route.hasCoords,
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
      if (route.hasCoords) {
        this.setForestLocation(route.x, route.z);
      }
    } else {
      this.enterForestGames(route.subMode, true, {
        x: route.x,
        z: route.z,
        hasCoords: route.hasCoords,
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
      if (this.ufoFlightState.phase === 'air_flight') {
        return {
          kind: 'factory',
          gx: worldToCapytorioGridX(this.ufoFlightState.airPosX),
          gz: worldToCapytorioGridZ(this.ufoFlightState.airPosZ),
          hasCoords: true,
        };
      }
      // Keep `#factory,0,0` stable when standing at the default Landing Pad spawn spot
      if (Math.hypot(this.heroLocalPos.x, this.heroLocalPos.z - 4.35) < 0.85) {
        return {
          kind: 'factory',
          gx: 0,
          gz: 0,
          hasCoords: true,
        };
      }
      return {
        kind: 'factory',
        gx: worldToCapytorioGridX(CAPYTORIO_WORLD_ORIGIN_X + this.heroLocalPos.x),
        gz: worldToCapytorioGridZ(CAPYTORIO_WORLD_ORIGIN_Z + this.heroLocalPos.z),
        hasCoords: true,
      };
    }

    const subMode: ForestSubMode = isForestGameMode(this.currentMode)
      ? this.currentMode
      : 'sanctuary';
    return {
      kind: 'forest',
      subMode,
      x: Math.round(this.heroLocalPos.x),
      z: Math.round(this.heroLocalPos.z),
      hasCoords: true,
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
      const showForestGrove = !isCapytorioTarget;
      this.seamlessUniverse.forestGroveGroup.visible = showForestGrove;
      this.seamlessUniverse.forestGroveGroup.matrixWorldAutoUpdate = showForestGrove;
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
        this.capytorioEngine.step(dt, this.capytorioStepCallbacks);
        this.noteCapytorioSimulationStepped(dt);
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
          dt,
          this.worldEnv?.elapsedSeconds ?? performance.now() * 0.001,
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
      this.ufoCanEnterOrbitCached =
        isCapytorio && startLivePose ? isUfoHighEnoughForOrbit(startLivePose.altitudeRadius) : false;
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
    if (this.seamlessZoomActive || this.cosmicStage !== 'playing') return false;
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
    if (this.seamlessZoomActive || this.cosmicStage !== 'playing') return false;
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
      antiAliasing: s.gpuAntiAliasing ?? 'msaa_fxaa',
      resolutionScale: s.gpuResolutionScale ?? 1.0,
      bloomEnabled: s.gpuBloomEnabled !== false,
      bloomStrength: s.gpuBloomStrength ?? 0.15,
      ssaoEnabled: s.gpuSsaoEnabled !== false,
      sharpenAmount: s.gpuSharpenAmount ?? 0.26,
      drawDistance: s.drawDistance ?? 650,
    };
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
    out.antiAliasing = s.gpuAntiAliasing ?? 'msaa_fxaa';
    out.resolutionScale = s.gpuResolutionScale ?? 1.0;
    out.bloomEnabled = s.gpuBloomEnabled !== false;
    out.bloomStrength = s.gpuBloomStrength ?? 0.15;
    out.ssaoEnabled = s.gpuSsaoEnabled !== false;
    out.sharpenAmount = s.gpuSharpenAmount ?? 0.26;
    out.drawDistance = s.drawDistance ?? 650;

    if (mitigationLevel > 0 && s.lock60FpsGovernor !== false) {
      const m = computeAdaptiveGpuMitigation(
        out,
        s.autoCapyLod !== false,
        s.manualCapyLodTier ?? 3,
        mitigationLevel,
        this.adaptiveMitigationResult
      );
      out.postProcessingEnabled = m.postProcessingEnabled;
      out.ssaoEnabled = m.ssaoEnabled;
      out.bloomEnabled = m.bloomEnabled;
      out.shadowQuality = m.shadowQuality;
      out.antiAliasing = m.antiAliasing;
      out.resolutionScale = m.resolutionScale;
    } else {
      this.adaptiveMitigationResult.level = 0;
      this.adaptiveMitigationResult.maxCapyLodTier = s.autoCapyLod !== false ? 3 : (s.manualCapyLodTier ?? 3);
      this.adaptiveMitigationResult.disabledFeatures = [];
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
    if (Math.abs((newSettings.cameraDistance ?? 1.0) - prevCamDist) > 0.005) {
      this.capytorioObliqueZoomDist = THREE.MathUtils.clamp(
        newSettings.cameraDistance ?? 1.0,
        CAPYTORIO_ZOOM_MIN_DIST,
        CAPYTORIO_ORBIT_HANDOFF_DIST
      );
    }
    const nextCapytorioCam = this.getCapytorioCameraMode();
    if (nextCapytorioCam !== prevCapytorioCam && this.currentMode === 'capytorio') {
      this.setCapytorioCameraMode(nextCapytorioCam);
    }
    const nextBeltSpill = Boolean(newSettings.capytorioBeltEndSpill);
    if (this.capytorioEngine && this.capytorioEngine.beltEndSpillEnabled !== nextBeltSpill) {
      this.capytorioEngine.beltEndSpillEnabled = nextBeltSpill;
      this.emitCapytorioSnapshot();
    }
    this.performanceLog.lock60FpsEnabled = newSettings.lock60FpsGovernor !== false;
    this.performanceLog.fpsTarget = newSettings.fpsTarget ?? 60;
    this.performanceLog.maxFpsLimit = newSettings.maxFpsLimit ?? 60;
    this.flightTrajectory = newSettings.flightTrajectory === 'straight' ? 'straight' : 'spiral';

    // Reset adaptive degradation whenever user explicitly changes graphics/FPS settings
    this.adaptiveMitigationLevel = 0;
    this.adaptiveLowPerfStreak = 0;
    this.adaptiveRecoveryAccumSec = 0;
    this.pendingAdaptiveGpuConfig = null;
    this.performanceLog.activeGovernorTier = 0;
    this.performanceLog.disabledFeatures = [];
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

    const activeCapytorioAltRadius =
      this.ufoFlightState.phase === 'air_flight'
        ? this.ufoLiveAltPoseScratch.altitudeRadius
        : this.capytorioObliqueZoomDist * CAPYTORIO_OBLIQUE_BASE_RADIUS_M;
    const isCapytorioObliqueHighAlt =
      isSurfaceVisible &&
      this.cosmicStage === 'playing' &&
      !this.seamlessZoomActive &&
      this.currentMode === 'capytorio' &&
      this.getCapytorioCameraMode() === 'oblique' &&
      activeCapytorioAltRadius > 55;

    if (isCapytorioObliqueHighAlt) {
      const pose =
        this.ufoFlightState.phase === 'air_flight'
          ? this.ufoLiveAltPoseScratch
          : evaluateCapytorioAltitudePose(this.capytorioObliqueZoomDist);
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
      // Keep 10m..42km 100% genuine Factorio Nauvis clipmaps + drifting clouds before activating orbital globe
      this.capytorioPlanetFadeActive = pose.altitudeRadius > 42_000;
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

      if (Math.abs(this.camera.far - farInfo.cameraFar) > 0.5 || (!this.seamlessZoomActive && this.camera.near !== 0.1)) {
        if (!this.seamlessZoomActive) {
          this.camera.near = 0.1;
        }
        this.camera.far = farInfo.cameraFar;
        this.camera.updateProjectionMatrix();
      }

      if (this.worldEnv) {
        this.worldEnv.skyMesh.position.set(this.camera.position.x, 0, this.camera.position.z);
        this.worldEnv.skyMesh.scale.setScalar(farInfo.skyScale);
        // Forest World sits on the opposite hemisphere: never render Sanctuary's mountain ring on Capytorio's map
        this.worldEnv.mountainMesh.visible =
          isSurfaceVisible &&
          farInfo.showMountains &&
          !suppressArchipelagoForCapytorio &&
          this.currentMode !== 'capytorio';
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
        const showForestGrove =
          isSurfaceVisible &&
          !suppressArchipelagoForCapytorio &&
          (this.currentMode !== 'capytorio' || this.zoneTransition.active) &&
          ((this.seamlessZoomActive &&
            this.currentLogScaleMeters >= -0.85 &&
            this.currentLogScaleMeters <= 3.1) ||
            (!this.seamlessZoomActive && this.cosmicStage === 'playing'));
        this.seamlessUniverse.forestGroveGroup.visible = showForestGrove;
        this.seamlessUniverse.forestGroveGroup.matrixWorldAutoUpdate = showForestGrove;
      }
    }

    if (isSurfaceVisible && this.cosmicStage === 'playing' && !this.seamlessZoomActive) {
      if (!this.zoneTransition.active) {
        const camX = this.camera.position.x;
        const camZ = this.camera.position.z;

        const visSanctuary =
          !suppressArchipelagoForCapytorio &&
          shouldRenderDistrict(
            ZONE_LOCATIONS.sanctuary.x,
            ZONE_LOCATIONS.sanctuary.z,
            40,
            camX,
            camZ,
            drawDist,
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
            drawDist,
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
            drawDist,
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
            drawDist,
            this.currentMode === 'fallguys'
          );

        this.sanctuaryGroup.visible = visSanctuary;
        this.sanctuaryGroup.matrixWorldAutoUpdate = visSanctuary;
        this.sporeGroup.visible = visSpore;
        this.sporeGroup.matrixWorldAutoUpdate = visSpore;
        this.capytorioGroup.visible = visCapytorio;
        this.capytorioGroup.matrixWorldAutoUpdate = visCapytorio;
        this.runnerGroup.visible = visRunner;
        this.runnerGroup.matrixWorldAutoUpdate = visRunner;
        this.fallGuysGroup.visible = visFallGuys;
        this.fallGuysGroup.matrixWorldAutoUpdate = visFallGuys;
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
    this.sanctuaryGroup.visible = showForestIsland;
    this.sanctuaryGroup.matrixWorldAutoUpdate = showForestIsland;
    this.sporeGroup.visible = showForestIsland;
    this.sporeGroup.matrixWorldAutoUpdate = showForestIsland;
    this.capytorioGroup.visible = !showForestIsland;
    this.capytorioGroup.matrixWorldAutoUpdate = !showForestIsland;
    this.runnerGroup.visible = showForestIsland;
    this.runnerGroup.matrixWorldAutoUpdate = showForestIsland;
    this.fallGuysGroup.visible = showForestIsland;
    this.fallGuysGroup.matrixWorldAutoUpdate = showForestIsland;
    if (this.seamlessUniverse) {
      this.seamlessUniverse.forestGroveGroup.visible = showForestIsland;
      this.seamlessUniverse.forestGroveGroup.matrixWorldAutoUpdate = showForestIsland;
    }

    this.heroVelocity.set(0, 0, 0);
    this.pointerTargetX = null;
    this.heroCapy.scale.setScalar(1.0);
    this.heroCapy.visible = true;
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
        this.physicsBridge?.getSeeSawTiltAngle() ?? 0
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
      const showForestGrove = stage === 'playing' && this.currentMode !== 'capytorio';
      this.seamlessUniverse.forestGroveGroup.visible = showForestGrove;
      this.seamlessUniverse.forestGroveGroup.matrixWorldAutoUpdate = showForestGrove;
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
    const showHeroForStage = stage === 'playing' && !this.isUfoSequenceActive();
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
    this.orbitalHemisphereSlewTargetYaw = null;
    if (resolvePlanetHemisphereFromOrbitYaw(this.cosmicOrbitYaw) !== 'forest') {
      this.cosmicOrbitYaw = PLANET_HEMISPHERE_YAW_FOREST;
    }
    this.engageForestLandingDescent();
  }

  public engageCapytorioLanding(options?: {
    rapidFromUniverse?: boolean;
    deployLandingPadOnTouchdown?: boolean;
  }): void {
    if (
      this.seamlessZoomActive &&
      this.autoLandAtForestPending &&
      this.autoLandTargetMode === 'capytorio'
    ) {
      return;
    }
    const rapidFromUniverse = options?.rapidFromUniverse ?? true;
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
    this.autoLandTargetMode = 'capytorio';
    this.lastLaunchSourceMode = 'capytorio';
    this.orbitalHemisphereSlewTargetYaw = null;
    if (resolvePlanetHemisphereFromOrbitYaw(this.cosmicOrbitYaw) !== 'capytorio') {
      this.cosmicOrbitYaw = PLANET_HEMISPHERE_YAW_CAPYTORIO;
    }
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
    // so the player races cleanly through galaxies -> solar system -> planet -> clouds -> surface!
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
    if (this.placementGhost.active) {
      this.cancelBuildingPlacementGhost(true);
    }
    this.flushCapytorioAutosave();
    AudioService.updateCapytorioAmbient(0, 0, false);
    const clampedTarget = THREE.MathUtils.clamp(
      targetLogMeters,
      MIN_UNIVERSE_LOG_METERS,
      MAX_UNIVERSE_LOG_METERS
    );
    this.lastLaunchSourceMode = sourceMode;
    this.launchedFromSurfaceOrbit = true;
    this.orbitalHemisphereSlewTargetYaw = null;
    this.capytorioPlanetFadeActive = false;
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
      if (sourceMode === 'capytorio') {
        this.cosmicOrbitYaw = PLANET_HEMISPHERE_YAW_CAPYTORIO;
        this.cosmicOrbitPitch =
          typeof startLogMeters === 'number' && Number.isFinite(startLogMeters)
            ? THREE.MathUtils.clamp(this.surfaceCamPitch, 0.25, 1.54)
            : 1.18;
      } else {
        // Forest World sits on the opposite hemisphere (180° around the planet from Capytorio)
        this.cosmicOrbitYaw = PLANET_HEMISPHERE_YAW_FOREST;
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
    this.syncCapytorioOrbitalPyramidToGlobe(this.heroLocalPos.x, this.heroLocalPos.z);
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
      this.sanctuaryCapys[i].capy.visible = i < desiredBuddies;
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
    });

    const desiredBuddies = this.getDesiredBuddyCount();
    for (let i = 0; i < this.sanctuaryCapys.length; i++) {
      this.sanctuaryCapys[i].capy.visible = i < desiredBuddies;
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

  public setPerformanceAnalysisEnabled(enabled: boolean): void {
    this.profiler.setEnabled(enabled);
  }

  public getPerformanceAnalysisSnapshot(): PerformanceAnalysisSnapshot {
    return this.profiler.getTelemetrySnapshot();
  }

  public formatPerformanceAnalysisReport(): string {
    return this.profiler.formatAnalysisReport();
  }

  public generatePerformanceDebugReport(mode: 'summary' | 'detail' | 'analysis' = 'summary'): string {
    if (mode === 'analysis') {
      return this.profiler.formatAnalysisReport();
    }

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

    if (mode === 'summary') {
      const sLines: string[] = [];
      sLines.push('=== CAPYGAME PERF SUMMARY ===');
      sLines.push(`Target: ${perf.fpsTarget} FPS | Max Cap: ${capLabel} (AutoOpt: ${perf.autoOptimizerEnabled ? `ON T${perf.activeGovernorTier}` : 'OFF'})`);
      sLines.push(`Live: ${perf.liveFps} | Avg: ${perf.avgFps} | Min: ${perf.minFps} | Drops: ${perf.droppedFramesCount} | Avg ${perf.avgFrameMs}ms / P95 ${perf.p95FrameMs}ms / Spike ${perf.maxFrameMs}ms`);
      sLines.push(`Scene: ${this.currentMode} · ${this.cosmicStage} | Scale: ${this.currentLogScaleMeters.toFixed(1)} log-m (T+${computeCosmicAgeGyr(this.currentLogScaleMeters).toFixed(2)} Gyr)`);
      sLines.push(`Vessel: ${this.vesselMode} | Velocity: ${this.cruiseVelocityLogPerSec.toFixed(1)} log/s`);
      sLines.push(`GPU: ${gpu.backendLabel} (${gpu.gpuRenderer ? gpu.gpuRenderer.slice(0, 32) : 'Default'}) | Preset: ${gpu.qualityPreset}`);
      sLines.push(`Pipeline: Shadows ${gpu.shadowCasterMode.toUpperCase()} (${gpu.shadowMapSize}px) | Bloom: ${gpu.bloomEnabled ? 'ON' : 'OFF'} | SSAO: ${gpu.ssaoEnabled ? 'ON' : 'OFF'} | AA: ${gpu.antiAliasing} | Scale: ${gpu.resolutionScale}x (DPR ${gpu.effectivePixelRatio})`);
      sLines.push(`Opt Cuts: ${disabledStr}`);
      const heapStr =
        gpu.jsHeapUsedMB !== null
          ? `${gpu.jsHeapUsedMB}/${gpu.jsHeapTotalMB ?? '?'}MB`
          : 'N/A';
      sLines.push(`Draw: ${gpu.drawCalls} calls | ${(rInfo?.render?.triangles ?? gpu.triangles).toLocaleString()} tris | Geo/Tex: ${rInfo?.memory?.geometries ?? gpu.geometriesInVram} geos, ${rInfo?.memory?.textures ?? gpu.texturesInVram} texs`);
      sLines.push(`Memory: JS Heap ${heapStr} | Est VRAM ${gpu.estimatedTotalVramMB}MB (Geo ${gpu.estimatedGeoVramMB} + Tex ${gpu.estimatedTexVramMB} + FBO ${gpu.estimatedRenderTargetVramMB})${gpu.lowMemoryModeActive ? ' [LEAN MEM]' : ''}`);
      sLines.push('Incidents:');
      if (perf.entries.length === 0) {
        sLines.push(`- Zero frame drops recorded (steady ${perf.fpsTarget} FPS target).`);
      } else {
        perf.entries.slice(0, 8).forEach((e, i) => {
          const rep = e.repeatCount && e.repeatCount > 1 ? ` [x${e.repeatCount}]` : '';
          const fpsRange = e.minFps && e.maxFps && e.minFps !== e.maxFps ? `${e.minFps}-${e.maxFps}` : `${e.fps}`;
          const timeRange = e.lastElapsedLabel && e.lastElapsedLabel !== e.elapsedLabel ? `${e.elapsedLabel}-${e.lastElapsedLabel}` : e.elapsedLabel;
          sLines.push(`- (${i + 1})${rep} T+${timeRange} | ${fpsRange} FPS (${e.maxFrameMs ?? e.frameMs}ms) | ${e.stageLabel} | ${e.cause} -> ${e.mitigation}`);
        });
      }
      sLines.push('================================');
      return sLines.join('\n');
    }

    const lines: string[] = [];
    lines.push('=== CAPYGAME PERFORMANCE DEBUG REPORT ===');
    lines.push(`Generated: ${new Date().toISOString()}`);
    lines.push(`Uptime: ${Math.floor(performance.now() / 1000)}s`);
    lines.push(`Target FPS: ${perf.fpsTarget} FPS | Max Cap: ${capLabel} (Auto GPU Optimizer: ${perf.autoOptimizerEnabled ? `ON Tier ${perf.activeGovernorTier}` : 'OFF'})`);
    lines.push(`Active GPU Reductions: ${disabledStr}`);
    lines.push('');
    lines.push('--- REAL-TIME PACING & FPS ---');
    lines.push(`Live FPS: ${perf.liveFps}`);
    lines.push(`Average FPS: ${perf.avgFps}`);
    lines.push(`Min FPS: ${perf.minFps}`);
    lines.push(`Avg Frame Duration: ${perf.avgFrameMs} ms`);
    lines.push(`P95 Frame Duration: ${perf.p95FrameMs} ms`);
    lines.push(`Max Frame Spike: ${perf.maxFrameMs} ms`);
    lines.push(`Total Dropped Frames: ${perf.droppedFramesCount}`);
    lines.push(`Alert Count: ${perf.alertCount}`);
    lines.push(`Last Alert: ${perf.lastAlertSummary ?? 'None'}`);
    lines.push('');
    lines.push('--- SCENE & SCALE CONTEXT ---');
    lines.push(`Current Mode: ${this.currentMode}`);
    lines.push(`Cosmic Stage: ${this.cosmicStage}`);
    lines.push(`Seamless Zoom Active: ${this.seamlessZoomActive}`);
    lines.push(`Log Scale Meters: ${this.currentLogScaleMeters.toFixed(2)} (Target: ${this.targetLogScaleMeters.toFixed(2)})`);
    lines.push(`Vessel Mode: ${this.vesselMode}`);
    lines.push(`Cruise Velocity: ${this.cruiseVelocityLogPerSec.toFixed(2)} log/s (Dir: ${this.autoZoomDirection})`);
    lines.push(`Cosmic Age: ${computeCosmicAgeGyr(this.currentLogScaleMeters).toFixed(2)} Gyr`);
    lines.push(`Buildings: ${this.stats.buildings.length} | Capy Heroes: ${PLAYABLE_CAPY_HEROES.length}`);
    lines.push('');
    lines.push('--- GRAPHICS PIPELINE & GPU TELEMETRY ---');
    lines.push(`Backend: ${gpu.backendLabel}`);
    lines.push(`GPU Renderer: ${gpu.gpuRenderer}`);
    lines.push(`Software GL: ${gpu.isSoftwareGl}`);
    lines.push(`Quality Preset: ${gpu.qualityPreset}`);
    lines.push(`Tone Mapping: ${gpu.toneMapping} (Exposure: ${gpu.exposure.toFixed(2)})`);
    lines.push(`Shadows: ${gpu.shadowCasterMode.toUpperCase()} (Map: ${gpu.shadowMapSize}px, Quality: ${gpu.shadowQuality})`);
    lines.push(`Bloom: ${gpu.bloomEnabled ? 'ON' : 'OFF'} | SSAO/GTAO: ${gpu.ssaoEnabled ? 'ON' : 'OFF'}`);
    lines.push(`PostProcessing: ${gpu.postProcessingActive ? 'ON' : 'OFF'} | Filter: ${gpu.visualFilterLabel}`);
    lines.push(`Anti-Aliasing: ${gpu.antiAliasing} (MSAA Samples: ${gpu.msaaSamples}) | Render Scale: ${gpu.resolutionScale}x (DPR: ${gpu.effectivePixelRatio})`);
    lines.push(`Anisotropy: ${gpu.activeAnisotropy}/${gpu.maxHardwareAnisotropy}`);
    lines.push('');
    lines.push('--- THREE.JS RAM & VRAM METRICS ---');
    lines.push(`Draw Calls: ${gpu.drawCalls}`);
    lines.push(`Triangles: ${(rInfo?.render?.triangles ?? gpu.triangles).toLocaleString()}`);
    lines.push(`Lines: ${rInfo?.render?.lines ?? 0} | Points: ${rInfo?.render?.points ?? 0}`);
    lines.push(`Geometries in VRAM: ${rInfo?.memory?.geometries ?? gpu.geometriesInVram} (~${gpu.estimatedGeoVramMB} MB)`);
    lines.push(`Textures in VRAM: ${rInfo?.memory?.textures ?? gpu.texturesInVram} (~${gpu.estimatedTexVramMB} MB)`);
    lines.push(`Offscreen FBO / Shadow Targets: ~${gpu.estimatedRenderTargetVramMB} MB`);
    lines.push(`Estimated Total VRAM: ~${gpu.estimatedTotalVramMB} MB`);
    lines.push(
      `JS Heap RAM: ${gpu.jsHeapUsedMB !== null ? `${gpu.jsHeapUsedMB} MB used / ${gpu.jsHeapTotalMB ?? '?'} MB total` : 'Not exposed by browser'}`
    );
    lines.push(`Lean Memory Mode: ${gpu.lowMemoryModeActive ? 'ON (Reduced textures & pools)' : 'OFF'}`);
    lines.push(`Shader Programs: ${gpu.shaderPrograms}`);
    lines.push('');
    lines.push('--- INCIDENT LOG ENTRIES (GROUPED) ---');
    if (perf.entries.length === 0) {
      lines.push('Zero frame drops or lag spikes recorded.');
    } else {
      perf.entries.forEach((e, idx) => {
        const rep = e.repeatCount && e.repeatCount > 1 ? ` (Grouped x${e.repeatCount} instances)` : '';
        const fpsRange = e.minFps && e.maxFps && e.minFps !== e.maxFps ? `${e.minFps}-${e.maxFps}` : `${e.fps}`;
        const timeRange = e.lastElapsedLabel && e.lastElapsedLabel !== e.elapsedLabel ? `${e.elapsedLabel}-${e.lastElapsedLabel}` : e.elapsedLabel;
        lines.push(`[${idx + 1}] T+${timeRange} | ${fpsRange} FPS (Spike: ${e.maxFrameMs ?? e.frameMs} ms)${rep} | Severity: ${e.severity.toUpperCase()} | Stage: ${e.stageLabel}`);
        lines.push(`    Cause: ${e.cause}`);
        lines.push(`    Mitigation: ${e.mitigation}`);
      });
    }
    lines.push('');
    lines.push('--- CLIENT PLATFORM & RUNTIME ---');
    if (typeof navigator !== 'undefined') {
      lines.push(`User Agent: ${navigator.userAgent}`);
      lines.push(`Cores: ${navigator.hardwareConcurrency ?? 'N/A'}`);
      const devMem = (navigator as unknown as { deviceMemory?: number }).deviceMemory;
      if (devMem) lines.push(`Device Memory: ~${devMem} GB`);
    }
    if (typeof window !== 'undefined') {
      lines.push(`Viewport: ${window.innerWidth}x${window.innerHeight} (DevicePixelRatio: ${window.devicePixelRatio})`);
      lines.push(`URL: ${window.location.href}`);
    }
    lines.push('=== END OF REPORT ===');

    return lines.join('\n');
  }

  public setLock60Fps(enabled: boolean): void {
    this.performanceLog.lock60FpsEnabled = enabled;
    this.settings = { ...this.settings, lock60FpsGovernor: enabled };
    if (!enabled && this.adaptiveMitigationLevel > 0) {
      this.adaptiveMitigationLevel = 0;
      this.adaptiveLowPerfStreak = 0;
      this.adaptiveRecoveryAccumSec = 0;
      this.pendingAdaptiveGpuConfig = null;
      this.performanceLog.activeGovernorTier = 0;
      this.performanceLog.disabledFeatures = [];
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
    this.performanceLog.recordSyntheticLagSpike(
      frameMs,
      stageStr,
      this.performanceLog.lock60FpsEnabled
        ? 'Stepped LOD & PostFX load down to restore 60 FPS'
        : 'Logged frame drop alert'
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
      this.capytorioLoadPromise = loadCapytorioRuntime()
        .then((runtime) => {
          if (this.disposed) return null;
          this.capytorioRuntime = runtime;
          if (!this.capytorioEngine) {
            this.capytorioEngine = new runtime.CapytorioFactoryEngine(
              this.stats.capytorioFactory ?? null
            );
            this.capytorioEngine.beltEndSpillEnabled = Boolean(
              this.settings.capytorioBeltEndSpill
            );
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
            this.ensureCapytorioRenderer()?.sync(
              this.capytorioEngine,
              CAPYTORIO_WORLD_ORIGIN_X + this.heroLocalPos.x,
              CAPYTORIO_WORLD_ORIGIN_Z + this.heroLocalPos.z,
              0.016,
              this.worldEnv?.elapsedSeconds ?? 0,
              this.capytorioGroup.visible,
              this.getCapytorioCameraMode() === 'oblique' ? initPose.altitudeRadius : 26
            );
          }
          this.emitCapytorioSnapshot();
          this.emitTelemetry();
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

  private ensureCapytorioRenderer(): Capytorio3DRenderer | null {
    if (!this.capytorioRenderer) {
      const rt = this.capytorioRuntime ?? getLoadedCapytorioRuntime();
      if (!rt) return null;
      this.capytorioRuntime = rt;
      this.capytorioRenderer = new rt.Capytorio3DRenderer();
      this.capytorioGroup.add(this.capytorioRenderer.root);
      this.capytorioRenderer.planetarySurfaceLayer.onPlanetMapReady((planetMap) => {
        if (this.lastSyncedNauvisPlanetRev === planetMap.revision) return;
        this.lastSyncedNauvisPlanetRev = planetMap.revision;
        this.seamlessUniverse?.setCapytorioPlanetSurfaceMap(
          planetMap.rgba,
          planetMap.width,
          planetMap.height,
          planetMap.avgColorHex,
          planetMap
        );
      });
    }
    return this.capytorioRenderer;
  }

  private buildCapytorioWorld() {
    if (!this.capytorioEngine) return;
    this.ensureCapytorioRenderer()?.sync(
      this.capytorioEngine,
      CAPYTORIO_WORLD_ORIGIN_X,
      CAPYTORIO_WORLD_ORIGIN_Z,
      0.016,
      0,
      this.capytorioGroup.visible
    );
  }

  public getCapytorioSnapshot(): CapytorioUiSnapshot | null {
    return this.capytorioEngine ? this.capytorioEngine.getUiSnapshot() : null;
  }

  private emitCapytorioSnapshot(): void {
    if (!this.capytorioEngine) return;
    const snap = this.capytorioEngine.getUiSnapshot();
    const tutorial = this.capytorioStarterTutorial;
    if (tutorial && tutorial.getStatus() !== 'idle' && tutorial.canUndoStep()) {
      snap.history.canUndo = true;
      const tutLabel = tutorial.getNextUndoStepLabel();
      if (tutLabel) {
        snap.history.nextUndoLabel = `Tutorial: ${tutLabel}`;
      }
    }
    this.callbacks.onCapytorioChange?.(snap);
  }

  private markCapytorioDirty(): void {
    if (!this.capytorioEngine) return;
    this.capytorioAutoSaveDirty = true;
    ProgressionService.markLocalStateDirty();
    this.emitCapytorioSnapshot();
  }

  public hydrateCapytorioFromStats(
    nextStats: PlayerStats,
    options?: { markDirty?: boolean }
  ): void {
    this.stats = nextStats;
    if (!this.capytorioEngine) return;
    this.stopCapytorioStarterTutorial(false);
    if (nextStats.capytorioFactory) {
      this.capytorioEngine.hydrate(nextStats.capytorioFactory);
    } else {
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
    if (!this.capytorioEngine) return;
    this.stopCapytorioStarterTutorial(false);
    this.capytorioEngine.resetToBlankStarterField();
    this.markCapytorioDirty();
    this.emitTelemetry();
    AudioService.playSplash();
    this.callbacks.onModeNotification?.(
      'Capytorio Frontier reset to untouched infinite ore field with full Starter Kit!'
    );
  }

  public applyCapytorioMapGenConfig(
    config: CapytorioMapGenConfig,
    resetFactory: boolean = true,
    options?: ApplyCapytorioMapGenOptions
  ): CapytorioMapGenConfig | null {
    if (!this.capytorioEngine) return null;
    const silent = options?.silent === true;
    const flushAutosave = options?.flushAutosave ?? !silent;
    const applied = this.capytorioEngine.applyMapGenConfig(config, resetFactory);
    if (resetFactory) {
      this.customCapytorioUfoSite = null;
      this.heroLocalPos.set(0, 0, 4.35);
      this.heroVelocity.set(0, 0, 0);
      if (this.currentMode === 'capytorio' && this.ufoFlightState.phase === 'parked_on_ground') {
        setParkedOnGroundImmediate(
          this.ufoFlightState,
          this.getActiveLandingSite('capytorio'),
          CHRONO_VESSEL_ONE_TO_ONE_SCALE
        );
      }
    }
    const pose = evaluateCapytorioAltitudePose(this.capytorioObliqueZoomDist);
    this.ensureCapytorioRenderer()?.sync(
      this.capytorioEngine,
      CAPYTORIO_WORLD_ORIGIN_X + this.heroLocalPos.x,
      CAPYTORIO_WORLD_ORIGIN_Z + this.heroLocalPos.z,
      0.016,
      this.worldEnv?.elapsedSeconds ?? 0,
      this.capytorioGroup.visible,
      this.getCapytorioCameraMode() === 'oblique' ? pose.altitudeRadius : 26
    );
    this.markCapytorioDirty();
    if (flushAutosave) {
      this.flushCapytorioAutosave();
    }
    this.emitTelemetry();
    if (!silent) {
      AudioService.playCapytorioUiClick('tool');
    }
    return applied;
  }

  // --- Interactive Capytorio Autopilot Tutorials (Lazily Loaded) ---
  public async startCapytorioStarterTutorial(
    tutorialKind: CapytorioAutopilotTutorialKind = 'starter_factory'
  ): Promise<StarterTutorialSnapshot | null> {
    if (this.disposed) return null;
    const seq = ++this.capytorioStarterTutorialStartSeq;
    const isCoalPower = tutorialKind === 'coal_power';

    if (this.capytorioStarterTutorial) {
      this.capytorioStarterTutorial.stop();
      this.capytorioStarterTutorial = null;
    }

    // Ensure we are on the Capytorio planet surface with the Capybara on foot
    if (this.currentMode !== 'capytorio' || this.seamlessZoomActive) {
      this.enterCapytorio(true);
    }
    if (this.ufoFlightState.phase !== 'parked_on_ground') {
      setParkedOnGroundImmediate(
        this.ufoFlightState,
        this.getActiveLandingSite('capytorio'),
        CHRONO_VESSEL_ONE_TO_ONE_SCALE
      );
      this.heroLocalPos.set(0, 0, 4.35);
      this.heroVelocity.set(0, 0, 0);
      this.heroCapy.visible = true;
      this.syncUfoDomDataset();
    }
    this.capytorioWalkHomeActive = false;

    const host = {
      getHeroLocalPos: (out: { x: number; z: number }) => {
        out.x = this.heroLocalPos.x;
        out.z = this.heroLocalPos.z;
      },
      setSelectedTool: (toolId: string) => {
        if (!this.capytorioEngine) return;
        this.capytorioEngine.selectedTool = toolId;
        this.emitCapytorioSnapshot();
      },
      onHandMineStrike: () => {
        AudioService.playCapytorioMine('ore');
        this.capytorioAutoSaveDirty = true;
        ProgressionService.markLocalStateDirty();
      },
      onMachinePlaced: (_gx: number, _gz: number, machineType: CapytorioMachineType) => {
        AudioService.playCapytorioPlace(machineType);
        this.capytorioAutoSaveDirty = true;
        ProgressionService.markLocalStateDirty();
        this.emitCapytorioSnapshot();
      },
      onPhaseAdvanced: (_idx: number, phaseTitle: string) => {
        AudioService.playCapytorioUiClick('tool');
        this.callbacks.onModeNotification?.(`Tutorial: ${phaseTitle}`);
      },
      onSnapshotChanged: (snap: StarterTutorialSnapshot) => {
        this.callbacks.onCapytorioStarterTutorialUpdate?.(snap);
      },
      onCompleted: (snap: StarterTutorialSnapshot) => {
        AudioService.playCapytorioTechComplete();
        this.capytorioAutoSaveDirty = true;
        ProgressionService.markLocalStateDirty();
        this.flushCapytorioAutosave();
        this.emitCapytorioSnapshot();
        this.callbacks.onModeNotification?.(
          isCoalPower
            ? snap.actionDetail || 'Coal Power Plant Online — 3.6 MW Steam power linked!'
            : 'Starter Factory Online — Gears, Belts & Inserters are running live!'
        );
      },
    };

    const [engine, runner] = isCoalPower
      ? await Promise.all([
          this.ensureCapytorioLoaded(),
          import('./capytorio/CapytorioCoalPowerTutorialRunner'),
        ]).then(([eng, mod]) => [eng, eng ? new mod.CapytorioCoalPowerTutorialRunner(eng, host) : null] as const)
      : await Promise.all([
          this.ensureCapytorioLoaded(),
          import('./capytorio/CapytorioStarterTutorialRunner'),
        ]).then(([eng, mod]) => [eng, eng ? new mod.CapytorioStarterTutorialRunner(eng, host) : null] as const);

    if (this.disposed || !engine || !runner || seq !== this.capytorioStarterTutorialStartSeq) {
      return null;
    }

    this.moveInput.x = 0;
    this.moveInput.z = 0;
    this.pointerTargetX = null;
    engine.clearInspection();
    this.capytorioStarterTutorial = runner;
    const snap = runner.start();
    if (isCoalPower && snap.status === 'blocked') {
      // End Coal Power Tutorial cleanly on maps missing Water or Coal
      this.capytorioStarterTutorial = null;
      runner.stop();
      this.emitCapytorioSnapshot();
      return snap;
    }
    this.emitCapytorioSnapshot();
    return snap;
  }

  public pauseCapytorioStarterTutorial(): void {
    this.capytorioStarterTutorial?.pause();
  }

  public pauseCapytorioStarterTutorialByInput(): void {
    this.capytorioStarterTutorial?.pauseByManualInput();
  }

  public resumeCapytorioStarterTutorial(): void {
    if (!this.capytorioStarterTutorial) return;
    this.capytorioWalkHomeActive = false;
    this.capytorioStarterTutorial.resume();
  }

  public setCapytorioStarterTutorialSpeed(speed: StarterTutorialSpeed): void {
    this.capytorioStarterTutorial?.setSpeed(speed);
  }

  public stopCapytorioStarterTutorial(notifyTakeover: boolean = false): void {
    this.capytorioStarterTutorialStartSeq++;
    const hadActive =
      this.capytorioStarterTutorial !== null &&
      this.capytorioStarterTutorial.getStatus() !== 'idle';
    if (this.capytorioStarterTutorial) {
      this.capytorioStarterTutorial.stop();
      this.capytorioStarterTutorial = null;
    }
    this.capytorioRenderer?.setAutopilotTargetBeacon(null, null, 'build', 0);
    if (hadActive) {
      if (this.capytorioAutoSaveDirty) {
        this.flushCapytorioAutosave();
      }
      if (notifyTakeover) {
        this.callbacks.onModeNotification?.(
          'You have full control — your live starter factory stays running.'
        );
      }
    }
  }

  public getCapytorioStarterTutorialSnapshot(): StarterTutorialSnapshot | null {
    return this.capytorioStarterTutorial ? this.capytorioStarterTutorial.getSnapshot() : null;
  }

  public updateCapytorioHoverFromNdc(ndcX: number, ndcY: number): void {
    this.lastCapytorioPointerNdcX = ndcX;
    this.lastCapytorioPointerNdcY = ndcY;
    this.hasCapytorioPointerNdc = true;
    if (!this.capytorioEngine || this.currentMode !== 'capytorio' || this.cosmicStage !== 'playing') return;
    // While flying the UFO in Capytorio, the top-right info panel tracks the tile directly beneath the UFO
    if (this.ufoFlightState.phase === 'air_flight') return;
    _capyPointerNdc.set(ndcX, ndcY);
    _raycaster.setFromCamera(_capyPointerNdc, this.camera);
    let nextGx: number;
    let nextGz: number;
    let hitUfoOnPad = false;
    if (
      this.ufoFlightState.phase === 'parked_on_ground' &&
      this.chronoVessel?.root.visible &&
      this.chronoVessel.hitMesh
    ) {
      const site = this.ufoFlightState.site;
      const ufoGx = worldToCapytorioGridX(site.padX);
      const ufoGz = worldToCapytorioGridZ(site.padZ);
      if (Math.abs(ufoGx) <= 1 && Math.abs(ufoGz) <= 1) {
        this.capytorioUfoHitScratch.length = 0;
        _raycaster.intersectObject(this.chronoVessel.hitMesh, false, this.capytorioUfoHitScratch);
        hitUfoOnPad = this.capytorioUfoHitScratch.length > 0;
      }
    }
    const isInspectHover =
      !this.capytorioEngine.selectedTool ||
      this.capytorioEngine.selectedTool === 'mine' ||
      this.capytorioEngine.selectedTool === 'inspect';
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
        !this.capytorioEngine.getMachineAt(nextGx, nextGz)
      ) {
        nextGx = 0;
        nextGz = 0;
      }
    }
    const hoveredChanged =
      nextGx !== this.capytorioEngine.hoveredGx ||
      nextGz !== this.capytorioEngine.hoveredGz;
    if (hoveredChanged) {
      this.capytorioEngine.hoveredGx = nextGx;
      this.capytorioEngine.hoveredGz = nextGz;
      this.capytorioEngine.autoOrientOffshorePumpForTile(nextGx, nextGz);
    }
    let inspectChanged = false;
    if (
      this.capytorioInspectDragActive &&
      isInspectHover &&
      this.capytorioEngine.clipboardToolState === 'off'
    ) {
      const targetMachine = this.capytorioEngine.getMachineAt(nextGx, nextGz);
      const targetGx = targetMachine ? targetMachine.gx : nextGx;
      const targetGz = targetMachine ? targetMachine.gz : nextGz;
      const curInsp = this.capytorioEngine.inspectedTile;
      if (!curInsp || curInsp.gx !== targetGx || curInsp.gz !== targetGz) {
        this.capytorioEngine.inspectTileAt(nextGx, nextGz);
        inspectChanged = true;
      }
    }
    if (hoveredChanged || inspectChanged) {
      this.emitCapytorioSnapshot();
    }
  }

  public setCapytorioInspectDragActive(active: boolean): void {
    if (this.capytorioInspectDragActive === active) return;
    this.capytorioInspectDragActive = active;
    if (
      !active ||
      !this.capytorioEngine ||
      this.currentMode !== 'capytorio' ||
      this.cosmicStage !== 'playing' ||
      this.ufoFlightState.phase === 'air_flight' ||
      this.capytorioEngine.clipboardToolState !== 'off'
    ) {
      return;
    }
    const tool = this.capytorioEngine.selectedTool;
    const isInspectMode = !tool || tool === 'mine' || tool === 'inspect';
    if (!isInspectMode) return;
    const gx = this.capytorioEngine.hoveredGx;
    const gz = this.capytorioEngine.hoveredGz;
    const targetMachine = this.capytorioEngine.getMachineAt(gx, gz);
    const targetGx = targetMachine ? targetMachine.gx : gx;
    const targetGz = targetMachine ? targetMachine.gz : gz;
    const curInsp = this.capytorioEngine.inspectedTile;
    if (!curInsp || curInsp.gx !== targetGx || curInsp.gz !== targetGz) {
      this.capytorioEngine.inspectTileAt(gx, gz);
      this.emitCapytorioSnapshot();
    }
  }

  public clearCapytorioPointerHover(): void {
    this.hasCapytorioPointerNdc = false;
    this.capytorioInspectDragActive = false;
  }

  public isNdcInsideCapytorioBlueprint(
    ndcX: number,
    ndcY: number,
    paddingTiles: number = 0
  ): boolean {
    if (!this.capytorioEngine || this.currentMode !== 'capytorio' || this.cosmicStage !== 'playing') {
      return false;
    }
    _capyPointerNdc.set(ndcX, ndcY);
    _raycaster.setFromCamera(_capyPointerNdc, this.camera);
    const hit = _raycaster.ray.intersectPlane(_capyGroundPlane, _capyGroundHit);
    if (!hit) return false;
    const gx = worldToCapytorioGridX(_capyGroundHit.x);
    const gz = worldToCapytorioGridZ(_capyGroundHit.z);
    return this.capytorioEngine.isTileInsideActiveBlueprint(gx, gz, paddingTiles);
  }

  public unlockCapytorioBlueprintAnchor(): void {
    if (!this.capytorioEngine || !this.capytorioEngine.pasteAnchor) return;
    this.capytorioEngine.clearBlueprintAnchor();
    this.emitCapytorioSnapshot();
  }

  public inspectCapytorioTile(gx: number, gz: number): void {
    if (!this.capytorioEngine) return;
    this.capytorioEngine.inspectTileAt(gx, gz);
    this.emitCapytorioSnapshot();
  }

  public clearCapytorioInspection(): void {
    if (!this.capytorioEngine) return;
    this.capytorioEngine.clearInspection();
    this.emitCapytorioSnapshot();
  }

  public mineCapytorioTileAt(gx: number, gz: number): CapytorioItemId | null {
    if (!this.capytorioEngine) return null;
    const mined = this.capytorioEngine.handMineAt(gx, gz, 2);
    if (mined) {
      this.pauseCapytorioStarterTutorialByInput();
      const meta = this.capytorioRuntime?.getCapytorioItemMeta(mined);
      AudioService.playCapytorioMine(mined === 'wood' ? 'tree' : 'ore');
      this.vfxEngine?.emitBurst(
        capytorioGridToWorldX(gx),
        0.4,
        capytorioGridToWorldZ(gz),
        'citrus_burst',
        5,
        meta?.colorHex ?? 0xf97316
      );
      this.capytorioEngine.inspectTileAt(gx, gz);
      this.markCapytorioDirty();
      this.emitTelemetry();
    }
    return mined;
  }

  public raycastCapytorioGridFloat(
    ndcX: number,
    ndcY: number
  ): { gx: number; gz: number; fGx: number; fGz: number } | null {
    if (!this.capytorioEngine || this.currentMode !== 'capytorio' || this.cosmicStage !== 'playing') return null;
    _capyPointerNdc.set(ndcX, ndcY);
    _raycaster.setFromCamera(_capyPointerNdc, this.camera);
    const hit = _raycaster.ray.intersectPlane(_capyGroundPlane, _capyGroundHit);
    if (!hit) return null;
    const fGx = (_capyGroundHit.x - CAPYTORIO_WORLD_ORIGIN_X) / CAPYTORIO_TILE_SIZE;
    const fGz = (_capyGroundHit.z - CAPYTORIO_WORLD_ORIGIN_Z) / CAPYTORIO_TILE_SIZE;
    const gx = Math.round(fGx);
    const gz = Math.round(fGz);
    if (
      gx !== this.capytorioEngine.hoveredGx ||
      gz !== this.capytorioEngine.hoveredGz
    ) {
      this.capytorioEngine.hoveredGx = gx;
      this.capytorioEngine.hoveredGz = gz;
    }
    return { gx, gz, fGx, fGz };
  }

  public setCapytorioClipboardMode(
    mode: CapytorioClipboardToolState,
    shape?: CapytorioSelectionShape
  ): void {
    if (!this.capytorioEngine) return;
    this.capytorioEngine.setClipboardToolMode(mode, shape);
    AudioService.playCapytorioUiClick('tool');
    this.emitCapytorioSnapshot();
  }

  public clearCapytorioClipboard(): void {
    if (!this.capytorioEngine) return;
    this.capytorioEngine.clearClipboard();
    this.emitCapytorioSnapshot();
  }

  public rotateCapytorioBlueprint(ccw: boolean = false): boolean {
    if (
      !this.capytorioEngine ||
      this.capytorioEngine.clipboardToolState !== 'paste' ||
      !this.capytorioEngine.clipboard ||
      this.capytorioEngine.clipboard.entries.length === 0
    ) {
      return false;
    }
    this.capytorioEngine.rotateBlueprint90(ccw);
    AudioService.playCapytorioRotate();
    this.emitCapytorioSnapshot();
    return true;
  }

  public flipCapytorioBlueprintHorizontal(): boolean {
    if (
      !this.capytorioEngine ||
      this.capytorioEngine.clipboardToolState !== 'paste' ||
      !this.capytorioEngine.clipboard ||
      this.capytorioEngine.clipboard.entries.length === 0
    ) {
      return false;
    }
    const ok = this.capytorioEngine.flipBlueprintHorizontal();
    if (ok) {
      AudioService.playCapytorioBlueprint('flip');
      this.emitCapytorioSnapshot();
    }
    return ok;
  }

  public flipCapytorioBlueprintVertical(): boolean {
    if (
      !this.capytorioEngine ||
      this.capytorioEngine.clipboardToolState !== 'paste' ||
      !this.capytorioEngine.clipboard ||
      this.capytorioEngine.clipboard.entries.length === 0
    ) {
      return false;
    }
    const ok = this.capytorioEngine.flipBlueprintVertical();
    if (ok) {
      AudioService.playCapytorioBlueprint('flip');
      this.emitCapytorioSnapshot();
    }
    return ok;
  }

  public activateLastCapytorioBlueprint(): boolean {
    if (!this.capytorioEngine) return false;
    const ok = this.capytorioEngine.activateLastBlueprint();
    if (ok) {
      AudioService.playCapytorioUiClick('tool');
      this.emitCapytorioSnapshot();
    }
    return ok;
  }

  public selectCapytorioBlueprint(id: string): CapytorioSavedBlueprint | null {
    if (!this.capytorioEngine) return null;
    const picked = this.capytorioEngine.selectBlueprintFromLibrary(id);
    if (picked) {
      AudioService.playCapytorioUiClick('tool');
      this.emitCapytorioSnapshot();
    }
    return picked;
  }

  public deleteCapytorioBlueprint(id: string): boolean {
    if (!this.capytorioEngine) return false;
    const removed = this.capytorioEngine.deleteBlueprintFromLibrary(id);
    if (removed) {
      AudioService.playCapytorioDemolish();
      this.markCapytorioDirty();
    }
    return removed;
  }

  public clearCapytorioBlueprintLibrary(): void {
    if (!this.capytorioEngine) return;
    this.capytorioEngine.clearBlueprintLibrary();
    AudioService.playCapytorioDemolish();
    this.markCapytorioDirty();
  }

  public buildCapytorioSampleStarterMall(): {
    ok: boolean;
    placedCount: number;
    clearedCount: number;
    message: string;
  } {
    if (!this.capytorioEngine) {
      return { ok: false, placedCount: 0, clearedCount: 0, message: 'Capytorio is still loading' };
    }
    const res = this.capytorioEngine.buildSampleStarterMall();
    if (res.ok) {
      AudioService.playCapytorioBlueprint('paste', res.placedCount);
      this.markCapytorioDirty();
      this.emitTelemetry();
    } else {
      this.emitCapytorioSnapshot();
    }
    return res;
  }

  public async importCapytorioFactorioBlueprintString(rawInput: string) {
    const engine = await this.ensureCapytorioLoaded();
    if (!engine) {
      return {
        ok: false,
        kind: 'blueprint' as const,
        blueprints: [],
        importedEntityCount: 0,
        skippedTotalCount: 0,
        skippedEntities: [],
        addedIds: [],
        error: 'Factory engine is unavailable.',
      };
    }
    const res = await engine.importFactorioBlueprintString(rawInput);
    if (res.ok) {
      AudioService.playCapytorioBlueprint('copy', res.importedEntityCount);
      this.markCapytorioDirty();
    } else {
      AudioService.playCapytorioUiClick('alt_off');
      this.emitCapytorioSnapshot();
    }
    return res;
  }

  public async exportCapytorioBlueprintToFactorioString(id: string) {
    const engine = await this.ensureCapytorioLoaded();
    if (!engine) {
      return { ok: false, label: '', encoded: '', entityCount: 0, error: 'Factory engine is unavailable.' };
    }
    const res = await engine.exportBlueprintToFactorioString(id);
    if (res.ok) {
      AudioService.playCapytorioUiClick('tool');
    }
    return res;
  }

  public async exportCapytorioFactoryToFactorioString(label?: string) {
    const engine = await this.ensureCapytorioLoaded();
    if (!engine) {
      return { ok: false, label: '', encoded: '', entityCount: 0, error: 'Factory engine is unavailable.' };
    }
    const res = await engine.exportFactoryToFactorioString(label);
    if (res.ok) {
      AudioService.playCapytorioUiClick('tool');
    }
    return res;
  }

  public async exportCapytorioBlueprintBookToFactorioString(bookLabel?: string) {
    const engine = await this.ensureCapytorioLoaded();
    if (!engine) {
      return {
        ok: false,
        label: '',
        encoded: '',
        blueprintCount: 0,
        entityCount: 0,
        error: 'Factory engine is unavailable.',
      };
    }
    const res = await engine.exportBlueprintLibraryAsFactorioBookString(bookLabel);
    if (res.ok) {
      AudioService.playCapytorioUiClick('tool');
    }
    return res;
  }

  public undoCapytorioCut(): { restoredCount: number } {
    if (!this.capytorioEngine) return { restoredCount: 0 };
    const res = this.capytorioEngine.undoCut();
    if (res.restoredCount > 0) {
      AudioService.playCapytorioBlueprint('paste', res.restoredCount);
      this.markCapytorioDirty();
      this.emitTelemetry();
    } else {
      this.emitCapytorioSnapshot();
    }
    return res;
  }

  public demolishCapytorioTileAt(gx: number, gz: number): CapytorioMachineType | null {
    if (!this.capytorioEngine) return null;
    const removed = this.capytorioEngine.demolishAt(gx, gz);
    if (removed) {
      this.pauseCapytorioStarterTutorialByInput();
      AudioService.playCapytorioDemolish();
      this.capytorioEngine.inspectTileAt(gx, gz);
      this.markCapytorioDirty();
      this.emitTelemetry();
    }
    return removed;
  }

  public previewCapytorioSelectionBox(
    gxA: number,
    gzA: number,
    gxB: number,
    gzB: number
  ): number {
    if (!this.capytorioEngine) return 0;
    const count = this.capytorioEngine.previewSelectionBox(gxA, gzA, gxB, gzB);
    this.emitCapytorioSnapshot();
    return count;
  }

  public previewCapytorioSelectionLasso(
    points: ReadonlyArray<{ gx: number; gz: number }>
  ): number {
    if (!this.capytorioEngine) return 0;
    const count = this.capytorioEngine.previewSelectionPolygon(points);
    this.emitCapytorioSnapshot();
    return count;
  }

  public commitCapytorioSelectionBox(
    gxA: number,
    gzA: number,
    gxB: number,
    gzB: number
  ): { count: number; mode: 'copy' | 'cut' } {
    if (!this.capytorioEngine) return { count: 0, mode: 'copy' };
    const mode: 'copy' | 'cut' =
      this.capytorioEngine.clipboardToolState === 'select_cut' ? 'cut' : 'copy';
    const keys = this.capytorioEngine.selectMachinesInBox(gxA, gzA, gxB, gzB);
    const res = this.capytorioEngine.captureBlueprint(keys, mode);
    if (res.count > 0) {
      AudioService.playCapytorioBlueprint(mode, res.count);
      this.markCapytorioDirty();
      if (mode === 'cut') {
        this.emitTelemetry();
      }
    } else {
      this.emitCapytorioSnapshot();
    }
    return { count: res.count, mode };
  }

  public commitCapytorioSelectionLasso(
    points: ReadonlyArray<{ gx: number; gz: number }>
  ): { count: number; mode: 'copy' | 'cut' } {
    if (!this.capytorioEngine) return { count: 0, mode: 'copy' };
    const mode: 'copy' | 'cut' =
      this.capytorioEngine.clipboardToolState === 'select_cut' ? 'cut' : 'copy';
    const keys = this.capytorioEngine.selectMachinesInPolygon(points);
    const res = this.capytorioEngine.captureBlueprint(keys, mode);
    if (res.count > 0) {
      AudioService.playCapytorioBlueprint(mode, res.count);
      this.markCapytorioDirty();
      if (mode === 'cut') {
        this.emitTelemetry();
      }
    } else {
      this.emitCapytorioSnapshot();
    }
    return { count: res.count, mode };
  }

  public beginCapytorioHistoryBatch(label: string): void {
    this.capytorioEngine?.beginHistoryBatch(label);
  }

  public commitCapytorioHistoryBatch(labelOverride?: string): void {
    if (!this.capytorioEngine) return;
    this.capytorioEngine.commitHistoryBatch(labelOverride);
    this.emitCapytorioSnapshot();
  }

  public undoCapytorioAction(): { ok: boolean; label: string; changedCount: number } {
    if (!this.capytorioEngine) return { ok: false, label: '', changedCount: 0 };
    const tutorial = this.capytorioStarterTutorial;
    if (tutorial && tutorial.getStatus() !== 'idle' && tutorial.canUndoStep()) {
      const res = tutorial.undoLastStep();
      if (res.ok) {
        AudioService.playCapytorioDemolish();
        this.markCapytorioDirty();
        this.emitTelemetry();
      } else {
        this.emitCapytorioSnapshot();
      }
      return res;
    }
    const res = this.capytorioEngine.undoLastAction();
    if (res.ok) {
      AudioService.playCapytorioDemolish();
      this.markCapytorioDirty();
      this.emitTelemetry();
    } else {
      this.emitCapytorioSnapshot();
    }
    return res;
  }

  public redoCapytorioAction(): { ok: boolean; label: string; changedCount: number } {
    if (!this.capytorioEngine) return { ok: false, label: '', changedCount: 0 };
    const res = this.capytorioEngine.redoLastAction();
    if (res.ok) {
      AudioService.playCapytorioBlueprint('paste', res.changedCount);
      this.markCapytorioDirty();
      this.emitTelemetry();
    } else {
      this.emitCapytorioSnapshot();
    }
    return res;
  }

  public setCapytorioBlueprintAnchorFromNdc(
    ndcX: number,
    ndcY: number
  ): { gx: number; gz: number } | null {
    if (!this.capytorioEngine || this.currentMode !== 'capytorio' || this.cosmicStage !== 'playing') {
      return null;
    }
    const prevAnchor = this.capytorioEngine.pasteAnchor;
    this.updateCapytorioHoverFromNdc(ndcX, ndcY);
    const gx = this.capytorioEngine.hoveredGx;
    const gz = this.capytorioEngine.hoveredGz;
    this.capytorioEngine.setBlueprintAnchor(gx, gz);
    if (!prevAnchor || prevAnchor.gx !== gx || prevAnchor.gz !== gz) {
      this.emitCapytorioSnapshot();
    }
    return { gx, gz };
  }

  public placeCapytorioBlueprintAtPositionedGhost(): {
    ok: boolean;
    placedCount: number;
    updatedRecipesCount: number;
    skippedCount: number;
    message: string;
  } {
    if (!this.capytorioEngine || this.currentMode !== 'capytorio' || this.cosmicStage !== 'playing') {
      return { ok: false, placedCount: 0, updatedRecipesCount: 0, skippedCount: 0, message: '' };
    }
    const res = this.capytorioEngine.pasteBlueprintAtAnchor();
    const totalApplied = res.placedCount + res.updatedRecipesCount;
    if (totalApplied > 0) {
      this.pauseCapytorioStarterTutorialByInput();
      AudioService.playCapytorioBlueprint('paste', totalApplied);
      this.vfxEngine?.emitBurst(
        capytorioGridToWorldX(res.anchorGx),
        0.55,
        capytorioGridToWorldZ(res.anchorGz),
        'citrus_burst',
        6,
        0x22c55e
      );
      this.markCapytorioDirty();
      this.emitTelemetry();
      const skippedNote = res.skippedCount > 0 ? ` (${res.skippedCount} skipped)` : '';
      return {
        ok: true,
        placedCount: res.placedCount,
        updatedRecipesCount: res.updatedRecipesCount,
        skippedCount: res.skippedCount,
        message: `Placed ${totalApplied} building${totalApplied === 1 ? '' : 's'}${skippedNote}`,
      };
    }
    AudioService.playCapytorioError();
    this.emitCapytorioSnapshot();
    return {
      ok: false,
      placedCount: res.placedCount,
      updatedRecipesCount: res.updatedRecipesCount,
      skippedCount: res.skippedCount,
      message: 'Could not place blueprint here (blocked or missing stock)',
    };
  }

  public pasteCapytorioBlueprintAtNdc(
    ndcX: number,
    ndcY: number
  ): { ok: boolean; placedCount: number; updatedRecipesCount: number; skippedCount: number; message: string } {
    if (!this.capytorioEngine || this.currentMode !== 'capytorio' || this.cosmicStage !== 'playing') {
      return { ok: false, placedCount: 0, updatedRecipesCount: 0, skippedCount: 0, message: '' };
    }
    this.updateCapytorioHoverFromNdc(ndcX, ndcY);
    this.capytorioEngine.setBlueprintAnchor(
      this.capytorioEngine.hoveredGx,
      this.capytorioEngine.hoveredGz
    );
    return this.placeCapytorioBlueprintAtPositionedGhost();
  }

  public handleCapytorioPrimaryClick(
    ndcX: number,
    ndcY: number
  ): { ok: boolean; message?: string; inspected?: boolean; openInspectorModal?: boolean } {
    if (
      !this.capytorioEngine ||
      !this.capytorioRuntime ||
      this.currentMode !== 'capytorio' ||
      this.cosmicStage !== 'playing'
    ) {
      return { ok: false };
    }
    this.updateCapytorioHoverFromNdc(ndcX, ndcY);
    const gx = this.capytorioEngine.hoveredGx;
    const gz = this.capytorioEngine.hoveredGz;

    // While flying the UFO in Capytorio, click/tap anywhere on the map to fast-travel fly there!
    if (this.ufoFlightState.phase === 'air_flight') {
      _pointerNdc.set(ndcX, ndcY);
      _raycaster.setFromCamera(_pointerNdc, this.camera);
      if (_raycaster.ray.intersectPlane(_capyGroundPlane, _capyGroundHit)) {
        this.setUfoAirFlightDestination(_capyGroundHit.x, _capyGroundHit.z);
        return { ok: true, inspected: true };
      }
      return { ok: false };
    }

    // Click/tap directly on the parked UFO in Capytorio ALWAYS inspects (never auto-boards;
    // boarding happens strictly when pressing the explicit "Board UFO" button).
    const activeTool = this.capytorioEngine.selectedTool;
    const isInspectHandMode = !activeTool || activeTool === 'mine' || activeTool === 'inspect';
    if (
      isInspectHandMode &&
      this.capytorioEngine.clipboardToolState === 'off' &&
      this.ufoFlightState.phase === 'parked_on_ground' &&
      this.chronoVessel?.root.visible &&
      this.chronoVessel.hitMesh
    ) {
      _pointerNdc.set(ndcX, ndcY);
      _raycaster.setFromCamera(_pointerNdc, this.camera);
      const ufoHits = _raycaster.intersectObject(this.chronoVessel.hitMesh, false);
      if (ufoHits.length > 0) {
        const site = this.ufoFlightState.site;
        const ufoGx = worldToCapytorioGridX(site.padX);
        const ufoGz = worldToCapytorioGridZ(site.padZ);
        const parkedOnLaunchPad = Math.abs(ufoGx) <= 1 && Math.abs(ufoGz) <= 1;
        const inspectGx = parkedOnLaunchPad ? 0 : ufoGx;
        const inspectGz = parkedOnLaunchPad ? 0 : ufoGz;
        const info = this.capytorioEngine.inspectTileAt(inspectGx, inspectGz);
        AudioService.playCapytorioUiClick('tool');
        this.emitCapytorioSnapshot();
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

    // Paste mode: lock transparent blueprint ghost at tapped tile so user can rotate/flip or tap Place
    if (this.capytorioEngine.clipboardToolState === 'paste') {
      this.capytorioEngine.setBlueprintAnchor(gx, gz);
      AudioService.playCapytorioUiClick('tool');
      this.emitCapytorioSnapshot();
      return {
        ok: true,
        inspected: true,
        message: `Blueprint positioned at (${gx}, ${gz}) — click Place or press Enter`,
      };
    }

    // Select Copy / Cut single-tap: capture the single building under cursor
    if (
      this.capytorioEngine.clipboardToolState === 'select_copy' ||
      this.capytorioEngine.clipboardToolState === 'select_cut'
    ) {
      const mode: 'copy' | 'cut' =
        this.capytorioEngine.clipboardToolState === 'select_cut' ? 'cut' : 'copy';
      const tapMachine = this.capytorioEngine.getMachineAt(gx, gz);
      if (tapMachine) {
        const res = this.capytorioEngine.captureBlueprint([tapMachine], mode);
        if (res.count > 0) {
          AudioService.playCapytorioBlueprint(mode, res.count);
          this.markCapytorioDirty();
          if (mode === 'cut') {
            this.emitTelemetry();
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

    const tool = this.capytorioEngine.selectedTool;
    const existing = this.capytorioEngine.getMachineAt(gx, gz);
    const alreadyInspectingMachine = Boolean(
      existing &&
        this.capytorioEngine.inspectedTile !== null &&
        this.capytorioEngine.inspectedTile.gx === existing.gx &&
        this.capytorioEngine.inspectedTile.gz === existing.gz
    );
    const alreadyInspectingPad = Boolean(
      this.capytorioEngine.inspectedTile !== null &&
        this.capytorioEngine.inspectedTile.gx === 0 &&
        this.capytorioEngine.inspectedTile.gz === 0
    );

    if (tool === 'demolish') {
      const removed = this.capytorioEngine.demolishAt(gx, gz);
      if (removed) {
        this.pauseCapytorioStarterTutorialByInput();
        AudioService.playCapytorioDemolish();
        this.markCapytorioDirty();
        return {
          ok: true,
          message: `Refunded ${this.capytorioRuntime.CAPYTORIO_MACHINE_SPECS[removed].name}`,
        };
      }
      this.capytorioEngine.inspectTileAt(gx, gz);
      this.emitCapytorioSnapshot();
      return { ok: false, message: 'Nothing to demolish at cursor', inspected: true };
    }

    if (isInspectHandMode) {
      if (existing) {
        const info = this.capytorioEngine.inspectTileAt(gx, gz);
        AudioService.playCapytorioUiClick('tool');
        this.emitCapytorioSnapshot();
        return {
          ok: true,
          inspected: true,
          openInspectorModal: alreadyInspectingMachine,
          message: `Inspecting ${info.title}`,
        };
      }
      if (
        this.capytorioEngine.isLandingPadTile(gx, gz) ||
        (Math.abs(gx) <= 1 && Math.abs(gz) <= 1)
      ) {
        const info = this.capytorioEngine.inspectTileAt(0, 0);
        AudioService.playCapytorioUiClick('tool');
        this.emitCapytorioSnapshot();
        return {
          ok: true,
          inspected: true,
          openInspectorModal: alreadyInspectingPad,
          message: `Inspecting ${info.title}`,
        };
      }
      const alreadyInspectingThisTile =
        this.capytorioEngine.inspectedTile !== null &&
        this.capytorioEngine.inspectedTile.gx === gx &&
        this.capytorioEngine.inspectedTile.gz === gz;

      // Trees: first tap inspects so players can inspect flora without accidentally destroying it;
      // second tap on the already-inspected tree (or pressing [E] / Chop button) harvests it.
      if (this.capytorioEngine.hasTreeAt(gx, gz) && !alreadyInspectingThisTile) {
        const info = this.capytorioEngine.inspectTileAt(gx, gz);
        AudioService.playCapytorioUiClick('tool');
        this.emitCapytorioSnapshot();
        return {
          ok: true,
          inspected: true,
          message: `Inspecting ${info.title}`,
        };
      }

      const mined = this.capytorioEngine.handMineAt(gx, gz, 2);
      if (mined) {
        this.pauseCapytorioStarterTutorialByInput();
        const meta = this.capytorioRuntime.getCapytorioItemMeta(mined);
        const amt = mined === 'wood' ? 3 : 2;
        AudioService.playCapytorioMine(mined === 'wood' ? 'tree' : 'ore');
        this.vfxEngine?.emitBurst(
          capytorioGridToWorldX(gx),
          0.4,
          capytorioGridToWorldZ(gz),
          'citrus_burst',
          5,
          meta.colorHex
        );
        this.capytorioEngine.inspectTileAt(gx, gz);
        this.markCapytorioDirty();
        return {
          ok: true,
          inspected: true,
          message:
            mined === 'wood'
              ? `Harvested +${amt} ${meta.name} (+1 Fresh orange) from tree`
              : `Mined +${amt} ${meta.name}`,
        };
      }

      const info = this.capytorioEngine.inspectTileAt(gx, gz);
      this.emitCapytorioSnapshot();
      return {
        ok: true,
        inspected: true,
        message: `Inspecting ${info.title}`,
      };
    }

    const resolvedTool = this.capytorioRuntime.resolveCapytorioPlaceableSpec(tool);
    const isSplitterReplacingBelt =
      resolvedTool?.baseType === 'splitter' && existing?.type === 'belt';
    if (existing && !isSplitterReplacingBelt) {
      const existingToolId = existing.variantItemId ?? existing.type;
      if (existingToolId !== tool) {
        const info = this.capytorioEngine.inspectTileAt(gx, gz);
        AudioService.playCapytorioUiClick('tool');
        this.emitCapytorioSnapshot();
        return {
          ok: true,
          inspected: true,
          openInspectorModal: alreadyInspectingMachine,
          message: `Inspecting ${info.title}`,
        };
      }
    }

    const anchor = this.capytorioRuntime.getCapytorioPlacementAnchor(
      gx,
      gz,
      tool,
      this.capytorioEngine.selectedDir
    );
    const rotatingExisting = Boolean(existing && !isSplitterReplacingBelt);
    const res = this.capytorioEngine.placeMachine(
      tool,
      rotatingExisting ? existing!.gx : anchor.gx,
      rotatingExisting ? existing!.gz : anchor.gz,
      this.capytorioEngine.selectedDir
    );
    if (res.ok) {
      this.pauseCapytorioStarterTutorialByInput();
      if (rotatingExisting) {
        AudioService.playCapytorioRotate();
      } else {
        AudioService.playCapytorioPlace(resolvedTool?.baseType ?? tool, false);
      }
      this.vfxEngine?.emitBurst(
        capytorioGridToWorldX(gx),
        0.5,
        capytorioGridToWorldZ(gz),
        'citrus_burst',
        5,
        resolvedTool?.tintHex ?? 0xfacc15
      );
      this.markCapytorioDirty();
      this.emitTelemetry();
      return {
        ok: true,
        message: rotatingExisting
          ? `Rotated ${resolvedTool?.shortName ?? tool}`
          : `Placed ${resolvedTool?.name ?? tool}`,
      };
    }
    this.capytorioEngine.inspectTileAt(gx, gz);
    this.emitCapytorioSnapshot();
    if (res.reason) {
      AudioService.playCapytorioError();
    }
    return { ok: false, inspected: true, message: res.reason };
  }

  public handleCapytorioSecondaryClick(ndcX: number, ndcY: number): boolean {
    if (!this.capytorioEngine || this.currentMode !== 'capytorio' || this.cosmicStage !== 'playing') {
      return false;
    }
    this.updateCapytorioHoverFromNdc(ndcX, ndcY);
    const removed = this.capytorioEngine.demolishAt(
      this.capytorioEngine.hoveredGx,
      this.capytorioEngine.hoveredGz
    );
    if (removed) {
      this.pauseCapytorioStarterTutorialByInput();
      AudioService.playCapytorioDemolish();
      this.markCapytorioDirty();
      this.emitTelemetry();
      return true;
    }
    return false;
  }

  public setCapytorioTool(tool: string, promoteToRecent: boolean = false): void {
    if (!this.capytorioEngine) return;
    this.capytorioEngine.clipboardToolState = 'off';
    this.capytorioEngine.previewSelectedKeys.clear();
    this.capytorioEngine.equipPlaceableTool(tool, promoteToRecent);
    AudioService.playCapytorioUiClick('tool');
    this.emitCapytorioSnapshot();
  }

  public rotateCapytorioDirection(ccw: boolean = false): CapytorioDirection {
    if (!this.capytorioEngine) return 0;
    if (
      this.capytorioEngine.clipboardToolState === 'paste' &&
      this.capytorioEngine.clipboard &&
      this.capytorioEngine.clipboard.entries.length > 0
    ) {
      this.capytorioEngine.rotateBlueprint90(ccw);
      AudioService.playCapytorioRotate();
      this.emitCapytorioSnapshot();
      return this.capytorioEngine.selectedDir;
    }
    const selectedMachine = this.capytorioEngine.inspectedKey
      ? this.capytorioEngine.machines.get(this.capytorioEngine.inspectedKey) ?? null
      : null;
    if (selectedMachine) {
      const rotatedDir = this.capytorioEngine.rotateMachineAt(
        selectedMachine.gx,
        selectedMachine.gz
      );
      if (rotatedDir !== null) {
        this.capytorioEngine.selectedDir = rotatedDir;
        AudioService.playCapytorioRotate();
        this.markCapytorioDirty();
        return rotatedDir;
      }
    }
    const step = ccw ? 3 : 1;
    const nextDir = ((this.capytorioEngine.selectedDir + step) & 3) as CapytorioDirection;
    this.capytorioEngine.selectedDir = nextDir;
    this.capytorioEngine.rotateMachineAt(
      this.capytorioEngine.hoveredGx,
      this.capytorioEngine.hoveredGz
    );
    AudioService.playCapytorioRotate();
    this.markCapytorioDirty();
    return nextDir;
  }

  public rotateCapytorioMachineAt(gx: number, gz: number): CapytorioDirection | null {
    if (!this.capytorioEngine) return null;
    const nextDir = this.capytorioEngine.rotateMachineAt(gx, gz);
    if (nextDir !== null) {
      const m = this.capytorioEngine.getMachineAt(gx, gz);
      if (m && m.type === 'belt') {
        this.capytorioEngine.selectedDir = nextDir;
      }
      AudioService.playCapytorioRotate();
      this.markCapytorioDirty();
    }
    return nextDir;
  }

  public openCapytorioPediaAtNdc(
    ndcX: number,
    ndcY: number
  ): { pediaId: string; info: CapytorioTileInspection } | null {
    if (!this.capytorioEngine || !this.capytorioRuntime) return null;
    const hit = this.raycastCapytorioGridFloat(ndcX, ndcY);
    const gx = hit ? hit.gx : this.capytorioEngine.hoveredGx;
    const gz = hit ? hit.gz : this.capytorioEngine.hoveredGz;
    const info = this.capytorioEngine.inspectTileAt(gx, gz);
    this.capytorioEngine.hoveredGx = gx;
    this.capytorioEngine.hoveredGz = gz;
    AudioService.playCapytorioUiClick('tool');
    this.markCapytorioDirty();
    return {
      pediaId: this.capytorioRuntime.resolvePediaIdFromTileInspection(info),
      info,
    };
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

  public setCapytorioAutoCollectChests(enabled: boolean): void {
    const next = Boolean(enabled);
    this.settings.capytorioAutoCollectChests = next;
    AudioService.playCapytorioUiClick(next ? 'alt_on' : 'alt_off');
  }

  public setCapytorioAssemblerRecipe(recipeId: CapytorioRecipeId): boolean {
    if (!this.capytorioEngine) return false;
    let applied = false;
    if (this.capytorioEngine.inspectedKey) {
      const m = this.capytorioEngine.machines.get(this.capytorioEngine.inspectedKey);
      if (m && m.type === 'assembler') {
        applied = this.capytorioEngine.setAssemblerRecipeAt(m.gx, m.gz, recipeId);
      }
    }
    if (!applied) {
      applied = this.capytorioEngine.setAssemblerRecipeAt(
        this.capytorioEngine.hoveredGx,
        this.capytorioEngine.hoveredGz,
        recipeId
      );
    }
    this.capytorioEngine.selectedRecipeId = recipeId;
    AudioService.playCapytorioSettings('paste');
    this.markCapytorioDirty();
    return applied;
  }

  public selectCapytorioTech(techId: CapytorioTechId): boolean {
    if (!this.capytorioEngine) return false;
    const ok = this.capytorioEngine.selectActiveTech(techId);
    if (ok) {
      AudioService.playCapytorioScienceFeed();
      this.markCapytorioDirty();
    }
    return ok;
  }

  private tryPickupBeltOrFloorTileWithFx(gx: number, gz: number): {
    total: number;
    source: 'belt' | 'floor' | null;
    items: Array<{ item: CapytorioItemId; count: number }>;
  } {
    if (!this.capytorioEngine) return { total: 0, source: null, items: [] };
    const res = this.capytorioEngine.pickupItemsAtTile(gx, gz);
    if (res.total > 0) {
      const leadMeta =
        res.items[0] && this.capytorioRuntime
          ? this.capytorioRuntime.getCapytorioItemMeta(res.items[0].item)
          : null;
      AudioService.playCapytorioPickup();
      this.vfxEngine?.emitBurst(
        capytorioGridToWorldX(gx),
        0.45,
        capytorioGridToWorldZ(gz),
        'citrus_burst',
        5,
        leadMeta?.colorHex ?? 0x22c55e
      );
      this.markCapytorioDirty();
      this.emitTelemetry();
    }
    return res;
  }

  public pickupCapytorioBeltOrFloorAtCursorOrHero(): {
    total: number;
    source: 'belt' | 'floor' | null;
    items: Array<{ item: CapytorioItemId; count: number }>;
  } {
    if (!this.capytorioEngine) return { total: 0, source: null, items: [] };
    const curGx = this.capytorioEngine.hoveredGx;
    const curGz = this.capytorioEngine.hoveredGz;
    const atCursor = this.tryPickupBeltOrFloorTileWithFx(curGx, curGz);
    if (atCursor.total > 0) return atCursor;

    const insp = this.capytorioEngine.inspectedTile;
    if (insp && (insp.gx !== curGx || insp.gz !== curGz)) {
      const atInspected = this.tryPickupBeltOrFloorTileWithFx(insp.gx, insp.gz);
      if (atInspected.total > 0) return atInspected;
    }

    const hGx = worldToCapytorioGridX(CAPYTORIO_WORLD_ORIGIN_X + this.heroLocalPos.x);
    const hGz = worldToCapytorioGridZ(CAPYTORIO_WORLD_ORIGIN_Z + this.heroLocalPos.z);
    const centerPickup = this.tryPickupBeltOrFloorTileWithFx(hGx, hGz);
    if (centerPickup.total > 0) return centerPickup;

    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        if (dx === 0 && dz === 0) continue;
        const nearPickup = this.tryPickupBeltOrFloorTileWithFx(hGx + dx, hGz + dz);
        if (nearPickup.total > 0) return nearPickup;
      }
    }
    return { total: 0, source: null, items: [] };
  }

  public mineOrPickupCapytorioAtCursorOrHero(): {
    kind: 'belt_pickup' | 'floor_pickup' | 'mine' | 'chop' | 'none';
    total: number;
    itemId: CapytorioItemId | null;
  } {
    if (!this.capytorioEngine) return { kind: 'none', total: 0, itemId: null };
    // 1. Pick up items from hovered belt/splitter/tunnel or floor tile first
    const curGx = this.capytorioEngine.hoveredGx;
    const curGz = this.capytorioEngine.hoveredGz;
    const atCursor = this.tryPickupBeltOrFloorTileWithFx(curGx, curGz);
    if (atCursor.total > 0) {
      return {
        kind: atCursor.source === 'floor' ? 'floor_pickup' : 'belt_pickup',
        total: atCursor.total,
        itemId: atCursor.items[0]?.item ?? null,
      };
    }

    // 2. Hand-mine ore or chop tree at hovered cursor
    const cursorOre = this.capytorioEngine.handMineAt(curGx, curGz, 2);
    if (cursorOre) {
      this.pauseCapytorioStarterTutorialByInput();
      AudioService.playCapytorioMine(cursorOre === 'wood' ? 'tree' : 'ore');
      this.markCapytorioDirty();
      return {
        kind: cursorOre === 'wood' ? 'chop' : 'mine',
        total: cursorOre === 'wood' ? 3 : 2,
        itemId: cursorOre,
      };
    }

    // 3. If user inspected a belt/floor tile (e.g. tap on mobile), pick up from it
    const insp = this.capytorioEngine.inspectedTile;
    if (insp && (insp.gx !== curGx || insp.gz !== curGz)) {
      const atInsp = this.tryPickupBeltOrFloorTileWithFx(insp.gx, insp.gz);
      if (atInsp.total > 0) {
        return {
          kind: atInsp.source === 'floor' ? 'floor_pickup' : 'belt_pickup',
          total: atInsp.total,
          itemId: atInsp.items[0]?.item ?? null,
        };
      }
    }

    // 4. Hero 3x3 neighborhood: check nearby belts/floor items, then ore/trees
    const nearPickup = this.pickupCapytorioBeltOrFloorAtCursorOrHero();
    if (nearPickup.total > 0) {
      return {
        kind: nearPickup.source === 'floor' ? 'floor_pickup' : 'belt_pickup',
        total: nearPickup.total,
        itemId: nearPickup.items[0]?.item ?? null,
      };
    }

    const hGx = worldToCapytorioGridX(CAPYTORIO_WORLD_ORIGIN_X + this.heroLocalPos.x);
    const hGz = worldToCapytorioGridZ(CAPYTORIO_WORLD_ORIGIN_Z + this.heroLocalPos.z);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const ore = this.capytorioEngine.handMineAt(hGx + dx, hGz + dz, 2);
        if (ore) {
          this.pauseCapytorioStarterTutorialByInput();
          AudioService.playCapytorioMine(ore === 'wood' ? 'tree' : 'ore');
          this.markCapytorioDirty();
          return {
            kind: ore === 'wood' ? 'chop' : 'mine',
            total: ore === 'wood' ? 3 : 2,
            itemId: ore,
          };
        }
      }
    }
    return { kind: 'none', total: 0, itemId: null };
  }

  public handMineCapytorioAtCursorOrHero(): CapytorioItemId | null {
    if (!this.capytorioEngine) return null;
    const cursorOre = this.capytorioEngine.handMineAt(
      this.capytorioEngine.hoveredGx,
      this.capytorioEngine.hoveredGz,
      2
    );
    if (cursorOre) {
      this.pauseCapytorioStarterTutorialByInput();
      AudioService.playCapytorioMine(cursorOre === 'wood' ? 'tree' : 'ore');
      this.markCapytorioDirty();
      return cursorOre;
    }
    const hGx = worldToCapytorioGridX(CAPYTORIO_WORLD_ORIGIN_X + this.heroLocalPos.x);
    const hGz = worldToCapytorioGridZ(CAPYTORIO_WORLD_ORIGIN_Z + this.heroLocalPos.z);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const ore = this.capytorioEngine.handMineAt(hGx + dx, hGz + dz, 2);
        if (ore) {
          this.pauseCapytorioStarterTutorialByInput();
          AudioService.playCapytorioMine(ore === 'wood' ? 'tree' : 'ore');
          this.markCapytorioDirty();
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
    if (!this.capytorioEngine) return false;
    const ok = this.capytorioEngine.pocketCraftRecipe(recipeId, batches);
    if (ok) {
      AudioService.playCapytorioCraftQueue('complete');
      this.markCapytorioDirty();
      this.emitTelemetry();
    }
    return ok;
  }

  public feedScienceCapytorio(): number {
    if (!this.capytorioEngine) return 0;
    const fed = this.capytorioEngine.feedPocketScienceToLabs(this.capytorioStepCallbacks);
    if (fed > 0) {
      AudioService.playCapytorioScienceFeed();
      this.markCapytorioDirty();
      this.emitTelemetry();
    }
    return fed;
  }

  public installCapytorioModule(
    gx: number,
    gz: number,
    moduleItemId: CapytorioItemId
  ): { ok: boolean; reason?: string } {
    if (!this.capytorioEngine) return { ok: false, reason: 'Capytorio not ready' };
    const res = this.capytorioEngine.installModuleOnMachine(gx, gz, moduleItemId);
    if (res.ok) {
      AudioService.playCapytorioUiClick('tool');
      this.markCapytorioDirty();
      this.emitTelemetry();
    }
    return res;
  }

  public removeCapytorioModule(gx: number, gz: number, slotIndex: number): CapytorioItemId | null {
    if (!this.capytorioEngine) return null;
    const removed = this.capytorioEngine.removeModuleFromMachine(gx, gz, slotIndex);
    if (removed) {
      AudioService.playCapytorioPickup();
      this.markCapytorioDirty();
      this.emitTelemetry();
    }
    return removed;
  }

  public repairCapytorioMachine(
    gx: number,
    gz: number
  ): { ok: boolean; reason?: string; restored: number; overclockSec: number } {
    if (!this.capytorioEngine) {
      return { ok: false, reason: 'Capytorio not ready', restored: 0, overclockSec: 0 };
    }
    const res = this.capytorioEngine.useRepairPackAt(gx, gz);
    if (res.ok) {
      AudioService.playCapytorioUiClick('tool');
      this.markCapytorioDirty();
      this.emitTelemetry();
    }
    return res;
  }

  public collectAllCapytorioOutputs(): number {
    if (!this.capytorioEngine) return 0;
    const got = this.capytorioEngine.collectAllChestsAndOutputs();
    if (got > 0) {
      AudioService.playCapytorioPickup();
      this.markCapytorioDirty();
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
      !this.capytorioEngine ||
      !this.capytorioRuntime ||
      this.currentMode !== 'capytorio' ||
      this.cosmicStage !== 'playing'
    ) {
      return {
        placed: false,
        gx: 0,
        gz: 0,
        tool: this.capytorioEngine?.selectedTool ?? 'mine',
      };
    }
    this.updateCapytorioHoverFromNdc(ndcX, ndcY);
    const gx = this.capytorioEngine.hoveredGx;
    const gz = this.capytorioEngine.hoveredGz;
    const tool = this.capytorioEngine.selectedTool;

    if (tool === 'demolish') {
      const removed = this.capytorioEngine.demolishAt(gx, gz);
      if (removed) {
        this.pauseCapytorioStarterTutorialByInput();
        AudioService.playCapytorioDemolish();
        this.markCapytorioDirty();
        this.emitTelemetry();
        return { placed: true, gx, gz, tool };
      }
      return { placed: false, gx, gz, tool };
    }

    if (tool === 'mine') {
      return { placed: false, gx, gz, tool };
    }

    const anchor = this.capytorioRuntime.getCapytorioPlacementAnchor(
      gx,
      gz,
      tool,
      this.capytorioEngine.selectedDir
    );
    const res = this.capytorioEngine.placeMachineDuringDrag(
      tool,
      anchor.gx,
      anchor.gz,
      prevPlacedGx,
      prevPlacedGz,
      alignPrevTile
    );
    if (res.ok) {
      this.pauseCapytorioStarterTutorialByInput();
      const resolvedTool = this.capytorioRuntime.resolveCapytorioPlaceableSpec(tool);
      AudioService.playCapytorioPlace(resolvedTool?.baseType ?? tool, true);
      this.vfxEngine?.emitBurst(
        capytorioGridToWorldX(gx),
        0.45,
        capytorioGridToWorldZ(gz),
        'citrus_burst',
        4,
        resolvedTool?.tintHex ?? 0xfacc15
      );
      this.markCapytorioDirty();
      this.emitTelemetry();
      return { placed: true, gx: anchor.gx, gz: anchor.gz, tool };
    }
    return { placed: false, gx: anchor.gx, gz: anchor.gz, tool };
  }

  public isCapytorioBeltToolSelected(): boolean {
    if (!this.capytorioEngine) return false;
    return this.capytorioEngine.isBeltToolSelected();
  }

  public isCapytorioUndergroundBeltToolSelected(): boolean {
    if (!this.capytorioEngine) return false;
    return this.capytorioEngine.isUndergroundBeltToolSelected();
  }

  public isCapytorioElectricPoleToolSelected(): boolean {
    if (!this.capytorioEngine) return false;
    return this.capytorioEngine.isElectricPoleToolSelected();
  }

  public isCapytorioPipeToolSelected(): boolean {
    if (!this.capytorioEngine) return false;
    return this.capytorioEngine.isPipeToolSelected();
  }

  public flushCapytorioFluidAt(gx: number, gz: number, boxIndex?: number): boolean {
    if (!this.capytorioEngine || this.currentMode !== 'capytorio') return false;
    const ok = this.capytorioEngine.flushFluidAt(gx, gz, boxIndex);
    if (ok) {
      AudioService.playCapytorioRotate();
      this.markCapytorioDirty();
      this.emitCapytorioSnapshot();
    }
    return ok;
  }

  public canStartCapytorioBeltReorientDragAtNdc(
    ndcX: number,
    ndcY: number,
    requireInspectedOrRotated: boolean = false
  ): { ok: boolean; gx: number; gz: number } {
    if (
      !this.capytorioEngine ||
      this.currentMode !== 'capytorio' ||
      this.cosmicStage !== 'playing' ||
      this.isUfoAirFlightActive()
    ) {
      return { ok: false, gx: 0, gz: 0 };
    }
    const hit = this.raycastCapytorioGridFloat(ndcX, ndcY);
    if (!hit) return { ok: false, gx: 0, gz: 0 };
    const ok = this.capytorioEngine.canStartBeltReorientDragAt(
      hit.gx,
      hit.gz,
      requireInspectedOrRotated
    );
    return { ok, gx: hit.gx, gz: hit.gz };
  }

  public beginCapytorioSmartBeltDrag(
    ndcX: number,
    ndcY: number,
    allowPlace: boolean = true
  ): boolean {
    this.smartDragFollowActive = false;
    this.smartDragPointerNdcX = ndcX;
    this.smartDragPointerNdcY = ndcY;
    if (
      !this.capytorioEngine ||
      !this.capytorioRuntime ||
      this.currentMode !== 'capytorio' ||
      this.cosmicStage !== 'playing' ||
      this.isUfoAirFlightActive()
    ) {
      this.activeSmartBeltDragSession = null;
      this.activeSmartUndergroundBeltDragSession = null;
      this.activeSmartPoleDragSession = null;
      this.activeSmartPipeDragSession = null;
      return false;
    }
    const hit = this.raycastCapytorioGridFloat(ndcX, ndcY);
    if (!hit) {
      this.activeSmartBeltDragSession = null;
      this.activeSmartUndergroundBeltDragSession = null;
      this.activeSmartPoleDragSession = null;
      this.activeSmartPipeDragSession = null;
      return false;
    }
    this.capytorioEngine.hoveredGx = hit.gx;
    this.capytorioEngine.hoveredGz = hit.gz;
    // Preserve exact starting relative offset so the Capybara walks parallel alongside
    // the placed poles/pipes/belts without pulling closer or shifting the camera off-axis.
    this.smartDragStartOffsetX = this.heroLocalPos.x - hit.gx * CAPYTORIO_TILE_SIZE;
    this.smartDragStartOffsetZ = this.heroLocalPos.z - hit.gz * CAPYTORIO_TILE_SIZE;
    this.smartDragCamAnchorX = this.heroLocalPos.x;
    this.smartDragCamAnchorZ = this.heroLocalPos.z;
    if (allowPlace && this.capytorioEngine.isElectricPoleToolSelected()) {
      this.activeSmartBeltDragSession = null;
      this.activeSmartUndergroundBeltDragSession = null;
      this.activeSmartPipeDragSession = null;
      this.activeSmartPoleDragSession = this.capytorioEngine.createSmartPoleDragSession(
        this.capytorioEngine.selectedTool,
        hit.gx,
        hit.gz
      );
      if (this.activeSmartPoleDragSession && this.activeSmartPoleDragSession.placedCount > 0) {
        this.pauseCapytorioStarterTutorialByInput();
        AudioService.playCapytorioPlace('chest', true);
        this.vfxEngine?.emitBurst(
          capytorioGridToWorldX(hit.gx),
          0.65,
          capytorioGridToWorldZ(hit.gz),
          'citrus_burst',
          5,
          0x38bdf8
        );
        this.markCapytorioDirty();
        this.emitTelemetry();
      }
      return Boolean(this.activeSmartPoleDragSession);
    }
    if (allowPlace && this.capytorioEngine.isPipeToolSelected()) {
      this.activeSmartBeltDragSession = null;
      this.activeSmartUndergroundBeltDragSession = null;
      this.activeSmartPoleDragSession = null;
      this.activeSmartPipeDragSession = this.capytorioEngine.createSmartPipeDragSession(
        this.capytorioEngine.selectedTool,
        hit.gx,
        hit.gz
      );
      if (this.activeSmartPipeDragSession && this.activeSmartPipeDragSession.placedCount > 0) {
        this.pauseCapytorioStarterTutorialByInput();
        AudioService.playCapytorioPlace('chest', true);
        this.vfxEngine?.emitBurst(
          capytorioGridToWorldX(hit.gx),
          0.55,
          capytorioGridToWorldZ(hit.gz),
          'citrus_burst',
          4,
          0x38bdf8
        );
        this.markCapytorioDirty();
        this.emitTelemetry();
      }
      return Boolean(this.activeSmartPipeDragSession);
    }
    if (allowPlace && this.capytorioEngine.isUndergroundBeltToolSelected()) {
      this.activeSmartBeltDragSession = null;
      this.activeSmartPoleDragSession = null;
      this.activeSmartPipeDragSession = null;
      this.activeSmartUndergroundBeltDragSession =
        this.capytorioEngine.createSmartUndergroundBeltDragSession(
          this.capytorioEngine.selectedTool,
          hit.gx,
          hit.gz
        );
      return Boolean(this.activeSmartUndergroundBeltDragSession);
    }
    this.activeSmartUndergroundBeltDragSession = null;
    this.activeSmartPoleDragSession = null;
    this.activeSmartPipeDragSession = null;
    this.activeSmartBeltDragSession = this.capytorioEngine.createSmartBeltDragSession(
      this.capytorioEngine.selectedTool,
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
      !this.capytorioEngine ||
      !this.capytorioRuntime ||
      (!this.activeSmartBeltDragSession &&
        !this.activeSmartUndergroundBeltDragSession &&
        !this.activeSmartPoleDragSession &&
        !this.activeSmartPipeDragSession) ||
      this.currentMode !== 'capytorio' ||
      this.cosmicStage !== 'playing' ||
      this.isUfoAirFlightActive()
    ) {
      this.smartDragFollowActive = false;
      return { changed: false, placedDelta: 0, reorientedDelta: 0 };
    }
    this.smartDragFollowActive = true;
    this.smartDragPointerNdcX = ndcX;
    this.smartDragPointerNdcY = ndcY;
    this.capytorioWalkHomeActive = false;
    this.updateCapytorioHoverFromNdc(ndcX, ndcY);
    if (this.activeSmartPoleDragSession) {
      const poleRes = this.capytorioEngine.stepSmartPoleDrag(
        this.activeSmartPoleDragSession,
        this.capytorioEngine.hoveredGx,
        this.capytorioEngine.hoveredGz
      );
      if (poleRes.changed) {
        this.pauseCapytorioStarterTutorialByInput();
        AudioService.playCapytorioPlace('chest', true);
        const maxBursts = Math.min(4, poleRes.placedTiles.length);
        for (let i = 0; i < maxBursts; i++) {
          const tile = poleRes.placedTiles[i];
          this.vfxEngine?.emitBurst(
            capytorioGridToWorldX(tile.gx),
            0.65,
            capytorioGridToWorldZ(tile.gz),
            'citrus_burst',
            5,
            0x38bdf8
          );
        }
        this.markCapytorioDirty();
        this.emitTelemetry();
      }
      return { changed: poleRes.changed, placedDelta: poleRes.placedDelta, reorientedDelta: 0 };
    }
    if (this.activeSmartPipeDragSession) {
      const pipeRes = this.capytorioEngine.stepSmartPipeDrag(
        this.activeSmartPipeDragSession,
        this.capytorioEngine.hoveredGx,
        this.capytorioEngine.hoveredGz
      );
      if (pipeRes.changed) {
        this.pauseCapytorioStarterTutorialByInput();
        AudioService.playCapytorioPlace('chest', true);
        const maxBursts = Math.min(4, pipeRes.placedTiles.length);
        for (let i = 0; i < maxBursts; i++) {
          const tile = pipeRes.placedTiles[i];
          this.vfxEngine?.emitBurst(
            capytorioGridToWorldX(tile.gx),
            0.55,
            capytorioGridToWorldZ(tile.gz),
            'citrus_burst',
            4,
            0x38bdf8
          );
        }
        this.markCapytorioDirty();
        this.emitTelemetry();
      }
      return { changed: pipeRes.changed, placedDelta: pipeRes.placedDelta, reorientedDelta: 0 };
    }
    if (this.activeSmartUndergroundBeltDragSession) {
      const ugRes = this.capytorioEngine.stepSmartUndergroundBeltDrag(
        this.activeSmartUndergroundBeltDragSession,
        this.capytorioEngine.hoveredGx,
        this.capytorioEngine.hoveredGz
      );
      if (ugRes.changed) {
        this.pauseCapytorioStarterTutorialByInput();
        AudioService.playCapytorioPlace('belt', true);
        const resolvedTool = this.capytorioRuntime.resolveCapytorioPlaceableSpec(
          this.activeSmartUndergroundBeltDragSession.toolId
        );
        const tintHex = resolvedTool?.tintHex ?? 0xfacc15;
        const maxBursts = Math.min(4, ugRes.placedTiles.length);
        for (let i = 0; i < maxBursts; i++) {
          const tile = ugRes.placedTiles[i];
          this.vfxEngine?.emitBurst(
            capytorioGridToWorldX(tile.gx),
            0.48,
            capytorioGridToWorldZ(tile.gz),
            'citrus_burst',
            4,
            tintHex
          );
        }
        this.markCapytorioDirty();
        this.emitTelemetry();
      }
      return { changed: ugRes.changed, placedDelta: ugRes.placedDelta, reorientedDelta: 0 };
    }
    const res = this.capytorioEngine.stepSmartBeltDrag(
      this.activeSmartBeltDragSession!,
      this.capytorioEngine.hoveredGx,
      this.capytorioEngine.hoveredGz
    );
    if (res.changed) {
      this.pauseCapytorioStarterTutorialByInput();
      if (res.placedDelta > 0) {
        AudioService.playCapytorioPlace('belt', true);
      } else if (res.reorientedDelta > 0) {
        AudioService.playCapytorioRotate();
      }
      const resolvedTool = this.capytorioRuntime.resolveCapytorioPlaceableSpec(
        this.activeSmartBeltDragSession!.toolId
      );
      const tintHex = resolvedTool?.tintHex ?? 0xfacc15;
      const maxBursts = Math.min(4, res.changedTiles.length);
      for (let i = 0; i < maxBursts; i++) {
        const tile = res.changedTiles[i];
        this.vfxEngine?.emitBurst(
          capytorioGridToWorldX(tile.gx),
          0.45,
          capytorioGridToWorldZ(tile.gz),
          'citrus_burst',
          tile.kind === 'place' ? 4 : 3,
          tile.kind === 'place' ? tintHex : 0x38bdf8
        );
      }
      this.markCapytorioDirty();
      this.emitTelemetry();
    }
    return {
      changed: res.changed,
      placedDelta: res.placedDelta,
      reorientedDelta: res.reorientedDelta,
    };
  }

  public endCapytorioSmartBeltDrag(): { placedCount: number; reorientedCount: number } {
    this.smartDragFollowActive = false;
    if (this.activeSmartPoleDragSession) {
      const placedCount = this.activeSmartPoleDragSession.placedCount;
      this.activeSmartPoleDragSession = null;
      return { placedCount, reorientedCount: 0 };
    }
    if (this.activeSmartPipeDragSession) {
      const placedCount = this.activeSmartPipeDragSession.placedCount;
      this.activeSmartPipeDragSession = null;
      return { placedCount, reorientedCount: 0 };
    }
    if (this.activeSmartUndergroundBeltDragSession) {
      const placedCount = this.activeSmartUndergroundBeltDragSession.placedCount;
      this.activeSmartUndergroundBeltDragSession = null;
      return { placedCount, reorientedCount: 0 };
    }
    const session = this.activeSmartBeltDragSession;
    this.activeSmartBeltDragSession = null;
    if (!session) {
      return { placedCount: 0, reorientedCount: 0 };
    }
    return {
      placedCount: session.placedCount,
      reorientedCount: session.reorientedCount,
    };
  }

  public handleCapytorioDragDemolish(ndcX: number, ndcY: number): boolean {
    return this.handleCapytorioSecondaryClick(ndcX, ndcY);
  }

  public pipetteCapytorioAtCursor(): {
    tool: string;
    picked: boolean;
    label: string;
  } {
    if (!this.capytorioEngine || !this.capytorioRuntime) {
      return { tool: 'mine', picked: false, label: 'Capytorio loading...' };
    }
    const res = this.capytorioEngine.pipetteAt(
      this.capytorioEngine.hoveredGx,
      this.capytorioEngine.hoveredGz
    );
    AudioService.playCapytorioUiClick('pipette');
    this.emitCapytorioSnapshot();
    const spec = this.capytorioRuntime.resolveCapytorioPlaceableSpec(res.tool);
    const label = res.picked
      ? `Picked ${spec?.name ?? res.tool}`
      : 'Cursor cleared -> Mine / Inspect [E]';
    return { tool: res.tool, picked: res.picked, label };
  }

  public returnToCapytorioBeacon(): void {
    if (this.currentMode !== 'capytorio') {
      this.switchMode('capytorio', true);
    }
    this.heroLocalPos.set(0, 0, 4.35);
    this.heroVelocity.set(0, 0, 0);
    this.resetDachshundTrail();
    this.snapCameraToCurrentZone();
    AudioService.playJump();
    this.emitCapytorioSnapshot();
    this.emitTelemetry();
  }

  public fuelCapytorioGenerator(gx: number, gz: number, maxAmount: number = 5): number {
    if (!this.capytorioEngine) return 0;
    const loaded = this.capytorioEngine.insertPocketFuelToGenerator(gx, gz, maxAmount);
    if (loaded > 0) {
      AudioService.playCapytorioFuelLoad();
      this.vfxEngine?.emitBurst(
        capytorioGridToWorldX(gx),
        1.2,
        capytorioGridToWorldZ(gz),
        'citrus_burst',
        8,
        0xf97316
      );
      this.capytorioEngine.evaluateMilestones(this.capytorioStepCallbacks);
      this.markCapytorioDirty();
      this.emitTelemetry();
    }
    return loaded;
  }

  public insertInputsCapytorioMachine(gx: number, gz: number, batches: number = 4): number {
    if (!this.capytorioEngine) return 0;
    const moved = this.capytorioEngine.insertPocketInputsForMachine(gx, gz, batches);
    if (moved > 0) {
      AudioService.playCapytorioPickup();
      this.capytorioEngine.step(0.05, this.capytorioStepCallbacks);
      this.markCapytorioDirty();
      this.emitTelemetry();
    }
    return moved;
  }

  public takeCapytorioLandingPadItems(itemId?: CapytorioItemId): number {
    if (!this.capytorioEngine) return 0;
    const taken = this.capytorioEngine.takeLandingPadItemsToPocket(itemId);
    if (taken > 0) {
      AudioService.playCapytorioPickup();
      this.vfxEngine?.emitBurst(
        capytorioGridToWorldX(0),
        0.9,
        capytorioGridToWorldZ(0),
        'citrus_burst',
        10,
        0x38bdf8
      );
      this.markCapytorioDirty();
      this.emitTelemetry();
    }
    return taken;
  }

  public depositCapytorioLandingPadItems(itemId?: CapytorioItemId): number {
    if (!this.capytorioEngine) return 0;
    const deposited = this.capytorioEngine.depositPocketItemsToLandingPad(itemId);
    if (deposited > 0) {
      AudioService.playCapytorioPickup();
      this.markCapytorioDirty();
      this.emitTelemetry();
    }
    return deposited;
  }

  public takeOutputsCapytorioMachine(gx: number, gz: number): number {
    if (!this.capytorioEngine) return 0;
    const taken = this.capytorioEngine.takeMachineOutputsToPocket(gx, gz);
    if (taken > 0) {
      AudioService.playCapytorioPickup();
      this.markCapytorioDirty();
      this.emitTelemetry();
    }
    return taken;
  }

  public launchCapytorioRocket(): { ok: boolean; reason?: string; rocketLaunches: number } {
    if (!this.capytorioEngine) return { ok: false, reason: 'Capytorio loading', rocketLaunches: 0 };
    const res = this.capytorioEngine.launchRocketManual(this.capytorioStepCallbacks);
    if (res.ok) {
      const zone = ZONE_LOCATIONS.capytorio;
      this.vfxEngine?.emitBurst(zone.x, 1.5, zone.z - 6.8, 'citrus_burst', 28, 0xfacc15);
      this.addCameraTrauma(0.5);
      this.markCapytorioDirty();
      this.emitTelemetry();
    }
    return res;
  }

  public toggleCapytorioAltMode(): boolean {
    if (!this.capytorioEngine) return false;
    const next = this.capytorioEngine.toggleAltMode();
    AudioService.playCapytorioUiClick(next ? 'alt_on' : 'alt_off');
    this.markCapytorioDirty();
    return next;
  }

  public copyCapytorioEntitySettingsAtTile(
    gx: number,
    gz: number
  ): { ok: boolean; label?: string; reason?: string } {
    if (!this.capytorioEngine) return { ok: false };
    const res = this.capytorioEngine.copyEntitySettingsAt(gx, gz);
    if (res.ok) {
      AudioService.playCapytorioSettings('copy');
      this.emitCapytorioSnapshot();
    }
    return res;
  }

  public pasteCapytorioEntitySettingsAtTile(
    gx: number,
    gz: number
  ): { ok: boolean; label?: string; reason?: string } {
    if (!this.capytorioEngine) return { ok: false };
    const res = this.capytorioEngine.pasteEntitySettingsAt(gx, gz);
    if (res.ok) {
      AudioService.playCapytorioSettings('paste');
      this.markCapytorioDirty();
    } else {
      AudioService.playCapytorioError();
    }
    return res;
  }

  public copyCapytorioEntitySettingsAtNdc(
    ndcX: number,
    ndcY: number
  ): { ok: boolean; label?: string; reason?: string } {
    if (!this.capytorioEngine) return { ok: false };
    const hit = this.raycastCapytorioGridFloat(ndcX, ndcY);
    const gx = hit ? hit.gx : this.capytorioEngine.hoveredGx;
    const gz = hit ? hit.gz : this.capytorioEngine.hoveredGz;
    this.capytorioEngine.hoveredGx = gx;
    this.capytorioEngine.hoveredGz = gz;
    return this.copyCapytorioEntitySettingsAtTile(gx, gz);
  }

  public pasteCapytorioEntitySettingsAtNdc(
    ndcX: number,
    ndcY: number
  ): { ok: boolean; label?: string; reason?: string } {
    if (!this.capytorioEngine) return { ok: false };
    const hit = this.raycastCapytorioGridFloat(ndcX, ndcY);
    const gx = hit ? hit.gx : this.capytorioEngine.hoveredGx;
    const gz = hit ? hit.gz : this.capytorioEngine.hoveredGz;
    this.capytorioEngine.hoveredGx = gx;
    this.capytorioEngine.hoveredGz = gz;
    return this.pasteCapytorioEntitySettingsAtTile(gx, gz);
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
    if (!this.capytorioEngine) return false;
    const ok = this.capytorioEngine.setSplitterConfigAt(gx, gz, config);
    if (ok) {
      AudioService.playCapytorioUiClick('tool');
      this.markCapytorioDirty();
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
    }
  ): boolean {
    if (!this.capytorioEngine) return false;
    const ok = this.capytorioEngine.setInserterConfigAt(gx, gz, config);
    if (ok) {
      AudioService.playCapytorioUiClick('tool');
      this.markCapytorioDirty();
    }
    return ok;
  }

  public setCapytorioChestSlotLimit(
    gx: number,
    gz: number,
    slotLimit: number | null
  ): boolean {
    if (!this.capytorioEngine) return false;
    const ok = this.capytorioEngine.setChestSlotLimitAt(gx, gz, slotLimit);
    if (ok) {
      AudioService.playCapytorioUiClick('tool');
      this.markCapytorioDirty();
    }
    return ok;
  }

  public enqueueCapytorioPocketCraft(
    recipeId: CapytorioRecipeId,
    batches: number = 1
  ): { ok: boolean; queuedBatches: number; reason?: string } {
    if (!this.capytorioEngine) return { ok: false, queuedBatches: 0, reason: 'Capytorio loading' };
    const res = this.capytorioEngine.enqueuePocketCraft(recipeId, batches);
    if (res.ok) {
      AudioService.playCapytorioCraftQueue('start');
      this.markCapytorioDirty();
      this.emitTelemetry();
    } else {
      AudioService.playCapytorioError();
    }
    return res;
  }

  public cancelCapytorioCraftQueueItem(uid: number): boolean {
    if (!this.capytorioEngine) return false;
    const res = this.capytorioEngine.cancelCraftQueueItem(uid);
    if (res.ok) {
      AudioService.playCapytorioCraftQueue('cancel');
      this.markCapytorioDirty();
    }
    return res.ok;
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
      this.runnerHerdMeshes[i].visible = i < desiredVisualCount;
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
      rival.capy.visible = i < fCfg.rivalCount;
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
    } else {
      this.fallGuysGhostCapy.visible = false;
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
    return sampleContiguousGroundY(wx, wz, poolSpec, seeSawTilt);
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
    const mats = Array.isArray(occMatProp) ? occMatProp : [occMatProp];
    const origMats = Array.isArray(origMatProp) ? origMatProp : [origMatProp];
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
        const vis = +THREE.MathUtils.lerp(origOpacity, 0.25, snapped).toFixed(4);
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
        const vis = +THREE.MathUtils.lerp(origOpacity, 0.25, nextBlend).toFixed(4);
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
      this.profiler.startPhase('world_simulation');
      this.worldEnv.tickAtmosphereAndWeather(
        dt,
        this.settings.dayNightAutoCycle !== false,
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
      this.profiler.startPhase('world_simulation');
      this.worldEnv.tickAtmosphereAndWeather(
        dt,
        this.settings.dayNightAutoCycle !== false,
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

    // 0. Handle Seamless 65-Orders-of-Magnitude Universe Zoom (+30 Multiverse <-> +0.8 Glade <-> -35 Planck)
    if (this.seamlessZoomActive) {
      this.profiler.startPhase('cosmic_universe');
      this.tickSeamlessUniverse(dt);
      this.profiler.endPhase('cosmic_universe');

      const activeBandId = UNIVERSE_SCALE_BANDS[findNearestScaleBandIndex(this.currentLogScaleMeters)].id;
      this.trackSettledBandForThumbnail(activeBandId, dt);

      const orbBlend = computeOrbitalSurfaceBlend(this.currentLogScaleMeters, this.isSoftwareGl);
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
        this.physicsBridge?.getSeeSawTiltAngle() ?? 0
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
    const telemetryInterval = this.comboState.active || this.heroDashCooldown > 0 ? 0.11 : 0.25;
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
        ? `LOD->T${nextLodTier}`
        : this.performanceLog.lock60FpsEnabled
          ? activeOptLabel
          : 'Monitoring Only';

    this.profiler.startPhase('telemetry_hud');
    const res = this.performanceLog.recordFrame(
      workMs,
      intervalMs,
      this.isSoftwareGl,
      stageStr,
      nowMs,
      mitigation
    );

    if (this.settings.lock60FpsGovernor !== false) {
      if (res.shouldReduceLoad) {
        this.adaptiveRecoveryAccumSec = 0;
        if (
          !this.isSoftwareGl &&
          this.settings.autoCapyLod !== false &&
          this.currentCapyLodTier > 0
        ) {
          this.applyGlobalCapyLodTier((this.currentCapyLodTier - 1) as CapyLodTier);
        }
        if (!this.isSoftwareGl && nowMs - this.adaptiveLastStepMs >= 2600) {
          this.adaptiveLowPerfStreak++;
          if (this.adaptiveLowPerfStreak >= 3) {
            this.adaptiveLowPerfStreak = 0;
            const baseCfg = this.buildGpuConfigFromSettings(this.settings);
            const nextLevel = findNextEffectiveMitigationLevel(
              this.adaptiveMitigationLevel,
              baseCfg,
              this.settings.autoCapyLod !== false,
              this.settings.manualCapyLodTier ?? 3
            );
            if (nextLevel > this.adaptiveMitigationLevel) {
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
              this.performanceLog.notifyTransitionWarmup(2);
              this.profiler.recordAction(
                `Auto GPU Opt Tier ${nextLevel}`,
                0,
                this.performanceLog.disabledFeatures.join(', ')
              );
            }
          }
        }
      } else {
        this.adaptiveLowPerfStreak = 0;
        if (this.adaptiveMitigationLevel > 0 && !this.isSoftwareGl) {
          this.adaptiveRecoveryAccumSec += intervalMs / 1000;
          if (
            this.adaptiveRecoveryAccumSec >= 10.0 &&
            nowMs - this.adaptiveLastStepMs >= 10000 &&
            this.performanceLog.getAvgFrameMs() <= budgetMs * 0.85
          ) {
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
            this.performanceLog.notifyTransitionWarmup(2);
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

  private emitTelemetry() {
    const zone = ZONE_LOCATIONS[this.currentMode];
    const coords = `(${zone.x}, ${zone.z})`;
    this.callbacks.onSnakeTelemetryUpdate?.(this.getCapySnakeTelemetry());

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

    if (this.currentMode === 'sanctuary') {
      const snake = this.getCapySnakeTelemetry();
      this.callbacks.onTelemetryUpdate({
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
      });
    } else if (this.currentMode === 'spore') {
      this.callbacks.onTelemetryUpdate({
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
      });
    } else if (this.currentMode === 'capytorio') {
      const snap = this.capytorioEngine?.getUiSnapshot();
      this.callbacks.onTelemetryUpdate({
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
      });
    } else if (this.currentMode === 'runner') {
      this.callbacks.onTelemetryUpdate({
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
      });
    } else if (this.currentMode === 'fallguys') {
      const pbLabel = this.yuzuBestGhostRun
        ? ` · PB ${(this.yuzuBestGhostRun.durationMs / 1000).toFixed(2)}s`
        : '';
      const runLabel = this.yuzuGhostRunActive
        ? `R${this.fallGuysRound} · ${this.yuzuGhostRunElapsedSec.toFixed(1)}s${pbLabel}`
        : `Round ${this.fallGuysRound}${pbLabel}`;
      this.callbacks.onTelemetryUpdate({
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
      });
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
        return { forwardInput, walkDir, hasWalkIntent, tractionMult, effectiveSpeed };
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

      return { forwardInput, walkDir, hasWalkIntent, tractionMult, effectiveSpeed };
    } else {
      this.isWalkingBackward = false;
      const hasWalkIntent =
        Math.abs(this.moveInput.x) > 0.04 || Math.abs(this.moveInput.z) > 0.04;
      const effectiveSpeed = speed * tractionMult;
      if (deferBidirectionalSpine) {
        return {
          forwardInput: hasWalkIntent ? 1 : 0,
          walkDir: 1,
          hasWalkIntent,
          tractionMult,
          effectiveSpeed,
        };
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

      return {
        forwardInput: hasWalkIntent ? 1 : 0,
        walkDir: 1,
        hasWalkIntent,
        tractionMult,
        effectiveSpeed,
      };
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

    const distScale = this.settings.cameraDistance || 1.0;

    if (this.currentMode === 'capytorio' && this.getCapytorioCameraMode() === 'oblique') {
      const pose = evaluateCapytorioAltitudePose(this.capytorioObliqueZoomDist);
      this.surfaceCamYaw = Math.PI;
      this.surfaceCamPitch = pose.pitchRad;
      const camWx = this.smartDragFollowActive ? zone.x + this.smartDragCamAnchorX : wx;
      const camWz = this.smartDragFollowActive ? zone.z + this.smartDragCamAnchorZ : wz;
      _camTarget.set(camWx, wy + pose.dy, camWz + pose.dz);
      this.camera.position.lerp(_camTarget, 1 - Math.exp(-10.0 * dt));
      _lookTarget.set(camWx, wy + 0.15, camWz);
      this.camera.lookAt(_lookTarget);
      this.syncCapytorioHighAltitudePlanetSurface(dt, camWx, wy, camWz, pose);
      return;
    }

    const camDist = baseCamDist * distScale;
    const camHeight = baseCamHeight * distScale;
    const lookBaseY = wy + 1.25;
    const defaultHeightOffset = Math.max(0.5, camHeight - 1.25);
    const defaultPitch = Math.atan2(defaultHeightOffset, Math.max(1.0, camDist));
    const orbitRadius = Math.hypot(camDist, defaultHeightOffset);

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
    const horizDist = Math.max(2.2, cosPitch * orbitRadius);
    const rawCamY = lookBaseY + sinPitch * orbitRadius;
    const clampedCamY = Math.max(wy + 0.55, rawCamY);
    const lookUpLift = Math.max(0, -sinPitch) * 5.2;

    _camTarget.set(
      wx - Math.sin(this.surfaceCamYaw) * horizDist,
      clampedCamY,
      wz - Math.cos(this.surfaceCamYaw) * horizDist
    );
    const camSmooth = mouselookActive ? 18.0 : 8.0;
    this.camera.position.lerp(_camTarget, 1 - Math.exp(-camSmooth * dt));

    const lookAhead = this.settings.cameraFollowBehind && !mouselookActive ? 3.5 : 1.8;
    _lookTarget.set(
      wx + Math.sin(this.surfaceCamYaw) * lookAhead,
      lookBaseY + lookUpLift,
      wz + Math.cos(this.surfaceCamYaw) * lookAhead
    );
    this.camera.lookAt(_lookTarget);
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
          f.pickupDelay <= 0 &&
          f.varietyIndex === this.activeHeadOrangeIndex &&
          f.radius <= mouthMaxR
        ) {
          // Fruit fits in mouth! Return slot to pool and grow logarithmically!
          f.active = false;
          f.mesh.visible = false;

          const massGain = Math.pow(f.radius / 0.24, 1.5);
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
      const dPool = Math.hypot(
        this.heroLocalPos.x - pool.centerX,
        this.heroLocalPos.z - pool.centerZ
      );
      const inHomePool =
        dPool < pool.basinRadius - 0.32 &&
        this.heroLocalPos.y <= pool.waterMesh.position.y - 0.18;
      if (inHomePool) {
        this.isSwimmingInPool = true;
      }

      if (inHomePool) {
        const headX = this.heroLocalPos.x + Math.sin(this.heroYaw) * 0.52;
        const headZ = this.heroLocalPos.z + Math.cos(this.heroYaw) * 0.52;
        const dTap = Math.min(
          Math.hypot(headX - pool.tapStreamWorldX, headZ - pool.tapStreamWorldZ),
          Math.hypot(
            this.heroLocalPos.x - pool.tapStreamWorldX,
            this.heroLocalPos.z - pool.tapStreamWorldZ
          )
        );

        // Putting head under the running tap water washes extra fruits off your back into the pool until 1 Head Orange is left!
        if (dTap < 1.12 && this.fruitsCarried > 1) {
          this.tapWashAccum += dt;
          while (this.tapWashAccum >= 0.16 && this.fruitsCarried > 1) {
            this.tapWashAccum -= 0.16;
            const prevCarried = this.fruitsCarried;
            this.fruitsCarried = Math.max(1, this.fruitsCarried - 1);
            if (this.fruitsCarried === 1) {
              this.eatenFruitMass = 0;
            } else {
              this.eatenFruitMass = Math.max(
                0,
                this.eatenFruitMass * ((this.fruitsCarried - 1) / Math.max(1, prevCarried - 1))
              );
            }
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

    const stepBgDistrict = (
      mode: PlayStyle,
      group: THREE.Group,
      fn: (stepDt: number) => void
    ) => {
      if (this.currentMode === mode) {
        this.bgDistrictDtAccum[mode] = 0;
        return;
      }
      if (!group.visible) {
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
        fn(stepDt);
      }
    };

    stepBgDistrict('sanctuary', this.sanctuaryGroup, (sDt) => this.tickSanctuaryAmbientOnly(sDt));
    stepBgDistrict('spore', this.sporeGroup, (sDt) => this.tickSporeEcosystemOnly(sDt));
    stepBgDistrict('runner', this.runnerGroup, (sDt) => this.tickRunnerEcosystemOnly(sDt));
    stepBgDistrict('fallguys', this.fallGuysGroup, (sDt) => this.tickFallGuysEcosystemOnly(sDt));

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

    // Synchronize XPBD soft-body visual compression on mushroom pads
    for (let i = 0; i < this.sanctuaryBuildingMeshes.length; i++) {
      const bm = this.sanctuaryBuildingMeshes[i];
      if (bm.userData?.buildingType === 'trampoline_pad') {
        const bId = bm.name.replace('building_', '');
        const comp = this.physicsBridge.getSoftPadCompression(`pad_${bId}`);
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

      const physStep = this.physicsBridge.stepContiguousCharacterAndWorld(
        {
          wx: prevLeaderX,
          wy: activeLeaderY,
          wz: prevLeaderZ,
          vx: 0,
          vy: this.heroVelocity.y,
          vz: 0,
          desiredMoveVx: (activeLeaderX - prevLeaderX) / Math.max(0.001, dt),
          desiredMoveVz: (activeLeaderZ - prevLeaderZ) / Math.max(0.001, dt),
          radius: leaderIdx === cabNode ? 0.54 : 0.68,
          halfHeight: 0.25,
          jumpImpulseY,
          gravityScale,
          dt,
        },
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
    const phys = this.physicsBridge.stepContiguousCharacterAndWorld(
      {
        wx: zone.x + prevLx,
        wy: this.heroLocalPos.y,
        wz: zone.z + prevLz,
        vx: this.heroVelocity.x,
        vy: this.heroVelocity.y,
        vz: this.heroVelocity.z,
        desiredMoveVx: desiredVx,
        desiredMoveVz: desiredVz,
        radius: 0.68,
        halfHeight: 0.25,
        jumpImpulseY: 0,
        gravityScale: this.proceduralConfig.player.gravityScale ?? 1.0,
        dt,
      },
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
      const d = Math.hypot(
        this.heroLocalPos.x - orb.mesh.position.x,
        this.heroLocalPos.z - orb.mesh.position.z
      );
      if (d < magnetRad) {
        _tempVec3.subVectors(this.heroLocalPos, orb.mesh.position).normalize();
        orb.mesh.position.addScaledVector(_tempVec3, 14 * dt);
      }
      if (d < 1.15 * heroScale) {
        this.sporeMass += orb.value * growthMult;
        const dnaGain = orb.isDna ? 2 : 0;
        this.sporeDnaEarned += dnaGain;
        AudioService.playCoin();
        this.awardProgress(dnaGain, 'spore', Math.round(this.sporeMass));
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

      const dx = this.heroLocalPos.x - critter.mesh.position.x;
      const dz = this.heroLocalPos.z - critter.mesh.position.z;
      const dCritter = Math.hypot(dx, dz);
      if (dCritter < 1.25 * heroScale) {
        if (heroScale >= critter.scale * 0.9) {
          AudioService.playChomp();
          this.sporeMass += 18 * growthMult;
          this.sporeDnaEarned += 5;
          this.awardProgress(5, 'spore', Math.round(this.sporeMass));
          this.registerArcadeCombo('Spore Chomp!');
          this.callbacks.onBountyEvent?.('spore_chomp', 1);
          this.callbacks.onModeNotification?.('Chomped Spore Critter! +18 Mass & +5 DNA!');
          const ang = this.proceduralPrng() * Math.PI * 2;
          critter.mesh.position.set(Math.cos(ang) * 26, 0, Math.sin(ang) * 26);
        } else if (this.sporeLargeCritterKnockbackCd <= 0) {
          this.sporeLargeCritterKnockbackCd = 0.9;
          const distSafe = Math.max(0.01, dCritter);
          const nx = dx / distSafe;
          const nz = dz / distSafe;
          const knockScale = (hasShell ? 0.6 : 1.0) * 11.5;
          this.heroVelocity.x += nx * knockScale;
          this.heroVelocity.z += nz * knockScale;
          AudioService.playSplash();
          this.addCameraTrauma(0.28);
          this.callbacks.onModeNotification?.(
            hasShell
              ? 'Apex Predator deflected by Armored Shell!'
              : 'Too small for that predator — eat plankton to grow bigger!'
          );
        }
      }
    }

    this.updateWorldHeroAndCamera(dt, 7.5 + heroScale * 2.2, 11.0 + heroScale * 1.8);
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
    const startX = this.heroTunnelTransit.startX;
    const startZ = this.heroTunnelTransit.startZ;
    resetUndergroundBeltTransitState(this.heroTunnelTransit);
    this.heroTunnelDustTimer = 0;
    this.heroCapy.visible = true;
    this.heroLocalPos.y = 0;
    this.heroVelocity.set(0, 0, 0);

    let safeX = preferredLocalX;
    let safeZ = preferredLocalZ;
    if (this.isCapytorioSmartDragLocalBlocked(safeX, safeZ)) {
      if (!this.isCapytorioSmartDragLocalBlocked(startX, startZ)) {
        safeX = startX;
        safeZ = startZ;
      } else {
        const baseGx = Math.round(preferredLocalX / CAPYTORIO_TILE_SIZE);
        const baseGz = Math.round(preferredLocalZ / CAPYTORIO_TILE_SIZE);
        let found = false;
        for (let r = 1; r <= 6 && !found; r++) {
          for (let dx = -r; dx <= r && !found; dx++) {
            for (let dz = -r; dz <= r && !found; dz++) {
              if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
              const cx = (baseGx + dx) * CAPYTORIO_TILE_SIZE;
              const cz = (baseGz + dz) * CAPYTORIO_TILE_SIZE;
              if (!this.isCapytorioSmartDragLocalBlocked(cx, cz)) {
                safeX = cx;
                safeZ = cz;
                found = true;
              }
            }
          }
        }
      }
    }

    this.heroLocalPos.x = safeX;
    this.heroLocalPos.z = safeZ;
    this.heroPipeHopTimer = 0.001;
    this.heroPipeHopDuration = 0.26;
    this.heroTunnelWarpCooldown = 0.55;
    this.heroLastTunnelExitId = -1;
    AudioService.playJump();
    this.vfxEngine?.emitBurst(
      CAPYTORIO_WORLD_ORIGIN_X + safeX,
      0.25,
      CAPYTORIO_WORLD_ORIGIN_Z + safeZ,
      'turf_dust',
      6
    );
  }

  // --- 3. CAPYTORIO INFINITE FACTORY TICK (CONVEYOR GLIDE, AUTO-COLLECT & 3D INSTANCED SYNC) ---
  private tickCapytorio(dt: number) {
    const zone = ZONE_LOCATIONS.capytorio;
    const prevLx = this.heroLocalPos.x;
    const prevLz = this.heroLocalPos.z;
    const prevSmartDragCamX = this.smartDragCamAnchorX;
    const prevSmartDragCamZ = this.smartDragCamAnchorZ;

    // Allow walking camera zoom to climb smoothly all the way to orbital handoff (~234 km),
    // while keeping on-foot walking speed comfortably bounded at the regional altitude ceiling.
    if (this.capytorioObliqueZoomDist > CAPYTORIO_ORBIT_HANDOFF_DIST) {
      this.capytorioObliqueZoomDist = CAPYTORIO_ORBIT_HANDOFF_DIST;
    }

    const walkAltitudeRadius =
      this.getCapytorioCameraMode() === 'oblique'
        ? Math.min(
            evaluateCapytorioAltitudePose(this.capytorioObliqueZoomDist).altitudeRadius,
            CAPYTORIO_WALK_MAX_ZOOM_DIST * CAPYTORIO_OBLIQUE_BASE_RADIUS_M
          )
        : 26;
    const capySwimSpeedMult = this.heroWaterSwimState.phase === 'swimming' ? 0.82 : 1.0;
    const moveSpeed =
      computeCapytorioWalkSpeedForAltitude(walkAltitudeRadius, 10.5) *
      this.getEffectiveSpeedMultiplier() *
      capySwimSpeedMult;

    const tutorialRunner = this.capytorioStarterTutorial;
    const tutorialActive = tutorialRunner !== null && tutorialRunner.isRunning();
    const tutorialSimSpeed = tutorialActive ? tutorialRunner.getSpeed() : 1;

    if (this.heroTunnelTransit.active) {
      // Underground belt transit drives heroLocalPos smoothly at exact item speed below
      this.resetCapyLegs(this.heroCapy, dt);
    } else if (tutorialActive) {
      const hasManualMove = Math.hypot(this.moveInput.x, this.moveInput.z) > 0.04;
      if (hasManualMove || this.ufoFlightState.phase !== 'parked_on_ground') {
        tutorialRunner.pauseByManualInput();
        this.applyPlayerMovementAndCamera(dt, moveSpeed, 11.5, 15.5);
      } else {
        this.capytorioWalkHomeActive = false;
        const walkTarget = tutorialRunner.getWalkTarget();
        if (walkTarget) {
          const dx = walkTarget.localX - this.heroLocalPos.x;
          const dz = walkTarget.localZ - this.heroLocalPos.z;
          const dist = Math.hypot(dx, dz);
          if (dist > 0.25) {
            const baseWalkSpeed = Math.max(7.2, Math.min(moveSpeed, 10.5));
            const autopilotWalkSpeed = baseWalkSpeed * Math.max(0.1, Math.min(4, tutorialSimSpeed));
            const stepDist = Math.min(dist, autopilotWalkSpeed * dt);
            this.heroLocalPos.x += (dx / dist) * stepDist;
            this.heroLocalPos.z += (dz / dist) * stepDist;
            this.heroYaw = Math.atan2(dx, dz);
            this.heroCapy.rotation.y = this.heroYaw;
            this.animateCapyLegs(
              this.heroCapy,
              dt,
              14 * Math.max(0.25, Math.min(2.0, tutorialSimSpeed)),
              1
            );
          } else {
            this.resetCapyLegs(this.heroCapy, dt);
          }
        } else {
          this.resetCapyLegs(this.heroCapy, dt);
        }
        tutorialRunner.tick(dt);
      }
    } else if (this.capytorioWalkHomeActive) {
      const hasManualMove = Math.hypot(this.moveInput.x, this.moveInput.z) > 0.04;
      if (hasManualMove || this.ufoFlightState.phase !== 'parked_on_ground') {
        this.capytorioWalkHomeActive = false;
        this.syncUfoDomDataset();
        this.emitTelemetry();
        this.applyPlayerMovementAndCamera(dt, moveSpeed, 11.5, 15.5);
      } else {
        const target = resolveCapytorioWalkHomeTarget(
          this.ufoFlightState.site,
          CAPYTORIO_WORLD_ORIGIN_X,
          CAPYTORIO_WORLD_ORIGIN_Z,
          this.capytorioWalkHomeTargetScratch
        );
        const dx = target.targetLocalX - this.heroLocalPos.x;
        const dz = target.targetLocalZ - this.heroLocalPos.z;
        const distToUfo = Math.hypot(dx, dz);
        const distToDisembark = Math.hypot(
          target.disembarkLocalX - this.heroLocalPos.x,
          target.disembarkLocalZ - this.heroLocalPos.z
        );
        if (distToUfo <= CAPYTORIO_WALK_HOME_STOP_RADIUS || distToDisembark <= 1.2) {
          this.capytorioWalkHomeActive = false;
          this.resetCapyLegs(this.heroCapy, dt);
          this.syncUfoDomDataset();
          this.emitTelemetry();
          this.callbacks.onModeNotification?.(
            target.isOnLandingPad ? 'Arrived at Home Landing Pad.' : 'Arrived at landed UFO.'
          );
        } else {
          const runHomeSpeed = Math.max(moveSpeed * 1.9, 26.0);
          const remainingToRim = Math.max(0.05, distToUfo - 4.35);
          const stepDist = Math.min(remainingToRim, runHomeSpeed * dt);
          this.heroLocalPos.x += (dx / distToUfo) * stepDist;
          this.heroLocalPos.z += (dz / distToUfo) * stepDist;
          this.heroYaw = Math.atan2(dx, dz);
          this.heroCapy.rotation.y = this.heroYaw;
          this.animateCapyLegs(this.heroCapy, dt, 18, 1);
        }
      }
    } else if (
      this.smartDragFollowActive &&
      (this.activeSmartPipeDragSession !== null ||
        this.activeSmartBeltDragSession !== null ||
        this.activeSmartUndergroundBeltDragSession !== null ||
        this.activeSmartPoleDragSession !== null) &&
      this.capytorioEngine &&
      this.ufoFlightState.phase === 'parked_on_ground'
    ) {
      const hasManualMove = Math.hypot(this.moveInput.x, this.moveInput.z) > 0.04;
      const cursorLocalX = this.capytorioEngine.hoveredGx * CAPYTORIO_TILE_SIZE;
      const cursorLocalZ = this.capytorioEngine.hoveredGz * CAPYTORIO_TILE_SIZE;
      if (hasManualMove) {
        this.applyPlayerMovementAndCamera(dt, moveSpeed, 11.5, 15.5);
        this.smartDragStartOffsetX = this.heroLocalPos.x - cursorLocalX;
        this.smartDragStartOffsetZ = this.heroLocalPos.z - cursorLocalZ;
        this.smartDragCamAnchorX = this.heroLocalPos.x;
        this.smartDragCamAnchorZ = this.heroLocalPos.z;
      } else {
        const follow = computeSmartDragHeroFollowStep(
          this.heroLocalPos.x,
          this.heroLocalPos.z,
          cursorLocalX,
          cursorLocalZ,
          this.smartDragPointerNdcX,
          this.smartDragPointerNdcY,
          moveSpeed,
          dt,
          this.smartDragFollowScratch,
          this.smartDragStartOffsetX,
          this.smartDragStartOffsetZ,
          this.isCapytorioSmartDragLocalBlocked
        );
        if (follow.shouldWalk) {
          this.heroLocalPos.x += follow.moveDx;
          this.heroLocalPos.z += follow.moveDz;
          this.heroYaw = follow.yaw;
          this.heroCapy.rotation.y = this.heroYaw;
          this.animateCapyLegs(this.heroCapy, dt, 16, 1);
        } else {
          this.resetCapyLegs(this.heroCapy, dt);
        }

        // Keep the oblique camera gliding strictly parallel along the unperturbed drag corridor
        // so obstacle detours never shift the camera sideways or bend a straight-line drag.
        const idealX = cursorLocalX + this.smartDragStartOffsetX;
        const idealZ = cursorLocalZ + this.smartDragStartOffsetZ;
        const camDx = idealX - this.smartDragCamAnchorX;
        const camDz = idealZ - this.smartDragCamAnchorZ;
        const camDist = Math.hypot(camDx, camDz);
        if (camDist > SMART_DRAG_RELATIVE_DEADZONE_M && camDist > 1e-4) {
          const edgeMag = Math.min(
            1,
            Math.max(Math.abs(this.smartDragPointerNdcX), Math.abs(this.smartDragPointerNdcY))
          );
          const edgeBoost = edgeMag > 0.5 ? Math.min(1, (edgeMag - 0.5) / 0.35) : 0;
          const distRamp = Math.min(1, (camDist - SMART_DRAG_RELATIVE_DEADZONE_M) / 5.0);
          const camSpeed = moveSpeed * (0.75 + 0.55 * distRamp + 0.55 * edgeBoost);
          const camStep = Math.min(
            Math.max(0, camDist - SMART_DRAG_RELATIVE_DEADZONE_M * 0.7),
            camSpeed * dt
          );
          if (camStep > 1e-4) {
            this.smartDragCamAnchorX += (camDx / camDist) * camStep;
            this.smartDragCamAnchorZ += (camDz / camDist) * camStep;
          }
        }
        const tetherDx = this.smartDragCamAnchorX - this.heroLocalPos.x;
        const tetherDz = this.smartDragCamAnchorZ - this.heroLocalPos.z;
        const tetherDist = Math.hypot(tetherDx, tetherDz);
        const maxTether = 8.0;
        if (tetherDist > maxTether && tetherDist > 1e-4) {
          const scale = maxTether / tetherDist;
          this.smartDragCamAnchorX = this.heroLocalPos.x + tetherDx * scale;
          this.smartDragCamAnchorZ = this.heroLocalPos.z + tetherDz * scale;
        }
      }
    } else {
      this.applyPlayerMovementAndCamera(dt, moveSpeed, 11.5, 15.5);
    }

    if (this.heroTunnelWarpCooldown > 0) {
      this.heroTunnelWarpCooldown = Math.max(0, this.heroTunnelWarpCooldown - dt);
      if (this.heroTunnelWarpCooldown <= 0) {
        this.heroLastTunnelExitId = -1;
      }
    }

    this.syncCapytorioConfigMultipliers();
    if (!this.capytorioEngine) {
      _beltVelScratch[0] = 0;
      _beltVelScratch[1] = 0;
      void this.ensureCapytorioLoaded();
    }

    let inserterPickupHandledMovement = false;
    if (this.heroInserterPickup.active) {
      const inserterStillValid = Boolean(
        this.capytorioEngine &&
          this.ufoFlightState.phase === 'parked_on_ground' &&
          !tutorialActive &&
          !this.heroTunnelTransit.active &&
          this.capytorioEngine.isInserterValidForHeroPickup(
            this.heroInserterPickup.inserterId,
            this.heroInserterPickup.inserterGx,
            this.heroInserterPickup.inserterGz,
            this.heroInserterPickup.inserterDir
          )
      );
      const cancelRequested =
        Math.hypot(this.moveInput.x, this.moveInput.z) > 0.15 ||
        this.isJumping ||
        this.isGroundPounding ||
        this.heroDashActiveTimer > 0 ||
        tutorialActive ||
        this.ufoFlightState.phase !== 'parked_on_ground' ||
        this.heroTunnelTransit.active;

      stepInserterHeroPickup(this.heroInserterPickup, dt, inserterStillValid, cancelRequested);

      if (this.capytorioEngine) {
        const pose = this.capytorioEngine.heroPlayfulInserterPose;
        pose.active = this.heroInserterPickup.active;
        pose.inserterId = this.heroInserterPickup.inserterId;
        pose.armLocalX = this.heroInserterPickup.armLocalX;
        pose.armLocalY = this.heroInserterPickup.armLocalY;
        pose.armLocalZ = this.heroInserterPickup.armLocalZ;
        pose.jawClamped = this.heroInserterPickup.jawClamped;
      }

      if (this.heroInserterPickup.justGrabbed) {
        AudioService.playCapytorioPickup();
        this.vfxEngine?.emitBurst(
          zone.x + this.heroInserterPickup.heroLocalX,
          0.45,
          zone.z + this.heroInserterPickup.heroLocalZ,
          'turf_dust',
          4
        );
      }

      if (this.heroInserterPickup.justAborted) {
        if (this.heroCapy.userData.head) {
          this.heroCapy.userData.head.rotation.set(0, 0, 0);
        }
        if (this.heroCapy.userData.lodTier >= 2) {
          this.heroCapy.userData.earL.rotation.z = -0.32;
          this.heroCapy.userData.earR.rotation.z = 0.32;
        }
        this.isJumping = false;
        this.popHeroSafelyToCapytorioSurface(
          this.heroInserterPickup.heroLocalX,
          this.heroInserterPickup.heroLocalZ
        );
        inserterPickupHandledMovement = true;
      } else if (this.heroInserterPickup.justDropped) {
        if (this.heroCapy.userData.head) {
          this.heroCapy.userData.head.rotation.set(0, 0, 0);
        }
        if (this.heroCapy.userData.lodTier >= 2) {
          this.heroCapy.userData.earL.rotation.z = -0.32;
          this.heroCapy.userData.earR.rotation.z = 0.32;
        }
        this.heroLocalPos.set(
          this.heroInserterPickup.dropWorldX,
          0,
          this.heroInserterPickup.dropWorldZ
        );
        this.heroVelocity.set(0, 0, 0);
        this.isGrounded = true;
        this.isJumping = false;
        this.heroCapy.visible = true;
        this.heroPipeHopTimer = 0.001;
        this.heroPipeHopDuration = 0.18;
        this.heroLastHandledInserterId = this.heroInserterPickup.inserterId;
        this.heroLastHandledDropX = this.heroInserterPickup.dropWorldX;
        this.heroLastHandledDropZ = this.heroInserterPickup.dropWorldZ;
        this.heroInserterIdleTimer = 0;
        AudioService.playFootstep('turf');
        this.vfxEngine?.emitBurst(
          zone.x + this.heroLocalPos.x,
          0.22,
          zone.z + this.heroLocalPos.z,
          'turf_dust',
          5
        );
        inserterPickupHandledMovement = true;
      } else if (this.heroInserterPickup.holdingHero) {
        this.heroLocalPos.set(
          this.heroInserterPickup.heroLocalX,
          0,
          this.heroInserterPickup.heroLocalZ
        );
        this.heroVelocity.set(0, 0, 0);
        this.isGrounded = false;
        this.isJumping = false;
        this.heroCapy.visible = true;
        this.heroYaw = this.heroInserterPickup.heroYaw;
        this.heroCapy.rotation.y = this.heroYaw;
        this.animateCapyLegs(this.heroCapy, dt, 15, 1, 0, false, true);
        inserterPickupHandledMovement = true;
      }
    } else if (this.capytorioEngine?.heroPlayfulInserterPose.active) {
      this.capytorioEngine.heroPlayfulInserterPose.active = false;
      this.capytorioEngine.heroPlayfulInserterPose.inserterId = -1;
    }

    if (this.heroTunnelTransit.active) {
      const exitM = this.capytorioEngine?.getMachineAt(
        this.heroTunnelTransit.exitGx,
        this.heroTunnelTransit.exitGz
      );
      const exitStillValid = Boolean(
        this.capytorioEngine &&
          this.ufoFlightState.phase === 'parked_on_ground' &&
          !tutorialActive &&
          exitM &&
          exitM.id === this.heroTunnelTransit.exitId &&
          exitM.type === 'tunnel' &&
          exitM.dir === this.heroTunnelTransit.dir
      );
      const forceEject =
        this.isJumping || tutorialActive || this.ufoFlightState.phase !== 'parked_on_ground';
      this.isJumping = false;

      stepUndergroundBeltTransit(this.heroTunnelTransit, dt, exitStillValid, forceEject);

      const tDir = this.heroTunnelTransit.dir;
      const tDx = tDir === 1 ? 1 : tDir === 3 ? -1 : 0;
      const tDz = tDir === 2 ? 1 : tDir === 0 ? -1 : 0;
      this.heroYaw = Math.atan2(tDx, tDz);
      this.heroCapy.rotation.y = this.heroYaw;

      if (this.heroTunnelTransit.justAborted) {
        this.popHeroSafelyToCapytorioSurface(
          this.heroTunnelTransit.localX,
          this.heroTunnelTransit.localZ
        );
      } else if (this.heroTunnelTransit.justExited) {
        this.heroLocalPos.set(this.heroTunnelTransit.localX, 0, this.heroTunnelTransit.localZ);
        this.heroVelocity.set(0, 0, 0);
        this.heroCapy.visible = true;
        this.heroTunnelDustTimer = 0;
        this.heroPipeHopTimer = 0.001;
        this.heroPipeHopDuration = 0.24;
        this.heroTunnelWarpCooldown = 0.45;
        this.heroLastTunnelExitId = this.heroTunnelTransit.exitId;
        AudioService.playJump();
        this.vfxEngine?.emitBurst(
          zone.x + this.heroLocalPos.x,
          0.25,
          zone.z + this.heroLocalPos.z,
          'turf_dust',
          5
        );
      } else {
        this.heroLocalPos.set(this.heroTunnelTransit.localX, 0, this.heroTunnelTransit.localZ);
        this.heroVelocity.set(0, 0, 0);
        this.isGrounded = true;
        this.heroCapy.visible = !this.heroTunnelTransit.hiddenUnderground;
        if (this.heroTunnelTransit.hiddenUnderground) {
          this.heroTunnelDustTimer += dt;
          if (this.heroTunnelDustTimer >= 0.18) {
            this.heroTunnelDustTimer -= 0.18;
            this.vfxEngine?.emitBurst(
              zone.x + this.heroLocalPos.x,
              0.12,
              zone.z + this.heroLocalPos.z,
              'turf_dust',
              2
            );
          }
        }
      }
    } else if (!inserterPickupHandledMovement) {
      if (this.ufoFlightState.phase === 'parked_on_ground' && !this.heroCapy.visible) {
        this.heroCapy.visible = true;
      }

      const invDt = 1 / Math.max(0.001, dt);
      const heroWalkVx = (this.heroLocalPos.x - prevLx) * invDt;
      const heroWalkVz = (this.heroLocalPos.z - prevLz) * invDt;
      if (this.capytorioEngine) {
        this.capytorioEngine.getBeltMomentumAtLocalPos(
          prevLx,
          prevLz,
          _beltVelScratch,
          heroWalkVx,
          heroWalkVz
        );
      }

      const hasWings = this.stats.activeMutations.includes('wings');
      const jumpBoost =
        (hasWings ? 1.18 : 1.0) *
        (this.proceduralConfig.player.jumpImpulseMultiplier ?? 1.0);
      const dashVx = this.heroDashActiveTimer > 0 ? this.heroDashDirX * 14.5 : 0;
      const dashVz = this.heroDashActiveTimer > 0 ? this.heroDashDirZ * 14.5 : 0;
      const canJumpCap = this.coyoteGroundedTimer > 0 || this.isGrounded;
      const jumpImpCap = this.isJumping && canJumpCap ? 9.8 * jumpBoost : 0;
      if (jumpImpCap > 0) this.coyoteGroundedTimer = 0;

      const phys = this.physicsBridge.stepContiguousCharacterAndWorld(
        {
          wx: zone.x + prevLx,
          wy: this.heroLocalPos.y,
          wz: zone.z + prevLz,
          vx: 0,
          vy: this.heroVelocity.y,
          vz: 0,
          desiredMoveVx: heroWalkVx + dashVx + _beltVelScratch[0],
          desiredMoveVz: heroWalkVz + dashVz + _beltVelScratch[1],
          radius: 0.68,
          halfHeight: 0.25,
          jumpImpulseY: jumpImpCap,
          gravityScale: this.proceduralConfig.player.gravityScale ?? 1.0,
          dt,
        },
        0,
        this.hammerWorldScratch
      );

      this.isJumping = false;
      this.isGrounded = phys.grounded;
      this.isSwimmingInPool = phys.inFluid;
      this.coyoteGroundedTimer =
        phys.grounded || phys.inFluid ? 0.14 : Math.max(0, this.coyoteGroundedTimer - dt);
      this.heroLocalPos.set(phys.wx - zone.x, phys.wy, phys.wz - zone.z);
      this.resolveCapytorioHeroCollisions(zone.x, zone.z, prevLx, prevLz);
      this.heroVelocity.y = phys.vy;
      if (this.isGroundPounding && (phys.grounded || phys.inFluid)) {
        this.handleGroundPoundImpact(
          zone.x + this.heroLocalPos.x,
          this.heroLocalPos.y,
          zone.z + this.heroLocalPos.z,
          phys.inFluid
        );
      }

      // 1. Underground belt tunnel transit: riding onto an entry tunnel glides smoothly underground at exact item speed
      if (
        this.capytorioEngine &&
        !tutorialActive &&
        this.ufoFlightState.phase === 'parked_on_ground' &&
        this.heroTunnelWarpCooldown <= 0 &&
        this.capytorioEngine.findUndergroundBeltHeroExit(
          this.heroLocalPos.x,
          this.heroLocalPos.z,
          this.tunnelExitScratch
        ) &&
        this.tunnelExitScratch.exitId !== this.heroLastTunnelExitId
      ) {
        if (
          beginUndergroundBeltTransit(
            this.heroTunnelTransit,
            this.tunnelExitScratch.entryId,
            this.tunnelExitScratch.exitId,
            this.tunnelExitScratch.entryGx,
            this.tunnelExitScratch.entryGz,
            this.tunnelExitScratch.exitGx,
            this.tunnelExitScratch.exitGz,
            this.tunnelExitScratch.startX,
            this.tunnelExitScratch.startZ,
            this.tunnelExitScratch.x,
            this.tunnelExitScratch.z,
            this.tunnelExitScratch.dir,
            this.tunnelExitScratch.speedMetersPerSec
          )
        ) {
          resetWaterSwimState(this.heroWaterSwimState);
          this.heroPipeHopTimer = 0;
          this.heroTunnelDustTimer = 0;
          this.heroInserterIdleTimer = 0;
          const outDir = this.tunnelExitScratch.dir;
          const outDx = outDir === 1 ? 1 : outDir === 3 ? -1 : 0;
          const outDz = outDir === 2 ? 1 : outDir === 0 ? -1 : 0;
          this.heroYaw = Math.atan2(outDx, outDz);
          this.heroCapy.rotation.y = this.heroYaw;
          this.vfxEngine?.emitBurst(
            zone.x + this.tunnelExitScratch.startX,
            0.22,
            zone.z + this.tunnelExitScratch.startZ,
            'turf_dust',
            4
          );
        }
      }

      // 2. Playful idle inserter Easter egg: idling in front of an idle inserter for ~5s causes it to
      // pick up and relocate the Capybara into an empty adjacent tile for fun.
      if (
        this.heroLastHandledInserterId >= 0 &&
        Math.hypot(
          this.heroLocalPos.x - this.heroLastHandledDropX,
          this.heroLocalPos.z - this.heroLastHandledDropZ
        ) > 0.55
      ) {
        this.heroLastHandledInserterId = -1;
      }

      const frameMoveDist = Math.hypot(
        this.heroLocalPos.x - prevLx,
        this.heroLocalPos.z - prevLz
      );
      const heroStandingIdle =
        Boolean(this.capytorioEngine) &&
        !tutorialActive &&
        this.ufoFlightState.phase === 'parked_on_ground' &&
        !this.heroTunnelTransit.active &&
        !this.heroInserterPickup.active &&
        !this.smartDragFollowActive &&
        this.heroWaterSwimState.phase === 'dry' &&
        this.isGrounded &&
        Math.hypot(this.moveInput.x, this.moveInput.z) <= 0.04 &&
        !this.isGroundPounding &&
        this.heroDashActiveTimer <= 0 &&
        frameMoveDist <= 0.03;

      if (
        heroStandingIdle &&
        this.capytorioEngine &&
        this.capytorioEngine.findIdleInserterForHero(
          this.heroLocalPos.x,
          this.heroLocalPos.z,
          this.heroLastHandledInserterId,
          this.inserterHeroTargetScratch
        )
      ) {
        this.heroInserterIdleTimer += dt;
        if (this.heroInserterIdleTimer >= CAPYTORIO_INSERTER_IDLE_GRAB_DELAY_SEC) {
          const t = this.inserterHeroTargetScratch;
          if (
            beginInserterHeroPickup(
              this.heroInserterPickup,
              t.inserterId,
              t.inserterGx,
              t.inserterGz,
              t.inserterDir,
              t.reachTiles,
              t.inserterOriginX,
              t.inserterOriginZ,
              t.pickupWorldX,
              t.pickupWorldZ,
              this.heroYaw,
              t.dropWorldX,
              t.dropWorldZ,
              t.tierMult
            )
          ) {
            const pose = this.capytorioEngine.heroPlayfulInserterPose;
            pose.active = true;
            pose.inserterId = this.heroInserterPickup.inserterId;
            pose.armLocalX = this.heroInserterPickup.armLocalX;
            pose.armLocalY = this.heroInserterPickup.armLocalY;
            pose.armLocalZ = this.heroInserterPickup.armLocalZ;
            pose.jawClamped = false;
            this.heroInserterIdleTimer = 0;
            AudioService.playCapytorioRotate();
          }
        }
      } else {
        this.heroInserterIdleTimer = 0;
      }
    }

    this.updateWorldHeroAndCamera(dt, 11.5, 15.5);

    if (this.heroTunnelTransit.active) {
      this.heroCapy.position.y += this.heroTunnelTransit.offsetY;
      this.heroCapy.rotation.x = this.heroTunnelTransit.pitchRad;
      this.heroCapy.rotation.z = 0;
    } else if (this.heroInserterPickup.holdingHero) {
      this.heroCapy.position.y += this.heroInserterPickup.heroOffsetY;
      this.heroCapy.rotation.x = this.heroInserterPickup.heroPitchRad;
      this.heroCapy.rotation.z = this.heroInserterPickup.heroRollRad;
      if (this.heroCapy.userData.head) {
        this.heroCapy.userData.head.rotation.x = this.heroInserterPickup.heroHeadPitchRad;
      }
      if (this.heroCapy.userData.lodTier >= 2) {
        this.heroCapy.userData.earL.rotation.z = -0.32 + this.heroInserterPickup.heroEarFlapRad;
        this.heroCapy.userData.earR.rotation.z = 0.32 - this.heroInserterPickup.heroEarFlapRad;
      }
    } else if (this.capytorioEngine) {
      const heroWx = zone.x + this.heroLocalPos.x;
      const heroWz = zone.z + this.heroLocalPos.z;
      const heroGx = worldToCapytorioGridX(heroWx);
      const heroGz = worldToCapytorioGridZ(heroWz);
      const movedSq =
        (this.heroLocalPos.x - prevLx) * (this.heroLocalPos.x - prevLx) +
        (this.heroLocalPos.z - prevLz) * (this.heroLocalPos.z - prevLz);

      const tileMachine = this.capytorioEngine.getMachineAt(heroGx, heroGz);
      if (tileMachine && isCapytorioJumpablePipeVariant(tileMachine.variantItemId)) {
        const pipeKey = `${tileMachine.gx},${tileMachine.gz}`;
        if (movedSq > 0.0004 && (pipeKey !== this.heroLastPipeTileKey || this.heroPipeHopTimer <= 0)) {
          this.heroPipeHopTimer = 0.001;
          this.heroPipeHopDuration = 0.34;
          this.heroLastPipeTileKey = pipeKey;
          AudioService.playJump();
        }
      } else {
        this.heroLastPipeTileKey = '';
      }

      let hopY = 0;
      let hopPitch = 0;
      if (this.heroPipeHopTimer > 0) {
        this.heroPipeHopTimer += dt;
        const progress01 = this.heroPipeHopTimer / this.heroPipeHopDuration;
        if (progress01 >= 1) {
          this.heroPipeHopTimer = 0;
        } else {
          evaluatePipeVaultHop(progress01, this.pipeVaultScratch);
          hopY = this.pipeVaultScratch.heightY;
          hopPitch = this.pipeVaultScratch.pitchRad;
        }
      }

      // Scan immediate 3x3 tiles for nearest weavable electric power pole
      let nearestPoleDistSq = Infinity;
      let nearestPoleWx = 0;
      let nearestPoleWz = 0;
      for (let pdx = -1; pdx <= 1; pdx++) {
        for (let pdz = -1; pdz <= 1; pdz++) {
          const pm = this.capytorioEngine.getMachineAt(heroGx + pdx, heroGz + pdz);
          if (!pm || !isCapytorioWeavablePoleVariant(pm.variantItemId)) continue;
          const pWx = capytorioGridToWorldX(pm.gx);
          const pWz = capytorioGridToWorldZ(pm.gz);
          const dSq = (heroWx - pWx) * (heroWx - pWx) + (heroWz - pWz) * (heroWz - pWz);
          if (dSq < nearestPoleDistSq) {
            nearestPoleDistSq = dSq;
            nearestPoleWx = pWx;
            nearestPoleWz = pWz;
          }
        }
      }

      let targetWeaveX = 0;
      let targetWeaveZ = 0;
      let targetWeaveRoll = 0;
      if (
        nearestPoleDistSq < 1.35 * 1.35 &&
        computePoleWeavePose(
          heroWx,
          heroWz,
          nearestPoleWx,
          nearestPoleWz,
          this.heroYaw,
          this.poleWeaveScratch
        )
      ) {
        targetWeaveX = this.poleWeaveScratch.offsetX;
        targetWeaveZ = this.poleWeaveScratch.offsetZ;
        targetWeaveRoll = this.poleWeaveScratch.rollRad;
      }

      const weaveBlend = 1 - Math.exp(-18 * dt);
      this.heroPoleWeaveOffsetX += (targetWeaveX - this.heroPoleWeaveOffsetX) * weaveBlend;
      this.heroPoleWeaveOffsetZ += (targetWeaveZ - this.heroPoleWeaveOffsetZ) * weaveBlend;
      this.heroPoleWeaveRoll += (targetWeaveRoll - this.heroPoleWeaveRoll) * weaveBlend;

      this.heroCapy.position.x += this.heroPoleWeaveOffsetX;
      this.heroCapy.position.y += hopY;
      this.heroCapy.position.z += this.heroPoleWeaveOffsetZ;
      this.heroCapy.rotation.x = hopPitch;
      this.heroCapy.rotation.z = this.heroPoleWeaveRoll;

      if (this.ufoFlightState.phase !== 'parked_on_ground') {
        if (this.heroWaterSwimState.phase !== 'dry') {
          resetWaterSwimState(this.heroWaterSwimState);
          if (this.heroCapy.userData.head) {
            this.heroCapy.userData.head.rotation.set(0, 0, 0);
          }
          this.heroCapy.scale.setScalar(1.0);
        }
      } else {
        const heroInWater = this.capytorioEngine.isTileWater(heroGx, heroGz);
        this.applyHeroWaterSwimEffects(
          heroInWater,
          movedSq > 0.0004,
          dt,
          heroWx,
          heroWz,
          -0.2,
          -0.2 - this.heroLocalPos.y,
          1.0,
          1.0,
          1.0,
          1.0,
          true
        );
        if (
          this.heroInserterPickup.active &&
          this.heroInserterPickup.phase === 'reaching' &&
          this.heroCapy.userData.head
        ) {
          this.heroCapy.userData.head.rotation.x = this.heroInserterPickup.heroHeadPitchRad;
        }
      }
    } else {
      this.heroCapy.rotation.x = 0;
      this.heroCapy.rotation.z = 0;
    }

    if (!this.capytorioEngine) return;

    // Keep paste blueprint ghost traveling smoothly with the player as they walk/pan
    const heroMoveDx = this.heroLocalPos.x - prevLx;
    const heroMoveDz = this.heroLocalPos.z - prevLz;
    const heroMoved = heroMoveDx * heroMoveDx + heroMoveDz * heroMoveDz > 0.0001;
    if (this.capytorioEngine.clipboardToolState === 'paste' && heroMoved) {
      const heroGx = worldToCapytorioGridX(zone.x + this.heroLocalPos.x);
      const heroGz = worldToCapytorioGridZ(zone.z + this.heroLocalPos.z);
      let ptrGx: number | null = null;
      let ptrGz: number | null = null;
      if (this.hasCapytorioPointerNdc) {
        _capyPointerNdc.set(this.lastCapytorioPointerNdcX, this.lastCapytorioPointerNdcY);
        _raycaster.setFromCamera(_capyPointerNdc, this.camera);
        if (_raycaster.ray.intersectPlane(_capyGroundPlane, _capyGroundHit)) {
          ptrGx = worldToCapytorioGridX(_capyGroundHit.x);
          ptrGz = worldToCapytorioGridZ(_capyGroundHit.z);
        }
      }
      this.capytorioEngine.syncPasteGhostForHeroMovement(heroGx, heroGz, ptrGx, ptrGz);
    }

    if (
      this.capytorioInspectDragActive &&
      this.hasCapytorioPointerNdc &&
      this.capytorioEngine.clipboardToolState === 'off' &&
      heroMoved
    ) {
      this.updateCapytorioHoverFromNdc(
        this.lastCapytorioPointerNdcX,
        this.lastCapytorioPointerNdcY
      );
    }

    // Continuously advance smart pipe/belt/pole drag as the Capybara & parallel camera anchor keep up
    const smartDragCamDx = this.smartDragCamAnchorX - prevSmartDragCamX;
    const smartDragCamDz = this.smartDragCamAnchorZ - prevSmartDragCamZ;
    const smartDragCamMoved =
      smartDragCamDx * smartDragCamDx + smartDragCamDz * smartDragCamDz > 0.0001;
    if (
      this.smartDragFollowActive &&
      (heroMoved || smartDragCamMoved) &&
      (this.activeSmartPipeDragSession !== null ||
        this.activeSmartBeltDragSession !== null ||
        this.activeSmartUndergroundBeltDragSession !== null ||
        this.activeSmartPoleDragSession !== null)
    ) {
      this.stepCapytorioSmartBeltDrag(
        this.smartDragPointerNdcX,
        this.smartDragPointerNdcY
      );
    }

    // Friendly auto-pickup from adjacent chests & ground loot
    // (paused while autopilot is running; chest auto-collection can be turned OFF in Capytorio Settings for Factorio manual pickup)
    if (!this.capytorioStarterTutorial?.isRunning()) {
      const pickedUp = this.capytorioEngine.collectFromNearbyChestsAndOutputs(
        this.heroLocalPos.x,
        this.heroLocalPos.z,
        3.8,
        this.settings.capytorioAutoCollectChests !== false
      );
      if (pickedUp > 0) {
        AudioService.playCapytorioPickup();
        this.capytorioAutoSaveDirty = true;
        ProgressionService.markLocalStateDirty();
      }
    }

    const activeTutorialSimSpeed = this.capytorioStarterTutorial?.isRunning()
      ? this.capytorioStarterTutorial.getSpeed()
      : 1;
    this.capytorioEngine.solarOutput01 = this.worldEnv?.getSolarOutput01() ?? 1.0;
    this.capytorioEngine.ufoDockedOnLandingPad =
      this.ufoFlightState.phase === 'parked_on_ground' &&
      this.ufoFlightState.site.id === 'capytorio' &&
      Math.hypot(
        this.ufoFlightState.site.padX - CAPYTORIO_WORLD_ORIGIN_X,
        this.ufoFlightState.site.padZ - CAPYTORIO_WORLD_ORIGIN_Z
      ) <= 4.5;
    this.capytorioEngine.step(dt * activeTutorialSimSpeed, this.capytorioStepCallbacks);
    this.noteCapytorioSimulationStepped(dt);
    const activeAltitudeRadius =
      this.getCapytorioCameraMode() === 'oblique'
        ? evaluateCapytorioAltitudePose(this.capytorioObliqueZoomDist).altitudeRadius
        : 26;
    const capyElapsedSec = this.worldEnv?.elapsedSeconds ?? performance.now() * 0.001;
    const capyRenderer = this.ensureCapytorioRenderer();
    capyRenderer?.sync(
      this.capytorioEngine,
      zone.x + this.heroLocalPos.x,
      zone.z + this.heroLocalPos.z,
      dt,
      capyElapsedSec,
      true,
      activeAltitudeRadius,
      this.camera.quaternion
    );
    const tutorialBeacon = this.capytorioStarterTutorial?.getTargetBeacon() ?? null;
    capyRenderer?.setAutopilotTargetBeacon(
      tutorialBeacon ? tutorialBeacon.gx : null,
      tutorialBeacon ? tutorialBeacon.gz : null,
      tutorialBeacon ? tutorialBeacon.kind : 'build',
      capyElapsedSec
    );

    this.capytorioUiAccum += dt;
    if (this.capytorioUiAccum >= 0.1) {
      this.capytorioUiAccum = 0;
      this.emitCapytorioSnapshot();
      AudioService.updateCapytorioAmbient(
        this.capytorioEngine.machines.size,
        this.capytorioEngine.powerEfficiency,
        this.currentMode === 'capytorio' && !this.seamlessZoomActive && activeAltitudeRadius <= 120
      );
    }

    if (this.capytorioAutoSaveDirty) {
      this.capytorioAutoSaveTimer += dt;
      if (this.capytorioAutoSaveTimer >= 1.5) {
        this.capytorioAutoSaveTimer = 0;
        this.scheduleIdleCapytorioAutosave();
      }
    } else if (this.capytorioSimDirty && this.capytorioSimSaveTimer >= 10.0) {
      this.capytorioSimSaveTimer = 0;
      this.scheduleIdleCapytorioAutosave();
    }
  }

  /**
   * Zero-allocation sub-stepped 3-pass collision resolver preventing the player capybara from
   * clipping through solid Capytorio factory buildings and the parked UFO hull while allowing
   * smooth squeezing through sideways and diagonal gaps between adjacent buildings.
   */
  private resolveCapytorioHeroCollisions(
    originX: number,
    originZ: number,
    prevLocalX: number = this.heroLocalPos.x,
    prevLocalZ: number = this.heroLocalPos.z
  ): void {
    const targetWx = originX + this.heroLocalPos.x;
    const targetWz = originZ + this.heroLocalPos.z;
    const startWx = originX + prevLocalX;
    const startWz = originZ + prevLocalZ;
    const moveDx = targetWx - startWx;
    const moveDz = targetWz - startWz;
    const moveDist = Math.hypot(moveDx, moveDz);
    const substeps = moveDist > 0.35 ? Math.min(6, Math.ceil(moveDist / 0.35)) : 1;
    const stepDx = moveDx / substeps;
    const stepDz = moveDz / substeps;
    let wx = substeps > 1 ? startWx : targetWx;
    let wz = substeps > 1 ? startWz : targetWz;

    const engine = this.capytorioEngine;
    const ufoParkedHere =
      this.ufoFlightState.phase === 'parked_on_ground' &&
      this.ufoFlightState.site.id === 'capytorio';
    const site = this.ufoFlightState.site;

    for (let sub = 0; sub < substeps; sub++) {
      if (substeps > 1) {
        wx += stepDx;
        wz += stepDz;
      }

      for (let pass = 0; pass < 3; pass++) {
        if (engine) {
          const heroGx = worldToCapytorioGridX(wx);
          const heroGz = worldToCapytorioGridZ(wz);
          this.nearbySolidMachinesScratch.length = 0;

          for (let dx = -3; dx <= 3; dx++) {
            for (let dz = -3; dz <= 3; dz++) {
              const m = engine.getMachineAt(heroGx + dx, heroGz + dz);
              if (!m || !isCapytorioMachineSolid(m.type, m.variantItemId)) continue;
              let seen = false;
              for (let k = 0; k < this.nearbySolidMachinesScratch.length; k++) {
                if (this.nearbySolidMachinesScratch[k] === m) {
                  seen = true;
                  break;
                }
              }
              if (seen) continue;
              this.nearbySolidMachinesScratch.push(m);

              const fp = engine.getMachineFootprint(m);
              computeCapytorioMachineWorldAabb(
                originX,
                originZ,
                m.gx,
                m.gz,
                fp.width,
                fp.height,
                this.buildingAabbScratch
              );
              if (
                resolveCircleRoundedAabbPush(
                  wx,
                  wz,
                  HERO_BUILDING_SQUEEZE_RADIUS,
                  this.buildingAabbScratch.minX,
                  this.buildingAabbScratch.minZ,
                  this.buildingAabbScratch.maxX,
                  this.buildingAabbScratch.maxZ,
                  CAPYTORIO_BUILDING_CORNER_RADIUS,
                  this.collisionPushScratch
                )
              ) {
                wx = this.collisionPushScratch.x;
                wz = this.collisionPushScratch.z;
              }
            }
          }
        }

        if (ufoParkedHere) {
          if (
            resolveCircleCirclePush(
              wx,
              wz,
              HERO_COLLISION_RADIUS,
              site.padX,
              site.padZ,
              UFO_HULL_COLLISION_RADIUS,
              this.collisionPushScratch
            )
          ) {
            wx = this.collisionPushScratch.x;
            wz = this.collisionPushScratch.z;
          }
        }
      }
    }

    this.heroLocalPos.x = wx - originX;
    this.heroLocalPos.z = wz - originZ;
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
    const phys = this.physicsBridge.stepContiguousCharacterAndWorld(
      {
        wx: zone.x + prevLx,
        wy: this.heroLocalPos.y,
        wz: zone.z + prevLz,
        vx: 0,
        vy: this.heroVelocity.y,
        vz: 0,
        desiredMoveVx: (this.heroLocalPos.x - prevLx) / Math.max(0.001, dt) + runnerDashVx,
        desiredMoveVz: (this.heroLocalPos.z - prevLz) / Math.max(0.001, dt) + runnerDashVz,
        radius: 0.68,
        halfHeight: 0.25,
        jumpImpulseY: jumpImpRunner,
        gravityScale: this.proceduralConfig.player.gravityScale ?? 1.0,
        dt,
      },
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

    if (onBoostTrack) {
      const distScale = this.settings.cameraDistance || 1.0;
      const camX = this.settings.cameraFollowBehind ? wx : zone.x + this.heroLocalPos.x * 0.45;
      this.camera.position.set(camX, 5.4 * distScale, wz + 9.8 * distScale);
      this.camera.lookAt(camX, 1.2, wz - 14);
    } else {
      this.updateWorldHeroAndCamera(dt, 6.2, 10.2);
    }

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
        if (gate.type === 'multiply') {
          this.runnerCapyCount = Math.min(999, this.runnerCapyCount * gate.value);
          AudioService.playPrestigeFanfare();
        } else if (gate.type === 'add') {
          this.runnerCapyCount = Math.min(999, this.runnerCapyCount + gate.value);
          AudioService.playCoin();
        } else {
          const rawPenalty =
            gate.value *
            (hasShell ? 0.5 : 1.0) *
            rCfg.negativeGatePenaltyScale;
          const penalty = Math.max(1, Math.round(rawPenalty));
          this.runnerCapyCount = Math.max(1, this.runnerCapyCount - penalty);
          AudioService.playSplash();
        }
        this.syncRunnerHerdVisuals();

        this.awardProgress(
          gate.type === 'multiply' ? 1 : 0,
          'runner',
          this.runnerCapyCount * 10 + Math.round(this.runnerDistance)
        );
        if (gate.type === 'add' || gate.type === 'multiply') {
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
    const maxMult = Math.max(2, Math.min(6, Math.round(this.proceduralConfig.districts.runner.maxGateMultiplier)));
    for (let i = 0; i < this.runnerGates.length; i++) {
      const g = this.runnerGates[i];
      const pairIdx = Math.floor(i / 2);
      const isLeft = i % 2 === 0;
      const roll = this.proceduralPrng();
      let type: 'add' | 'multiply' | 'sub' = 'add';
      let value = 2 + Math.floor(this.proceduralPrng() * 5);
      let label = `+${value}`;
      let sub = 'ADD CAPYS';
      let bg = '#1e3a8a';
      let accent = '#60a5fa';

      if (roll > 0.72) {
        type = 'multiply';
        value = 2 + (Math.floor(this.proceduralPrng() * Math.max(1, maxMult - 1)));
        label = `×${value}`;
        sub = 'MULTIPLY HERD';
        bg = '#065f46';
        accent = '#34d399';
      } else if (!isLeft && roll < 0.34 && pairIdx > 0) {
        type = 'sub';
        value = 2 + Math.floor(this.proceduralPrng() * 4);
        label = `-${value}`;
        sub = 'AVOID LOSS';
        bg = '#7f1d1d';
        accent = '#f87171';
      }

      g.type = type;
      g.value = value;
      g.triggered = false;
      g.mesh.visible = true;
      g.panelMat.map = this.getCachedRunnerBannerTexture(label, sub, bg, accent);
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

    const phys = this.physicsBridge.stepContiguousCharacterAndWorld(
      {
        wx: zone.x + prevLx,
        wy: this.heroLocalPos.y,
        wz: zone.z + prevLz,
        vx: this.heroVelocity.x,
        vy: this.heroVelocity.y,
        vz: this.heroVelocity.z,
        desiredMoveVx: (this.heroLocalPos.x - prevLx) / Math.max(0.001, dt) - this.heroVelocity.x,
        desiredMoveVz: (this.heroLocalPos.z - prevLz) / Math.max(0.001, dt) - this.heroVelocity.z,
        radius: 0.68,
        halfHeight: 0.25,
        jumpImpulseY,
        gravityScale: this.proceduralConfig.player.gravityScale ?? 1.0,
        dt,
      },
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
    if (this.heroLocalPos.z <= -57 && Math.abs(this.heroLocalPos.x) <= 4.5) {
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
      const crownDna = Math.max(
        1,
        Math.round(this.proceduralConfig.districts.fallguys.crownCoinReward / 4)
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

    if (this.continuousZoomHoldDir !== 0 && !this.autoLandAtForestPending) {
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
      const nextLog = prevLogVal + this.cruiseVelocityLogPerSec * dt;

      if (this.continuousZoomHoldDir === 1 && this.cruiseVelocityLogPerSec < -0.02) {
        if (
          this.surfaceCameraOrbitReturnMode === 'capytorio_walk' &&
          nextLog < CAPYTORIO_ORBIT_HANDOFF_LOG_METERS
        ) {
          this.enterCapytorioWalkFromOrbit(nextLog);
          return;
        }
        if (
          this.surfaceCameraOrbitReturnMode === 'forest_walk' &&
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
          const curHemisphere = resolvePlanetHemisphereFromOrbitYaw(this.cosmicOrbitYaw);
          if (curHemisphere === 'forest') {
            if (nextLog <= CAPYBARA_FOREST_LOG_METERS + 0.04) {
              this.continuousZoomHoldDir = 0;
              this.continuousZoomHoldElapsedSec = 0;
              this.engageForestLanding({ rapidFromUniverse: true });
              return;
            }
          } else {
            this.enterAirFlightFromOrbit(nextLog, this.cruiseVelocityLogPerSec);
            return;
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
      // Smooth continuous descent deceleration from universe/orbit -> clouds -> surface -> pad approach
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
        const nextLog = prevLogVal + activeVelocity * dt;
        if (
          this.launchedFromSurfaceOrbit &&
          !this.autoLandAtForestPending &&
          activeVelocity < -0.02 &&
          nextLog < CAPYTORIO_ORBIT_HANDOFF_LOG_METERS
        ) {
          if (this.surfaceCameraOrbitReturnMode === 'capytorio_walk') {
            this.enterCapytorioWalkFromOrbit(nextLog);
            return;
          }
          if (this.surfaceCameraOrbitReturnMode === 'forest_walk') {
            if (nextLog <= CAPYBARA_FOREST_LOG_METERS + 0.04) {
              this.enterForestWalkFromOrbit();
              return;
            }
          } else {
            const curHemisphere = resolvePlanetHemisphereFromOrbitYaw(this.cosmicOrbitYaw);
            if (curHemisphere === 'forest') {
              this.engageForestLanding({ rapidFromUniverse: false });
            } else {
              this.enterAirFlightFromOrbit(nextLog, activeVelocity);
            }
            return;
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
        const nextLog = stepSteadyLogScaleTowardTarget(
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
          if (this.surfaceCameraOrbitReturnMode === 'capytorio_walk') {
            this.enterCapytorioWalkFromOrbit(nextLog);
            return;
          }
          if (this.surfaceCameraOrbitReturnMode === 'forest_walk') {
            if (nextLog <= CAPYBARA_FOREST_LOG_METERS + 0.04) {
              this.enterForestWalkFromOrbit();
              return;
            }
          } else {
            const curHemisphere = resolvePlanetHemisphereFromOrbitYaw(this.cosmicOrbitYaw);
            if (curHemisphere === 'forest') {
              this.engageForestLanding({ rapidFromUniverse: false });
            } else {
              const glideVel = (nextLog - prevLogVal) / Math.max(0.004, dt);
              this.enterAirFlightFromOrbit(nextLog, glideVel);
            }
            return;
          }
        }
        this.currentLogScaleMeters = nextLog;
      }
    }

    const logVal = this.currentLogScaleMeters;
    if (logVal <= 10.5 && this.isCapytorioOrbitalFlightActive()) {
      this.syncCapytorioOrbitalPyramidToGlobe(this.heroLocalPos.x, this.heroLocalPos.z);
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
    }

    // Build Capytorio surface only for Capytorio orbital flight — never builds Forest districts or downloads physics worker
    if (isCapytorioSurfaceFlight) {
      this.ensureSurfaceReadyForMode('capytorio', 'playing');
    }

    const orbBlend = computeOrbitalSurfaceBlend(logVal, this.isSoftwareGl);
    const CAPYTORIO_ORBITAL_SURFACE_MAX_LOG = UFO_CAPYTORIO_ORBITAL_SURFACE_MAX_LOG;
    const activeOrbitalHemisphere: PlanetHemisphereId = this.getCurrentPlanetHemisphere();
    const isForestOrbitalLanding =
      this.autoLandAtForestPending && this.autoLandTargetMode === 'sanctuary';
    const showCapytorioSurface =
      isCapytorioSurfaceFlight &&
      !isForestOrbitalLanding &&
      activeOrbitalHemisphere === 'capytorio' &&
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
    this.seamlessUniverse.forestGroveGroup.visible = showForestLandingSurface;
    this.seamlessUniverse.forestGroveGroup.matrixWorldAutoUpdate = showForestLandingSurface;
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
      if (!showPlayableSurface) {
        this.vfxEngine.godRayGroup.visible = false;
      }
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

    const useInertialPlanetaryPilot =
      isPlanetaryOrbitUfo &&
      logVal >= 4.7 &&
      logVal <= 8.15 &&
      this.orbitalHemisphereSlewTargetYaw === null;
    const maxOrbitPitchCap =
      isCapytorioSurfaceFlight && (this.orbitalAscentFromSurfaceActive || logVal < 5.65)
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

    // Smooth gravity-turn pitchover during orbital ascent & tranquil horizon stabilization in orbit.
    // While orbiting freely in planetary orbit (`launchedFromSurfaceOrbit && !autoLandAtForestPending && logVal >= 5.15`),
    // never pull yaw back to Capytorio so the UFO glides naturally around the full 360° globe.
    const freePlanetaryOrbitActive =
      this.launchedFromSurfaceOrbit && !this.autoLandAtForestPending && logVal >= 5.15;
    if (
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
        // Natural gravity-turn pitch curve sweeps smoothly from overhead factory view -> curved horizon LEO -> serene HEO
        const comfortPitchTarget = isCapytorioSurfaceFlight
          ? this.orbitalNavState.gravityTurnPitchTarget
          : THREE.MathUtils.lerp(spacePitchTarget, 0.34, terrestrialComfortWeight);
        this.cosmicOrbitPitch = THREE.MathUtils.damp(
          this.cosmicOrbitPitch,
          Math.max(horizonMinPitch, comfortPitchTarget),
          this.orbitalAscentFromSurfaceActive ? 2.4 : isCapytorioSurfaceFlight ? 2.1 : 2.2,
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
        const targetGuideYaw = isForestOrbitalLanding
          ? PLANET_HEMISPHERE_YAW_FOREST
          : isCapytorioSurfaceFlight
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
      isCapytorioSurfaceFlight && updatedHemisphere === 'capytorio';
    if (suppressWoodlandForCapytorio && logVal <= 8.6) {
      this.syncCapytorioOrbitalPyramidToGlobe(_seamlessFocalPos.x, _seamlessFocalPos.z);
    }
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
      updatedHemisphere
    );
    AudioService.updateCosmicAmbient(logVal, this.seamlessZoomActive && !showPlayableSurface);
    this.seamlessUniverse.rootGroup.scale.setScalar(camRadius / canonicalRadius);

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

    const spiralPitchMod =
      this.flightTrajectory === 'spiral' && !isCapytorioSurfaceFlight
        ? Math.sin(spiralAngle) * 0.085 * approachDamping
        : 0;
    const spiralRadiusScale =
      this.flightTrajectory === 'spiral' && !isCapytorioSurfaceFlight
        ? 1.0 + Math.sin(spiralAngle * 2.0) * 0.07 * approachDamping
        : 1.0;
    // Smoothly align camera overhead as the UFO descends toward the active hemisphere's atmospheric handoff
    // so crossing into `air_flight` at 234 km has zero camera pitch or yaw snap.
    if (
      isCapytorioSurfaceFlight &&
      updatedHemisphere === 'capytorio' &&
      logVal < 6.05 &&
      logVal < prevLogVal
    ) {
      const alignT = smoothstep01(6.05, CAPYTORIO_ORBIT_HANDOFF_LOG_METERS, logVal);
      const alignBlend = Math.min(1, dt * (2.2 + alignT * 5.2));
      this.cosmicOrbitPitch = THREE.MathUtils.lerp(this.cosmicOrbitPitch, 1.54, alignBlend);
      const yawDiff = ((0 - this.cosmicOrbitYaw + Math.PI) % (Math.PI * 2)) - Math.PI;
      const shortestYaw = yawDiff < -Math.PI ? yawDiff + Math.PI * 2 : yawDiff;
      this.cosmicOrbitYaw += shortestYaw * alignBlend;
    }

    const effectiveOrbitPitch = THREE.MathUtils.clamp(
      this.cosmicOrbitPitch + spiralPitchMod,
      horizonMinPitch,
      isCapytorioSurfaceFlight ? 1.54 : 1.22
    );
    const effectiveCamRadius = camRadius * spiralRadiusScale;

    _camTarget.set(
      _seamlessFocalPos.x +
        Math.sin(this.cosmicOrbitYaw) * Math.cos(effectiveOrbitPitch) * effectiveCamRadius,
      _seamlessFocalPos.y + Math.sin(effectiveOrbitPitch) * effectiveCamRadius,
      _seamlessFocalPos.z +
        Math.cos(this.cosmicOrbitYaw) * Math.cos(effectiveOrbitPitch) * effectiveCamRadius
    );
    this.camera.position.copy(_camTarget);
    this.camera.lookAt(_seamlessFocalPos);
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

        if (vt.worldSpaceBlend > 0.001) {
          _vesselEuler.set(0, this.cosmicOrbitYaw, 0);
          _vesselUprightQuat.setFromEuler(_vesselEuler);
          this.chronoVessel.root.quaternion
            .copy(this.camera.quaternion)
            .slerp(_vesselUprightQuat, vt.worldSpaceBlend);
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
    if (this.seamlessTelemetryAccum >= 0.08) {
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
      this.thumbCtx.drawImage(srcCanvas, sx, sy, sw, sh, 0, 0, dstW, dstH);
      const dataUrl = this.thumbCanvas.toDataURL('image/jpeg', 0.8);
      if (dataUrl && dataUrl.startsWith('data:image/')) {
        this.thumbBandVersion[bandId] = this.thumbStyleEpoch;
        this.callbacks.onZoomThumbnailUpdated(bandId, dataUrl);
      }
    } catch {
      // Ignore tainted-canvas or software fallback read errors cleanly
    }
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

    let markersSnapshot: ProjectedObjectMarker[] = EMPTY_PROJECTED_MARKERS;
    if (effectiveMarkers) {
      const vw = this.cachedViewportWidth || 1280;
      const vh = this.cachedViewportHeight || 800;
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
    };
  }

  public setSeamlessLogScale(nextLogMeters: number, immediate: boolean = false) {
    if (this.disposed) return;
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
      const res = computeMouseLookAngles(
        this.cosmicOrbitYaw,
        this.cosmicOrbitPitch,
        deltaX,
        deltaY,
        sens,
        invertY,
        horizonMinPitch,
        1.18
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

  private syncCapytorioOrbitalPyramidToGlobe(anchorWorldX: number, anchorWorldZ: number): void {
    if (!this.seamlessUniverse || !this.capytorioRenderer) return;
    const layer = this.capytorioRenderer.planetarySurfaceLayer;
    const bakedPlanetMap = layer.getBakedPlanetMap();
    if (bakedPlanetMap && this.lastSyncedNauvisPlanetRev !== bakedPlanetMap.revision) {
      this.lastSyncedNauvisPlanetRev = bakedPlanetMap.revision;
      this.seamlessUniverse.setCapytorioPlanetSurfaceMap(
        bakedPlanetMap.rgba,
        bakedPlanetMap.width,
        bakedPlanetMap.height,
        bakedPlanetMap.avgColorHex,
        bakedPlanetMap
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

  private syncCapytorioHighAltitudePlanetSurface(
    dt: number,
    wx: number,
    wy: number,
    wz: number,
    pose: typeof _capytorioAltPose
  ): void {
    if (!this.seamlessUniverse || this.seamlessZoomActive) return;
    // Keep ground, regional & lower stratosphere zoom (up to 32 km altitude) 100% pure generated
    // Factorio Nauvis clipmap rings + drifting patchy clouds; activate the exact 1:1 curved Nauvis
    // pyramid underneath Ring 5 starting at 32 km so it reaches full opacity cleanly before Ring 5 fades.
    const skyAlpha = 1.0 - smoothstep01(3.85, 4.95, pose.logAlt);
    if (pose.altitudeRadius <= 32_000) {
      if (this.capytorioPlanetFadeActive) {
        this.capytorioPlanetFadeActive = false;
        this.seamlessUniverse.hide();
        if (this.oceanMesh) {
          this.oceanMesh.visible = this.camera.position.x < 680;
        }
      }
      this.setSkyDomeAlpha(skyAlpha);
      if (this.worldEnv) {
        _colorHelper.copy(this.worldEnv.currentHorizonSkyColor);
      } else {
        _colorHelper.setHex(this.activeBiome?.skyHex ?? 0x38bdf8);
      }
      _seamlessSkyColor.setHex(0x0b1a36);
      _colorHelper.lerp(_seamlessSkyColor, 1.0 - skyAlpha);
      if (this.scene.background instanceof THREE.Color) {
        this.scene.background.copy(_colorHelper);
      } else {
        this.scene.background = _colorHelper.clone();
      }
      return;
    }

    this.capytorioPlanetFadeActive = true;
    this.syncCapytorioOrbitalPyramidToGlobe(wx, wz);
    const effectiveGamma = this.isRealityRescalerUnlocked()
      ? (this.settings.realityScaleGamma ?? 1.0)
      : 1.0;
    const paletteMode: AstrophysicsPaletteMode =
      this.settings.astrophysicsPalette ?? 'natural';
    _seamlessFocalPos.set(wx, wy, wz);
    // Pass suppressWoodlandSurfaceLayers = true so Sanctuary's giant pine/ecosystem/glade trees
    // NEVER appear over Capytorio — only atmosphere limb and planetary globe emerge cleanly beneath Ring 4!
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
      true
    );
    this.seamlessUniverse.rootGroup.scale.setScalar(pose.altitudeRadius / 38.0);
    this.seamlessUniverse.forestGroveGroup.visible = false;
    this.seamlessUniverse.forestGroveGroup.matrixWorldAutoUpdate = false;

    this.setSkyDomeAlpha(skyAlpha);
    if (this.worldEnv) {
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
    const isCapytorioOblique =
      this.cosmicStage === 'playing' &&
      this.currentMode === 'capytorio' &&
      this.getCapytorioCameraMode() === 'oblique';
    const allowAirUfoOrbit = this.isUfoAirFlightActive();
    const curDist = isCapytorioOblique
      ? this.capytorioObliqueZoomDist
      : (this.settings.cameraDistance ?? 1.0);
    const step = isCapytorioOblique
      ? computeCapytorioZoomStep(curDist, delta, true)
      : computeSurfaceZoomStep(
          curDist,
          delta,
          this.cosmicStage === 'playing',
          true
        );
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
      } else if (this.currentMode === 'capytorio') {
        this.enterOrbitFromCapytorioWalk(true);
      } else {
        this.enterOrbitFromForestWalk(step.launchTargetLogMeters);
      }
      return this.adjustVesselThrottle(delta, true);
    }
    if (isCapytorioOblique) {
      if (this.capytorioAirDescentCoastLogVel !== 0) {
        this.capytorioAirDescentCoastLogVel = 0;
      }
      this.capytorioObliqueZoomDist = step.nextDistance;
      if (step.nextDistance <= 2.2) {
        this.settings.cameraDistance = Math.round(step.nextDistance * 100) / 100;
        ProgressionService.saveSettings(this.settings);
      }
      return this.capytorioObliqueZoomDist;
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

    // 1. Velocity-Reactive Dynamic Camera FOV (+0° to +5.4° smoothly damped)
    const baseFov = this.settings.fov || 58;
    const totalSpeed = Math.hypot(planarSpeed, this.heroVelocity.y * 0.55);
    const targetFovBoost = THREE.MathUtils.clamp((totalSpeed - 3.5) * 0.42, 0, 5.4);
    this.dynamicFovOffset = THREE.MathUtils.lerp(
      this.dynamicFovOffset,
      targetFovBoost,
      1 - Math.exp(-7.5 * dt)
    );
    const desiredFov = baseFov + this.dynamicFovOffset;
    if (Math.abs(this.camera.fov - desiredFov) > 0.04) {
      this.camera.fov = desiredFov;
      this.camera.updateProjectionMatrix();
    }

    // 2. Quadratic Trauma Screen-Shake (Squirrel Eiserloh GDC trauma^2 decay)
    if (this.cameraTrauma > 0.001) {
      this.cameraShakePhase += dt * 38.0;
      const shakeMag = this.cameraTrauma * this.cameraTrauma * 0.24;
      this.camera.position.x += Math.sin(this.cameraShakePhase * 1.13) * shakeMag;
      this.camera.position.y += Math.cos(this.cameraShakePhase * 1.71) * shakeMag * 0.85;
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
    this.stopCapytorioStarterTutorial(false);
    this.flushCapytorioAutosave();
    ProgressionService.flushPendingSave();
    AudioService.dispose();
    this.physicsBridge?.dispose();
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
    this.fallGuysGhostMat?.dispose();
    this.ufoLandingReticleGeo?.dispose();
    this.ufoLandingReticleMat?.dispose();
    disposeObject3DTree(this.scene);
    this.renderer.domElement.remove();
    this.renderer.dispose();
  }
}
