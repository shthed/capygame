/**
 * Pure type-only host contract between `PlayStyleManager` (host app) and
 * `CapytorioPlayController` (lazily loaded Capytorio simulation/interaction controller).
 *
 * INVARIANT: This module MUST contain ONLY `import type` and `export interface`
 * declarations so TypeScript emits ZERO runtime JavaScript bytes and never pulls
 * Three.js or host engine modules into cold-boot or lazy Capytorio chunks.
 */

import type * as THREE from 'three';
import type { ProceduralGameConfig } from '../config/ProceduralGameConfig';
import type { CapyGameSettings, CosmicStage, PlayerStats, PlayStyle } from '../types';
import type { CapyMeshGroup } from '../engine/CapyModelGenerator';
import type { ChronoVesselRig } from '../engine/ChronoVesselRig';
import type { AaaWorldVfxEngine } from '../engine/gpu/AaaWorldVfxEngine';
import type { PerformanceLogTracker } from '../engine/gpu/FramePerformanceGovernor';
import type { CapytorioPlanetId, OrbitalPlanetId } from '../engine/OrbitalFlightPhysics';
import type { PhysicsWorldBridge } from '../engine/physics/PhysicsWorldBridge';
import type { GameEventCallbacks } from '../engine/PlayStyleManager';
import type { RealisticWorldEnvironment } from '../engine/RealisticWorldEnvironment';
import type { SeamlessUniverseSimulator } from '@universe/SeamlessUniverseSimulator';
import type {
  Aabb2DScratch,
  CirclePushScratch,
  InserterHeroPickupState,
  PipeVaultHopScratch,
  PoleWeavePoseScratch,
  SmartDragHeroFollowScratch,
  UndergroundBeltTransitState,
  WaterSwimState,
} from '../engine/SurfaceCollisionMath';
import type {
  CapytorioWalkHomeTargetScratch,
  UfoFlightState,
  UfoLandingSiteSpec,
} from '../engine/UfoFlightSequence';
import type { CapytorioItemId } from './core/CapytorioData';
import type {
  CapytorioFactoryEngine,
  CapytorioStepCallbacks,
  SmartBeltDragSession,
  SmartUndergroundBeltDragSession,
  SmartUndergroundPipeDragSession,
} from './sim/CapytorioFactoryEngine';
import type { Capytorio3DRenderer } from './render/CapytorioMeshBuilder';
import type { SmartPoleDragSession } from './networks/CapytorioElectricNetwork';
import type { CapytorioRuntimeBundle } from './CapytorioModuleLoader';
import type { SmartPipeDragSession } from './core/CapytorioSmartDragPlanner';
import type { CapytorioAutopilotRunner } from './tutorial/CapytorioTutorialRunnerCore';
import type { CapytorioUniverseManager } from './sim/CapytorioUniverseManager';

export interface CapytorioHostBridge {
  // Core mode, scene, camera & host services
  activeCapytorioPlanetId: CapytorioPlanetId;
  activeOrbitalPlanetId: OrbitalPlanetId;
  camera: THREE.PerspectiveCamera;
  callbacks: GameEventCallbacks;
  capytorioGroup: THREE.Group;
  chronoVessel: ChronoVesselRig;
  cosmicStage: CosmicStage;
  currentMode: PlayStyle;
  disposed: boolean;
  readonly isSoftwareGl?: boolean;
  readonly gpuEngine?: { readonly maxTextureSize: number };
  performanceLog: PerformanceLogTracker;
  physicsBridge: PhysicsWorldBridge;
  proceduralConfig: ProceduralGameConfig;
  seamlessUniverse: SeamlessUniverseSimulator;
  seamlessZoomActive: boolean;
  settings: CapyGameSettings;
  stats: PlayerStats;
  targetCameraDist?: number;
  vfxEngine: AaaWorldVfxEngine;
  worldEnv: RealisticWorldEnvironment;

  // Capytorio runtime & simulation handles
  capytorioAutoSaveDirty: boolean;
  capytorioAutoSaveTimer: number;
  capytorioEngine: CapytorioFactoryEngine | null;
  capytorioInspectDragActive: boolean;
  capytorioObliqueZoomDist: number;
  capytorioRenderer: Capytorio3DRenderer | null;
  capytorioRuntime: CapytorioRuntimeBundle | null;
  capytorioSimDirty: boolean;
  capytorioSimSaveTimer: number;
  capytorioStarterTutorial: CapytorioAutopilotRunner | null;
  capytorioStarterTutorialStartSeq: number;
  readonly capytorioStepCallbacks: CapytorioStepCallbacks;
  readonly capytorioUfoHitScratch: THREE.Intersection[];
  capytorioUiAccum: number;
  capytorioUniverse: CapytorioUniverseManager | null;
  capytorioWalkHomeActive: boolean;
  capytorioWalkHomeFastDiveHeld: boolean;
  readonly capytorioWalkHomeTargetScratch: CapytorioWalkHomeTargetScratch;
  customCapytorioUfoSite: UfoLandingSiteSpec | null;
  hasCapytorioPointerNdc: boolean;
  lastCapytorioPointerNdcX: number;
  lastCapytorioPointerNdcY: number;
  lastSyncedNauvisPlanetRev: number;

  // Smart drag sessions & camera anchors
  activeSmartBeltDragSession: SmartBeltDragSession | null;
  activeSmartPipeDragSession: SmartPipeDragSession | null;
  activeSmartPoleDragSession: SmartPoleDragSession | null;
  activeSmartUndergroundBeltDragSession: SmartUndergroundBeltDragSession | null;
  activeSmartUndergroundPipeDragSession: SmartUndergroundPipeDragSession | null;
  readonly isCapytorioSmartDragLocalBlocked: (localX: number, localZ: number) => boolean;
  smartDragCamAnchorX: number;
  smartDragCamAnchorZ: number;
  smartDragFollowActive: boolean;
  readonly smartDragFollowScratch: SmartDragHeroFollowScratch;
  smartDragPointerNdcX: number;
  smartDragPointerNdcY: number;
  smartDragStartOffsetX: number;
  smartDragStartOffsetZ: number;

  // Hero physics, gait, animation & scratch structs
  readonly buildingAabbScratch: Aabb2DScratch;
  readonly collisionPushScratch: CirclePushScratch;
  coyoteGroundedTimer: number;
  hammerWorldScratch: Array<{
    wx: number;
    wz: number;
    angleY: number;
    angularSpeed: number;
    halfLen: number;
  }>;
  heroCapy: CapyMeshGroup;
  heroDashActiveTimer: number;
  heroDashDirX: number;
  heroDashDirZ: number;
  heroInserterIdleTimer: number;
  readonly heroInserterPickup: InserterHeroPickupState;
  heroLastHandledDropX: number;
  heroLastHandledDropZ: number;
  heroLastHandledInserterId: number;
  heroLastPipeGx: number;
  heroLastPipeGz: number;
  heroLastTunnelExitId: number;
  heroLocalPos: THREE.Vector3;
  heroPipeHopDuration: number;
  heroPipeHopTimer: number;
  heroPoleWeaveOffsetX: number;
  heroPoleWeaveOffsetZ: number;
  heroPoleWeaveRoll: number;
  heroTunnelDustTimer: number;
  readonly heroTunnelTransit: UndergroundBeltTransitState;
  heroTunnelWarpCooldown: number;
  heroVelocity: THREE.Vector3;
  readonly heroWaterSwimState: WaterSwimState;
  heroYaw: number;
  readonly inserterHeroTargetScratch: {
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
  };
  isGroundPounding: boolean;
  isGrounded: boolean;
  isJumping: boolean;
  isSwimmingInPool: boolean;
  moveInput: { x: number; z: number };
  readonly nearbySolidMachinesScratch: unknown[];
  readonly pipeVaultScratch: PipeVaultHopScratch;
  pointerTargetX: number | null;
  readonly poleWeaveScratch: PoleWeavePoseScratch;
  readonly tunnelExitScratch: {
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
  };
  ufoFlightState: UfoFlightState;

  // Host methods invoked by CapytorioPlayController
  addCameraTrauma(amount: number): void;
  advanceCapytorioSimRenderTime(dt: number): void;
  animateCapyLegs(
    capy: CapyMeshGroup,
    dt: number,
    speedFactor?: number,
    walkDir?: 1 | -1,
    planarDisp?: number,
    hasWalkIntent?: boolean,
    isAirborne?: boolean,
    isSwimming?: boolean
  ): void;
  applyHeroSkeletalAndAnatomyTick(
    dt: number,
    heroVelX: number,
    heroVelZ: number,
    isAirborne: boolean,
    isSwimming: boolean,
    hasWalkIntent: boolean,
    walkDir?: 1 | -1,
    useHeatPipeAvoidance?: boolean,
    allowHeadOverride?: boolean
  ): void;
  applyHeroWaterSwimEffects(
    inWater: boolean,
    isMoving: boolean,
    dt: number,
    heroWx: number,
    heroWz: number,
    waterSurfaceWorldY: number,
    waterSurfaceOffsetY: number,
    heroScale: number,
    baseScaleX?: number,
    baseScaleY?: number,
    baseScaleZ?: number,
    animateSwimPaddle?: boolean
  ): void;
  applyPlayerMovementAndCamera(
    dt: number,
    speed: number,
    baseCamHeight: number,
    baseCamDist: number,
    enforceFootTraction?: boolean,
    deferBidirectionalSpine?: boolean
  ): {
    forwardInput: number;
    walkDir: 1 | -1;
    hasWalkIntent: boolean;
    tractionMult: number;
  };
  copyCapytorioEntitySettingsAtTile(
    gx: number,
    gz: number
  ): { ok: boolean; label?: string; reason?: string };
  emitCapytorioSnapshot(): void;
  emitTelemetry(): void;
  ensureCapytorioLoaded(): Promise<CapytorioFactoryEngine | null>;
  ensureCapytorioRenderer(): Capytorio3DRenderer | null;
  applyActiveCapytorioPlanetSurface?(planetId: CapytorioPlanetId): void;
  enterCapytorio(
    instant?: boolean,
    targetCoords?: { gx: number; gz: number; hasCoords?: boolean }
  ): void;
  flyToCapytorioPlanet?(
    targetPlanetId: CapytorioPlanetId,
    options?: { autoLand?: boolean }
  ): void;
  flushCapytorioAutosave(): boolean;
  getActiveLandingSite(mode: 'sanctuary' | 'capytorio'): UfoLandingSiteSpec;
  getCapytorioCameraMode(): 'oblique' | 'chase';
  getCapytorioSimRenderTimeSec(): number;
  getEffectiveSpeedMultiplier(): number;
  handleCapytorioSecondaryClick(ndcX: number, ndcY: number): boolean;
  handleGroundPoundImpact(wx: number, wy: number, wz: number, inWater: boolean): void;
  isCapytorioSimulationPaused(): boolean;
  isSimLabSandboxActive?(): boolean;
  isSimLabTinkerEnabled?(): boolean;
  isUfoAirFlightActive(): boolean;
  markCapytorioDirty(): void;
  noteCapytorioSimulationStepped(dt: number): void;
  tickSimLabSandbox?(dt: number): void;
  pasteCapytorioEntitySettingsAtTile(
    gx: number,
    gz: number
  ): { ok: boolean; label?: string; reason?: string };
  pauseCapytorioStarterTutorialByInput(): void;
  pickupCapytorioBeltOrFloorAtCursorOrHero(): {
    total: number;
    source: 'belt' | 'floor' | null;
    items: Array<{ item: CapytorioItemId; count: number }>;
  };
  placeCapytorioBlueprintAtPositionedGhost(): {
    ok: boolean;
    placedCount: number;
    updatedRecipesCount: number;
    skippedCount: number;
    message: string;
  };
  popHeroSafelyToCapytorioSurface(preferredLocalX: number, preferredLocalZ: number): void;
  raycastCapytorioGridFloat(
    ndcX: number,
    ndcY: number
  ): { gx: number; gz: number; fGx: number; fGz: number } | null;
  resetCapyLegs(capy: CapyMeshGroup, dt?: number): void;
  resetDachshundTrail(): void;
  resolveCapytorioHeroCollisions(
    originX: number,
    originZ: number,
    prevLocalX?: number,
    prevLocalZ?: number
  ): void;
  scheduleIdleCapytorioAutosave(): void;
  setUfoAirFlightDestination(wx: number, wz: number): boolean;
  snapCameraToCurrentZone(): void;
  stepCapytorioSmartBeltDrag(
    ndcX: number,
    ndcY: number
  ): { changed: boolean; placedDelta: number; reorientedDelta: number };
  stopCapytorioStarterTutorial(notifyTakeover?: boolean): void;
  switchMode(mode: PlayStyle, instant?: boolean): void;
  syncCapytorioConfigMultipliers(): void;
  syncUfoDomDataset(): void;
  tryPickupBeltOrFloorTileWithFx(
    gx: number,
    gz: number
  ): {
    total: number;
    source: 'belt' | 'floor' | null;
    items: Array<{ item: CapytorioItemId; count: number }>;
  };
  updateCapytorioHoverFromNdc(ndcX: number, ndcY: number): void;
  updateWorldHeroAndCamera(dt: number, baseCamHeight: number, baseCamDist: number): void;
}
