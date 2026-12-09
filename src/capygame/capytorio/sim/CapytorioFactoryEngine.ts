import { profGauge, profSubEnd, profSubStart } from '../../engine/gpu/ProfilerHooks';
import { packNumericTileKey, SpatialHashGrid2D } from '../../engine/SpatialHashGrid2D';
import {
  hasSimLabObserver,
  notifySimLabAction,
  notifySimLabStep,
  notifySimLabWorldCreated,
} from '../simlab/SimLabObserver';
import {
  CapytorioPollutionGrid,
  type CapytorioPollutionTerrainSampler,
} from './CapytorioPollutionGrid';
import {
  CapytorioSpoilageSystem,
  isSlotTrackedOutputContainer,
  type CapytorioSpoilageSlotExtractResult,
  type CapytorioSpoilageWagonRef,
} from './CapytorioSpoilageSystem';
import {
  analyzeBeltNetwork,
  createEmptyBeltNetworkHighlight,
  isBeltNetworkTransportMachine,
} from '../belt/CapytorioBeltNetworkAnalyzer';
import {
  planBeltRoute,
  resolveBeltEndpointSnap,
  suggestOptimalBeltNetworkGhosts,
} from '../belt/CapytorioBeltPlanner';
import {
  analyzeBeltCleanupArea,
  isCleanupFindingActionable,
  recomputeBeltCleanupSummary,
} from '../belt/CapytorioBeltCleanupAnalyzer';
import type {
  BeltCleanupPreview,
  BeltCleanupSelectionArea,
  BeltEndpointSnap,
  BeltNetworkHighlightState,
  BeltNetworkInspectorSummary,
  BeltNetworkScope,
  BeltPlannerElbowBias,
  BeltPlannerMode,
  BeltPlannerTierMode,
  BeltPlannerUiSnapshot,
  BeltRoutePreview,
} from '../belt/CapytorioBeltPlannerContracts';
import {
  CAPYTORIO_BELT_ITEMS_PER_LANE,
  CAPYTORIO_BELT_MAX_ITEMS_PER_TILE,
  CAPYTORIO_DRILL_OUTPUT_CAP,
  MAX_CAPYTORIO_BLUEPRINT_LIBRARY,
  MAX_CAPYTORIO_SPILLED_ITEMS,
  MAX_CAPYTORIO_UNDO_HISTORY,
  MAX_RECENT_CAPYTORIO_TOOLS,
  canHeroHandMineResource,
  getCapytorioPlacementAnchor,
  getCapytorioToolFootprint,
  getHandMineBlockReason,
  isAsteroidReprocessingRecipe,
  isCapytorioModuleItem,
  isFluidResourcePatch,
  resolveCapytorioPlaceableSpec,
  tileKey,
  type CapytorioPlaceableSpec,
  type CapytorioPlaceableToolId,
} from '../core/CapytorioSimConstants';
import {
  CAPYTORIO_ACCUMULATOR_CAPACITY_MJ,
  CAPYTORIO_BEACON_SPEC,
  CAPYTORIO_CHEST_ITEMS_PER_SLOT,
  CAPYTORIO_CHEST_MAX_ITEMS,
  CAPYTORIO_CHEST_SLOTS,
  CAPYTORIO_AG_TOWER_SEED_IDS,
  CAPYTORIO_ENTITY_CATALOG,
  CAPYTORIO_FUEL_PRIORITY_ORDER,
  CAPYTORIO_HOTBAR_ORDER,
  CAPYTORIO_ITEM_CATALOG,
  CAPYTORIO_LANDING_PAD_ELECTRIC_HUB_SPEC,
  CAPYTORIO_LANDING_PAD_GX,
  CAPYTORIO_LANDING_PAD_GZ,
  CAPYTORIO_LANDING_PAD_POWER_MW,
  CAPYTORIO_LANDING_PAD_STARTER_ITEMS,
  CAPYTORIO_LANDING_PAD_STORAGE_CAPACITY,
  CAPYTORIO_MACHINE_SPECS,
  CAPYTORIO_MODULE_EFFECTS,
  CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE,
  CAPYTORIO_PLANET_CATALOG,
  CAPYTORIO_RECIPES,
  CAPYTORIO_STARTER_POCKET_BUILDINGS,
  CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE,
  CAPYTORIO_TECHS,
  CAPYTORIO_TILE_SIZE,
  CAPYTORIO_UNDERGROUND_BELT_MAX_SPAN,
  CAPYTORIO_UNDERGROUND_PIPE_MAX_SPAN,
  CAPYTORIO_WORLD_ORIGIN_X,
  CAPYTORIO_WORLD_ORIGIN_Z,
  RECIPE_BY_ID,
  TECH_BY_ID,
  resolveCapytorioEntityAlias,
  canBeeportAcceptItem,
  canChestAcceptItem,
  canMachineCraftRecipe,
  canRecyclerAcceptOutputItem,
  computeEffectiveChestItemCapacity,
  computeEffectiveFuelInventoryCapacity,
  dirToTurretAimYaw,
  dir8ToTurretAimYaw,
  doesBeaconCoverMachine,
  doesCapytorioMachineRequireElectricPower,
  doesRecipeMeetSurfaceConditions,
  formatCapytorioPowerMw,
  getCapytorioAccumulatorCapacityMj,
  getCapytorioAgTowerInputRemainingCapacity,
  getCapytorioBeeportRemainingCapacityForItem,
  getCapytorioBurnerFuelDurationSec,
  getCapytorioBurntInventoryMaxCount,
  getCapytorioChestRemainingCapacityForItem,
  getCapytorioChestSlotCount,
  getCapytorioElectricPoleSpec,
  getCapytorioFlamethrowerFluidBufferSize,
  getCapytorioFootprint,
  getCapytorioFuelInventoryRemainingCapacity,
  getCapytorioInserterFuelRemainingCapacity,
  getCapytorioInserterReach,
  getCapytorioItemMeta,
  getCapytorioTurretQualityRangeMultiplier,
  getCapytorioTurretRotationSpeedRadPerSec,
  getGunAmmoRawDamageWithQuality,
  resolveBestGunTurretAmmo,
  stepTurretYawTowardTarget,
  type ResolvedGunTurretAmmo,
  getCapytorioItemStackSize,
  getCapytorioItemWeightGrams,
  getCapytorioLabSciencePackDrain,
  getCapytorioLabSciencePackRemainingCapacity,
  getCapytorioLegacyGeneratorFuelDurationSec,
  getCapytorioMachineBasePowerDemandMw,
  getCapytorioMachineBaseProductivity,
  getCapytorioMachinePowerSupplyMw,
  getCapytorioRecyclerResultSlots,
  getCapytorioRocketPayloadWeightGrams,
  getCapytorioSmeltSpec,
  getCapytorioTurretAllowedAmmoIds,
  getCapytorioTurretAmmoInventorySlots,
  getCapytorioTurretAmmoSlotStackLimit,
  getCapytorioTurretInserterAmmoRemainingCapacity,
  getCapytorioTurretManualAmmoRemainingCapacity,
  getCapytorioTurretMinRangeTiles,
  isCapytorioAgTowerSeedItem,
  isCapytorioAmmoItemForTurret,
  isCapytorioAmmoTurretVariant,
  isCapytorioBurnerMachine,
  isCapytorioChemicalFuelItem,
  isCapytorioElectricPoleVariant,
  isCapytorioFluidId,
  isCapytorioFuelGenerator,
  isCapytorioFunctionalInserter,
  isCapytorioGateVariant,
  isCapytorioHeatPipeToolId,
  isCapytorioMachineFuelBufferItem,
  isCapytorioPipeToolId,
  isCapytorioRailStructureVariant,
  isCapytorioReplaceableChestVariant,
  isCapytorioResearchLab,
  isCapytorioRollingStockVariant,
  isCapytorioStorageChest,
  isCapytorioTurretVariant,
  isCapytorioVehicleVariant,
  type CapytorioDirection,
  type CapytorioFluidId,
  type CapytorioItemId,
  type CapytorioMachineType,
  type CapytorioModuleId,
  type CapytorioRecipeId,
  type CapytorioRecipeSpec,
  type CapytorioTechId,
  type CapytorioTechSpec,
} from '../core/CapytorioData';
import type {
  CapytorioPenguinWorldKernelHandle,
  CapytorioArtilleryShotEvent,
  CapytorioZappyWorldKernelHandle,
  CapytorioSwampWorldKernelHandle,
  CapytorioPlanetSerializedExtensions,
  CapytorioTileOverlayKind,
  CapytorioLavaWorldKernelHandle,
} from '../planets/CapytorioPlanetContracts';
import {
  CAPYTORIO_TILE_OVERLAY_SPECS,
  CapytorioSurfaceTileOverlayMap,
  doesSurfaceTileOverlayMakeWaterBuildable,
  getSurfaceTileVehicleSpeedMultiplier,
  getSurfaceTileWalkSpeedMultiplier,
  isCapytorioTileOverlayItem,
  isConcreteOverlayKind,
  normalizeCapytorioTileOverlayKind,
  packSurfaceTileKey,
  unpackSurfaceTileKey,
  validateSurfaceTileOverlayPlacement,
} from '../networks/CapytorioSurfaceTileLayer';
import {
  CAPYTORIO_LANDING_PAD_NODE_ID,
  CapytorioElectricNetwork,
  doesPolePlacementCoverUnpoweredMachine,
  type ElectricMachineRef,
  type ElectricNetworkInfoSnapshot,
  type ElectricPoleNode,
  type SmartPoleDragSession,
} from '../networks/CapytorioElectricNetwork';
import {
  CapytorioHeatNetwork,
  isCapytorioHeatMachineVariant,
} from '../networks/CapytorioHeatNetwork';
import {
  computeFactorio20BeaconTransmissionScale,
  computeRecyclerSalvageOutputs,
  decodeQualityItemKey,
  encodeQualityItemKey,
  getCapytorioQualityInfo,
  getMaxUnlockedQuality,
  normalizeCapytorioQuality,
  rollCapytorioQualityUpgrade,
  scaleModuleDeltaForQuality,
  type CapytorioQualityId,
} from '../networks/CapytorioQualitySystem';
import {
  CapytorioCircuitNetwork,
  railStopCircuitId,
  type ArithmeticCombinatorConfig,
  type CircuitExternalEmission,
  type CircuitMachineRef,
  type CircuitStepCallbacks,
  type CircuitWireColor,
  type CircuitWireLink,
  type ConstantCombinatorConfig,
  type DeciderCombinatorConfig,
  type DisplayPanelConfig,
  type DrillResourceReadMode,
  type EntityCircuitBehavior,
  type FactorioWireConnectorId,
  type SelectorCombinatorConfig,
  type SpeakerAlertEvent,
  type SpeakerConfig,
} from '../networks/CapytorioCircuitNetwork';
import {
  CapytorioDrillResourceCache,
  CapytorioWholeBeltCache,
} from '../networks/CapytorioCircuitReadHelpers';
import type {
  CapytorioBlueprintBookTreeNode,
  CapytorioBlueprintLogisticSectionMeta,
  CapytorioBlueprintParameterSpec,
  CapytorioBlueprintRailEntry,
  CapytorioBlueprintScheduleEntry,
  CapytorioBlueprintSnapToGrid,
  CapytorioBlueprintTileEntry,
  CapytorioBlueprintWireEntry,
  FactorioRgbaColor,
} from '../core/CapytorioBlueprintContracts';
export type {
  CapytorioBlueprintBookTreeNode,
  CapytorioBlueprintLogisticSectionMeta,
  CapytorioBlueprintParameterSpec,
  CapytorioBlueprintRailEntry,
  CapytorioBlueprintScheduleEntry,
  CapytorioBlueprintSnapToGrid,
  CapytorioBlueprintTileEntry,
  CapytorioBlueprintWireEntry,
  FactorioRgbaColor,
};
import type {
  CapytorioCargoExtractResult,
  CapytorioFluidTransferResult,
  CapytorioParkedLocomotiveMatch,
  CapytorioParkedWagonMatch,
  CapytorioRailNetworkHandle,
  CapytorioRailNetworkSnapshot,
  CapytorioRailPlannerHandle,
  CapytorioRailPlannerPreview,
  CapytorioRailSegmentKind,
  CapytorioRailSignalState,
  CapytorioRailStepContext,
  CapytorioRailsSerializedData,
  CapytorioRollingStockCarState,
  CapytorioRollingStockKind,
  CapytorioTrainState,
  CapytorioTrainStopCircuitEmission,
  CapytorioTrainStopState,
  CapytorioVehicleKind,
  CapytorioVehicleState,
  CapytorioVehicleStepContext,
  CapytorioVehicleSystemHandle,
  CapytorioVehicleSystemSnapshot,
  CapytorioVehiclesSerializedData,
} from '../rail/CapytorioRailContracts';
import type {
  CapytorioCombatCapsuleId,
  CapytorioCombatDogTargetOut,
  CapytorioCombatPoolStepContext,
  CapytorioDogBeltTarget,
  CapytorioDogBoopResult,
  CapytorioDogStepContext,
  CapytorioHandheldWeaponId,
  CapytorioHeroWeaponLoadoutState,
  CapytorioSausageDogKennelState,
  CapytorioSausageDogSnapshot,
  CapytorioSausageDogSystemHandle,
  CapytorioSausageDogsSerializedData,
} from '../dogs/CapytorioDogContracts';
import { CapytorioTriggerTechs } from '../core/CapytorioTriggerTechs';
import {
  CapytorioStatsHistory,
  type CapytorioStatsHistorySnapshot,
  type CapytorioStatsWindowId,
} from '../networks/CapytorioStatsHistory';
export type { CapytorioStatsHistorySnapshot, CapytorioStatsWindowId };
import {
  MAX_RECIPE_PRODUCTIVITY_BONUS,
  MAX_RESEARCH_QUEUE_SLOTS,
  createEmptyTechModifierSummary,
  evaluateRepeatableTechCostMultiplier,
  getUnlockedBeltStackHeight,
  isTechMaxedOut,
  recomputeTechModifiers,
  type CapytorioTechModifierSummary,
} from '../core/CapytorioTechModifiers';
import { isCapytorioPlanetId, type CapytorioPlanetId } from '../../engine/OrbitalFlightPhysics';
import {
  DEFAULT_CAPYTORIO_SURFACE_PROPERTIES,
  resolveCapytorioSurfaceProperties,
  type CapytorioSurfaceId,
  type CapytorioSurfaceProperties,
} from './CapytorioSurfaceState';
import type {
  CapytorioCargoPadClusterInfo,
  CapytorioOrbitalLogisticsHandle,
  CapytorioOrbitalRequest,
  CapytorioRemoteViewUiSnapshot,
  CapytorioRocketSiloState,
  CapytorioSpaceLocationId,
  CapytorioSpacePlatformEngineHandle,
  CapytorioSpacePlatformSerialized,
  CapytorioSpacePlatformSnapshot,
  CapytorioSurfaceEngineFactoryFn,
  CapytorioTriggerEvent,
  CapytorioTriggerEventType,
  CapytorioTriggerTechsHandle,
  CapytorioTriggerUnlockResult,
  CapytorioUniverseHostLike,
} from '../space/CapytorioSpaceContracts';
import {
  CAPYTORIO_BEEPORT_LOGISTIC_RADIUS,
  CapytorioBotNetwork,
  EQUIPMENT_GRID_SPECS,
  canPlaceEquipmentInGrid,
  createEmptyPersonalEquipmentEffects,
  findFirstFitInRectGrid,
  getQualityEquipmentGridDimensions,
  isEquipmentItemId,
  isLogisticChestVariant,
  stepPersonalEquipmentGrid,
  type ArmorVariantId,
  type BotNetworkCallbacks,
  type BotNetworkSnapshot,
  type BotConstructionGhost,
  type BotRollingStockUpgradeTarget,
  type DeconstructionPlannerFilter,
  type EquipmentItemId,
  type LogisticChestConfig,
  type PendingGhostWire,
  type PersonalEquipmentGridEffects,
  type PersonalEquipmentGridState,
  type UpgradePlannerMapping,
} from '../networks/CapytorioBotNetwork';
import {
  CapytorioFluidNetwork,
  isValidOffshorePumpShoreline,
  resolveOffshorePumpAutoDir,
  type CapytorioFluidBoxState,
  type CapytorioFluidBoxUiSnapshot,
} from '../networks/CapytorioFluidNetwork';
import {
  evaluateUndergroundObstacleJump,
  resolveSmartDragUndergroundMapping,
  type SmartPipeDragSession,
} from '../core/CapytorioSmartDragPlanner';
import {
  createSampleStarterMallBlueprint,
  getSampleStarterMallAbsoluteEntries,
  type FactorioBlueprintImportResult,
} from '../core/CapytorioBlueprintCodec';
import {
  getActiveCapytorioMapGen,
  getActiveCapytorioPlanet,
  getCapytorioMapGenRevision,
  isCapytorioWaterTerrain,
  resetActiveCapytorioMapGenToDefault,
  sampleCapytorioBaseResource,
  sampleCapytorioBiterSpawnersInChunk,
  sampleCapytorioCliffAt,
  sampleCapytorioCliffTerraceAt,
  sampleCapytorioCliffTerraceWeightAt,
  sampleCapytorioFastUniformTerraceAt,
  sampleCapytorioTerrain,
  sampleCapytorioTerrainDetail,
  sampleCapytorioTreeAt,
  describeCapytorioTerrainSample,
  sampleCapytorioTreeDetail,
  setActiveCapytorioMapGen,
  type CapytorioTerrainSample,
  type CapytorioTerrainType,
  type CapytorioTreeSample,
} from '../mapgen/CapytorioTerrainGen';
import {
  computeCapytorioBaseGroundReliefY,
  computeCapytorioOreHeightDeltaY,
  computeCapytorioTerraceElevationY,
  evaluateBeltSlopeInfo,
  getCapytorioMiningAreaBounds,
  getCapytorioMiningDrillAreaPadding,
  type CapytorioBeltSlopeInfo,
  type CapytorioMiningAreaBounds,
} from '../mapgen/CapytorioTerrainRelief';
import {
  refreshCapytorioMapPin,
  searchCapytorioMap,
  type CapytorioMapSearchHighlight,
  type CapytorioMapSearchOptions,
  type CapytorioMapSearchPin,
  type CapytorioMapSearchResponse,
} from '../mapgen/CapytorioMapSearch';
import type { CapytorioLiquidKind } from '../../engine/OrbitalFlightPhysics';

const EMPTY_BITER_SPAWNERS_INT16 = new Int16Array(0);
import {
  CAPYTORIO_BUILDING_CORNER_RADIUS,
  HERO_COLLISION_RADIUS,
  UFO_HULL_COLLISION_RADIUS,
  computeCapytorioMachineWorldAabb,
  createAabb2DScratch,
  createCirclePushScratch,
  isCapytorioMachineSolid,
  resolveCircleCirclePush,
  resolveCircleRoundedAabbPush,
  resolveTreeClusterWeavePush,
  type CirclePushScratch,
} from '../../engine/SurfaceCollisionMath';
import {
  computeCapytorioTreeScale,
  computeFallenTreeMidpoint,
  hashCapytorioTreeTile,
  nudgeFallenTreesFromCircle,
  pushFallenTreesOutOfFootprint,
  resolveCircleAgainstFallenTree,
  spawnFallenTreeFromHarvest,
  stepFallenTrees,
  type CapytorioFallenTree,
  type CapytorioFallenTreeSerialized,
  type CapytorioFallenTreeStepCallbacks,
} from '../dogs/CapytorioFallenTreeSystem';
import {
  cloneCapytorioMapGenConfig,
  sanitizeCapytorioMapGenConfig,
  type CapytorioMapGenConfig,
} from '../core/CapytorioMapExchangeCodec';
import {
  cancelCraftQueueItem as cancelCraftQueueItemInHost,
  canInstantAutoCraftStockInHost,
  enqueuePocketCraft as enqueuePocketCraftInHost,
  getMaxAffordableCraftBatches as getMaxAffordableCraftBatchesInHost,
  stepCraftingQueue as stepCraftingQueueInHost,
  tryInstantAutoCraftStockInHost,
  type CapytorioCraftingQueueHost,
} from '../core/CapytorioCraftingQueue';
import {
  canCapytorioToolFlip,
  computeBeltSideLoadZone,
  computeBeltSideLoadZoneInto,
  computeEntityFlipTransform,
  computeInserterBeltDropLane,
  computeMachineFrontEjectTile,
  computeMachineFrontEjectTileInto,
  computeSmartBeltDragSteps,
  computeSplitterPorts,
  computeSplitterPortsInto,
  describeInserterDropLaneBadge,
  inferSmartBeltPlacementDir,
  isCapytorioBeltToolId,
  isCapytorioInserterToolId,
  isCapytorioSplitterToolId,
  isCapytorioUndergroundBeltToolId,
  oppositeCapytorioDir,
  resolveIntelligentSplitterPlacement,
  resolveIntelligentSplitterPlacementInto,
  resolveSmartBeltDragFlowMode,
  resolveSmartBeltStepTargetDir,
  type BeltSideLoadZone,
  type CapytorioDir8,
  type CapytorioFlipAxis,
  type InserterDropLaneBadge,
  type IntelligentSplitterPlacementResult,
  type IntelligentSplitterQuery,
  type MachineFrontEjectCoords,
  type SmartBeltDragFlowMode,
  type SmartBeltNeighborQuery,
  type SmartBeltTileSignal,
  type SplitterPortCoords,
} from '../core/CapytorioLogisticsMath';
export {
  canCapytorioToolFlip,
  computeBeltSideLoadZone,
  computeEntityFlipTransform,
  computeInserterBeltDropLane,
  inferSmartBeltPlacementDir,
  isCapytorioSplitterToolId,
  isCapytorioUndergroundBeltToolId,
  resolveIntelligentSplitterPlacement,
  isCapytorioInserterToolId,
  type CapytorioDir8,
  type CapytorioFlipAxis,
};
import {
  applyBlueprintParametersToClipboardInHost,
  buildBlueprintLabel as buildBlueprintLabelPure,
  computeBlueprintBounds as computeBlueprintBoundsPure,
  deleteBlueprintFromLibrary as deleteBlueprintFromLibraryInHost,
  evaluateBlueprintPlacementAt as evaluateBlueprintPlacementAtInHost,
  exportBlueprintLibraryAsFactorioBookStringFromHost,
  exportBlueprintToFactorioStringFromHost,
  exportFactoryToFactorioStringFromHost,
  flipBlueprintEntriesHorizontal,
  flipBlueprintEntriesVertical,
  importFactorioBlueprintStringIntoHost,
  pasteBlueprintAt as pasteBlueprintAtInHost,
  recordBlueprintToLibrary as recordBlueprintToLibraryInHost,
  rotateBlueprintEntries90,
  selectBlueprintFromLibrary as selectBlueprintFromLibraryInHost,
  selectMachinesInBox as selectMachinesInBoxInHost,
  selectMachinesInPolygon as selectMachinesInPolygonInHost,
  type CapytorioBlueprintHost,
} from '../core/CapytorioBlueprintService';
import {
  CAPYTORIO_SAVE_ENVELOPE_FORMAT,
  CAPYTORIO_SAVE_ENVELOPE_VERSION,
  isCapytorioSaveEnvelope,
  type CapytorioSaveEnvelope,
  type CapytorioSharedPlayerState,
  type CapytorioSurfaceSnapshot,
} from '../core/CapytorioSaveEnvelope';
import {
  hydrateCapytorioEngineState,
  hydrateCapytorioSharedPlayerState,
  hydrateCapytorioSurfaceSnapshot,
  sanitizeCapytorioSerializedState,
  serializeCapytorioEngineState,
  serializeCapytorioSharedPlayerState,
  serializeCapytorioSurfaceSnapshot,
  type CapytorioSerializerHost,
} from '../core/CapytorioSerializer';

export {
  getActiveCapytorioMapGen,
  isCapytorioWaterTerrain,
  resetActiveCapytorioMapGenToDefault,
  sampleCapytorioBaseResource,
  sampleCapytorioTerrain,
  sampleCapytorioTerrainDetail,
  sampleCapytorioTreeAt,
  setActiveCapytorioMapGen,
  type CapytorioTerrainSample,
  type CapytorioTerrainType,
};

export {
  CAPYTORIO_BELT_ITEMS_PER_LANE,
  CAPYTORIO_BELT_MAX_ITEMS_PER_TILE,
  CAPYTORIO_DRILL_OUTPUT_CAP,
  MAX_CAPYTORIO_BLUEPRINT_LIBRARY,
  MAX_CAPYTORIO_SPILLED_ITEMS,
  MAX_CAPYTORIO_UNDO_HISTORY,
  MAX_RECENT_CAPYTORIO_TOOLS,
  getCapytorioPlacementAnchor,
  getCapytorioToolFootprint,
  isCapytorioModuleItem,
  resolveCapytorioPlaceableSpec,
  tileKey,
  type CapytorioPlaceableSpec,
  type CapytorioPlaceableToolId,
};

const EMPTY_TRIGGER_UNLOCKS: CapytorioTriggerUnlockResult[] = [];

function hasTechScienceCost(tech: CapytorioTechSpec): boolean {
  const cost = tech.cost;
  for (const k in cost) {
    if (Object.prototype.hasOwnProperty.call(cost, k) && (cost[k as CapytorioItemId] ?? 0) > 0) {
      return true;
    }
  }
  return false;
}

export interface SmartBeltDragSession {
  toolId: string;
  allowPlace: boolean;
  autoCraft?: boolean;
  autoUnderground?: boolean;
  startGx: number;
  startGz: number;
  cursorGx: number;
  cursorGz: number;
  startBeltDir: CapytorioDirection | null;
  originHandled: boolean;
  flowMode: SmartBeltDragFlowMode;
  lastTravelDir: CapytorioDirection | null;
  placedCount: number;
  reorientedCount: number;
  touchedKeys?: Set<string>;
  lastStepHadBelt?: boolean;
}

export interface CapytorioSmartPlacementPreview {
  dir: CapytorioDirection;
  anchorGx: number;
  anchorGz: number;
  width: number;
  height: number;
  tunnelRole: 'input' | 'output';
  tunnelPartner: CapytorioMachine | null;
}

export interface SmartBeltDragStepResult {
  changed: boolean;
  placedDelta: number;
  reorientedDelta: number;
  appliedDir: CapytorioDirection;
  changedTiles: Array<{ gx: number; gz: number; kind: 'place' | 'reorient' }>;
}

export interface SmartUndergroundBeltDragSession {
  toolId: CapytorioItemId;
  autoCraft: boolean;
  maxSpan: number;
  anchorEntryGx: number;
  anchorEntryGz: number;
  entryPlaced: boolean;
  startBeltDir: CapytorioDirection | null;
  flowDir: CapytorioDirection;
  travelDir: CapytorioDirection | null;
  currentExitGx: number | null;
  currentExitGz: number | null;
  currentExitReplacedBelt: { toolId: string; dir: CapytorioDirection } | null;
  removedIntermediates: Array<{ gx: number; gz: number; toolId: string; dir: CapytorioDirection }>;
  placedCount: number;
}

export interface SmartUndergroundPipeDragSession {
  toolId: CapytorioItemId;
  autoCraft: boolean;
  maxSpan: number;
  anchorEntryGx: number;
  anchorEntryGz: number;
  entryPlaced: boolean;
  anchoredOnExistingEntry: boolean;
  existingEntryLocked: boolean;
  entryDir: CapytorioDirection;
  travelDir: CapytorioDirection | null;
  currentExitGx: number | null;
  currentExitGz: number | null;
  currentExitReplacedPipe: boolean;
  removedIntermediatePipes: Array<{ gx: number; gz: number }>;
  placedCount: number;
}

export type CapytorioBeltCurveShape = 'straight' | 'curve_from_left' | 'curve_from_right';
export type CapytorioInserterPhase = 'idle_pickup' | 'reaching' | 'carrying' | 'returning';

export const BELT_LANE_OFFSET_M = 0.49;
export const BELT_SIDE_GLIDE_SEAM_DIST_M = CAPYTORIO_TILE_SIZE * 0.5 - BELT_LANE_OFFSET_M; // 0.76m
export const BELT_CURVE_INNER_RADIUS_M = CAPYTORIO_TILE_SIZE * 0.5 - BELT_LANE_OFFSET_M; // 0.76m
export const BELT_CURVE_OUTER_RADIUS_M = CAPYTORIO_TILE_SIZE * 0.5 + BELT_LANE_OFFSET_M; // 1.74m
export const BELT_CURVE_INNER_ARC_M = (Math.PI * 0.5) * BELT_CURVE_INNER_RADIUS_M; // ~1.194m
export const BELT_CURVE_OUTER_ARC_M = (Math.PI * 0.5) * BELT_CURVE_OUTER_RADIUS_M; // ~2.733m

export const CAPYTORIO_BELT_ITEM_SPACING_M = CAPYTORIO_TILE_SIZE / CAPYTORIO_BELT_ITEMS_PER_LANE; // 0.625m
export const CAPYTORIO_BELT_HALF_ITEM_M = CAPYTORIO_BELT_ITEM_SPACING_M * 0.5; // 0.3125m

export const CAPYTORIO_BELT_SURFACE_Y = 0.28;

export interface CapytorioBeltItem {
  uid?: number;
  item: CapytorioItemId;
  quality?: CapytorioQualityId;
  progress: number; // 0..1 along tile direction (straight or curve arc)
  lane?: 0 | 1; // 0 = left track (-X local), 1 = right track (+X local)
  squish?: number; // Legacy field retained as 0 for save compatibility (items stay rigid on belts)
  edgeProgress?: number; // 0..1 overhang progress off an open belt end (when beltEndSpillEnabled)
  stackCount?: number; // 1..4 vertical belt stack height (omitted when 1 for compact v7 saves)
  spoilage01?: number; // 0..1 remaining freshness for spoilable Swamp World items (omitted for non-spoilables)
  splitterSide?: 0 | 1; // 0 = left belt half, 1 = right belt half inside a 2x1 splitter
  splitterRouted?: boolean; // true once item crossed splitter midpoint and was assigned its exit side
  /** Transient (not serialized): remaining lateral offset (m) in target local X while gliding from a perpendicular side-feeder. */
  sideGlideX?: number;
  /** Transient (not serialized): remaining longitudinal offset (m) in target local Z while settling from a side-feeder. */
  sideGlideZ?: number;
  /** Transient (not serialized): source feeder lane (0 | 1) for exact bumper-to-bumper feeder clearance during side-load glide. */
  sideGlideFromLane?: 0 | 1;
  /** Transient (not serialized): simTickCounter when side-load transfer occurred, preventing same-tick double-stepping. */
  sideGlideTick?: number;
  /** Transient (not serialized): previous splitter half (0 | 1) for smooth lateral cross-over interpolation inside sorting hood. */
  splitterPrevSide?: 0 | 1;
}

export interface CapytorioSpilledItem {
  uid: number;
  item: CapytorioItemId;
  lx: number; // Local X relative to CAPYTORIO_WORLD_ORIGIN_X
  y: number; // World height above Capytorio ground plane (0 = resting on meadow)
  lz: number; // Local Z relative to CAPYTORIO_WORLD_ORIGIN_Z
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  vrx: number;
  vrz: number;
  squish: number; // 0..1 elastic landing bounce squish
  settled: boolean;
  ageSec: number;
  /** True for stolen items popped off Sausage Dogs: guaranteed dry-ground landing & immune to spill eviction. */
  isProtectedRecovery?: boolean;
  /** Brief grace period so freshly dropped oranges visibly bounce before walk-over pickup. */
  pickupGraceSec?: number;
  /** Source belt ID when spilled off a dead-end belt lip so it won't immediately re-snap onto the same belt. */
  originBeltId?: number;
}

export interface CapytorioFactoryExtensions {
  railNetwork?: CapytorioRailNetworkHandle;
  railPlanner?: CapytorioRailPlannerHandle;
  vehicleSystem?: CapytorioVehicleSystemHandle;
  sausageDogSystem?: CapytorioSausageDogSystemHandle;
  spacePlatformEngine?: CapytorioSpacePlatformEngineHandle;
  orbitalLogistics?: CapytorioOrbitalLogisticsHandle;
  triggerTechs?: CapytorioTriggerTechsHandle;
  lavaWorldKernel?: CapytorioLavaWorldKernelHandle;
  zappyWorldKernel?: CapytorioZappyWorldKernelHandle;
  swampWorldKernel?: CapytorioSwampWorldKernelHandle;
  penguinWorldKernel?: CapytorioPenguinWorldKernelHandle;
}

export type CapytorioSplitterPriority = 'left' | 'none' | 'right';
export type CapytorioInserterFilterMode = 'whitelist' | 'blacklist';
export type CapytorioInserterSpoilPriority = 'none' | 'spoiled_first' | 'freshest_first';

export interface CapytorioEntitySettingsClipboard {
  sourceType: 'assembler' | 'splitter' | 'inserter' | 'chest' | 'pump' | 'combinator';
  sourceVariantId?: CapytorioItemId;
  sourceLabel: string;
  recipeId?: CapytorioRecipeId;
  modules?: CapytorioItemId[];
  splitterInputPriority?: CapytorioSplitterPriority;
  splitterOutputPriority?: CapytorioSplitterPriority;
  splitterFilterItem?: CapytorioItemId | null;
  inserterFilterMode?: CapytorioInserterFilterMode;
  inserterFilters?: CapytorioItemId[];
  inserterStackLimit?: number | null;
  inserterSpoilPriority?: CapytorioInserterSpoilPriority;
  pumpFilterFluidId?: CapytorioFluidId | null;
  chestSlotLimit?: number | null;
  logisticConfig?: LogisticChestConfig;
  flipped?: boolean;
  circuitBehavior?: EntityCircuitBehavior;
  constantConfig?: ConstantCombinatorConfig;
  arithmeticConfig?: ArithmeticCombinatorConfig;
  deciderConfig?: DeciderCombinatorConfig;
  selectorConfig?: SelectorCombinatorConfig;
}

export interface CapytorioCraftQueueItem {
  uid: number;
  kind: 'recipe';
  recipeId?: CapytorioRecipeId;
  resultId: string;
  resultName: string;
  resultCountPerBatch: number;
  batchesTotal: number;
  batchesRemaining: number;
  craftTimeSec: number;
  progress: number;
  isIntermediate: boolean;
  parentUid?: number;
  reservedPerBatch: Array<{ item: CapytorioItemId; count: number }>;
  /** Extra intermediate units produced by batch rounding to deliver to pocket upon completion */
  surplusToPocket?: number;
  /** Completed intermediate items currently held for this root job (refunded on cancel) */
  heldIntermediates?: Partial<Record<CapytorioItemId, number>>;
}

export interface CapytorioMachine {
  id: number;
  type: CapytorioMachineType;
  variantItemId?: CapytorioItemId;
  tierMult?: number;
  gx: number;
  gz: number;
  dir: CapytorioDirection;
  flipped?: boolean;
  turretDir8?: CapytorioDir8;
  recipeId?: CapytorioRecipeId;
  craftProgress: number;
  productivityProgress: number;
  fuelTimer: number;
  armSwing: number; // 0 (pickup side) .. 1 (drop side) inserter visual arm progress
  armExtend?: number; // 0..1 inserter reach/retract extension
  inserterPhase?: CapytorioInserterPhase;
  pickupLane?: 0 | 1;
  pickupLocalX?: number;
  pickupLocalZ?: number;
  dropLocalX?: number;
  dropLocalZ?: number;
  targetBeltUid?: number;
  holdingItem: CapytorioItemId | null;
  inserterHeldCount?: number;
  holdingSpoilage01?: number;
  splitterToggle: number;
  splitterHeroToggle?: number;
  splitterInputToggle?: number;
  splitterInputPriority?: CapytorioSplitterPriority;
  splitterOutputPriority?: CapytorioSplitterPriority;
  splitterFilterItem?: CapytorioItemId | null;
  inserterFilterMode?: CapytorioInserterFilterMode;
  inserterFilters?: CapytorioItemId[];
  inserterStackLimit?: number | null;
  inserterSpoilPriority?: CapytorioInserterSpoilPriority;
  pumpFilterFluidId?: CapytorioFluidId | null;
  fluidOutputScale?: number;
  chestSlotLimit?: number | null;
  manualDepositHold?: boolean;
  modules?: CapytorioItemId[];
  integrity?: number; // 0..100 structural condition (restored by repair_pack)
  integrity01?: number; // 0.25..1.0 reversible Space Platform asteroid impact wear (restored by repair_pack/bots)
  frozen?: boolean; // True on Penguin World when < 30 C without orthogonal heated Heat pipe
  overclockTimer?: number; // Seconds of +20% maintenance tune-up boost from repair_pack
  powerNetworkId?: number;
  powerSatisfaction01?: number;
  accumulatorEnergyMj?: number;
  scienceDrainRemainder?: number;
  scienceDrainByPack?: Partial<Record<CapytorioItemId, number>>;
  fluidBoxes?: CapytorioFluidBoxState[];
  fluidSegmentIds?: number[];
  steamSupplyMw?: number;
  hasSteamConnection?: boolean;
  lastBoilerLoad01?: number;
  quality?: CapytorioQualityId;
  qualityLevel?: number;
  recipeQuality?: CapytorioQualityId;
  temperatureC?: number;
  heatNeighborBonus?: number;
  constantConfig?: ConstantCombinatorConfig;
  arithmeticConfig?: ArithmeticCombinatorConfig;
  deciderConfig?: DeciderCombinatorConfig;
  selectorConfig?: SelectorCombinatorConfig;
  circuitBehavior?: EntityCircuitBehavior;
  circuitEnabled?: boolean;
  lampColorHex?: number;
  powerSwitchClosed?: boolean;
  speakerConfig?: SpeakerConfig;
  speakerActive?: boolean;
  displayPanelConfig?: DisplayPanelConfig;
  activeDisplayIcon?: string;
  activeDisplayLabel?: string;
  logisticConfig?: LogisticChestConfig;
  depleted?: boolean;
  markedForDeconstruction?: boolean;
  markedUpgradeVariant?: CapytorioItemId | null;
  markedUpgradeQuality?: CapytorioQualityId | null;
  gateOpen01?: number;
  turretAimYaw?: number;
  turretCooldownSec?: number;
  turretFiringTimer?: number;
  turretAudioCooldownSec?: number;
  turretTargetDogId?: number | null;
  turretShooCount?: number;
  turretMagShotsLeft?: number;
  turretLoadedAmmoKey?: CapytorioItemId;
  landMineArmTimerSec?: number;
  siloState?: CapytorioRocketSiloState;
  orbitalRequests?: CapytorioOrbitalRequest[];
  tileKeyCached?: string;
  // Runtime-only topology caches (never serialized; invalidated when topologyRevision changes)
  _simTopoRev?: number;
  _cachedBeltCurveRev?: number;
  _cachedBeltCurve?: CapytorioBeltCurveShape;
  _cachedBeltSlopeRev?: number;
  _cachedBeltSlopeSpeedMult?: number;
  _cachedBeltBucketGrowth01?: number;
  _cachedFrontTarget?: CapytorioMachine | null;
  _cachedFrontCurve?: CapytorioBeltCurveShape;
  _cachedIsContinuousBeltFront?: boolean;
  _cachedFrontSplitterSide?: 0 | 1;
  _cachedEjectTarget?: CapytorioMachine | null;
  _cachedEjectEdgeGx?: number;
  _cachedEjectEdgeGz?: number;
  _cachedOreGx?: number;
  _cachedOreGz?: number;
  _cachedOreResource?: CapytorioItemId | null;
  _cachedPrimaryOreResource?: CapytorioItemId | null;
  _cachedSplitterLeftOut?: CapytorioMachine | null;
  _cachedSplitterRightOut?: CapytorioMachine | null;
  _cachedSplitterLeftGx?: number;
  _cachedSplitterLeftGz?: number;
  _cachedSplitterRightGx?: number;
  _cachedSplitterRightGz?: number;
  _cachedSplitterLeftOutCont?: boolean;
  _cachedSplitterRightOutCont?: boolean;
  _cachedSplitterLeftOutSide?: 0 | 1;
  _cachedSplitterRightOutSide?: 0 | 1;
  _cachedTunnelRole?: 'input' | 'output';
  _cachedTunnelPartner?: CapytorioMachine | null;
  _cachedTunnelExit?: CapytorioMachine | null;
  _cachedTunnelAfterExit?: CapytorioMachine | null;
  _simTunnelSteppedTick?: number;
  _cachedInsSrc?: CapytorioMachine | null;
  _cachedInsDst?: CapytorioMachine | null;
  _cachedInsSrcLandingPad?: boolean;
  _cachedInsDstLandingPad?: boolean;
  _cachedInsDropLocalX?: number;
  _cachedInsDropLocalZ?: number;
  // Runtime-only Factorio-style entity sleep/wake & transport-line membership (never serialized)
  _simAwake?: boolean;
  _simIdleTicks?: number;
  _simBeltLineIdx?: number;
  _simSleepInCount?: number;
  _simSleepOutCount?: number;
  activeFuelItemId?: CapytorioItemId | null;
  circuitIsWorking?: boolean;
  circuitRecipeFinishedPulse?: boolean;
  inputBuffer: Partial<Record<CapytorioItemId, number>>;
  outputBuffer: Partial<Record<CapytorioItemId, number>>;
  beltItems: CapytorioBeltItem[];
}

export interface CapytorioSimulationEfficiencyStats {
  totalStepMachines: number;
  awakeMachines: number;
  sleepingMachines: number;
  sleepingPct: number;
  beltLineCount: number;
  awakeBeltLines: number;
  pollutionUnits: number;
  pollutionRatePerMin: number;
  pollutionRadiusTiles: number;
}

interface CapytorioBeltTransportLine {
  /** Belt tiles ordered strictly downstream-to-upstream (index 0 is head/exit, last is tail/entry). */
  tiles: CapytorioMachine[];
  sleeping: boolean;
  idleTicks: number;
}

export interface CapytorioResourceTile {
  gx: number;
  gz: number;
  resource: CapytorioItemId;
  richness: number;
}

export interface CapytorioMilestoneStatus {
  id: string;
  label: string;
  hint: string;
  completed: boolean;
}

export { CAPYTORIO_SAVE_ENVELOPE_FORMAT, CAPYTORIO_SAVE_ENVELOPE_VERSION };
export type {
  CapytorioSaveEnvelope,
  CapytorioSharedPlayerState,
  CapytorioSurfaceSnapshot,
};
export type CapytorioSerializedState = CapytorioSaveEnvelope;

export interface CapytorioTileItemCount {
  item: CapytorioItemId;
  count: number;
}

export interface CapytorioInspectedMachineDetail {
  gx: number;
  gz: number;
  width: number;
  height: number;
  type: CapytorioMachineType;
  variantItemId?: CapytorioItemId;
  name: string;
  shortName: string;
  dir: CapytorioDirection;
  turretDir8?: CapytorioDir8;
  flipped?: boolean;
  canFlip?: boolean;
  tierMult: number;
  colorHex: number;
  status: 'Working' | 'Idle' | 'No Power' | 'No Fuel' | 'Full' | 'No Resource';
  powerDemandMw: number;
  powerSupplyMw: number;
  powerNetworkId?: number;
  powerSatisfaction01?: number;
  poleSupplyArea?: string;
  poleWireReach?: number;
  accumulatorEnergyMj?: number;
  accumulatorCapacityMj?: number;
  fluidBoxes?: CapytorioFluidBoxUiSnapshot[];
  pumpFilterFluidId?: CapytorioFluidId | null;
  hasSteamConnection?: boolean;
  undergroundPipePartner?: {
    gx: number;
    gz: number;
    spanTiles: number;
    dir: CapytorioDirection;
  } | null;
  recipeId?: CapytorioRecipeId;
  recipeName?: string;
  craftProgress: number;
  fuelTimer: number;
  holdingItem: CapytorioItemId | null;
  splitterInputPriority?: CapytorioSplitterPriority;
  splitterOutputPriority?: CapytorioSplitterPriority;
  splitterFilterItem?: CapytorioItemId | null;
  inserterFilterMode?: CapytorioInserterFilterMode;
  inserterFilters?: CapytorioItemId[];
  inserterStackLimit?: number | null;
  inserterSpoilPriority?: CapytorioInserterSpoilPriority;
  inserterMaxStack?: number;
  inserterReach?: 1 | 2;
  inserterDropLaneLabel?: InserterDropLaneBadge;
  chestSlotLimit?: number | null;
  chestCapacityItems?: number;
  inputTotal: number;
  inputCapacity?: number;
  outputTotal: number;
  outputCapacity?: number;
  inputBuffer: Partial<Record<CapytorioItemId, number>>;
  outputBuffer: Partial<Record<CapytorioItemId, number>>;
  beltItemCount: number;
  beltCapacity: number;
  beltLeftLaneCount: number;
  beltRightLaneCount: number;
  beltLeftLaneCapacity: number;
  beltRightLaneCapacity: number;
  beltCurveShape: CapytorioBeltCurveShape;
  beltSpeedItemsPerSec: number;
  beltItemsByType: CapytorioTileItemCount[];
  beltNetwork?: BeltNetworkInspectorSummary;
  moduleSlots?: number;
  modules?: CapytorioItemId[];
  integrity?: number;
  overclockTimer?: number;
  beeportFleetCount?: number;
  isStorageChest?: boolean;
  isFunctionalInserter?: boolean;
  isResearchLab?: boolean;
  isFuelGenerator?: boolean;
  isElectricPole?: boolean;
  quality?: CapytorioQualityId;
  recipeQuality?: CapytorioQualityId;
  temperatureC?: number;
  heatNeighborBonus?: number;
  heatLinkedReactors?: number;
  heatOutputMw?: number;
  circuitEnabled?: boolean;
  lampColorHex?: number;
  powerSwitchClosed?: boolean;
  speakerConfig?: SpeakerConfig;
  speakerActive?: boolean;
  displayPanelConfig?: DisplayPanelConfig;
  activeDisplayIcon?: string;
  activeDisplayLabel?: string;
  constantConfig?: ConstantCombinatorConfig;
  arithmeticConfig?: ArithmeticCombinatorConfig;
  deciderConfig?: DeciderCombinatorConfig;
  selectorConfig?: SelectorCombinatorConfig;
  circuitBehavior?: EntityCircuitBehavior;
  hasCircuitWire?: boolean;
  logisticConfig?: LogisticChestConfig;
  circuitSignals?: Record<string, number>;
  siloState?: CapytorioRocketSiloState & { payloadWeightGrams: number };
  orbitalRequests?: CapytorioOrbitalRequest[];
  cargoCluster?: CapytorioCargoPadClusterInfo | null;
  spacePlatformSnapshot?: CapytorioSpacePlatformSnapshot | null;
}

export type CapytorioTileInspectionKind =
  | 'machine'
  | 'resource'
  | 'tree'
  | 'spilled'
  | 'beacon'
  | 'terrain'
  | 'train'
  | 'vehicle'
  | 'train_stop'
  | 'rail_signal'
  | 'kennel';

export interface CapytorioInspectedTurretSummary {
  kind:
    | 'gun_turret'
    | 'laser_turret'
    | 'flamethrower_turret'
    | 'rocket_turret'
    | 'tesla_turret'
    | 'artillery_turret'
    | 'railgun_turret';
  ammoItem: CapytorioItemId | null;
  ammoCount: number;
  inventorySize: number;
  ammoStackSize: number;
  fluidId: CapytorioFluidId | null;
  fluidAmount: number;
  fluidBufferCapacity: number;
  powerOk: boolean;
  shooCount: number;
  rangeTiles: number;
  minRangeTiles: number;
}

export interface CapytorioDrillResourceEntry {
  id: CapytorioItemId;
  name: string;
  shortName: string;
  cssColor: string;
  remaining: number;
  initialTotal: number;
  tileCount: number;
  isFluid: boolean;
}

export interface CapytorioDrillResourceTileCell {
  dx: number;
  dz: number;
  gx: number;
  gz: number;
  inFootprint: boolean;
  isInspectedTile: boolean;
  resourceId: CapytorioItemId | null;
  cssColor: string | null;
  remaining: number;
  initialAmount: number;
  remFrac: number;
  depleted: boolean;
}

export interface CapytorioDrillResourcesSummary {
  areaWidth: number;
  areaHeight: number;
  footprintWidth: number;
  footprintHeight: number;
  totalRemaining: number;
  totalInitial: number;
  activeTileCount: number;
  totalOreTileCount: number;
  inspectedTile: {
    gx: number;
    gz: number;
    resourceId: CapytorioItemId | null;
    name: string | null;
    shortName: string | null;
    cssColor: string | null;
    remaining: number;
    initialAmount: number;
    depleted: boolean;
    isFluid: boolean;
  };
  expectedResources: CapytorioDrillResourceEntry[];
  gridWidth: number;
  gridHeight: number;
  tiles: CapytorioDrillResourceTileCell[];
}

export interface CapytorioTileInspection {
  gx: number;
  gz: number;
  key: string;
  primaryKind: CapytorioTileInspectionKind;
  title: string;
  subtitle: string;
  machine: CapytorioInspectedMachineDetail | null;
  train?: CapytorioTrainState | null;
  vehicle?: CapytorioVehicleState | null;
  trainStop?: CapytorioTrainStopState | null;
  trainStopTelemetry?: {
    assignedCount: number;
    stoppedTrainId: number | null;
    effectiveLimit: number;
    effectivePriority: number;
  } | null;
  railSignal?: CapytorioRailSignalState | null;
  kennel?: CapytorioSausageDogKennelState | null;
  kennelChest?: {
    kennelId: number;
    storedTotal: number;
    softLimit: number;
    isFull: boolean;
    isOverfilled: boolean;
    fillPct: number;
    visualScale: number;
    items: CapytorioTileItemCount[];
  } | null;
  turret?: CapytorioInspectedTurretSummary | null;
  resource: {
    id: CapytorioItemId;
    name: string;
    shortName: string;
    remaining: number;
    cssColor: string;
    harvestAmount: number;
    handMinable: boolean;
    blockReason?: string | null;
  } | null;
  drillResources?: CapytorioDrillResourcesSummary | null;
  tree: {
    name: string;
    yieldItem: CapytorioItemId;
    yieldCount: number;
  } | null;
  spilledItems: CapytorioTileItemCount[];
  spilledTotalCount: number;
  isBeacon: boolean;
  landingPad: {
    powerSupplyMw: number;
    storedTotal: number;
    capacity: number;
    items: CapytorioTileItemCount[];
  } | null;
  electricNetwork?: ElectricNetworkInfoSnapshot | null;
  terrainName: string;
  terrainBadge?: string;
  liquidKind?: CapytorioLiquidKind;
  factorioTileName?: string;
  actionHint: string;
}

export type CapytorioClipboardToolState =
  | 'off'
  | 'select_copy'
  | 'select_cut'
  | 'select_deconstruct'
  | 'paste';

export interface CapytorioDeconstructFilters {
  buildings: boolean;
  trees: boolean;
  groundItems: boolean;
}

export interface CapytorioDeconstructResult {
  demolishedBuildings: number;
  choppedTrees: number;
  collectedGroundItems: number;
  totalCount: number;
}
export type CapytorioSelectionShape = 'box' | 'lasso';

export interface CapytorioBlueprintEntry {
  dx: number;
  dz: number;
  toolId: string;
  baseType: CapytorioMachineType;
  dir: CapytorioDirection;
  turretDir8?: CapytorioDir8;
  flipped?: boolean;
  quality?: CapytorioQualityId;
  tunnelType?: 'input' | 'output';
  recipeId?: CapytorioRecipeId;
  recipeQuality?: CapytorioQualityId;
  splitterInputPriority?: CapytorioSplitterPriority;
  splitterOutputPriority?: CapytorioSplitterPriority;
  splitterFilterItem?: CapytorioItemId | null;
  filterQuality?: CapytorioQualityId;
  inserterFilterMode?: CapytorioInserterFilterMode;
  inserterFilters?: CapytorioItemId[];
  inserterFilterQualities?: Array<CapytorioQualityId | undefined>;
  inserterStackLimit?: number | null;
  inserterSpoilPriority?: CapytorioInserterSpoilPriority;
  pumpFilterFluidId?: CapytorioFluidId | null;
  chestSlotLimit?: number | null;
  manualDepositHold?: boolean;
  modules?: CapytorioItemId[];
  moduleQualities?: Array<CapytorioQualityId | undefined>;
  constantConfig?: ConstantCombinatorConfig;
  arithmeticConfig?: ArithmeticCombinatorConfig;
  deciderConfig?: DeciderCombinatorConfig;
  selectorConfig?: SelectorCombinatorConfig;
  circuitBehavior?: EntityCircuitBehavior;
  logisticConfig?: LogisticChestConfig;
  speakerConfig?: SpeakerConfig;
  displayPanelConfig?: DisplayPanelConfig;
  powerSwitchClosed?: boolean;
  lampColorMode?: number;
  stationName?: string;
  stationLimit?: number;
  stationPriority?: number;
  stationColor?: FactorioRgbaColor;
  logisticSectionsMeta?: CapytorioBlueprintLogisticSectionMeta[];
}

export interface CapytorioSavedBlueprint {
  id: string;
  label: string;
  sourceMode: 'copy' | 'cut' | 'import' | 'preset';
  createdAt: number;
  width: number;
  height: number;
  entries: CapytorioBlueprintEntry[];
  rails?: CapytorioBlueprintRailEntry[];
  wires?: CapytorioBlueprintWireEntry[];
  tiles?: CapytorioBlueprintTileEntry[];
  schedules?: CapytorioBlueprintScheduleEntry[];
  snapToGrid?: CapytorioBlueprintSnapToGrid;
  parameters?: CapytorioBlueprintParameterSpec[];
  /** Preserves nested `blueprint_book` folder path segments on import/export round-trip. */
  bookPath?: string[];
}

export interface CapytorioBlueprintClipboard {
  mode: 'copy' | 'cut';
  entries: CapytorioBlueprintEntry[];
  canUndoCut: boolean;
  blueprintId?: string | null;
  label?: string;
  rails?: CapytorioBlueprintRailEntry[];
  wires?: CapytorioBlueprintWireEntry[];
  tiles?: CapytorioBlueprintTileEntry[];
  schedules?: CapytorioBlueprintScheduleEntry[];
  snapToGrid?: CapytorioBlueprintSnapToGrid;
  parameters?: CapytorioBlueprintParameterSpec[];
}

export interface CapytorioBlueprintPlacementCheck {
  entry: CapytorioBlueprintEntry;
  gx: number;
  gz: number;
  valid: boolean;
  reason?: 'occupied' | 'needs_ore' | 'no_stock';
}

export interface CapytorioMachineUndoSnapshot {
  gx: number;
  gz: number;
  toolId: string;
  baseType: CapytorioMachineType;
  dir: CapytorioDirection;
  turretDir8?: CapytorioDir8;
  flipped?: boolean;
  recipeId?: CapytorioRecipeId;
  recipeQuality?: CapytorioQualityId;
  splitterInputPriority?: CapytorioSplitterPriority;
  splitterOutputPriority?: CapytorioSplitterPriority;
  splitterFilterItem?: CapytorioItemId | null;
  inserterFilterMode?: CapytorioInserterFilterMode;
  inserterFilters?: CapytorioItemId[];
  inserterStackLimit?: number | null;
  inserterSpoilPriority?: CapytorioInserterSpoilPriority;
  pumpFilterFluidId?: CapytorioFluidId | null;
  chestSlotLimit?: number | null;
  manualDepositHold?: boolean;
  modules?: CapytorioItemId[];
  constantConfig?: ConstantCombinatorConfig;
  arithmeticConfig?: ArithmeticCombinatorConfig;
  deciderConfig?: DeciderCombinatorConfig;
  selectorConfig?: SelectorCombinatorConfig;
  circuitBehavior?: EntityCircuitBehavior;
  logisticConfig?: LogisticChestConfig;
  integrity?: number;
  inputBuffer: Partial<Record<CapytorioItemId, number>>;
  outputBuffer: Partial<Record<CapytorioItemId, number>>;
  beltItems: CapytorioBeltItem[];
  holdingItem: CapytorioItemId | null;
  inserterHeldCount?: number;
  inserterPhase?: CapytorioInserterPhase;
}

export interface CapytorioTileDelta {
  gx: number;
  gz: number;
  before: CapytorioMachineUndoSnapshot | null;
  after: CapytorioMachineUndoSnapshot | null;
}

export interface CapytorioRailUndoDelta {
  entityKind: 'rail' | 'ramp' | 'support';
  action: 'place' | 'remove';
  gx: number;
  gz: number;
  dir16: number;
  elevated: boolean;
  railKind?: CapytorioRailSegmentKind;
  curveEndDir16?: number;
  railCost?: number;
  consumedPocket: boolean;
}

export interface CapytorioHistoryEntry {
  label: string;
  deltas: CapytorioTileDelta[];
  railDeltas?: CapytorioRailUndoDelta[];
}

export interface CapytorioUiSnapshot {
  machineCount: number;
  powerSupplyMw: number;
  powerDemandMw: number;
  powerEfficiency: number;
  unpoweredMachineCount: number;
  solarOutput01: number;
  selectedTool: string;
  inspectPipetteMode?: boolean;
  selectedDir: CapytorioDirection;
  selectedTurretDir8?: CapytorioDir8;
  selectedFlipped: boolean;
  selectedRecipeId: CapytorioRecipeId;
  selectedRecipeQuality?: CapytorioQualityId;
  maxUnlockedQuality?: CapytorioQualityId;
  recentTools: string[];
  harvestedTreeCount: number;
  inspectedMachine: {
    gx: number;
    gz: number;
    type: CapytorioMachineType;
    variantItemId?: CapytorioItemId;
    dir: CapytorioDirection;
    turretDir8?: CapytorioDir8;
    flipped?: boolean;
    canFlip?: boolean;
    recipeId?: CapytorioRecipeId;
    craftProgress: number;
    fuelTimer: number;
    beltItemCount: number;
    inputTotal: number;
    inputCapacity?: number;
    outputTotal: number;
    outputCapacity?: number;
    inputBuffer: Partial<Record<CapytorioItemId, number>>;
    outputBuffer: Partial<Record<CapytorioItemId, number>>;
    holdingItem: CapytorioItemId | null;
  } | null;
  inspectedTile: CapytorioTileInspection | null;
  hoveredTileInfo: CapytorioTileInspection;
  hoveredTile: {
    gx: number;
    gz: number;
    resource: CapytorioItemId | null;
    resourceAmount: number;
    hasTree: boolean;
    machineType: CapytorioMachineType | null;
    variantItemId?: CapytorioItemId;
  };
  pocketItems: Partial<Record<CapytorioItemId, number>>;
  landingPadStorage: Partial<Record<CapytorioItemId, number>>;
  landingPadStoredCount: number;
  activeTechId: CapytorioTechId | null;
  activeTechName: string;
  activeTechProgress: number;
  activeTechIsTrigger?: boolean;
  activeTechTriggerLabel?: string;
  triggerProgress?: Record<string, number>;
  unlockedTechs: CapytorioTechId[];
  unlockedRecipes: CapytorioRecipeId[];
  rocketLaunches: number;
  researchProductivityLevel?: number;
  repeatableTechLevels?: Record<string, number>;
  researchQueue?: CapytorioTechId[];
  hasReadyRocketSilo?: boolean;
  spacePlatforms?: CapytorioSpacePlatformSnapshot[];
  remoteView?: CapytorioRemoteViewUiSnapshot;
  surfaceId?: CapytorioSurfaceId;
  totalProduced: number;
  score: number;
  craftSpeedBonus: number;
  beltSpeedMultiplier: number;
  productivityBonus: number;
  milestones: CapytorioMilestoneStatus[];
  milestonesCompletedCount: number;
  spilledItemCount: number;
  beltEndSpillEnabled: boolean;
  freeBuildMode: boolean;
  clipboard: {
    toolState: CapytorioClipboardToolState;
    selectionShape: CapytorioSelectionShape;
    mode: 'copy' | 'cut' | null;
    count: number;
    canUndoCut: boolean;
    previewCount: number;
    activeBlueprintId: string | null;
    activeBlueprintLabel: string | null;
    libraryCount: number;
    hasRememberedSelection: boolean;
    pasteAnchor: { gx: number; gz: number } | null;
    deconstructFilters: CapytorioDeconstructFilters;
    pendingParameters?: CapytorioBlueprintParameterSpec[];
  };
  history: {
    canUndo: boolean;
    canRedo: boolean;
    undoCount: number;
    redoCount: number;
    nextUndoLabel: string | null;
    nextRedoLabel: string | null;
  };
  blueprintLibrary: CapytorioSavedBlueprint[];
  presetBlueprints: CapytorioSavedBlueprint[];
  altModeEnabled: boolean;
  entitySettingsClipboard: {
    sourceType: CapytorioEntitySettingsClipboard['sourceType'];
    sourceLabel: string;
  } | null;
  mapGen: CapytorioMapGenConfig;
  botNetwork?: BotNetworkSnapshot;
  equipmentGrid?: PersonalEquipmentGridState;
  equipmentEffects?: PersonalEquipmentGridEffects;
  circuitWireCount?: number;
  fallenTreeCount?: number;
  fallenOrangeCount?: number;
  sausageDogCount?: number;
  craftingQueue: Array<{
    uid: number;
    kind: 'recipe';
    resultId: string;
    resultName: string;
    remainingCount: number;
    batchesRemaining: number;
    progress: number;
    isIntermediate: boolean;
  }>;
  railDir16: number;
  railElevatedLayer: boolean;
  railElevatedUnlocked: boolean;
  hasRailPlannerPreview: boolean;
  railPreviewSegments: number;
  railPreviewRamps: number;
  railPreviewSupports: number;
  railPreviewValid: boolean;
  railPreviewIsGhost: boolean;
  railPreviewAffordable: boolean;
  railPreviewReason: string | null;
  railGhostLocked: boolean;
  railGhostCount: number;
  beltPlanner: BeltPlannerUiSnapshot;
  hasEnterableVehicle: boolean;
  hasEnterableTrain: boolean;
  peacefulSausageDogs: boolean;
  railNetwork: CapytorioRailNetworkSnapshot | null;
  vehicleSystem: CapytorioVehicleSystemSnapshot | null;
  sausageDogs: CapytorioSausageDogSnapshot | null;
  embarkedVehicle: CapytorioVehicleState | null;
  embarkedTrain: CapytorioTrainState | null;
  embarkedTrainFuelPct: number;
  embarkedTrainCanCouple: boolean;
  embarkedTrainCanDecouple: boolean;
  embarkedTrainSteerBias: -1 | 0 | 1;
  embarkedTrainHasUpcomingJunction: boolean;
  nearestBoopDog: { dogId: number; distTiles: number; lx: number; lz: number } | null;
  heroWeaponLoadout?: CapytorioHeroWeaponLoadoutState;
  heroActiveWeaponAmmoCount?: number;
  activeEscortDroneCount?: number;
  activeCombatCloudCount?: number;
  allTrainStops: ReadonlyArray<{
    id: number;
    name: string;
    trainLimit: number;
    priority: number;
    gx: number;
    gz: number;
    enabled: boolean;
  }>;
  allTrainGroups: ReadonlyArray<string>;
  railMapSegments: ReadonlyArray<{
    id: number;
    gx: number;
    gz: number;
    dir16: number;
    elevated: boolean;
  }>;
  goHerePickTrainId: number | null;
}

export interface CapytorioStepCallbacks {
  onTechCompleted?: (
    techId: CapytorioTechId,
    techName: string,
    rewardDna: number,
    rewardCoins: number,
    isRocketLaunch: boolean
  ) => void;
  onMilestoneItem?: (itemId: CapytorioItemId, count: number) => void;
  onMilestoneCompleted?: (id: string, label: string, rewardCoins: number) => void;
  onCraftQueueCompleted?: (itemId: CapytorioItemId, count: number) => void;
  onScoreChanged?: (score: number) => void;
  onTrainBoopHero?: (pushX: number, pushZ: number, trainId: number) => void;
  onTrainWhistle?: (lx: number, lz: number) => void;
  onVehicleHorn?: (lx: number, lz: number, kind: CapytorioVehicleKind) => void;
  onTurretFire?: (
    kind: 'physical' | 'laser' | 'fire' | 'explosion',
    lx: number,
    lz: number
  ) => void;
  onDogHopNipHero?: (dogId: number, lx: number, lz: number) => void;
  onDogYip?: (lx: number, lz: number) => void;
  onDogTunnelWhoosh?: (lx: number, lz: number) => void;
  onDogBoopPop?: (lx: number, lz: number, poppedCount: number) => void;
  onTreeGroundImpact?: (tree: CapytorioFallenTree) => void;
  onSpacePlatformCreated?: (
    surfaceId: string,
    name: string,
    originPlanetId: CapytorioPlanetId
  ) => void;
  onSpacePlatformArrived?: (surfaceId: string, planetId: CapytorioSpaceLocationId) => void;
  onSpaceAgeVictoryReached?: (surfaceId: string, locationId: CapytorioSpaceLocationId) => void;
}

export const DIR_DX: readonly [number, number, number, number] = [0, 1, 0, -1];
export const DIR_DZ: readonly [number, number, number, number] = [-1, 0, 1, 0];
const _inserterPoseScratch: [number, number, number] = [0, 0, 0];

export function worldToCapytorioGridX(wx: number): number {
  return Math.round((wx - CAPYTORIO_WORLD_ORIGIN_X) / CAPYTORIO_TILE_SIZE);
}

export function worldToCapytorioGridZ(wz: number): number {
  return Math.round((wz - CAPYTORIO_WORLD_ORIGIN_Z) / CAPYTORIO_TILE_SIZE);
}

export function capytorioGridToWorldX(gx: number): number {
  return CAPYTORIO_WORLD_ORIGIN_X + gx * CAPYTORIO_TILE_SIZE;
}

export function capytorioGridToWorldZ(gz: number): number {
  return CAPYTORIO_WORLD_ORIGIN_Z + gz * CAPYTORIO_TILE_SIZE;
}

export function capytorioMachineCenterWorldX(gx: number, width: number = 1): number {
  return CAPYTORIO_WORLD_ORIGIN_X + (gx + (width - 1) * 0.5) * CAPYTORIO_TILE_SIZE;
}

export function capytorioMachineCenterWorldZ(gz: number, height: number = 1): number {
  return CAPYTORIO_WORLD_ORIGIN_Z + (gz + (height - 1) * 0.5) * CAPYTORIO_TILE_SIZE;
}

export function capytorioMachineCenterLocalX(gx: number, width: number = 1): number {
  return (gx + (width - 1) * 0.5) * CAPYTORIO_TILE_SIZE;
}

export function capytorioMachineCenterLocalZ(gz: number, height: number = 1): number {
  return (gz + (height - 1) * 0.5) * CAPYTORIO_TILE_SIZE;
}

function isBeltLineFeederType(type: CapytorioMachineType): boolean {
  return type === 'belt' || type === 'splitter' || type === 'tunnel';
}

/**
 * Factorio-accurate orthogonal belt neighbor evaluation:
 * - A transport belt curves 90° ONLY when fed from a single perpendicular side (left OR right)
 *   AND not fed straight from behind (`!backFeed && (leftFeed !== rightFeed)`).
 * - Adding a straight back belt or an opposite side belt dynamically straightens it into a T-merge.
 */
export function getBeltCurveShape(
  machines: ReadonlyMap<string, CapytorioMachine>,
  m: CapytorioMachine
): CapytorioBeltCurveShape {
  if (m.type !== 'belt') return 'straight';
  const fwdDx = DIR_DX[m.dir];
  const fwdDz = DIR_DZ[m.dir];
  const rightDx = -fwdDz;
  const rightDz = fwdDx;

  const backNb = machines.get(tileKey(m.gx - fwdDx, m.gz - fwdDz));
  const backFeed = Boolean(
    backNb &&
      isBeltLineFeederType(backNb.type) &&
      DIR_DX[backNb.dir] === fwdDx &&
      DIR_DZ[backNb.dir] === fwdDz
  );
  if (backFeed) return 'straight';

  const leftNb = machines.get(tileKey(m.gx - rightDx, m.gz - rightDz));
  const leftFeed = Boolean(
    leftNb &&
      isBeltLineFeederType(leftNb.type) &&
      DIR_DX[leftNb.dir] === rightDx &&
      DIR_DZ[leftNb.dir] === rightDz
  );

  const rightNb = machines.get(tileKey(m.gx + rightDx, m.gz + rightDz));
  const rightFeed = Boolean(
    rightNb &&
      isBeltLineFeederType(rightNb.type) &&
      DIR_DX[rightNb.dir] === -rightDx &&
      DIR_DZ[rightNb.dir] === -rightDz
  );

  if (leftFeed && !rightFeed) return 'curve_from_left';
  if (rightFeed && !leftFeed) return 'curve_from_right';
  return 'straight';
}

export function getBeltLaneArcMeters(curve: CapytorioBeltCurveShape, lane: 0 | 1): number {
  if (curve === 'curve_from_left') {
    return lane === 0 ? BELT_CURVE_INNER_ARC_M : BELT_CURVE_OUTER_ARC_M;
  }
  if (curve === 'curve_from_right') {
    return lane === 0 ? BELT_CURVE_OUTER_ARC_M : BELT_CURVE_INNER_ARC_M;
  }
  return CAPYTORIO_TILE_SIZE;
}

/**
 * Exact Factorio-proportional item capacity for a single belt lane:
 * - Straight belt tile: 4 items per lane (8 total per tile)
 * - 90° curved belt inner arc: 2 items
 * - 90° curved belt outer arc: 4 items
 */
export function getBeltLaneCapacity(curve: CapytorioBeltCurveShape, lane: 0 | 1): number {
  const arcMeters = getBeltLaneArcMeters(curve, lane);
  return Math.max(2, Math.floor(arcMeters / CAPYTORIO_BELT_ITEM_SPACING_M + 0.15));
}

/**
 * Evaluates local tile pose `[localX, localZ, tangentYawOffsetRad]` in a machine's local
 * coordinate frame (where forward exit is `-Z`, rear entrance is `+Z`, left is `-X`, right is `+X`)
 * with zero heap allocations.
 */
export function evalBeltItemLocalPose(
  curve: CapytorioBeltCurveShape,
  lane: 0 | 1,
  progress: number,
  outPose: [number, number, number]
): void {
  const halfTile = CAPYTORIO_TILE_SIZE * 0.5;
  const p = progress < 0 ? 0 : progress > 1 ? 1 : progress;

  if (curve === 'straight') {
    outPose[0] = lane === 1 ? BELT_LANE_OFFSET_M : -BELT_LANE_OFFSET_M;
    outPose[1] = (0.5 - p) * CAPYTORIO_TILE_SIZE;
    outPose[2] = 0;
    return;
  }

  const theta = (1 - p) * (Math.PI * 0.5);
  const cosT = Math.cos(theta);
  const sinT = Math.sin(theta);

  if (curve === 'curve_from_left') {
    const r = lane === 0 ? BELT_CURVE_INNER_RADIUS_M : BELT_CURVE_OUTER_RADIUS_M;
    outPose[0] = -halfTile + r * cosT;
    outPose[1] = -halfTile + r * sinT;
    outPose[2] = -theta; // At p=0 (theta=PI/2), heading East (+X) = -PI/2; exits -Z = 0
    return;
  }

  // 'curve_from_right'
  const r = lane === 0 ? BELT_CURVE_OUTER_RADIUS_M : BELT_CURVE_INNER_RADIUS_M;
  outPose[0] = halfTile - r * cosT;
  outPose[1] = -halfTile + r * sinT;
  outPose[2] = theta; // At p=0 (theta=PI/2), heading West (-X) = +PI/2; exits -Z = 0
}

/**
 * Applies any active perpendicular side-load glide offset & smooth yaw transition to an item's
 * evaluated local pose `[localX, localZ, tangentYawOffsetRad]` with zero heap allocations.
 * Returns `smoothTurn` in `[0, 1]` (1 while still aligned with feeder before seam, 0 once merged).
 */
export function applyBeltItemSideGlideToPose(
  bItem: CapytorioBeltItem,
  outPose: [number, number, number]
): number {
  const gx = bItem.sideGlideX;
  if (gx === undefined || (gx <= 1e-4 && gx >= -1e-4)) {
    return 0;
  }
  outPose[0] += gx;
  if (bItem.sideGlideZ !== undefined) {
    outPose[1] += bItem.sideGlideZ;
  }
  const absX = gx < 0 ? -gx : gx;
  const turnT = absX >= BELT_SIDE_GLIDE_SEAM_DIST_M ? 1 : absX / BELT_SIDE_GLIDE_SEAM_DIST_M;
  const smoothTurn = turnT * turnT * (3 - 2 * turnT);
  const feederYaw = gx < 0 ? -Math.PI * 0.5 : Math.PI * 0.5;
  outPose[2] += feederYaw * smoothTurn;
  return smoothTurn;
}

// Terrain generation, hydrology, ore veins, and tree sampling live in ./capytorio/CapytorioTerrainGen.ts
// and are re-exported above to preserve 100% backwards-compatible imports.

function getDefaultTechId(): CapytorioTechId | null {
  const auto = TECH_BY_ID.get('automation');
  if (auto && !auto.researchTrigger && auto.prerequisites.length === 0) {
    return auto.id;
  }
  for (let i = 0; i < CAPYTORIO_TECHS.length; i++) {
    const t = CAPYTORIO_TECHS[i];
    if (!t.researchTrigger && t.prerequisites.length === 0) return t.id;
  }
  return CAPYTORIO_TECHS[0]?.id ?? null;
}

function getDefaultAssemblerRecipeId(): CapytorioRecipeId {
  const ironGear = RECIPE_BY_ID.get('iron_gear_wheel');
  if (ironGear && ironGear.station === 'assembler' && ironGear.unlockedByDefault) {
    return ironGear.id;
  }
  for (let i = 0; i < CAPYTORIO_RECIPES.length; i++) {
    const r = CAPYTORIO_RECIPES[i];
    if (r.station === 'assembler' && r.unlockedByDefault) return r.id;
  }
  return CAPYTORIO_RECIPES[0]?.id ?? 'iron_gear_wheel';
}

export interface CapytorioModuleModifiers {
  speedMult: number;
  powerMult: number;
  prodBonus: number;
  qualityBonus: number;
}

const _moduleModScratch: CapytorioModuleModifiers = {
  speedMult: 1,
  powerMult: 1,
  prodBonus: 0,
  qualityBonus: 0,
};

const _autoInsertModScratch: CapytorioModuleModifiers = {
  speedMult: 1,
  powerMult: 1,
  prodBonus: 0,
  qualityBonus: 0,
};

const _decodeKeyScratch: { itemId: CapytorioItemId; quality: CapytorioQualityId } = {
  itemId: '',
  quality: 'normal',
};

const _uraniumAcidReq: ReadonlyArray<{ fluid: CapytorioFluidId; amount: number }> = Object.freeze([
  Object.freeze({ fluid: 'sulfuric_acid' as CapytorioFluidId, amount: 1 }),
]);

const _qualityDecodeScratch = { itemId: '', quality: 'normal' as CapytorioQualityId };

function accumulateSingleModuleEffect(
  modId: string,
  scale: number,
  acc: CapytorioModuleModifiers,
  fallbackQuality: CapytorioQualityId = 'normal'
): void {
  const decoded = decodeQualityItemKey(modId, _qualityDecodeScratch);
  const spec = CAPYTORIO_MODULE_EFFECTS[decoded.itemId as CapytorioModuleId];
  if (!spec) return;
  const effectiveQuality =
    modId.indexOf('@') > 0 ? decoded.quality : fallbackQuality;
  acc.speedMult += scaleModuleDeltaForQuality(spec.speedDelta, effectiveQuality, false) * scale;
  acc.powerMult += scaleModuleDeltaForQuality(spec.powerDelta, effectiveQuality, true) * scale;
  acc.prodBonus += scaleModuleDeltaForQuality(spec.prodDelta, effectiveQuality, false) * scale;
  const qDelta = spec.qualityDelta ?? 0;
  if (qDelta !== 0) {
    acc.qualityBonus += scaleModuleDeltaForQuality(qDelta, effectiveQuality, false) * scale;
  }
}

export class CapytorioFactoryEngine {
  /** Primary machine map keyed by top-left anchor `tileKey(m.gx, m.gz)` */
  public readonly machines = new Map<string, CapytorioMachine>();
  /** O(1) multi-tile spatial lookup mapping EVERY occupied sub-tile `tileKey(tx, tz)` to its owning machine */
  public readonly occupancyGrid = new Map<string, CapytorioMachine>();
  /** Zero-allocation packed numeric tile lookup shadowing `occupancyGrid` for hot-path queries */
  private readonly occupancyGridByNum = new Map<number, CapytorioMachine>();
  // Per-world-step tile memo: occupancy, water, and standing trees are immutable inside
  // capy_sim_world (any register/unregister/harvest/clear bumps the stamp), so dog/vehicle
  // collision probes skip string tileKey allocations and tree noise rescans. Zero-alloc
  // direct-mapped cache; only active between world-section begin/end.
  private readonly tileMemoKeyX = new Int32Array(4096);
  private readonly tileMemoKeyZ = new Int32Array(4096);
  private readonly tileMemoStamp = new Uint32Array(4096);
  // bit0 machine resolved, bit1 water resolved, bit2 isWater, bit3 tree resolved, bit4 hasStandingTree, bit5 machineIsSolid
  private readonly tileMemoFlags = new Uint8Array(4096);
  private readonly tileMemoMachine: (CapytorioMachine | null)[] = new Array<CapytorioMachine | null>(4096).fill(null);
  private readonly tileMemoTreeX = new Float32Array(4096);
  private readonly tileMemoTreeZ = new Float32Array(4096);
  private readonly tileMemoTreeRad = new Float32Array(4096);
  private tileMemoCurStamp = 1;
  private tileMemoActive = false;
  private readonly oreRemainingOverrides = new Map<string, number>();
  private readonly demoOreOverrides = new Map<string, { resource: CapytorioItemId; initialAmount: number }>();
  private readonly harvestedTrees = new Set<string>();
  private readonly foragedTiles = new Set<string>();
  private lastModuleEjectionNotice: string | null = null;
  public readonly surfaceTileOverlays = new CapytorioSurfaceTileOverlayMap();
  private readonly clearedCliffs = new Set<string>();
  private readonly clearedCliffsByNum = new Set<number>();
  private readonly markedCliffDeconstructions = new Set<number>();
  private botCliffDeconstructTimerSec = 0;
  private readonly pocketItems: Partial<Record<CapytorioItemId, number>> = {};
  public readonly landingPadStorage: Partial<Record<CapytorioItemId, number>> = {};
  public readonly unlockedTechs = new Set<CapytorioTechId>();
  private readonly completedMilestones = new Set<string>();
  private activeTechId: CapytorioTechId | null = getDefaultTechId();
  private techDelivered: Partial<Record<CapytorioItemId, number>> = {};
  private recentTools: string[] = [...CAPYTORIO_HOTBAR_ORDER];

  private nextMachineId = 1;
  private nextBeltItemUid = 1;
  private rocketLaunches = 0;
  private totalProduced = 0;
  private score = 0;
  private lastReportedScore = 0;

  // Deterministic synchronized conveyor surface phase (advanced strictly with clampedDt * beltRate)
  public beltScrollPhase = 0;

  // Player build tool state (Inspect / Mine activated by default)
  public selectedTool: string = 'mine';
  public inspectPipetteMode: boolean = false;
  public selectedDir: CapytorioDirection = 1; // East (+X) by default
  public selectedTurretDir8: CapytorioDir8 = 2; // 8-way turret cursor orientation (0=N..7=NW)
  public selectedFlipped = false; // Default orientation; true = flipped drop lane / mirrored asymmetric ports
  public manualDirLockTileKey: string | null = null;
  public lastRotatedMachineId: number | null = null;
  public lastRotatedMachineKey: string | null = null;
  public lastRotatedAtMs = 0;
  private readonly sideLoadZoneScratch: BeltSideLoadZone = {
    isDownstream: false,
    centerProg: 0.5,
    minProg: 0.22,
    maxProg: 0.46,
  };
  private readonly smartSplitterResultScratch: IntelligentSplitterPlacementResult = {
    dir: 1,
    anchorGx: 0,
    anchorGz: 0,
    width: 1,
    height: 2,
  };
  private readonly smartPlacementPreviewScratch: CapytorioSmartPlacementPreview = {
    dir: 1,
    anchorGx: 0,
    anchorGz: 0,
    width: 1,
    height: 1,
    tunnelRole: 'input',
    tunnelPartner: null,
  };
  private readonly smartProbeEjectScratch: MachineFrontEjectCoords = {
    targetGx: 0,
    targetGz: 0,
    edgeGx: 0,
    edgeGz: 0,
  };
  private readonly groundHeightEjectScratch: MachineFrontEjectCoords = {
    targetGx: 0,
    targetGz: 0,
    edgeGx: 0,
    edgeGz: 0,
  };
  private readonly smartProbeSplitterScratch: SplitterPortCoords = {
    leftGx: 0,
    leftGz: 0,
    rightGx: 0,
    rightGz: 0,
    leftOutGx: 0,
    leftOutGz: 0,
    rightOutGx: 0,
    rightOutGz: 0,
  };
  private readonly smartBeltNeighborQuery: SmartBeltNeighborQuery = {
    probeDir: (gx, gz, dir, out) => this.probeSmartBeltNeighborDir(gx, gz, dir, out),
  };
  private readonly smartSplitterQuery: IntelligentSplitterQuery = {
    probeDir: (gx, gz, dir, out) => this.probeSmartBeltNeighborDir(gx, gz, dir, out),
    getBeltDirAt: (gx, gz) => {
      const m = this.getMachineAt(gx, gz);
      return m && m.type === 'belt' ? m.dir : null;
    },
    canSplitterFitAt: (ax, az, w, h) =>
      this.canFootprintFit(ax, az, w, h, undefined, false, true),
  };
  private readonly readMachineFluidSegmentCb = (
    machineId: number,
    out: { fluidId: string | null; amount: number }
  ): boolean => this.fluidNetwork.getSegmentFluidReadoutForMachine(machineId, out);
  private readonly wholeBeltCache = new CapytorioWholeBeltCache();
  private readonly drillResourceCache = new CapytorioDrillResourceCache();
  private oreDepletionRevision = 0;
  private trackedOreDepletionRev = 0;
  private terrainHeightRevision = 0;
  private clearedCliffsRevision = 0;
  /** Base terrain elevation (relief + shoreline + 7x7 cliff terrace relaxation), never wiped by ore depletion or non-cliff topology changes. */
  private readonly baseTerrainHeightCache = new Map<number, number>();
  /** Non-zero tile flags for baseTerrainHeightCache: bit 0 = isWater, bit 1 = shoreline (waterNeighbors > 0). */
  private readonly baseTerrainFlagsCache = new Map<number, number>();
  private baseTerrainCacheSurfaceId = '';
  private baseTerrainCacheMapGenRev = -1;
  private baseTerrainCacheCliffRev = -1;
  /** Final tile ground height (baseY + dynamic oreDelta), invalidated per-tile on ore depletion / drill placement. */
  private readonly tileHeightCache = new Map<number, number>();
  private tileHeightCacheSurfaceId = '';
  private tileHeightCacheMapGenRev = -1;
  private tileHeightCacheOreRev = 0;
  private tileHeightCacheCliffRev = -1;
  private tileHeightCacheDemoOreSize = 0;
  private tileHeightCacheOreOverrideSize = 0;
  private readonly terraceTargetBuf = new Float32Array(49);
  private readonly terraceRawIdxBuf = new Int16Array(49);
  private readonly terraceBlockedBuf = new Uint8Array(49);
  private readonly terraceWaterBuf = new Uint8Array(49);
  private readonly terraceDistBuf = new Uint8Array(49);
  private readonly terraceQueueBuf = new Uint8Array(49);
  private readonly groundSampleScratch: CapytorioTerrainSample = {
    type: 'grass',
    isWater: false,
    liquidKind: undefined,
    elevationY: -0.02,
    waterDepth: 0,
    sandBlend: 0,
    moisture: 0.5,
    aux: 0.5,
    colorR: 0.27,
    colorG: 0.44,
    colorB: 0.16,
    factorioTileName: 'grass-2',
  };
  private readonly neighborSampleScratch: CapytorioTerrainSample = {
    type: 'grass',
    isWater: false,
    liquidKind: undefined,
    elevationY: -0.02,
    waterDepth: 0,
    sandBlend: 0,
    moisture: 0.5,
    aux: 0.5,
    colorR: 0.27,
    colorG: 0.44,
    colorB: 0.16,
    factorioTileName: 'grass-2',
  };
  private readonly miningAreaScratch: CapytorioMiningAreaBounds = {
    minGx: 0,
    maxGx: 0,
    minGz: 0,
    maxGz: 0,
    padding: 0,
  };
  private readonly beltSlopeScratch: CapytorioBeltSlopeInfo = {
    entryY: 0,
    exitY: 0,
    midY: 0,
    deltaY: 0,
    grade: 0,
    pitchRad: 0,
    lenScale: 1,
    speedMult: 1,
    bucketGrowth01: 0,
  };
  private readonly oreDepletionStateScratch = {
    hasSolidOre: false,
    initialAmount: 0,
    remainingAmount: 0,
    remFrac: 1,
    minedFrac: 0,
  };
  private readonly drillPickScratch: { gx: number; gz: number; resource: CapytorioItemId | null } = {
    gx: 0,
    gz: 0,
    resource: null,
  };
  private readonly recipeByResultCache = new Map<CapytorioItemId, CapytorioRecipeId>();
  private readonly keepIngredientKeysScratch = new Set<string>();
  private readonly getMachineAtCb = (gx: number, gz: number) => this.getMachineAt(gx, gz);
  private readonly getResourceAtCb = (tx: number, tz: number) => this.getResourceAt(tx, tz);
  private readonly resolveTunnelTopologyCb = (m: { id: number }, topoRev: number) => {
    this.resolveTunnelTopology(m as CapytorioMachine, topoRev);
  };
  private readonly circuitStepCallbacks: CircuitStepCallbacks = {
    forEachWholeBeltItem: (machineId, emit) => {
      const topoRev = this.topologyRevision;
      this.ensureBeltTransportLines(topoRev);
      this.wholeBeltCache.ensureBuilt(
        this.beltLikeStepList,
        this.getMachineAtCb,
        this.resolveTunnelTopologyCb,
        topoRev
      );
      this.wholeBeltCache.forEachWholeBeltItem(machineId, emit);
    },
    forEachMachineFluidBox: (machineId, emit) => {
      this.fluidNetwork.forEachMachineFluidBox(machineId, emit);
    },
    forEachRecipeIngredient: (m, emit) => {
      const rec = m.recipeId ? RECIPE_BY_ID.get(m.recipeId) : undefined;
      if (!rec) return;
      const q = m.recipeQuality ?? 'normal';
      for (let i = 0; i < rec.ingredients.length; i++) {
        const ing = rec.ingredients[i];
        emit(encodeQualityItemKey(ing.item, q), ing.count);
      }
      if (rec.fluidIngredients) {
        for (let i = 0; i < rec.fluidIngredients.length; i++) {
          const fi = rec.fluidIngredients[i];
          emit(fi.fluid, fi.amount);
        }
      }
    },
    forEachBeeportLogisticItem: (machineId, emit) => {
      this.botNetwork.forEachLogisticNetworkItem(
        machineId,
        this.machineStepList,
        this.topologyRevision,
        emit
      );
    },
    readBeeportStats: (machineId, out) =>
      this.botNetwork.readBeeportNetworkStatsInto(
        machineId,
        this.machineStepList,
        this.topologyRevision,
        out
      ),
    forEachDrillResource: (m, mode: DrillResourceReadMode, emit) => {
      const mach = m as CapytorioMachine;
      const fp = this.getMachineFootprint(mach);
      const isPumpjack = mach.variantItemId === 'pumpjack';
      const bounds = getCapytorioMiningAreaBounds(
        mach.gx,
        mach.gz,
        fp.width,
        fp.height,
        isPumpjack ? undefined : mach.variantItemId,
        this.miningAreaScratch
      );
      const entries = this.drillResourceCache.getResourcesForDrill(
        mach.id,
        bounds.minGx,
        bounds.minGz,
        bounds.maxGx - bounds.minGx + 1,
        bounds.maxGz - bounds.minGz + 1,
        mode,
        isPumpjack,
        this.getResourceAtCb,
        this.samplePumpjackFluidFn,
        this.topologyRevision,
        this.oreDepletionRevision
      );
      for (let i = 0; i < entries.length; i++) {
        emit(entries[i].resource, entries[i].amount);
      }
    },
    applyCircuitSetRecipe: (m, signals) => {
      this.applyCircuitSetRecipeInternal(m as CapytorioMachine, signals);
    },
  };
  public selectedRecipeId: CapytorioRecipeId = getDefaultAssemblerRecipeId();
  public selectedRecipeQuality: CapytorioQualityId = 'normal';
  public hoveredGx = 0;
  public hoveredGz = 0;
  public inspectedKey: string | null = null;
  public inspectedTile: { gx: number; gz: number } | null = null;
  private inspectedRawTile: { gx: number; gz: number } | null = null;
  public inspectedTrainId: number | null = null;
  public inspectedVehicleId: number | null = null;

  // Alt-Mode 3D overlay toggle (defaults ON so factories are readable immediately)
  public altModeEnabled = true;

  // Entity Settings Copy/Paste clipboard (Shift+RMB / Shift+LMB)
  public entitySettingsClipboard: CapytorioEntitySettingsClipboard | null = null;

  // Real-time recursive hand-crafting queue
  public readonly craftingQueue: CapytorioCraftQueueItem[] = [];
  private nextCraftQueueUid = 1;

  // Multi-building Cut / Copy / Paste Blueprint Clipboard & 100-entry Blueprint Library
  public clipboardToolState: CapytorioClipboardToolState = 'off';
  public selectionShape: CapytorioSelectionShape = 'box';
  public clipboard: CapytorioBlueprintClipboard | null = null;
  public pasteAnchor: { gx: number; gz: number } | null = null;
  public blueprintLibrary: CapytorioSavedBlueprint[] = [];
  public readonly presetBlueprints: CapytorioSavedBlueprint[] = [createSampleStarterMallBlueprint()];
  // UI snapshot clone cache: saved blueprints are never mutated after creation (only the library array
  // changes), so per-object identity caching keeps 10 Hz snapshots from deep-cloning the whole library.
  private readonly uiBlueprintCloneCache = new WeakMap<CapytorioSavedBlueprint, CapytorioSavedBlueprint>();
  private uiBlueprintLibrarySrcItems: CapytorioSavedBlueprint[] = [];
  private uiBlueprintLibraryClone: CapytorioSavedBlueprint[] = [];
  private uiPresetBlueprintsClone: CapytorioSavedBlueprint[] | null = null;
  public activeBlueprintId: string | null = null;
  private nextBlueprintUid = 1;
  public readonly previewSelectedKeys = new Set<string>();
  public readonly previewSelectedExtraTiles = new Set<string>();
  public mapSearchHighlights: CapytorioMapSearchHighlight[] = [];
  public deconstructFilters: CapytorioDeconstructFilters = {
    buildings: true,
    trees: false,
    groundItems: false,
  };
  private undoCutSnapshot: CapytorioMachineUndoSnapshot[] = [];

  // Full building action Undo / Redo history stack
  private undoStack: CapytorioHistoryEntry[] = [];
  private redoStack: CapytorioHistoryEntry[] = [];
  private activeHistoryBatch: {
    label: string;
    deltas: CapytorioTileDelta[];
    railDeltas: CapytorioRailUndoDelta[];
  } | null = null;
  private isReplayingHistory = false;
  public lastRotatedBeltKey: string | null = null;

  // Power, Fluid, Heat, Circuit, Bot & Personal Equipment networks (zero-allocation cached scalars)
  public readonly electricNetwork = new CapytorioElectricNetwork();
  public readonly fluidNetwork = new CapytorioFluidNetwork();
  public readonly heatNetwork = new CapytorioHeatNetwork();
  public readonly circuitNetwork = new CapytorioCircuitNetwork();
  public readonly botNetwork = new CapytorioBotNetwork();
  public readonly statsHistory = new CapytorioStatsHistory();

  public getStatsHistorySnapshot(
    windowId: CapytorioStatsWindowId = '1m'
  ): CapytorioStatsHistorySnapshot {
    return this.statsHistory.getSnapshot(windowId);
  }
  // Lazy-injected Milestone 2 & 3 subsystems (decoupled via type-only contracts to keep feature-capytorio-sim <= 500 KB)
  public railNetwork: CapytorioRailNetworkHandle | null = null;
  public railPlanner: CapytorioRailPlannerHandle | null = null;
  public vehicleSystem: CapytorioVehicleSystemHandle | null = null;
  public sausageDogSystem: CapytorioSausageDogSystemHandle | null = null;
  public spacePlatformEngine: CapytorioSpacePlatformEngineHandle | null = null;
  public orbitalLogistics: CapytorioOrbitalLogisticsHandle | null = null;
  public triggerTechs: CapytorioTriggerTechsHandle | null = new CapytorioTriggerTechs();
  public lavaWorldKernel: CapytorioLavaWorldKernelHandle | null = null;
  public zappyWorldKernel: CapytorioZappyWorldKernelHandle | null = null;
  public swampWorldKernel: CapytorioSwampWorldKernelHandle | null = null;
  public penguinWorldKernel: CapytorioPenguinWorldKernelHandle | null = null;
  /** Cross-surface zero-allocation Factorio 2.1.26 Spoilage & Freshness engine (active on ALL surfaces). */
  public readonly spoilageSystem = new CapytorioSpoilageSystem();
  /** True while CapytorioFactoryEngine.step() is driving planet kernels so standalone kernel steps don't double-spoil. */
  public isSteppingEngineTick = false;
  private readonly spoilageSlotExtractScratch: CapytorioSpoilageSlotExtractResult = {
    qty: 0,
    freshness01: 1.0,
  };
  private readonly spoilageWagonsScratch: CapytorioSpoilageWagonRef[] = [];
  private readonly spoilageHatchEggCallback = (
    eggItemId: 'sausage_pup' | 'swamp_pup',
    gx: number,
    gz: number
  ): 'hatch_meadow_dog' | 'hatch_swamp_dog' | 'spoilage' => {
    if (this.peacefulSausageDogs) return 'spoilage';
    if (eggItemId === 'swamp_pup' && this.swampWorldKernel) {
      this.swampWorldKernel.spawnTestSwampDog(this, gx, gz);
      return 'hatch_swamp_dog';
    }
    const dogSys = this.getSausageDogSystem();
    if (dogSys) {
      dogSys.spawnTestRaid(gx, gz, {
        isTileWater: (tx, tz) => this.isTileWater(tx, tz),
        isTileSolidForDogs: (tx, tz) => this.isTileSolidForDogs(tx, tz),
      });
      return 'hatch_meadow_dog';
    }
    return 'spoilage';
  };
  public researchProductivityLevel = 0;
  public readonly repeatableTechLevels: Record<string, number> = {};
  public readonly researchQueue: CapytorioTechId[] = [];
  public readonly techModifiers: CapytorioTechModifierSummary = createEmptyTechModifierSummary();
  private stashedPlanetExtensions: CapytorioPlanetSerializedExtensions | null = null;
  public surfaceId: CapytorioSurfaceId = 'capys_world';
  public surfaceProperties: CapytorioSurfaceProperties =
    DEFAULT_CAPYTORIO_SURFACE_PROPERTIES.capys_world;
  public readonly triggerProgress: Record<string, number> = {};
  public readonly visitedPlanets = new Set<CapytorioPlanetId>(['capys_world']);
  public railDir16 = 4;
  public railElevatedLayer = false;
  public activeRailPlannerPreview: CapytorioRailPlannerPreview | null = null;
  public activeRailPlannerAnchor: {
    gx: number;
    gz: number;
    dir16: number;
    elevated: boolean;
  } | null = null;
  public railGhostLocked = false;
  public railGhostLockedTarget: { gx: number; gz: number } | null = null;
  // Intelligent Belt Planner state & cached network highlight
  public beltPlannerMode: BeltPlannerMode = 'off';
  public beltNetworkScope: BeltNetworkScope = 'connected';
  public beltNetworkFilterItemId: CapytorioItemId | null = null;
  public beltPlannerTierMode: BeltPlannerTierMode = 'auto';
  public beltPlannerReplaceExisting = true;
  public beltPlannerGhostMode = false;
  public beltPlannerElbowBias: BeltPlannerElbowBias = 'auto';
  public beltPlannerStartSnap: BeltEndpointSnap | null = null;
  public beltPlannerEndSnap: BeltEndpointSnap | null = null;
  public activeBeltRoutePreview: BeltRoutePreview | null = null;
  public activeBeltCleanupPreview: BeltCleanupPreview | null = null;
  public beltCleanupFixBroken = true;
  public beltCleanupRemoveUnused = true;
  public beltCleanupKeepBeltsWithItems = true;
  private cachedBeltNetworkHighlight: BeltNetworkHighlightState = createEmptyBeltNetworkHighlight();
  private cachedBeltNetworkSig = '';
  private beltPlannerEngineViewCache: import('../belt/CapytorioBeltPlannerContracts').BeltPlannerEngineView | null =
    null;
  public embarkedTrainId: number | null = null;
  public showRailSignalBlocks = false;
  private readonly turretTargetCountsScratch = new Map<number, number>();
  public getAssignedTurretTargetCount(dogId: number): number {
    return this.turretTargetCountsScratch.get(dogId) ?? 0;
  }
  public recordAssignedTurretTarget(dogId: number): void {
    this.turretTargetCountsScratch.set(dogId, (this.turretTargetCountsScratch.get(dogId) ?? 0) + 1);
  }
  private heroLx = 0;
  private heroLy = 0;
  private heroLz = 0;
  private vehicleMoveX = 0;
  private vehicleMoveZ = 0;
  private vehicleFireHeld = false;
  private activeStepCallbacks?: CapytorioStepCallbacks;
  private stashedRailsData: CapytorioRailsSerializedData | null = null;
  private stashedVehiclesData: CapytorioVehiclesSerializedData | null = null;
  private stashedSausageDogsData: CapytorioSausageDogsSerializedData | null = null;
  private readonly fallenTreeMidScratch = { x: 0, z: 0 };
  public readonly equipmentGrid: PersonalEquipmentGridState = {
    armorId: null,
    modules: [],
    storedEnergyMj: 0,
    shieldHp: 0,
  };
  public readonly equipmentEffects: PersonalEquipmentGridEffects =
    createEmptyPersonalEquipmentEffects();
  private personalBeeportTimerSec = 0;
  private personalLaserTimerSec = 0;
  private dischargeDefenseCooldownSec = 0;
  private landMineScanTimerSec = 0;
  public readonly heroWeaponLoadout: CapytorioHeroWeaponLoadoutState = {
    slots: [
      { weaponId: 'pistol', ammoId: 'firearm_magazine' },
      { weaponId: null, ammoId: null },
      { weaponId: null, ammoId: null },
    ],
    activeSlotIndex: 0,
  };
  private heroWeaponCooldownSec = 0;
  private readonly equipmentFitScratch = { x: 0, y: 0 };
  private readonly anyPlanetDogTargetScratch: {
    planet: 'capys_world' | 'lava_world' | 'swamp_world';
    dogId: number;
    lx: number;
    lz: number;
    distMeters: number;
  } = { planet: 'capys_world', dogId: -1, lx: 0, lz: 0, distMeters: 0 };
  private readonly radialSplashIdsScratch: number[] = [];
  private readonly triggeredLandMineTilesScratch: number[] = [];
  private readonly turretYawScratch = { nextYaw: 0, aligned: false };
  private readonly gunAmmoResolveScratch: ResolvedGunTurretAmmo = {
    bufferKey: null,
    baseItemId: null,
    quality: 'normal',
    rawDamage: 0,
    shotsPerMagazine: 10,
  };
  private readonly localArtilleryTurretCooldowns = new Map<number, number>();
  private readonly localArtilleryWagonCooldowns = new Map<number, number>();
  private readonly localArtilleryWagonReadyBound = (carId: number): boolean =>
    (this.localArtilleryWagonCooldowns.get(carId) ?? 0) <= 0.001;
  private readonly localArtilleryWagonHitScratch = { trainId: 0, carId: 0, gx: 0, gz: 0 };
  private readonly combatPoolStepCtx: CapytorioCombatPoolStepContext = {
    heroLx: 0,
    heroLz: 0,
    findNearestDog: (
      lx: number,
      lz: number,
      maxRangeMeters: number,
      out: CapytorioCombatDogTargetOut
    ): CapytorioCombatDogTargetOut | null => {
      const hit = this.findNearestAnyPlanetDog(lx, lz, maxRangeMeters);
      if (!hit) return null;
      out.dogId = hit.dogId;
      out.lx = hit.lx;
      out.lz = hit.lz;
      out.distMeters = hit.distMeters;
      return out;
    },
    applyDamageToDog: (dogId, hintLx, hintLz, rawDamage, damageType) =>
      this.applyUnifiedDamageToDogById(dogId, hintLx, hintLz, rawDamage, damageType),
    applyRadialBurst: (centerLx, centerLz, radiusMeters, rawDamage, damageType) =>
      this.applyRadialNonLethalBurst(centerLx, centerLz, radiusMeters, rawDamage, damageType, null),
    applyRadialStatus: (centerLx, centerLz, radiusMeters, slowdownSec, stunSec, repelSec) =>
      this.applyRadialStatusAcrossActivePlanets(
        centerLx,
        centerLz,
        radiusMeters,
        slowdownSec,
        stunSec,
        repelSec
      ),
    triggerAtomicMegaBoop: (targetLx, targetLz) => {
      this.triggerAtomicMegaBoop(targetLx, targetLz);
    },
    clearTreesInRadius: (centerLx, centerLz, radiusTiles) =>
      this.clearTreesInRadiusForCombat(centerLx, centerLz, radiusTiles),
    recordVfx: (kind, x0, y0, z0, x1, y1, z1, durationSec, colorHex, scale) => {
      this.sausageDogSystem?.recordTurretVfx(
        kind,
        x0,
        y0,
        z0,
        x1,
        y1,
        z1,
        durationSec,
        colorHex,
        scale
      );
    },
    onSound: (kind, lx, lz) => {
      this.activeStepCallbacks?.onTurretFire?.(
        kind === 'laser' ? 'laser' : kind === 'explosion' ? 'explosion' : 'physical',
        lx,
        lz
      );
    },
    getWeaponDamageMultiplier: (ammoCategory) => this.getWeaponDamageMultiplier(ammoCategory),
    getWeaponSpeedMultiplier: (ammoCategory) => this.getWeaponSpeedMultiplier(ammoCategory),
  };
  private readonly drawHeatForExchangerFn = (machineId: number, requestedMj: number): number =>
    this.heatNetwork.drawHeatForExchanger(machineId, requestedMj);
  private readonly botStepCallbacks: BotNetworkCallbacks = {
    onBuildGhost: (ghost) => this.buildConstructionGhost(ghost),
    onDeconstructMachine: (machineId) => {
      for (const m of this.machines.values()) {
        if (m.id === machineId) {
          return this.demolishAt(m.gx, m.gz) !== null;
        }
      }
      return false;
    },
    onUpgradeMachine: (machineId, toVariant, toQuality) =>
      this.upgradeMachinePreservingState(machineId, toVariant, toQuality),
    onUpgradeRollingStock: (trainId, carId, toQuality) =>
      this.upgradeRollingStockCarWithEconomy(trainId, carId, toQuality),
    onRepairMachine: (machineId) => {
      for (const m of this.machines.values()) {
        if (m.id === machineId) {
          m.integrity = 100;
          return true;
        }
      }
      return false;
    },
    onLogisticPickup: (srcMachineId, item, qty, fromOutputBuffer) => {
      if (!this.spoilageSystem.isItemSpoilable(item)) return 1.0;
      if (fromOutputBuffer) {
        const slotKey = CapytorioSpoilageSystem.chestSlotKey(srcMachineId, item);
        this.spoilageSystem.extractFromContainerSlots(
          slotKey,
          item,
          qty,
          'default',
          this.spoilageSlotExtractScratch
        );
        return this.spoilageSlotExtractScratch.freshness01;
      }
      return this.spoilageSystem.getMachineInputFreshness01(srcMachineId, item);
    },
    onLogisticDropoff: (dstMachineId, item, qty, freshness01) => {
      if (!this.spoilageSystem.isItemSpoilable(item)) return;
      const slotKey = CapytorioSpoilageSystem.chestSlotKey(dstMachineId, item);
      this.spoilageSystem.insertIntoContainerSlots(slotKey, item, qty, freshness01);
    },
  };
  private readonly stopEmissionsScratch: CapytorioTrainStopCircuitEmission[] = [];
  private readonly circuitExtraEmissionPool: CircuitExternalEmission[] = [];
  private readonly circuitExtraEmissionsScratch: CircuitExternalEmission[] = [];
  private readonly botRollingStockTargetsScratch: BotRollingStockUpgradeTarget[] = [];
  public goHerePickTrainId: number | null = null;
  public powerSupplyMw = 0;
  public powerDemandMw = 0;
  public powerEfficiency = 1.0;
  public unpoweredMachineCount = 0;
  public solarOutput01 = 1.0;
  public ufoDockedOnLandingPad = true;
  /** Transient visual override while an idle inserter playfully lifts and moves an idling Capybara. */
  public readonly heroPlayfulInserterPose = {
    active: false,
    inserterId: -1,
    armLocalX: 0,
    armLocalY: 0.96,
    armLocalZ: 1.45,
    jawClamped: false,
  };
  private readonly getMachinePowerDemandMult = (m: ElectricMachineRef): number => {
    const cm = m as CapytorioMachine;
    const baseMult = this.computeMachineModuleModifiers(cm, _moduleModScratch).powerMult;
    if (cm.variantItemId === 'beacon') {
      return baseMult * getCapytorioQualityInfo(cm.quality).beaconPowerMultiplier;
    }
    if (cm.variantItemId === 'laser_turret' && (cm.turretFiringTimer ?? 0) > 0) {
      // 24 kW idle + 800 kW firing burst = 824 kW (824 / 24 = 34.3333x)
      return baseMult * 34.3333;
    }
    return baseMult;
  };
  private readonly isTileWaterFn = (gx: number, gz: number): boolean =>
    isCapytorioWaterTerrain(sampleCapytorioTerrain(gx, gz));
  private readonly isTileWaterMemoFn = (gx: number, gz: number): boolean => {
    if (!this.tileMemoActive || (gx | 0) !== gx || (gz | 0) !== gz) return this.isTileWaterFn(gx, gz);
    const s = this.tileMemoSlot(gx, gz);
    const f = this.tileMemoFlags[s];
    if ((f & 2) === 0) {
      const w = this.isTileWaterFn(gx, gz);
      this.tileMemoFlags[s] = f | 2 | (w ? 4 : 0);
      return w;
    }
    return (f & 4) !== 0;
  };
  private readonly machineByIdMap = new Map<number, CapytorioMachine>();
  private readonly getGeneratorLoad01Fn = (machineId: number): number => {
    const m = this.machineByIdMap.get(machineId);
    if (!m || !m.powerNetworkId) return 0;
    return this.electricNetwork.getNetworkSecondaryLoad01(m.powerNetworkId);
  };

  // External ProceduralGameConfig / progression multipliers
  public configCraftSpeedMult = 1.0;
  public configBeltSpeedMult = 1.0;
  public configOreRichnessMult = 1.0;
  public beltEndSpillEnabled = false;
  public freeBuildMode = false;
  public get peacefulSausageDogs(): boolean {
    return this.sausageDogSystem
      ? this.sausageDogSystem.isPeacefulMode()
      : Boolean(this.mapGenConfig.peacefulSausageDogs);
  }
  public set peacefulSausageDogs(value: boolean) {
    this.setPeacefulSausageDogs(Boolean(value));
  }
  private maxSausageDogLengthValue = 24;
  private activeInserterDstKennel: CapytorioSausageDogKennelState | null = null;
  public get maxSausageDogLength(): number {
    return this.sausageDogSystem?.getMaxDogLength
      ? this.sausageDogSystem.getMaxDogLength()
      : this.maxSausageDogLengthValue;
  }
  public set maxSausageDogLength(value: number) {
    this.setMaxSausageDogLength(value);
  }
  private tutorialAutopilotActiveFlag = false;
  public get tutorialSausageDogPause(): boolean {
    return this.sausageDogSystem
      ? this.sausageDogSystem.isAutopilotTutorialActive()
      : this.tutorialAutopilotActiveFlag;
  }
  public set tutorialSausageDogPause(value: boolean) {
    this.tutorialAutopilotActiveFlag = Boolean(value);
    this.sausageDogSystem?.setAutopilotTutorialActive(this.tutorialAutopilotActiveFlag);
  }
  public sausageDogsEnabled = true;
  public get heroLocalX(): number {
    return this.heroLx;
  }
  public set heroLocalX(v: number) {
    if (Number.isFinite(v)) this.heroLx = v;
  }
  public get heroLocalY(): number {
    return this.heroLy;
  }
  public set heroLocalY(v: number) {
    if (Number.isFinite(v)) this.heroLy = v;
  }
  public get heroLocalZ(): number {
    return this.heroLz;
  }
  public set heroLocalZ(v: number) {
    if (Number.isFinite(v)) this.heroLz = v;
  }
  public readonly spilledItems: CapytorioSpilledItem[] = [];
  private nextSpilledItemUid = 1;
  public readonly fallenTrees: CapytorioFallenTree[] = [];
  private nextFallenTreeUid = 1;
  private readonly treeSampleScratch: CapytorioTreeSample = {
    hasTree: false,
    style: 0,
    offsetX: 0,
    offsetZ: 0,
  };
  private readonly treeColSampleScratch: CapytorioTreeSample = {
    hasTree: false,
    style: 0,
    offsetX: 0,
    offsetZ: 0,
  };
  private readonly solidPushScratch: CirclePushScratch = createCirclePushScratch();
  private readonly machineColAabbScratch = createAabb2DScratch();
  private readonly nearbyColMachinesScratch: CapytorioMachine[] = [];
  private readonly noBoopSummary: { booped: boolean; poppedItem: CapytorioItemId | null } =
    Object.freeze({ booped: false, poppedItem: null });
  private readonly isTileSolidMachineFn = (gx: number, gz: number): boolean => {
    if (this.tileMemoActive && (gx | 0) === gx && (gz | 0) === gz) {
      const s = this.tileMemoSlot(gx, gz);
      let f = this.tileMemoFlags[s];
      if ((f & 1) === 0) {
        const found = this.occupancyGridByNum.get(packNumericTileKey(gx, gz)) ?? null;
        this.tileMemoMachine[s] = found;
        f |= 1 | (found && isCapytorioMachineSolid(found.type, found.variantItemId) ? 32 : 0);
        this.tileMemoFlags[s] = f;
      }
      return (f & 32) !== 0;
    }
    const m = this.getMachineAt(gx, gz);
    return Boolean(m && isCapytorioMachineSolid(m.type, m.variantItemId));
  };
  private readonly treeColXScratch = new Float64Array(9);
  private readonly treeColZScratch = new Float64Array(9);
  private readonly treeColRadScratch = new Float64Array(9);
  private readonly resolveSolidMachinePushFn = (
    lx: number,
    lz: number,
    radius: number,
    out: CirclePushScratch,
    buildingSqueezeRadius?: number
  ): boolean => this.resolveSolidMachinePush(lx, lz, radius, out, buildingSqueezeRadius);
  private readonly resolveStandingTreePushFn = (
    lx: number,
    lz: number,
    radius: number,
    out: CirclePushScratch,
    allowWeaveSqueeze: boolean = false,
    moveDirX: number = 0,
    moveDirZ: number = 0
  ): boolean =>
    this.resolveStandingTreePush(lx, lz, radius, out, allowWeaveSqueeze, moveDirX, moveDirZ);
  private readonly resolveKennelPushFn = (
    lx: number,
    lz: number,
    radius: number,
    out: CirclePushScratch
  ): boolean => this.resolveKennelPush(lx, lz, radius, out);
  private readonly resolveUfoPushFn = (
    lx: number,
    lz: number,
    radius: number,
    out: CirclePushScratch
  ): boolean => this.resolveUfoPush(lx, lz, radius, out);
  private readonly resolveFallenTreePushFn = (
    lx: number,
    lz: number,
    radius: number,
    minY: number,
    maxY: number,
    out: CirclePushScratch
  ): boolean => this.resolveFallenTreePush(lx, lz, radius, minY, maxY, out);
  private readonly sampleBeltPushFn = (lx: number, lz: number, out: [number, number]): void => {
    const gx = Math.round(lx / CAPYTORIO_TILE_SIZE);
    const gz = Math.round(lz / CAPYTORIO_TILE_SIZE);
    const m = this.getMachineAt(gx, gz);
    if (!m || (m.type !== 'belt' && m.type !== 'splitter' && m.type !== 'tunnel')) {
      out[0] = 0;
      out[1] = 0;
      return;
    }
    const tierMult = m.tierMult && m.tierMult > 0 ? m.tierMult : 1;
    const speed = this.getBeltSpeedTilesPerSec() * CAPYTORIO_TILE_SIZE * 0.55 * tierMult;
    out[0] = DIR_DX[m.dir] * speed;
    out[1] = DIR_DZ[m.dir] * speed;
  };
  private readonly spawnFallenOrangeFn = (
    lx: number,
    y: number,
    lz: number,
    vx: number,
    vy: number,
    vz: number,
    pickupGraceSec: number = 0.78
  ): void => {
    this.spawnFallenOrange(lx, y, lz, vx, vy, vz, pickupGraceSec);
  };
  private readonly fallenTreeStepCallbacks: CapytorioFallenTreeStepCallbacks = {
    isTileWater: this.isTileWaterFn,
    isTileSolidMachine: this.isTileSolidMachineFn,
    resolveStandingTreePush: this.resolveStandingTreePushFn,
    resolveKennelPush: this.resolveKennelPushFn,
    sampleBeltPushAt: this.sampleBeltPushFn,
    spawnFallenOrange: this.spawnFallenOrangeFn,
  };

  // Reusable ordered snapshot lists for zero-allocation iteration inside step()
  private machineStepList: CapytorioMachine[] = [];
  /** Subset of machineStepList that actually runs per-tick logic in capy_sim_machines (skips inert walls/poles/pipes/chests/beacons/lamps/etc). */
  private activeMachineStepList: CapytorioMachine[] = [];
  /** Non-belt subset of activeMachineStepList (belts execute via contiguous Belt Transport Lines). */
  private nonBeltActiveStepList: CapytorioMachine[] = [];
  /** Contiguous downstream-to-upstream belt transport lines rebuilt on topologyRevision changes. */
  private beltTransportLines: CapytorioBeltTransportLine[] = [];
  private beltLinesTopoRev = -1;
  private lastBeltJamCount = 0;
  /** Belt/splitter/tunnel subset of machineStepList (same order) for dog belt-target scans. */
  private beltLikeStepList: CapytorioMachine[] = [];
  private beaconStepList: CapytorioMachine[] = [];
  private hasAnyOverclockedMachine = false;
  private machineListDirty = true;
  /** Enables Factorio-style entity & belt-line sleep/wake optimization (toggleable for parity tests). */
  public sleepWakeEnabled = true;
  private simTickCounter = 0;
  private lastAwakeMachineCount = 0;
  private lastSleepingMachineCount = 0;
  private lastAwakeBeltLineCount = 0;
  /** Factorio-authentic 32x32-tile chunk pollution simulation (grass/tree absorption + 2%/s diffusion). */
  public readonly pollutionGrid = new CapytorioPollutionGrid();
  private readonly pollutionTerrainSampler: CapytorioPollutionTerrainSampler = {
    isTileWater: (gx, gz) => this.isTileWater(gx, gz),
    hasTreeAt: (gx, gz) => this.hasTreeAt(gx, gz),
  };
  /** Active factory industrial pollution cloud (0 when only passive belts/chests/idle machines exist). */
  public pollutionUnits = 0;
  public pollutionRatePerMin = 0;
  public pollutionRadiusTiles = 0;
  private readonly efficiencyStatsScratch: CapytorioSimulationEfficiencyStats = {
    totalStepMachines: 0,
    awakeMachines: 0,
    sleepingMachines: 0,
    sleepingPct: 0,
    beltLineCount: 0,
    awakeBeltLines: 0,
    pollutionUnits: 0,
    pollutionRatePerMin: 0,
    pollutionRadiusTiles: 0,
  };
  /** Zero-allocation uniform spatial grid for O(1) spilled-item queries by inserters & separation. */
  private readonly spilledSpatialGrid = new SpatialHashGrid2D(5.0, 512, 128, 256);
  private readonly spilledQueryScratch: number[] = [];
  private spilledSpatialGridDirty = true;
  private readonly triggerEventScratch: CapytorioTriggerEvent = {
    type: 'craft-item',
    targetId: '',
    count: 1,
  };
  /** Monotonic revision incremented on machine placement/demolish/rotate, tree harvest, ore depletion, reset, or hydrate */
  public topologyRevision = 1;
  /** Active Factorio procedural world generation config */
  private mapGenConfig: CapytorioMapGenConfig = getActiveCapytorioMapGen();

  // Dirty-tracking state to avoid redundant 60 Hz recomputations & allocations
  private powerDirty = true;
  private lastPowerTopologyRevision = -1;
  private lastFluidTopologyRevision = -1;
  private lastFluidScaleCheckTick = -1;
  private lastPowerBiofluxUnlocked = false;
  // Zero-allocation hero splitter-transit state (tracks which exit lane the capybara was dispatched to)
  private heroSplitterRideId = -1;
  private heroSplitterRideSide: 0 | 1 = 0;
  // Zero-allocation per-(side, lane) scratch buffers for 2x1 splitter stepping
  private readonly splitterTrackMaxScratch = new Float64Array(4);
  private readonly splitterInTrackMaxScratch = new Float64Array(4);
  private readonly splitterTrackCountScratch = new Int32Array(4);
  private readonly continuousHandoffScratch: {
    continuous: boolean;
    curve: CapytorioBeltCurveShape;
    splitterSide: 0 | 1;
  } = { continuous: false, curve: 'straight', splitterSide: 0 };
  private lastActiveGeneratorCount = -1;
  private lastMilestoneTopoRev = -1;
  private lastMilestoneTotalProduced = -1;
  private lastMilestoneUnlockedCount = -1;
  private lastMilestoneRocketLaunches = -1;
  private lastMilestoneOreCount = -1;
  private lastMilestoneSciCount = -1;
  private lastMilestoneHasTechDelivered = false;
  private lastMilestoneActiveGenerators = -1;
  private spilledSeparationDirty = false;

  // Cached zero-allocation subsystem host adapters & Milestone 2/3 step contexts
  private readonly craftingQueueHost: CapytorioCraftingQueueHost;
  private readonly blueprintHost: CapytorioBlueprintHost;
  private readonly serializerHost: CapytorioSerializerHost;
  private readonly railStepCtx: CapytorioRailStepContext;
  private readonly vehicleStepCtx: CapytorioVehicleStepContext;
  private vehicleLogisticTimerSec = 0;
  private readonly dogStepCtx: CapytorioDogStepContext;
  private readonly srcCargoWagonScratch: CapytorioParkedWagonMatch = {
    train: null as unknown as CapytorioTrainState,
    car: null as unknown as CapytorioRollingStockCarState,
  };
  private readonly dstCargoWagonScratch: CapytorioParkedWagonMatch = {
    train: null as unknown as CapytorioTrainState,
    car: null as unknown as CapytorioRollingStockCarState,
  };
  private readonly dstLocoScratch: CapytorioParkedLocomotiveMatch = { trainId: 0, carId: 0 };
  private readonly cargoExtractScratch: CapytorioCargoExtractResult = {
    itemId: 'iron_ore',
    count: 0,
  };
  private readonly fluidWagonScratch: CapytorioParkedWagonMatch = {
    train: null as unknown as CapytorioTrainState,
    car: null as unknown as CapytorioRollingStockCarState,
  };
  private readonly fluidTransferScratch: CapytorioFluidTransferResult = {
    fluidId: null,
    transferred: 0,
    temperatureC: 15,
  };
  private readonly railCircuitRecordScratch: Record<string, number> = Object.create(null);
  private readonly railCircuitKeysScratch: string[] = [];
  private readonly railCircuitSeenRedNets: number[] = [];
  private readonly railCircuitSeenGreenNets: number[] = [];
  private readonly vehicleDogTargetScratch = { dogId: 0, lx: 0, lz: 0, distMeters: 0 };
  private readonly dogBoopNearestScratch = { dogId: 0, distTiles: 0, lx: 0, lz: 0 };
  private readonly dogNearbyTargetScratch: {
    lx: number;
    lz: number;
    gx: number;
    gz: number;
    kind: 'belt' | 'spilled';
  } = { lx: 0, lz: 0, gx: 0, gz: 0, kind: 'belt' };
  private readonly dogBeltInfoScratch: CapytorioDogBeltTarget = {
    gx: 0,
    gz: 0,
    machineId: 0,
    kind: 'belt',
    dir: 0,
    variantItemId: 'transport_belt',
    hasItem: false,
    beltSpeedMetersPerSec: 4.125,
  };
  private readonly dogTunnelExitScratch = {
    machineId: 0,
    gx: 0,
    gz: 0,
    speedMetersPerSec: 4.125,
  };
  private readonly dogSplitterOutScratch: {
    gx: number;
    gz: number;
    dir: CapytorioDirection;
  } = { gx: 0, gz: 0, dir: 0 };

  constructor(
    initialState?: CapytorioSaveEnvelope | CapytorioSurfaceSnapshot | null,
    extensions?: CapytorioFactoryExtensions
  ) {
    const self = this;
    this.fluidNetwork.setDrillFluidPredicate((gx, gz, variantItemId) =>
      this.doesMiningDrillRequireFluid(gx, gz, variantItemId)
    );
    this.fluidNetwork.setTelemetryHooks(
      (fluidId, amount) => this.statsHistory.recordFluidProduced(fluidId, amount),
      (fluidId, amount) => this.statsHistory.recordFluidConsumed(fluidId, amount)
    );
    if (extensions) {
      this.railNetwork = extensions.railNetwork ?? null;
      this.railPlanner = extensions.railPlanner ?? null;
      this.vehicleSystem = extensions.vehicleSystem ?? null;
      this.sausageDogSystem = extensions.sausageDogSystem ?? null;
      this.spacePlatformEngine = extensions.spacePlatformEngine ?? null;
      this.orbitalLogistics = extensions.orbitalLogistics ?? null;
      this.triggerTechs = extensions.triggerTechs ?? this.triggerTechs ?? new CapytorioTriggerTechs();
      this.lavaWorldKernel = extensions.lavaWorldKernel ?? null;
      this.zappyWorldKernel = extensions.zappyWorldKernel ?? null;
      this.swampWorldKernel = extensions.swampWorldKernel ?? null;
      this.swampWorldKernel?.bindSpoilageSystem?.(this.spoilageSystem);
      this.penguinWorldKernel = extensions.penguinWorldKernel ?? null;
    }
    this.craftingQueueHost = {
      pocketItems: this.pocketItems,
      craftingQueue: this.craftingQueue,
      get totalProduced() {
        return self.totalProduced;
      },
      set totalProduced(v: number) {
        self.totalProduced = v;
      },
      get score() {
        return self.score;
      },
      set score(v: number) {
        self.score = v;
      },
      allocateCraftQueueUid: () => this.nextCraftQueueUid++,
      isRecipeUnlocked: (recipeId) => this.isRecipeUnlocked(recipeId),
      isFreeBuildMode: () => this.freeBuildMode,
      addPocketItem: (item, count) => this.addPocketItem(item, count),
      consumePocketItem: (item, count) => this.consumePocketItem(item, count),
      recordRecentTool: (toolId) => this.recordRecentTool(toolId),
      getCraftSpeedMultiplier: () => this.getCraftSpeedMultiplier(),
      onCraftItemCompleted: (itemId, count, callbacks) => {
        this.statsHistory.recordItemProduced(itemId, count);
        this.emitTriggerEvent({ type: 'craft-item', targetId: itemId, count }, callbacks);
      },
    };

    this.blueprintHost = {
      machines: this.machines,
      pocketItems: this.pocketItems,
      presetBlueprints: this.presetBlueprints,
      previewSelectedKeys: this.previewSelectedKeys,
      get clipboardToolState() {
        return self.clipboardToolState;
      },
      set clipboardToolState(v) {
        self.clipboardToolState = v;
        if (v !== 'off') {
          self.clearHeldToolForClipboard();
        }
      },
      get clipboard() {
        return self.clipboard;
      },
      set clipboard(v) {
        self.clipboard = v;
      },
      get pasteAnchor() {
        return self.pasteAnchor;
      },
      set pasteAnchor(v) {
        self.pasteAnchor = v;
      },
      get blueprintLibrary() {
        return self.blueprintLibrary;
      },
      set blueprintLibrary(v) {
        self.blueprintLibrary = v;
      },
      get activeBlueprintId() {
        return self.activeBlueprintId;
      },
      set activeBlueprintId(v) {
        self.activeBlueprintId = v;
      },
      get undoCutSnapshot() {
        return self.undoCutSnapshot;
      },
      set undoCutSnapshot(v) {
        self.undoCutSnapshot = v;
      },
      allocateBlueprintUid: () => this.nextBlueprintUid++,
      isFreeBuildMode: () => this.freeBuildMode,
      getMachineFootprint: (m) => this.getMachineFootprint(m),
      getMachineAt: (gx, gz) => this.getMachineAt(gx, gz),
      canFootprintFit: (gx, gz, width, height, ignoreMachine, allowWater, allowReplaceBelts) =>
        this.canFootprintFit(gx, gz, width, height, ignoreMachine, allowWater, allowReplaceBelts),
      canFastReplaceChestAt: (gx, gz, toolOrType) =>
        this.canFastReplaceChestAt(gx, gz, toolOrType),
      findFirstOreInFootprint: (gx, gz, width, height) =>
        this.findFirstOreInFootprint(gx, gz, width, height),
      findFirstOreInMiningArea: (gx, gz, width, height, variantItemId, mode) =>
        this.findFirstOreInMiningArea(gx, gz, width, height, variantItemId, mode),
      selectBlueprintFromLibrary: (id) => this.selectBlueprintFromLibrary(id),
      beginHistoryBatch: (label) => this.beginHistoryBatch(label),
      commitHistoryBatch: (overrideLabel) => this.commitHistoryBatch(overrideLabel),
      placeMachine: (toolOrType, gx, gz, dir, recipeId, flipped, quality) =>
        this.placeMachine(toolOrType, gx, gz, dir, recipeId, flipped, quality),
      setAssemblerRecipeAt: (gx, gz, recipeId) => this.setAssemblerRecipeAt(gx, gz, recipeId),
      applyConfigSnapshotToMachine: (m, src) => this.applyConfigSnapshotToMachine(m, src),
      reinstallModulesFromPocket: (m, modules, moduleQualities) =>
        this.reinstallModulesFromPocket(m, modules, moduleQualities),
      addConstructionGhost: (ghost) => this.botNetwork.addConstructionGhost(ghost),
      addPendingGhostWire: (wire) => this.botNetwork.addPendingGhostWire(wire),
      connectBlueprintWire: (idA, idB, color, connA, connB) => {
        const ok = this.circuitNetwork.connectWire(idA, idB, color, connA, connB);
        if (ok) {
          this.topologyRevision++;
          if (color === 'copper') {
            this.electricNetwork.markDirty();
          }
        }
        return ok;
      },
      getAllCircuitWires: () => this.circuitNetwork.wires,
      placeBlueprintRails: (originGx, originGz, rails) => {
        if (!this.railNetwork || rails.length === 0) return 0;
        const pieces: Array<{
          gx: number;
          gz: number;
          dir16: number;
          elevated: boolean;
          kind: CapytorioRailSegmentKind;
          curveEndDir16?: number;
          railCost: number;
        }> = [];
        const ramps: Array<{ gx: number; gz: number; dir16: number }> = [];
        const supports: Array<{ gx: number; gz: number }> = [];
        for (let i = 0; i < rails.length; i++) {
          const r = rails[i];
          const gx = originGx + r.dx;
          const gz = originGz + r.dz;
          if (r.kind === 'rail_ramp') {
            ramps.push({ gx, gz, dir16: r.dir16 });
          } else if (r.kind === 'rail_support') {
            supports.push({ gx, gz });
          } else {
            const kind = r.railKind ?? 'straight';
            pieces.push({
              gx,
              gz,
              dir16: r.dir16,
              elevated: Boolean(r.elevated),
              kind,
              ...(r.curveEndDir16 !== undefined ? { curveEndDir16: r.curveEndDir16 } : {}),
              railCost: this.railNetwork.getRailItemCostForKind(kind),
            });
          }
        }
        const added = this.railNetwork.commitPlannerPreviewAsGhosts({
          valid: true,
          pieces,
          ramps,
          supports,
          missingItems: {},
          requiredRails: pieces.reduce((acc, p) => acc + p.railCost, 0),
          requiredRamps: ramps.length,
          requiredSupports: supports.length,
        });
        if (added > 0) this.topologyRevision++;
        return added;
      },
      getFactoryBlueprintRails: (minGx, minGz) => {
        if (!this.railNetwork) return [];
        const out: CapytorioBlueprintRailEntry[] = [];
        const segs = this.railNetwork.getAllSegments();
        for (let i = 0; i < segs.length; i++) {
          const s = segs[i];
          out.push({
            kind: 'rail',
            dx: s.gx - minGx,
            dz: s.gz - minGz,
            dir16: s.dir16,
            elevated: s.elevated || undefined,
            railKind: s.kind,
            ...(s.curveEndDir16 !== undefined ? { curveEndDir16: s.curveEndDir16 } : {}),
          });
        }
        const ghostSegs = this.railNetwork.getAllGhostRails();
        for (let i = 0; i < ghostSegs.length; i++) {
          const g = ghostSegs[i];
          out.push({
            kind: 'rail',
            dx: g.gx - minGx,
            dz: g.gz - minGz,
            dir16: g.dir16,
            elevated: g.elevated || undefined,
            railKind: g.kind,
            ...(g.curveEndDir16 !== undefined ? { curveEndDir16: g.curveEndDir16 } : {}),
          });
        }
        const ramps = this.railNetwork.getAllRamps();
        for (let i = 0; i < ramps.length; i++) {
          const r = ramps[i];
          out.push({ kind: 'rail_ramp', dx: r.gx - minGx, dz: r.gz - minGz, dir16: r.dir16 });
        }
        const ghostRamps = this.railNetwork.getAllGhostRamps();
        for (let i = 0; i < ghostRamps.length; i++) {
          const r = ghostRamps[i];
          out.push({ kind: 'rail_ramp', dx: r.gx - minGx, dz: r.gz - minGz, dir16: r.dir16 });
        }
        const supports = this.railNetwork.getAllSupports();
        for (let i = 0; i < supports.length; i++) {
          const s = supports[i];
          out.push({ kind: 'rail_support', dx: s.gx - minGx, dz: s.gz - minGz, dir16: s.dir16 ?? 0 });
        }
        const ghostSupports = this.railNetwork.getAllGhostSupports();
        for (let i = 0; i < ghostSupports.length; i++) {
          const s = ghostSupports[i];
          out.push({ kind: 'rail_support', dx: s.gx - minGx, dz: s.gz - minGz, dir16: 0 });
        }
        return out;
      },
      placeBlueprintTile: (gx, gz, tileName) => {
        const normalized = tileName.trim().toLowerCase().replace(/-/g, '_');
        if (normalized === 'space_platform_foundation' && this.surfaceId.startsWith('space_platform')) {
          return this.placeMachine('space_platform_foundation', gx, gz, 0).ok;
        }
        const tileKind = normalizeCapytorioTileOverlayKind(normalized);
        if (tileKind) {
          return this.placeTileOverlay(tileKind, gx, gz, { freeBuild: this.freeBuildMode }).ok;
        }
        return false;
      },
      getFactoryBlueprintTiles: (minGx, minGz) => {
        const out: Array<{ dx: number; dz: number; name: string }> = [];
        this.surfaceTileOverlays.forEachTile((gx, gz, kind) => {
          const factorioName =
            kind === 'stone_brick' ? 'stone-path' : kind.replace(/_/g, '-');
          out.push({ dx: gx - minGx, dz: gz - minGz, name: factorioName });
        });
        return out;
      },
      applyBlueprintTrainSchedule: (locoGx, locoGz, schedule, groupName) => {
        if (!this.railNetwork) return false;
        const train = this.railNetwork.findTrainAt(
          locoGx * CAPYTORIO_TILE_SIZE,
          locoGz * CAPYTORIO_TILE_SIZE,
          4.5
        );
        if (!train) return false;
        if (groupName) {
          this.railNetwork.setTrainGroup(train.id, groupName);
          this.railNetwork.updateGroupSchedule(groupName, schedule);
        } else {
          this.railNetwork.updateTrainSchedule(train.id, schedule);
        }
        return true;
      },
      configureTrainStopAt: (gx, gz, stationName, stationLimit, stationColor, stationPriority) =>
        this.configureTrainStopAt(gx, gz, stationName, stationLimit, stationColor, stationPriority),
      getFactoryBlueprintSchedules: (entryIndexByMachineId) => {
        if (!this.railNetwork) return [];
        const out: CapytorioBlueprintScheduleEntry[] = [];
        const trains = this.railNetwork.getAllTrains();
        for (let i = 0; i < trains.length; i++) {
          const t = trains[i];
          if (t.schedule.stops.length === 0 && t.schedule.interrupts.length === 0 && !t.groupName) {
            continue;
          }
          const locoIndices: number[] = [];
          for (let c = 0; c < t.cars.length; c++) {
            const car = t.cars[c];
            if (car.kind !== 'locomotive') continue;
            const idx = entryIndexByMachineId.get(car.id);
            if (idx !== undefined) locoIndices.push(idx);
          }
          if (locoIndices.length === 0) continue;
          out.push({
            locomotiveIndices: locoIndices,
            schedule: {
              stops: t.schedule.stops.map((s) => ({
                stationName: s.stationName,
                waitConditions: s.waitConditions.map((wc) => ({ ...wc })),
                ...(s.temporary ? { temporary: true } : {}),
              })),
              interrupts: t.schedule.interrupts.map((ir) => ({
                ...ir,
                waitConditions: ir.waitConditions.map((wc) => ({ ...wc })),
              })),
            },
            ...(t.groupName ? { groupName: t.groupName } : {}),
          });
        }
        return out;
      },
    };

    this.serializerHost = {
      get surfaceId() {
        return self.surfaceId;
      },
      triggerProgress: this.triggerProgress,
      visitedPlanets: this.visitedPlanets,
      machines: this.machines,
      occupancyGrid: this.occupancyGrid,
      spilledItems: this.spilledItems,
      fallenTrees: this.fallenTrees,
      oreRemainingOverrides: this.oreRemainingOverrides,
      harvestedTrees: this.harvestedTrees,
      foragedTiles: this.foragedTiles,
      botNetwork: this.botNetwork,
      clearedCliffs: this.clearedCliffs,
      surfaceTileOverlays: this.surfaceTileOverlays,
      clearClearedCliffs: () => {
        this.clearedCliffs.clear();
        this.clearedCliffsByNum.clear();
        this.markedCliffDeconstructions.clear();
        this.clearedCliffsRevision++;
      },
      markCliffCleared: (gx: number, gz: number) => {
        const ix = Math.round(gx);
        const iz = Math.round(gz);
        this.clearedCliffs.add(tileKey(ix, iz));
        this.clearedCliffsByNum.add(packNumericTileKey(ix, iz));
        this.markedCliffDeconstructions.delete(packSurfaceTileKey(ix, iz));
        this.clearedCliffsRevision++;
      },
      pocketItems: this.pocketItems,
      landingPadStorage: this.landingPadStorage,
      unlockedTechs: this.unlockedTechs,
      completedMilestones: this.completedMilestones,
      craftingQueue: this.craftingQueue,
      circuitNetwork: this.circuitNetwork,
      equipmentGrid: this.equipmentGrid,
      heroWeaponLoadout: this.heroWeaponLoadout,
      get recentTools() {
        return self.recentTools;
      },
      set recentTools(v) {
        self.recentTools = v;
      },
      get activeTechId() {
        return self.activeTechId;
      },
      set activeTechId(v) {
        self.activeTechId = v;
      },
      get techDelivered() {
        return self.techDelivered;
      },
      set techDelivered(v) {
        self.techDelivered = v;
      },
      get blueprintLibrary() {
        return self.blueprintLibrary;
      },
      set blueprintLibrary(v) {
        self.blueprintLibrary = v;
      },
      get activeBlueprintId() {
        return self.activeBlueprintId;
      },
      set activeBlueprintId(v) {
        self.activeBlueprintId = v;
      },
      get altModeEnabled() {
        return self.altModeEnabled;
      },
      set altModeEnabled(v) {
        self.altModeEnabled = v;
      },
      get rocketLaunches() {
        return self.rocketLaunches;
      },
      set rocketLaunches(v) {
        self.rocketLaunches = v;
      },
      get researchProductivityLevel() {
        return self.researchProductivityLevel;
      },
      set researchProductivityLevel(v) {
        self.researchProductivityLevel = v ?? 0;
      },
      repeatableTechLevels: this.repeatableTechLevels,
      researchQueue: this.researchQueue,
      refreshTechModifiers: () => {
        this.refreshTechModifiers();
      },
      get totalProduced() {
        return self.totalProduced;
      },
      set totalProduced(v) {
        self.totalProduced = v;
      },
      get score() {
        return self.score;
      },
      set score(v) {
        self.score = v;
      },
      get lastReportedScore() {
        return self.lastReportedScore;
      },
      set lastReportedScore(v) {
        self.lastReportedScore = v;
      },
      get pasteAnchor() {
        return self.pasteAnchor;
      },
      set pasteAnchor(v) {
        self.pasteAnchor = v;
      },
      get undoStack() {
        return self.undoStack;
      },
      set undoStack(v) {
        self.undoStack = v;
      },
      get redoStack() {
        return self.redoStack;
      },
      set redoStack(v) {
        self.redoStack = v;
      },
      get activeHistoryBatch() {
        return self.activeHistoryBatch;
      },
      set activeHistoryBatch(v) {
        self.activeHistoryBatch = v as typeof self.activeHistoryBatch;
      },
      get entitySettingsClipboard() {
        return self.entitySettingsClipboard;
      },
      set entitySettingsClipboard(v) {
        self.entitySettingsClipboard = v;
      },
      get topologyRevision() {
        return self.topologyRevision;
      },
      set topologyRevision(v) {
        self.topologyRevision = v;
      },
      allocateMachineId: () => this.nextMachineId++,
      allocateBeltItemUid: () => this.nextBeltItemUid++,
      allocateSpilledItemUid: () => this.nextSpilledItemUid++,
      allocateFallenTreeUid: () => this.nextFallenTreeUid++,
      allocateBlueprintUid: () => this.nextBlueprintUid++,
      getRecentTools: () => this.getRecentTools(),
      canFootprintFit: (
        gx,
        gz,
        width,
        height,
        ignoreMachine,
        allowWater,
        allowReplaceBelts,
        allowReplacePipes,
        variantItemId
      ) =>
        this.canFootprintFit(
          gx,
          gz,
          width,
          height,
          ignoreMachine,
          allowWater,
          allowReplaceBelts,
          allowReplacePipes,
          variantItemId
        ),
      getMachineModuleSlotLimit: (m) => this.getMachineModuleSlotLimit(m),
      registerMachineOccupancy: (m) => this.registerMachineOccupancy(m),
      getMapGenConfig: () => this.getMapGenConfig(),
      setMapGenConfig: (cfg) => {
        if (this.surfaceId.startsWith('space_platform')) {
          this.mapGenConfig = sanitizeCapytorioMapGenConfig(cfg);
        } else {
          const targetPlanet: CapytorioPlanetId = isCapytorioPlanetId(this.surfaceId)
            ? this.surfaceId
            : 'capys_world';
          this.mapGenConfig = setActiveCapytorioMapGen(cfg, targetPlanet);
        }
        this.syncSausageDogMapGenConfig();
      },
      serializeRails: () =>
        this.railNetwork ? this.railNetwork.serialize() : (this.stashedRailsData ?? undefined),
      serializeVehicles: () =>
        this.vehicleSystem
          ? this.vehicleSystem.serialize()
          : (this.stashedVehiclesData ?? undefined),
      serializeSausageDogs: () =>
        this.sausageDogSystem
          ? this.sausageDogSystem.serialize()
          : (this.stashedSausageDogsData ?? undefined),
      serializePlanetExtensions: () => {
        const vulcData = this.lavaWorldKernel
          ? this.lavaWorldKernel.serialize()
          : this.stashedPlanetExtensions?.lavaWorld;
        const hasVulc =
          Boolean(vulcData) &&
          ((vulcData!.claimedTerritoryIds?.length ?? 0) > 0 ||
            (vulcData!.activeTerritoryDogs?.length ?? 0) > 0 ||
            (vulcData!.totalShellsFired ?? 0) > 0);
        const fulgData = this.zappyWorldKernel
          ? this.zappyWorldKernel.serialize()
          : this.stashedPlanetExtensions?.zappyWorld;
        const hasFulg =
          Boolean(fulgData) &&
          ((fulgData!.stormTimeSec ?? 0) > 0 ||
            (fulgData!.totalStrikesHarvested ?? 0) > 0 ||
            (fulgData!.totalUnprotectedStuns ?? 0) > 0 ||
            (fulgData!.totalTeslaZaps ?? 0) > 0);
        const glebaData = this.swampWorldKernel
          ? this.swampWorldKernel.serialize()
          : this.stashedPlanetExtensions?.swampWorld;
        const hasGleba =
          Boolean(glebaData) &&
          ((glebaData!.activeSwampDogs?.length ?? 0) > 0 ||
            (glebaData!.freshnessBuckets?.length ?? 0) > 0 ||
            (glebaData!.totalFruitHarvested ?? 0) > 0 ||
            (glebaData!.totalItemsSpoiled ?? 0) > 0 ||
            (glebaData!.totalEggsHatched ?? 0) > 0 ||
            (glebaData!.totalSausagePupsProduced ?? 0) > 0 ||
            (glebaData!.totalRocketsFired ?? 0) > 0);
        const aquiloData = this.penguinWorldKernel
          ? this.penguinWorldKernel.serialize()
          : this.stashedPlanetExtensions?.penguinWorld;
        const hasAquilo =
          Boolean(aquiloData) &&
          ((aquiloData!.totalFusionPowerMwh ?? 0) > 0 ||
            (aquiloData!.totalRailgunShots ?? 0) > 0 ||
            aquiloData!.solarSystemEdgeReached === true ||
            (aquiloData!.boopedPlanetDistanceKm ?? 0) > 0 ||
            (aquiloData!.totalPromethiumChunksHarvested ?? 0) > 0);
        const mergedOverlayMap = new Map<
          string,
          [number, number, import('../planets/CapytorioPlanetContracts').CapytorioTileOverlayKind]
        >();
        const stashOverlays = this.stashedPlanetExtensions?.tileOverlays;
        if (stashOverlays && (!this.swampWorldKernel || !this.penguinWorldKernel)) {
          for (let i = 0; i < stashOverlays.length; i++) {
            const ov = stashOverlays[i];
            mergedOverlayMap.set(`${ov[0]},${ov[1]}`, ov);
          }
        }
        if (this.swampWorldKernel) {
          const gOv = this.swampWorldKernel.exportTileOverlays();
          for (let i = 0; i < gOv.length; i++) {
            mergedOverlayMap.set(`${gOv[i][0]},${gOv[i][1]}`, gOv[i]);
          }
        }
        if (this.penguinWorldKernel) {
          const aOv = this.penguinWorldKernel.exportTileOverlays();
          for (let i = 0; i < aOv.length; i++) {
            mergedOverlayMap.set(`${aOv[i][0]},${aOv[i][1]}`, aOv[i]);
          }
        }
        if (this.surfaceTileOverlays.size > 0) {
          const sOv = this.surfaceTileOverlays.exportEntries();
          for (let i = 0; i < sOv.length; i++) {
            mergedOverlayMap.set(`${sOv[i][0]},${sOv[i][1]}`, sOv[i]);
          }
        }
        const tileOverlays = Array.from(mergedOverlayMap.values());
        if (!hasVulc && !hasFulg && !hasGleba && !hasAquilo && tileOverlays.length === 0) {
          return undefined;
        }
        return {
          ...(hasVulc && vulcData ? { lavaWorld: vulcData } : {}),
          ...(hasFulg && fulgData ? { zappyWorld: fulgData } : {}),
          ...(hasGleba && glebaData ? { swampWorld: glebaData } : {}),
          ...(hasAquilo && aquiloData ? { penguinWorld: aquiloData } : {}),
          ...(tileOverlays.length > 0 ? { tileOverlays } : {}),
        };
      },
      hydrateRails: (data) => {
        if (this.railNetwork) {
          this.railNetwork.hydrate(data);
          this.stashedRailsData = null;
        } else {
          this.stashedRailsData = data ?? null;
        }
      },
      hydrateVehicles: (data) => {
        if (this.vehicleSystem) {
          this.vehicleSystem.hydrate(data);
          this.stashedVehiclesData = null;
        } else {
          this.stashedVehiclesData = data ?? null;
        }
      },
      hydrateSausageDogs: (data) => {
        if (this.sausageDogSystem) {
          this.sausageDogSystem.hydrate(data);
          this.stashedSausageDogsData = null;
        } else {
          this.stashedSausageDogsData = data ?? null;
        }
      },
      hydratePlanetExtensions: (data) => {
        if (data?.tileOverlays && data.tileOverlays.length > 0) {
          const existing = this.surfaceTileOverlays.exportEntries();
          this.surfaceTileOverlays.importEntries(data.tileOverlays, false);
          if (existing.length > 0) {
            this.surfaceTileOverlays.importEntries(existing, false);
          }
        }
        const mergedOverlays =
          this.surfaceTileOverlays.size > 0
            ? this.surfaceTileOverlays.exportEntries()
            : data?.tileOverlays;
        if (this.lavaWorldKernel) {
          this.lavaWorldKernel.hydrate(data?.lavaWorld);
        }
        if (this.zappyWorldKernel) {
          this.zappyWorldKernel.hydrate(data?.zappyWorld);
        }
        if (this.swampWorldKernel) {
          this.swampWorldKernel.hydrate(data?.swampWorld);
          this.swampWorldKernel.importTileOverlays(mergedOverlays);
        }
        if (this.penguinWorldKernel) {
          this.penguinWorldKernel.hydrate(data?.penguinWorld);
          this.penguinWorldKernel.importTileOverlays(mergedOverlays);
        }
        this.stashedPlanetExtensions = data ? { ...data } : null;
      },
      serializeSpoilageState: () => this.spoilageSystem.serialize(),
      hydrateSpoilageState: (data, legacyBuckets, machineIdMap) => {
        this.spoilageSystem.hydrate(data, machineIdMap);
        if (legacyBuckets && legacyBuckets.length > 0) {
          this.spoilageSystem.mergeLegacyFreshnessBuckets(legacyBuckets, machineIdMap);
        }
      },
      markHydratedAndRecomputePower: () => {
        this.machineListDirty = true;
        this.powerDirty = true;
        this.fluidNetwork.markDirty();
        this.heatNetwork.markDirty();
        this.circuitNetwork.markDirty();
        this.ensureFluidNetworkSynced();
        this.recomputePowerMetrics();
        stepPersonalEquipmentGrid(this.equipmentGrid, 0, this.solarOutput01, this.equipmentEffects);
      },
    };

    // Pre-allocate zero-allocation step contexts for Railways, Vehicles, and Sausage Dogs
    this.railStepCtx = {
      heroLx: 0,
      heroLz: 0,
      heroInVehicle: false,
      onTrainBoopHero: (pushX, pushZ, trainId) => {
        this.activeStepCallbacks?.onTrainBoopHero?.(pushX, pushZ, trainId);
      },
      onTrainWhistle: (lx, lz) => {
        this.activeStepCallbacks?.onTrainWhistle?.(lx, lz);
      },
      getCircuitSignalsForStop: (stopId) => {
        const rn = this.railNetwork;
        if (!rn) return null;
        const st = rn.getTrainStopById(stopId);
        if (!st) return null;
        return this.readStopCircuitSignalsIntoScratch(st.id, st.gx, st.gz);
      },
      getCircuitSignalsForSignal: (signalId) => {
        const rn = this.railNetwork;
        if (!rn) return null;
        const sigs = rn.getAllSignals();
        for (let i = 0; i < sigs.length; i++) {
          const sg = sigs[i];
          if (sg.id === signalId) {
            return this.readAdjacentCircuitSignalsIntoScratch(sg.gx, sg.gz);
          }
        }
        return null;
      },
    };

    this.vehicleStepCtx = {
      moveX: 0,
      moveZ: 0,
      fireHeld: false,
      freeBuildMode: false,
      isTileWater: (gx, gz) =>
        this.isTileWaterFn(gx, gz) &&
        !doesSurfaceTileOverlayMakeWaterBuildable(this.surfaceId, this.getTileOverlayAt(gx, gz)),
      isTileSolidBuilding: (gx, gz) => this.isTileSolidForVehicles(gx, gz),
      isTileCliff: (gx, gz) => this.hasCliffAt(gx, gz),
      getGroundSpeedMultiplierAt: (lx, lz) => this.getTileVehicleSpeedMultiplierAt(lx, lz),
      hasTreeAt: (gx, gz) => this.hasTreeAt(gx, gz),
      harvestTreeAt: (gx, gz) => this.harvestTreeAtForVehicle(gx, gz),
      findNearestDogTarget: (lx, lz, maxRangeMeters) => {
        const found = this.findNearestAnyPlanetDog(lx, lz, maxRangeMeters);
        if (!found) return null;
        this.vehicleDogTargetScratch.dogId = found.dogId;
        this.vehicleDogTargetScratch.lx = found.lx;
        this.vehicleDogTargetScratch.lz = found.lz;
        this.vehicleDogTargetScratch.distMeters = found.distMeters;
        return this.vehicleDogTargetScratch;
      },
      onWeaponFire: (
        vehicleId,
        _vehicleKind,
        targetDogId,
        targetLx,
        targetLz,
        rawDamage,
        damageType,
        splashRadiusMeters,
        ammoItemId
      ) => {
        const veh = this.vehicleSystem?.getVehicleById(vehicleId);
        const startLx = veh ? veh.lx : targetLx;
        const startLz = veh ? veh.lz : targetLz;
        if (ammoItemId === 'atomic_bomb') {
          this.triggerAtomicMegaBoop(targetLx, targetLz);
        } else {
          if (targetDogId !== null) {
            this.applyUnifiedDamageToDogById(targetDogId, targetLx, targetLz, rawDamage, damageType);
          }
          if (splashRadiusMeters > 0) {
            this.applyRadialNonLethalBurst(
              targetLx,
              targetLz,
              splashRadiusMeters,
              rawDamage * 0.5,
              damageType,
              targetDogId
            );
          }
        }
        const ds = this.sausageDogSystem;
        if (ds) {
          const vfxKind = damageType === 'fire' ? 'flame' : damageType === 'explosion' ? 'boop' : 'muzzle';
          const vfxColor =
            ammoItemId === 'atomic_bomb'
              ? 0x4ade80
              : damageType === 'fire'
                ? 0xf97316
                : damageType === 'explosion'
                  ? 0xfacc15
                  : 0xfde047;
          ds.recordTurretVfx(
            vfxKind,
            startLx,
            1.3,
            startLz,
            targetLx,
            0.7,
            targetLz,
            ammoItemId === 'atomic_bomb' ? 0.5 : 0.18,
            vfxColor,
            ammoItemId === 'atomic_bomb' ? 3.5 : 1.2
          );
        }
        this.activeStepCallbacks?.onTurretFire?.(damageType, startLx, startLz);
      },
      onVehicleHorn: (lx, lz, kind) => {
        this.activeStepCallbacks?.onVehicleHorn?.(lx, lz, kind);
      },
      getWeaponDamageMultiplier: (ammoCategory) => this.getWeaponDamageMultiplier(ammoCategory),
      getWeaponSpeedMultiplier: (ammoCategory) => this.getWeaponSpeedMultiplier(ammoCategory),
      onVehicleBeeportPulse: (vehicleId, lx, lz, radiusTiles, beeportBots) => {
        this.handleVehicleBeeportPulse(vehicleId, lx, lz, radiusTiles, beeportBots);
      },
    };

    this.dogStepCtx = {
      heroLx: 0,
      heroLy: 0,
      heroLz: 0,
      heroRadius: HERO_COLLISION_RADIUS,
      heroInVehicle: false,
      factoryActivityScore: 0,
      topologyRevision: 0,
      pollutionUnits: 0,
      pollutionRadiusTiles: 0,
      consumeChunkPollutionForKennel: (gx, gz, maxAmount) =>
        this.pollutionGrid.consumeAtTile(gx, gz, maxAmount),
      sampleChunkPollutionAt: (gx, gz) => this.pollutionGrid.sampleAtTile(gx, gz),
      sampleFactorioBiterSpawnersInChunk: (cx, cy) =>
        getActiveCapytorioPlanet() === 'capys_world'
          ? sampleCapytorioBiterSpawnersInChunk(cx, cy)
          : EMPTY_BITER_SPAWNERS_INT16,
      isTileWater: this.isTileWaterMemoFn,
      isTileSolidForDogs: (gx, gz) => this.isTileSolidForDogs(gx, gz),
      isTileHardWallForDogs: (gx, gz) => this.isTileHardWallForDogs(gx, gz),
      hasTreeAt: (gx, gz) => this.hasTreeAt(gx, gz),
      resolveSolidMachinePush: this.resolveSolidMachinePushFn,
      resolveStandingTreePush: this.resolveStandingTreePushFn,
      resolveUfoPush: this.resolveUfoPushFn,
      resolveFallenTreePush: this.resolveFallenTreePushFn,
      findNearestOrangeSource: (lx, lz, maxDistMeters, out, isExcludedTile) => {
        const maxDistSq = maxDistMeters * maxDistMeters;
        let bestDistSq = maxDistSq;
        let found = false;
        for (let i = 0; i < this.spilledItems.length; i++) {
          const sp = this.spilledItems[i];
          if (sp.isProtectedRecovery) continue;
          if (sp.item !== 'orange' && (sp.item as string) !== 'fresh_orange') continue;
          if (
            isExcludedTile &&
            isExcludedTile(
              Math.round(sp.lx / CAPYTORIO_TILE_SIZE),
              Math.round(sp.lz / CAPYTORIO_TILE_SIZE)
            )
          ) {
            continue;
          }
          const dx = sp.lx - lx;
          const dz = sp.lz - lz;
          const dSq = dx * dx + dz * dz;
          if (dSq <= bestDistSq) {
            bestDistSq = dSq;
            out.lx = sp.lx;
            out.lz = sp.lz;
            out.itemId = sp.item;
            found = true;
          }
        }
        // Also sense rolling/resting felled trees that still carry oranges (PR #62 hook, zero allocations)
        for (let i = 0; i < this.fallenTrees.length; i++) {
          const tree = this.fallenTrees[i];
          if (tree.orangesRemaining <= 0) continue;
          computeFallenTreeMidpoint(tree, this.fallenTreeMidScratch);
          if (
            isExcludedTile &&
            isExcludedTile(
              Math.round(this.fallenTreeMidScratch.x / CAPYTORIO_TILE_SIZE),
              Math.round(this.fallenTreeMidScratch.z / CAPYTORIO_TILE_SIZE)
            )
          ) {
            continue;
          }
          const dx = this.fallenTreeMidScratch.x - lx;
          const dz = this.fallenTreeMidScratch.z - lz;
          const dSq = dx * dx + dz * dz;
          if (dSq <= bestDistSq) {
            bestDistSq = dSq;
            out.lx = this.fallenTreeMidScratch.x;
            out.lz = this.fallenTreeMidScratch.z;
            out.itemId = 'orange';
            found = true;
          }
        }
        return found;
      },
      findNearbyBeltOrItemTarget: (lx, lz, searchRadiusTiles, isExcludedTile) =>
        this.findNearbyBeltOrItemTargetForDog(lx, lz, searchRadiusTiles, isExcludedTile),
      tryStealBeltOrSpilledItemAt: (gx, gz) => this.tryStealBeltOrSpilledItemForDog(gx, gz),
      getBeltTileInfo: (gx, gz) => this.getBeltTileInfoForDog(gx, gz),
      findPairedTunnelExit: (entryGx, entryGz, dir, variantItemId) =>
        this.findPairedTunnelExitForDog(entryGx, entryGz, dir, variantItemId),
      isTunnelMachineAlive: (machineId) => {
        const m = this.machineByIdMap.get(machineId);
        return Boolean(m && m.type === 'tunnel');
      },
      resolveSplitterOutputTile: (splitterMachineId) =>
        this.resolveSplitterOutputTileForDog(splitterMachineId),
      spawnProtectedRecoveryItem: (itemId, lx, lz) =>
        this.spawnProtectedRecoveryItem(itemId, lx, lz),
      onDogHopNipHero: (dogId, lx, lz) => {
        this.activeStepCallbacks?.onDogHopNipHero?.(dogId, lx, lz);
      },
      onDogYip: (lx, lz) => {
        this.activeStepCallbacks?.onDogYip?.(lx, lz);
      },
      onDogTunnelWhoosh: (lx, lz) => {
        this.activeStepCallbacks?.onDogTunnelWhoosh?.(lx, lz);
      },
      onDogBoopPop: (lx, lz, poppedCount) => {
        this.activeStepCallbacks?.onDogBoopPop?.(lx, lz, poppedCount);
      },
      onKennelItemsChanged: (_kennelId, gx, gz) => {
        this.wakeMachinesAroundKennel(gx, gz);
      },
    };

    const isSurfaceSnap =
      initialState &&
      typeof initialState === 'object' &&
      !isCapytorioSaveEnvelope(initialState) &&
      typeof (initialState as CapytorioSurfaceSnapshot).surfaceId === 'string' &&
      Array.isArray((initialState as CapytorioSurfaceSnapshot).machines);

    if (initialState && (isCapytorioSaveEnvelope(initialState) || isSurfaceSnap)) {
      this.applySurfaceContextFromSerialized(initialState);
      this.hydrate(initialState);
    } else {
      this.mapGenConfig = resetActiveCapytorioMapGenToDefault();
      this.resetToBlankStarterField();
    }
    if (hasSimLabObserver()) {
      notifySimLabWorldCreated('factory', this, { surfaceId: this.surfaceId });
    }
  }

  private applySurfaceContextFromSerialized(
    raw: CapytorioSaveEnvelope | CapytorioSurfaceSnapshot
  ): void {
    const rawSid = isCapytorioSaveEnvelope(raw)
      ? typeof raw.universe.activeSurfaceId === 'string' && raw.universe.activeSurfaceId.trim().length > 0
        ? raw.universe.activeSurfaceId.trim()
        : null
      : typeof raw.surfaceId === 'string' && raw.surfaceId.trim().length > 0
        ? raw.surfaceId.trim()
        : null;
    if (!rawSid || rawSid === this.surfaceId) return;
    this.surfaceId = rawSid;
    this.surfaceProperties = resolveCapytorioSurfaceProperties(rawSid, CAPYTORIO_PLANET_CATALOG);
    if (rawSid.startsWith('space_platform')) {
      this.sausageDogsEnabled = false;
      this.solarOutput01 = this.surfaceProperties.solarPowerInSpacePct / 100;
    } else {
      this.sausageDogsEnabled = rawSid === 'capys_world';
    }
  }

  private syncSausageDogMapGenConfig(): void {
    const cfg = this.mapGenConfig;
    this.sausageDogSystem?.setMapGenConfig(
      cfg.seed,
      cfg.startingArea,
      cfg.sausageDogKennelFrequency ?? 1.0,
      Boolean(cfg.peacefulSausageDogs)
    );
  }

  public setHeroRuntimeState(lx: number, lz: number, ly?: number): void {
    if (Number.isFinite(lx)) this.heroLx = lx;
    if (Number.isFinite(lz)) this.heroLz = lz;
    if (typeof ly === 'number' && Number.isFinite(ly)) this.heroLy = ly;
  }

  public setVehicleDriveInput(moveX: number, moveZ: number, fireHeld: boolean): void {
    this.vehicleMoveX = Number.isFinite(moveX) ? moveX : 0;
    this.vehicleMoveZ = Number.isFinite(moveZ) ? moveZ : 0;
    this.vehicleFireHeld = Boolean(fireHeld);
  }

  public setPeacefulSausageDogs(peaceful: boolean): void {
    const next = Boolean(peaceful);
    this.mapGenConfig = setActiveCapytorioMapGen({ ...this.mapGenConfig, peacefulSausageDogs: next });
    this.sausageDogSystem?.setPeacefulMode(next);
  }

  public setMaxSausageDogLength(maxLength: number): void {
    const next =
      typeof maxLength === 'number' && Number.isFinite(maxLength)
        ? Math.max(2, Math.min(63, Math.round(maxLength)))
        : 24;
    this.maxSausageDogLengthValue = next;
    this.sausageDogSystem?.setMaxDogLength?.(next);
  }

  private wakeMachinesAroundKennel(gx: number, gz: number): void {
    for (let z = gz - 2; z <= gz + 5; z++) {
      for (let x = gx - 2; x <= gx + 5; x++) {
        const m = this.getMachineAt(x, z);
        if (m) {
          this.wakeMachineAndNeighbors(m);
        }
      }
    }
  }

  private readStopCircuitSignalsIntoScratch(
    stopId: number,
    gx: number,
    gz: number
  ): Readonly<Record<string, number>> | null {
    const virtualId = railStopCircuitId(stopId);
    const redNet = this.circuitNetwork.getNetworkIdForMachine(virtualId, 'red');
    const greenNet = this.circuitNetwork.getNetworkIdForMachine(virtualId, 'green');
    if (redNet > 0 || greenNet > 0) {
      const keys = this.railCircuitKeysScratch;
      const rec = this.railCircuitRecordScratch;
      for (let i = 0; i < keys.length; i++) {
        delete rec[keys[i]];
      }
      keys.length = 0;
      if (redNet > 0) {
        this.circuitNetwork.accumulateNetworkSignalsToRecord(redNet, 'red', rec, keys);
      }
      if (greenNet > 0) {
        this.circuitNetwork.accumulateNetworkSignalsToRecord(greenNet, 'green', rec, keys);
      }
      return rec;
    }
    return this.readAdjacentCircuitSignalsIntoScratch(gx, gz);
  }

  private readAdjacentCircuitSignalsIntoScratch(
    gx: number,
    gz: number
  ): Readonly<Record<string, number>> | null {
    const keys = this.railCircuitKeysScratch;
    const rec = this.railCircuitRecordScratch;
    for (let i = 0; i < keys.length; i++) {
      delete rec[keys[i]];
    }
    keys.length = 0;
    this.railCircuitSeenRedNets.length = 0;
    this.railCircuitSeenGreenNets.length = 0;

    let hasCircuitNeighbor = false;
    const machines = this.machineStepList;
    for (let i = 0; i < machines.length; i++) {
      const m = machines[i];
      if (Math.abs(m.gx - gx) > 2 || Math.abs(m.gz - gz) > 2) continue;

      const redNet = this.circuitNetwork.getNetworkIdForMachine(m.id, 'red');
      if (redNet > 0) {
        hasCircuitNeighbor = true;
        let seen = false;
        for (let r = 0; r < this.railCircuitSeenRedNets.length; r++) {
          if (this.railCircuitSeenRedNets[r] === redNet) {
            seen = true;
            break;
          }
        }
        if (!seen) {
          this.railCircuitSeenRedNets.push(redNet);
          this.circuitNetwork.accumulateNetworkSignalsToRecord(redNet, 'red', rec, keys);
        }
      }

      const greenNet = this.circuitNetwork.getNetworkIdForMachine(m.id, 'green');
      if (greenNet > 0) {
        hasCircuitNeighbor = true;
        let seen = false;
        for (let g = 0; g < this.railCircuitSeenGreenNets.length; g++) {
          if (this.railCircuitSeenGreenNets[g] === greenNet) {
            seen = true;
            break;
          }
        }
        if (!seen) {
          this.railCircuitSeenGreenNets.push(greenNet);
          this.circuitNetwork.accumulateNetworkSignalsToRecord(greenNet, 'green', rec, keys);
        }
      }

      if (
        redNet === 0 &&
        greenNet === 0 &&
        m.variantItemId === 'constant_combinator' &&
        m.constantConfig?.enabled
      ) {
        hasCircuitNeighbor = true;
        const sigs = m.constantConfig.signals;
        for (let s = 0; s < sigs.length; s++) {
          const entry = sigs[s];
          const val = entry.count | 0;
          if (!entry.signal || val === 0) continue;
          const prev = rec[entry.signal];
          if (prev === undefined) {
            rec[entry.signal] = val;
            keys.push(entry.signal);
          } else {
            rec[entry.signal] = (prev + val) | 0;
          }
        }
      }
    }

    return hasCircuitNeighbor ? rec : null;
  }

  private handleVehicleBeeportPulse(
    vehicleId: number,
    lx: number,
    lz: number,
    radiusTiles: number,
    beeportBotsArg?: number
  ): void {
    if (!Number.isFinite(radiusTiles) || radiusTiles <= 0) return;
    const veh = this.vehicleSystem?.getVehicleById(vehicleId);
    if (!veh) return;
    const beeportBots =
      typeof beeportBotsArg === 'number' && Number.isFinite(beeportBotsArg) && beeportBotsArg > 0
        ? beeportBotsArg
        : 10;
    const centerGx = lx / CAPYTORIO_TILE_SIZE;
    const centerGz = lz / CAPYTORIO_TILE_SIZE;
    const rSq = radiusTiles * radiusTiles;
    let opsRemaining = Math.max(4, Math.min(25, Math.ceil(beeportBots / 4)));

    // 1. Construct pending ghosts within beeport radius (borrowing from Capytron trunk first)
    const ghosts = this.botNetwork.pendingGhosts;
    for (let g = ghosts.length - 1; g >= 0 && opsRemaining > 0; g--) {
      const ghost = ghosts[g];
      const dx = ghost.gx - centerGx;
      const dz = ghost.gz - centerGz;
      if (dx * dx + dz * dz > rSq) continue;

      const itemKey = encodeQualityItemKey(ghost.toolId as CapytorioItemId, ghost.quality);
      let borrowedFromTrunk = false;
      if (!this.freeBuildMode && (veh.trunkInventory[itemKey] ?? 0) >= 1) {
        const nextTrunk = (veh.trunkInventory[itemKey] ?? 1) - 1;
        if (nextTrunk <= 0) delete veh.trunkInventory[itemKey];
        else veh.trunkInventory[itemKey] = nextTrunk;
        this.addPocketItem(itemKey, 1);
        borrowedFromTrunk = true;
      }
      if (this.freeBuildMode || this.getPocketItemCount(itemKey) >= 1) {
        if (this.buildConstructionGhost(ghost)) {
          ghosts.splice(g, 1);
          opsRemaining--;
          continue;
        }
      }
      if (borrowedFromTrunk) {
        this.consumePocketItem(itemKey, 1);
        veh.trunkInventory[itemKey] = (veh.trunkInventory[itemKey] ?? 0) + 1;
      }
    }

    if (opsRemaining <= 0) return;

    // 2. Fulfill marked deconstructions, upgrades, and repairs within radius
    const machines = this.machineStepList;
    for (let i = 0; i < machines.length && opsRemaining > 0; i++) {
      const m = machines[i];
      const dx = m.gx - centerGx;
      const dz = m.gz - centerGz;
      if (dx * dx + dz * dz > rSq) continue;

      if (m.markedForDeconstruction) {
        m.markedForDeconstruction = false;
        if (this.demolishAt(m.gx, m.gz) !== null) {
          opsRemaining--;
        }
        continue;
      }

      if (m.markedUpgradeVariant) {
        const toVariant = m.markedUpgradeVariant;
        const toQuality = m.markedUpgradeQuality ?? m.quality;
        const itemKey = encodeQualityItemKey(toVariant, toQuality);
        let borrowedFromTrunk = false;
        if (!this.freeBuildMode && (veh.trunkInventory[itemKey] ?? 0) >= 1) {
          const nextTrunk = (veh.trunkInventory[itemKey] ?? 1) - 1;
          if (nextTrunk <= 0) delete veh.trunkInventory[itemKey];
          else veh.trunkInventory[itemKey] = nextTrunk;
          this.addPocketItem(itemKey, 1);
          borrowedFromTrunk = true;
        }
        if (this.freeBuildMode || this.getPocketItemCount(itemKey) >= 1) {
          m.markedUpgradeVariant = null;
          m.markedUpgradeQuality = null;
          if (this.upgradeMachinePreservingState(m.id, toVariant, toQuality)) {
            opsRemaining--;
            continue;
          }
          m.markedUpgradeVariant = toVariant;
          m.markedUpgradeQuality = toQuality ?? null;
        }
        if (borrowedFromTrunk) {
          this.consumePocketItem(itemKey, 1);
          veh.trunkInventory[itemKey] = (veh.trunkInventory[itemKey] ?? 0) + 1;
        }
        continue;
      }

      if (
        (typeof m.integrity === 'number' && m.integrity < 100) ||
        (typeof m.integrity01 === 'number' && m.integrity01 < 0.999)
      ) {
        m.integrity = 100;
        m.integrity01 = 1.0;
        opsRemaining--;
      }
    }

    // Upgrade stopped rolling stock cars marked for quality upgrade within vehicle beeport radius
    if (opsRemaining > 0 && this.railNetwork) {
      const trains = this.railNetwork.getAllTrains();
      for (let t = 0; t < trains.length && opsRemaining > 0; t++) {
        const tr = trains[t];
        if (!tr.holdForBotUpgrade || Math.abs(tr.speedMps) > 0.15) continue;
        for (let c = 0; c < tr.cars.length && opsRemaining > 0; c++) {
          const car = tr.cars[c];
          const targetQ = car.markedUpgradeQuality;
          if (!targetQ) continue;
          const carGx = car.lx / CAPYTORIO_TILE_SIZE;
          const carGz = car.lz / CAPYTORIO_TILE_SIZE;
          const dx = carGx - centerGx;
          const dz = carGz - centerGz;
          if (dx * dx + dz * dz > rSq) continue;
          const itemKey = encodeQualityItemKey(car.kind, targetQ);
          let borrowedFromTrunk = false;
          if (!this.freeBuildMode && (veh.trunkInventory[itemKey] ?? 0) >= 1) {
            const nextTrunk = (veh.trunkInventory[itemKey] ?? 1) - 1;
            if (nextTrunk <= 0) delete veh.trunkInventory[itemKey];
            else veh.trunkInventory[itemKey] = nextTrunk;
            this.addPocketItem(itemKey, 1);
            borrowedFromTrunk = true;
          }
          if (this.upgradeRollingStockCarWithEconomy(tr.id, car.id, targetQ)) {
            opsRemaining--;
          } else if (borrowedFromTrunk) {
            this.consumePocketItem(itemKey, 1);
            veh.trunkInventory[itemKey] = (veh.trunkInventory[itemKey] ?? 0) + 1;
          }
        }
      }
    }
  }

  public setVehicleLogisticRequests(
    vehicleId: number,
    requests: ReadonlyArray<{ item: CapytorioItemId; count: number; quality?: CapytorioQualityId }>
  ): boolean {
    if (!this.vehicleSystem) return false;
    return this.vehicleSystem.setVehicleLogisticRequests(vehicleId, requests);
  }

  private stepCapytronLogisticRequests(dt: number): void {
    if (!this.vehicleSystem) return;
    const vehicles = this.vehicleSystem.getAllVehicles();
    if (vehicles.length === 0) return;

    let anyHasRequests = false;
    for (let i = 0; i < vehicles.length; i++) {
      const v = vehicles[i];
      if (v.kind === 'capytron' && v.logisticRequests && v.logisticRequests.length > 0) {
        anyHasRequests = true;
        break;
      }
    }
    if (!anyHasRequests) return;

    this.vehicleLogisticTimerSec += dt;
    if (this.vehicleLogisticTimerSec < 0.2) return;
    this.vehicleLogisticTimerSec = 0;

    const machines = this.machineStepList;
    const maxLogRadius = CAPYTORIO_BEEPORT_LOGISTIC_RADIUS;

    for (let vi = 0; vi < vehicles.length; vi++) {
      const v = vehicles[vi];
      if (v.kind !== 'capytron' || !v.logisticRequests || v.logisticRequests.length === 0) continue;
      const vGx = v.lx / CAPYTORIO_TILE_SIZE;
      const vGz = v.lz / CAPYTORIO_TILE_SIZE;

      // Locate a powered Beeport whose 50x50 logistic zone covers this Capytron
      let coveringBeeport: CapytorioMachine | null = null;
      for (let mi = 0; mi < machines.length; mi++) {
        const m = machines[mi];
        if (m.variantItemId !== 'beeport') continue;
        if ((m.powerSatisfaction01 ?? 1) < 0.2) continue;
        if (Math.abs(m.gx - vGx) > maxLogRadius || Math.abs(m.gz - vGz) > maxLogRadius) continue;
        const availForagers =
          Math.floor(m.inputBuffer.forager_bee ?? 0) + Math.floor(m.outputBuffer.forager_bee ?? 0);
        if (!this.freeBuildMode && availForagers < 1) continue;
        coveringBeeport = m;
        break;
      }
      if (!coveringBeeport) continue;

      let deliveriesRemaining = 4;
      for (let ri = 0; ri < v.logisticRequests.length && deliveriesRemaining > 0; ri++) {
        const req = v.logisticRequests[ri];
        const itemKey = encodeQualityItemKey(req.item, req.quality);
        const curTrunk = v.trunkInventory[itemKey] ?? 0;
        const deficit = req.count - curTrunk;
        if (deficit <= 0) continue;

        let remainingNeed = Math.min(deficit, deliveriesRemaining * 4);
        for (let mi = 0; mi < machines.length && remainingNeed > 0; mi++) {
          const chest = machines[mi];
          const cv = chest.variantItemId;
          if (
            cv !== 'active_provider_chest' &&
            cv !== 'passive_provider_chest' &&
            cv !== 'storage_chest' &&
            cv !== 'buffer_chest'
          ) {
            continue;
          }
          if (
            Math.abs(chest.gx - coveringBeeport.gx) > maxLogRadius ||
            Math.abs(chest.gz - coveringBeeport.gz) > maxLogRadius
          ) {
            continue;
          }
          const avail = Math.floor(chest.outputBuffer[itemKey] ?? 0);
          if (avail <= 0) continue;
          const take = Math.min(avail, remainingNeed);
          const nextChest = avail - take;
          if (nextChest <= 0) delete chest.outputBuffer[itemKey];
          else chest.outputBuffer[itemKey] = nextChest;
          v.trunkInventory[itemKey] = (v.trunkInventory[itemKey] ?? 0) + take;
          remainingNeed -= take;
          deliveriesRemaining--;
          this.wakeMachineAndNeighbors(chest);
        }
      }
    }
  }

  public boopShooSausageDog(targetDogId?: number | null): CapytorioDogBoopResult | null {
    if (!this.sausageDogSystem) return null;
    return this.sausageDogSystem.applyOnFootBoopShoo(
      this.heroLx,
      this.heroLz,
      targetDogId ?? null,
      this.dogStepCtx
    );
  }

  public spawnTestSausageDogRaid(): number {
    if (!this.sausageDogSystem) return 0;
    const gx = Math.round(this.heroLx / CAPYTORIO_TILE_SIZE);
    const gz = Math.round(this.heroLz / CAPYTORIO_TILE_SIZE);
    return this.sausageDogSystem.spawnTestRaid(gx, gz, this.dogStepCtx);
  }

  public fireVehicleManual(): boolean {
    if (!this.vehicleSystem) return false;
    this.vehicleStepCtx.moveX = this.vehicleMoveX;
    this.vehicleStepCtx.moveZ = this.vehicleMoveZ;
    this.vehicleStepCtx.fireHeld = true;
    this.vehicleStepCtx.freeBuildMode = this.freeBuildMode;
    return this.vehicleSystem.fireManual(this.vehicleStepCtx);
  }

  public isGateOpen(m: CapytorioMachine | null | undefined): boolean {
    return Boolean(m && m.variantItemId === 'gate' && (m.gateOpen01 ?? 0) > 0.45);
  }

  public isTileSolidForDogs(gx: number, gz: number): boolean {
    const m = this.getMachineAt(gx, gz);
    if (!m) return false;
    if (m.variantItemId === 'stone_wall' || m.variantItemId === 'gate') return true;
    return isCapytorioMachineSolid(m.type, m.variantItemId);
  }

  /**
   * Returns true strictly for hard defensive perimeter tiles (`stone_wall` and `gate`)
   * that Sausage Dogs can never squeeze past (unlike regular factory buildings with 0.48 m seams).
   */
  public isTileHardWallForDogs(gx: number, gz: number): boolean {
    const m = this.getMachineAt(gx, gz);
    if (!m) return false;
    return m.variantItemId === 'stone_wall' || m.variantItemId === 'gate';
  }

  public isTileSolidForVehicles(gx: number, gz: number): boolean {
    const m = this.getMachineAt(gx, gz);
    if (!m) return false;
    if (m.type === 'belt' || m.type === 'splitter' || m.type === 'tunnel') return false;
    if (this.isGateOpen(m)) return false;
    return true;
  }

  private isMachineBeltTileJammed(m: CapytorioMachine): boolean {
    if (!this.sausageDogsEnabled || !this.sausageDogSystem) return false;
    if (this.sausageDogSystem.isBeltTileJammedAt) {
      return this.sausageDogSystem.isBeltTileJammedAt(m.gx, m.gz);
    }
    return this.sausageDogSystem.isBeltTileJammed(
      m.tileKeyCached ?? (m.tileKeyCached = tileKey(m.gx, m.gz))
    );
  }

  private harvestTreeAtForVehicle(gx: number, gz: number): boolean {
    if (!this.hasTreeAt(gx, gz)) return false;
    this.harvestedTrees.add(tileKey(gx, gz));
    this.pollutionGrid.invalidateAbsorptionAtTile(gx, gz);
    this.topologyRevision++;
    return true;
  }

  private findNearbyBeltOrItemTargetForDog(
    lx: number,
    lz: number,
    searchRadiusTiles: number,
    isExcludedTile?: (gx: number, gz: number) => boolean
  ): { lx: number; lz: number; gx: number; gz: number; kind: 'belt' | 'spilled' } | null {
    const maxDistM = searchRadiusTiles * CAPYTORIO_TILE_SIZE;
    const maxDistSq = maxDistM * maxDistM;
    let bestDistSq = maxDistSq;
    let found = false;

    const belts = this.beltLikeStepList;
    for (let i = 0; i < belts.length; i++) {
      const m = belts[i];
      if (m.beltItems.length === 0) continue;
      if (isExcludedTile && isExcludedTile(m.gx, m.gz)) continue;
      const mx = m.gx * CAPYTORIO_TILE_SIZE;
      const mz = m.gz * CAPYTORIO_TILE_SIZE;
      const dx = mx - lx;
      // Exact early-out: |dx| >= maxDistM implies dSq >= maxDistSq >= bestDistSq.
      if (dx >= maxDistM || dx <= -maxDistM) continue;
      const dz = mz - lz;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        this.dogNearbyTargetScratch.lx = mx;
        this.dogNearbyTargetScratch.lz = mz;
        this.dogNearbyTargetScratch.gx = m.gx;
        this.dogNearbyTargetScratch.gz = m.gz;
        this.dogNearbyTargetScratch.kind = 'belt';
        found = true;
      }
    }

    for (let i = 0; i < this.spilledItems.length; i++) {
      const sp = this.spilledItems[i];
      if (sp.isProtectedRecovery) continue;
      const spGx = Math.round(sp.lx / CAPYTORIO_TILE_SIZE);
      const spGz = Math.round(sp.lz / CAPYTORIO_TILE_SIZE);
      if (isExcludedTile && isExcludedTile(spGx, spGz)) continue;
      const dx = sp.lx - lx;
      const dz = sp.lz - lz;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        this.dogNearbyTargetScratch.lx = sp.lx;
        this.dogNearbyTargetScratch.lz = sp.lz;
        this.dogNearbyTargetScratch.gx = spGx;
        this.dogNearbyTargetScratch.gz = spGz;
        this.dogNearbyTargetScratch.kind = 'spilled';
        found = true;
      }
    }

    return found ? this.dogNearbyTargetScratch : null;
  }

  private tryStealBeltOrSpilledItemForDog(gx: number, gz: number): CapytorioItemId | null {
    const m = this.getMachineAt(gx, gz);
    if (m && (m.type === 'belt' || m.type === 'splitter' || m.type === 'tunnel') && m.beltItems.length > 0) {
      const top = m.beltItems[m.beltItems.length - 1];
      const sc = top.stackCount ?? 1;
      if (sc > 1) {
        top.stackCount = sc - 1;
        this.wakeMachineAndNeighbors(m);
        return top.item;
      }
      const stolen = m.beltItems.pop();
      this.wakeMachineAndNeighbors(m);
      return stolen ? stolen.item : null;
    }
    const cx = gx * CAPYTORIO_TILE_SIZE;
    const cz = gz * CAPYTORIO_TILE_SIZE;
    const half = CAPYTORIO_TILE_SIZE * 0.65;
    for (let i = 0; i < this.spilledItems.length; i++) {
      const sp = this.spilledItems[i];
      if (sp.isProtectedRecovery) continue;
      if (Math.abs(sp.lx - cx) <= half && Math.abs(sp.lz - cz) <= half) {
        this.spilledItems.splice(i, 1);
        this.spilledSpatialGridDirty = true;
        this.wakeNeighborsAroundTile(gx, gz);
        return sp.item;
      }
    }
    return null;
  }

  private getBeltTileInfoForDog(gx: number, gz: number): CapytorioDogBeltTarget | null {
    const m = this.getMachineAt(gx, gz);
    if (!m || (m.type !== 'belt' && m.type !== 'splitter' && m.type !== 'tunnel')) {
      return null;
    }
    this.dogBeltInfoScratch.gx = m.gx;
    this.dogBeltInfoScratch.gz = m.gz;
    this.dogBeltInfoScratch.machineId = m.id;
    this.dogBeltInfoScratch.kind = m.type;
    this.dogBeltInfoScratch.dir = m.dir;
    this.dogBeltInfoScratch.variantItemId = m.variantItemId;
    this.dogBeltInfoScratch.hasItem = m.beltItems.length > 0;
    this.dogBeltInfoScratch.beltSpeedMetersPerSec =
      this.getBeltSpeedTilesPerSec() * (m.tierMult ?? 1.0) * CAPYTORIO_TILE_SIZE;
    return this.dogBeltInfoScratch;
  }

  private findPairedTunnelExitForDog(
    entryGx: number,
    entryGz: number,
    dir: CapytorioDirection,
    variantItemId: CapytorioItemId
  ): { machineId: number; gx: number; gz: number; speedMetersPerSec: number } | null {
    const maxSpan = CAPYTORIO_UNDERGROUND_BELT_MAX_SPAN[variantItemId] ?? 5;
    const dx = DIR_DX[dir];
    const dz = DIR_DZ[dir];
    // Walk upstream along (-dx, -dz) across collinear same-tier/same-direction tunnels within maxSpan
    // to determine chain parity: even upstream count -> ENTRY hood, odd -> EXIT hood (never re-suck).
    let upstreamCount = 0;
    let curGx = entryGx;
    let curGz = entryGz;
    for (let hop = 0; hop < 32; hop++) {
      let foundPrev = false;
      for (let dist = 1; dist <= maxSpan; dist++) {
        const prevM = this.getMachineAt(curGx - dx * dist, curGz - dz * dist);
        if (
          prevM &&
          prevM.type === 'tunnel' &&
          prevM.dir === dir &&
          (prevM.variantItemId ?? 'underground_belt') === variantItemId
        ) {
          upstreamCount++;
          curGx = prevM.gx;
          curGz = prevM.gz;
          foundPrev = true;
          break;
        }
      }
      if (!foundPrev) break;
    }
    if ((upstreamCount & 1) === 1) {
      return null;
    }
    for (let dist = 1; dist <= maxSpan; dist++) {
      const exitM = this.getMachineAt(entryGx + dx * dist, entryGz + dz * dist);
      if (
        exitM &&
        exitM.type === 'tunnel' &&
        exitM.dir === dir &&
        (exitM.variantItemId ?? 'underground_belt') === variantItemId
      ) {
        this.dogTunnelExitScratch.machineId = exitM.id;
        this.dogTunnelExitScratch.gx = exitM.gx;
        this.dogTunnelExitScratch.gz = exitM.gz;
        this.dogTunnelExitScratch.speedMetersPerSec =
          this.getBeltSpeedTilesPerSec() * (exitM.tierMult ?? 1.0) * CAPYTORIO_TILE_SIZE;
        return this.dogTunnelExitScratch;
      }
    }
    return null;
  }

  private resolveSplitterOutputTileForDog(
    splitterMachineId: number
  ): { gx: number; gz: number; dir: CapytorioDirection } | null {
    const m = this.machineByIdMap.get(splitterMachineId);
    if (!m || m.type !== 'splitter') return null;
    const ports = this.getSplitterPortsScratch(m);
    const leftOpen =
      !this.isTileWater(ports.leftOutGx, ports.leftOutGz) &&
      !this.isTileSolidForDogs(ports.leftOutGx, ports.leftOutGz);
    const rightOpen =
      !this.isTileWater(ports.rightOutGx, ports.rightOutGz) &&
      !this.isTileSolidForDogs(ports.rightOutGx, ports.rightOutGz);
    if (!leftOpen && !rightOpen) {
      return null;
    }
    const outPrio = m.splitterOutputPriority ?? 'none';
    let useRight: boolean;
    if (leftOpen && rightOpen) {
      if (outPrio === 'right') {
        useRight = true;
      } else if (outPrio === 'left') {
        useRight = false;
      } else {
        useRight = (m.splitterToggle & 1) === 1;
        m.splitterToggle = useRight ? 0 : 1;
      }
    } else {
      useRight = rightOpen;
    }
    this.dogSplitterOutScratch.gx = useRight ? ports.rightOutGx : ports.leftOutGx;
    this.dogSplitterOutScratch.gz = useRight ? ports.rightOutGz : ports.leftOutGz;
    this.dogSplitterOutScratch.dir = m.dir;
    return this.dogSplitterOutScratch;
  }

  public attachRailModules(
    railNetwork: CapytorioRailNetworkHandle | null,
    railPlanner: CapytorioRailPlannerHandle | null,
    vehicleSystem: CapytorioVehicleSystemHandle | null
  ): void {
    this.railNetwork = railNetwork;
    this.railPlanner = railPlanner;
    this.vehicleSystem = vehicleSystem;
    if (this.railNetwork && this.stashedRailsData) {
      this.railNetwork.hydrate(this.stashedRailsData);
      this.stashedRailsData = null;
    }
    if (this.vehicleSystem && this.stashedVehiclesData) {
      this.vehicleSystem.hydrate(this.stashedVehiclesData);
      this.stashedVehiclesData = null;
    }
  }

  public attachSausageDogModule(sausageDogSystem: CapytorioSausageDogSystemHandle | null): void {
    this.sausageDogSystem = sausageDogSystem;
    if (this.sausageDogSystem && this.stashedSausageDogsData) {
      this.sausageDogSystem.hydrate(this.stashedSausageDogsData);
      this.stashedSausageDogsData = null;
      if (this.sausageDogSystem.getMaxDogLength) {
        this.maxSausageDogLengthValue = this.sausageDogSystem.getMaxDogLength();
      }
    } else if (
      this.sausageDogSystem &&
      this.sausageDogSystem.getKennels().length === 0 &&
      this.sausageDogSystem.getActiveDogs().length === 0
    ) {
      this.syncSausageDogMapGenConfig();
      this.sausageDogSystem.setMaxDogLength?.(this.maxSausageDogLengthValue);
    } else if (this.sausageDogSystem) {
      this.sausageDogSystem.setMaxDogLength?.(this.maxSausageDogLengthValue);
    }
    this.sausageDogSystem?.setAutopilotTutorialActive(this.tutorialAutopilotActiveFlag);
  }

  public attachSpaceModules(
    spacePlatformEngine: CapytorioSpacePlatformEngineHandle | null,
    orbitalLogistics: CapytorioOrbitalLogisticsHandle | null,
    triggerTechs: CapytorioTriggerTechsHandle | null
  ): void {
    this.spacePlatformEngine = spacePlatformEngine;
    this.orbitalLogistics = orbitalLogistics;
    this.triggerTechs = triggerTechs;
  }

  public attachVulcanusModule(lavaWorldKernel: CapytorioLavaWorldKernelHandle | null): void {
    this.lavaWorldKernel = lavaWorldKernel;
    if (this.lavaWorldKernel && this.stashedPlanetExtensions?.lavaWorld) {
      this.lavaWorldKernel.hydrate(this.stashedPlanetExtensions.lavaWorld);
    }
  }

  public getLavaWorldKernel(): CapytorioLavaWorldKernelHandle | null {
    return this.lavaWorldKernel;
  }

  public attachFulgoraModule(zappyWorldKernel: CapytorioZappyWorldKernelHandle | null): void {
    this.zappyWorldKernel = zappyWorldKernel;
    if (this.zappyWorldKernel && this.stashedPlanetExtensions?.zappyWorld) {
      this.zappyWorldKernel.hydrate(this.stashedPlanetExtensions.zappyWorld);
    }
  }

  public getZappyWorldKernel(): CapytorioZappyWorldKernelHandle | null {
    return this.zappyWorldKernel;
  }

  public attachGlebaModule(swampWorldKernel: CapytorioSwampWorldKernelHandle | null): void {
    this.swampWorldKernel = swampWorldKernel;
    if (this.swampWorldKernel) {
      this.swampWorldKernel.bindSpoilageSystem?.(this.spoilageSystem);
    }
    if (this.swampWorldKernel && this.stashedPlanetExtensions?.swampWorld) {
      this.swampWorldKernel.hydrate(this.stashedPlanetExtensions.swampWorld);
    }
    if (this.swampWorldKernel && this.stashedPlanetExtensions?.tileOverlays?.length) {
      this.swampWorldKernel.importTileOverlays(this.stashedPlanetExtensions.tileOverlays);
    }
    if (this.swampWorldKernel && this.surfaceTileOverlays.size > 0) {
      this.swampWorldKernel.importTileOverlays(this.surfaceTileOverlays.exportEntries());
    }
  }

  public getSwampWorldKernel(): CapytorioSwampWorldKernelHandle | null {
    return this.swampWorldKernel;
  }

  public attachAquiloModule(penguinWorldKernel: CapytorioPenguinWorldKernelHandle | null): void {
    this.penguinWorldKernel = penguinWorldKernel;
    if (this.penguinWorldKernel && this.stashedPlanetExtensions?.penguinWorld) {
      this.penguinWorldKernel.hydrate(this.stashedPlanetExtensions.penguinWorld);
    }
    if (this.penguinWorldKernel && this.stashedPlanetExtensions?.tileOverlays?.length) {
      this.penguinWorldKernel.importTileOverlays(this.stashedPlanetExtensions.tileOverlays);
    }
    if (this.penguinWorldKernel && this.surfaceTileOverlays.size > 0) {
      this.penguinWorldKernel.importTileOverlays(this.surfaceTileOverlays.exportEntries());
    }
  }

  public getPenguinWorldKernel(): CapytorioPenguinWorldKernelHandle | null {
    return this.penguinWorldKernel;
  }

  public markPowerDirty(): void {
    this.powerDirty = true;
  }

  public getPocketItemsRef(): Partial<Record<CapytorioItemId, number>> {
    return this.pocketItems;
  }

  public getRailNetwork(): CapytorioRailNetworkHandle | null {
    return this.railNetwork;
  }

  public getSausageDogSystem(): CapytorioSausageDogSystemHandle | null {
    return this.sausageDogSystem;
  }

  public getExtensions(): CapytorioFactoryExtensions {
    return {
      railNetwork: this.railNetwork ?? undefined,
      railPlanner: this.railPlanner ?? undefined,
      vehicleSystem: this.vehicleSystem ?? undefined,
      sausageDogSystem: this.sausageDogSystem ?? undefined,
      spacePlatformEngine: this.spacePlatformEngine ?? undefined,
      orbitalLogistics: this.orbitalLogistics ?? undefined,
      triggerTechs: this.triggerTechs ?? undefined,
      lavaWorldKernel: this.lavaWorldKernel ?? undefined,
      zappyWorldKernel: this.zappyWorldKernel ?? undefined,
      swampWorldKernel: this.swampWorldKernel ?? undefined,
      penguinWorldKernel: this.penguinWorldKernel ?? undefined,
    };
  }

  public fireArtilleryAtTile(
    targetGx: number,
    targetGz: number,
    options?: { freeBuild?: boolean; maxRangeTiles?: number }
  ): CapytorioArtilleryShotEvent | null {
    if (this.lavaWorldKernel) {
      return this.lavaWorldKernel.fireArtilleryAtTile(this, targetGx, targetGz, options);
    }
    const freeBuild = options?.freeBuild ?? this.freeBuildMode;
    const rangeTechMult = Math.max(0.1, this.getArtilleryRangeMultiplier());
    const baseRange = (options?.maxRangeTiles ?? 560) * rangeTechMult;
    const dmgMult = this.getWeaponDamageMultiplier('artillery_shell');
    const spdMult = Math.max(0.1, this.getWeaponSpeedMultiplier('artillery_shell'));
    const effectiveCooldown = 3.5 / spdMult;
    const physDmg = 500 * dmgMult;
    const expDmg = 500 * dmgMult;

    let shooterMachine: CapytorioMachine | null = null;
    let shooterFromGx = 0;
    let shooterFromGz = 0;
    let bestDistSq = Number.POSITIVE_INFINITY;

    for (const m of this.machines.values()) {
      if (m.variantItemId !== 'artillery_turret') continue;
      if ((this.localArtilleryTurretCooldowns.get(m.id) ?? 0) > 0.001) continue;
      const shells = m.inputBuffer.artillery_shell ?? 0;
      if (!freeBuild && shells < 1) continue;
      const turretMaxRange = baseRange * getCapytorioTurretQualityRangeMultiplier(m.quality);
      const dx = targetGx - (m.gx + 1);
      const dz = targetGz - (m.gz + 1);
      const dSq = dx * dx + dz * dz;
      if (dSq <= turretMaxRange * turretMaxRange && dSq < bestDistSq) {
        bestDistSq = dSq;
        shooterMachine = m;
        shooterFromGx = m.gx + 1;
        shooterFromGz = m.gz + 1;
      }
    }

    let usedWagonCarId: number | null = null;
    if (!shooterMachine) {
      const wagonHit = this.railNetwork?.findReadyArtilleryWagonInRange?.(
        targetGx,
        targetGz,
        baseRange,
        freeBuild,
        this.localArtilleryWagonReadyBound,
        this.localArtilleryWagonHitScratch
      );
      if (wagonHit) {
        usedWagonCarId = wagonHit.carId;
        shooterFromGx = wagonHit.gx;
        shooterFromGz = wagonHit.gz;
        if (!freeBuild) {
          this.railNetwork?.consumeArtilleryWagonShell?.(wagonHit.trainId, wagonHit.carId);
        }
        this.localArtilleryWagonCooldowns.set(wagonHit.carId, effectiveCooldown);
      }
    } else {
      if (!freeBuild) {
        const cur = shooterMachine.inputBuffer.artillery_shell ?? 0;
        if (cur <= 1) delete shooterMachine.inputBuffer.artillery_shell;
        else shooterMachine.inputBuffer.artillery_shell = cur - 1;
      }
      shooterMachine.turretAimYaw = Math.atan2(-(targetGx - shooterFromGx), -(targetGz - shooterFromGz));
      this.localArtilleryTurretCooldowns.set(shooterMachine.id, effectiveCooldown);
    }

    if (!shooterMachine && usedWagonCarId === null) {
      return null;
    }

    const targetLx = targetGx * CAPYTORIO_TILE_SIZE;
    const targetLz = targetGz * CAPYTORIO_TILE_SIZE;
    const splashTiles = 6;
    const splashM = splashTiles * CAPYTORIO_TILE_SIZE;
    const splashSq = splashM * splashM;
    let dogsAffected = 0;
    let kennelsCalmed = 0;
    let totalDamage = 0;

    if (this.sausageDogSystem) {
      this.radialSplashIdsScratch.length = 0;
      const dogList = this.sausageDogSystem.getActiveDogs();
      for (let i = 0; i < dogList.length; i++) {
        const d = dogList[i];
        if (d.state === 'sleeping' || d.state === 'underground') continue;
        const dx = d.lx - targetLx;
        const dz = d.lz - targetLz;
        if (dx * dx + dz * dz <= splashSq) {
          this.radialSplashIdsScratch.push(d.id);
        }
      }
      for (let i = 0; i < this.radialSplashIdsScratch.length; i++) {
        const id = this.radialSplashIdsScratch[i];
        this.sausageDogSystem.applyTurretDamage(id, physDmg, 'physical', this.dogStepCtx);
        this.sausageDogSystem.applyTurretDamage(id, expDmg, 'explosion', this.dogStepCtx);
        dogsAffected += 1;
        totalDamage += physDmg + expDmg;
      }
      this.radialSplashIdsScratch.length = 0;

      const kennels = this.sausageDogSystem.getKennels();
      for (let i = 0; i < kennels.length; i++) {
        const k = kennels[i];
        const dx = k.gx - targetGx;
        const dz = k.gz - targetGz;
        if (dx * dx + dz * dz <= splashTiles * splashTiles) {
          k.cooldownSec = Math.max(k.cooldownSec, 180);
          k.sleeping = true;
          kennelsCalmed += 1;
        }
      }
      this.sausageDogSystem.recordTurretVfx(
        'boop',
        shooterFromGx * CAPYTORIO_TILE_SIZE,
        2.2,
        shooterFromGz * CAPYTORIO_TILE_SIZE,
        targetLx,
        0.9,
        targetLz,
        0.42,
        0xf97316,
        2.8
      );
    }

    if (this.swampWorldKernel) {
      this.radialSplashIdsScratch.length = 0;
      const swampDogs = this.swampWorldKernel.listActiveSwampDogs();
      for (let i = 0; i < swampDogs.length; i++) {
        const d = swampDogs[i];
        if (d.state === 'retreating') continue;
        const dx = d.lx - targetLx;
        const dz = d.lz - targetLz;
        if (dx * dx + dz * dz <= splashSq) {
          this.radialSplashIdsScratch.push(d.id);
        }
      }
      for (let i = 0; i < this.radialSplashIdsScratch.length; i++) {
        this.swampWorldKernel.damageSwampDog(this, this.radialSplashIdsScratch[i], physDmg + expDmg, 'explosion');
        dogsAffected += 1;
        totalDamage += physDmg + expDmg;
      }
      this.radialSplashIdsScratch.length = 0;
    }

    this.activeStepCallbacks?.onTurretFire?.('explosion', targetLx, targetLz);
    return {
      shooterMachineId: shooterMachine ? shooterMachine.id : null,
      fromGx: shooterFromGx,
      fromGz: shooterFromGz,
      targetGx,
      targetGz,
      damageDealt: totalDamage,
      dogsAffected,
      kennelsCalmed,
      territoriesClaimed: 0,
    };
  }

  public getMachinePowerSatisfaction(m: CapytorioMachine): number {
    if (!doesCapytorioMachineRequireElectricPower(m)) return 1.0;
    return m.powerSatisfaction01 ?? 0;
  }

  public emitTriggerEvent(
    event: CapytorioTriggerEvent,
    callbacks?: CapytorioStepCallbacks
  ): CapytorioTriggerUnlockResult[] {
    if (!this.triggerTechs) return EMPTY_TRIGGER_UNLOCKS;
    const unlocked = this.triggerTechs.recordTriggerEvent(
      event,
      this.unlockedTechs,
      this.triggerProgress,
      callbacks
    );
    if (unlocked.length > 0) {
      this.score += 150 * unlocked.length;
      for (let i = 0; i < unlocked.length; i++) {
        const qIdx = this.researchQueue.indexOf(unlocked[i].techId);
        if (qIdx >= 0) this.researchQueue.splice(qIdx, 1);
      }
      this.refreshTechModifiers();
      if (this.activeTechId && this.unlockedTechs.has(this.activeTechId)) {
        const cur = TECH_BY_ID.get(this.activeTechId);
        if (cur && !cur.repeatable) {
          this.activeTechId = this.advanceResearchQueueOrFallback();
        }
      }
    }
    return unlocked;
  }

  private emitTriggerEventFast(
    type: CapytorioTriggerEventType,
    targetId: string,
    count: number,
    callbacks?: CapytorioStepCallbacks
  ): void {
    if (!this.triggerTechs) return;
    this.triggerEventScratch.type = type;
    this.triggerEventScratch.targetId = targetId;
    this.triggerEventScratch.count = count;
    this.emitTriggerEvent(this.triggerEventScratch, callbacks);
  }

  public recordCaptureSpawnerTrigger(
    spawnerId: string = 'sausage_dog_kennel',
    callbacks?: CapytorioStepCallbacks
  ): CapytorioTriggerUnlockResult[] {
    return this.emitTriggerEvent({ type: 'capture-spawner', targetId: spawnerId, count: 1 }, callbacks);
  }

  public recordOrbitalRocketLaunch(): void {
    this.rocketLaunches += 1;
    this.score += 500;
  }

  private findNextLabResearchableTechId(): CapytorioTechId | null {
    for (let i = 0; i < CAPYTORIO_TECHS.length; i++) {
      const cand = CAPYTORIO_TECHS[i];
      if (cand.researchTrigger || !hasTechScienceCost(cand)) continue;
      if (this.isTechAvailable(cand.id)) {
        return cand.id;
      }
    }
    return null;
  }

  public getMapGenConfig(): CapytorioMapGenConfig {
    return cloneCapytorioMapGenConfig(this.mapGenConfig);
  }

  public applyMapGenConfig(
    config: CapytorioMapGenConfig,
    resetFactory: boolean = true
  ): CapytorioMapGenConfig {
    const planetArg: CapytorioPlanetId | undefined =
      this.surfaceId === 'capys_world' ||
      this.surfaceId === 'lava_world' ||
      this.surfaceId === 'swamp_world' ||
      this.surfaceId === 'zappy_world' ||
      this.surfaceId === 'penguin_world'
        ? (this.surfaceId as CapytorioPlanetId)
        : undefined;
    this.mapGenConfig = setActiveCapytorioMapGen(config, planetArg);
    if (resetFactory) {
      this.resetToBlankStarterField();
    } else {
      this.invalidateTileMemo();
      this.topologyRevision++;
    }
    this.syncSausageDogMapGenConfig();
    if (hasSimLabObserver()) {
      notifySimLabAction('mapgen', this, `Apply map seed ${this.mapGenConfig.seed}`, 0, 0, {
        seed: this.mapGenConfig.seed,
        preset: this.mapGenConfig.preset,
        resetFactory,
      });
    }
    return this.getMapGenConfig();
  }

  private static readonly DIAGONAL_FLAMETHROWER_FOOTPRINT = { width: 3, height: 3 } as const;

  public resolveMachineFootprint(
    type: CapytorioMachineType,
    variantItemId: string | undefined,
    dir: CapytorioDirection,
    turretDir8?: CapytorioDir8
  ): { width: number; height: number } {
    if (variantItemId === 'flamethrower_turret' && turretDir8 !== undefined && (turretDir8 & 1) === 1) {
      return CapytorioFactoryEngine.DIAGONAL_FLAMETHROWER_FOOTPRINT;
    }
    return getCapytorioFootprint(type, variantItemId, dir);
  }

  public getMachineFootprint(m: CapytorioMachine): { width: number; height: number } {
    return this.resolveMachineFootprint(m.type, m.variantItemId, m.dir, m.turretDir8);
  }

  public getMachineAt(gx: number, gz: number): CapytorioMachine | undefined {
    if (this.tileMemoActive && (gx | 0) === gx && (gz | 0) === gz) {
      const s = this.tileMemoSlot(gx, gz);
      let f = this.tileMemoFlags[s];
      if ((f & 1) === 0) {
        const found = this.occupancyGridByNum.get(packNumericTileKey(gx, gz)) ?? null;
        this.tileMemoMachine[s] = found;
        f |= 1 | (found && isCapytorioMachineSolid(found.type, found.variantItemId) ? 32 : 0);
        this.tileMemoFlags[s] = f;
      }
      return this.tileMemoMachine[s] ?? undefined;
    }
    return this.occupancyGridByNum.get(packNumericTileKey(gx, gz));
  }

  private getCachedBeltCurveShape(
    m: CapytorioMachine,
    topoRev: number
  ): CapytorioBeltCurveShape {
    if (m._cachedBeltCurveRev !== topoRev || !m._cachedBeltCurve) {
      m._cachedBeltCurve = getBeltCurveShape(this.occupancyGrid, m);
      m._cachedBeltCurveRev = topoRev;
    }
    return m._cachedBeltCurve;
  }

  private tileMemoSlot(gx: number, gz: number): number {
    const s = (Math.imul(gx, 0x9e3779b1) ^ Math.imul(gz, 0x85ebca77)) >>> 20;
    if (
      this.tileMemoStamp[s] !== this.tileMemoCurStamp ||
      this.tileMemoKeyX[s] !== gx ||
      this.tileMemoKeyZ[s] !== gz
    ) {
      this.tileMemoStamp[s] = this.tileMemoCurStamp;
      this.tileMemoKeyX[s] = gx;
      this.tileMemoKeyZ[s] = gz;
      this.tileMemoFlags[s] = 0;
      this.tileMemoMachine[s] = null;
    }
    return s;
  }

  private invalidateTileMemo(): void {
    this.tileMemoCurStamp = (this.tileMemoCurStamp + 1) >>> 0 || 1;
    // Defensive sync if external code/tests directly mutated occupancyGrid bypassing registerMachineOccupancy
    if (this.occupancyGridByNum.size !== this.occupancyGrid.size) {
      this.occupancyGridByNum.clear();
      for (const [k, m] of this.occupancyGrid) {
        const comma = k.indexOf(',');
        if (comma > 0) {
          const tx = Number(k.slice(0, comma));
          const tz = Number(k.slice(comma + 1));
          if (Number.isFinite(tx) && Number.isFinite(tz)) {
            this.occupancyGridByNum.set(packNumericTileKey(tx, tz), m);
          }
        }
      }
    }
  }

  public isTileWater(gx: number, gz: number): boolean {
    return isCapytorioWaterTerrain(sampleCapytorioTerrain(gx, gz));
  }

  /**
   * Zero-allocation check for whether `(gx, gz)` is open, unbridged water for on-foot walking/swimming.
   * Returns `false` when Landfill, Foundation, Ice platform, or pavement over reclaimed water is present.
   */
  public isTileOpenWater(gx: number, gz: number): boolean {
    if (!this.isTileWater(gx, gz)) return false;
    const ov = this.getTileOverlayAt(gx, gz);
    if (!ov) return true;
    if (ov === 'ice_platform') return false;
    return !doesSurfaceTileOverlayMakeWaterBuildable(this.surfaceId, ov);
  }

  /**
   * Zero-allocation check for whether `(gx, gz)` is blocked by water for ground rail/vehicle/building placement,
   * respecting Landfill, Foundation, Swamp World soil, and Penguin World ocean-overlay placement rules.
   */
  public isTileWaterBlockedForPlacement(
    gx: number,
    gz: number,
    variantItemId?: string
  ): boolean {
    if (!this.isTileWater(gx, gz)) return false;
    if (this.surfaceId === 'penguin_world' && this.penguinWorldKernel) {
      return !this.penguinWorldKernel.canPlaceOnOceanOverlay(
        this.surfaceId,
        variantItemId ?? 'rail',
        gx,
        gz,
        1,
        1,
        this.isTileWaterFn
      ).ok;
    }
    const ov = this.getTileOverlayAt(gx, gz);
    return !doesSurfaceTileOverlayMakeWaterBuildable(this.surfaceId, ov);
  }

  private registerMachineOccupancy(m: CapytorioMachine): void {
    this.invalidateTileMemo();
    const fp = this.getMachineFootprint(m);
    const isDrill = m.type === 'drill';
    for (let dx = 0; dx < fp.width; dx++) {
      for (let dz = 0; dz < fp.height; dz++) {
        const tx = m.gx + dx;
        const tz = m.gz + dz;
        const nk = packNumericTileKey(tx, tz);
        this.occupancyGrid.set(tileKey(tx, tz), m);
        this.occupancyGridByNum.set(nk, m);
        if (isDrill) {
          this.tileHeightCache.delete(nk);
        }
      }
    }
    if (isDrill) {
      this.terrainHeightRevision++;
    }
    this.wakeMachineAndNeighbors(m);
    this.machineListDirty = true;
  }

  private unregisterMachineOccupancy(m: CapytorioMachine): void {
    this.invalidateTileMemo();
    const fp = this.getMachineFootprint(m);
    const isDrill = m.type === 'drill';
    for (let dx = 0; dx < fp.width; dx++) {
      for (let dz = 0; dz < fp.height; dz++) {
        const tx = m.gx + dx;
        const tz = m.gz + dz;
        const k = tileKey(tx, tz);
        if (this.occupancyGrid.get(k) === m) {
          this.occupancyGrid.delete(k);
        }
        const nk = packNumericTileKey(tx, tz);
        if (this.occupancyGridByNum.get(nk) === m) {
          this.occupancyGridByNum.delete(nk);
        }
        if (isDrill) {
          this.tileHeightCache.delete(nk);
        }
      }
    }
    if (isDrill) {
      this.terrainHeightRevision++;
    }
    this.wakeNeighborsAroundTile(m.gx, m.gz, 2);
    this.machineListDirty = true;
  }

  public canFootprintFit(
    gx: number,
    gz: number,
    width: number,
    height: number,
    ignoreMachine?: CapytorioMachine,
    allowWater: boolean = false,
    allowReplaceBelts: boolean = false,
    allowReplacePipes: boolean = false,
    variantItemId?: string
  ): boolean {
    const isSpacePlatform = this.surfaceId.startsWith('space_platform');
    if (
      isSpacePlatform &&
      this.spacePlatformEngine &&
      !this.spacePlatformEngine.hasFoundationAt(this.surfaceId, gx, gz, width, height)
    ) {
      return false;
    }
    for (let dx = 0; dx < width; dx++) {
      for (let dz = 0; dz < height; dz++) {
        const tx = gx + dx;
        const tz = gz + dz;
        const occ = this.occupancyGridByNum.get(packNumericTileKey(tx, tz));
        if (occ && occ !== ignoreMachine) {
          const canReplaceBelt = allowReplaceBelts && occ.type === 'belt';
          const canReplacePipe = allowReplacePipes && occ.variantItemId === 'pipe';
          if (!canReplaceBelt && !canReplacePipe) {
            return false;
          }
        }
        if (!isSpacePlatform) {
          if (!allowWater && isCapytorioWaterTerrain(sampleCapytorioTerrain(tx, tz))) {
            let pavedOk = false;
            const unifiedOv = this.getTileOverlayAt(tx, tz);
            if (this.surfaceId === 'penguin_world' && this.penguinWorldKernel) {
              if (variantItemId) {
                pavedOk = this.penguinWorldKernel.canPlaceOnOceanOverlay(
                  this.surfaceId,
                  variantItemId,
                  tx,
                  tz,
                  1,
                  1,
                  this.isTileWaterFn
                ).ok;
              } else {
                pavedOk =
                  unifiedOv === 'foundation' || isConcreteOverlayKind(unifiedOv);
              }
            } else if (doesSurfaceTileOverlayMakeWaterBuildable(this.surfaceId, unifiedOv)) {
              pavedOk = true;
            }
            if (!pavedOk) {
              return false;
            }
          }
          // Block ground buildings on active procedural cliffs (elevated rail piers/ramps still span cliffs cleanly)
          if (
            variantItemId !== 'rail_ramp' &&
            variantItemId !== 'rail_support' &&
            this.hasCliffAt(tx, tz)
          ) {
            return false;
          }
          if (
            this.sausageDogsEnabled &&
            this.sausageDogSystem &&
            this.sausageDogSystem.getKennelAt(tx, tz) !== null
          ) {
            return false;
          }
        }
      }
    }
    return true;
  }

  public canFastReplaceChestAt(gx: number, gz: number, toolOrType: string): boolean {
    const resolved = resolveCapytorioPlaceableSpec(toolOrType);
    if (!resolved || !isCapytorioReplaceableChestVariant(resolved.id)) return false;
    const existing = this.getMachineAt(gx, gz);
    if (!existing) return false;
    const existingVariant =
      existing.variantItemId ?? CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[existing.type];
    return (
      isCapytorioReplaceableChestVariant(existingVariant) &&
      existingVariant !== resolved.id
    );
  }

  private readonly ejectCoordsScratch: MachineFrontEjectCoords = {
    targetGx: 0,
    targetGz: 0,
    edgeGx: 0,
    edgeGz: 0,
  };

  private readonly splitterPortsScratch: SplitterPortCoords = {
    leftGx: 0,
    leftGz: 0,
    rightGx: 0,
    rightGz: 0,
    leftOutGx: 0,
    leftOutGz: 0,
    rightOutGx: 0,
    rightOutGz: 0,
  };

  private readonly sampleAndDepleteOilFn = (
    gx: number,
    gz: number,
    baseExtractedOil: number
  ): number => this.sampleAndDepleteOilForPumpjack(gx, gz, baseExtractedOil);

  private readonly shorelineFluidScratch: { fluidId: CapytorioFluidId; temperatureC: number } = {
    fluidId: 'water',
    temperatureC: 15,
  };

  private readonly sampleShorelineFluidFn = (
    gx: number,
    gz: number,
    dir: CapytorioDirection
  ): { fluidId: CapytorioFluidId; temperatureC: number } | null => {
    const backGx = gx - DIR_DX[dir];
    const backGz = gz - DIR_DZ[dir];
    const detail = sampleCapytorioTerrainDetail(backGx, backGz);
    const kind = detail.liquidKind;
    if (kind === 'lava' || (!kind && this.surfaceId === 'lava_world')) {
      this.shorelineFluidScratch.fluidId = 'lava';
      this.shorelineFluidScratch.temperatureC = 1500;
      return this.shorelineFluidScratch;
    }
    if (kind === 'heavy_oil' || (!kind && this.surfaceId === 'zappy_world')) {
      this.shorelineFluidScratch.fluidId = 'heavy_oil';
      this.shorelineFluidScratch.temperatureC = 25;
      return this.shorelineFluidScratch;
    }
    if (kind === 'ammonia' || (!kind && this.surfaceId === 'penguin_world')) {
      this.shorelineFluidScratch.fluidId = 'ammoniacal_solution';
      this.shorelineFluidScratch.temperatureC = -50;
      return this.shorelineFluidScratch;
    }
    this.shorelineFluidScratch.fluidId = 'water';
    this.shorelineFluidScratch.temperatureC = 15;
    return this.shorelineFluidScratch;
  };

  private readonly samplePumpjackFluidFn = (gx: number, gz: number): CapytorioFluidId | null => {
    const ore = this.findFirstOreInFootprint(gx, gz, 3, 3, 'oil');
    if (
      ore &&
      (ore.resource === 'crude_oil' ||
        ore.resource === 'sulfuric_acid' ||
        ore.resource === 'lithium_brine' ||
        ore.resource === 'fluorine')
    ) {
      return ore.resource;
    }
    if (this.surfaceId === 'lava_world') return 'sulfuric_acid';
    if (this.surfaceId === 'penguin_world') return 'lithium_brine';
    return 'crude_oil';
  };

  private static isFluidResourcePatch(resource: CapytorioItemId): boolean {
    return (
      resource === 'crude_oil' ||
      resource === 'sulfuric_acid' ||
      resource === 'lithium_brine' ||
      resource === 'fluorine'
    );
  }

  public findFirstOreInFootprint(
    gx: number,
    gz: number,
    width: number,
    height: number,
    mode: 'any' | 'solid' | 'oil' = 'any'
  ): CapytorioResourceTile | null {
    // Check center tile first, then scan all footprint tiles deterministically (zero closure allocation)
    const cx = gx + Math.floor((width - 1) * 0.5);
    const cz = gz + Math.floor((height - 1) * 0.5);
    const centerOre = this.getResourceAt(cx, cz);
    if (
      centerOre &&
      (mode === 'any' ||
        (mode === 'oil'
          ? CapytorioFactoryEngine.isFluidResourcePatch(centerOre.resource)
          : !CapytorioFactoryEngine.isFluidResourcePatch(centerOre.resource)))
    ) {
      return centerOre;
    }
    for (let dx = 0; dx < width; dx++) {
      for (let dz = 0; dz < height; dz++) {
        const ore = this.getResourceAt(gx + dx, gz + dz);
        if (
          ore &&
          (mode === 'any' ||
            (mode === 'oil'
              ? CapytorioFactoryEngine.isFluidResourcePatch(ore.resource)
              : !CapytorioFactoryEngine.isFluidResourcePatch(ore.resource)))
        ) {
          return ore;
        }
      }
    }
    return null;
  }

  /**
   * Finds the first matching ore tile within a mining drill's full harvest area
   * (core footprint + extended `+` border tiles: `5×5` for Electric mining drill,
   * `13×13` for Big mining drill, `2×2` for Burner mining drill), including tiles
   * located underneath adjacent belts, poles, or buildings.
   * Scans the core footprint first (preserving deterministic starter-patch resource priority),
   * then the surrounding `+` border tiles.
   */
  public findFirstOreInMiningArea(
    gx: number,
    gz: number,
    width: number,
    height: number,
    variantItemId?: string,
    mode: 'any' | 'solid' | 'oil' = 'any'
  ): CapytorioResourceTile | null {
    const core = this.findFirstOreInFootprint(gx, gz, width, height, mode);
    if (core) return core;
    const pad = mode === 'oil' ? 0 : getCapytorioMiningDrillAreaPadding(variantItemId);
    if (pad <= 0) return null;
    const minGx = gx - pad;
    const maxGx = gx + width - 1 + pad;
    const minGz = gz - pad;
    const maxGz = gz + height - 1 + pad;
    for (let tx = minGx; tx <= maxGx; tx++) {
      for (let tz = minGz; tz <= maxGz; tz++) {
        if (tx >= gx && tx < gx + width && tz >= gz && tz < gz + height) continue;
        const ore = this.getResourceAt(tx, tz);
        if (
          ore &&
          (mode === 'any' ||
            (mode === 'oil'
              ? CapytorioFactoryEngine.isFluidResourcePatch(ore.resource)
              : !CapytorioFactoryEngine.isFluidResourcePatch(ore.resource)))
        ) {
          return ore;
        }
      }
    }
    return null;
  }

  /**
   * Selects the next solid ore tile to mine across a drill's full extended harvest area
   * (including `+` border tiles beneath adjacent buildings), keeping the miner's primary
   * resource pure while balancing depletion smoothly across the pit so the ground lowers
   * evenly and the drill carves its own slightly deeper central bore hole.
   */
  private pickNextOreTileForDrill(
    m: CapytorioMachine,
    fpWidth: number,
    fpHeight: number,
    out: { gx: number; gz: number; resource: CapytorioItemId | null }
  ): boolean {
    const bounds = getCapytorioMiningAreaBounds(
      m.gx,
      m.gz,
      fpWidth,
      fpHeight,
      m.variantItemId,
      this.miningAreaScratch
    );
    const coreFirst = this.findFirstOreInFootprint(m.gx, m.gz, fpWidth, fpHeight, 'solid');
    const primaryRes = coreFirst?.resource ?? m._cachedPrimaryOreResource ?? null;

    let bestPreferredScore = -1e9;
    let bestPreferredGx = 0;
    let bestPreferredGz = 0;
    let bestPreferredRes: CapytorioItemId | null = null;

    let bestFallbackScore = -1e9;
    let bestFallbackGx = 0;
    let bestFallbackGz = 0;
    let bestFallbackRes: CapytorioItemId | null = null;

    const minGx = bounds.minGx;
    const maxGx = bounds.maxGx;
    const minGz = bounds.minGz;
    const maxGz = bounds.maxGz;
    const fpMaxX = m.gx + fpWidth;
    const fpMaxZ = m.gz + fpHeight;

    for (let tx = minGx; tx <= maxGx; tx++) {
      for (let tz = minGz; tz <= maxGz; tz++) {
        const ore = this.getResourceAt(tx, tz);
        if (!ore || CapytorioFactoryEngine.isFluidResourcePatch(ore.resource)) continue;
        const state = this.getOreTileDepletionStateInto(tx, tz, this.oreDepletionStateScratch);
        const inFootprint = tx >= m.gx && tx < fpMaxX && tz >= m.gz && tz < fpMaxZ;
        // Favor highest remaining fraction so all tiles lower evenly; core footprint gets a
        // gentle +0.16 head-start so miners visibly dig their own central pit while still
        // drawing down all surrounding + tiles (even under adjacent buildings) to 0.
        const tieBreak = (((tx * 73 + tz * 37) & 15) - 7.5) * 0.0001;
        const score = state.remFrac + (inFootprint ? 0.16 : 0) + tieBreak;

        if (primaryRes && ore.resource === primaryRes) {
          if (score > bestPreferredScore) {
            bestPreferredScore = score;
            bestPreferredGx = tx;
            bestPreferredGz = tz;
            bestPreferredRes = ore.resource;
          }
        } else if (score > bestFallbackScore) {
          bestFallbackScore = score;
          bestFallbackGx = tx;
          bestFallbackGz = tz;
          bestFallbackRes = ore.resource;
        }
      }
    }

    if (bestPreferredRes) {
      m._cachedPrimaryOreResource = bestPreferredRes;
      out.gx = bestPreferredGx;
      out.gz = bestPreferredGz;
      out.resource = bestPreferredRes;
      return true;
    }
    if (bestFallbackRes) {
      m._cachedPrimaryOreResource = bestFallbackRes;
      out.gx = bestFallbackGx;
      out.gz = bestFallbackGz;
      out.resource = bestFallbackRes;
      return true;
    }
    out.gx = 0;
    out.gz = 0;
    out.resource = null;
    return false;
  }

  /**
   * Returns total remaining solid ore units and covered ore-tile count across a drill's full
   * mining area (footprint + extended `+` tiles, including tiles under adjacent buildings).
   */
  public summarizeDrillMiningAreaOre(
    gx: number,
    gz: number,
    width: number,
    height: number,
    variantItemId?: string
  ): { totalAmount: number; oreTileCount: number; areaWidth: number; areaHeight: number } {
    const bounds = getCapytorioMiningAreaBounds(
      gx,
      gz,
      width,
      height,
      variantItemId,
      this.miningAreaScratch
    );
    let totalAmount = 0;
    let oreTileCount = 0;
    for (let tx = bounds.minGx; tx <= bounds.maxGx; tx++) {
      for (let tz = bounds.minGz; tz <= bounds.maxGz; tz++) {
        const ore = this.getResourceAt(tx, tz);
        if (!ore || CapytorioFactoryEngine.isFluidResourcePatch(ore.resource)) continue;
        totalAmount += ore.richness;
        oreTileCount++;
      }
    }
    return {
      totalAmount,
      oreTileCount,
      areaWidth: bounds.maxGx - bounds.minGx + 1,
      areaHeight: bounds.maxGz - bounds.minGz + 1,
    };
  }

  /**
   * Returns true iff an electric/big mining drill at `(gx, gz)` covers `uranium_ore` anywhere
   * inside its full extended mining area (`5×5` / `13×13`) and therefore exposes its authentic
   * Factorio `sulfuric_acid` passthrough fluidbox.
   */
  public doesMiningDrillRequireFluid(
    gx: number,
    gz: number,
    variantItemId?: string
  ): boolean {
    if (variantItemId !== 'electric_mining_drill' && variantItemId !== 'big_mining_drill') {
      return false;
    }
    const fp = getCapytorioFootprint('drill', variantItemId, 0);
    const bounds = getCapytorioMiningAreaBounds(
      gx,
      gz,
      fp.width,
      fp.height,
      variantItemId,
      this.miningAreaScratch
    );
    for (let tx = bounds.minGx; tx <= bounds.maxGx; tx++) {
      for (let tz = bounds.minGz; tz <= bounds.maxGz; tz++) {
        const ore = this.getResourceAt(tx, tz);
        if (ore && ore.resource === 'uranium_ore') {
          return true;
        }
      }
    }
    return false;
  }

  public get oreDepletionRev(): number {
    return this.oreDepletionRevision;
  }

  public get clearedCliffsRev(): number {
    return this.clearedCliffsRevision;
  }

  /** Monotonic revision token advancing whenever visual terrain, cliff, or quantized ore-pit elevations change. */
  public get groundHeightRevision(): number {
    const externalOreDelta = this.oreDepletionRevision - this.trackedOreDepletionRev;
    return (
      (this.terrainHeightRevision + externalOreDelta) * 131 +
      this.clearedCliffsRevision * 17 +
      getCapytorioMapGenRevision() * 997
    );
  }

  /**
   * Zero-allocation query returning a solid ore tile's initial amount, remaining amount,
   * remaining fraction (`0..1`), and mined fraction (`0..1`). Works even after the tile reaches
   * `0` remaining so excavated quarry dips persist cleanly in the terrain heightfield.
   */
  public getOreTileDepletionStateInto(
    gx: number,
    gz: number,
    out: {
      hasSolidOre: boolean;
      initialAmount: number;
      remainingAmount: number;
      remFrac: number;
      minedFrac: number;
    } = this.oreDepletionStateScratch
  ): {
    hasSolidOre: boolean;
    initialAmount: number;
    remainingAmount: number;
    remFrac: number;
    minedFrac: number;
  } {
    const ix = Math.round(gx);
    const iz = Math.round(gz);
    const base =
      sampleCapytorioBaseResource(ix, iz) ??
      (this.demoOreOverrides.size > 0 ? this.demoOreOverrides.get(tileKey(ix, iz)) : undefined) ??
      null;
    if (!base || CapytorioFactoryEngine.isFluidResourcePatch(base.resource)) {
      out.hasSolidOre = false;
      out.initialAmount = 0;
      out.remainingAmount = 0;
      out.remFrac = 1;
      out.minedFrac = 0;
      return out;
    }
    const initialAmount = Math.max(1, Math.round(base.initialAmount * this.configOreRichnessMult));
    let remainingAmount = initialAmount;
    if (this.oreRemainingOverrides.size > 0) {
      const k = tileKey(ix, iz);
      if (this.oreRemainingOverrides.has(k)) {
        remainingAmount = Math.max(0, this.oreRemainingOverrides.get(k)!);
      }
    }
    const remFrac = Math.max(0, Math.min(1, remainingAmount / initialAmount));
    out.hasSolidOre = true;
    out.initialAmount = initialAmount;
    out.remainingAmount = remainingAmount;
    out.remFrac = remFrac;
    out.minedFrac = 1 - remFrac;
    return out;
  }

  /**
   * Cached O(1) 3D ground elevation in meters at integer tile `(gx, gz)`:
   * - Space platforms are strictly flat (`0.0m`)
   * - Water tiles keep authentic underwater bathymetry (`-0.36m .. -1.0m`)
   * - Dry land has smooth natural rolling hills & basins (`-0.08m .. +0.66m`)
   * - Active procedural cliffs rise into stepped 3D plateaus (`+1.8m .. +3.3m` above terrain),
   *   and smoothly drop into passable gaps when cleared with Cliff explosives
   * - Solid ore tiles start in a small lump (`+0.27m .. +0.52m`) and lower proportionally to
   *   remaining ore down into an excavated quarry dip (`-0.85m .. -1.63m`)
   */
  public getTileGroundHeightAt(gx: number, gz: number): number {
    if (this.surfaceId.startsWith('space_platform')) {
      return 0;
    }
    const ix = Math.round(gx);
    const iz = Math.round(gz);
    const mapGenRev = getCapytorioMapGenRevision();
    if (
      this.surfaceId !== this.baseTerrainCacheSurfaceId ||
      mapGenRev !== this.baseTerrainCacheMapGenRev ||
      this.clearedCliffsRevision !== this.baseTerrainCacheCliffRev
    ) {
      this.baseTerrainHeightCache.clear();
      this.baseTerrainFlagsCache.clear();
      this.baseTerrainCacheSurfaceId = this.surfaceId;
      this.baseTerrainCacheMapGenRev = mapGenRev;
      this.baseTerrainCacheCliffRev = this.clearedCliffsRevision;
      this.tileHeightCache.clear();
      this.tileHeightCacheSurfaceId = this.surfaceId;
      this.tileHeightCacheMapGenRev = mapGenRev;
      this.tileHeightCacheCliffRev = this.clearedCliffsRevision;
      this.tileHeightCacheOreRev = this.oreDepletionRevision;
      this.tileHeightCacheDemoOreSize = this.demoOreOverrides.size;
      this.tileHeightCacheOreOverrideSize = this.oreRemainingOverrides.size;
    } else {
      if (this.baseTerrainHeightCache.size > 65536) {
        this.baseTerrainHeightCache.clear();
        this.baseTerrainFlagsCache.clear();
      }
      const externalOreMutated =
        this.oreDepletionRevision !== this.trackedOreDepletionRev &&
        this.oreDepletionRevision !== this.tileHeightCacheOreRev;
      if (
        externalOreMutated ||
        this.demoOreOverrides.size !== this.tileHeightCacheDemoOreSize ||
        this.oreRemainingOverrides.size !== this.tileHeightCacheOreOverrideSize
      ) {
        this.tileHeightCache.clear();
        this.tileHeightCacheOreRev = this.oreDepletionRevision;
        this.tileHeightCacheDemoOreSize = this.demoOreOverrides.size;
        this.tileHeightCacheOreOverrideSize = this.oreRemainingOverrides.size;
      } else if (this.tileHeightCache.size > 65536) {
        this.tileHeightCache.clear();
      }
    }
    const key = packNumericTileKey(ix, iz);
    const cached = this.tileHeightCache.get(key);
    if (cached !== undefined) return cached;

    let baseY = this.baseTerrainHeightCache.get(key);
    let baseFlags = 0;
    if (baseY !== undefined) {
      baseFlags = this.baseTerrainFlagsCache.get(key) ?? 0;
    } else {
      const fastTerrace = sampleCapytorioFastUniformTerraceAt(ix, iz);
      if (fastTerrace >= 0) {
        const seed = getActiveCapytorioMapGen().seed;
        const relief = computeCapytorioBaseGroundReliefY(ix, iz, seed, this.surfaceId);
        const terraceY =
          this.surfaceId === 'penguin_world' ? 0 : computeCapytorioTerraceElevationY(fastTerrace);
        baseY = relief + terraceY;
        this.baseTerrainHeightCache.set(key, baseY);
      } else {
        const sample = sampleCapytorioTerrainDetail(ix, iz, this.groundSampleScratch);
        if (sample.isWater) {
          baseY = sample.elevationY;
          baseFlags = 1;
          this.baseTerrainHeightCache.set(key, baseY);
          this.baseTerrainFlagsCache.set(key, baseFlags);
          this.tileHeightCache.set(key, baseY);
          return baseY;
        }

        const seed = getActiveCapytorioMapGen().seed;
        let relief = computeCapytorioBaseGroundReliefY(ix, iz, seed, this.surfaceId);

        // Taper shoreline relief smoothly toward water edge so dry land meets beaches cleanly
        let waterNeighbors = 0;
        if (sampleCapytorioTerrainDetail(ix + 1, iz, this.neighborSampleScratch).isWater) waterNeighbors++;
        if (sampleCapytorioTerrainDetail(ix - 1, iz, this.neighborSampleScratch).isWater) waterNeighbors++;
        if (sampleCapytorioTerrainDetail(ix, iz + 1, this.neighborSampleScratch).isWater) waterNeighbors++;
        if (sampleCapytorioTerrainDetail(ix, iz - 1, this.neighborSampleScratch).isWater) waterNeighbors++;
        if (waterNeighbors > 0) {
          relief *= Math.max(0.15, 1 - waterNeighbors * 0.28);
          baseFlags = 2;
        }

        // Factorio one-sided contour terraces + cliff-barrier-aware 7x7 relaxation:
        // - Active cliffs lock the high terrace vs low terrace step (+2.8m/+5.2m) sharply across the wall
        // - Natural Factorio cliff gaps (cliffiness <= 0.5) & blasted cliffs relax into walkable ramps
        let terraceY = 0;
        if (this.surfaceId !== 'penguin_world') {
          const targetBuf = this.terraceTargetBuf;
          const rawIdxBuf = this.terraceRawIdxBuf;
          const blockedBuf = this.terraceBlockedBuf;
          const waterBuf = this.terraceWaterBuf;
          let firstTargetY = -1;
          let allUniform = true;
          for (let dz = -3; dz <= 3; dz++) {
            const rowOff = (dz + 3) * 7;
            for (let dx = -3; dx <= 3; dx++) {
              const ci = rowOff + (dx + 3);
              const tx = ix + dx;
              const tz = iz + dz;
              const s = sampleCapytorioTerrainDetail(tx, tz, this.neighborSampleScratch);
              const isW = s.isWater ? 1 : 0;
              const isC = this.hasCliffAt(tx, tz) ? 1 : 0;
              const tIdx = isW ? 0 : sampleCapytorioCliffTerraceAt(tx, tz);
              const tWeight = isW || tIdx <= 0 ? 0 : sampleCapytorioCliffTerraceWeightAt(tx, tz);
              const tY = tWeight > 0 ? computeCapytorioTerraceElevationY(tIdx) * tWeight : 0;
              waterBuf[ci] = isW;
              blockedBuf[ci] = isC;
              rawIdxBuf[ci] = tIdx;
              targetBuf[ci] = tY;
              if (firstTargetY < 0) firstTargetY = tY;
              if (isW || isC || tY !== firstTargetY) {
                allUniform = false;
              }
            }
          }

          if (allUniform) {
            terraceY = targetBuf[24];
          } else if (blockedBuf[24] === 1) {
            // Active cliff tile anchors its upper rim to the highest local plateau terrace (+ rock crest)
            let maxLocalT = 1;
            for (let dz = -1; dz <= 1; dz++) {
              const rOff = (dz + 3) * 7;
              for (let dx = -1; dx <= 1; dx++) {
                const lt = rawIdxBuf[rOff + (dx + 3)];
                if (lt > maxLocalT) maxLocalT = lt;
              }
            }
            const jag = Math.sin(ix * 0.71 + iz * 0.53) * 0.10 + Math.cos(ix * 0.37 - iz * 0.89) * 0.08;
            terraceY = computeCapytorioTerraceElevationY(maxLocalT) + 0.30 + jag;
          } else {
            const distBuf = this.terraceDistBuf;
            const queueBuf = this.terraceQueueBuf;
            distBuf.fill(255);
            distBuf[24] = 0;
            queueBuf[0] = 24;
            let qHead = 0;
            let qTail = 1;
            let sumW = 0;
            let sumWY = 0;
            while (qHead < qTail) {
              const cur = queueBuf[qHead++];
              const d = distBuf[cur];
              const w = 4 - d;
              sumW += w;
              sumWY += w * targetBuf[cur];
              if (d >= 3 || waterBuf[cur] === 1) continue;
              const cx = cur % 7;
              const cz = (cur / 7) | 0;
              if (cx > 0) {
                const ni = cur - 1;
                if (distBuf[ni] === 255 && blockedBuf[ni] === 0) {
                  distBuf[ni] = d + 1;
                  queueBuf[qTail++] = ni;
                }
              }
              if (cx < 6) {
                const ni = cur + 1;
                if (distBuf[ni] === 255 && blockedBuf[ni] === 0) {
                  distBuf[ni] = d + 1;
                  queueBuf[qTail++] = ni;
                }
              }
              if (cz > 0) {
                const ni = cur - 7;
                if (distBuf[ni] === 255 && blockedBuf[ni] === 0) {
                  distBuf[ni] = d + 1;
                  queueBuf[qTail++] = ni;
                }
              }
              if (cz < 6) {
                const ni = cur + 7;
                if (distBuf[ni] === 255 && blockedBuf[ni] === 0) {
                  distBuf[ni] = d + 1;
                  queueBuf[qTail++] = ni;
                }
              }
            }
            terraceY = sumW > 0 ? sumWY / sumW : targetBuf[24];
          }
        }

        baseY = relief + terraceY;
        this.baseTerrainHeightCache.set(key, baseY);
        if (baseFlags !== 0) {
          this.baseTerrainFlagsCache.set(key, baseFlags);
        }
      }
    }

    if ((baseFlags & 1) !== 0) {
      this.tileHeightCache.set(key, baseY);
      return baseY;
    }

    // Ore lump -> proportional mined-out dip
    let oreDelta = 0;
    const oreState = this.getOreTileDepletionStateInto(ix, iz, this.oreDepletionStateScratch);
    if (oreState.hasSolidOre) {
      const occ = this.getMachineAt(ix, iz);
      const underDrillCore = occ !== undefined && occ.type === 'drill';
      oreDelta = computeCapytorioOreHeightDeltaY(
        oreState.initialAmount,
        oreState.remainingAmount,
        underDrillCore
      );
      // Prevent shoreline-adjacent ore pits from punching below water surface
      if ((baseFlags & 2) !== 0 && oreDelta < -0.08) {
        oreDelta = -0.08;
      }
    }

    const y = baseY + oreDelta;
    this.tileHeightCache.set(key, y);
    return y;
  }

  /**
   * Bilinearly interpolated continuous ground height (in meters) at floating tile coordinates `(fx, fz)`.
   * Guarantees exact seam continuity across tile edges (so connected sloped belts never stair-step).
   */
  public sampleGroundHeightContinuous(fx: number, fz: number): number {
    if (this.surfaceId.startsWith('space_platform')) return 0;
    const x0 = Math.floor(fx);
    const z0 = Math.floor(fz);
    const tx = fx - x0;
    const tz = fz - z0;
    const h00 = this.getTileGroundHeightAt(x0, z0);
    const h10 = this.getTileGroundHeightAt(x0 + 1, z0);
    const h01 = this.getTileGroundHeightAt(x0, z0 + 1);
    const h11 = this.getTileGroundHeightAt(x0 + 1, z0 + 1);
    const hx0 = h00 + (h10 - h00) * tx;
    const hx1 = h01 + (h11 - h01) * tx;
    return hx0 + (hx1 - hx0) * tz;
  }

  /** Continuous 3D ground height (meters) at Capytorio-local meter coordinates `(lx, lz)`. */
  public sampleGroundHeightWorldLocal(lx: number, lz: number): number {
    if (this.surfaceId.startsWith('space_platform')) return 0;
    return this.sampleGroundHeightContinuous(lx / CAPYTORIO_TILE_SIZE, lz / CAPYTORIO_TILE_SIZE);
  }

  /**
   * Ground elevation for seating a machine cleanly on 3D terrain.
   * Solid mining drills still sink smoothly as their footprint excavates into a quarry pit,
   * while clamping against the footprint's supporting perimeter tiles and front discharge rim
   * so uneven/center-first ore depletion never buries the cast-iron plinth or yellow-black chute.
   */
  public getMachineGroundHeight(m: CapytorioMachine): number {
    if (this.surfaceId.startsWith('space_platform')) return 0;
    const fp = this.getMachineFootprint(m);
    if (fp.width === 1 && fp.height === 1) {
      return this.getTileGroundHeightAt(m.gx, m.gz);
    }
    let sum = 0;
    let count = 0;
    let maxH = -Infinity;
    for (let dx = 0; dx < fp.width; dx++) {
      for (let dz = 0; dz < fp.height; dz++) {
        const h = this.getTileGroundHeightAt(m.gx + dx, m.gz + dz);
        sum += h;
        count++;
        if (h > maxH) maxH = h;
      }
    }
    const avg = count > 0 ? sum / count : 0;
    if (m.type === 'drill' && m.variantItemId !== 'offshore_pump' && m.variantItemId !== 'pumpjack') {
      const cx = m.gx + (fp.width - 1) * 0.5;
      const cz = m.gz + (fp.height - 1) * 0.5;
      const centerH = this.sampleGroundHeightContinuous(cx, cz);
      const ej = computeMachineFrontEjectTileInto(
        m.gx,
        m.gz,
        fp.width,
        fp.height,
        m.dir,
        this.groundHeightEjectScratch,
        Boolean(m.flipped)
      );
      const frontTileH = this.getTileGroundHeightAt(ej.edgeGx, ej.edgeGz);
      const ejectTileH = this.getTileGroundHeightAt(ej.targetGx, ej.targetGz);
      const seamH = 0.5 * (frontTileH + ejectTileH);
      const rawDrillY = avg * 0.7 + centerH * 0.3;
      const plinthFloorY = maxH - 0.14;
      const frontFloorY = frontTileH - 0.10;
      const chuteSeamFloorY = seamH - 0.52;
      return Math.max(rawDrillY, plinthFloorY, frontFloorY, chuteSeamFloorY);
    }
    return avg;
  }

  /**
   * Computes seamless entry/exit heights, slope grade, pitch angle, length stretch, uphill slowdown
   * multiplier, and conveyor-bucket growth (`0..1`) for a straight belt tile `m`.
   */
  public getBeltTileSlopeInfo(
    m: CapytorioMachine,
    out: CapytorioBeltSlopeInfo = this.beltSlopeScratch
  ): CapytorioBeltSlopeInfo {
    if (this.surfaceId.startsWith('space_platform')) {
      return evaluateBeltSlopeInfo(0, 0, CAPYTORIO_TILE_SIZE, out);
    }
    const fwdDx = DIR_DX[m.dir];
    const fwdDz = DIR_DZ[m.dir];
    const hCur = this.getTileGroundHeightAt(m.gx, m.gz);
    const hPrev = this.getTileGroundHeightAt(m.gx - fwdDx, m.gz - fwdDz);
    const hNext = this.getTileGroundHeightAt(m.gx + fwdDx, m.gz + fwdDz);
    // Symmetric tile-seam elevation: identical on exit of tile N and entry of tile N+1 (zero seam gap),
    // while keeping convex quarry-pit rim crests cleanly above the terrain mesh.
    const entryY = Math.max(0.5 * (hPrev + hCur), Math.max(hPrev, hCur) - 0.08);
    const exitY = Math.max(0.5 * (hCur + hNext), Math.max(hCur, hNext) - 0.08);
    return evaluateBeltSlopeInfo(entryY, exitY, CAPYTORIO_TILE_SIZE, out);
  }

  public getMachineFrontEjectTile(m: CapytorioMachine): MachineFrontEjectCoords {
    const fp = this.getMachineFootprint(m);
    return computeMachineFrontEjectTile(m.gx, m.gz, fp.width, fp.height, m.dir, Boolean(m.flipped));
  }

  private getMachineFrontEjectTileScratch(m: CapytorioMachine): MachineFrontEjectCoords {
    const fp = this.getMachineFootprint(m);
    return computeMachineFrontEjectTileInto(
      m.gx,
      m.gz,
      fp.width,
      fp.height,
      m.dir,
      this.ejectCoordsScratch,
      Boolean(m.flipped)
    );
  }

  /**
   * Returns the canonical Left (side 0) and Right (side 1) sub-tile coordinates of a 2x1 / 1x2 Splitter
   * relative to its forward direction `m.dir`, plus their corresponding forward exit tiles.
   */
  public getSplitterPorts(m: CapytorioMachine): SplitterPortCoords {
    return computeSplitterPorts(m.gx, m.gz, m.dir);
  }

  private getSplitterPortsScratch(m: CapytorioMachine): SplitterPortCoords {
    return computeSplitterPortsInto(m.gx, m.gz, m.dir, this.splitterPortsScratch);
  }

  public resetToBlankStarterField(): void {
    this.machines.clear();
    this.occupancyGrid.clear();
    this.occupancyGridByNum.clear();
    this.beltTransportLines.length = 0;
    this.beltLinesTopoRev = -1;
    this.pollutionGrid.reset();
    this.pollutionUnits = 0;
    this.pollutionRatePerMin = 0;
    this.pollutionRadiusTiles = 0;
    this.spilledSpatialGrid.clear();
    this.spilledSpatialGridDirty = true;
    this.invalidateTileMemo();
    this.tileMemoMachine.fill(null);
    this.hasAnyOverclockedMachine = false;
    this.spilledItems.length = 0;
    this.fallenTrees.length = 0;
    this.oreRemainingOverrides.clear();
    this.demoOreOverrides.clear();
    this.harvestedTrees.clear();
    this.foragedTiles.clear();
    this.lastModuleEjectionNotice = null;
    this.surfaceTileOverlays.clear();
    this.clearedCliffs.clear();
    this.clearedCliffsByNum.clear();
    this.markedCliffDeconstructions.clear();
    this.clearedCliffsRevision++;
    this.baseTerrainHeightCache.clear();
    this.baseTerrainFlagsCache.clear();
    this.tileHeightCache.clear();
    this.trackedOreDepletionRev = this.oreDepletionRevision;
    this.tileHeightCacheOreRev = this.oreDepletionRevision;
    this.tileHeightCacheDemoOreSize = this.demoOreOverrides.size;
    this.tileHeightCacheOreOverrideSize = this.oreRemainingOverrides.size;
    this.botCliffDeconstructTimerSec = 0;
    this.craftingQueue.length = 0;
    this.entitySettingsClipboard = null;
    this.altModeEnabled = true;
    this.heroWeaponLoadout.slots[0] = { weaponId: 'pistol', ammoId: 'firearm_magazine' };
    this.heroWeaponLoadout.slots[1] = { weaponId: null, ammoId: null };
    this.heroWeaponLoadout.slots[2] = { weaponId: null, ammoId: null };
    this.heroWeaponLoadout.activeSlotIndex = 0;
    this.heroWeaponCooldownSec = 0;
    this.topologyRevision++;
    for (const k of Object.keys(this.pocketItems) as CapytorioItemId[]) {
      delete this.pocketItems[k];
    }
    for (const k of Object.keys(this.landingPadStorage) as CapytorioItemId[]) {
      delete this.landingPadStorage[k];
    }
    for (const [itemId, qty] of Object.entries(CAPYTORIO_STARTER_POCKET_BUILDINGS) as Array<
      [CapytorioItemId, number]
    >) {
      if (qty > 0) {
        this.pocketItems[itemId] = qty;
      }
    }
    // Starter crafting supplies live inside the Landing Pad storage chest at (0, 0) so players can
    // inspect, grab, or feed them straight out of the powered home pad.
    for (const [itemId, qty] of Object.entries(CAPYTORIO_LANDING_PAD_STARTER_ITEMS) as Array<
      [CapytorioItemId, number]
    >) {
      if (qty > 0) {
        this.landingPadStorage[itemId] = qty;
      }
    }

    this.unlockedTechs.clear();
    this.completedMilestones.clear();
    this.activeTechId = getDefaultTechId();
    this.techDelivered = {};
    this.recentTools = [...CAPYTORIO_HOTBAR_ORDER];
    this.beltScrollPhase = 0;
    this.rocketLaunches = 0;
    this.totalProduced = 0;
    this.statsHistory.reset();
    this.score = 0;
    this.lastReportedScore = 0;
    this.inspectedKey = null;
    this.inspectedTile = null;
    this.inspectedRawTile = null;
    this.inspectedTrainId = null;
    this.inspectedVehicleId = null;
    this.clipboardToolState = 'off';
    this.clipboard = null;
    this.pasteAnchor = null;
    this.blueprintLibrary = [];
    this.activeBlueprintId = null;
    this.previewSelectedKeys.clear();
    this.undoCutSnapshot.length = 0;
    this.undoStack.length = 0;
    this.redoStack.length = 0;
    this.activeHistoryBatch = null;
    this.selectedTool = 'mine';
    this.selectedDir = 1;
    this.selectedFlipped = false;
    this.selectedRecipeId = getDefaultAssemblerRecipeId();
    this.selectedRecipeQuality = 'normal';
    this.heroSplitterRideId = -1;
    this.heroSplitterRideSide = 0;
    this.heatNetwork.markDirty();
    this.circuitNetwork.clearAllWires();
    this.botNetwork.clearGhosts();
    this.equipmentGrid.armorId = null;
    this.equipmentGrid.modules.length = 0;
    this.equipmentGrid.storedEnergyMj = 0;
    this.equipmentGrid.shieldHp = 0;
    this.personalBeeportTimerSec = 0;
    this.personalLaserTimerSec = 0;
    this.dischargeDefenseCooldownSec = 0;
    this.landMineScanTimerSec = 0;
    this.localArtilleryTurretCooldowns.clear();
    this.localArtilleryWagonCooldowns.clear();
    this.stashedRailsData = null;
    this.stashedVehiclesData = null;
    this.stashedSausageDogsData = null;
    this.stashedPlanetExtensions = null;
    this.railNetwork?.reset();
    this.vehicleSystem?.reset();
    this.sausageDogSystem?.reset();
    this.lavaWorldKernel?.reset();
    this.zappyWorldKernel?.reset();
    this.swampWorldKernel?.reset();
    this.penguinWorldKernel?.reset();
    this.spoilageSystem.reset();
    this.researchProductivityLevel = 0;
    for (const k of Object.keys(this.repeatableTechLevels)) {
      delete this.repeatableTechLevels[k];
    }
    this.researchQueue.length = 0;
    this.refreshTechModifiers();
    this.railDir16 = 4;
    this.railElevatedLayer = false;
    this.activeRailPlannerPreview = null;
    this.activeRailPlannerAnchor = null;
    this.railGhostLocked = false;
    this.railGhostLockedTarget = null;
    this.embarkedTrainId = null;
    this.syncSausageDogMapGenConfig();
    stepPersonalEquipmentGrid(this.equipmentGrid, 0, this.solarOutput01, this.equipmentEffects);
    this.machineListDirty = true;
    this.recomputePowerMetrics();
  }

  public getRecentTools(): string[] {
    return this.recentTools.slice(0, MAX_RECENT_CAPYTORIO_TOOLS);
  }

  public recordRecentTool(toolId: string, allowNonPlaceable: boolean = false): void {
    const resolved = resolveCapytorioPlaceableSpec(toolId);
    const canonical = resolved
      ? resolved.id
      : allowNonPlaceable &&
          !isCapytorioFluidId(toolId) &&
          Boolean(CAPYTORIO_ITEM_CATALOG[toolId as CapytorioItemId])
        ? toolId
        : null;
    if (!canonical) return;
    if (this.recentTools[0] === canonical && this.recentTools.length === MAX_RECENT_CAPYTORIO_TOOLS) {
      return;
    }
    const next: string[] = [canonical];
    for (let i = 0; i < this.recentTools.length && next.length < MAX_RECENT_CAPYTORIO_TOOLS; i++) {
      const raw = this.recentTools[i];
      const existing =
        resolveCapytorioPlaceableSpec(raw)?.id ??
        (!isCapytorioFluidId(raw) && CAPYTORIO_ITEM_CATALOG[raw as CapytorioItemId] ? raw : null);
      if (existing && existing !== canonical && !next.includes(existing)) {
        next.push(existing);
      }
    }
    for (let i = 0; i < CAPYTORIO_HOTBAR_ORDER.length && next.length < MAX_RECENT_CAPYTORIO_TOOLS; i++) {
      const fallback = CAPYTORIO_HOTBAR_ORDER[i];
      if (!next.includes(fallback)) {
        next.push(fallback);
      }
    }
    this.recentTools = next;
  }

  private clearHeldToolForClipboard(): void {
    this.selectedTool = 'mine';
    this.activeRailPlannerPreview = null;
    this.railGhostLocked = false;
    this.railGhostLockedTarget = null;
  }

  public equipPlaceableTool(toolId: string, promoteToRecent: boolean = false): boolean {
    if (toolId === 'mine' || toolId === 'demolish') {
      this.selectedTool = toolId;
      this.activeRailPlannerPreview = null;
      this.railGhostLocked = false;
      this.railGhostLockedTarget = null;
      return true;
    }
    const resolved = resolveCapytorioPlaceableSpec(toolId);
    const canonical = resolved
      ? resolved.id
      : !isCapytorioFluidId(toolId) && Boolean(CAPYTORIO_ITEM_CATALOG[toolId as CapytorioItemId])
        ? toolId
        : null;
    if (!canonical) return false;
    this.selectedTool = canonical;
    if (resolved) {
      this.clearInspection();
    }
    if (canonical !== 'rail') {
      this.activeRailPlannerPreview = null;
      this.railGhostLocked = false;
      this.railGhostLockedTarget = null;
    }
    if (promoteToRecent) {
      this.recordRecentTool(canonical, true);
    }
    return true;
  }

  public hasTreeAt(gx: number, gz: number): boolean {
    if (!sampleCapytorioTreeAt(gx, gz)) return false;
    if (this.harvestedTrees.size === 0 && this.occupancyGrid.size === 0) return true;
    const key = tileKey(gx, gz);
    if (this.harvestedTrees.has(key)) return false;
    if (this.occupancyGrid.has(key)) return false;
    return true;
  }

  public harvestTreeAt(
    gx: number,
    gz: number,
    pushFromLocalX?: number,
    pushFromLocalZ?: number
  ): boolean {
    if (!this.hasTreeAt(gx, gz)) return false;
    const sample = sampleCapytorioTreeDetail(gx, gz, this.treeSampleScratch);
    this.harvestedTrees.add(tileKey(gx, gz));
    this.pollutionGrid.invalidateAbsorptionAtTile(gx, gz);
    this.invalidateTileMemo();
    this.topologyRevision++;
    this.addPocketItem('wood', 3);
    if (this.surfaceId === 'swamp_world') {
      const h = Math.imul((gx * 374761393) ^ (gz * 668265263), 1274126177) >>> 0;
      const isYumako = (h & 1) === 0;
      this.addPocketItem(isYumako ? 'yuzu_melon' : 'lotus_nut', 6);
      this.addPocketItem(isYumako ? 'yuzu_melon_seed' : 'lotus_nut_seed', 2);
      this.addPocketItem('spoilage', 4);
    }
    this.score += 6;
    spawnFallenTreeFromHarvest(
      this.fallenTrees,
      this.nextFallenTreeUid++,
      gx,
      gz,
      sample,
      this.spawnFallenOrangeFn,
      pushFromLocalX,
      pushFromLocalZ
    );
    return true;
  }

  public getTileOverlayAt(gx: number, gz: number): CapytorioTileOverlayKind | null {
    const ix = Math.round(gx);
    const iz = Math.round(gz);
    return (
      this.surfaceTileOverlays.get(ix, iz) ??
      this.penguinWorldKernel?.getTileOverlay(ix, iz) ??
      this.swampWorldKernel?.getTileOverlay(ix, iz) ??
      null
    );
  }

  public placeTileOverlay(
    tileOrItem: string,
    gx: number,
    gz: number,
    options?: { freeBuild?: boolean }
  ): { ok: boolean; reason?: string } {
    const kind = normalizeCapytorioTileOverlayKind(tileOrItem);
    if (!kind) {
      return { ok: false, reason: `Unknown surface tile: ${tileOrItem}` };
    }
    const ix = Math.round(gx);
    const iz = Math.round(gz);

    // Delegate Penguin World ocean-paving rules to penguinWorldKernel when attached on Penguin World
    if (
      this.surfaceId === 'penguin_world' &&
      this.penguinWorldKernel &&
      (kind === 'ice_platform' ||
        kind === 'foundation' ||
        kind === 'concrete' ||
        kind === 'hazard_concrete' ||
        kind === 'refined_concrete' ||
        kind === 'refined_hazard_concrete')
    ) {
      return this.penguinWorldKernel.placeOverlayTile(this, kind, ix, iz, options);
    }

    const existing = this.getTileOverlayAt(ix, iz);
    if (this.hasCliffAt(ix, iz)) {
      return { ok: false, reason: 'Clear cliff with Cliff explosives before paving here' };
    }
    const isWater = this.isTileWaterFn(ix, iz);
    const check = validateSurfaceTileOverlayPlacement(this.surfaceId, kind, isWater, existing);
    if (!check.ok) {
      return check;
    }

    const freeBuild = options?.freeBuild ?? this.freeBuildMode;
    if (!freeBuild) {
      const avail = this.getPocketItemCount(kind);
      if (avail < 1) {
        return { ok: false, reason: `Need 1 ${CAPYTORIO_TILE_OVERLAY_SPECS[kind].label} in pockets` };
      }
      this.consumePocketItem(kind, 1);
    }

    this.surfaceTileOverlays.set(ix, iz, kind);
    if (this.swampWorldKernel) {
      this.swampWorldKernel.setTileOverlay(ix, iz, kind);
    }
    if (
      this.penguinWorldKernel &&
      (kind === 'ice_platform' || kind === 'foundation' || isConcreteOverlayKind(kind))
    ) {
      this.penguinWorldKernel.setTileOverlay(ix, iz, kind);
    }
    this.invalidateTileMemo();
    this.topologyRevision++;
    return { ok: true };
  }

  /** Zero-allocation hero walking speed multiplier from painted surface tile at local world `(lx, lz)`. */
  public getTileWalkSpeedMultiplierAt(lx: number, lz: number): number {
    if (this.surfaceTileOverlays.size === 0) return 1.0;
    const gx = Math.round(lx / CAPYTORIO_TILE_SIZE);
    const gz = Math.round(lz / CAPYTORIO_TILE_SIZE);
    const ov = this.surfaceTileOverlays.get(gx, gz);
    return getSurfaceTileWalkSpeedMultiplier(ov);
  }

  /** Zero-allocation ground vehicle (Car/Tank) road speed multiplier from painted surface tile at `(lx, lz)`. */
  public getTileVehicleSpeedMultiplierAt(lx: number, lz: number): number {
    if (this.surfaceTileOverlays.size === 0) return 1.0;
    const gx = Math.round(lx / CAPYTORIO_TILE_SIZE);
    const gz = Math.round(lz / CAPYTORIO_TILE_SIZE);
    const ov = this.surfaceTileOverlays.get(gx, gz);
    return getSurfaceTileVehicleSpeedMultiplier(ov);
  }

  /**
   * Zero-allocation active Factorio CliffOrientation code at integer tile `(gx, gz)`:
   * returns `0` when absent or cleared, or `1..20` (`Factorio CliffOrientation + 1`).
   */
  public getCliffCodeAt(gx: number, gz: number): number {
    if (this.surfaceId === 'penguin_world' || this.surfaceId.startsWith('space_platform')) {
      return 0;
    }
    const ix = Math.round(gx);
    const iz = Math.round(gz);
    if (this.clearedCliffsByNum.size > 0 && this.clearedCliffsByNum.has(packNumericTileKey(ix, iz))) {
      return 0;
    }
    return sampleCapytorioCliffAt(ix, iz);
  }

  /** Zero-allocation active procedural cliff check at integer tile `(gx, gz)`. */
  public hasCliffAt(gx: number, gz: number): boolean {
    return this.getCliffCodeAt(gx, gz) > 0;
  }

  /** Zero-allocation solid-body cliff collision check for on-foot hero or ground entity at local `(lx, lz)`. */
  public isCliffBlockedWorldLocal(lx: number, lz: number, radiusMeters: number = 0.65): boolean {
    if (this.surfaceId === 'penguin_world' || this.surfaceId.startsWith('space_platform')) {
      return false;
    }
    const minGx = Math.floor((lx - radiusMeters) / CAPYTORIO_TILE_SIZE + 0.5);
    const maxGx = Math.floor((lx + radiusMeters) / CAPYTORIO_TILE_SIZE + 0.5);
    const minGz = Math.floor((lz - radiusMeters) / CAPYTORIO_TILE_SIZE + 0.5);
    const maxGz = Math.floor((lz + radiusMeters) / CAPYTORIO_TILE_SIZE + 0.5);
    for (let gx = minGx; gx <= maxGx; gx++) {
      for (let gz = minGz; gz <= maxGz; gz++) {
        if (this.hasCliffAt(gx, gz)) {
          return true;
        }
      }
    }
    return false;
  }

  public clearCliffAt(gx: number, gz: number): boolean {
    const ix = Math.round(gx);
    const iz = Math.round(gz);
    if (!this.hasCliffAt(ix, iz)) return false;
    this.clearedCliffs.add(tileKey(ix, iz));
    this.clearedCliffsByNum.add(packNumericTileKey(ix, iz));
    this.markedCliffDeconstructions.delete(packSurfaceTileKey(ix, iz));
    this.clearedCliffsRevision++;
    this.invalidateTileMemo();
    this.topologyRevision++;
    return true;
  }

  /**
   * Throws a `cliff_explosives` terraforming charge centered on `(gx, gz)` (Factorio ~2.5-tile blast radius).
   * Consumes `1` `cliff_explosives` from pockets (unless `freeBuildMode` is active) and clears every
   * procedural cliff tile inside the blast radius.
   */
  public throwCliffExplosivesAt(
    gx: number,
    gz: number,
    radiusTiles: number = 2.5,
    options?: { freeBuild?: boolean; skipItemCost?: boolean }
  ): { ok: boolean; clearedCount: number; reason?: string } {
    const cx = Math.round(gx);
    const cz = Math.round(gz);
    const r = Math.max(1, Math.min(8, radiusTiles));
    const rCeil = Math.ceil(r);
    const rSq = r * r;

    let hasAnyCliff = false;
    for (let dz = -rCeil; dz <= rCeil && !hasAnyCliff; dz++) {
      for (let dx = -rCeil; dx <= rCeil; dx++) {
        if (dx * dx + dz * dz <= rSq && this.hasCliffAt(cx + dx, cz + dz)) {
          hasAnyCliff = true;
          break;
        }
      }
    }
    if (!hasAnyCliff) {
      return { ok: false, clearedCount: 0, reason: 'No cliff in blast radius' };
    }

    const freeBuild = options?.freeBuild ?? this.freeBuildMode;
    if (!freeBuild && !options?.skipItemCost) {
      if (this.getPocketItemCount('cliff_explosives') < 1) {
        return { ok: false, clearedCount: 0, reason: 'Need 1 Cliff explosives in pockets' };
      }
      this.consumePocketItem('cliff_explosives', 1);
    }

    let clearedCount = 0;
    for (let dz = -rCeil; dz <= rCeil; dz++) {
      for (let dx = -rCeil; dx <= rCeil; dx++) {
        if (dx * dx + dz * dz <= rSq && this.clearCliffAt(cx + dx, cz + dz)) {
          clearedCount++;
        }
      }
    }
    return { ok: clearedCount > 0, clearedCount };
  }

  public markCliffForDeconstruction(gx: number, gz: number): boolean {
    const ix = Math.round(gx);
    const iz = Math.round(gz);
    if (!this.hasCliffAt(ix, iz)) return false;
    this.markedCliffDeconstructions.add(packSurfaceTileKey(ix, iz));
    return true;
  }

  public getMarkedCliffDeconstructionCount(): number {
    return this.markedCliffDeconstructions.size;
  }

  private consumeCliffExplosivesFromLogisticsOrPocket(): boolean {
    if (this.freeBuildMode) return true;
    const machines = this.machineStepList;
    for (let i = 0; i < machines.length; i++) {
      const m = machines[i];
      if (!isCapytorioStorageChest(m)) continue;
      const avail = Math.floor(m.outputBuffer.cliff_explosives ?? m.inputBuffer.cliff_explosives ?? 0);
      if (avail >= 1) {
        if ((m.outputBuffer.cliff_explosives ?? 0) >= 1) {
          m.outputBuffer.cliff_explosives = (m.outputBuffer.cliff_explosives ?? 1) - 1;
          if ((m.outputBuffer.cliff_explosives ?? 0) <= 0) delete m.outputBuffer.cliff_explosives;
        } else {
          m.inputBuffer.cliff_explosives = (m.inputBuffer.cliff_explosives ?? 1) - 1;
          if ((m.inputBuffer.cliff_explosives ?? 0) <= 0) delete m.inputBuffer.cliff_explosives;
        }
        return true;
      }
    }
    if (this.getPocketItemCount('cliff_explosives') >= 1) {
      this.consumePocketItem('cliff_explosives', 1);
      return true;
    }
    return false;
  }

  private stepBotCliffDeconstructions(dt: number): void {
    if (this.markedCliffDeconstructions.size === 0) return;
    this.botCliffDeconstructTimerSec += dt;
    if (this.botCliffDeconstructTimerSec < 0.35) return;
    this.botCliffDeconstructTimerSec = 0;

    // Find powered beeports with at least 1 construction robot in stock
    const machines = this.machineStepList;
    let firstTargetKey: number | null = null;
    for (const nk of this.markedCliffDeconstructions.values()) {
      const [ix, iz] = unpackSurfaceTileKey(nk);
      if (!this.hasCliffAt(ix, iz)) {
        this.markedCliffDeconstructions.delete(nk);
        continue;
      }
      // Check if any powered beeport covers (ix, iz) within construction radius (55 tiles)
      let covered = false;
      for (let i = 0; i < machines.length; i++) {
        const m = machines[i];
        if (m.variantItemId !== 'beeport') continue;
        if (
          Math.floor(m.inputBuffer.worker_bee ?? 0) + Math.floor(m.outputBuffer.worker_bee ?? 0) < 1 &&
          !this.freeBuildMode
        ) continue;
        const dx = m.gx - ix;
        const dz = m.gz - iz;
        if (dx * dx + dz * dz <= 55 * 55) {
          covered = true;
          break;
        }
      }
      if (covered) {
        firstTargetKey = nk;
        break;
      }
    }

    if (firstTargetKey === null) return;
    if (!this.consumeCliffExplosivesFromLogisticsOrPocket()) return;
    const [ix, iz] = unpackSurfaceTileKey(firstTargetKey);
    this.throwCliffExplosivesAt(ix, iz, 2.5, { freeBuild: true, skipItemCost: true });
  }

  /**
   * Spawns a collectible Fresh orange (`spilledItems`) popping out of a felled/rolling tree
   * or popped playfully off a Sausage Dog's back onto dry land.
   */
  public spawnFallenOrange(
    lx: number,
    y: number,
    lz: number,
    vx: number,
    vy: number,
    vz: number,
    pickupGraceSec: number = 0.78
  ): CapytorioSpilledItem {
    if (this.spilledItems.length >= MAX_CAPYTORIO_SPILLED_ITEMS) {
      // Never evict protected recovery items popped off Sausage Dogs; prefer oldest settled non-orange,
      // then oldest settled unprotected spill, then oldest unprotected spill.
      let evictIdx = -1;
      for (let i = 0; i < this.spilledItems.length; i++) {
        const sp = this.spilledItems[i];
        if (!sp.isProtectedRecovery && sp.settled && sp.item !== 'orange') {
          evictIdx = i;
          break;
        }
      }
      if (evictIdx === -1) {
        for (let i = 0; i < this.spilledItems.length; i++) {
          const sp = this.spilledItems[i];
          if (!sp.isProtectedRecovery && sp.settled) {
            evictIdx = i;
            break;
          }
        }
      }
      if (evictIdx === -1) {
        for (let i = 0; i < this.spilledItems.length; i++) {
          if (!this.spilledItems[i].isProtectedRecovery) {
            evictIdx = i;
            break;
          }
        }
      }
      if (evictIdx >= 0) {
        this.spilledItems.splice(evictIdx, 1);
      }
    }
    const uid = this.nextSpilledItemUid++;
    const item: CapytorioSpilledItem = {
      uid,
      item: 'orange',
      lx,
      y: Math.max(0.05, y),
      lz,
      vx,
      vy,
      vz,
      rx: 0,
      ry: (uid * 1.618) % (Math.PI * 2),
      rz: 0,
      vrx: vz * 2.8,
      vrz: -vx * 2.8,
      squish: 0.25,
      settled: false,
      ageSec: 0,
      pickupGraceSec: Math.max(0, pickupGraceSec),
    };
    this.spilledItems.push(item);
    this.spilledSeparationDirty = true;
    this.spilledSpatialGridDirty = true;
    this.wakeNeighborsAroundTile(
      Math.round(lx / CAPYTORIO_TILE_SIZE),
      Math.round(lz / CAPYTORIO_TILE_SIZE)
    );
    return item;
  }

  /**
   * Removes a spilled item by index while keeping spatial-grid and separation caches dirty
   * and waking nearby belts/machines.
   */
  public removeSpilledItemAt(index: number): CapytorioSpilledItem | null {
    if (index < 0 || index >= this.spilledItems.length) return null;
    const [removed] = this.spilledItems.splice(index, 1);
    this.spilledSpatialGridDirty = true;
    this.spilledSeparationDirty = true;
    if (removed) {
      this.wakeNeighborsAroundTile(
        Math.round(removed.lx / CAPYTORIO_TILE_SIZE),
        Math.round(removed.lz / CAPYTORIO_TILE_SIZE)
      );
    }
    return removed ?? null;
  }

  /**
   * Wakes a belt/tunnel/splitter tile and its immediate neighborhood after external item removal
   * (such as clearing fallen oranges off a backed-up sleeping belt line).
   */
  public wakeBeltAreaAt(gx: number, gz: number): void {
    const m = this.getMachineAt(gx, gz);
    if (m) this.wakeMachine(m);
    this.wakeNeighborsAroundTile(gx, gz, 2);
  }

  public nudgeFallenTreesFromHero(
    heroLocalX: number,
    heroLocalZ: number,
    heroVx: number,
    heroVz: number,
    heroLocalY: number = 0
  ): number {
    this.heroLocalX = heroLocalX;
    this.heroLocalY = heroLocalY;
    this.heroLocalZ = heroLocalZ;
    if (this.fallenTrees.length === 0) return 0;
    return nudgeFallenTreesFromCircle(
      this.fallenTrees,
      heroLocalX,
      heroLocalZ,
      HERO_COLLISION_RADIUS,
      heroVx,
      heroVz,
      3.8,
      this.spawnFallenOrangeFn,
      heroLocalY,
      heroLocalY + 1.55
    );
  }

  /**
   * Resolves trunk collision against standing grove trees in the 3x3 tile neighborhood
   * around `(lx, lz)`. When `allowWeaveSqueeze` is true, dynamically adjusts neighbor
   * trunk clearance so the Capybara hero and Sausage Dogs always weave smoothly through
   * thick forests without ever getting trapped. Zero heap allocations.
   */
  public resolveStandingTreePush(
    lx: number,
    lz: number,
    radius: number,
    out: CirclePushScratch,
    allowWeaveSqueeze: boolean = false,
    moveDirX: number = 0,
    moveDirZ: number = 0
  ): boolean {
    let cx = lx;
    let cz = lz;
    let hitAny = false;
    let lastNx = 0;
    let lastNz = 0;
    const baseGx = Math.round(cx / CAPYTORIO_TILE_SIZE);
    const baseGz = Math.round(cz / CAPYTORIO_TILE_SIZE);

    const useMemo = this.tileMemoActive;
    let treeCount = 0;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const gx = baseGx + dx;
        const gz = baseGz + dz;
        let treeLx: number;
        let treeLz: number;
        let trunkRad: number;
        if (useMemo) {
          const s = this.tileMemoSlot(gx, gz);
          let f = this.tileMemoFlags[s];
          if ((f & 8) === 0) {
            if (this.hasTreeAt(gx, gz)) {
              const sample = sampleCapytorioTreeDetail(gx, gz, this.treeColSampleScratch);
              if (sample.hasTree) {
                const style = sample.style || 1;
                const treeScale = computeCapytorioTreeScale(style, hashCapytorioTreeTile(gx, gz));
                this.tileMemoTreeX[s] = (gx + sample.offsetX) * CAPYTORIO_TILE_SIZE;
                this.tileMemoTreeZ[s] = (gz + sample.offsetZ) * CAPYTORIO_TILE_SIZE;
                this.tileMemoTreeRad[s] = 0.36 * treeScale;
                f |= 8 | 16;
              } else {
                f |= 8;
              }
            } else {
              f |= 8;
            }
            this.tileMemoFlags[s] = f;
          }
          if ((f & 16) === 0) continue;
          treeLx = this.tileMemoTreeX[s];
          treeLz = this.tileMemoTreeZ[s];
          trunkRad = this.tileMemoTreeRad[s];
        } else {
          if (!this.hasTreeAt(gx, gz)) continue;
          const sample = sampleCapytorioTreeDetail(gx, gz, this.treeColSampleScratch);
          if (!sample.hasTree) continue;
          const style = sample.style || 1;
          const treeScale = computeCapytorioTreeScale(style, hashCapytorioTreeTile(gx, gz));
          treeLx = (gx + sample.offsetX) * CAPYTORIO_TILE_SIZE;
          treeLz = (gz + sample.offsetZ) * CAPYTORIO_TILE_SIZE;
          trunkRad = 0.36 * treeScale;
        }
        if (allowWeaveSqueeze) {
          this.treeColXScratch[treeCount] = treeLx;
          this.treeColZScratch[treeCount] = treeLz;
          this.treeColRadScratch[treeCount] = trunkRad;
          treeCount++;
        } else if (
          resolveCircleCirclePush(cx, cz, radius, treeLx, treeLz, trunkRad, this.solidPushScratch)
        ) {
          cx = this.solidPushScratch.x;
          cz = this.solidPushScratch.z;
          lastNx = this.solidPushScratch.nx;
          lastNz = this.solidPushScratch.nz;
          hitAny = true;
        }
      }
    }

    if (allowWeaveSqueeze) {
      return resolveTreeClusterWeavePush(
        lx,
        lz,
        radius,
        this.treeColXScratch,
        this.treeColZScratch,
        this.treeColRadScratch,
        treeCount,
        moveDirX,
        moveDirZ,
        out
      );
    }

    out.x = cx;
    out.z = cz;
    out.hit = hitAny;
    out.nx = lastNx;
    out.nz = lastNz;
    return hitAny;
  }

  /**
   * Finds the nearest standing tree trunk in the 3x3 tile neighborhood around `(lx, lz)`,
   * writing local coordinates and squared distance into `out`. Zero heap allocations.
   */
  public findNearestStandingTreeLocal(
    lx: number,
    lz: number,
    out: { x: number; z: number; distSq: number }
  ): boolean {
    const baseGx = Math.round(lx / CAPYTORIO_TILE_SIZE);
    const baseGz = Math.round(lz / CAPYTORIO_TILE_SIZE);
    let bestDistSq = Infinity;
    let bestX = 0;
    let bestZ = 0;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const gx = baseGx + dx;
        const gz = baseGz + dz;
        if (!this.hasTreeAt(gx, gz)) continue;
        const sample = sampleCapytorioTreeDetail(gx, gz, this.treeColSampleScratch);
        if (!sample.hasTree) continue;
        const tx = (gx + sample.offsetX) * CAPYTORIO_TILE_SIZE;
        const tz = (gz + sample.offsetZ) * CAPYTORIO_TILE_SIZE;
        const dSq = (lx - tx) * (lx - tx) + (lz - tz) * (lz - tz);
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestX = tx;
          bestZ = tz;
        }
      }
    }
    if (!Number.isFinite(bestDistSq)) {
      out.distSq = Infinity;
      return false;
    }
    out.x = bestX;
    out.z = bestZ;
    out.distSq = bestDistSq;
    return true;
  }

  /**
   * Resolves strict rounded-AABB non-penetration against nearby solid factory machines
   * in local Capytorio coordinates. When `buildingSqueezeRadius` is provided, defensive
   * `stone_wall`/`gate` tiles still enforce full `radius` + zero inset while regular factory
   * buildings use `buildingSqueezeRadius` so Sausage Dogs can squeeze through the 0.48 m
   * building seams and rounded diagonal corners just like the player. Zero heap allocations.
   */
  public resolveSolidMachinePush(
    lx: number,
    lz: number,
    radius: number,
    out: CirclePushScratch,
    buildingSqueezeRadius?: number
  ): boolean {
    let cx = lx;
    let cz = lz;
    let hitAny = false;
    let lastNx = 0;
    let lastNz = 0;
    const baseGx = Math.round(cx / CAPYTORIO_TILE_SIZE);
    const baseGz = Math.round(cz / CAPYTORIO_TILE_SIZE);
    this.nearbyColMachinesScratch.length = 0;
    const useMemo = this.tileMemoActive;

    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        let m: CapytorioMachine | undefined;
        if (useMemo) {
          const gx = baseGx + dx;
          const gz = baseGz + dz;
          const s = this.tileMemoSlot(gx, gz);
          let f = this.tileMemoFlags[s];
          if ((f & 1) === 0) {
            const found = this.occupancyGridByNum.get(packNumericTileKey(gx, gz)) ?? null;
            this.tileMemoMachine[s] = found;
            f |= 1 | (found && isCapytorioMachineSolid(found.type, found.variantItemId) ? 32 : 0);
            this.tileMemoFlags[s] = f;
          }
          if ((f & 32) === 0) continue;
          m = this.tileMemoMachine[s]!;
        } else {
          m = this.getMachineAt(baseGx + dx, baseGz + dz);
          if (!m || !isCapytorioMachineSolid(m.type, m.variantItemId)) continue;
        }
        let seen = false;
        for (let k = 0; k < this.nearbyColMachinesScratch.length; k++) {
          if (this.nearbyColMachinesScratch[k] === m) {
            seen = true;
            break;
          }
        }
        if (seen) continue;
        this.nearbyColMachinesScratch.push(m);
        const fp = this.getMachineFootprint(m);
        const wallFullTile = m.variantItemId === 'stone_wall' || m.variantItemId === 'gate';
        const effectiveRadius =
          !wallFullTile && buildingSqueezeRadius !== undefined ? buildingSqueezeRadius : radius;
        computeCapytorioMachineWorldAabb(
          0,
          0,
          m.gx,
          m.gz,
          fp.width,
          fp.height,
          this.machineColAabbScratch,
          wallFullTile ? 0 : undefined
        );
        if (
          resolveCircleRoundedAabbPush(
            cx,
            cz,
            effectiveRadius,
            this.machineColAabbScratch.minX,
            this.machineColAabbScratch.minZ,
            this.machineColAabbScratch.maxX,
            this.machineColAabbScratch.maxZ,
            wallFullTile ? 0.06 : CAPYTORIO_BUILDING_CORNER_RADIUS,
            this.solidPushScratch
          )
        ) {
          cx = this.solidPushScratch.x;
          cz = this.solidPushScratch.z;
          lastNx = this.solidPushScratch.nx;
          lastNz = this.solidPushScratch.nz;
          hitAny = true;
        }
      }
    }

    out.x = cx;
    out.z = cz;
    out.hit = hitAny;
    out.nx = lastNx;
    out.nz = lastNz;
    return hitAny;
  }

  /**
   * Resolves strict 3D tapered-capsule non-penetration against all grounded felled trees.
   * Zero heap allocations.
   */
  public resolveFallenTreePush(
    lx: number,
    lz: number,
    radius: number,
    minY: number,
    maxY: number,
    out: CirclePushScratch
  ): boolean {
    let cx = lx;
    let cz = lz;
    let hitAny = false;
    let lastNx = 0;
    let lastNz = 0;
    for (let i = 0; i < this.fallenTrees.length; i++) {
      const ft = this.fallenTrees[i];
      const maxReach = radius + 3.2 * Math.max(1, ft.treeScale) + 0.75;
      if (Math.abs(cx - ft.lx) > maxReach || Math.abs(cz - ft.lz) > maxReach) {
        continue;
      }
      if (
        resolveCircleAgainstFallenTree(
          cx,
          cz,
          radius,
          minY,
          maxY,
          ft,
          this.solidPushScratch
        )
      ) {
        cx = this.solidPushScratch.x;
        cz = this.solidPushScratch.z;
        lastNx = this.solidPushScratch.nx;
        lastNz = this.solidPushScratch.nz;
        hitAny = true;
      }
    }
    out.x = cx;
    out.z = cz;
    out.hit = hitAny;
    out.nx = lastNx;
    out.nz = lastNz;
    return hitAny;
  }

  public resolveKennelPush(
    lx: number,
    lz: number,
    radius: number,
    out: CirclePushScratch
  ): boolean {
    if (
      !this.sausageDogsEnabled ||
      !this.sausageDogSystem ||
      this.sausageDogSystem.getKennels().length === 0
    ) {
      out.x = lx;
      out.z = lz;
      out.hit = false;
      out.nx = 0;
      out.nz = 0;
      return false;
    }
    return this.sausageDogSystem.resolveCircleAgainstKennels(lx, lz, radius, out);
  }

  public resolveSausageDogPush(
    lx: number,
    lz: number,
    radius: number,
    minY: number,
    maxY: number,
    out: CirclePushScratch,
    allowDogYield: boolean = true
  ): boolean {
    if (
      !this.sausageDogsEnabled ||
      !this.sausageDogSystem ||
      this.sausageDogSystem.getActiveDogs().length === 0
    ) {
      out.x = lx;
      out.z = lz;
      out.hit = false;
      out.nx = 0;
      out.nz = 0;
      return false;
    }
    return this.sausageDogSystem.resolveCircleAgainstDogs(
      lx,
      lz,
      radius,
      minY,
      maxY,
      out,
      allowDogYield
    );
  }

  public resolveUfoPush(
    lx: number,
    lz: number,
    radius: number,
    out: CirclePushScratch
  ): boolean {
    if (!this.ufoDockedOnLandingPad) {
      out.x = lx;
      out.z = lz;
      out.hit = false;
      out.nx = 0;
      out.nz = 0;
      return false;
    }
    return resolveCircleCirclePush(lx, lz, radius, 0, 0, UFO_HULL_COLLISION_RADIUS, out);
  }

  public boopSausageDogNear(
    localX: number,
    localZ: number,
    radius: number = 2.8
  ): { booped: boolean; poppedItem: CapytorioItemId | null } {
    if (
      !this.sausageDogsEnabled ||
      !this.sausageDogSystem ||
      this.sausageDogSystem.getActiveDogs().length === 0
    ) {
      return this.noBoopSummary;
    }
    const nearest = this.sausageDogSystem.getNearestDogForBoop(
      localX,
      localZ,
      radius / CAPYTORIO_TILE_SIZE
    );
    if (!nearest) return this.noBoopSummary;
    const res = this.sausageDogSystem.applyOnFootBoopShoo(
      localX,
      localZ,
      nearest.dogId,
      this.dogStepCtx
    );
    if (!res.booped) return this.noBoopSummary;
    return { booped: true, poppedItem: res.poppedItems[0] ?? null };
  }

  public getFallenOrangeCount(): number {
    let count = 0;
    for (let i = 0; i < this.spilledItems.length; i++) {
      if (this.spilledItems[i].item === 'orange') count++;
    }
    return count;
  }

  public getResourceAt(gx: number, gz: number): CapytorioResourceTile | null {
    const base =
      sampleCapytorioBaseResource(gx, gz) ??
      (this.demoOreOverrides.size > 0 ? this.demoOreOverrides.get(tileKey(gx, gz)) : undefined) ??
      null;
    if (!base) return null;
    let remaining: number;
    if (this.oreRemainingOverrides.size > 0) {
      const k = tileKey(gx, gz);
      remaining = this.oreRemainingOverrides.has(k)
        ? this.oreRemainingOverrides.get(k)!
        : Math.round(base.initialAmount * this.configOreRichnessMult);
    } else {
      remaining = Math.round(base.initialAmount * this.configOreRichnessMult);
    }
    if (remaining <= 0) return null;
    return {
      gx,
      gz,
      resource: base.resource,
      richness: remaining,
    };
  }

  public getDemoOreOverridesSnapshot(): Array<{
    gx: number;
    gz: number;
    resource: CapytorioItemId;
    initialAmount: number;
  }> {
    if (this.demoOreOverrides.size === 0) return [];
    const out: Array<{
      gx: number;
      gz: number;
      resource: CapytorioItemId;
      initialAmount: number;
    }> = [];
    for (const [k, v] of this.demoOreOverrides) {
      const comma = k.indexOf(',');
      if (comma <= 0) continue;
      const gx = Number(k.slice(0, comma));
      const gz = Number(k.slice(comma + 1));
      if (!Number.isFinite(gx) || !Number.isFinite(gz)) continue;
      out.push({ gx, gz, resource: v.resource, initialAmount: v.initialAmount });
    }
    return out;
  }

  public searchMap(
    query: string,
    options?: CapytorioMapSearchOptions
  ): CapytorioMapSearchResponse {
    return searchCapytorioMap(this, query, options);
  }

  public refreshMapPin(pin: CapytorioMapSearchPin): CapytorioMapSearchPin {
    return refreshCapytorioMapPin(this, pin);
  }

  public setMapSearchHighlights(highlights: ReadonlyArray<CapytorioMapSearchHighlight>): void {
    this.mapSearchHighlights = highlights.slice(0, 64).map((h) => ({ ...h }));
  }

  private depleteOreAt(gx: number, gz: number, amount: number): CapytorioItemId | null {
    const tile = this.getResourceAt(gx, gz);
    if (!tile) return null;
    if (isFluidResourcePatch(tile.resource)) {
      const base =
        sampleCapytorioBaseResource(gx, gz) ??
        (this.demoOreOverrides.size > 0
          ? this.demoOreOverrides.get(tileKey(gx, gz))
          : undefined);
      const initialRichness = Math.max(
        200,
        Math.round((base?.initialAmount ?? tile.richness) * this.configOreRichnessMult)
      );
      const floorRichness = Math.max(200, Math.round(initialRichness * 0.2));
      const next = Math.max(floorRichness, tile.richness - amount);
      const prevOreRev = this.oreDepletionRevision;
      const prevOverrideSize = this.oreRemainingOverrides.size;
      this.oreRemainingOverrides.set(tileKey(gx, gz), next);
      this.oreDepletionRevision++;
      this.trackedOreDepletionRev++;
      if (this.tileHeightCacheOreRev === prevOreRev) {
        this.tileHeightCacheOreRev = this.oreDepletionRevision;
      }
      if (this.tileHeightCacheOreOverrideSize === prevOverrideSize) {
        this.tileHeightCacheOreOverrideSize = this.oreRemainingOverrides.size;
      }
      return tile.resource;
    }
    const prevState = this.getOreTileDepletionStateInto(gx, gz, this.oreDepletionStateScratch);
    const occ = this.getMachineAt(gx, gz);
    const underDrillCore = occ !== undefined && occ.type === 'drill';
    const prevHeightBucket = prevState.hasSolidOre
      ? Math.round(
          computeCapytorioOreHeightDeltaY(
            prevState.initialAmount,
            prevState.remainingAmount,
            underDrillCore
          ) * 25
        )
      : 0;
    const next = Math.max(0, tile.richness - amount);
    const prevOreRev = this.oreDepletionRevision;
    const prevOverrideSize = this.oreRemainingOverrides.size;
    this.oreRemainingOverrides.set(tileKey(gx, gz), next);
    this.oreDepletionRevision++;
    this.trackedOreDepletionRev++;
    if (this.tileHeightCacheOreRev === prevOreRev) {
      this.tileHeightCacheOreRev = this.oreDepletionRevision;
    }
    if (this.tileHeightCacheOreOverrideSize === prevOverrideSize) {
      this.tileHeightCacheOreOverrideSize = this.oreRemainingOverrides.size;
    }
    this.tileHeightCache.delete(packNumericTileKey(gx, gz));
    const nextHeightBucket = prevState.hasSolidOre
      ? Math.round(
          computeCapytorioOreHeightDeltaY(prevState.initialAmount, next, underDrillCore) * 25
        )
      : 0;
    if (nextHeightBucket !== prevHeightBucket || next <= 0) {
      this.terrainHeightRevision++;
    }
    if (next <= 0) {
      this.topologyRevision++;
    }
    return tile.resource;
  }

  /**
   * Factorio 2.1.26 Pumpjack yield scaling & 20% minimum floor:
   * - Normal 100% oil spot = 5,000 scaled richness (300,000 raw Factorio units / 60) -> 10 crude oil/s.
   * - Richness depletes gradually as oil is pumped, clamping cleanly at the 20% floor (2/s minimum).
   */
  public sampleAndDepleteOilForPumpjack(
    gx: number,
    gz: number,
    baseExtractedOil: number
  ): number {
    const oilTile = this.findFirstOreInFootprint(gx, gz, 3, 3, 'oil');
    if (!oilTile) return 0.2;
    const base =
      sampleCapytorioBaseResource(oilTile.gx, oilTile.gz) ??
      (this.demoOreOverrides.size > 0
        ? this.demoOreOverrides.get(tileKey(oilTile.gx, oilTile.gz))
        : undefined);
    const initialRichness = Math.max(
      1000,
      Math.round((base?.initialAmount ?? oilTile.richness) * this.configOreRichnessMult)
    );
    const floorRichness = Math.max(1000, Math.round(initialRichness * 0.2));
    const currentRichness = Math.max(floorRichness, oilTile.richness);
    const yieldMult = Math.max(0.2, currentRichness / 5000);
    const depleteDelta = baseExtractedOil * yieldMult * 0.2;
    if (depleteDelta > 0 && currentRichness > floorRichness) {
      const nextRichness = Math.max(floorRichness, currentRichness - depleteDelta);
      const prevOreRev = this.oreDepletionRevision;
      const prevOverrideSize = this.oreRemainingOverrides.size;
      this.oreRemainingOverrides.set(tileKey(oilTile.gx, oilTile.gz), nextRichness);
      this.oreDepletionRevision++;
      this.trackedOreDepletionRev++;
      if (this.tileHeightCacheOreRev === prevOreRev) {
        this.tileHeightCacheOreRev = this.oreDepletionRevision;
      }
      if (this.tileHeightCacheOreOverrideSize === prevOverrideSize) {
        this.tileHeightCacheOreOverrideSize = this.oreRemainingOverrides.size;
      }
    }
    return yieldMult;
  }

  public getPocketItemCount(id: CapytorioItemId): number {
    return this.pocketItems[id] ?? 0;
  }

  public addPocketItem(id: CapytorioItemId, count: number): void {
    if (count <= 0) return;
    this.pocketItems[id] = (this.pocketItems[id] ?? 0) + count;
  }

  public copyPocketItemsFrom(source: CapytorioFactoryEngine): void {
    if (source === this) return;
    this.replacePocketItems(source.pocketItems);
  }

  public exportPocketItemsSnapshot(): Partial<Record<CapytorioItemId, number>> {
    return { ...this.pocketItems };
  }

  public replacePocketItems(items: Partial<Record<CapytorioItemId, number>>): void {
    for (const k of Object.keys(this.pocketItems) as CapytorioItemId[]) {
      delete this.pocketItems[k];
    }
    for (const [itemId, qty] of Object.entries(items) as Array<[CapytorioItemId, number]>) {
      if (typeof qty === 'number' && Number.isFinite(qty) && qty > 0) {
        this.pocketItems[itemId] = Math.floor(qty);
      }
    }
  }

  public getCompletedMilestones(): ReadonlySet<string> {
    return this.completedMilestones;
  }

  public addCompletedMilestones(milestones: Iterable<string>): void {
    for (const ms of milestones) {
      if (typeof ms === 'string' && ms.length > 0) {
        this.completedMilestones.add(ms);
      }
    }
  }

  private cloneSavedBlueprintDeep(bp: CapytorioSavedBlueprint): CapytorioSavedBlueprint {
    if (typeof structuredClone === 'function') {
      try {
        return structuredClone(bp);
      } catch {
        // Fall through to JSON clone fallback
      }
    }
    return JSON.parse(JSON.stringify(bp)) as CapytorioSavedBlueprint;
  }

  private cloneHeroWeaponLoadout(
    src: CapytorioHeroWeaponLoadoutState
  ): CapytorioHeroWeaponLoadoutState {
    const activeSlotIndex: 0 | 1 | 2 =
      src.activeSlotIndex === 1 || src.activeSlotIndex === 2 ? src.activeSlotIndex : 0;
    return {
      activeSlotIndex,
      slots: [
        { weaponId: src.slots[0]?.weaponId ?? null, ammoId: src.slots[0]?.ammoId ?? null },
        { weaponId: src.slots[1]?.weaponId ?? null, ammoId: src.slots[1]?.ammoId ?? null },
        { weaponId: src.slots[2]?.weaponId ?? null, ammoId: src.slots[2]?.ammoId ?? null },
      ],
    };
  }

  public getActiveTechId(): CapytorioTechId | null {
    return this.activeTechId;
  }

  public getActiveTechProgress(): number {
    if (!this.activeTechId) return 0;
    const activeTech = TECH_BY_ID.get(this.activeTechId);
    if (!activeTech) return 0;
    if (activeTech.researchTrigger) {
      const req = Math.max(1, activeTech.researchTrigger.count ?? 1);
      const cur = Math.min(req, this.triggerProgress[activeTech.id] ?? 0);
      return cur / req;
    }
    let totalReq = 0;
    let totalDeliv = 0;
    const effectiveCost = this.getEffectiveTechCost(activeTech.id);
    for (const [k, req] of Object.entries(effectiveCost) as Array<[CapytorioItemId, number]>) {
      totalReq += req;
      totalDeliv += Math.min(req, this.techDelivered[k] ?? 0);
    }
    return totalReq > 0 ? totalDeliv / totalReq : 0;
  }

  public exportSharedPlayerStateSnapshot(): {
    activeTechId: CapytorioTechId | null;
    techDelivered: Partial<Record<CapytorioItemId, number>>;
    researchProductivityLevel?: number;
    repeatableTechLevels?: Record<string, number>;
    researchQueue?: CapytorioTechId[];
    completedMilestones: string[];
    blueprintLibrary: CapytorioSavedBlueprint[];
    recentTools: string[];
    equipmentGrid: PersonalEquipmentGridState;
    heroWeaponLoadout: CapytorioHeroWeaponLoadoutState;
  } {
    const techDelivered: Partial<Record<CapytorioItemId, number>> = {};
    for (const [k, v] of Object.entries(this.techDelivered) as Array<[CapytorioItemId, number]>) {
      if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
        techDelivered[k] = Math.round(v);
      }
    }
    return {
      activeTechId: this.activeTechId,
      techDelivered,
      researchProductivityLevel: this.researchProductivityLevel,
      repeatableTechLevels: { ...this.repeatableTechLevels },
      researchQueue: [...this.researchQueue],
      completedMilestones: Array.from(this.completedMilestones),
      blueprintLibrary: this.blueprintLibrary.map((bp) => this.cloneSavedBlueprintDeep(bp)),
      recentTools: [...this.recentTools],
      equipmentGrid: {
        armorId: this.equipmentGrid.armorId,
        modules: this.equipmentGrid.modules.map((mod) => ({ ...mod })),
        storedEnergyMj: this.equipmentGrid.storedEnergyMj,
        ...(typeof this.equipmentGrid.shieldHp === 'number' &&
        Number.isFinite(this.equipmentGrid.shieldHp)
          ? { shieldHp: this.equipmentGrid.shieldHp }
          : {}),
      },
      heroWeaponLoadout: this.cloneHeroWeaponLoadout(this.heroWeaponLoadout),
    };
  }

  public applySharedPlayerStateSnapshot(snapshot: {
    activeTechId: CapytorioTechId | null;
    techDelivered: Partial<Record<CapytorioItemId, number>>;
    researchProductivityLevel?: number;
    repeatableTechLevels?: Record<string, number>;
    researchQueue?: CapytorioTechId[];
    completedMilestones: Iterable<string>;
    blueprintLibrary: CapytorioSavedBlueprint[];
    recentTools: string[];
    equipmentGrid: PersonalEquipmentGridState;
    heroWeaponLoadout?: CapytorioHeroWeaponLoadoutState;
  }): void {
    this.addCompletedMilestones(snapshot.completedMilestones);
    if (snapshot.repeatableTechLevels) {
      for (const [techId, level] of Object.entries(snapshot.repeatableTechLevels)) {
        if (typeof level === 'number' && Number.isFinite(level) && level > 0 && TECH_BY_ID.has(techId)) {
          this.repeatableTechLevels[techId] = Math.max(
            this.repeatableTechLevels[techId] ?? 0,
            Math.floor(level)
          );
        }
      }
    }
    if (
      typeof snapshot.researchProductivityLevel === 'number' &&
      Number.isFinite(snapshot.researchProductivityLevel)
    ) {
      this.researchProductivityLevel = Math.max(
        this.researchProductivityLevel,
        Math.floor(snapshot.researchProductivityLevel)
      );
      if (this.researchProductivityLevel > 0) {
        this.repeatableTechLevels.research_productivity = Math.max(
          this.repeatableTechLevels.research_productivity ?? 0,
          this.researchProductivityLevel
        );
      }
    }
    if (Array.isArray(snapshot.researchQueue)) {
      this.researchQueue.length = 0;
      for (let i = 0; i < snapshot.researchQueue.length && this.researchQueue.length < MAX_RESEARCH_QUEUE_SLOTS; i++) {
        const id = snapshot.researchQueue[i];
        const tSpec = TECH_BY_ID.get(id);
        if (
          tSpec &&
          !this.researchQueue.includes(id) &&
          !isTechMaxedOut(tSpec, this.unlockedTechs, this.repeatableTechLevels)
        ) {
          this.researchQueue.push(id);
        }
      }
    }
    this.refreshTechModifiers();
    if (snapshot.activeTechId && TECH_BY_ID.has(snapshot.activeTechId)) {
      const tech = TECH_BY_ID.get(snapshot.activeTechId)!;
      this.activeTechId = !isTechMaxedOut(tech, this.unlockedTechs, this.repeatableTechLevels)
        ? snapshot.activeTechId
        : this.advanceResearchQueueOrFallback();
    } else if (snapshot.activeTechId === null) {
      this.activeTechId = null;
    }
    const nextDelivered: Partial<Record<CapytorioItemId, number>> = {};
    for (const [k, v] of Object.entries(snapshot.techDelivered) as Array<[CapytorioItemId, number]>) {
      if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
        nextDelivered[k] = Math.round(v);
      }
    }
    this.techDelivered = nextDelivered;
    this.blueprintLibrary = snapshot.blueprintLibrary.map((bp) => this.cloneSavedBlueprintDeep(bp));
    if (snapshot.recentTools.length > 0) {
      this.recentTools = [...snapshot.recentTools];
    }
    this.equipmentGrid.armorId = snapshot.equipmentGrid.armorId;
    this.equipmentGrid.modules = snapshot.equipmentGrid.modules.map((mod) => ({ ...mod }));
    this.equipmentGrid.storedEnergyMj = snapshot.equipmentGrid.storedEnergyMj;
    if (
      typeof snapshot.equipmentGrid.shieldHp === 'number' &&
      Number.isFinite(snapshot.equipmentGrid.shieldHp)
    ) {
      this.equipmentGrid.shieldHp = Math.max(0, snapshot.equipmentGrid.shieldHp);
    } else {
      delete this.equipmentGrid.shieldHp;
    }
    stepPersonalEquipmentGrid(this.equipmentGrid, 0, this.solarOutput01, this.equipmentEffects);
    if (snapshot.heroWeaponLoadout) {
      const cloned = this.cloneHeroWeaponLoadout(snapshot.heroWeaponLoadout);
      this.heroWeaponLoadout.activeSlotIndex = cloned.activeSlotIndex;
      this.heroWeaponLoadout.slots[0] = cloned.slots[0];
      this.heroWeaponLoadout.slots[1] = cloned.slots[1];
      this.heroWeaponLoadout.slots[2] = cloned.slots[2];
    }
  }

  public copySharedPlayerStateFrom(source: CapytorioFactoryEngine): void {
    if (source === this) return;
    this.applySharedPlayerStateSnapshot(source.exportSharedPlayerStateSnapshot());
  }

  public dispose(): void {
    this.sausageDogSystem?.dispose?.();
  }

  public consumePocketItem(id: CapytorioItemId, count: number): boolean {
    const cur = this.pocketItems[id] ?? 0;
    if (cur < count) return false;
    const next = cur - count;
    if (next <= 0) delete this.pocketItems[id];
    else this.pocketItems[id] = next;
    return true;
  }

  public getPlaceableToolCount(toolId: string): number {
    const resolved = resolveCapytorioPlaceableSpec(toolId);
    if (!resolved) return this.getPocketItemCount(toolId);
    return this.getPocketItemCount(resolved.id);
  }

  public isRecipeUnlocked(recipeId: CapytorioRecipeId): boolean {
    const rec = RECIPE_BY_ID.get(recipeId);
    if (!rec) return false;
    if (this.freeBuildMode) return true;
    if (rec.unlockedByDefault) return true;
    return rec.requiredTechId ? this.unlockedTechs.has(rec.requiredTechId) : true;
  }

  public grantFreePocketItem(itemId: CapytorioItemId, count: number = 10): boolean {
    if (!this.freeBuildMode || !itemId || isCapytorioFluidId(itemId)) return false;
    const safeCount = Math.max(1, Math.min(500, Math.round(count)));
    this.addPocketItem(itemId, safeCount);
    if (CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE[itemId]) {
      this.recordRecentTool(itemId);
    }
    return true;
  }

  public isTechAvailable(techId: CapytorioTechId): boolean {
    const tech = TECH_BY_ID.get(techId);
    if (!tech) return false;
    if (tech.repeatable) {
      if (typeof tech.maxLevel === 'number' && (this.repeatableTechLevels[techId] ?? 0) >= tech.maxLevel) {
        return false;
      }
    } else if (this.unlockedTechs.has(techId)) {
      return false;
    }
    for (let i = 0; i < tech.prerequisites.length; i++) {
      if (!this.unlockedTechs.has(tech.prerequisites[i])) return false;
    }
    return true;
  }

  public selectActiveTech(techId: CapytorioTechId): boolean {
    if (!this.isTechAvailable(techId)) return false;
    if (this.activeTechId !== techId) {
      this.activeTechId = techId;
      this.techDelivered = {};
    }
    const qIdx = this.researchQueue.indexOf(techId);
    if (qIdx >= 0) {
      this.researchQueue.splice(qIdx, 1);
    }
    return true;
  }

  /** Recomputes all 25 Factorio 2.1.26 modifier families in-place (zero allocations) and syncs follower cap. */
  public refreshTechModifiers(): void {
    recomputeTechModifiers(this.unlockedTechs, this.repeatableTechLevels, this.techModifiers);
    const pool = this.sausageDogSystem?.getCombatPool?.();
    if (pool) {
      pool.setFollowerRobotCap(this.techModifiers.followerRobotCap);
    }
    const repResearch = this.repeatableTechLevels.research_productivity ?? 0;
    if (repResearch > this.researchProductivityLevel) {
      this.researchProductivityLevel = repResearch;
    }
  }

  /**
   * Enqueues `techId` into Factorio 2.0's 7-slot Research Queue, automatically queueing any
   * unmet science-pack ancestor prerequisites in topological order first.
   */
  public enqueueResearch(
    techId: CapytorioTechId
  ): { ok: boolean; queue: CapytorioTechId[]; reason?: string } {
    const spec = TECH_BY_ID.get(techId);
    if (!spec) return { ok: false, queue: [...this.researchQueue], reason: 'Unknown technology' };
    if (spec.researchTrigger) {
      return {
        ok: false,
        queue: [...this.researchQueue],
        reason: 'Trigger technologies unlock automatically via gameplay action',
      };
    }
    if (
      spec.repeatable &&
      typeof spec.maxLevel === 'number' &&
      (this.repeatableTechLevels[techId] ?? 0) >= spec.maxLevel
    ) {
      return { ok: false, queue: [...this.researchQueue], reason: 'Maximum level already reached' };
    }
    if (!spec.repeatable && this.unlockedTechs.has(techId)) {
      return { ok: false, queue: [...this.researchQueue], reason: 'Already researched' };
    }
    if (this.activeTechId === techId || this.researchQueue.includes(techId)) {
      return { ok: true, queue: [...this.researchQueue] };
    }

    // Collect unmet ancestors in topological order (parents before children)
    const toAdd: CapytorioTechId[] = [];
    const visited = new Set<CapytorioTechId>();
    const visit = (id: CapytorioTechId): boolean => {
      if (visited.has(id)) return true;
      visited.add(id);
      const t = TECH_BY_ID.get(id);
      if (!t) return false;
      if (id !== techId && this.unlockedTechs.has(id)) return true;
      if (!t.repeatable && this.unlockedTechs.has(id)) return true;
      if (t.researchTrigger) return false; // Cannot queue past an unmet gameplay trigger
      for (let i = 0; i < t.prerequisites.length; i++) {
        if (!visit(t.prerequisites[i])) return false;
      }
      if (id !== this.activeTechId && !this.researchQueue.includes(id)) {
        toAdd.push(id);
      }
      return true;
    };

    if (!visit(techId)) {
      return {
        ok: false,
        queue: [...this.researchQueue],
        reason: 'Complete prerequisite trigger technology first',
      };
    }

    if (this.researchQueue.length + toAdd.length > MAX_RESEARCH_QUEUE_SLOTS) {
      return {
        ok: false,
        queue: [...this.researchQueue],
        reason: `Research queue full (max ${MAX_RESEARCH_QUEUE_SLOTS} slots)`,
      };
    }

    for (let i = 0; i < toAdd.length; i++) {
      this.researchQueue.push(toAdd[i]);
    }

    // If no active tech is set, immediately promote queue head if available
    if (!this.activeTechId && this.researchQueue.length > 0 && this.isTechAvailable(this.researchQueue[0])) {
      this.activeTechId = this.researchQueue.shift()!;
      this.techDelivered = {};
    }
    return { ok: true, queue: [...this.researchQueue] };
  }

  public removeFromResearchQueue(techId: CapytorioTechId): boolean {
    const idx = this.researchQueue.indexOf(techId);
    if (idx < 0) return false;
    this.researchQueue.splice(idx, 1);
    // Also remove any later queued tech that depended on the removed tech
    let changed = true;
    while (changed) {
      changed = false;
      for (let i = this.researchQueue.length - 1; i >= 0; i--) {
        const t = TECH_BY_ID.get(this.researchQueue[i]);
        if (!t) continue;
        const missingDep = t.prerequisites.some(
          (p) => !this.unlockedTechs.has(p) && p !== this.activeTechId && !this.researchQueue.includes(p)
        );
        if (missingDep) {
          this.researchQueue.splice(i, 1);
          changed = true;
        }
      }
    }
    return true;
  }

  private advanceResearchQueueOrFallback(): CapytorioTechId | null {
    while (this.researchQueue.length > 0) {
      const next = this.researchQueue.shift()!;
      if (this.isTechAvailable(next)) {
        return next;
      }
    }
    return this.findNextLabResearchableTechId();
  }

  /**
   * Zero-allocation scalar multiplier for repeatable technology costs (used directly in `step()`
   * and `checkAndCompleteActiveTech()` so researching repeatable techs never allocates per frame).
   */
  public getEffectiveTechCostMultiplier(tech: CapytorioTechSpec): number {
    if (!tech.repeatable) return 1;
    const completed = this.repeatableTechLevels[tech.id] ?? 0;
    return completed > 0 ? evaluateRepeatableTechCostMultiplier(tech, completed) : 1;
  }

  /** Returns scaled science pack requirements for `techId` (for UI/tests/pocket feed; never call inside `step()`). */
  public getEffectiveTechCost(techId: CapytorioTechId): Partial<Record<CapytorioItemId, number>> {
    const tech = TECH_BY_ID.get(techId);
    if (!tech) return {};
    const mult = this.getEffectiveTechCostMultiplier(tech);
    if (mult <= 1) return tech.cost;
    const scaled: Partial<Record<CapytorioItemId, number>> = {};
    for (const itemId in tech.cost) {
      if (!Object.prototype.hasOwnProperty.call(tech.cost, itemId)) continue;
      const base = tech.cost[itemId as CapytorioItemId] ?? 0;
      if (base > 0) {
        scaled[itemId as CapytorioItemId] = Math.max(1, Math.round(base * mult));
      }
    }
    return scaled;
  }

  /**
   * Sums all data-driven `modifiers` of `modifierType` across unlocked technologies
   * (zero hardcoded technology ID checks).
   */
  public sumUnlockedTechModifier(modifierType: string): number {
    let sum = 0;
    for (const techId of this.unlockedTechs) {
      const tech = TECH_BY_ID.get(techId);
      const mods = tech?.modifiers;
      if (!mods) continue;
      const stacks = tech.repeatable
        ? Math.max(1, Math.floor(this.repeatableTechLevels[techId] ?? 1))
        : 1;
      for (let i = 0; i < mods.length; i++) {
        if (mods[i].type === modifierType) {
          sum += mods[i].modifier * stacks;
        }
      }
    }
    return sum;
  }

  /**
   * Computes multiplicative factor from all unlocked `modifierType` technology effects.
   */
  private multiplyUnlockedTechModifier(modifierType: string): number {
    let mult = 1.0;
    for (const techId of this.unlockedTechs) {
      const mods = TECH_BY_ID.get(techId)?.modifiers;
      if (!mods) continue;
      for (let i = 0; i < mods.length; i++) {
        if (mods[i].type === modifierType) {
          mult *= 1 + mods[i].modifier;
        }
      }
    }
    return mult;
  }

  public getCraftSpeedMultiplier(): number {
    return this.configCraftSpeedMult * this.multiplyUnlockedTechModifier('crafting-speed-modifier');
  }

  public getBeltSpeedTilesPerSec(): number {
    return 1.65 * this.configBeltSpeedMult * this.multiplyUnlockedTechModifier('belt-speed-modifier');
  }

  public getInserterStackSize(isBulkOrStack = false): number {
    if (isBulkOrStack) {
      return Math.max(2, Math.min(12, Math.round(1 + this.techModifiers.bulkInserterBonus)));
    }
    return Math.max(1, Math.round(1 + this.techModifiers.inserterStackBonus));
  }

  public getBeltStackHeight(): 1 | 2 | 4 {
    if (this.freeBuildMode) return 4;
    return getUnlockedBeltStackHeight(this.techModifiers);
  }

  public getRecipeProductivityBonus(recipeId: string): number {
    return Math.min(
      MAX_RECIPE_PRODUCTIVITY_BONUS,
      this.techModifiers.recipeProductivityBonus.get(recipeId) ?? 0
    );
  }

  public getProductivityBonusFraction(): number {
    const techProd = this.sumUnlockedTechModifier('productivity-bonus');
    return techProd + this.rocketLaunches * 0.15;
  }

  public getMiningProductivityBonusFraction(): number {
    return this.getProductivityBonusFraction() + this.techModifiers.miningProductivityBonus;
  }

  public getLabSpeedMultiplier(): number {
    return this.techModifiers.labSpeedMult;
  }

  public getLabProductivityBonusFraction(): number {
    return Math.max(
      this.techModifiers.labProductivityBonus,
      0.1 * this.researchProductivityLevel
    );
  }

  public getManualMiningSpeedMultiplier(): number {
    return this.techModifiers.manualMiningSpeedMult;
  }

  public getToolbeltBonusSlots(): number {
    return this.techModifiers.toolbeltBonusSlots + (this.equipmentEffects.toolbeltBonusSlots ?? 0);
  }

  public getWorkerRobotSpeedMultiplier(): number {
    return this.techModifiers.workerRobotSpeedMult;
  }

  public getWorkerRobotStorageBonus(): number {
    return this.techModifiers.workerRobotStorageBonus;
  }

  public getTrainBrakingForceMultiplier(): number {
    return this.techModifiers.trainBrakingForceMult;
  }

  public getArtilleryRangeMultiplier(): number {
    return this.techModifiers.artilleryRangeMult;
  }

  public getWeaponDamageMultiplier(ammoCategory: string, turretId?: string): number {
    const catKey = ammoCategory.indexOf('-') >= 0 ? ammoCategory.replace(/-/g, '_') : ammoCategory;
    const ammoMult = this.techModifiers.ammoDamageMultByCategory.get(catKey) ?? 1;
    let turretMult = 1;
    if (turretId) {
      const tidKey = turretId.indexOf('-') >= 0 ? turretId.replace(/-/g, '_') : turretId;
      turretMult = this.techModifiers.turretAttackMultById.get(tidKey) ?? 1;
    }
    return ammoMult * turretMult;
  }

  public getWeaponSpeedMultiplier(ammoCategory: string): number {
    const catKey = ammoCategory.indexOf('-') >= 0 ? ammoCategory.replace(/-/g, '_') : ammoCategory;
    return this.techModifiers.gunSpeedMultByCategory.get(catKey) ?? 1;
  }

  public getGeneratorPowerBonusMultiplier(): number {
    return this.multiplyUnlockedTechModifier('generator-power-modifier');
  }

  public canAffordPocketRecipe(recipeId: CapytorioRecipeId): boolean {
    const rec = RECIPE_BY_ID.get(recipeId);
    if (!rec) return false;
    if (this.freeBuildMode) return true;
    if (!rec.pocketCraftable || !this.isRecipeUnlocked(recipeId)) return false;
    for (let i = 0; i < rec.ingredients.length; i++) {
      const ing = rec.ingredients[i];
      if (this.getPocketItemCount(ing.item) < ing.count) return false;
    }
    return true;
  }

  public pocketCraftRecipe(recipeId: CapytorioRecipeId, batches: number = 1): boolean {
    const rec = RECIPE_BY_ID.get(recipeId);
    if (!rec || batches < 1) return false;
    if (this.freeBuildMode) {
      const safeBatches = Math.max(1, Math.min(50, Math.floor(batches)));
      const totalOut = Math.max(1, rec.resultCount) * safeBatches;
      this.addPocketItem(rec.result, totalOut);
      this.totalProduced += totalOut;
      this.statsHistory.recordItemProduced(rec.result, totalOut);
      this.emitTriggerEvent({ type: 'craft-item', targetId: rec.result, count: totalOut }, this.activeStepCallbacks);
      if (CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE[rec.result]) {
        this.recordRecentTool(rec.result);
      }
      return true;
    }
    let craftedAny = false;
    let totalCrafted = 0;
    for (let b = 0; b < batches; b++) {
      if (!this.canAffordPocketRecipe(recipeId)) break;
      for (let i = 0; i < rec.ingredients.length; i++) {
        this.consumePocketItem(rec.ingredients[i].item, rec.ingredients[i].count);
        this.statsHistory.recordItemConsumed(rec.ingredients[i].item, rec.ingredients[i].count);
      }
      this.addPocketItem(rec.result, rec.resultCount);
      this.totalProduced += rec.resultCount;
      this.statsHistory.recordItemProduced(rec.result, rec.resultCount);
      this.score += 5 * rec.resultCount;
      totalCrafted += rec.resultCount;
      craftedAny = true;
    }
    if (totalCrafted > 0) {
      this.emitTriggerEvent({ type: 'craft-item', targetId: rec.result, count: totalCrafted }, this.activeStepCallbacks);
    }
    if (craftedAny && CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE[rec.result]) {
      this.recordRecentTool(rec.result);
    }
    return craftedAny;
  }

  public toggleAltMode(): boolean {
    this.altModeEnabled = !this.altModeEnabled;
    return this.altModeEnabled;
  }

  public setAltModeEnabled(enabled: boolean): void {
    this.altModeEnabled = enabled;
  }

  public getMaxAffordableCraftBatches(
    recipeId: CapytorioRecipeId,
    cap: number = 25
  ): number {
    return getMaxAffordableCraftBatchesInHost(this.craftingQueueHost, recipeId, cap);
  }

  public enqueuePocketCraft(
    recipeId: CapytorioRecipeId,
    batches: number = 1
  ): { ok: boolean; queuedBatches: number; queuedIntermediates: number } {
    return enqueuePocketCraftInHost(this.craftingQueueHost, recipeId, batches);
  }

  public cancelCraftQueueItem(uid: number): { ok: boolean; cancelledCount: number } {
    return cancelCraftQueueItemInHost(this.craftingQueueHost, uid);
  }

  private stepCraftingQueue(dt: number, callbacks?: CapytorioStepCallbacks): void {
    stepCraftingQueueInHost(this.craftingQueueHost, dt, callbacks);
  }

  public hasSwampForageSpotAt(gx: number, gz: number): boolean {
    if (this.surfaceId !== 'swamp_world') return false;
    if (isCapytorioWaterTerrain(sampleCapytorioTerrain(gx, gz))) return false;
    if (this.getResourceAt(gx, gz)) return false;
    const key = tileKey(gx, gz);
    if (this.foragedTiles.has(key)) return false;
    // Guaranteed starter marsh stromatolite / egg-raft spot at (12, 12) for survival progression
    if (gx === 12 && gz === 12) return true;
    const h = Math.imul((gx * 374761393) ^ (gz * 668265263), 1274126177) >>> 0;
    return h % 5 === 0;
  }

  public getHandMineBlockReasonAt(gx: number, gz: number): string | null {
    const tile = this.getResourceAt(gx, gz);
    if (tile && !canHeroHandMineResource(tile.resource)) {
      return getHandMineBlockReason(tile.resource);
    }
    return null;
  }

  public handMineAt(
    gx: number,
    gz: number,
    yieldCount: number = 2,
    pushFromLocalX?: number,
    pushFromLocalZ?: number
  ): CapytorioItemId | null {
    const tile = this.getResourceAt(gx, gz);
    if (tile) {
      if (!canHeroHandMineResource(tile.resource)) {
        return null;
      }
      const res = this.depleteOreAt(gx, gz, yieldCount);
      if (res) {
        this.addPocketItem(res, yieldCount);
        this.score += 2 * yieldCount;
        this.emitTriggerEvent({ type: 'mine-entity', targetId: res, count: yieldCount }, this.activeStepCallbacks);
        return res;
      }
    }
    if (this.harvestTreeAt(gx, gz, pushFromLocalX, pushFromLocalZ)) {
      if (this.surfaceId === 'swamp_world') {
        const h = Math.imul((gx * 374761393) ^ (gz * 668265263), 1274126177) >>> 0;
        const fruitId: CapytorioItemId = (h & 1) === 0 ? 'yuzu_melon' : 'lotus_nut';
        this.emitTriggerEvent({ type: 'mine-entity', targetId: fruitId, count: 6 }, this.activeStepCallbacks);
        return fruitId;
      }
      this.emitTriggerEvent({ type: 'mine-entity', targetId: 'wood', count: 1 }, this.activeStepCallbacks);
      return 'wood';
    }
    if (this.hasSwampForageSpotAt(gx, gz)) {
      // Wild Swamp World marsh stromatolite / egg-raft foraging yields starter organic materials & Swamp pup once per spot
      const key = tileKey(gx, gz);
      this.foragedTiles.add(key);
      const h = Math.imul((gx * 374761393) ^ (gz * 668265263), 1274126177) >>> 0;
      const isYumako = (h & 1) === 0;
      this.addPocketItem('swamp_pup', 1);
      this.addPocketItem('spoilage', 4);
      this.addPocketItem('stone', 2);
      this.addPocketItem(isYumako ? 'yuzu_melon' : 'lotus_nut', 4);
      this.addPocketItem(isYumako ? 'yuzu_melon_seed' : 'lotus_nut_seed', 1);
      this.score += 6;
      this.topologyRevision++;
      this.emitTriggerEvent({ type: 'mine-entity', targetId: 'swamp_pup', count: 1 }, this.activeStepCallbacks);
      return 'swamp_pup';
    }
    return null;
  }

  public placeMachine(
    toolOrType: string,
    gx: number,
    gz: number,
    dir: CapytorioDirection = this.selectedDir,
    recipeId?: CapytorioRecipeId,
    flipped?: boolean,
    quality?: CapytorioQualityId,
    turretDir8?: CapytorioDir8
  ): { ok: boolean; reason?: string; missingStock?: boolean; machine?: CapytorioMachine } {
    // Intercept Space platform foundation tile placement on space_platform_* surfaces
    if (toolOrType === 'space_platform_foundation') {
      if (!this.surfaceId.startsWith('space_platform') || !this.spacePlatformEngine) {
        return {
          ok: false,
          reason: 'Space platform foundation can only be placed on a Space platform',
        };
      }
      if (!this.freeBuildMode && this.getPocketItemCount('space_platform_foundation') < 1) {
        return { ok: false, reason: 'Need 1 Space platform foundation' };
      }
      const placedTile = this.spacePlatformEngine.placeFoundationTile(this.surfaceId, gx, gz);
      if (!placedTile) {
        return {
          ok: false,
          reason: 'Space platform foundation must be orthogonally adjacent to existing foundation',
        };
      }
      if (!this.freeBuildMode) {
        this.consumePocketItem('space_platform_foundation', 1);
      }
      this.topologyRevision++;
      this.clearInspection();
      this.emitTriggerEvent(
        { type: 'build-entity', targetId: 'space_platform_foundation', count: 1 },
        this.activeStepCallbacks
      );
      return { ok: true };
    }

    // Intercept all 12 paintable surface tiles (`landfill`, `stone_brick`, `concrete`, `hazard_concrete`,
    // `refined_concrete`, `refined_hazard_concrete`, `ice_platform`, `foundation`, Swamp World soils)
    if (isCapytorioTileOverlayItem(toolOrType)) {
      const tileRes = this.placeTileOverlay(toolOrType, gx, gz);
      if (tileRes.ok) {
        this.clearInspection();
      }
      return tileRes;
    }

    // Intercept thrown `cliff_explosives` terraforming charges directly on cliff tiles
    if (toolOrType === 'cliff_explosives' || toolOrType === 'cliff-explosives') {
      const blast = this.throwCliffExplosivesAt(gx, gz);
      if (blast.ok) {
        this.clearInspection();
      }
      return blast.ok ? { ok: true } : { ok: false, reason: blast.reason };
    }

    const resolved = resolveCapytorioPlaceableSpec(toolOrType);
    if (!resolved) {
      return { ok: false, reason: `Unknown building: ${toolOrType}` };
    }
    const baseType = resolved.baseType;
    const variantItemId = resolved.id;

    // Enforce zero-gravity / vacuum Space Platform build rules
    if (this.surfaceId.startsWith('space_platform')) {
      const check = this.spacePlatformEngine?.canBuildVariantOnSpacePlatform(variantItemId);
      if (check && !check.ok) {
        return { ok: false, reason: check.reason };
      }
    }

    // Factorio 2.0 Biolab surface condition: Capys World only (bypassed in Free Build Mode)
    if (variantItemId === 'biolab' && this.surfaceId !== 'capys_world' && !this.freeBuildMode) {
      return { ok: false, reason: 'Biolab can only be placed on Capys World' };
    }

    // Enforce max 1 Cargo landing pad per planetary surface (and never on Space platforms)
    if (variantItemId === 'cargo_landing_pad') {
      if (this.surfaceId.startsWith('space_platform')) {
        return { ok: false, reason: 'Cargo landing pad cannot be built on a Space platform' };
      }
      for (const existing of this.machines.values()) {
        if (existing.variantItemId === 'cargo_landing_pad') {
          return { ok: false, reason: 'Only one Cargo landing pad is allowed per planetary surface' };
        }
      }
    }

    // Intercept Milestone 2 Rail Structures, Rolling Stock, and Drivable Vehicles when subsystems are attached
    if (
      (this.railNetwork !== null &&
        (isCapytorioRailStructureVariant(variantItemId) ||
          isCapytorioRollingStockVariant(variantItemId))) ||
      (this.vehicleSystem !== null && isCapytorioVehicleVariant(variantItemId))
    ) {
      const rvRes = this.placeRailOrVehicleVariant(variantItemId, gx, gz, dir, quality);
      if (rvRes.ok) {
        this.clearInspection();
      }
      return rvRes;
    }
    const resolvedFlipped =
      canCapytorioToolFlip(variantItemId)
        ? flipped !== undefined
          ? Boolean(flipped)
          : this.selectedFlipped
        : false;
    let placeDir = dir;
    let resolvedTurretDir8: CapytorioDir8 | undefined;
    if (variantItemId === 'flamethrower_turret') {
      if (turretDir8 !== undefined) {
        resolvedTurretDir8 = (turretDir8 & 7) as CapytorioDir8;
        placeDir = Math.floor(resolvedTurretDir8 / 2) as CapytorioDirection;
      } else if (arguments.length <= 3) {
        resolvedTurretDir8 = this.selectedTurretDir8;
        placeDir = Math.floor(resolvedTurretDir8 / 2) as CapytorioDirection;
      } else {
        resolvedTurretDir8 = ((placeDir * 2) & 7) as CapytorioDir8;
      }
    }
    if (variantItemId === 'offshore_pump') {
      const autoDir = resolveOffshorePumpAutoDir(gx, gz, dir, this.isTileWaterFn);
      if (autoDir === null) {
        const shorelineLiquid =
          this.surfaceId === 'lava_world'
            ? 'a Lava shoreline'
            : this.surfaceId === 'zappy_world'
              ? 'an Oil Ocean shoreline'
              : this.surfaceId === 'penguin_world'
                ? 'an Ammoniacal Ocean shoreline'
                : this.surfaceId === 'swamp_world'
                  ? 'a Marsh/Water shoreline'
                  : 'a Water shoreline';
        return {
          ok: false,
          reason: `Offshore pump must sit on dry ground directly beside ${shorelineLiquid}`,
        };
      }
      placeDir = autoDir;
    }

    const fp = this.resolveMachineFootprint(baseType, variantItemId, placeDir, resolvedTurretDir8);

    const key = tileKey(gx, gz);
    const allowReplaceBelts = baseType === 'splitter' || baseType === 'tunnel';
    const allowReplacePipes = variantItemId === 'pipe_to_ground';
    const existingAnchor = this.machines.get(key);
    if (
      baseType === 'tunnel' &&
      !this.isReplayingHistory &&
      existingAnchor &&
      existingAnchor.type === 'belt'
    ) {
      placeDir = existingAnchor.dir;
    }
    if (existingAnchor) {
      const existingVariant =
        existingAnchor.variantItemId ?? CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[existingAnchor.type];
      const sameTool = existingAnchor.type === baseType && existingVariant === variantItemId;
      if (sameTool) {
        const rotated = this.rotateMachineAt(existingAnchor.gx, existingAnchor.gz);
        if (rotated !== null) {
          this.clearInspection();
          return { ok: true, machine: existingAnchor };
        }
        return { ok: false, reason: 'Not enough room to rotate this building here' };
      }
      const isReplacingChest =
        isCapytorioReplaceableChestVariant(variantItemId) &&
        isCapytorioReplaceableChestVariant(existingVariant);
      if (isReplacingChest) {
        const replaceQuality = normalizeCapytorioQuality(quality);
        const replaceConsumeKey = encodeQualityItemKey(resolved.id, replaceQuality);
        if (!this.freeBuildMode) {
          const itemQty = this.getPocketItemCount(replaceConsumeKey);
          if (itemQty > 0) {
            this.consumePocketItem(replaceConsumeKey, 1);
          } else if (replaceQuality === 'normal') {
            let autoCrafted = false;
            for (let i = 0; i < CAPYTORIO_RECIPES.length; i++) {
              const rec = CAPYTORIO_RECIPES[i];
              if (rec.result === resolved.id && this.canAffordPocketRecipe(rec.id)) {
                autoCrafted = this.pocketCraftRecipe(rec.id, 1);
                if (autoCrafted) {
                  this.consumePocketItem(resolved.id, 1);
                }
                break;
              }
            }
            if (!autoCrafted) {
              return {
                ok: false,
                missingStock: true,
                reason: `Craft ${resolved.name} in the Craft menu first`,
              };
            }
          } else {
            return {
              ok: false,
              missingStock: true,
              reason: `No ${getCapytorioItemMeta(replaceConsumeKey).name} in pocket`,
            };
          }
          // Friendly 100% refund of the replaced chest preserving its exact quality tier
          this.addPocketItem(encodeQualityItemKey(existingVariant, existingAnchor.quality), 1);
        }

        const beforeSnap = this.snapshotMachineForUndo(existingAnchor);
        const oldSpec = resolveCapytorioPlaceableSpec(existingVariant);
        existingAnchor.variantItemId = variantItemId;
        existingAnchor.tierMult = resolved.tierMult;
        existingAnchor.quality = replaceQuality !== 'normal' ? replaceQuality : undefined;

        const newMaxSlots = getCapytorioChestSlotCount(variantItemId);
        if (typeof existingAnchor.chestSlotLimit === 'number') {
          if (existingAnchor.chestSlotLimit >= newMaxSlots) {
            existingAnchor.chestSlotLimit = null;
          } else {
            existingAnchor.chestSlotLimit = Math.max(1, Math.round(existingAnchor.chestSlotLimit));
          }
        }

        // Preserve stored items in-place; if downsizing (e.g., Steel 48 -> Wooden 16),
        // safely refund any excess stacks to the player's pocket so zero items are lost.
        let remainingSlots = newMaxSlots;
        for (const [rawId, rawQty] of Object.entries(existingAnchor.outputBuffer) as Array<
          [CapytorioItemId, number]
        >) {
          const qty = Math.max(0, Math.floor(rawQty ?? 0));
          if (qty <= 0) {
            delete existingAnchor.outputBuffer[rawId];
            continue;
          }
          const stackSize = getCapytorioItemStackSize(rawId);
          const maxFit = remainingSlots * stackSize;
          if (qty <= maxFit) {
            remainingSlots -= Math.ceil(qty / stackSize);
          } else {
            const overflow = qty - maxFit;
            if (maxFit > 0) {
              existingAnchor.outputBuffer[rawId] = maxFit;
              remainingSlots = 0;
            } else {
              delete existingAnchor.outputBuffer[rawId];
            }
            if (overflow > 0) {
              this.addPocketItem(rawId, overflow);
            }
          }
        }

        // Preserve compatible logistic settings when swapping between logistic chests,
        // and clear logisticConfig when swapping to a standard wooden/iron/steel chest.
        if (!isLogisticChestVariant(variantItemId)) {
          existingAnchor.logisticConfig = undefined;
        } else if (existingAnchor.logisticConfig) {
          const keepsRequests =
            variantItemId === 'requester_chest' || variantItemId === 'buffer_chest';
          const keepsStorageFilter = variantItemId === 'storage_chest';
          existingAnchor.logisticConfig = {
            requests: keepsRequests ? existingAnchor.logisticConfig.requests : undefined,
            requestFromBuffers:
              variantItemId === 'requester_chest'
                ? existingAnchor.logisticConfig.requestFromBuffers
                : undefined,
            trashUnrequested: keepsRequests
              ? existingAnchor.logisticConfig.trashUnrequested
              : undefined,
            storageFilter: keepsStorageFilter
              ? existingAnchor.logisticConfig.storageFilter
              : undefined,
          };
        }

        this.machineListDirty = true;
        this.topologyRevision++;
        this.circuitNetwork.markDirty();
        this.clearInspection();
        this.recordRecentTool(resolved.id);
        this.recordHistoryDelta(
          `Replace ${oldSpec?.shortName ?? existingVariant} -> ${resolved.shortName}`,
          gx,
          gz,
          beforeSnap,
          this.snapshotMachineForUndo(existingAnchor)
        );
        return { ok: true, machine: existingAnchor };
      }
      if (
        !(allowReplaceBelts && existingAnchor.type === 'belt') &&
        !(allowReplacePipes && existingAnchor.variantItemId === 'pipe')
      ) {
        return { ok: false, reason: 'Tile already occupied — Right-click or press X to demolish first' };
      }
    }

    const allowWater = resolved.id === 'rail_support';
    if (
      !this.canFootprintFit(
        gx,
        gz,
        fp.width,
        fp.height,
        undefined,
        allowWater,
        allowReplaceBelts,
        allowReplacePipes,
        variantItemId
      )
    ) {
      let hasWater = false;
      if (!allowWater) {
        for (let dx = 0; dx < fp.width && !hasWater; dx++) {
          for (let dz = 0; dz < fp.height; dz++) {
            if (isCapytorioWaterTerrain(sampleCapytorioTerrain(gx + dx, gz + dz))) {
              hasWater = true;
              break;
            }
          }
        }
      }
      let waterReason =
        this.surfaceId === 'lava_world'
          ? 'Cannot build on Lava — place on volcanic ground or pave with Foundation'
          : this.surfaceId === 'zappy_world'
            ? 'Cannot build on Oil Ocean — build on plateaus, bridge with Elevated rail supports, or pave with Foundation'
            : this.surfaceId === 'penguin_world'
              ? 'Cannot build on Ammoniacal Ocean — pave with Ice platform + Concrete or Foundation'
              : this.surfaceId === 'swamp_world'
                ? 'Cannot build on Marsh/Wetland — build on solid ground or lay Artificial soil'
                : 'Cannot build on water — place on solid ground or tunnel under rivers';
      if (hasWater && this.penguinWorldKernel) {
        const oceanCheck = this.penguinWorldKernel.canPlaceOnOceanOverlay(
          this.surfaceId,
          variantItemId,
          gx,
          gz,
          fp.width,
          fp.height,
          this.isTileWaterFn
        );
        if (!oceanCheck.ok && oceanCheck.reason) {
          waterReason = oceanCheck.reason;
        }
      }
      return {
        ok: false,
        reason: hasWater
          ? waterReason
          : `Needs clear ${fp.width}×${fp.height} footprint — Right-click or press X to clear space`,
      };
    }

    if (baseType === 'drill' && variantItemId !== 'offshore_pump') {
      const isPumpjack = variantItemId === 'pumpjack';
      const ore = this.findFirstOreInMiningArea(
        gx,
        gz,
        fp.width,
        fp.height,
        variantItemId,
        isPumpjack ? 'oil' : 'solid'
      );
      if (!ore) {
        if (isPumpjack) {
          return { ok: false, reason: 'Pumpjacks must be placed over a crude oil spot' };
        }
        const oilOnly = this.findFirstOreInFootprint(gx, gz, fp.width, fp.height, 'oil');
        return {
          ok: false,
          reason: oilOnly
            ? 'Use a pumpjack to extract crude oil spots'
            : 'Mining drills must cover at least one solid ore tile in their mining area',
        };
      }
      if (!isPumpjack && variantItemId !== 'big_mining_drill' && ore.resource === 'tungsten_ore') {
        const bounds = getCapytorioMiningAreaBounds(
          gx,
          gz,
          fp.width,
          fp.height,
          variantItemId,
          this.miningAreaScratch
        );
        let hasNonTungstenSolid = false;
        for (let tz = bounds.minGz; tz <= bounds.maxGz && !hasNonTungstenSolid; tz++) {
          for (let tx = bounds.minGx; tx <= bounds.maxGx; tx++) {
            const tile = this.getResourceAt(tx, tz);
            const res = tile?.resource;
            if (
              res &&
              res !== 'tungsten_ore' &&
              !CapytorioFactoryEngine.isFluidResourcePatch(res)
            ) {
              hasNonTungstenSolid = true;
              break;
            }
          }
        }
        if (!hasNonTungstenSolid) {
          return {
            ok: false,
            reason: 'Tungsten ore is too dense — requires a 5×5 Big mining drill',
          };
        }
      }
    }

    // Resolve default recipe for specialized craft buildings honoring craftingCategories & surfaceConditions
    let resolvedRecipeId = baseType === 'assembler' ? recipeId ?? this.selectedRecipeId : undefined;
    if (baseType === 'assembler') {
      if (recipeId) {
        const explicitRec = RECIPE_BY_ID.get(recipeId);
        if (
          explicitRec &&
          (!canMachineCraftRecipe(variantItemId, explicitRec) ||
            !doesRecipeMeetSurfaceConditions(explicitRec, this.surfaceProperties))
        ) {
          resolvedRecipeId = undefined;
        }
      } else {
        const curRec = RECIPE_BY_ID.get(this.selectedRecipeId);
        if (
          curRec &&
          canMachineCraftRecipe(variantItemId, curRec) &&
          doesRecipeMeetSurfaceConditions(curRec, this.surfaceProperties)
        ) {
          resolvedRecipeId = this.selectedRecipeId;
        } else if (variantItemId === 'oil_refinery') {
          resolvedRecipeId = 'basic_oil_processing';
        } else if (variantItemId === 'chemical_plant') {
          resolvedRecipeId = this.surfaceId.startsWith('space_platform')
            ? 'ice_melting'
            : 'plastic_bar';
        } else {
          const firstMatch = CAPYTORIO_RECIPES.find(
            (r) =>
              r.station === 'assembler' &&
              this.isRecipeUnlocked(r.id) &&
              canMachineCraftRecipe(variantItemId, r) &&
              doesRecipeMeetSurfaceConditions(r, this.surfaceProperties)
          );
          resolvedRecipeId = firstMatch?.id;
        }
      }
    }

    // Factorio 2.0/2.1 Fluid-Mixing Prevention check before committing placement
    this.ensureFluidNetworkSynced();
    const replacedPipeForMix =
      allowReplacePipes && existingAnchor?.variantItemId === 'pipe' ? existingAnchor : null;
    const mixCheck = this.fluidNetwork.checkFluidMixingForPlacement(
      baseType,
      variantItemId,
      gx,
      gz,
      placeDir,
      resolvedRecipeId,
      replacedPipeForMix?.id,
      undefined,
      resolvedFlipped,
      resolvedTurretDir8
    );
    if (!mixCheck.ok) {
      return { ok: false, reason: mixCheck.reason ?? 'Cannot mix different fluids' };
    }

    const resolvedQuality = normalizeCapytorioQuality(quality);
    const pocketConsumeKey = encodeQualityItemKey(resolved.id, resolvedQuality);
    if (!this.freeBuildMode) {
      const itemQty = this.getPocketItemCount(pocketConsumeKey);
      if (itemQty > 0) {
        this.consumePocketItem(pocketConsumeKey, 1);
      } else if (resolvedQuality === 'normal') {
        let autoCrafted = false;
        for (let i = 0; i < CAPYTORIO_RECIPES.length; i++) {
          const rec = CAPYTORIO_RECIPES[i];
          if (rec.result === resolved.id && this.canAffordPocketRecipe(rec.id)) {
            autoCrafted = this.pocketCraftRecipe(rec.id, 1);
            if (autoCrafted) {
              this.consumePocketItem(resolved.id, 1);
            }
            break;
          }
        }
        if (!autoCrafted) {
          return {
            ok: false,
            missingStock: true,
            reason: `Craft ${resolved.name} in the Craft menu first`,
          };
        }
      } else {
        return {
          ok: false,
          missingStock: true,
          reason: `No ${getCapytorioItemMeta(pocketConsumeKey).name} in pocket`,
        };
      }
    }

    // Fast-replace any existing belts inside a splitter/tunnel footprint or a regular pipe under pipe_to_ground
    // Order non-anchor belts first and anchor last so batched Undo/Redo replays without collisions.
    const beltsToReplace: CapytorioMachine[] = [];
    if (allowReplaceBelts) {
      let anchorBelt: CapytorioMachine | null = null;
      for (let dx = 0; dx < fp.width; dx++) {
        for (let dz = 0; dz < fp.height; dz++) {
          const occ = this.getMachineAt(gx + dx, gz + dz);
          if (occ && occ.type === 'belt') {
            if (occ.gx === gx && occ.gz === gz) {
              anchorBelt = occ;
            } else if (!beltsToReplace.includes(occ)) {
              beltsToReplace.push(occ);
            }
          }
        }
      }
      if (anchorBelt) {
        beltsToReplace.push(anchorBelt);
      }
    }
    if (replacedPipeForMix) {
      beltsToReplace.push(replacedPipeForMix);
    }

    // Intelligent Underground Belt span cleanup: when fast-replacing an existing regular belt
    // with a tunnel that pairs with an unpaired upstream or downstream matching same-direction
    // tunnel (within maxSpan), automatically clear & refund any straight same-direction
    // regular belts between the two hoods while preserving perpendicular crossing belts and
    // Factorio belt-weaving (placing tunnels on empty tiles leaves existing middle belts alone).
    if (baseType === 'tunnel' && existingAnchor?.type === 'belt' && !this.isReplayingHistory) {
      const maxSpan = CAPYTORIO_UNDERGROUND_BELT_MAX_SPAN[variantItemId] ?? 5;
      const fwdDx = DIR_DX[placeDir];
      const fwdDz = DIR_DZ[placeDir];
      const hasPartnerInDir = (origin: CapytorioMachine, sign: 1 | -1): boolean => {
        const oSpan =
          CAPYTORIO_UNDERGROUND_BELT_MAX_SPAN[origin.variantItemId ?? 'underground_belt'] ?? 5;
        const limit = Math.min(maxSpan, oSpan);
        for (let d = 1; d <= limit; d++) {
          const other = this.getMachineAt(
            origin.gx + fwdDx * sign * d,
            origin.gz + fwdDz * sign * d
          );
          if (!other || other.type !== 'tunnel') continue;
          if (other.dir === origin.dir) return true;
          break;
        }
        return false;
      };
      // Check upstream first (completing an exit hood), then downstream (completing an entry hood)
      for (const sign of [-1, 1] as const) {
        let partnerDist = -1;
        for (let d = 1; d <= maxSpan; d++) {
          const cand = this.getMachineAt(gx + fwdDx * sign * d, gz + fwdDz * sign * d);
          if (!cand || cand.type !== 'tunnel') continue;
          if (cand.dir === placeDir) {
            // Only treat as our partner if it isn't already paired in the opposite direction
            const alreadyPairedOtherSide = hasPartnerInDir(cand, sign);
            if (!alreadyPairedOtherSide) {
              partnerDist = d;
            }
          }
          break;
        }
        if (partnerDist >= 2) {
          for (let k = 1; k < partnerDist; k++) {
            const mid = this.getMachineAt(gx + fwdDx * sign * k, gz + fwdDz * sign * k);
            if (mid && mid.type === 'belt' && mid.dir === placeDir && !beltsToReplace.includes(mid)) {
              beltsToReplace.push(mid);
            }
          }
          break;
        }
      }
    }

    const startedReplaceBatch =
      beltsToReplace.length > 0 && !this.activeHistoryBatch && !this.isReplayingHistory;
    if (startedReplaceBatch) {
      this.beginHistoryBatch(`Place ${resolved.shortName}`);
    }
    for (let i = 0; i < beltsToReplace.length; i++) {
      this.demolishAt(beltsToReplace[i].gx, beltsToReplace[i].gz);
    }

    // Clear any citrus trees across the full footprint into rolling felled logs and shove logs aside!
    for (let dx = 0; dx < fp.width; dx++) {
      for (let dz = 0; dz < fp.height; dz++) {
        this.harvestTreeAt(gx + dx, gz + dz);
      }
    }
    pushFallenTreesOutOfFootprint(this.fallenTrees, gx, gz, fp.width, fp.height);

    const machine: CapytorioMachine = {
      id: this.nextMachineId++,
      type: baseType,
      variantItemId,
      tierMult: resolved.tierMult,
      gx,
      gz,
      dir: placeDir,
      turretDir8: resolvedTurretDir8,
      landMineArmTimerSec: variantItemId === 'land_mine' ? 2.0 : undefined,
      flipped: resolvedFlipped ? true : undefined,
      quality: resolvedQuality !== 'normal' ? resolvedQuality : undefined,
      recipeId: resolvedRecipeId,
      craftProgress: 0,
      productivityProgress: 0,
      fuelTimer: variantItemId === 'burner_inserter' ? 2.0 : 0,
      armSwing: 0,
      armExtend: 0,
      inserterPhase: baseType === 'inserter' ? 'idle_pickup' : undefined,
      holdingItem: null,
      splitterToggle: 0,
      splitterInputToggle: 0,
      splitterInputPriority: baseType === 'splitter' ? 'none' : undefined,
      splitterOutputPriority: baseType === 'splitter' ? 'none' : undefined,
      splitterFilterItem: baseType === 'splitter' ? null : undefined,
      inserterFilterMode: baseType === 'inserter' ? 'whitelist' : undefined,
      inserterFilters: baseType === 'inserter' ? [] : undefined,
      inserterStackLimit: null,
      inserterSpoilPriority: baseType === 'inserter' ? 'none' : undefined,
      pumpFilterFluidId: variantItemId === 'pump' ? null : undefined,
      chestSlotLimit: baseType === 'chest' ? null : undefined,
      recipeQuality: baseType === 'assembler' ? this.selectedRecipeQuality : undefined,
      siloState:
        variantItemId === 'rocket_silo'
          ? {
              rocketPartsBuilt: 0,
              phase: 'building',
              launchAnimTimer: 0,
              autoFulfillRequests: true,
              cargoInventory: {},
              targetPlatformId: null,
            }
          : undefined,
      orbitalRequests:
        variantItemId === 'cargo_landing_pad' ? [] : undefined,
      inputBuffer: {},
      outputBuffer: {},
      beltItems: [],
    };
    this.machines.set(key, machine);
    this.registerMachineOccupancy(machine);
    this.machineListDirty = true;
    this.topologyRevision++;
    this.heatNetwork.markDirty();
    this.circuitNetwork.markDirty();
    this.clearInspection();
    this.score += 10;
    this.recordRecentTool(resolved.id);
    this.ensureFluidNetworkSynced();
    this.recomputePowerMetrics();
    this.emitTriggerEvent({ type: 'build-entity', targetId: variantItemId, count: 1 }, this.activeStepCallbacks);
    this.recordHistoryDelta(
      `Place ${resolved.shortName}`,
      gx,
      gz,
      null,
      this.snapshotMachineForUndo(machine)
    );
    if (startedReplaceBatch) {
      this.commitHistoryBatch();
    }
    if (hasSimLabObserver()) {
      notifySimLabAction(
        'place_machine',
        this,
        `Place ${resolved.shortName} at (${gx}, ${gz})`,
        gx,
        gz,
        {
          toolOrType: variantItemId,
          dir: placeDir,
          recipeId: resolvedRecipeId,
          flipped: resolvedFlipped,
          quality: resolvedQuality,
          turretDir8: resolvedTurretDir8,
        }
      );
    }
    return { ok: true, machine };
  }

  public rotateMachineAt(gx: number, gz: number, reverse: boolean = false): CapytorioDirection | null {
    const m = this.getMachineAt(gx, gz);
    if (!m) return null;
    const is8WayTurret = m.variantItemId === 'flamethrower_turret';
    const curDir8: CapytorioDir8 = is8WayTurret
      ? ((m.turretDir8 ?? m.dir * 2) & 7) as CapytorioDir8
      : ((m.dir * 2) & 7) as CapytorioDir8;
    const nextDir8: CapytorioDir8 | undefined = is8WayTurret
      ? (((curDir8 + (reverse ? 7 : 1)) & 7) as CapytorioDir8)
      : undefined;
    const nextDir: CapytorioDirection = is8WayTurret
      ? (Math.floor(nextDir8! / 2) as CapytorioDirection)
      : (((m.dir + (reverse ? 3 : 1)) & 3) as CapytorioDirection);
    const curFp = this.getMachineFootprint(m);
    const nextFp = this.resolveMachineFootprint(m.type, m.variantItemId, nextDir, nextDir8);
    if (nextFp.width !== curFp.width || nextFp.height !== curFp.height) {
      if (
        !this.canFootprintFit(
          m.gx,
          m.gz,
          nextFp.width,
          nextFp.height,
          m,
          m.variantItemId === 'offshore_pump'
        )
      ) {
        return null;
      }
    }
    const beforeSnap = this.snapshotMachineForUndo(m);
    const dirChanged = nextDir !== m.dir;
    this.unregisterMachineOccupancy(m);
    m.dir = nextDir;
    if (dirChanged && m.beltItems.length > 0) {
      this.clearTransientBeltItemGlide(m);
    }
    if (is8WayTurret) {
      m.turretDir8 = nextDir8;
    }
    if (m.turretAimYaw !== undefined) {
      m.turretAimYaw = undefined;
    }
    this.registerMachineOccupancy(m);
    for (let dx = 0; dx < nextFp.width; dx++) {
      for (let dz = 0; dz < nextFp.height; dz++) {
        this.harvestTreeAt(m.gx + dx, m.gz + dz);
      }
    }
    this.topologyRevision++;
    this.fluidNetwork.markDirty();
    this.heatNetwork.markDirty();
    this.lastRotatedMachineId = m.id;
    this.lastRotatedMachineKey = tileKey(m.gx, m.gz);
    this.lastRotatedAtMs = Date.now();
    if (m.type === 'belt') {
      const beltAnchorKey = tileKey(m.gx, m.gz);
      this.lastRotatedBeltKey = beltAnchorKey;
      this.inspectedKey = beltAnchorKey;
      this.inspectedTile = { gx: m.gx, gz: m.gz };
      this.inspectedRawTile = { gx: m.gx, gz: m.gz };
    }
    const resolved = resolveCapytorioPlaceableSpec(m.variantItemId ?? m.type);
    this.recordHistoryDelta(
      `Rotate ${resolved?.shortName ?? CAPYTORIO_MACHINE_SPECS[m.type].shortName}`,
      m.gx,
      m.gz,
      beforeSnap,
      this.snapshotMachineForUndo(m)
    );
    return m.dir;
  }

  private clearTransientBeltItemGlide(m: CapytorioMachine): void {
    const items = m.beltItems;
    for (let i = 0; i < items.length; i++) {
      const bi = items[i];
      bi.sideGlideX = undefined;
      bi.sideGlideZ = undefined;
      bi.sideGlideFromLane = undefined;
      bi.sideGlideTick = undefined;
      bi.splitterPrevSide = undefined;
    }
  }

  /**
   * Returns true if `m` is currently eligible for FFF-442 flipping.
   * For `assembling_machine_2` / `assembling_machine_3`, requires an active fluid recipe.
   */
  public canMachineFlip(m: CapytorioMachine): boolean {
    const toolId = m.variantItemId ?? CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[m.type];
    if (!canCapytorioToolFlip(toolId)) return false;
    if (toolId === 'assembling_machine_2' || toolId === 'assembling_machine_3') {
      const rec = m.recipeId ? RECIPE_BY_ID.get(m.recipeId) : undefined;
      const hasFluid = Boolean(
        (rec?.fluidIngredients && rec.fluidIngredients.length > 0) ||
          (rec?.fluidResults && rec.fluidResults.length > 0)
      );
      return hasFluid;
    }
    return true;
  }

  /**
   * FFF-442 axis-aware entity flip (`horizontal` = `[H]`, `vertical` = `[V]`):
   * - Parallel to facing axis: reverses `dir` (`N <-> S` for vertical, `E <-> W` for horizontal).
   * - Perpendicular to facing axis: toggles `m.flipped` (mirroring belt drop lane or asymmetric ports).
   * Applies FFF-442 non-merging mixing lock via `ensureFluidNetworkSynced()` and records Undo/Redo.
   */
  public flipMachineAt(
    gx: number,
    gz: number,
    axis: CapytorioFlipAxis = 'horizontal'
  ): boolean | null {
    const m = this.getMachineAt(gx, gz);
    if (!m) return null;
    const toolId = m.variantItemId ?? CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[m.type];
    if (!this.canMachineFlip(m)) return null;
    const next = computeEntityFlipTransform(m.dir, Boolean(m.flipped), axis, toolId);
    if (next.dir === m.dir && next.flipped === Boolean(m.flipped)) {
      return null;
    }
    const curFp = this.getMachineFootprint(m);
    const nextFp = this.resolveMachineFootprint(m.type, m.variantItemId, next.dir, m.turretDir8);
    if (nextFp.width !== curFp.width || nextFp.height !== curFp.height) {
      if (!this.canFootprintFit(m.gx, m.gz, nextFp.width, nextFp.height, m)) {
        return null;
      }
    }
    const beforeSnap = this.snapshotMachineForUndo(m);
    if (next.dir !== m.dir) {
      this.unregisterMachineOccupancy(m);
      m.dir = next.dir;
      if (m.beltItems.length > 0) {
        this.clearTransientBeltItemGlide(m);
      }
      this.registerMachineOccupancy(m);
    }
    m.flipped = next.flipped ? true : undefined;
    this.topologyRevision++;
    this.fluidNetwork.markDirty();
    this.heatNetwork.markDirty();
    this.ensureFluidNetworkSynced();
    const resolved = resolveCapytorioPlaceableSpec(toolId);
    this.recordHistoryDelta(
      `Flip ${resolved?.shortName ?? CAPYTORIO_MACHINE_SPECS[m.type].shortName}`,
      m.gx,
      m.gz,
      beforeSnap,
      this.snapshotMachineForUndo(m)
    );
    return Boolean(m.flipped);
  }

  /**
   * Flips the currently held cursor tool along the requested horizontal (`[H]`) or vertical (`[V]`) axis.
   */
  public flipSelectedCursor(
    axis: CapytorioFlipAxis
  ): { ok: boolean; dir: CapytorioDirection; flipped: boolean; label: string; reason?: string } {
    const toolId = this.selectedTool;
    const resolved = resolveCapytorioPlaceableSpec(toolId);
    const label = resolved?.shortName ?? toolId;
    if (!canCapytorioToolFlip(toolId)) {
      return {
        ok: false,
        dir: this.selectedDir,
        flipped: this.selectedFlipped,
        label,
        reason: `Cannot flip ${label}`,
      };
    }
    const next = computeEntityFlipTransform(this.selectedDir, this.selectedFlipped, axis, toolId);
    if (next.dir === this.selectedDir && next.flipped === this.selectedFlipped) {
      return {
        ok: false,
        dir: this.selectedDir,
        flipped: this.selectedFlipped,
        label,
        reason: `Flip ${label} along its fluid axis`,
      };
    }
    this.selectedDir = next.dir;
    this.selectedFlipped = next.flipped;
    this.selectedTurretDir8 = ((next.dir * 2) & 7) as CapytorioDir8;
    return { ok: true, dir: this.selectedDir, flipped: this.selectedFlipped, label };
  }

  public setAssemblerRecipeAt(gx: number, gz: number, recipeId: CapytorioRecipeId): boolean {
    if (!this.isRecipeUnlocked(recipeId)) return false;
    const rec = RECIPE_BY_ID.get(recipeId);
    if (!rec || rec.station !== 'assembler') return false;
    const m = this.getMachineAt(gx, gz);
    if (m && m.type === 'assembler') {
      if (!canMachineCraftRecipe(m.variantItemId, rec)) return false;
      if (!doesRecipeMeetSurfaceConditions(rec, this.surfaceProperties)) return false;
      this.selectedRecipeId = recipeId;
      if (m.recipeId !== recipeId) {
        this.ensureFluidNetworkSynced();
        const beforeSnap = this.snapshotMachineForUndo(m);
        for (const [k, v] of Object.entries(m.inputBuffer) as Array<[CapytorioItemId, number]>) {
          if (v > 0) this.addPocketItem(k, v);
        }
        m.inputBuffer = {};
        m.craftProgress = 0;
        m.productivityProgress = 0;
        m.recipeId = recipeId;
        if (m.modules && m.modules.length > 0) {
          const allowProd = this.canRecipeAcceptProductivity(recipeId);
          const allowQual = this.canRecipeAcceptQuality(recipeId);
          const kept: CapytorioItemId[] = [];
          const ejectedLabels: string[] = [];
          let spilledToDeck = false;
          for (let mi = 0; mi < m.modules.length; mi++) {
            const modKey = m.modules[mi];
            const decoded = decodeQualityItemKey(modKey, _qualityDecodeScratch);
            const isProd = decoded.itemId.startsWith('productivity_');
            const isQual = decoded.itemId.startsWith('quality_');
            if ((isProd && !allowProd) || (isQual && !allowQual)) {
              const dest = this.ejectModuleFromMachine(m, modKey);
              if (dest === 'deck') spilledToDeck = true;
              ejectedLabels.push(getCapytorioItemMeta(modKey).name);
            } else {
              kept.push(modKey);
            }
          }
          if (ejectedLabels.length > 0) {
            m.modules = kept;
            this.powerDirty = true;
            this.recomputePowerMetrics();
            const destLabel = spilledToDeck
              ? 'platform deck'
              : this.surfaceId.startsWith('space_platform')
                ? 'Space platform hub'
                : 'pocket';
            this.lastModuleEjectionNotice = `Ejected ${ejectedLabels.length} incompatible module${ejectedLabels.length === 1 ? '' : 's'} to ${destLabel} (${rec.name})`;
          }
        }
        this.topologyRevision++;
        this.fluidNetwork.markDirty();
        this.ensureFluidNetworkSynced();
        this.recordHistoryDelta(
          `Set Recipe: ${rec.name}`,
          m.gx,
          m.gz,
          beforeSnap,
          this.snapshotMachineForUndo(m)
        );
        if (hasSimLabObserver()) {
          notifySimLabAction(
            'set_recipe',
            this,
            `Set Recipe "${rec.name}" at (${m.gx}, ${m.gz})`,
            m.gx,
            m.gz,
            { recipeId }
          );
        }
      }
      return true;
    }
    this.selectedRecipeId = recipeId;
    return false;
  }

  /**
   * Factorio 2.0 Circuit `Set recipe`: selects the highest-value unlocked recipe signal valid for
   * this crafting machine and current surface. Keeps overlapping ingredients in `inputBuffer`,
   * moves incompatible `inputBuffer` items cleanly into `outputBuffer` so output inserters/bots
   * drain them without stalling, flushes incompatible fluid boxes, and avoids mutating undo history.
   */
  private applyCircuitSetRecipeInternal(
    m: CapytorioMachine,
    signals: ReadonlyMap<string, number>
  ): void {
    if (m.type !== 'assembler') return;
    if (this.recipeByResultCache.size === 0) {
      for (const [rId, spec] of RECIPE_BY_ID) {
        if (spec.station === 'assembler' && !this.recipeByResultCache.has(spec.result)) {
          this.recipeByResultCache.set(spec.result, rId);
        }
      }
    }

    let bestRecipeId: CapytorioRecipeId | null = null;
    let bestQuality: CapytorioQualityId = 'normal';
    let bestVal = 0;

    for (const [sigKey, val] of signals) {
      if (val <= 0) continue;
      const decoded = decodeQualityItemKey(sigKey, _qualityDecodeScratch);
      let candidateRec = RECIPE_BY_ID.get(decoded.itemId);
      if (!candidateRec || candidateRec.station !== 'assembler') {
        const mappedId = this.recipeByResultCache.get(decoded.itemId);
        candidateRec = mappedId ? RECIPE_BY_ID.get(mappedId) : undefined;
      }
      if (!candidateRec || candidateRec.station !== 'assembler') continue;
      if (!this.isRecipeUnlocked(candidateRec.id)) continue;
      if (!canMachineCraftRecipe(m.variantItemId, candidateRec)) continue;
      if (!doesRecipeMeetSurfaceConditions(candidateRec, this.surfaceProperties)) continue;

      if (
        val > bestVal ||
        (val === bestVal && bestRecipeId !== null && candidateRec.id < bestRecipeId)
      ) {
        bestVal = val;
        bestRecipeId = candidateRec.id;
        bestQuality = decoded.quality;
      }
    }

    if (!bestRecipeId) return;
    const curQuality = m.recipeQuality ?? 'normal';
    if (m.recipeId === bestRecipeId && curQuality === bestQuality) return;

    const newRec = RECIPE_BY_ID.get(bestRecipeId);
    if (!newRec) return;

    const keepKeys = this.keepIngredientKeysScratch;
    keepKeys.clear();
    for (let i = 0; i < newRec.ingredients.length; i++) {
      keepKeys.add(encodeQualityItemKey(newRec.ingredients[i].item, bestQuality));
    }
    if (m.variantItemId === 'biochamber') {
      keepKeys.add('nutrients');
    }

    for (const k in m.inputBuffer) {
      const qty = m.inputBuffer[k] ?? 0;
      if (qty > 0 && !keepKeys.has(k)) {
        m.outputBuffer[k] = (m.outputBuffer[k] ?? 0) + qty;
        delete m.inputBuffer[k];
      }
    }

    m.craftProgress = 0;
    m.productivityProgress = 0;
    m.recipeId = bestRecipeId;
    m.recipeQuality = bestQuality;

    if (m.modules && m.modules.length > 0) {
      const allowProd = this.canRecipeAcceptProductivity(bestRecipeId);
      const allowQual = this.canRecipeAcceptQuality(bestRecipeId);
      let changed = false;
      const kept: CapytorioItemId[] = [];
      for (let mi = 0; mi < m.modules.length; mi++) {
        const modKey = m.modules[mi];
        const decoded = decodeQualityItemKey(modKey, _qualityDecodeScratch);
        const isProd = decoded.itemId.startsWith('productivity_');
        const isQual = decoded.itemId.startsWith('quality_');
        if ((isProd && !allowProd) || (isQual && !allowQual)) {
          m.outputBuffer[modKey] = (m.outputBuffer[modKey] ?? 0) + 1;
          changed = true;
        } else {
          kept.push(modKey);
        }
      }
      if (changed) {
        m.modules = kept;
        this.powerDirty = true;
      }
    }

    this.topologyRevision++;
    this.fluidNetwork.markDirty();
  }

  public setSplitterConfigAt(
    gx: number,
    gz: number,
    config: {
      inputPriority?: CapytorioSplitterPriority;
      outputPriority?: CapytorioSplitterPriority;
      filterItem?: CapytorioItemId | null;
    }
  ): boolean {
    const m = this.getMachineAt(gx, gz);
    if (!m || m.type !== 'splitter') return false;
    const beforeSnap = this.snapshotMachineForUndo(m);
    if (config.inputPriority !== undefined) {
      m.splitterInputPriority = config.inputPriority;
    }
    if (config.outputPriority !== undefined) {
      m.splitterOutputPriority = config.outputPriority;
    }
    if (config.filterItem !== undefined) {
      m.splitterFilterItem = config.filterItem;
      // Factorio convenience: setting a filter with 'none' output priority defaults output priority to 'left'
      if (config.filterItem && (!m.splitterOutputPriority || m.splitterOutputPriority === 'none')) {
        m.splitterOutputPriority = 'left';
      }
    }
    this.topologyRevision++;
    this.recordHistoryDelta(
      'Configure Splitter',
      m.gx,
      m.gz,
      beforeSnap,
      this.snapshotMachineForUndo(m)
    );
    return true;
  }

  public setInserterConfigAt(
    gx: number,
    gz: number,
    config: {
      filterMode?: CapytorioInserterFilterMode;
      filters?: CapytorioItemId[];
      stackLimit?: number | null;
      spoilPriority?: CapytorioInserterSpoilPriority;
    }
  ): boolean {
    const m = this.getMachineAt(gx, gz);
    if (!m || !isCapytorioFunctionalInserter(m)) return false;
    const beforeSnap = this.snapshotMachineForUndo(m);
    if (config.filterMode !== undefined) {
      m.inserterFilterMode = config.filterMode;
    }
    if (config.filters !== undefined) {
      const cleaned: CapytorioItemId[] = [];
      for (let i = 0; i < config.filters.length && cleaned.length < 5; i++) {
        const fid = config.filters[i];
        if (fid && !cleaned.includes(fid)) cleaned.push(fid);
      }
      m.inserterFilters = cleaned;
    }
    if (config.stackLimit !== undefined) {
      const maxCap = this.getEffectiveInserterMaxStack(m);
      m.inserterStackLimit =
        config.stackLimit === null
          ? null
          : Math.max(1, Math.min(maxCap, Math.round(config.stackLimit)));
    }
    if (config.spoilPriority !== undefined) {
      m.inserterSpoilPriority = config.spoilPriority;
    }
    this.topologyRevision++;
    this.recordHistoryDelta(
      'Configure Inserter',
      m.gx,
      m.gz,
      beforeSnap,
      this.snapshotMachineForUndo(m)
    );
    return true;
  }

  /**
   * Configures a directional `pump`'s optional Fluid Filter (`null` = All Fluids).
   * Enforces filter at pump transfer time without locking downstream unfiltered pipes.
   */
  public setPumpFilterAt(gx: number, gz: number, fluidId: CapytorioFluidId | null): boolean {
    const m = this.getMachineAt(gx, gz);
    if (!m || m.variantItemId !== 'pump') return false;
    const beforeSnap = this.snapshotMachineForUndo(m);
    m.pumpFilterFluidId = fluidId ?? null;
    this.topologyRevision++;
    this.fluidNetwork.markDirty();
    this.ensureFluidNetworkSynced();
    this.recordHistoryDelta(
      'Configure Pump Filter',
      m.gx,
      m.gz,
      beforeSnap,
      this.snapshotMachineForUndo(m)
    );
    return true;
  }

  public setChestSlotLimitAt(gx: number, gz: number, slotLimit: number | null): boolean {
    const m = this.getMachineAt(gx, gz);
    if (!m || !isCapytorioStorageChest(m)) return false;
    const maxSlots = getCapytorioChestSlotCount(m.variantItemId);
    const beforeSnap = this.snapshotMachineForUndo(m);
    m.chestSlotLimit =
      slotLimit === null
        ? null
        : Math.max(1, Math.min(maxSlots, Math.round(slotLimit)));
    this.topologyRevision++;
    this.recordHistoryDelta(
      'Set Chest Limit',
      m.gx,
      m.gz,
      beforeSnap,
      this.snapshotMachineForUndo(m)
    );
    return true;
  }

  public getEffectiveInserterMaxStack(m: CapytorioMachine): number {
    if (m.variantItemId === 'stack_inserter') {
      const bulkBonus = this.techModifiers.bulkInserterBonus;
      return bulkBonus > 0 ? Math.min(16, 5 + bulkBonus) : 4;
    }
    if (m.variantItemId === 'bulk_inserter') {
      return this.getInserterStackSize(true);
    }
    return this.getInserterStackSize(false);
  }

  public getEffectiveInserterStack(m: CapytorioMachine): number {
    const maxCap = this.getEffectiveInserterMaxStack(m);
    if (typeof m.inserterStackLimit === 'number' && m.inserterStackLimit >= 1) {
      return Math.min(maxCap, Math.round(m.inserterStackLimit));
    }
    return maxCap;
  }

  public getEffectiveChestCapacity(m: CapytorioMachine): number {
    return computeEffectiveChestItemCapacity(
      m.outputBuffer,
      m.chestSlotLimit,
      getCapytorioChestSlotCount(m.variantItemId)
    );
  }

  public getMachineManualInputSlotCap(m: CapytorioMachine, itemId: CapytorioItemId): number {
    const baseId = decodeQualityItemKey(itemId, _decodeKeyScratch).itemId;
    if (m.type === 'assembler') {
      const rec = RECIPE_BY_ID.get(m.recipeId ?? getDefaultAssemblerRecipeId());
      if (rec) {
        for (let i = 0; i < rec.ingredients.length; i++) {
          const ing = rec.ingredients[i];
          if (ing.item === baseId) {
            return Math.max(getCapytorioItemStackSize(ing.item), ing.count);
          }
        }
      }
      return getCapytorioItemStackSize(baseId);
    }
    if (m.type === 'furnace') {
      if (m.variantItemId === 'recycler') {
        return getCapytorioItemStackSize(baseId);
      }
      const spec = getCapytorioSmeltSpec(baseId);
      return spec
        ? Math.max(getCapytorioItemStackSize(baseId), spec.inputCount)
        : getCapytorioItemStackSize(baseId);
    }
    return getCapytorioItemStackSize(baseId);
  }

  public getMachineAutoInsertInputCap(m: CapytorioMachine, itemId: CapytorioItemId): number {
    const baseId = decodeQualityItemKey(itemId, _decodeKeyScratch).itemId;
    if (m.type === 'assembler') {
      const rec = RECIPE_BY_ID.get(m.recipeId ?? getDefaultAssemblerRecipeId());
      if (!rec) return 0;
      for (let i = 0; i < rec.ingredients.length; i++) {
        const ing = rec.ingredients[i];
        if (ing.item === baseId) {
          const mods = this.computeMachineModuleModifiers(m, _autoInsertModScratch);
          const effSpeed = this.getCraftSpeedMultiplier() * (m.tierMult ?? 1) * mods.speedMult;
          const craftsPerSec = effSpeed / Math.max(0.05, rec.craftTimeSec);
          const manualCap = Math.max(getCapytorioItemStackSize(ing.item), ing.count);
          const desired = Math.max(ing.count * 2, Math.ceil(ing.count * craftsPerSec));
          return Math.min(manualCap, desired);
        }
      }
      return 0;
    }
    if (m.type === 'furnace') {
      if (m.variantItemId === 'recycler') {
        const mods = this.computeMachineModuleModifiers(m, _autoInsertModScratch);
        const baseRec = RECIPE_BY_ID.get(baseId);
        const recycleSec = Math.max(0.25, (baseRec?.craftTimeSec ?? 1.0) / 8);
        const craftsPerSec = (this.getCraftSpeedMultiplier() * 0.5 * mods.speedMult) / recycleSec;
        const manualCap = getCapytorioItemStackSize(baseId);
        return Math.min(manualCap, Math.max(2, Math.ceil(craftsPerSec)));
      }
      const spec = getCapytorioSmeltSpec(baseId);
      if (!spec) return 0;
      const rec = RECIPE_BY_ID.get(spec.recipeId);
      const craftSec = Math.max(0.05, rec?.craftTimeSec ?? 3.2);
      const mods = this.computeMachineModuleModifiers(m, _autoInsertModScratch);
      const effSpeed = this.getCraftSpeedMultiplier() * (m.tierMult ?? 1) * mods.speedMult;
      const craftsPerSec = effSpeed / craftSec;
      const manualCap = Math.max(getCapytorioItemStackSize(baseId), spec.inputCount);
      const desired = Math.max(spec.inputCount * 2, Math.ceil(spec.inputCount * craftsPerSec));
      return Math.min(manualCap, desired);
    }
    if (isCapytorioResearchLab(m)) {
      const mods = this.computeMachineModuleModifiers(m, _autoInsertModScratch);
      const effSpeed = this.getCraftSpeedMultiplier() * (m.tierMult ?? 1) * mods.speedMult;
      const craftsPerSec = effSpeed / 1.4;
      const manualCap = getCapytorioItemStackSize(baseId);
      return Math.min(manualCap, Math.max(2, Math.ceil(craftsPerSec)));
    }
    return 0;
  }

  private getFurnaceOutputCap(
    m: CapytorioMachine,
    resultItemId?: CapytorioItemId,
    resultCount: number = 1
  ): number {
    if (resultItemId) {
      return Math.max(getCapytorioItemStackSize(resultItemId), Math.max(1, resultCount));
    }
    for (const k in m.outputBuffer) {
      if ((m.outputBuffer[k] ?? 0) > 0) {
        return getCapytorioItemStackSize(k);
      }
    }
    for (const k in m.inputBuffer) {
      if ((m.inputBuffer[k] ?? 0) <= 0) continue;
      if (isCapytorioBurnerMachine(m) && isCapytorioMachineFuelBufferItem(m, k)) continue;
      const baseId = decodeQualityItemKey(k, _decodeKeyScratch).itemId;
      const spec = getCapytorioSmeltSpec(baseId);
      if (spec) {
        return getCapytorioItemStackSize(spec.result);
      }
    }
    return CAPYTORIO_CHEST_ITEMS_PER_SLOT;
  }

  private hasRecyclerOutputRoom(m: CapytorioMachine, recycleBaseItemId?: CapytorioItemId): boolean {
    const maxSlots = getCapytorioRecyclerResultSlots();
    let usedSlots = 0;
    for (const k in m.outputBuffer) {
      const qty = m.outputBuffer[k] ?? 0;
      if (qty <= 0) continue;
      const stackSize = getCapytorioItemStackSize(k);
      if (qty >= stackSize) {
        return false;
      }
      usedSlots += Math.ceil(qty / stackSize);
    }
    if (usedSlots > maxSlots) {
      return false;
    }
    if (usedSlots >= maxSlots) {
      // When all 12 result slots are occupied, allow continuing only if every expected output
      // already has a partial stack in outputBuffer (e.g. scrap recycling's 12 fixed products).
      if (recycleBaseItemId && recycleBaseItemId !== 'scrap') {
        const baseRec = RECIPE_BY_ID.get(recycleBaseItemId);
        if (baseRec && baseRec.ingredients.length > 0) {
          for (let i = 0; i < baseRec.ingredients.length; i++) {
            const ingId = baseRec.ingredients[i].item;
            if ((m.outputBuffer[ingId] ?? 0) <= 0) {
              return false;
            }
          }
        } else if ((m.outputBuffer[recycleBaseItemId] ?? 0) <= 0) {
          return false;
        }
      } else if (!recycleBaseItemId) {
        return false;
      }
    }
    return true;
  }

  private countBufferForBaseItem(
    buffer: Partial<Record<CapytorioItemId, number>>,
    baseItemId: CapytorioItemId
  ): number {
    let sum = 0;
    for (const k in buffer) {
      const qty = buffer[k] ?? 0;
      if (qty <= 0) continue;
      if (k === baseItemId || decodeQualityItemKey(k, _decodeKeyScratch).itemId === baseItemId) {
        sum += qty;
      }
    }
    return sum;
  }

  private hasAssemblerSolidOutputRoom(m: CapytorioMachine, rec: CapytorioRecipeSpec): boolean {
    if (rec.solidResults && rec.solidResults.length > 0) {
      for (let i = 0; i < rec.solidResults.length; i++) {
        const sr = rec.solidResults[i];
        if (sr.count <= 0) continue;
        const cap = Math.max(getCapytorioItemStackSize(sr.item), sr.count);
        if (this.countBufferForBaseItem(m.outputBuffer, sr.item) + sr.count > cap) {
          return false;
        }
      }
      return true;
    }
    if (!isCapytorioFluidId(rec.result)) {
      const batch = Math.max(1, rec.resultCount);
      const cap = Math.max(getCapytorioItemStackSize(rec.result), batch);
      return this.countMapValues(m.outputBuffer) + batch <= cap;
    }
    return true;
  }

  public getMachineInputCapacity(m: CapytorioMachine): number | undefined {
    if (m.variantItemId === 'heat_exchanger') return undefined;
    if (m.variantItemId === 'nuclear_reactor') {
      return computeEffectiveFuelInventoryCapacity(m, m.inputBuffer);
    }
    if (m.type === 'assembler') {
      const rec = RECIPE_BY_ID.get(m.recipeId ?? getDefaultAssemblerRecipeId());
      if (!rec || rec.ingredients.length === 0) return undefined;
      let sum = 0;
      for (let i = 0; i < rec.ingredients.length; i++) {
        const ing = rec.ingredients[i];
        sum += Math.max(getCapytorioItemStackSize(ing.item), ing.count);
      }
      return sum;
    }
    if (m.type === 'furnace') {
      if (m.variantItemId === 'recycler') {
        for (const k in m.inputBuffer) {
          if ((m.inputBuffer[k] ?? 0) > 0) return getCapytorioItemStackSize(k);
        }
        return CAPYTORIO_CHEST_ITEMS_PER_SLOT;
      }
      let oreCap = getCapytorioItemStackSize('iron_ore');
      for (const k in m.inputBuffer) {
        if ((m.inputBuffer[k] ?? 0) <= 0) continue;
        if (isCapytorioBurnerMachine(m) && isCapytorioMachineFuelBufferItem(m, k)) continue;
        const baseId = decodeQualityItemKey(k, _decodeKeyScratch).itemId;
        const spec = getCapytorioSmeltSpec(baseId);
        if (spec) {
          oreCap = Math.max(getCapytorioItemStackSize(baseId), spec.inputCount);
          break;
        }
      }
      if (isCapytorioBurnerMachine(m)) {
        return oreCap + computeEffectiveFuelInventoryCapacity(m, m.inputBuffer);
      }
      return oreCap;
    }
    if (isCapytorioBurnerMachine(m) || isCapytorioFuelGenerator(m)) {
      return computeEffectiveFuelInventoryCapacity(m, m.inputBuffer);
    }
    if (isCapytorioResearchLab(m)) {
      const activeTech = this.activeTechId ? TECH_BY_ID.get(this.activeTechId) : null;
      if (activeTech) {
        let sum = 0;
        for (const sciId in activeTech.cost) {
          if (!Object.prototype.hasOwnProperty.call(activeTech.cost, sciId)) continue;
          sum += getCapytorioItemStackSize(sciId);
        }
        if (sum > 0) return sum;
      }
      return getCapytorioItemStackSize('automation_science_pack');
    }
    return undefined;
  }

  public getMachineOutputCapacity(m: CapytorioMachine): number | undefined {
    if (m.variantItemId === 'nuclear_reactor') {
      return getCapytorioBurntInventoryMaxCount(m, 'depleted_uranium_fuel_cell');
    }
    if (m.type === 'assembler') {
      const rec = RECIPE_BY_ID.get(m.recipeId ?? getDefaultAssemblerRecipeId());
      if (!rec) return undefined;
      if (rec.solidResults && rec.solidResults.length > 0) {
        let sum = 0;
        for (let i = 0; i < rec.solidResults.length; i++) {
          const sr = rec.solidResults[i];
          if (sr.count > 0) {
            sum += Math.max(getCapytorioItemStackSize(sr.item), sr.count);
          }
        }
        return sum > 0 ? sum : undefined;
      }
      if (!isCapytorioFluidId(rec.result)) {
        return Math.max(getCapytorioItemStackSize(rec.result), Math.max(1, rec.resultCount));
      }
      return undefined;
    }
    if (m.type === 'furnace') {
      if (m.variantItemId === 'recycler') {
        for (const k in m.outputBuffer) {
          if ((m.outputBuffer[k] ?? 0) > 0) return getCapytorioItemStackSize(k);
        }
        return CAPYTORIO_CHEST_ITEMS_PER_SLOT;
      }
      return this.getFurnaceOutputCap(m);
    }
    if (m.type === 'drill' && m.variantItemId !== 'offshore_pump') return CAPYTORIO_DRILL_OUTPUT_CAP;
    if (isCapytorioStorageChest(m)) return this.getEffectiveChestCapacity(m);
    return undefined;
  }

  public doesInserterAllowItem(m: CapytorioMachine, item: CapytorioItemId): boolean {
    const filters = m.inserterFilters;
    if (!filters || filters.length === 0) return true;
    const listed = filters.includes(item);
    return m.inserterFilterMode === 'blacklist' ? !listed : listed;
  }

  public getMachineModuleSlotLimit(m: CapytorioMachine): number {
    const v = m.variantItemId;
    if (v) {
      const catalogSlots = CAPYTORIO_ENTITY_CATALOG[v]?.moduleSlots;
      if (typeof catalogSlots === 'number' && Number.isFinite(catalogSlots)) {
        return Math.max(0, Math.floor(catalogSlots));
      }
      if (v === 'cryogenic_plant') {
        return 8;
      }
      if (v === 'electromagnetic_plant') {
        return 5;
      }
      if (
        v === 'rocket_silo' ||
        v === 'recycler' ||
        v === 'assembling_machine_3' ||
        v === 'foundry' ||
        v === 'big_mining_drill' ||
        v === 'biochamber' ||
        v === 'biolab'
      ) {
        return 4;
      }
      if (v === 'electric_mining_drill' || v === 'oil_refinery' || v === 'chemical_plant') return 3;
      if (
        v === 'beacon' ||
        v === 'assembling_machine_2' ||
        v === 'electric_furnace' ||
        v === 'centrifuge' ||
        v === 'pumpjack' ||
        v === 'lab' ||
        v === 'crusher'
      ) {
        return 2;
      }
      if (
        v === 'assembling_machine_1' ||
        v === 'stone_furnace' ||
        v === 'steel_furnace' ||
        v === 'burner_mining_drill' ||
        v === 'offshore_pump' ||
        v === 'radar'
      ) {
        return 0;
      }
    }
    if (
      m.type === 'assembler' ||
      m.type === 'furnace' ||
      (m.type === 'drill' && v !== 'offshore_pump') ||
      (m.type === 'lab' && v !== 'radar')
    ) {
      return 2;
    }
    return 0;
  }

  public canRecipeAcceptProductivity(recipeId: CapytorioRecipeId | undefined): boolean {
    if (!recipeId) return false;
    const rec = RECIPE_BY_ID.get(recipeId);
    return rec?.allowProductivity === true;
  }

  public canRecipeAcceptQuality(recipeId: CapytorioRecipeId | undefined): boolean {
    if (!recipeId) return true;
    if (isAsteroidReprocessingRecipe(recipeId)) return false;
    const rec = RECIPE_BY_ID.get(recipeId);
    return rec?.allowQuality !== false;
  }

  public consumeLastModuleEjectionNotice(): string | null {
    const notice = this.lastModuleEjectionNotice;
    this.lastModuleEjectionNotice = null;
    return notice;
  }

  private ejectModuleFromMachine(
    m: CapytorioMachine,
    moduleKey: CapytorioItemId
  ): 'pocket' | 'hub' | 'deck' {
    if (this.surfaceId.startsWith('space_platform')) {
      for (const other of this.machines.values()) {
        if (other.variantItemId === 'space_platform_hub') {
          let totalStored = 0;
          for (const k in other.outputBuffer) {
            totalStored += other.outputBuffer[k] ?? 0;
          }
          if (totalStored < 5000) {
            other.outputBuffer[moduleKey] = (other.outputBuffer[moduleKey] ?? 0) + 1;
            return 'hub';
          }
          break;
        }
      }
      const lx = (m.gx + 0.5) * CAPYTORIO_TILE_SIZE;
      const lz = (m.gz + 0.5) * CAPYTORIO_TILE_SIZE;
      this.spawnProtectedRecoveryItem(moduleKey, lx, lz);
      return 'deck';
    }
    this.addPocketItem(moduleKey, 1);
    return 'pocket';
  }

  private getModuleInstallRestrictionReason(
    m: CapytorioMachine,
    baseModuleId: string
  ): string | null {
    const isProd = baseModuleId.startsWith('productivity_');
    const isQual = baseModuleId.startsWith('quality_');
    if (m.variantItemId === 'beacon' && (isProd || isQual)) {
      return 'Beacons only accept Speed and Efficiency modules';
    }
    if (m.variantItemId === 'recycler' && isProd) {
      return 'Recyclers do not accept Productivity modules';
    }
    if (m.type === 'assembler' && m.recipeId) {
      if (isQual && !this.canRecipeAcceptQuality(m.recipeId)) {
        return 'Quality modules cannot be used in Asteroid reprocessing recipes';
      }
      if (isProd && !this.canRecipeAcceptProductivity(m.recipeId)) {
        const recName = RECIPE_BY_ID.get(m.recipeId)?.name ?? m.recipeId;
        return `Productivity modules can only be used on intermediate recipes (${recName} is not eligible)`;
      }
    }
    return null;
  }

  public installModuleOnMachine(
    gx: number,
    gz: number,
    moduleItemId: CapytorioItemId,
    quality?: CapytorioQualityId
  ): { ok: boolean; reason?: string } {
    const decoded = decodeQualityItemKey(moduleItemId, _qualityDecodeScratch);
    const resolvedQuality = quality
      ? normalizeCapytorioQuality(quality)
      : decoded.quality;
    const encodedKey = encodeQualityItemKey(decoded.itemId as CapytorioItemId, resolvedQuality);
    if (!isCapytorioModuleItem(encodedKey)) {
      return { ok: false, reason: 'Item is not a supported factory module' };
    }
    const m = this.getMachineAt(gx, gz);
    if (!m) {
      return { ok: false, reason: 'No building at target tile' };
    }
    const restriction = this.getModuleInstallRestrictionReason(m, decoded.itemId);
    if (restriction) {
      return { ok: false, reason: restriction };
    }
    const limit = this.getMachineModuleSlotLimit(m);
    if (limit <= 0) {
      return { ok: false, reason: 'This building does not accept upgrade modules' };
    }
    if (!m.modules) m.modules = [];
    if (m.modules.length >= limit) {
      return { ok: false, reason: `All ${limit} module slots are full` };
    }
    if (!this.freeBuildMode) {
      if (this.getPocketItemCount(encodedKey) < 1) {
        return { ok: false, reason: `No ${getCapytorioItemMeta(encodedKey).name} in pocket` };
      }
      this.consumePocketItem(encodedKey, 1);
    }
    m.modules.push(encodedKey);
    this.powerDirty = true;
    this.topologyRevision++;
    this.recomputePowerMetrics();
    return { ok: true };
  }

  public removeModuleFromMachine(gx: number, gz: number, slotIndex: number): CapytorioItemId | null {
    const m = this.getMachineAt(gx, gz);
    if (!m || !m.modules || slotIndex < 0 || slotIndex >= m.modules.length) return null;
    const [removed] = m.modules.splice(slotIndex, 1);
    if (removed) {
      this.addPocketItem(removed, 1);
      this.powerDirty = true;
      this.topologyRevision++;
      this.recomputePowerMetrics();
    }
    return removed ?? null;
  }

  /**
   * Computes combined speed, power, productivity, and quality modifiers for a machine from its
   * Quality tier, socketed modules (each scaled by its own decoded quality tier), nearby placed
   * Beacons (Factorio 2.0 diminishing returns `1.5 / sqrt(n)`), and maintenance overclock.
   * Writes into `out` with zero heap allocations when supplied.
   */
  public computeMachineModuleModifiers(
    m: CapytorioMachine,
    out: CapytorioModuleModifiers = { speedMult: 1, powerMult: 1, prodBonus: 0, qualityBonus: 0 }
  ): CapytorioModuleModifiers {
    out.speedMult = 1.0;
    out.powerMult = 1.0;
    out.prodBonus = 0.0;
    out.qualityBonus = 0.0;

    const machineQuality = normalizeCapytorioQuality(m.quality);
    if (m.modules && m.modules.length > 0) {
      for (let i = 0; i < m.modules.length; i++) {
        accumulateSingleModuleEffect(m.modules[i], 1.0, out, 'normal');
      }
    }

    // Apply aura from nearby placed Beacons using Factorio 2.0 1.5/sqrt(n) profile (9x9 square supply area, zero alloc)
    if (m.variantItemId !== 'beacon' && this.getMachineModuleSlotLimit(m) > 0) {
      this.ensureMachineList();
      const mFp = this.getMachineFootprint(m);
      let affectingBeacons = 0;
      for (let i = 0; i < this.beaconStepList.length; i++) {
        const other = this.beaconStepList[i];
        if (!other.modules || other.modules.length === 0) continue;
        const bFp = this.getMachineFootprint(other);
        if (
          doesBeaconCoverMachine(
            other.gx,
            other.gz,
            bFp.width,
            bFp.height,
            m.gx,
            m.gz,
            mFp.width,
            mFp.height
          )
        ) {
          affectingBeacons++;
        }
      }
      if (affectingBeacons > 0) {
        for (let i = 0; i < this.beaconStepList.length; i++) {
          const other = this.beaconStepList[i];
          if (!other.modules || other.modules.length === 0) continue;
          const bFp = this.getMachineFootprint(other);
          if (
            doesBeaconCoverMachine(
              other.gx,
              other.gz,
              bFp.width,
              bFp.height,
              m.gx,
              m.gz,
              mFp.width,
              mFp.height
            )
          ) {
            const beaconScale = computeFactorio20BeaconTransmissionScale(
              affectingBeacons,
              normalizeCapytorioQuality(other.quality)
            );
            for (let j = 0; j < other.modules.length; j++) {
              const bMod = other.modules[j];
              const bDecoded = decodeQualityItemKey(bMod, _qualityDecodeScratch);
              // Beacons transmit speed & efficiency only (canonical Factorio 2.0/2.1 rule),
              // scaling each module by its own quality tier while beacon quality scales transmission efficiency.
              if (bDecoded.itemId.startsWith('speed_') || bDecoded.itemId.startsWith('efficiency_')) {
                accumulateSingleModuleEffect(bMod, beaconScale, out, 'normal');
              }
            }
          }
        }
      }
    }

    if ((m.overclockTimer ?? 0) > 0) {
      out.speedMult += 0.2;
    }

    // Machine quality multiplies effective crafting/mining speed by +30%/level (level 0,1,2,3,5)
    const qualitySpeedMult = getCapytorioQualityInfo(machineQuality).statMultiplier;
    out.speedMult *= qualitySpeedMult;

    if (out.speedMult < 0.2) out.speedMult = 0.2;
    if (out.powerMult < 0.2) out.powerMult = 0.2; // Factorio -80% power floor
    if (out.prodBonus < 0) out.prodBonus = 0;
    if (out.prodBonus > 3.0) out.prodBonus = 3.0; // Factorio 2.0 +300% productivity cap
    if (out.qualityBonus < 0) out.qualityBonus = 0;
    if (out.qualityBonus > 1.0) out.qualityBonus = 1.0;
    return out;
  }

  public configureTrainStopAt(
    gx: number,
    gz: number,
    stationName?: string,
    stationLimit?: number,
    stationColor?: FactorioRgbaColor,
    stationPriority?: number
  ): boolean {
    if (!this.railNetwork) return false;
    const stop = this.railNetwork.getTrainStopAt(gx, gz);
    if (!stop) return false;
    let colorHex: number | undefined;
    if (stationColor) {
      const r = Math.max(0, Math.min(255, Math.round(stationColor.r <= 1 ? stationColor.r * 255 : stationColor.r)));
      const g = Math.max(0, Math.min(255, Math.round(stationColor.g <= 1 ? stationColor.g * 255 : stationColor.g)));
      const b = Math.max(0, Math.min(255, Math.round(stationColor.b <= 1 ? stationColor.b * 255 : stationColor.b)));
      colorHex = (r << 16) | (g << 8) | b;
    }
    return this.railNetwork.setTrainStopConfig(stop.id, {
      ...(stationName ? { name: stationName } : {}),
      ...(typeof stationLimit === 'number' ? { trainLimit: stationLimit } : {}),
      ...(typeof stationPriority === 'number' ? { priority: stationPriority } : {}),
      ...(colorHex !== undefined ? { colorHex } : {}),
    });
  }

  private resolvePendingGhostWires(): number {
    const pending = this.botNetwork.pendingGhostWires;
    if (pending.length === 0) return 0;
    let connected = 0;
    for (let i = pending.length - 1; i >= 0; i--) {
      const w = pending[i];
      const mA = this.getMachineAt(w.fromGx, w.fromGz);
      const mB = this.getMachineAt(w.toGx, w.toGz);
      if (!mA || !mB) continue;
      if (this.connectCircuitWireAt(w.fromGx, w.fromGz, w.toGx, w.toGz, w.color, w.fromConnector, w.toConnector)) {
        connected++;
      }
      pending.splice(i, 1);
    }
    return connected;
  }

  private buildConstructionGhost(ghost: BotConstructionGhost): boolean {
    const snap = ghost.configSnapshot;
    const resolvedFlipped = ghost.flipped ?? snap?.flipped;
    const resolvedQuality = ghost.quality ?? snap?.quality;
    const resolvedRecipeId = (ghost.recipeId ?? snap?.recipeId) as CapytorioRecipeId | undefined;
    const res = this.placeMachine(
      ghost.toolId,
      ghost.gx,
      ghost.gz,
      ghost.dir,
      resolvedRecipeId,
      resolvedFlipped,
      resolvedQuality
    );
    if (!res.ok || !res.machine) return false;
    const m = res.machine;
    if (m.type === 'assembler' && resolvedRecipeId && m.recipeId !== resolvedRecipeId) {
      this.setAssemblerRecipeAt(ghost.gx, ghost.gz, resolvedRecipeId);
    }
    if (snap) {
      this.applyConfigSnapshotToMachine(m, {
        ...snap,
        ...(resolvedFlipped !== undefined ? { flipped: resolvedFlipped } : {}),
        ...(resolvedQuality !== undefined ? { quality: resolvedQuality } : {}),
      });
      if (snap.modules && snap.modules.length > 0) {
        this.reinstallModulesFromPocket(m, snap.modules, snap.moduleQualities);
      }
      if (
        ghost.toolId === 'train_stop' &&
        (snap.stationName || snap.stationLimit !== undefined || snap.stationColor)
      ) {
        this.configureTrainStopAt(
          ghost.gx,
          ghost.gz,
          snap.stationName,
          snap.stationLimit,
          snap.stationColor
        );
      }
    }
    this.resolvePendingGhostWires();
    return true;
  }

  private upgradeMachinePreservingState(
    machineId: number,
    toVariant: CapytorioItemId,
    toQuality?: CapytorioQualityId
  ): boolean {
    let target: CapytorioMachine | null = null;
    for (const m of this.machines.values()) {
      if (m.id === machineId) {
        target = m;
        break;
      }
    }
    if (!target) return false;
    const resolvedQuality = normalizeCapytorioQuality(toQuality ?? target.quality);
    const neededKey = encodeQualityItemKey(toVariant, resolvedQuality);
    if (!this.freeBuildMode && this.getPocketItemCount(neededKey) < 1) return false;

    const gx = target.gx;
    const gz = target.gz;
    const dir = target.dir;
    const rec = target.recipeId;
    const flipped = target.flipped;
    const beforeSnap = this.snapshotMachineForUndo(target);

    const savedWires: Array<{
      otherGx: number;
      otherGz: number;
      color: CircuitWireColor;
      selfConn?: FactorioWireConnectorId;
      otherConn?: FactorioWireConnectorId;
    }> = [];
    const wires = this.circuitNetwork.wires;
    for (let i = 0; i < wires.length; i++) {
      const w = wires[i];
      if (w.machineIdA === target.id || w.machineIdB === target.id) {
        const otherId = w.machineIdA === target.id ? w.machineIdB : w.machineIdA;
        let otherMachine: CapytorioMachine | null = null;
        for (const cand of this.machines.values()) {
          if (cand.id === otherId) {
            otherMachine = cand;
            break;
          }
        }
        if (otherMachine) {
          savedWires.push({
            otherGx: otherMachine.gx,
            otherGz: otherMachine.gz,
            color: w.color,
            selfConn: w.machineIdA === target.id ? w.connectorA : w.connectorB,
            otherConn: w.machineIdA === target.id ? w.connectorB : w.connectorA,
          });
        }
      }
    }

    const oldTrainStop =
      target.variantItemId === 'train_stop' && this.railNetwork
        ? this.railNetwork.getTrainStopAt(gx, gz)
        : null;

    let newMachine: CapytorioMachine | undefined;
    if (this.canFastReplaceChestAt(gx, gz, toVariant) && toVariant !== target.variantItemId) {
      const placed = this.placeMachine(toVariant, gx, gz, dir, rec, flipped, resolvedQuality);
      if (!placed.ok || !placed.machine) return false;
      newMachine = placed.machine;
    } else {
      if (this.demolishAt(gx, gz) === null) return false;
      const placed = this.placeMachine(toVariant, gx, gz, dir, rec, flipped, resolvedQuality);
      if (!placed.ok || !placed.machine) return false;
      newMachine = placed.machine;
    }

    if (newMachine.type === 'assembler' && rec && newMachine.recipeId !== rec) {
      this.setAssemblerRecipeAt(gx, gz, rec);
    }
    this.applyConfigSnapshotToMachine(newMachine, {
      ...beforeSnap,
      quality: resolvedQuality,
    });
    if (beforeSnap.modules && beforeSnap.modules.length > 0) {
      this.reinstallModulesFromPocket(newMachine, beforeSnap.modules);
    }
    if (oldTrainStop && newMachine.variantItemId === 'train_stop' && this.railNetwork) {
      const newStop = this.railNetwork.getTrainStopAt(gx, gz);
      if (newStop) {
        this.railNetwork.setTrainStopConfig(newStop.id, {
          name: oldTrainStop.name,
          trainLimit: oldTrainStop.trainLimit,
          colorHex: oldTrainStop.colorHex,
        });
      }
    }
    for (let i = 0; i < savedWires.length; i++) {
      const sw = savedWires[i];
      this.connectCircuitWireAt(gx, gz, sw.otherGx, sw.otherGz, sw.color, sw.selfConn, sw.otherConn);
    }
    return true;
  }

  public setSelectedRecipeQuality(quality: CapytorioQualityId): void {
    this.selectedRecipeQuality = normalizeCapytorioQuality(quality);
  }

  public setMachineRecipeQualityAt(gx: number, gz: number, quality: CapytorioQualityId): boolean {
    const m = this.getMachineAt(gx, gz);
    if (!m || m.type !== 'assembler') return false;
    m.recipeQuality = normalizeCapytorioQuality(quality);
    return true;
  }

  private resolveCircuitEndpointAt(
    gx: number,
    gz: number,
    color: CircuitWireColor
  ): { id: number; gx: number; gz: number } | null {
    const m = this.getMachineAt(gx, gz);
    if (m) return { id: m.id, gx: m.gx, gz: m.gz };
    if (color !== 'copper' && this.railNetwork) {
      const stop = this.railNetwork.getTrainStopAt(gx, gz);
      if (stop) {
        return { id: railStopCircuitId(stop.id), gx: stop.gx, gz: stop.gz };
      }
    }
    return null;
  }

  public connectCircuitWireAt(
    gxA: number,
    gzA: number,
    gxB: number,
    gzB: number,
    color: CircuitWireColor,
    connectorA?: FactorioWireConnectorId,
    connectorB?: FactorioWireConnectorId
  ): boolean {
    const a = this.resolveCircuitEndpointAt(gxA, gzA, color);
    const b = this.resolveCircuitEndpointAt(gxB, gzB, color);
    if (!a || !b) return false;
    if (a.id === b.id && (connectorA === undefined || connectorB === undefined || connectorA === connectorB)) {
      return false;
    }
    const dist = Math.hypot(a.gx - b.gx, a.gz - b.gz);
    if (dist > 32) return false;
    const ok = this.circuitNetwork.connectWire(a.id, b.id, color, connectorA, connectorB);
    if (ok) {
      this.topologyRevision++;
      if (color === 'copper') {
        this.electricNetwork.markDirty();
      }
      if (hasSimLabObserver()) {
        notifySimLabAction(
          'connect_wire',
          this,
          `Connect ${color} wire (${a.gx},${a.gz}) -> (${b.gx},${b.gz})`,
          a.gx,
          a.gz,
          { gxA: a.gx, gzA: a.gz, gxB: b.gx, gzB: b.gz, color, connectorA, connectorB }
        );
      }
    }
    return ok;
  }

  public disconnectCircuitWireAt(
    gxA: number,
    gzA: number,
    gxB: number,
    gzB: number,
    color: CircuitWireColor,
    connectorA?: FactorioWireConnectorId,
    connectorB?: FactorioWireConnectorId
  ): boolean {
    const a = this.resolveCircuitEndpointAt(gxA, gzA, color);
    const b = this.resolveCircuitEndpointAt(gxB, gzB, color);
    if (!a || !b) return false;
    const ok = this.circuitNetwork.disconnectWire(a.id, b.id, color, connectorA, connectorB);
    if (ok) {
      this.topologyRevision++;
      if (color === 'copper') {
        this.electricNetwork.markDirty();
      }
    }
    return ok;
  }

  public setMachineCircuitConfigAt(
    gx: number,
    gz: number,
    patch: {
      constantConfig?: ConstantCombinatorConfig;
      arithmeticConfig?: ArithmeticCombinatorConfig;
      deciderConfig?: DeciderCombinatorConfig;
      selectorConfig?: SelectorCombinatorConfig;
      circuitBehavior?: EntityCircuitBehavior;
      powerSwitchClosed?: boolean;
      speakerConfig?: SpeakerConfig;
      displayPanelConfig?: DisplayPanelConfig;
    }
  ): boolean {
    const m = this.getMachineAt(gx, gz);
    if (!m) return false;
    if (patch.constantConfig !== undefined) m.constantConfig = patch.constantConfig;
    if (patch.arithmeticConfig !== undefined) m.arithmeticConfig = patch.arithmeticConfig;
    if (patch.deciderConfig !== undefined) m.deciderConfig = patch.deciderConfig;
    if (patch.selectorConfig !== undefined) m.selectorConfig = patch.selectorConfig;
    if (patch.circuitBehavior !== undefined) m.circuitBehavior = patch.circuitBehavior;
    if (patch.powerSwitchClosed !== undefined) {
      m.powerSwitchClosed = patch.powerSwitchClosed;
      this.electricNetwork.markDirty();
    }
    if (patch.speakerConfig !== undefined) m.speakerConfig = patch.speakerConfig;
    if (patch.displayPanelConfig !== undefined) {
      m.displayPanelConfig = patch.displayPanelConfig;
      m.activeDisplayIcon = patch.displayPanelConfig.iconItemId;
      m.activeDisplayLabel = patch.displayPanelConfig.label;
    }
    this.circuitNetwork.markDirty();
    this.topologyRevision++;
    if (hasSimLabObserver()) {
      notifySimLabAction(
        'set_circuit',
        this,
        `Configure circuit on ${m.variantItemId ?? m.type} at (${m.gx}, ${m.gz})`,
        m.gx,
        m.gz
      );
    }
    return true;
  }

  public togglePowerSwitchAt(gx: number, gz: number): boolean | null {
    const m = this.getMachineAt(gx, gz);
    if (!m || m.variantItemId !== 'power_switch') return null;
    const nextClosed = m.powerSwitchClosed === false;
    m.powerSwitchClosed = nextClosed;
    this.electricNetwork.markDirty();
    this.topologyRevision++;
    return nextClosed;
  }

  public triggerSpeakerTestAt(gx: number, gz: number): SpeakerAlertEvent | null {
    const m = this.getMachineAt(gx, gz);
    if (!m || m.variantItemId !== 'programmable_speaker') return null;
    return this.circuitNetwork.triggerSpeakerTest(m.id, m.gx, m.gz, m.speakerConfig);
  }

  public drainSpeakerEvents(out: SpeakerAlertEvent[] = []): SpeakerAlertEvent[] {
    return this.circuitNetwork.drainSpeakerEvents(out);
  }

  public setLogisticChestConfigAt(gx: number, gz: number, config: LogisticChestConfig): boolean {
    const m = this.getMachineAt(gx, gz);
    if (!m) return false;
    m.logisticConfig = config;
    this.topologyRevision++;
    if (hasSimLabObserver()) {
      notifySimLabAction(
        'set_logistics',
        this,
        `Configure logistic chest at (${m.gx}, ${m.gz})`,
        m.gx,
        m.gz
      );
    }
    return true;
  }

  public applyDeconstructionPlanner(
    minGx: number,
    minGz: number,
    maxGx: number,
    maxGz: number,
    filter?: DeconstructionPlannerFilter
  ): number {
    this.ensureMachineList();
    return this.botNetwork.applyDeconstructionPlanner(
      this.machineStepList,
      Math.min(minGx, maxGx),
      Math.min(minGz, maxGz),
      Math.max(minGx, maxGx),
      Math.max(minGz, maxGz),
      filter
    );
  }

  public applyUpgradePlanner(
    minGx: number,
    minGz: number,
    maxGx: number,
    maxGz: number,
    mappings: ReadonlyArray<UpgradePlannerMapping>
  ): number {
    this.ensureMachineList();
    const x0 = Math.min(minGx, maxGx);
    const z0 = Math.min(minGz, maxGz);
    const x1 = Math.max(minGx, maxGx);
    const z1 = Math.max(minGz, maxGz);
    const machineMarks = this.botNetwork.applyUpgradePlanner(
      this.machineStepList,
      x0,
      z0,
      x1,
      z1,
      mappings
    );
    const railMarks = this.railNetwork
      ? this.railNetwork.markRollingStockUpgradeInBox(x0, z0, x1, z1, mappings)
      : 0;
    return machineMarks + railMarks;
  }

  public upgradeRollingStockCarWithEconomy(
    trainId: number,
    carId: number,
    targetQuality: CapytorioQualityId
  ): boolean {
    const rn = this.railNetwork;
    if (!rn) return false;
    const train = rn.getTrainById(trainId);
    if (!train || Math.abs(train.speedMps) > 0.15) return false;
    let targetCar: CapytorioRollingStockCarState | null = null;
    for (let c = 0; c < train.cars.length; c++) {
      if (train.cars[c].id === carId) {
        targetCar = train.cars[c];
        break;
      }
    }
    if (!targetCar) return false;

    const resolvedQuality = normalizeCapytorioQuality(targetQuality);
    const neededKey = encodeQualityItemKey(targetCar.kind, resolvedQuality);

    if (!this.freeBuildMode) {
      if (this.getPocketItemCount(neededKey) >= 1) {
        this.consumePocketItem(neededKey, 1);
      } else {
        // Also allow Beeport worker bees to pull replacement quality rolling stock from logistic chests
        let pulledFromChest = false;
        for (let i = 0; i < this.machineStepList.length; i++) {
          const chest = this.machineStepList[i];
          if (!isLogisticChestVariant(chest.variantItemId)) continue;
          const avail = Math.floor(chest.outputBuffer[neededKey] ?? 0);
          if (avail >= 1) {
            if (avail <= 1) delete chest.outputBuffer[neededKey];
            else chest.outputBuffer[neededKey] = avail - 1;
            pulledFromChest = true;
            break;
          }
        }
        if (!pulledFromChest) return false;
      }
    }

    const swapped = rn.upgradeRollingStockCarInPlace(trainId, carId, resolvedQuality);
    if (!swapped) {
      if (!this.freeBuildMode) {
        this.addPocketItem(neededKey, 1);
      }
      return false;
    }

    if (!this.freeBuildMode) {
      const refundKey = encodeQualityItemKey(swapped.kind, swapped.oldQuality);
      this.addPocketItem(refundKey, 1);
    }
    this.topologyRevision++;
    return true;
  }

  public equipArmor(armorId: ArmorVariantId | null, quality?: CapytorioQualityId): boolean {
    if (armorId === null) {
      if (this.equipmentGrid.armorId) {
        this.addPocketItem(
          encodeQualityItemKey(this.equipmentGrid.armorId, this.equipmentGrid.armorQuality),
          1
        );
      }
      for (let i = 0; i < this.equipmentGrid.modules.length; i++) {
        const mod = this.equipmentGrid.modules[i];
        this.addPocketItem(encodeQualityItemKey(mod.id, mod.quality), 1);
      }
      this.equipmentGrid.armorId = null;
      this.equipmentGrid.armorQuality = undefined;
      this.equipmentGrid.modules.length = 0;
      this.equipmentGrid.storedEnergyMj = 0;
      stepPersonalEquipmentGrid(this.equipmentGrid, 0, this.solarOutput01, this.equipmentEffects);
      return true;
    }
    const normQuality = normalizeCapytorioQuality(quality);
    const equipKey = encodeQualityItemKey(armorId, normQuality);
    if (!this.freeBuildMode) {
      if (this.getPocketItemCount(equipKey) < 1) return false;
      this.consumePocketItem(equipKey, 1);
    }
    if (this.equipmentGrid.armorId) {
      this.addPocketItem(
        encodeQualityItemKey(this.equipmentGrid.armorId, this.equipmentGrid.armorQuality),
        1
      );
    }
    // Refund any modules that no longer fit if swapping to a smaller grid
    const prevModules = this.equipmentGrid.modules.splice(0);
    this.equipmentGrid.armorId = armorId;
    this.equipmentGrid.armorQuality = normQuality !== 'normal' ? normQuality : undefined;
    for (let i = 0; i < prevModules.length; i++) {
      const mod = prevModules[i];
      if (canPlaceEquipmentInGrid(this.equipmentGrid, mod.id, mod.x, mod.y)) {
        this.equipmentGrid.modules.push(mod);
      } else {
        this.addPocketItem(encodeQualityItemKey(mod.id, mod.quality), 1);
      }
    }
    stepPersonalEquipmentGrid(this.equipmentGrid, 0, this.solarOutput01, this.equipmentEffects);
    return true;
  }

  public installEquipmentModule(
    moduleId: EquipmentItemId,
    x: number,
    y: number,
    quality?: CapytorioQualityId
  ): boolean {
    if (!canPlaceEquipmentInGrid(this.equipmentGrid, moduleId, x, y)) return false;
    if (!this.freeBuildMode) {
      const key = encodeQualityItemKey(moduleId, quality);
      if (this.getPocketItemCount(key) < 1) return false;
      this.consumePocketItem(key, 1);
    }
    this.equipmentGrid.modules.push({ id: moduleId, x, y, quality: normalizeCapytorioQuality(quality) });
    stepPersonalEquipmentGrid(this.equipmentGrid, 0, this.solarOutput01, this.equipmentEffects);
    return true;
  }

  public installEquipmentModuleAutoFit(
    moduleId: EquipmentItemId,
    quality?: CapytorioQualityId
  ): boolean {
    if (!this.equipmentGrid.armorId || !isEquipmentItemId(moduleId)) return false;
    const dims = getQualityEquipmentGridDimensions(
      this.equipmentGrid.armorId,
      this.equipmentGrid.armorQuality
    );
    if (!(dims.width > 0) || !(dims.height > 0)) return false;
    const fit = findFirstFitInRectGrid(
      dims.width,
      dims.height,
      this.equipmentGrid.modules,
      moduleId,
      this.equipmentFitScratch
    );
    if (!fit) return false;
    return this.installEquipmentModule(moduleId, fit.x, fit.y, quality);
  }

  public removeEquipmentModule(x: number, y?: number): EquipmentItemId | null {
    let idx = -1;
    if (y === undefined) {
      if (Number.isInteger(x) && x >= 0 && x < this.equipmentGrid.modules.length) {
        idx = x;
      }
    } else {
      for (let i = 0; i < this.equipmentGrid.modules.length; i++) {
        const m = this.equipmentGrid.modules[i];
        if (m.x === x && m.y === y) {
          idx = i;
          break;
        }
        const spec = EQUIPMENT_GRID_SPECS[m.id];
        if (
          spec &&
          x >= m.x &&
          x < m.x + spec.width &&
          y >= m.y &&
          y < m.y + spec.height
        ) {
          idx = i;
          break;
        }
      }
    }
    if (idx < 0) return null;
    const [removed] = this.equipmentGrid.modules.splice(idx, 1);
    if (removed) {
      this.addPocketItem(encodeQualityItemKey(removed.id, removed.quality), 1);
      stepPersonalEquipmentGrid(this.equipmentGrid, 0, this.solarOutput01, this.equipmentEffects);
      return removed.id;
    }
    return null;
  }

  public getHeroWalkSpeedMultiplierFromEquipment(): number {
    return this.equipmentEffects.walkSpeedMultiplier || 1.0;
  }

  public isHeroBeltImmune(): boolean {
    return this.equipmentEffects.beltImmunityActive;
  }

  public isHeroJetpackHoverActive(): boolean {
    return Boolean(this.equipmentEffects.jetpackHoverActive);
  }

  public isNightVisionActive(): boolean {
    if (this.equipmentEffects.nightVisionActive) return true;
    const embarked = this.vehicleSystem?.getEmbarkedVehicle();
    if (embarked && this.vehicleSystem) {
      return this.vehicleSystem.isVehicleNightVisionActive(embarked.id);
    }
    return false;
  }

  public getHeroToolbeltBonusSlots(): number {
    return this.equipmentEffects.toolbeltBonusSlots ?? 0;
  }

  /**
   * Absorbs a non-lethal hero shock/stun (e.g., Zappy World lightning crackle or playful dog bump)
   * using personal Energy Shield MK1/MK2 HP. Returns true when fully absorbed.
   */
  public absorbHeroShockOrStun(damagePoints: number): boolean {
    if (!Number.isFinite(damagePoints) || damagePoints <= 0) return false;
    const cur = this.equipmentGrid.shieldHp ?? 0;
    if (cur <= 0) return false;
    if (cur >= damagePoints) {
      this.equipmentGrid.shieldHp = cur - damagePoints;
      this.equipmentEffects.shieldHp = this.equipmentGrid.shieldHp;
      return true;
    }
    this.equipmentGrid.shieldHp = 0;
    this.equipmentEffects.shieldHp = 0;
    return false;
  }

  private findNearestAnyPlanetDog(
    lx: number,
    lz: number,
    maxRangeMeters: number
  ): {
    planet: 'capys_world' | 'lava_world' | 'swamp_world';
    dogId: number;
    lx: number;
    lz: number;
    distMeters: number;
  } | null {
    let bestDistSq = maxRangeMeters * maxRangeMeters;
    let found = false;
    let bestPlanet: 'capys_world' | 'lava_world' | 'swamp_world' = 'capys_world';
    let bestId = -1;
    let bestLx = 0;
    let bestLz = 0;

    const ds = this.sausageDogSystem;
    if (ds) {
      const nFound = ds.getNearestDogForBoop(
        lx,
        lz,
        maxRangeMeters / CAPYTORIO_TILE_SIZE,
        this.dogBoopNearestScratch
      );
      if (nFound) {
        const dMeters = nFound.distTiles * CAPYTORIO_TILE_SIZE;
        const dSq = dMeters * dMeters;
        if (dSq <= bestDistSq) {
          bestDistSq = dSq;
          found = true;
          bestPlanet = 'capys_world';
          bestId = nFound.dogId;
          bestLx = nFound.lx;
          bestLz = nFound.lz;
        }
      }
    }

    const vk = this.lavaWorldKernel;
    if (vk) {
      const lavaDogs = vk.listActiveLavaDogs();
      for (let i = 0; i < lavaDogs.length; i++) {
        const d = lavaDogs[i];
        if (d.state === 'retreating') continue;
        const dx = d.lx - lx;
        const dz = d.lz - lz;
        const dSq = dx * dx + dz * dz;
        if (dSq <= bestDistSq) {
          bestDistSq = dSq;
          found = true;
          bestPlanet = 'lava_world';
          bestId = d.id;
          bestLx = d.lx;
          bestLz = d.lz;
        }
      }
    }

    const gk = this.swampWorldKernel;
    if (gk) {
      const swampDogs = gk.listActiveSwampDogs();
      for (let i = 0; i < swampDogs.length; i++) {
        const d = swampDogs[i];
        if (d.state === 'retreating') continue;
        const dx = d.lx - lx;
        const dz = d.lz - lz;
        const dSq = dx * dx + dz * dz;
        if (dSq <= bestDistSq) {
          bestDistSq = dSq;
          found = true;
          bestPlanet = 'swamp_world';
          bestId = d.id;
          bestLx = d.lx;
          bestLz = d.lz;
        }
      }
    }

    if (!found) return null;
    this.anyPlanetDogTargetScratch.planet = bestPlanet;
    this.anyPlanetDogTargetScratch.dogId = bestId;
    this.anyPlanetDogTargetScratch.lx = bestLx;
    this.anyPlanetDogTargetScratch.lz = bestLz;
    this.anyPlanetDogTargetScratch.distMeters = Math.sqrt(bestDistSq);
    return this.anyPlanetDogTargetScratch;
  }

  private applyUnifiedDamageToDogById(
    dogId: number,
    hintLx: number,
    hintLz: number,
    rawDamage: number,
    damageType: 'physical' | 'laser' | 'fire' | 'electric' | 'explosion'
  ): boolean {
    if (this.sausageDogSystem) {
      const dogs = this.sausageDogSystem.getActiveDogs();
      for (let i = 0; i < dogs.length; i++) {
        const d = dogs[i];
        if (d.id === dogId && Math.abs(d.lx - hintLx) <= 4 && Math.abs(d.lz - hintLz) <= 4) {
          this.sausageDogSystem.applyTurretDamage(dogId, rawDamage, damageType, this.dogStepCtx);
          return true;
        }
      }
    }
    if (this.lavaWorldKernel) {
      const lavaDogs = this.lavaWorldKernel.listActiveLavaDogs();
      for (let i = 0; i < lavaDogs.length; i++) {
        if (lavaDogs[i].id === dogId) {
          this.lavaWorldKernel.damageLavaDog(this, dogId, rawDamage, damageType);
          return true;
        }
      }
    }
    if (this.swampWorldKernel) {
      const swampDogs = this.swampWorldKernel.listActiveSwampDogs();
      for (let i = 0; i < swampDogs.length; i++) {
        if (swampDogs[i].id === dogId) {
          this.swampWorldKernel.damageSwampDog(this, dogId, rawDamage, damageType);
          return true;
        }
      }
    }
    // Fallback: try Capys World directly if coordinates shifted slightly between find & fire
    if (this.sausageDogSystem) {
      const dogs = this.sausageDogSystem.getActiveDogs();
      for (let i = 0; i < dogs.length; i++) {
        if (dogs[i].id === dogId) {
          this.sausageDogSystem.applyTurretDamage(dogId, rawDamage, damageType, this.dogStepCtx);
          return true;
        }
      }
    }
    return false;
  }

  private applyRadialNonLethalBurst(
    centerLx: number,
    centerLz: number,
    radiusMeters: number,
    rawDamage: number,
    damageType: 'physical' | 'laser' | 'fire' | 'electric' | 'explosion',
    excludeDogId: number | null = null
  ): number {
    const rSq = radiusMeters * radiusMeters;
    let affected = 0;

    if (this.sausageDogSystem) {
      this.radialSplashIdsScratch.length = 0;
      const dogs = this.sausageDogSystem.getActiveDogs();
      for (let i = 0; i < dogs.length; i++) {
        const d = dogs[i];
        if (d.id === excludeDogId || d.state === 'sleeping' || d.state === 'underground') continue;
        const dx = d.lx - centerLx;
        const dz = d.lz - centerLz;
        if (dx * dx + dz * dz <= rSq) {
          this.radialSplashIdsScratch.push(d.id);
        }
      }
      for (let i = 0; i < this.radialSplashIdsScratch.length; i++) {
        this.sausageDogSystem.applyTurretDamage(
          this.radialSplashIdsScratch[i],
          rawDamage,
          damageType,
          this.dogStepCtx
        );
        affected++;
      }
    }

    if (this.lavaWorldKernel) {
      this.radialSplashIdsScratch.length = 0;
      const lavaDogs = this.lavaWorldKernel.listActiveLavaDogs();
      for (let i = 0; i < lavaDogs.length; i++) {
        const d = lavaDogs[i];
        if (d.id === excludeDogId || d.state === 'retreating') continue;
        const dx = d.lx - centerLx;
        const dz = d.lz - centerLz;
        if (dx * dx + dz * dz <= rSq) {
          this.radialSplashIdsScratch.push(d.id);
        }
      }
      for (let i = 0; i < this.radialSplashIdsScratch.length; i++) {
        this.lavaWorldKernel.damageLavaDog(this, this.radialSplashIdsScratch[i], rawDamage, damageType);
        affected++;
      }
    }

    if (this.swampWorldKernel) {
      this.radialSplashIdsScratch.length = 0;
      const swampDogs = this.swampWorldKernel.listActiveSwampDogs();
      for (let i = 0; i < swampDogs.length; i++) {
        const d = swampDogs[i];
        if (d.id === excludeDogId || d.state === 'retreating') continue;
        const dx = d.lx - centerLx;
        const dz = d.lz - centerLz;
        if (dx * dx + dz * dz <= rSq) {
          this.radialSplashIdsScratch.push(d.id);
        }
      }
      for (let i = 0; i < this.radialSplashIdsScratch.length; i++) {
        this.swampWorldKernel.damageSwampDog(this, this.radialSplashIdsScratch[i], rawDamage, damageType);
        affected++;
      }
    }

    this.radialSplashIdsScratch.length = 0;
    return affected;
  }

  /**
   * Non-lethal Atomic Bomb mega-boop (35-tile radius):
   * - All Sausage Dogs (Capys World, Lava World, Swamp World) pop carried items safely onto dry land and
   *   happy-hop home to their kennels (zero lethal kills).
   * - Clears nearby wild trees and cliffs while preserving 100% of factory buildings.
   */
  public triggerAtomicMegaBoop(
    targetLx: number,
    targetLz: number
  ): { dogsAffected: number; treesCleared: number; cliffsCleared: number } {
    const radiusMeters = 35 * CAPYTORIO_TILE_SIZE;
    const dogsAffected = this.applyRadialNonLethalBurst(
      targetLx,
      targetLz,
      radiusMeters,
      1200,
      'explosion',
      null
    );
    const centerGx = Math.round(targetLx / CAPYTORIO_TILE_SIZE);
    const centerGz = Math.round(targetLz / CAPYTORIO_TILE_SIZE);
    let treesCleared = 0;
    const treeRadius = 10;
    for (let dz = -treeRadius; dz <= treeRadius && treesCleared < 28; dz++) {
      for (let dx = -treeRadius; dx <= treeRadius && treesCleared < 28; dx++) {
        if (dx * dx + dz * dz > treeRadius * treeRadius) continue;
        const gx = centerGx + dx;
        const gz = centerGz + dz;
        if (this.hasTreeAt(gx, gz) && this.harvestTreeAtForVehicle(gx, gz)) {
          treesCleared++;
        }
      }
    }
    const cliffRes = this.throwCliffExplosivesAt(centerGx, centerGz, 8, {
      freeBuild: true,
      skipItemCost: true,
    });
    return {
      dogsAffected,
      treesCleared,
      cliffsCleared: cliffRes.clearedCount,
    };
  }

  /**
   * Triggers a radial Discharge Defense pulse (8m radius) from Personal Armor or a vehicle grid
   * (inspected `vehicleId` or embarked vehicle), draining 2 MJ of equipment battery to non-lethally
   * shoo and stun nearby raiding Sausage Dogs.
   */
  public triggerDischargeDefensePulse(
    centerLx?: number,
    centerLz?: number,
    vehicleId?: number
  ): { ok: boolean; dogsAffected: number; reason?: string } {
    const targetVehicle =
      vehicleId !== undefined
        ? (this.vehicleSystem?.getVehicleById(vehicleId) ?? null)
        : (this.vehicleSystem?.getEmbarkedVehicle() ?? null);
    const useSpecificVehicle = vehicleId !== undefined;
    const personalCount = useSpecificVehicle ? 0 : (this.equipmentEffects.dischargeDefenseCount ?? 0);
    let vehicleCount = 0;
    if (targetVehicle) {
      for (let i = 0; i < targetVehicle.equipmentModules.length; i++) {
        if (targetVehicle.equipmentModules[i].moduleId === 'discharge_defense_equipment') {
          vehicleCount++;
        }
      }
    }
    const totalModules = personalCount + vehicleCount;
    if (totalModules <= 0) {
      return { ok: false, dogsAffected: 0, reason: 'Install Discharge defense in armor or vehicle grid first' };
    }
    if (this.dischargeDefenseCooldownSec > 0.001) {
      return { ok: false, dogsAffected: 0, reason: 'Discharge defense recharging' };
    }
    const energyCostMj = 2.0;
    if (!this.freeBuildMode) {
      if (!useSpecificVehicle && personalCount > 0 && this.equipmentGrid.storedEnergyMj >= energyCostMj) {
        this.equipmentGrid.storedEnergyMj = Math.max(0, this.equipmentGrid.storedEnergyMj - energyCostMj);
        this.equipmentEffects.storedEnergyMj = this.equipmentGrid.storedEnergyMj;
      } else if (targetVehicle && vehicleCount > 0 && targetVehicle.batteryEnergyMj >= energyCostMj) {
        targetVehicle.batteryEnergyMj = Math.max(0, targetVehicle.batteryEnergyMj - energyCostMj);
      } else {
        return { ok: false, dogsAffected: 0, reason: 'Need 2 MJ equipment battery energy for Discharge pulse' };
      }
    }

    const pulseLx =
      centerLx !== undefined ? centerLx : targetVehicle ? targetVehicle.lx : this.heroLx;
    const pulseLz =
      centerLz !== undefined ? centerLz : targetVehicle ? targetVehicle.lz : this.heroLz;

    this.dischargeDefenseCooldownSec = 0.5;
    const vehStats =
      targetVehicle && vehicleCount > 0 ? this.vehicleSystem?.getEquipmentStats(targetVehicle.id) : null;
    const personalRadius = useSpecificVehicle ? 0 : (this.equipmentEffects.dischargeDefenseRadiusMeters ?? 0);
    const vehicleRadius = vehStats?.dischargeDefenseRadiusMeters ?? 0;
    const radiusMeters = Math.max(8.0, personalRadius, vehicleRadius);
    const personalDmgMult =
      personalCount > 0 && (this.equipmentEffects.dischargeDefenseDamage ?? 0) > 0
        ? (this.equipmentEffects.dischargeDefenseDamage ?? 30) / 30
        : 1.0;
    const vehicleDmgMult =
      vehicleCount > 0 && (vehStats?.dischargeDefenseDamage ?? 0) > 0
        ? (vehStats!.dischargeDefenseDamage ?? 30) / 30
        : 1.0;
    const weightedModules = personalCount * personalDmgMult + vehicleCount * vehicleDmgMult;
    const damage = 65 * weightedModules * this.getWeaponDamageMultiplier('electric');
    const dogsAffected = this.applyRadialNonLethalBurst(
      pulseLx,
      pulseLz,
      radiusMeters,
      damage,
      'electric',
      null
    );
    if (this.sausageDogSystem) {
      this.sausageDogSystem.recordTurretVfx(
        'boop',
        pulseLx,
        1.1,
        pulseLz,
        pulseLx,
        1.1,
        pulseLz,
        0.32,
        0x38bdf8,
        2.4
      );
    }
    this.activeStepCallbacks?.onTurretFire?.('laser', pulseLx, pulseLz);
    return { ok: true, dogsAffected };
  }

  private clearTreesInRadiusForCombat(centerLx: number, centerLz: number, radiusTiles: number): number {
    const cgx = Math.round(centerLx / CAPYTORIO_TILE_SIZE);
    const cgz = Math.round(centerLz / CAPYTORIO_TILE_SIZE);
    const r = Math.max(1, Math.min(8, Math.round(radiusTiles)));
    const rSq = r * r;
    let cleared = 0;
    for (let dz = -r; dz <= r && cleared < 16; dz++) {
      for (let dx = -r; dx <= r && cleared < 16; dx++) {
        if (dx * dx + dz * dz > rSq) continue;
        const gx = cgx + dx;
        const gz = cgz + dz;
        if (this.hasTreeAt(gx, gz) && this.harvestTreeAtForVehicle(gx, gz)) {
          cleared++;
        }
      }
    }
    return cleared;
  }

  private applyRadialStatusAcrossActivePlanets(
    centerLx: number,
    centerLz: number,
    radiusMeters: number,
    slowdownSec: number,
    stunSec: number,
    repelSec: number
  ): number {
    const rSq = radiusMeters * radiusMeters;
    let affected = 0;

    if (this.sausageDogSystem?.applyDogStatus) {
      const dogs = this.sausageDogSystem.getActiveDogs();
      for (let i = 0; i < dogs.length; i++) {
        const d = dogs[i];
        if (d.state === 'sleeping' || d.state === 'underground') continue;
        const dx = d.lx - centerLx;
        const dz = d.lz - centerLz;
        if (dx * dx + dz * dz <= rSq) {
          this.sausageDogSystem.applyDogStatus(d.id, slowdownSec, stunSec, repelSec);
          affected++;
        }
      }
    }
    if (this.lavaWorldKernel?.applyStatusToLavaDog) {
      const lavaDogs = this.lavaWorldKernel.listActiveLavaDogs();
      for (let i = 0; i < lavaDogs.length; i++) {
        const d = lavaDogs[i];
        if (d.state === 'retreating') continue;
        const dx = d.lx - centerLx;
        const dz = d.lz - centerLz;
        if (dx * dx + dz * dz <= rSq) {
          this.lavaWorldKernel.applyStatusToLavaDog(d.id, slowdownSec, stunSec, repelSec);
          affected++;
        }
      }
    }
    if (this.swampWorldKernel?.applyStatusToSwampDog) {
      const hounds = this.swampWorldKernel.listActiveSwampDogs();
      for (let i = 0; i < hounds.length; i++) {
        const d = hounds[i];
        if (d.state === 'retreating') continue;
        const dx = d.lx - centerLx;
        const dz = d.lz - centerLz;
        if (dx * dx + dz * dz <= rSq) {
          this.swampWorldKernel.applyStatusToSwampDog(d.id, slowdownSec, stunSec, repelSec);
          affected++;
        }
      }
    }
    return affected;
  }

  private static readonly HERO_WEAPON_TABLE: Readonly<
    Record<
      CapytorioHandheldWeaponId,
      {
        cd: number;
        range: number;
        dmg: number;
        type: 'physical' | 'fire' | 'electric' | 'explosion';
        ammo: readonly CapytorioItemId[];
        splash: number;
        stun: number;
        ballistic: boolean;
        color: number;
      }
    >
  > = {
    pistol: {
      cd: 0.2,
      range: 15,
      dmg: 12,
      type: 'physical',
      ammo: ['uranium_rounds_magazine', 'piercing_rounds_magazine', 'firearm_magazine'],
      splash: 0,
      stun: 0,
      ballistic: false,
      color: 0xfef08a,
    },
    submachine_gun: {
      cd: 0.083,
      range: 18,
      dmg: 14,
      type: 'physical',
      ammo: ['uranium_rounds_magazine', 'piercing_rounds_magazine', 'firearm_magazine'],
      splash: 0,
      stun: 0,
      ballistic: false,
      color: 0xfde047,
    },
    shotgun: {
      cd: 0.65,
      range: 15,
      dmg: 60,
      type: 'physical',
      ammo: ['piercing_shotgun_shell', 'shotgun_shell'],
      splash: 3.0,
      stun: 0,
      ballistic: false,
      color: 0xfb923c,
    },
    combat_shotgun: {
      cd: 0.45,
      range: 16,
      dmg: 112,
      type: 'physical',
      ammo: ['piercing_shotgun_shell', 'shotgun_shell'],
      splash: 3.6,
      stun: 0,
      ballistic: false,
      color: 0xf97316,
    },
    flamethrower: {
      cd: 0.14,
      range: 16,
      dmg: 22,
      type: 'fire',
      ammo: ['flamethrower_ammo'],
      splash: 3.4,
      stun: 0,
      ballistic: false,
      color: 0xf97316,
    },
    rocket_launcher: {
      cd: 0.9,
      range: 36,
      dmg: 160,
      type: 'explosion',
      ammo: ['atomic_bomb', 'explosive_rocket', 'rocket'],
      splash: 6.5,
      stun: 0,
      ballistic: true,
      color: 0xef4444,
    },
    teslagun: {
      cd: 0.7,
      range: 24,
      dmg: 95,
      type: 'electric',
      ammo: ['tesla_ammo'],
      splash: 6.0,
      stun: 1.5,
      ballistic: false,
      color: 0x38bdf8,
    },
    railgun: {
      cd: 1.4,
      range: 42,
      dmg: 320,
      type: 'physical',
      ammo: ['railgun_ammo'],
      splash: 2.5,
      stun: 0.4,
      ballistic: false,
      color: 0x93c5fd,
    },
  };

  public selectHeroWeaponSlot(index: 0 | 1 | 2): void {
    this.heroWeaponLoadout.activeSlotIndex = index;
  }

  public cycleHeroWeaponSlot(): 0 | 1 | 2 {
    const start = this.heroWeaponLoadout.activeSlotIndex;
    for (let step = 1; step <= 3; step++) {
      const next = ((start + step) % 3) as 0 | 1 | 2;
      if (this.heroWeaponLoadout.slots[next].weaponId !== null) {
        this.heroWeaponLoadout.activeSlotIndex = next;
        return next;
      }
    }
    const fallback = ((start + 1) % 3) as 0 | 1 | 2;
    this.heroWeaponLoadout.activeSlotIndex = fallback;
    return fallback;
  }

  public setHeroWeaponSlot(
    index: 0 | 1 | 2,
    weaponId: CapytorioHandheldWeaponId | null,
    ammoId?: CapytorioItemId | null
  ): boolean {
    if (weaponId === null) {
      this.heroWeaponLoadout.slots[index] = { weaponId: null, ammoId: null };
      return true;
    }
    const spec = CapytorioFactoryEngine.HERO_WEAPON_TABLE[weaponId];
    if (!spec) return false;
    let resolvedAmmo: CapytorioItemId | null = null;
    if (ammoId && spec.ammo.includes(ammoId)) {
      resolvedAmmo = ammoId;
    } else {
      for (let i = 0; i < spec.ammo.length; i++) {
        if (this.getPocketItemCount(spec.ammo[i]) > 0) {
          resolvedAmmo = spec.ammo[i];
          break;
        }
      }
      if (!resolvedAmmo) {
        resolvedAmmo = spec.ammo[spec.ammo.length - 1] ?? null;
      }
    }
    this.heroWeaponLoadout.slots[index] = { weaponId, ammoId: resolvedAmmo };
    return true;
  }

  public getHeroActiveWeaponAmmoCount(): number {
    const slot = this.heroWeaponLoadout.slots[this.heroWeaponLoadout.activeSlotIndex];
    if (!slot.weaponId) return 0;
    const spec = CapytorioFactoryEngine.HERO_WEAPON_TABLE[slot.weaponId];
    if (!spec) return 0;
    if (this.freeBuildMode) return 999;
    let total = 0;
    for (let i = 0; i < spec.ammo.length; i++) {
      total += this.getPocketItemCount(spec.ammo[i]);
    }
    return total;
  }

  /**
   * Throws any of the 7 Factorio 2.1 non-lethal tactical capsules / escort drones
   * (`grenade`, `cluster_grenade`, `poison_capsule` [Citrus Repellent], `slowdown_capsule`,
   * `defender_bee_capsule`, `distractor_bee_capsule`, `destroyer_bee_capsule`) toward `(targetLx, targetLz)`.
   */
  public throwCombatCapsule(
    capsuleId: CapytorioCombatCapsuleId,
    targetLx: number,
    targetLz: number
  ): { ok: boolean; message: string } {
    const pool = this.sausageDogSystem?.getCombatPool?.() ?? null;
    if (
      (capsuleId === 'defender_bee_capsule' || capsuleId === 'destroyer_bee_capsule') &&
      pool &&
      pool.getFollowerDroneCount() >= pool.getFollowerRobotCap()
    ) {
      return {
        ok: false,
        message: `Follower drone cap (${pool.getFollowerRobotCap()}) reached`,
      };
    }
    if (!this.freeBuildMode && this.getPocketItemCount(capsuleId) < 1) {
      return { ok: false, message: `Need ${capsuleId.replace(/_/g, ' ')} in pocket` };
    }
    const dx = targetLx - this.heroLx;
    const dz = targetLz - this.heroLz;
    const dist = Math.hypot(dx, dz);
    const maxThrow = 28;
    const clampedLx = dist > maxThrow && dist > 1e-4 ? this.heroLx + (dx / dist) * maxThrow : targetLx;
    const clampedLz = dist > maxThrow && dist > 1e-4 ? this.heroLz + (dz / dist) * maxThrow : targetLz;

    if (!this.freeBuildMode) {
      this.consumePocketItem(capsuleId, 1);
    }

    const grenadeMult =
      capsuleId === 'grenade' || capsuleId === 'cluster_grenade'
        ? this.getWeaponDamageMultiplier('grenade')
        : 1;
    if (pool) {
      pool.spawnProjectile(capsuleId, this.heroLx, this.heroLz, clampedLx, clampedLz, 35 * grenadeMult);
    } else if (capsuleId === 'grenade' || capsuleId === 'cluster_grenade') {
      this.applyRadialNonLethalBurst(
        clampedLx,
        clampedLz,
        6.5,
        (capsuleId === 'cluster_grenade' ? 120 : 35) * grenadeMult,
        'explosion',
        null
      );
      this.clearTreesInRadiusForCombat(clampedLx, clampedLz, 2);
    } else if (capsuleId === 'slowdown_capsule') {
      this.applyRadialStatusAcrossActivePlanets(clampedLx, clampedLz, 9.0, 30.0, 0, 0);
    } else if (capsuleId === 'poison_capsule') {
      this.applyRadialStatusAcrossActivePlanets(clampedLx, clampedLz, 9.0, 0, 0, 5.0);
    }

    const label =
      capsuleId === 'poison_capsule'
        ? 'Citrus repellent capsule'
        : capsuleId.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
    return { ok: true, message: `${label} thrown` };
  }

  /**
   * Fires the hero's currently equipped handheld weapon (all 8 Factorio 2.1 guns),
   * consuming compatible ammo from pocket (free in Free Build), or smoothly falling
   * back to non-lethal melee Boop if unarmed/out of ammo near a Sausage Dog.
   */
  public fireHeroActiveWeapon(
    targetLx?: number,
    targetLz?: number
  ): {
    ok: boolean;
    fired: boolean;
    weaponId: CapytorioHandheldWeaponId | null;
    ammoUsed: CapytorioItemId | null;
    fellBackToBoop?: boolean;
    dogsAffected: number;
    reason?: string;
  } {
    if (this.heroWeaponCooldownSec > 0.001) {
      return {
        ok: false,
        fired: false,
        weaponId: this.heroWeaponLoadout.slots[this.heroWeaponLoadout.activeSlotIndex].weaponId,
        ammoUsed: null,
        dogsAffected: 0,
        reason: 'Weapon cycling',
      };
    }

    const slot = this.heroWeaponLoadout.slots[this.heroWeaponLoadout.activeSlotIndex];
    const weaponId = slot.weaponId;
    const spec = weaponId ? CapytorioFactoryEngine.HERO_WEAPON_TABLE[weaponId] : null;

    let ammoToUse: CapytorioItemId | null = null;
    if (spec) {
      if (this.freeBuildMode) {
        ammoToUse =
          slot.ammoId && spec.ammo.includes(slot.ammoId)
            ? slot.ammoId
            : (spec.ammo[spec.ammo.length - 1] ?? null);
      } else if (slot.ammoId && spec.ammo.includes(slot.ammoId) && this.getPocketItemCount(slot.ammoId) > 0) {
        ammoToUse = slot.ammoId;
      } else {
        for (let i = 0; i < spec.ammo.length; i++) {
          if (this.getPocketItemCount(spec.ammo[i]) > 0) {
            ammoToUse = spec.ammo[i];
            break;
          }
        }
      }
    }

    if (!weaponId || !spec || !ammoToUse) {
      // Seamless fallback to non-lethal melee Boop if a Sausage Dog is in reach
      const boop = this.boopShooSausageDog(null);
      if (boop?.booped) {
        return {
          ok: true,
          fired: false,
          weaponId,
          ammoUsed: null,
          fellBackToBoop: true,
          dogsAffected: 1,
        };
      }
      return {
        ok: false,
        fired: false,
        weaponId,
        ammoUsed: null,
        dogsAffected: 0,
        reason: weaponId ? 'Out of compatible ammo' : 'No weapon equipped',
      };
    }

    slot.ammoId = ammoToUse;
    if (!this.freeBuildMode) {
      this.consumePocketItem(ammoToUse, 1);
    }
    const weaponAmmoCategory =
      weaponId === 'shotgun' || weaponId === 'combat_shotgun'
        ? 'shotgun_shell'
        : weaponId === 'flamethrower'
          ? 'flamethrower'
          : weaponId === 'rocket_launcher'
            ? 'rocket'
            : weaponId === 'teslagun'
              ? 'tesla'
              : weaponId === 'railgun'
                ? 'railgun'
                : 'bullet';
    const weaponTechDmgMult = this.getWeaponDamageMultiplier(weaponAmmoCategory);
    const weaponTechSpdMult = Math.max(0.1, this.getWeaponSpeedMultiplier(weaponAmmoCategory));
    this.heroWeaponCooldownSec = spec.cd / weaponTechSpdMult;

    const ammoMult =
      ammoToUse === 'uranium_rounds_magazine'
        ? 2.6
        : ammoToUse === 'piercing_rounds_magazine'
          ? 1.65
          : ammoToUse === 'piercing_shotgun_shell'
            ? 1.6
            : ammoToUse === 'explosive_rocket'
              ? 1.15
              : ammoToUse === 'atomic_bomb'
                ? 6.0
                : 1.0;
    const rawDamage = spec.dmg * ammoMult * weaponTechDmgMult;

    const autoTarget = this.findNearestAnyPlanetDog(
      targetLx ?? this.heroLx,
      targetLz ?? this.heroLz,
      targetLx !== undefined ? 6 : spec.range
    );
    const aimLx = targetLx ?? autoTarget?.lx ?? this.heroLx + 8;
    const aimLz = targetLz ?? autoTarget?.lz ?? this.heroLz;

    // Clamp aim within weapon range
    const adx = aimLx - this.heroLx;
    const adz = aimLz - this.heroLz;
    const adist = Math.hypot(adx, adz);
    const hitLx = adist > spec.range && adist > 1e-4 ? this.heroLx + (adx / adist) * spec.range : aimLx;
    const hitLz = adist > spec.range && adist > 1e-4 ? this.heroLz + (adz / adist) * spec.range : aimLz;

    let dogsAffected = 0;

    if (spec.ballistic) {
      const projKind =
        ammoToUse === 'atomic_bomb'
          ? 'atomic_bomb'
          : ammoToUse === 'explosive_rocket'
            ? 'explosive_rocket'
            : 'rocket';
      const pool = this.sausageDogSystem?.getCombatPool?.() ?? null;
      if (pool) {
        pool.spawnProjectile(projKind, this.heroLx, this.heroLz, hitLx, hitLz, rawDamage);
      } else if (projKind === 'atomic_bomb') {
        dogsAffected = this.triggerAtomicMegaBoop(hitLx, hitLz).dogsAffected;
      } else {
        dogsAffected = this.applyRadialNonLethalBurst(
          hitLx,
          hitLz,
          projKind === 'explosive_rocket' ? 6.5 : 2.8,
          rawDamage,
          'explosion',
          null
        );
      }
      this.activeStepCallbacks?.onTurretFire?.('explosion', this.heroLx, this.heroLz);
      return { ok: true, fired: true, weaponId, ammoUsed: ammoToUse, dogsAffected };
    }

    if (spec.splash > 0) {
      dogsAffected = this.applyRadialNonLethalBurst(hitLx, hitLz, spec.splash, rawDamage, spec.type, null);
      if (spec.stun > 0) {
        this.applyRadialStatusAcrossActivePlanets(hitLx, hitLz, spec.splash, 0, spec.stun, 0);
      }
    } else if (autoTarget) {
      if (this.applyUnifiedDamageToDogById(autoTarget.dogId, autoTarget.lx, autoTarget.lz, rawDamage, spec.type)) {
        dogsAffected = 1;
      }
    }

    if (this.sausageDogSystem) {
      const vfxKind =
        weaponId === 'flamethrower'
          ? 'flame'
          : weaponId === 'teslagun' || weaponId === 'railgun'
            ? 'laser'
            : 'muzzle';
      this.sausageDogSystem.recordTurretVfx(
        vfxKind,
        this.heroLx,
        1.25,
        this.heroLz,
        hitLx,
        0.75,
        hitLz,
        vfxKind === 'laser' ? 0.24 : 0.16,
        spec.color,
        weaponId === 'railgun' ? 1.5 : 1.0
      );
    }
    this.activeStepCallbacks?.onTurretFire?.(
      weaponId === 'flamethrower'
        ? 'fire'
        : weaponId === 'teslagun' || weaponId === 'railgun'
          ? 'laser'
          : 'physical',
      this.heroLx,
      this.heroLz
    );
    return { ok: true, fired: true, weaponId, ammoUsed: ammoToUse, dogsAffected };
  }

  private stepPersonalEquipmentActiveBehaviors(dt: number): void {
    if (this.dischargeDefenseCooldownSec > 0) {
      this.dischargeDefenseCooldownSec = Math.max(0, this.dischargeDefenseCooldownSec - dt);
    }

    // 1. Personal Beeport Dispatch (0.5s cadence, strictly zero-alloc): build ghosts, repair damaged machines, deconstruct, clear marked cliffs
    const roboBots = this.equipmentEffects.personalBeeportBots;
    const roboRadius = this.equipmentEffects.personalBeeportRadius;
    if (roboBots > 0 && roboRadius > 0) {
      this.personalBeeportTimerSec += dt;
      if (this.personalBeeportTimerSec >= 0.5) {
        this.personalBeeportTimerSec = 0;
        const centerGx = this.heroLx / CAPYTORIO_TILE_SIZE;
        const centerGz = this.heroLz / CAPYTORIO_TILE_SIZE;
        const rSq = roboRadius * roboRadius;
        let opsRemaining = Math.min(4, roboBots);

        // 1a. Construct pending ghosts around hero
        const ghosts = this.botNetwork.pendingGhosts;
        for (
          let g = ghosts.length - 1;
          g >= 0 && opsRemaining > 0 && (this.freeBuildMode || this.equipmentGrid.storedEnergyMj >= 0.05);
          g--
        ) {
          const ghost = ghosts[g];
          const dx = ghost.gx - centerGx;
          const dz = ghost.gz - centerGz;
          if (dx * dx + dz * dz > rSq) continue;
          const itemKey = encodeQualityItemKey(ghost.toolId as CapytorioItemId, ghost.quality);
          if (this.freeBuildMode || this.getPocketItemCount(itemKey) >= 1) {
            if (this.buildConstructionGhost(ghost)) {
              ghosts.splice(g, 1);
              if (!this.freeBuildMode) {
                this.equipmentGrid.storedEnergyMj = Math.max(0, this.equipmentGrid.storedEnergyMj - 0.05);
                this.equipmentEffects.storedEnergyMj = this.equipmentGrid.storedEnergyMj;
              }
              opsRemaining--;
            }
          }
        }

        // 1b. Repair damaged machines, upgrade marked buildings & fulfill deconstructions around hero
        if (opsRemaining > 0 && (this.freeBuildMode || this.equipmentGrid.storedEnergyMj >= 0.05)) {
          const machines = this.machineStepList;
          for (
            let i = 0;
            i < machines.length &&
            opsRemaining > 0 &&
            (this.freeBuildMode || this.equipmentGrid.storedEnergyMj >= 0.05);
            i++
          ) {
            const m = machines[i];
            const dx = m.gx - centerGx;
            const dz = m.gz - centerGz;
            if (dx * dx + dz * dz > rSq) continue;
            if (m.markedForDeconstruction) {
              m.markedForDeconstruction = false;
              if (this.demolishAt(m.gx, m.gz) !== null) {
                if (!this.freeBuildMode) {
                  this.equipmentGrid.storedEnergyMj = Math.max(0, this.equipmentGrid.storedEnergyMj - 0.05);
                  this.equipmentEffects.storedEnergyMj = this.equipmentGrid.storedEnergyMj;
                }
                opsRemaining--;
              }
              continue;
            }
            if (m.markedUpgradeVariant) {
              const toVariant = m.markedUpgradeVariant;
              const toQuality = m.markedUpgradeQuality ?? m.quality;
              const itemKey = encodeQualityItemKey(toVariant, toQuality);
              if (this.freeBuildMode || this.getPocketItemCount(itemKey) >= 1) {
                m.markedUpgradeVariant = null;
                m.markedUpgradeQuality = null;
                if (this.upgradeMachinePreservingState(m.id, toVariant, toQuality)) {
                  if (!this.freeBuildMode) {
                    this.equipmentGrid.storedEnergyMj = Math.max(0, this.equipmentGrid.storedEnergyMj - 0.05);
                    this.equipmentEffects.storedEnergyMj = this.equipmentGrid.storedEnergyMj;
                  }
                  opsRemaining--;
                  continue;
                }
                m.markedUpgradeVariant = toVariant;
                m.markedUpgradeQuality = toQuality ?? null;
              }
              continue;
            }
            if ((m.integrity ?? 100) < 100) {
              if (this.freeBuildMode || this.getPocketItemCount('repair_pack') >= 1) {
                if (!this.freeBuildMode) this.consumePocketItem('repair_pack', 1);
                m.integrity = 100;
                if (!this.freeBuildMode) {
                  this.equipmentGrid.storedEnergyMj = Math.max(0, this.equipmentGrid.storedEnergyMj - 0.05);
                  this.equipmentEffects.storedEnergyMj = this.equipmentGrid.storedEnergyMj;
                }
                opsRemaining--;
              }
            }
          }

          // 1b-rail. Upgrade stopped rolling stock cars held at train stops within personal beeport radius
          if (opsRemaining > 0 && this.railNetwork) {
            const trains = this.railNetwork.getAllTrains();
            for (let t = 0; t < trains.length && opsRemaining > 0; t++) {
              const tr = trains[t];
              if (!tr.holdForBotUpgrade || Math.abs(tr.speedMps) > 0.15) continue;
              for (let c = 0; c < tr.cars.length && opsRemaining > 0; c++) {
                const car = tr.cars[c];
                const targetQ = car.markedUpgradeQuality;
                if (!targetQ) continue;
                const carGx = car.lx / CAPYTORIO_TILE_SIZE;
                const carGz = car.lz / CAPYTORIO_TILE_SIZE;
                const dx = carGx - centerGx;
                const dz = carGz - centerGz;
                if (dx * dx + dz * dz > rSq) continue;
                if (this.upgradeRollingStockCarWithEconomy(tr.id, car.id, targetQ)) {
                  if (!this.freeBuildMode) {
                    this.equipmentGrid.storedEnergyMj = Math.max(0, this.equipmentGrid.storedEnergyMj - 0.05);
                    this.equipmentEffects.storedEnergyMj = this.equipmentGrid.storedEnergyMj;
                  }
                  opsRemaining--;
                }
              }
            }
          }
        }

        // 1c. Clear marked cliffs within personal beeport radius
        if (
          opsRemaining > 0 &&
          (this.freeBuildMode || this.equipmentGrid.storedEnergyMj >= 0.05) &&
          this.markedCliffDeconstructions.size > 0
        ) {
          for (const nk of this.markedCliffDeconstructions.values()) {
            const [ix, iz] = unpackSurfaceTileKey(nk);
            if (!this.hasCliffAt(ix, iz)) {
              this.markedCliffDeconstructions.delete(nk);
              continue;
            }
            const dx = ix - centerGx;
            const dz = iz - centerGz;
            if (dx * dx + dz * dz > rSq) continue;
            if (this.consumeCliffExplosivesFromLogisticsOrPocket()) {
              this.throwCliffExplosivesAt(ix, iz, 2.5, { freeBuild: true, skipItemCost: true });
              if (!this.freeBuildMode) {
                this.equipmentGrid.storedEnergyMj = Math.max(0, this.equipmentGrid.storedEnergyMj - 0.05);
                this.equipmentEffects.storedEnergyMj = this.equipmentGrid.storedEnergyMj;
              }
              opsRemaining--;
              break;
            }
          }
        }
      }
    }

    // 2. Personal & Vehicle Laser Defense (0.5s base cadence scaled by laser gun-speed tech, 15m auto-zap)
    const laserCount = this.equipmentEffects.personalLaserCount ?? 0;
    const laserRange = this.equipmentEffects.personalLaserRangeMeters ?? 0;
    const allVehicles = this.vehicleSystem ? this.vehicleSystem.getAllVehicles() : null;
    const hasVehicles = allVehicles !== null && allVehicles.length > 0;
    if ((laserCount > 0 && laserRange > 0) || hasVehicles) {
      const laserSpeedMult = Math.max(0.1, this.getWeaponSpeedMultiplier('laser'));
      const laserDmgMult = this.getWeaponDamageMultiplier('laser');
      this.personalLaserTimerSec += dt;
      if (this.personalLaserTimerSec >= 0.5 / laserSpeedMult) {
        this.personalLaserTimerSec = 0;

        // 2a. Hero personal armor laser defense
        if (laserCount > 0 && laserRange > 0) {
          const shots = Math.min(4, laserCount);
          const dmg = (this.equipmentEffects.personalLaserDamage || 75) * laserDmgMult;
          for (let s = 0; s < shots; s++) {
            if (!this.freeBuildMode && this.equipmentGrid.storedEnergyMj < 0.05) break;
            const target = this.findNearestAnyPlanetDog(this.heroLx, this.heroLz, laserRange);
            if (!target) break;
            if (!this.freeBuildMode) {
              this.equipmentGrid.storedEnergyMj = Math.max(0, this.equipmentGrid.storedEnergyMj - 0.05);
              this.equipmentEffects.storedEnergyMj = this.equipmentGrid.storedEnergyMj;
            }
            if (target.planet === 'capys_world' && this.sausageDogSystem) {
              this.sausageDogSystem.applyTurretDamage(target.dogId, dmg, 'laser', this.dogStepCtx);
              this.sausageDogSystem.recordTurretVfx(
                'laser',
                this.heroLx,
                1.4,
                this.heroLz,
                target.lx,
                0.7,
                target.lz,
                0.16,
                0x38bdf8,
                1.0
              );
            } else if (target.planet === 'lava_world' && this.lavaWorldKernel) {
              this.lavaWorldKernel.damageLavaDog(this, target.dogId, dmg, 'laser');
            } else if (target.planet === 'swamp_world' && this.swampWorldKernel) {
              this.swampWorldKernel.damageSwampDog(this, target.dogId, dmg, 'laser');
            }
            this.activeStepCallbacks?.onTurretFire?.('laser', this.heroLx, this.heroLz);
          }
        }

        // 2b. Vehicle equipment grid personal laser defense (Tank 6x8, Capytron 10x6)
        if (allVehicles) {
          const vehLaserDmg = 75 * laserDmgMult;
          for (let vi = 0; vi < allVehicles.length; vi++) {
            const veh = allVehicles[vi];
            if (veh.equipmentModules.length === 0) continue;
            let vehLaserCount = 0;
            for (let mi = 0; mi < veh.equipmentModules.length; mi++) {
              if (veh.equipmentModules[mi].moduleId === 'personal_laser_defense_equipment') {
                vehLaserCount++;
              }
            }
            if (vehLaserCount <= 0) continue;
            const shots = Math.min(4, vehLaserCount);
            for (let s = 0; s < shots; s++) {
              if (!this.freeBuildMode && veh.batteryEnergyMj < 0.05) break;
              const target = this.findNearestAnyPlanetDog(veh.lx, veh.lz, 15.0);
              if (!target) break;
              if (!this.freeBuildMode) {
                veh.batteryEnergyMj = Math.max(0, veh.batteryEnergyMj - 0.05);
              }
              if (target.planet === 'capys_world' && this.sausageDogSystem) {
                this.sausageDogSystem.applyTurretDamage(target.dogId, vehLaserDmg, 'laser', this.dogStepCtx);
                this.sausageDogSystem.recordTurretVfx(
                  'laser',
                  veh.lx,
                  1.5,
                  veh.lz,
                  target.lx,
                  0.7,
                  target.lz,
                  0.16,
                  0x38bdf8,
                  1.0
                );
              } else if (target.planet === 'lava_world' && this.lavaWorldKernel) {
                this.lavaWorldKernel.damageLavaDog(this, target.dogId, vehLaserDmg, 'laser');
              } else if (target.planet === 'swamp_world' && this.swampWorldKernel) {
                this.swampWorldKernel.damageSwampDog(this, target.dogId, vehLaserDmg, 'laser');
              }
              this.activeStepCallbacks?.onTurretFire?.('laser', veh.lx, veh.lz);
            }
          }
        }
      }
    }
  }

  /**
   * Non-lethal 1x1 Land Mine boop-pad runtime:
   * - Arms for 2.0s after placement (`landMineArmTimerSec`) matching Factorio 2.1.26.
   * - Once armed, triggers when any raiding Sausage Dog steps within 2.2m, applying
   *   quality/tech-scaled non-lethal explosive pop + 2.0s dizzy stun and enqueuing a
   *   construction ghost so Beeports / Personal Beeports rebuild it.
   */
  private stepLandMineTriggers(dt: number): void {
    const machines = this.machineStepList;
    let hasArmedMine = false;
    for (let i = 0; i < machines.length; i++) {
      const m = machines[i];
      if (m.variantItemId !== 'land_mine') continue;
      if ((m.landMineArmTimerSec ?? 0) > 0) {
        m.landMineArmTimerSec = Math.max(0, (m.landMineArmTimerSec ?? 0) - dt);
      }
      if ((m.landMineArmTimerSec ?? 0) <= 0.001) {
        hasArmedMine = true;
      }
    }

    this.landMineScanTimerSec += dt;
    if (this.landMineScanTimerSec < 0.25) return;
    this.landMineScanTimerSec = 0;
    if (!hasArmedMine) return;

    const hasNauvisDogs = (this.sausageDogSystem?.getActiveDogs().length ?? 0) > 0;
    const hasLavaDogs = (this.lavaWorldKernel?.listActiveLavaDogs().length ?? 0) > 0;
    const hasMarshDogs = (this.swampWorldKernel?.listActiveSwampDogs().length ?? 0) > 0;
    if (!hasNauvisDogs && !hasLavaDogs && !hasMarshDogs) return;

    this.triggeredLandMineTilesScratch.length = 0;
    for (let i = 0; i < machines.length; i++) {
      const m = machines[i];
      if (m.variantItemId !== 'land_mine') continue;
      if ((m.landMineArmTimerSec ?? 0) > 0.001) continue;
      const mx = m.gx * CAPYTORIO_TILE_SIZE;
      const mz = m.gz * CAPYTORIO_TILE_SIZE;
      const nearDog = this.findNearestAnyPlanetDog(mx, mz, 2.2);
      if (nearDog) {
        this.triggeredLandMineTilesScratch.push(m.gx, m.gz);
      }
    }

    const landmineTechMult = this.getWeaponDamageMultiplier('landmine');
    for (let t = 0; t + 1 < this.triggeredLandMineTilesScratch.length; t += 2) {
      const gx = this.triggeredLandMineTilesScratch[t];
      const gz = this.triggeredLandMineTilesScratch[t + 1];
      const mine = this.getMachineAt(gx, gz);
      const qMult = mine?.quality ? getCapytorioQualityInfo(mine.quality).statMultiplier : 1.0;
      const dmg = 250 * qMult * landmineTechMult;
      const radius = 5.0 * (1 + (qMult - 1) * 0.25);
      const mx = gx * CAPYTORIO_TILE_SIZE;
      const mz = gz * CAPYTORIO_TILE_SIZE;
      this.applyRadialNonLethalBurst(mx, mz, radius, dmg, 'explosion', null);
      this.applyRadialStatusAcrossActivePlanets(mx, mz, radius, 0, 2.0, 0);
      if (this.sausageDogSystem) {
        this.sausageDogSystem.recordTurretVfx('boop', mx, 0.35, mz, mx, 0.9, mz, 0.28, 0xfacc15, 1.8);
      }
      this.activeStepCallbacks?.onTurretFire?.('explosion', mx, mz);
      // Consume the spent boop pad (no pocket refund) and leave a construction ghost for automatic rebuild
      this.demolishAt(gx, gz, true);
      this.botNetwork.addConstructionGhost({
        gx,
        gz,
        toolId: 'land_mine',
        dir: 0,
        ...(mine?.quality && mine.quality !== 'normal' ? { quality: mine.quality } : {}),
      });
    }
    this.triggeredLandMineTilesScratch.length = 0;
  }

  public damageMachineAt(gx: number, gz: number, amount: number): number {
    const m = this.getMachineAt(gx, gz);
    if (!m) return 0;
    const cur = m.integrity ?? 100;
    const next = Math.max(10, Math.min(100, Math.round(cur - Math.max(0, amount))));
    m.integrity = next;
    return next;
  }

  public useRepairPackAt(
    gx: number,
    gz: number
  ): { ok: boolean; reason?: string; restored: number; overclockSec: number } {
    const m = this.getMachineAt(gx, gz);
    if (!m) {
      return { ok: false, reason: 'No building at target tile to repair', restored: 0, overclockSec: 0 };
    }
    if (!this.freeBuildMode) {
      if (this.getPocketItemCount('repair_pack') < 1) {
        return { ok: false, reason: 'Craft a Repair Pack first', restored: 0, overclockSec: 0 };
      }
      this.consumePocketItem('repair_pack', 1);
    }
    const prev = m.integrity ?? 100;
    const prevWearPct = typeof m.integrity01 === 'number' ? Math.round(m.integrity01 * 100) : 100;
    const restored = Math.max(0, 100 - Math.min(prev, prevWearPct));
    m.integrity = 100;
    m.integrity01 = 1.0;
    m.overclockTimer = 30.0;
    this.hasAnyOverclockedMachine = true;
    this.score += 10;
    return { ok: true, restored, overclockSec: 30.0 };
  }

  public getBeeportFleetCount(m: CapytorioMachine): number {
    if (m.variantItemId !== 'beeport') return 0;
    const stored =
      (m.inputBuffer.forager_bee ?? 0) +
      (m.inputBuffer.worker_bee ?? 0) +
      (m.outputBuffer.forager_bee ?? 0) +
      (m.outputBuffer.worker_bee ?? 0);
    const pocket =
      this.getPocketItemCount('forager_bee') + this.getPocketItemCount('worker_bee');
    // Always maintain 2 ambient station drones on a placed Beeport, scaling up to 6 with crafted bots
    return Math.min(6, Math.max(2, stored + pocket));
  }

  /**
   * Factorio `Shift + Right-Click` / Mobile `[Copy Config]` Entity Settings Copy.
   */
  public copyEntitySettingsAt(gx: number, gz: number): {
    ok: boolean;
    label?: string;
    reason?: string;
  } {
    const m = this.getMachineAt(gx, gz);
    if (!m) {
      return { ok: false, reason: 'No configurable building under cursor' };
    }
    const cloneCircuitBehavior = (b: EntityCircuitBehavior | undefined): EntityCircuitBehavior | undefined =>
      b
        ? {
            ...b,
            condition: b.condition
              ? {
                  ...b.condition,
                  leftNetworks: b.condition.leftNetworks ? { ...b.condition.leftNetworks } : undefined,
                  rightNetworks: b.condition.rightNetworks ? { ...b.condition.rightNetworks } : undefined,
                }
              : undefined,
          }
        : undefined;

    if (m.type === 'assembler') {
      const rec = m.recipeId ? RECIPE_BY_ID.get(m.recipeId) : null;
      const modSuffix = m.modules && m.modules.length > 0 ? ` (${m.modules.length}m)` : '';
      const label = rec ? `Assembler · ${rec.name}${modSuffix}` : `Assembler Settings${modSuffix}`;
      this.entitySettingsClipboard = {
        sourceType: 'assembler',
        sourceVariantId: m.variantItemId,
        sourceLabel: label,
        recipeId: m.recipeId,
        modules: m.modules ? [...m.modules] : [],
        flipped: Boolean(m.flipped),
        circuitBehavior: cloneCircuitBehavior(m.circuitBehavior),
      };
      return { ok: true, label };
    }
    if (m.type === 'splitter') {
      const filterName = m.splitterFilterItem
        ? getCapytorioItemMeta(m.splitterFilterItem).shortName
        : 'No Filter';
      const label = `Splitter · ${filterName}`;
      this.entitySettingsClipboard = {
        sourceType: 'splitter',
        sourceVariantId: m.variantItemId,
        sourceLabel: label,
        splitterInputPriority: m.splitterInputPriority ?? 'none',
        splitterOutputPriority: m.splitterOutputPriority ?? 'none',
        splitterFilterItem: m.splitterFilterItem ?? null,
        circuitBehavior: cloneCircuitBehavior(m.circuitBehavior),
      };
      return { ok: true, label };
    }
    if (isCapytorioFunctionalInserter(m)) {
      const fCount = m.inserterFilters?.length ?? 0;
      const label =
        fCount > 0
          ? `Inserter · ${m.inserterFilterMode === 'blacklist' ? 'Deny' : 'Allow'} ${fCount}`
          : `Inserter · Stack ${m.inserterStackLimit ?? 'Max'}`;
      this.entitySettingsClipboard = {
        sourceType: 'inserter',
        sourceVariantId: m.variantItemId,
        sourceLabel: label,
        inserterFilterMode: m.inserterFilterMode ?? 'whitelist',
        inserterFilters: m.inserterFilters ? [...m.inserterFilters] : [],
        inserterStackLimit: m.inserterStackLimit ?? null,
        inserterSpoilPriority: m.inserterSpoilPriority ?? 'none',
        flipped: Boolean(m.flipped),
        circuitBehavior: cloneCircuitBehavior(m.circuitBehavior),
      };
      return { ok: true, label };
    }
    if (m.variantItemId === 'pump') {
      const label = m.pumpFilterFluidId ? `Pump · ${m.pumpFilterFluidId}` : 'Pump · All Fluids';
      this.entitySettingsClipboard = {
        sourceType: 'pump',
        sourceVariantId: 'pump',
        sourceLabel: label,
        pumpFilterFluidId: m.pumpFilterFluidId ?? null,
        circuitBehavior: cloneCircuitBehavior(m.circuitBehavior),
      };
      return { ok: true, label };
    }
    if (
      m.variantItemId === 'constant_combinator' ||
      m.variantItemId === 'arithmetic_combinator' ||
      m.variantItemId === 'decider_combinator' ||
      m.variantItemId === 'selector_combinator'
    ) {
      const label = `${getCapytorioItemMeta(m.variantItemId).shortName} Config`;
      this.entitySettingsClipboard = {
        sourceType: 'combinator',
        sourceVariantId: m.variantItemId,
        sourceLabel: label,
        constantConfig: m.constantConfig
          ? {
              enabled: m.constantConfig.enabled,
              signals: m.constantConfig.signals.map((s) => ({ ...s })),
            }
          : undefined,
        arithmeticConfig: m.arithmeticConfig ? { ...m.arithmeticConfig } : undefined,
        deciderConfig: m.deciderConfig
          ? {
              conditions: m.deciderConfig.conditions.map((c) => ({
                ...c,
                leftNetworks: c.leftNetworks ? { ...c.leftNetworks } : undefined,
                rightNetworks: c.rightNetworks ? { ...c.rightNetworks } : undefined,
              })),
              outputs: m.deciderConfig.outputs.map((o) => ({
                ...o,
                networks: o.networks ? { ...o.networks } : undefined,
              })),
            }
          : undefined,
        selectorConfig: m.selectorConfig ? { ...m.selectorConfig } : undefined,
      };
      return { ok: true, label };
    }
    if (isCapytorioStorageChest(m) || m.logisticConfig) {
      const reqCount = m.logisticConfig?.requests?.length ?? 0;
      const slots = m.chestSlotLimit ?? getCapytorioChestSlotCount(m.variantItemId);
      const label =
        reqCount > 0 ? `Logistic Chest · ${reqCount} req` : `Chest · ${slots} slots`;
      this.entitySettingsClipboard = {
        sourceType: 'chest',
        sourceVariantId: m.variantItemId,
        sourceLabel: label,
        chestSlotLimit: m.chestSlotLimit ?? null,
        logisticConfig: m.logisticConfig
          ? {
              ...m.logisticConfig,
              requests: m.logisticConfig.requests?.map((r) => ({ ...r })),
            }
          : undefined,
        circuitBehavior: cloneCircuitBehavior(m.circuitBehavior),
      };
      return { ok: true, label };
    }
    return { ok: false, reason: `${CAPYTORIO_MACHINE_SPECS[m.type].shortName} has no copyable settings` };
  }

  /**
   * Factorio `Shift + Left-Click` / Mobile `[Paste Config]` Entity Settings Paste.
   */
  public pasteEntitySettingsAt(gx: number, gz: number): {
    ok: boolean;
    label?: string;
    reason?: string;
  } {
    const clip = this.entitySettingsClipboard;
    if (!clip) {
      return { ok: false, reason: 'No entity settings copied yet (Shift+Right-Click a machine)' };
    }
    const m = this.getMachineAt(gx, gz);
    if (!m) {
      return { ok: false, reason: 'No building under cursor to paste settings onto' };
    }
    const targetKind: CapytorioEntitySettingsClipboard['sourceType'] | null =
      m.variantItemId === 'pump'
        ? 'pump'
        : m.variantItemId === 'constant_combinator' ||
            m.variantItemId === 'arithmetic_combinator' ||
            m.variantItemId === 'decider_combinator' ||
            m.variantItemId === 'selector_combinator'
          ? 'combinator'
          : m.type === 'assembler' || m.type === 'splitter'
            ? m.type
            : isCapytorioStorageChest(m)
              ? 'chest'
              : isCapytorioFunctionalInserter(m)
                ? 'inserter'
                : null;

    if (targetKind !== clip.sourceType) {
      return {
        ok: false,
        reason: `Copied ${clip.sourceType} settings cannot paste onto ${targetKind ?? m.type}`,
      };
    }

    const applyCircuit = () => {
      if (clip.circuitBehavior) {
        this.setMachineCircuitConfigAt(m.gx, m.gz, {
          circuitBehavior: {
            ...clip.circuitBehavior,
            condition: clip.circuitBehavior.condition
              ? {
                  ...clip.circuitBehavior.condition,
                  leftNetworks: clip.circuitBehavior.condition.leftNetworks
                    ? { ...clip.circuitBehavior.condition.leftNetworks }
                    : undefined,
                  rightNetworks: clip.circuitBehavior.condition.rightNetworks
                    ? { ...clip.circuitBehavior.condition.rightNetworks }
                    : undefined,
                }
              : undefined,
          },
        });
      }
    };

    if (targetKind === 'assembler') {
      if (clip.recipeId) {
        const applied = this.setAssemblerRecipeAt(m.gx, m.gz, clip.recipeId);
        if (!applied) return { ok: false, reason: 'Recipe is not unlocked yet' };
      }
      if (clip.flipped !== undefined && Boolean(m.flipped) !== clip.flipped) {
        const flipAxis = m.dir === 1 || m.dir === 3 ? 'vertical' : 'horizontal';
        this.flipMachineAt(m.gx, m.gz, flipAxis);
      }
      if (clip.modules && clip.modules.length > 0) {
        const curMods = m.modules ?? [];
        for (let i = curMods.length; i < clip.modules.length; i++) {
          const modKey = clip.modules[i];
          if (this.freeBuildMode || this.getPocketItemCount(modKey) > 0) {
            this.installModuleOnMachine(m.gx, m.gz, modKey);
          }
        }
      }
      applyCircuit();
      return { ok: true, label: clip.sourceLabel };
    }
    if (targetKind === 'splitter') {
      this.setSplitterConfigAt(m.gx, m.gz, {
        inputPriority: clip.splitterInputPriority ?? 'none',
        outputPriority: clip.splitterOutputPriority ?? 'none',
        filterItem: clip.splitterFilterItem ?? null,
      });
      applyCircuit();
      return { ok: true, label: clip.sourceLabel };
    }
    if (targetKind === 'inserter') {
      this.setInserterConfigAt(m.gx, m.gz, {
        filterMode: clip.inserterFilterMode ?? 'whitelist',
        filters: clip.inserterFilters ? [...clip.inserterFilters] : [],
        stackLimit: clip.inserterStackLimit ?? null,
        spoilPriority: clip.inserterSpoilPriority ?? 'none',
      });
      if (clip.flipped !== undefined && Boolean(m.flipped) !== clip.flipped) {
        const flipAxis = m.dir === 1 || m.dir === 3 ? 'vertical' : 'horizontal';
        this.flipMachineAt(m.gx, m.gz, flipAxis);
      }
      applyCircuit();
      return { ok: true, label: clip.sourceLabel };
    }
    if (targetKind === 'pump') {
      this.setPumpFilterAt(m.gx, m.gz, clip.pumpFilterFluidId ?? null);
      applyCircuit();
      return { ok: true, label: clip.sourceLabel };
    }
    if (targetKind === 'combinator') {
      if (clip.sourceVariantId && m.variantItemId !== clip.sourceVariantId) {
        return {
          ok: false,
          reason: `Copied ${clip.sourceLabel} cannot paste onto ${m.variantItemId ?? 'combinator'}`,
        };
      }
      this.setMachineCircuitConfigAt(m.gx, m.gz, {
        ...(clip.constantConfig
          ? {
              constantConfig: {
                enabled: clip.constantConfig.enabled,
                signals: clip.constantConfig.signals.map((s) => ({ ...s })),
              },
            }
          : {}),
        ...(clip.arithmeticConfig ? { arithmeticConfig: { ...clip.arithmeticConfig } } : {}),
        ...(clip.deciderConfig
          ? {
              deciderConfig: {
                conditions: clip.deciderConfig.conditions.map((c) => ({
                  ...c,
                  leftNetworks: c.leftNetworks ? { ...c.leftNetworks } : undefined,
                  rightNetworks: c.rightNetworks ? { ...c.rightNetworks } : undefined,
                })),
                outputs: clip.deciderConfig.outputs.map((o) => ({
                  ...o,
                  networks: o.networks ? { ...o.networks } : undefined,
                })),
              },
            }
          : {}),
        ...(clip.selectorConfig ? { selectorConfig: { ...clip.selectorConfig } } : {}),
      });
      return { ok: true, label: clip.sourceLabel };
    }
    if (targetKind === 'chest') {
      this.setChestSlotLimitAt(m.gx, m.gz, clip.chestSlotLimit ?? null);
      if (clip.logisticConfig && isLogisticChestVariant(m.variantItemId)) {
        this.setLogisticChestConfigAt(m.gx, m.gz, {
          ...clip.logisticConfig,
          requests: clip.logisticConfig.requests?.map((r) => ({ ...r })),
        });
      }
      applyCircuit();
      return { ok: true, label: clip.sourceLabel };
    }
    return { ok: false, reason: 'This building variant does not accept pasted settings' };
  }

  private consumeOrAutoCraftPlacementItem(itemId: CapytorioItemId, count: number = 1): boolean {
    if (this.freeBuildMode) return true;
    const needed = Math.max(1, Math.trunc(count));
    if (this.getPocketItemCount(itemId) >= needed) {
      return this.consumePocketItem(itemId, needed);
    }
    for (let i = 0; i < CAPYTORIO_RECIPES.length; i++) {
      const rec = CAPYTORIO_RECIPES[i];
      if (rec.result === itemId) {
        while (this.getPocketItemCount(itemId) < needed && this.canAffordPocketRecipe(rec.id)) {
          if (!this.pocketCraftRecipe(rec.id, 1)) break;
        }
        if (this.getPocketItemCount(itemId) >= needed) {
          return this.consumePocketItem(itemId, needed);
        }
        break;
      }
    }
    return false;
  }

  private placeRailOrVehicleVariant(
    variantItemId: CapytorioItemId,
    gx: number,
    gz: number,
    dir: CapytorioDirection,
    quality?: CapytorioQualityId
  ): { ok: boolean; reason?: string; machine?: CapytorioMachine } {
    const elevatedUnlocked = this.freeBuildMode || this.unlockedTechs.has('elevated_rail');
    const cardinalDir16 = (dir & 3) * 4;

    if (isCapytorioVehicleVariant(variantItemId)) {
      if (!this.vehicleSystem) {
        return { ok: false, reason: 'Vehicle system is still loading' };
      }
      if (variantItemId !== 'capytron' && this.isTileWaterBlockedForPlacement(gx, gz, variantItemId)) {
        return { ok: false, reason: 'Place ground vehicles on dry land' };
      }
      if (variantItemId !== 'capytron' && this.hasCliffAt(gx, gz)) {
        return { ok: false, reason: 'Cannot place ground vehicles on a cliff — clear with Cliff explosives first' };
      }
      const placeQuality = normalizeCapytorioQuality(quality);
      const itemKey = encodeQualityItemKey(variantItemId, placeQuality);
      if (placeQuality === 'normal') {
        if (!this.consumeOrAutoCraftPlacementItem(variantItemId)) {
          return { ok: false, reason: `Craft ${getCapytorioItemMeta(variantItemId).name} first` };
        }
      } else if (!this.freeBuildMode) {
        if (!this.consumePocketItem(itemKey, 1)) {
          return { ok: false, reason: `Craft ${getCapytorioItemMeta(variantItemId).name} (${placeQuality}) first` };
        }
      }
      const yaw = -(dir & 3) * (Math.PI * 0.5);
      const v = this.vehicleSystem.placeVehicle(
        variantItemId as CapytorioVehicleKind,
        gx * CAPYTORIO_TILE_SIZE,
        gz * CAPYTORIO_TILE_SIZE,
        yaw,
        placeQuality
      );
      if (!v) {
        if (!this.freeBuildMode) this.addPocketItem(itemKey, 1);
        return { ok: false, reason: 'Unable to place vehicle here' };
      }
      this.topologyRevision++;
      this.recordRecentTool(variantItemId);
      return { ok: true };
    }

    if (!this.railNetwork) {
      return { ok: false, reason: 'Railway system is still loading' };
    }

    if (isCapytorioRollingStockVariant(variantItemId)) {
      const placeQuality = normalizeCapytorioQuality(quality);
      const itemKey = encodeQualityItemKey(variantItemId, placeQuality);
      if (placeQuality === 'normal') {
        if (!this.consumeOrAutoCraftPlacementItem(variantItemId)) {
          return { ok: false, reason: `Craft ${getCapytorioItemMeta(variantItemId).name} first` };
        }
      } else if (!this.freeBuildMode) {
        if (!this.consumePocketItem(itemKey, 1)) {
          return { ok: false, reason: `Craft ${placeQuality} ${getCapytorioItemMeta(variantItemId).name} first` };
        }
      }
      const placed =
        this.railNetwork.placeRollingStock(
          variantItemId as CapytorioRollingStockKind,
          gx,
          gz,
          this.railElevatedLayer,
          placeQuality
        ) ??
        this.railNetwork.placeRollingStock(
          variantItemId as CapytorioRollingStockKind,
          gx,
          gz,
          !this.railElevatedLayer,
          placeQuality
        );
      if (!placed) {
        if (!this.freeBuildMode) this.addPocketItem(itemKey, 1);
        return { ok: false, reason: 'Place rolling stock directly on a rail track' };
      }
      this.topologyRevision++;
      this.recordRecentTool(variantItemId);
      return { ok: true };
    }

    // Rail structures
    if (variantItemId === 'rail_ramp') {
      if (!elevatedUnlocked) {
        return { ok: false, reason: 'Research Elevated rail technology first' };
      }
      if (this.isTileWaterBlockedForPlacement(gx, gz, variantItemId)) {
        return { ok: false, reason: 'Rail ramps require dry ground at their base' };
      }
      if (!this.consumeOrAutoCraftPlacementItem(variantItemId)) {
        return { ok: false, reason: 'Craft Rail ramp first' };
      }
      const ramp = this.railNetwork.placeRamp(gx, gz, cardinalDir16);
      if (!ramp) {
        if (!this.freeBuildMode) this.addPocketItem(variantItemId, 1);
        return { ok: false, reason: 'Cannot place Rail ramp here' };
      }
      this.topologyRevision++;
      this.recordRecentTool(variantItemId);
      this.recordRailHistoryDelta('Place Rail ramp', {
        entityKind: 'ramp',
        action: 'place',
        gx: ramp.gx,
        gz: ramp.gz,
        dir16: ramp.dir16,
        elevated: false,
        consumedPocket: !this.freeBuildMode,
      });
      return { ok: true };
    }

    if (variantItemId === 'rail_support') {
      if (!elevatedUnlocked) {
        return { ok: false, reason: 'Research Elevated rail technology first' };
      }
      if (!this.consumeOrAutoCraftPlacementItem(variantItemId)) {
        return { ok: false, reason: 'Craft Rail support first' };
      }
      const sup = this.railNetwork.placeSupport(gx, gz);
      if (!sup) {
        if (!this.freeBuildMode) this.addPocketItem(variantItemId, 1);
        return { ok: false, reason: 'Cannot place Rail support here' };
      }
      this.topologyRevision++;
      this.recordRecentTool(variantItemId);
      this.recordRailHistoryDelta('Place Rail support', {
        entityKind: 'support',
        action: 'place',
        gx: sup.gx,
        gz: sup.gz,
        dir16: sup.dir16 ?? 0,
        elevated: false,
        consumedPocket: !this.freeBuildMode,
      });
      return { ok: true };
    }

    if (variantItemId === 'train_stop') {
      if (this.isTileWaterBlockedForPlacement(gx, gz, variantItemId)) {
        return { ok: false, reason: 'Train stops require dry land' };
      }
      if (this.hasCliffAt(gx, gz)) {
        return { ok: false, reason: 'Train stops cannot be placed on cliffs' };
      }
      if (!this.consumeOrAutoCraftPlacementItem(variantItemId)) {
        return { ok: false, reason: 'Craft Train stop first' };
      }
      const stop = this.railNetwork.placeTrainStop(gx, gz, cardinalDir16);
      if (!stop) {
        if (!this.freeBuildMode) this.addPocketItem(variantItemId, 1);
        return { ok: false, reason: 'Cannot place Train stop here' };
      }
      this.topologyRevision++;
      this.recordRecentTool(variantItemId);
      return { ok: true };
    }

    if (variantItemId === 'rail_signal' || variantItemId === 'rail_chain_signal') {
      const elevated = this.railElevatedLayer && elevatedUnlocked;
      const snappedSig = this.railNetwork.snapSignalPlacement(
        gx,
        gz,
        this.railDir16,
        elevated
      );
      if (!snappedSig) {
        return {
          ok: false,
          reason: 'Place Rail signals on the right-hand side of a track (not on sloped ramps)',
        };
      }
      if (!this.consumeOrAutoCraftPlacementItem(variantItemId)) {
        return { ok: false, reason: `Craft ${getCapytorioItemMeta(variantItemId).name} first` };
      }
      const sig = this.railNetwork.placeSignal(
        snappedSig.gx,
        snappedSig.gz,
        snappedSig.dir16,
        snappedSig.elevated,
        variantItemId === 'rail_chain_signal'
      );
      if (!sig) {
        if (!this.freeBuildMode) this.addPocketItem(variantItemId, 1);
        return { ok: false, reason: 'Cannot place Rail signal here' };
      }
      this.topologyRevision++;
      this.recordRecentTool(variantItemId);
      return { ok: true };
    }

    // Default: 'rail'
    const elevated = this.railElevatedLayer;
    if (elevated && !elevatedUnlocked) {
      return { ok: false, reason: 'Research Elevated rail technology first' };
    }
    if (!elevated && this.isTileWaterBlockedForPlacement(gx, gz, 'rail')) {
      return { ok: false, reason: 'Ground rails cannot cross water — switch to Elevated rails or place Landfill' };
    }
    if (!elevated && this.hasCliffAt(gx, gz)) {
      return { ok: false, reason: 'Ground rails cannot cross cliffs — clear with Cliff explosives or use Elevated rails' };
    }
    const snapped = this.railPlanner
      ? this.railPlanner.snapSinglePiece(gx, gz, this.railDir16, elevated, this.railNetwork)
      : { gx, gz, dir16: this.railDir16, elevated, kind: 'straight' as const };
    const pieceCost = this.railNetwork.getRailItemCostForKind(snapped.kind);
    if (!this.consumeOrAutoCraftPlacementItem('rail', pieceCost)) {
      return {
        ok: false,
        reason: pieceCost > 1 ? `Need ${pieceCost} Rail items to place this piece` : 'Craft Rail first',
      };
    }
    const seg = this.railNetwork.placeRail(
      snapped.gx,
      snapped.gz,
      snapped.dir16,
      snapped.elevated,
      snapped.kind,
      snapped.curveEndDir16
    );
    if (!seg) {
      if (!this.freeBuildMode) this.addPocketItem('rail', pieceCost);
      return { ok: false, reason: elevated ? 'Elevated rail needs a Rail support or Ramp within 14 tiles' : 'Cannot place Rail here' };
    }
    this.topologyRevision++;
    this.recordRecentTool('rail');
    this.recordRailHistoryDelta('Place Rail', {
      entityKind: 'rail',
      action: 'place',
      gx: seg.gx,
      gz: seg.gz,
      dir16: seg.dir16,
      elevated: seg.elevated,
      railKind: seg.kind,
      ...(seg.curveEndDir16 !== undefined ? { curveEndDir16: seg.curveEndDir16 } : {}),
      railCost: pieceCost,
      consumedPocket: !this.freeBuildMode,
    });
    return { ok: true };
  }

  /**
   * Read-only check matching `demolishAt` so desktop right-click/drag can demolish
   * when initiated over a structure/rail/vehicle and smoothly walk on empty ground.
   */
  public hasDemolishableAt(gx: number, gz: number): boolean {
    if (this.getMachineAt(gx, gz)) return true;
    const lx = gx * CAPYTORIO_TILE_SIZE;
    const lz = gz * CAPYTORIO_TILE_SIZE;
    if (this.vehicleSystem?.getVehicleAt(lx, lz, 2.5)) return true;
    if (this.railNetwork) {
      const train = this.railNetwork.findTrainAt(lx, lz, 3.0);
      if (train && train.cars.length > 0) return true;
      if (this.railNetwork.getSignalAt(gx, gz, true)) return true;
      if (this.railNetwork.getSignalAt(gx, gz, false)) return true;
      if (this.railNetwork.getTrainStopAt(gx, gz)) return true;
      if (
        this.railNetwork.getSegmentAt(gx, gz, true) ||
        this.railNetwork.findSegmentNear(gx, gz, true, 1.6) ||
        this.railNetwork.getSegmentAt(gx, gz, false) ||
        this.railNetwork.findSegmentNear(gx, gz, false, 1.6)
      ) {
        return true;
      }
      const ramps = this.railNetwork.getAllRamps();
      for (let i = 0; i < ramps.length; i++) {
        const r = ramps[i];
        if (Math.abs(r.gx - gx) <= 2 && Math.abs(r.gz - gz) <= 2) return true;
      }
      const supports = this.railNetwork.getAllSupports();
      for (let i = 0; i < supports.length; i++) {
        const s = supports[i];
        if (Math.abs(s.gx - gx) <= 1 && Math.abs(s.gz - gz) <= 1) return true;
      }
      if (this.railNetwork.hasGhostRailAt(gx, gz)) return true;
    }
    return false;
  }

  public demolishAt(
    gx: number,
    gz: number,
    skipRefund: boolean = false
  ): CapytorioMachineType | null {
    const m = this.getMachineAt(gx, gz);
    if (!m) {
      const lx = gx * CAPYTORIO_TILE_SIZE;
      const lz = gz * CAPYTORIO_TILE_SIZE;
      if (this.vehicleSystem) {
        const veh = this.vehicleSystem.getVehicleAt(lx, lz, 2.5);
        if (veh && this.vehicleSystem.removeVehicle(veh.id)) {
          if (this.inspectedVehicleId === veh.id) {
            this.inspectedVehicleId = null;
            this.inspectedTile = null;
          }
          this.addPocketItem(veh.kind, 1);
          this.topologyRevision++;
          return 'chest';
        }
      }
      if (this.railNetwork) {
        const train = this.railNetwork.findTrainAt(lx, lz, 3.0);
        if (train && train.cars.length > 0) {
          let bestCar = train.cars[0];
          let bestDSq = Infinity;
          for (let ci = 0; ci < train.cars.length; ci++) {
            const c = train.cars[ci];
            const dSq = (c.lx - lx) * (c.lx - lx) + (c.lz - lz) * (c.lz - lz);
            if (dSq < bestDSq) {
              bestDSq = dSq;
              bestCar = c;
            }
          }
          if (this.railNetwork.removeRollingStock(bestCar.id)) {
            if (this.inspectedTrainId === train.id && !this.railNetwork.getTrainById(train.id)) {
              this.inspectedTrainId = null;
              this.inspectedTile = null;
            }
            if (this.embarkedTrainId === train.id && !this.getEmbarkedTrain()) {
              this.embarkedTrainId = null;
            }
            this.addPocketItem(
              encodeQualityItemKey(bestCar.kind, normalizeCapytorioQuality(bestCar.quality)),
              1
            );
            this.topologyRevision++;
            return 'chest';
          }
        }
        const sigElev = this.railNetwork.getSignalAt(gx, gz, true);
        if (sigElev && this.railNetwork.removeSignal(gx, gz, true)) {
          this.addPocketItem(sigElev.isChain ? 'rail_chain_signal' : 'rail_signal', 1);
          this.topologyRevision++;
          return 'chest';
        }
        const sigGnd = this.railNetwork.getSignalAt(gx, gz, false);
        if (sigGnd && this.railNetwork.removeSignal(gx, gz, false)) {
          this.addPocketItem(sigGnd.isChain ? 'rail_chain_signal' : 'rail_signal', 1);
          this.topologyRevision++;
          return 'chest';
        }
        const stopToRemove = this.railNetwork.getTrainStopAt(gx, gz);
        if (this.railNetwork.removeTrainStop(gx, gz)) {
          if (stopToRemove) {
            this.circuitNetwork.removeMachineWires(railStopCircuitId(stopToRemove.id));
          }
          this.addPocketItem('train_stop', 1);
          this.topologyRevision++;
          return 'chest';
        }
        const segElev =
          this.railNetwork.getSegmentAt(gx, gz, true) ??
          this.railNetwork.findSegmentNear(gx, gz, true, 1.6);
        if (this.railNetwork.removeRail(gx, gz, true)) {
          const refundElev = segElev ? this.railNetwork.getRailItemCostForKind(segElev.kind) : 1;
          this.addPocketItem('rail', refundElev);
          this.topologyRevision++;
          return 'chest';
        }
        const segGnd =
          this.railNetwork.getSegmentAt(gx, gz, false) ??
          this.railNetwork.findSegmentNear(gx, gz, false, 1.6);
        if (this.railNetwork.removeRail(gx, gz, false)) {
          const refundGnd = segGnd ? this.railNetwork.getRailItemCostForKind(segGnd.kind) : 1;
          this.addPocketItem('rail', refundGnd);
          this.topologyRevision++;
          return 'chest';
        }
        if (this.railNetwork.removeRamp(gx, gz)) {
          this.addPocketItem('rail_ramp', 1);
          this.topologyRevision++;
          return 'chest';
        }
        if (this.railNetwork.removeSupport(gx, gz)) {
          this.addPocketItem('rail_support', 1);
          this.topologyRevision++;
          return 'chest';
        }
        if (this.railNetwork.removeGhostRailAt(gx, gz)) {
          this.topologyRevision++;
          return 'chest';
        }
      }
      return null;
    }
    const anchorKey = tileKey(m.gx, m.gz);
    const beforeSnap = this.snapshotMachineForUndo(m);
    const refundItemId = m.variantItemId ?? CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[m.type];
    const resolved = resolveCapytorioPlaceableSpec(refundItemId);
    // 100% friendly refund of building item + buffered items + belt items (skipped for spent traps)
    if (!skipRefund) {
      this.addPocketItem(encodeQualityItemKey(refundItemId, m.quality), 1);
    }
    for (const [k, v] of Object.entries(m.inputBuffer) as Array<[CapytorioItemId, number]>) {
      if (v > 0) this.addPocketItem(k, v);
    }
    for (const [k, v] of Object.entries(m.outputBuffer) as Array<[CapytorioItemId, number]>) {
      if (v > 0) this.addPocketItem(k, v);
    }
    for (let i = 0; i < m.beltItems.length; i++) {
      this.addPocketItem(m.beltItems[i].item, m.beltItems[i].stackCount ?? 1);
    }
    if (m.holdingItem) {
      this.addPocketItem(m.holdingItem, Math.max(1, m.inserterHeldCount ?? 1));
    }
    if (m.modules && m.modules.length > 0) {
      for (let i = 0; i < m.modules.length; i++) {
        this.addPocketItem(m.modules[i], 1);
      }
    }
    this.unregisterMachineOccupancy(m);
    this.machines.delete(anchorKey);
    this.circuitNetwork.removeMachineWires(m.id);
    this.heatNetwork.markDirty();
    if (this.inspectedKey === anchorKey) {
      this.inspectedKey = null;
      this.inspectedRawTile = null;
    }
    if (this.lastRotatedBeltKey === anchorKey) this.lastRotatedBeltKey = null;
    if (this.inspectedTile && this.inspectedTile.gx === gx && this.inspectedTile.gz === gz) {
      this.inspectedTile = { gx, gz };
      this.inspectedRawTile = null;
    }
    this.machineListDirty = true;
    this.topologyRevision++;
    this.recomputePowerMetrics();
    this.recordHistoryDelta(
      `Remove ${resolved?.shortName ?? CAPYTORIO_MACHINE_SPECS[m.type].shortName}`,
      m.gx,
      m.gz,
      beforeSnap,
      null
    );
    return m.type;
  }

  /**
   * Drag-safe placement helper: skips already-occupied tiles and automatically aligns
   * Transport Belts along orthogonal drag steps (orienting both the new tile and previous
   * drag tile so multi-tile belt runs and corners connect seamlessly).
   */
  public placeMachineDuringDrag(
    toolOrType: string,
    gx: number,
    gz: number,
    prevPlacedGx: number | null,
    prevPlacedGz: number | null,
    alignPrevTile: boolean = false
  ): { ok: boolean; machine?: CapytorioMachine; appliedDir: CapytorioDirection } {
    let targetDir = this.selectedDir;
    if (toolOrType === 'rail') {
      if (prevPlacedGx !== null && prevPlacedGz !== null) {
        const dx = gx - prevPlacedGx;
        const dz = gz - prevPlacedGz;
        if (dx !== 0 || dz !== 0) {
          const angleRad = Math.atan2(dx, -dz);
          const dir16 = ((Math.round((angleRad / (Math.PI * 2)) * 16) % 16) + 16) % 16;
          this.railDir16 = dir16;
          targetDir = (Math.round(dir16 / 4) & 3) as CapytorioDirection;
          this.selectedDir = targetDir;
        }
      }
      const res = this.placeMachine('rail', gx, gz, targetDir);
      return {
        ok: res.ok,
        machine: res.machine,
        appliedDir: targetDir,
      };
    }

    if (prevPlacedGx !== null && prevPlacedGz !== null) {
      const dx = gx - prevPlacedGx;
      const dz = gz - prevPlacedGz;
      if (Math.abs(dx) + Math.abs(dz) === 1) {
        if (dz < 0) targetDir = 0;
        else if (dx > 0) targetDir = 1;
        else if (dz > 0) targetDir = 2;
        else if (dx < 0) targetDir = 3;
        this.selectedDir = targetDir;
        if (alignPrevTile) {
          const prevM = this.getMachineAt(prevPlacedGx, prevPlacedGz);
          if (prevM && prevM.type === 'belt' && prevM.dir !== targetDir) {
            const beforePrev = this.snapshotMachineForUndo(prevM);
            prevM.dir = targetDir;
            this.topologyRevision++;
            this.recordHistoryDelta(
              'Align Belt',
              prevPlacedGx,
              prevPlacedGz,
              beforePrev,
              this.snapshotMachineForUndo(prevM)
            );
          }
        }
      }
    }
    const fp = getCapytorioToolFootprint(toolOrType, targetDir);
    const resolvedDrag = resolveCapytorioPlaceableSpec(toolOrType);
    const allowReplaceBelts =
      resolvedDrag?.baseType === 'splitter' || resolvedDrag?.baseType === 'tunnel';
    const canReplaceChest = this.canFastReplaceChestAt(gx, gz, toolOrType);
    const allowElevatedSignalDrag =
      (toolOrType === 'rail_signal' || toolOrType === 'rail_chain_signal') &&
      this.railElevatedLayer &&
      (this.freeBuildMode || this.unlockedTechs.has('elevated_rail'));
    if (
      !canReplaceChest &&
      !allowElevatedSignalDrag &&
      !this.canFootprintFit(
        gx,
        gz,
        fp.width,
        fp.height,
        undefined,
        toolOrType === 'offshore_pump',
        allowReplaceBelts
      )
    ) {
      return { ok: false, appliedDir: targetDir };
    }
    const res = this.placeMachine(toolOrType, gx, gz, targetDir);
    return {
      ok: res.ok,
      machine: res.machine,
      appliedDir: targetDir,
    };
  }

  public isBeltToolSelected(): boolean {
    return isCapytorioBeltToolId(this.selectedTool);
  }

  public isUndergroundBeltToolSelected(): boolean {
    const resolved = resolveCapytorioPlaceableSpec(this.selectedTool);
    return resolved?.baseType === 'tunnel';
  }

  public isElectricPoleToolSelected(): boolean {
    return isCapytorioElectricPoleVariant(this.selectedTool);
  }

  public canStartBeltReorientDragAt(
    gx: number,
    gz: number,
    requireInspectedOrRotated: boolean = false
  ): boolean {
    const m = this.getMachineAt(gx, gz);
    if (!m || m.type !== 'belt') return false;
    if (!requireInspectedOrRotated) return true;
    const key = tileKey(m.gx, m.gz);
    return this.inspectedKey === key || this.lastRotatedBeltKey === key;
  }

  /**
   * Reorients an existing Transport Belt to `targetDir` in-place (preserving buffered belt items
   * and flipping item lane/progress on 180-degree reversals so items do not jump across the tile).
   * Returns true only when the direction actually changed.
   */
  public setBeltDirectionAt(
    gx: number,
    gz: number,
    targetDir: CapytorioDirection
  ): boolean {
    const m = this.getMachineAt(gx, gz);
    if (!m || m.type !== 'belt' || m.dir === targetDir) {
      return false;
    }
    const beforeSnap = this.snapshotMachineForUndo(m);
    const isReverse180 = targetDir === oppositeCapytorioDir(m.dir);
    m.dir = targetDir;
    if (m.beltItems.length > 0) {
      this.clearTransientBeltItemGlide(m);
      if (isReverse180) {
        for (let i = 0; i < m.beltItems.length; i++) {
          const bi = m.beltItems[i];
          bi.lane = bi.lane === 0 ? 1 : 0;
          const flipped = 1 - bi.progress;
          bi.progress = flipped < 0 ? 0 : flipped > 1 ? 1 : flipped;
        }
      }
    }
    this.topologyRevision++;
    this.recordHistoryDelta(
      'Reorient Belt',
      m.gx,
      m.gz,
      beforeSnap,
      this.snapshotMachineForUndo(m)
    );
    return true;
  }

  /**
   * Begins a stateful smart belt drag session anchored at (startGx, startGz).
   * Supports gap-free straight/L-corner belt placement (`allowPlace = true`) and
   * bidirectional existing belt-line reversal (both head-drag and tail reverse-pull).
   */
  private canAutoCraftSmartDragStock(itemId: CapytorioItemId, minRequired: number = 1): boolean {
    return canInstantAutoCraftStockInHost(this.craftingQueueHost, itemId, minRequired);
  }

  private ensureAutoCraftSmartDragStock(itemId: CapytorioItemId, minRequired: number = 1): number {
    return tryInstantAutoCraftStockInHost(this.craftingQueueHost, itemId, minRequired);
  }

  private probeSmartBeltNeighborDir(
    gx: number,
    gz: number,
    dir: CapytorioDirection,
    out: SmartBeltTileSignal
  ): void {
    const dx = DIR_DX[dir];
    const dz = DIR_DZ[dir];
    let feedsInto = false;
    let acceptsFrom = false;

    const backM = this.getMachineAt(gx - dx, gz - dz);
    if (backM) {
      if (backM.type === 'belt' && backM.dir === dir) {
        feedsInto = true;
      } else if (backM.type === 'splitter' && backM.dir === dir) {
        const ports = computeSplitterPortsInto(
          backM.gx,
          backM.gz,
          backM.dir,
          this.smartProbeSplitterScratch
        );
        if (
          (ports.leftOutGx === gx && ports.leftOutGz === gz) ||
          (ports.rightOutGx === gx && ports.rightOutGz === gz)
        ) {
          feedsInto = true;
        }
      } else if (backM.type === 'tunnel' && backM.dir === dir) {
        const role = this.getTunnelRole(backM);
        const partner = this.getTunnelPartner(backM);
        // Output hoods (and unpaired entrance hoods) feed forward into (gx, gz)
        if (role === 'output' || !partner) {
          feedsInto = true;
        }
      } else if (backM.type === 'drill') {
        const dfp = this.getMachineFootprint(backM);
        const eject = computeMachineFrontEjectTileInto(
          backM.gx,
          backM.gz,
          dfp.width,
          dfp.height,
          backM.dir,
          this.smartProbeEjectScratch,
          Boolean(backM.flipped)
        );
        if (eject.targetGx === gx && eject.targetGz === gz && backM.dir === dir) {
          feedsInto = true;
        }
      }
    }

    const frontM = this.getMachineAt(gx + dx, gz + dz);
    if (frontM) {
      if (frontM.type === 'belt' && frontM.dir === dir) {
        acceptsFrom = true;
      } else if (frontM.type === 'splitter' && frontM.dir === dir) {
        const ports = computeSplitterPortsInto(
          frontM.gx,
          frontM.gz,
          frontM.dir,
          this.smartProbeSplitterScratch
        );
        if (
          (ports.leftGx - dx === gx && ports.leftGz - dz === gz) ||
          (ports.rightGx - dx === gx && ports.rightGz - dz === gz)
        ) {
          acceptsFrom = true;
        }
      } else if (frontM.type === 'tunnel' && frontM.dir === dir) {
        // Entrance underground belts accept inline rear feed; paired exits have a closed rear bulkhead
        if (this.getTunnelRole(frontM) !== 'output') {
          acceptsFrom = true;
        }
      }
    }

    out.feedsInto = feedsInto;
    out.acceptsFrom = acceptsFrom;
  }

  /**
   * Zero-allocation evaluation of whether placing an underground belt of `variantId` facing `dir`
   * at `(gx, gz)` would act as an `'output'` exit paired with an upstream tunnel or an `'input'`
   * entrance (optionally pairing with a downstream tunnel), writing directly into `out`.
   */
  private evaluateHypotheticalTunnelLinkInto(
    variantId: string,
    gx: number,
    gz: number,
    dir: CapytorioDirection,
    out: CapytorioSmartPlacementPreview
  ): void {
    const maxSpan = CAPYTORIO_UNDERGROUND_BELT_MAX_SPAN[variantId] ?? 5;
    const dx = DIR_DX[dir];
    const dz = DIR_DZ[dir];
    let upstreamCount = 0;
    let nearestUpstream: CapytorioMachine | null = null;
    let curGx = gx;
    let curGz = gz;
    for (let hop = 0; hop < 32; hop++) {
      let foundPrev = false;
      for (let dist = 1; dist <= maxSpan; dist++) {
        const prevM = this.getMachineAt(curGx - dx * dist, curGz - dz * dist);
        if (
          prevM &&
          prevM.type === 'tunnel' &&
          prevM.dir === dir &&
          (prevM.variantItemId ?? 'underground_belt') === variantId
        ) {
          if (upstreamCount === 0) nearestUpstream = prevM;
          upstreamCount++;
          curGx = prevM.gx;
          curGz = prevM.gz;
          foundPrev = true;
          break;
        }
      }
      if (!foundPrev) break;
    }
    if ((upstreamCount & 1) === 1) {
      out.tunnelRole = 'output';
      out.tunnelPartner = nearestUpstream;
      return;
    }
    for (let dist = 1; dist <= maxSpan; dist++) {
      const nextM = this.getMachineAt(gx + dx * dist, gz + dz * dist);
      if (
        nextM &&
        nextM.type === 'tunnel' &&
        nextM.dir === dir &&
        (nextM.variantItemId ?? 'underground_belt') === variantId
      ) {
        out.tunnelRole = 'input';
        out.tunnelPartner = nextM;
        return;
      }
    }
    out.tunnelRole = 'input';
    out.tunnelPartner = null;
  }

  /**
   * Zero-allocation unified smart placement preview resolver shared by live 3D hover ghosts,
   * single-click placement, and `[R]` rotation so what the player sees is 100% what gets placed:
   * - Belts: auto-aligns to feeding/receiving inline neighbors unless manually rotated on this tile.
   * - Underground belts: inherits hovered belt dir, auto-completes unpaired upstream tunnels within
   *   `maxSpan`, or aligns to inline belt neighbors, and reports exact `'input'`/`'output'` role + partner.
   * - Splitters: auto-aligns to hovered/adjacent belts and picks the optimal 2x1/1x2 anchor that
   *   avoids obstacles and straddles parallel 2-lane buses regardless of which lane is hovered.
   */
  public resolveSmartPlacementPreviewInto(
    toolId: string,
    hoveredGx: number,
    hoveredGz: number,
    out: CapytorioSmartPlacementPreview
  ): CapytorioSmartPlacementPreview {
    const curKey = tileKey(hoveredGx, hoveredGz);
    if (this.manualDirLockTileKey !== null && this.manualDirLockTileKey !== curKey) {
      this.manualDirLockTileKey = null;
    }
    const manualLocked = this.manualDirLockTileKey === curKey;
    const resolved = resolveCapytorioPlaceableSpec(toolId);

    out.tunnelRole = 'input';
    out.tunnelPartner = null;

    if (!resolved) {
      out.dir = this.selectedDir;
      out.anchorGx = hoveredGx;
      out.anchorGz = hoveredGz;
      out.width = 1;
      out.height = 1;
      return out;
    }

    if (isCapytorioSplitterToolId(resolved.id)) {
      const sp = resolveIntelligentSplitterPlacementInto(
        hoveredGx,
        hoveredGz,
        this.selectedDir,
        manualLocked,
        this.smartSplitterQuery,
        this.smartSplitterResultScratch
      );
      out.dir = sp.dir;
      out.anchorGx = sp.anchorGx;
      out.anchorGz = sp.anchorGz;
      out.width = sp.width;
      out.height = sp.height;
      return out;
    }

    if (isCapytorioUndergroundBeltToolId(resolved.id)) {
      let dir: CapytorioDirection = this.selectedDir;
      if (!manualLocked) {
        const hoveredM = this.getMachineAt(hoveredGx, hoveredGz);
        if (hoveredM && hoveredM.type === 'belt') {
          dir = hoveredM.dir;
        } else {
          // Check if an unpaired same-tier entrance tunnel is directly upstream within maxSpan
          const maxSpan = CAPYTORIO_UNDERGROUND_BELT_MAX_SPAN[resolved.id] ?? 5;
          let matchedUpstreamDir: CapytorioDirection | null = null;
          let matchedDist = Infinity;
          for (let d = 0; d < 4; d++) {
            const candDir = d as CapytorioDirection;
            const dx = DIR_DX[candDir];
            const dz = DIR_DZ[candDir];
            for (let dist = 1; dist <= maxSpan; dist++) {
              const candM = this.getMachineAt(hoveredGx - dx * dist, hoveredGz - dz * dist);
              if (
                candM &&
                candM.type === 'tunnel' &&
                candM.dir === candDir &&
                (candM.variantItemId ?? 'underground_belt') === resolved.id
              ) {
                const role = this.getTunnelRole(candM);
                const partner = this.getTunnelPartner(candM);
                if (role === 'input' && !partner) {
                  if (
                    candDir === this.selectedDir ||
                    matchedUpstreamDir === null ||
                    dist < matchedDist
                  ) {
                    matchedUpstreamDir = candDir;
                    matchedDist = dist;
                    if (candDir === this.selectedDir) break;
                  }
                }
                break;
              }
            }
          }
          if (matchedUpstreamDir !== null) {
            dir = matchedUpstreamDir;
          } else {
            dir = inferSmartBeltPlacementDir(
              hoveredGx,
              hoveredGz,
              this.selectedDir,
              this.smartBeltNeighborQuery
            );
          }
        }
      }
      this.evaluateHypotheticalTunnelLinkInto(resolved.id, hoveredGx, hoveredGz, dir, out);
      out.dir = dir;
      out.anchorGx = hoveredGx;
      out.anchorGz = hoveredGz;
      out.width = 1;
      out.height = 1;
      return out;
    }

    if (isCapytorioBeltToolId(resolved.id)) {
      let dir: CapytorioDirection = this.selectedDir;
      if (!manualLocked) {
        const hoveredM = this.getMachineAt(hoveredGx, hoveredGz);
        if (!hoveredM) {
          dir = inferSmartBeltPlacementDir(
            hoveredGx,
            hoveredGz,
            this.selectedDir,
            this.smartBeltNeighborQuery
          );
        }
      }
      out.dir = dir;
      out.anchorGx = hoveredGx;
      out.anchorGz = hoveredGz;
      out.width = 1;
      out.height = 1;
      return out;
    }

    const anchor = getCapytorioPlacementAnchor(hoveredGx, hoveredGz, resolved.id, this.selectedDir);
    out.dir = this.selectedDir;
    out.anchorGx = anchor.gx;
    out.anchorGz = anchor.gz;
    out.width = anchor.width;
    out.height = anchor.height;
    return out;
  }

  public resolveSmartPlacementPreview(
    toolId: string,
    hoveredGx: number,
    hoveredGz: number
  ): CapytorioSmartPlacementPreview {
    const res = this.resolveSmartPlacementPreviewInto(
      toolId,
      hoveredGx,
      hoveredGz,
      this.smartPlacementPreviewScratch
    );
    return {
      dir: res.dir,
      anchorGx: res.anchorGx,
      anchorGz: res.anchorGz,
      width: res.width,
      height: res.height,
      tunnelRole: res.tunnelRole,
      tunnelPartner: res.tunnelPartner,
    };
  }

  public createSmartBeltDragSession(
    toolId: string,
    startGx: number,
    startGz: number,
    allowPlace: boolean = true,
    autoCraft: boolean = true,
    autoUnderground: boolean = true
  ): SmartBeltDragSession {
    const startMachine = this.getMachineAt(startGx, startGz);
    const startBeltDir =
      startMachine && startMachine.type === 'belt' ? startMachine.dir : null;
    return {
      toolId: isCapytorioBeltToolId(toolId)
        ? (resolveCapytorioPlaceableSpec(toolId)?.id ?? 'transport_belt')
        : 'transport_belt',
      allowPlace,
      autoCraft,
      autoUnderground,
      startGx,
      startGz,
      cursorGx: startGx,
      cursorGz: startGz,
      startBeltDir,
      originHandled: false,
      flowMode: 'undecided',
      lastTravelDir: null,
      placedCount: 0,
      reorientedCount: 0,
      touchedKeys: new Set<string>(),
      lastStepHadBelt: startBeltDir !== null,
    };
  }

  /**
   * Advances an active smart belt drag session to (targetGx, targetGz), interpolating
   * any skipped orthogonal tiles so fast pointer sweeps produce continuous oriented lines,
   * automatic 90-degree corners, and seamless belt-line reversal.
   */
  public stepSmartBeltDrag(
    session: SmartBeltDragSession,
    targetGx: number,
    targetGz: number
  ): SmartBeltDragStepResult {
    const changedTiles: Array<{ gx: number; gz: number; kind: 'place' | 'reorient' }> = [];
    if (targetGx === session.cursorGx && targetGz === session.cursorGz) {
      return {
        changed: false,
        placedDelta: 0,
        reorientedDelta: 0,
        appliedDir: this.selectedDir,
        changedTiles,
      };
    }

    if (!session.touchedKeys) {
      session.touchedKeys = new Set<string>();
    }

    const steps = computeSmartBeltDragSteps(
      session.cursorGx,
      session.cursorGz,
      targetGx,
      targetGz,
      session.lastTravelDir
    );
    if (steps.length === 0) {
      return {
        changed: false,
        placedDelta: 0,
        reorientedDelta: 0,
        appliedDir: this.selectedDir,
        changedTiles,
      };
    }

    let placedDelta = 0;
    let reorientedDelta = 0;
    const allowAutoCraft = session.autoCraft !== false;

    if (!session.originHandled) {
      const firstStep = steps[0];
      const nextM = this.getMachineAt(firstStep.gx, firstStep.gz);
      const nextBeltDir = nextM && nextM.type === 'belt' ? nextM.dir : null;
      const resolvedMode = resolveSmartBeltDragFlowMode(
        session.startBeltDir,
        firstStep.travelDir,
        nextBeltDir
      );
      session.flowMode = resolvedMode;
      const originTargetDir = resolveSmartBeltStepTargetDir(resolvedMode, firstStep.travelDir);
      this.selectedDir = originTargetDir;

      const originM = this.getMachineAt(session.startGx, session.startGz);
      if (originM && originM.type === 'belt') {
        session.touchedKeys.add(tileKey(session.startGx, session.startGz));
        session.lastStepHadBelt = true;
        if (resolvedMode === 'forward') {
          if (this.setBeltDirectionAt(session.startGx, session.startGz, originTargetDir)) {
            reorientedDelta++;
            session.reorientedCount++;
            changedTiles.push({ gx: session.startGx, gz: session.startGz, kind: 'reorient' });
          }
        }
      } else if (!originM && session.allowPlace) {
        if (allowAutoCraft && this.canFootprintFit(session.startGx, session.startGz, 1, 1)) {
          this.ensureAutoCraftSmartDragStock(session.toolId, 1);
        }
        const res = this.placeMachine(
          session.toolId,
          session.startGx,
          session.startGz,
          originTargetDir
        );
        if (res.ok) {
          placedDelta++;
          session.placedCount++;
          session.touchedKeys.add(tileKey(session.startGx, session.startGz));
          session.lastStepHadBelt = true;
          changedTiles.push({ gx: session.startGx, gz: session.startGz, kind: 'place' });
        }
      }
      session.originHandled = true;
    }

    const activeFlowMode: 'forward' | 'reverse_pull' =
      session.flowMode === 'reverse_pull' ? 'reverse_pull' : 'forward';
    const beltJumpMap = resolveSmartDragUndergroundMapping(session.toolId);

    for (let i = 0; i < steps.length; i++) {
      const step = steps[i];
      const prevGx = session.cursorGx;
      const prevGz = session.cursorGz;
      const targetDir = resolveSmartBeltStepTargetDir(activeFlowMode, step.travelDir);

      const existingM = this.getMachineAt(step.gx, step.gz);
      const stepKey = tileKey(step.gx, step.gz);
      let stepHasBelt = false;
      let jumpedUnderground = false;
      let skippedBacktrack = false;

      if (existingM) {
        if (existingM.type === 'belt') {
          // Protect belts just laid during this same forward build drag from accidental
          // 1-tile pointer/touch jitter backtracking 180 degrees onto our own fresh belt line.
          const isSelfBacktrack =
            session.allowPlace &&
            activeFlowMode === 'forward' &&
            session.touchedKeys.has(stepKey) &&
            existingM.dir === oppositeCapytorioDir(targetDir);
          const isPerpendicularCrossingBelt =
            session.allowPlace &&
            activeFlowMode === 'forward' &&
            session.autoUnderground !== false &&
            beltJumpMap !== null &&
            existingM.dir !== targetDir &&
            existingM.dir !== oppositeCapytorioDir(targetDir);
          if (isSelfBacktrack) {
            skippedBacktrack = true;
          } else if (!isPerpendicularCrossingBelt) {
            stepHasBelt = true;
            session.touchedKeys.add(stepKey);
            this.selectedDir = targetDir;
            if (this.setBeltDirectionAt(step.gx, step.gz, targetDir)) {
              reorientedDelta++;
              session.reorientedCount++;
              changedTiles.push({ gx: step.gx, gz: step.gz, kind: 'reorient' });
            }
          }
        }
      } else if (session.allowPlace) {
        this.selectedDir = targetDir;
        // Check if we crossed one or more obstacle tiles (buildings, water, cliffs, or
        // perpendicular belts/tunnels) along this axis and can auto-jump with Underground belts!
        if (
          session.autoUnderground !== false &&
          activeFlowMode === 'forward' &&
          beltJumpMap &&
          this.canFootprintFit(step.gx, step.gz, 1, 1)
        ) {
          const backDx = -DIR_DX[step.travelDir];
          const backDz = -DIR_DZ[step.travelDir];
          const behindGx = step.gx + backDx;
          const behindGz = step.gz + backDz;
          const behindM = this.getMachineAt(behindGx, behindGz);
          const behindIsWater = isCapytorioWaterTerrain(
            sampleCapytorioTerrain(behindGx, behindGz)
          );
          const behindIsCliff = this.hasCliffAt(behindGx, behindGz);
          const behindIsObstacle =
            behindIsWater ||
            behindIsCliff ||
            Boolean(behindM && behindM.type !== 'belt' && behindM.type !== 'tunnel') ||
            Boolean(
              behindM &&
                (behindM.type === 'belt' || behindM.type === 'tunnel') &&
                behindM.dir !== targetDir &&
                behindM.dir !== oppositeCapytorioDir(targetDir)
            );
          if (behindIsObstacle) {
            // Walk back along -travelDir to find the entry belt immediately before the obstacle
            for (let span = 2; span <= beltJumpMap.maxCenterSpan; span++) {
              const candEx = step.gx + backDx * span;
              const candEz = step.gz + backDz * span;
              const candM = this.getMachineAt(candEx, candEz);
              if (candM && candM.type === 'belt' && candM.dir === targetDir) {
                const ugStock = this.freeBuildMode
                  ? 999
                  : this.getPocketItemCount(beltJumpMap.undergroundToolId);
                const ugAvailable =
                  ugStock >= 2
                    ? ugStock
                    : allowAutoCraft &&
                        this.canAutoCraftSmartDragStock(beltJumpMap.undergroundToolId, 2)
                      ? 2
                      : ugStock;
                const jump = evaluateUndergroundObstacleJump({
                  mapping: beltJumpMap,
                  entryGx: candEx,
                  entryGz: candEz,
                  exitGx: step.gx,
                  exitGz: step.gz,
                  travelDir: step.travelDir,
                  undergroundAvailableCount: ugAvailable,
                  canPlaceEntry: (ex, ez) =>
                    this.canFootprintFit(ex, ez, 1, 1, undefined, false, true),
                  canPlaceExit: (ex, ez) => this.canFootprintFit(ex, ez, 1, 1),
                });
                if (jump) {
                  // Demolish the pre-obstacle straight belt (100% refund) and install matched entry+exit tunnels
                  const savedEntryToolId = candM.variantItemId ?? session.toolId;
                  const savedEntryDir = candM.dir;
                  this.demolishAt(jump.entryGx, jump.entryGz);
                  if (allowAutoCraft) {
                    this.ensureAutoCraftSmartDragStock(jump.undergroundToolId, 2);
                  }
                  const rEntry = this.placeMachine(
                    jump.undergroundToolId,
                    jump.entryGx,
                    jump.entryGz,
                    jump.entryDir
                  );
                  const rExit = rEntry.ok
                    ? this.placeMachine(
                        jump.undergroundToolId,
                        jump.exitGx,
                        jump.exitGz,
                        jump.exitDir
                      )
                    : { ok: false };
                  if (rEntry.ok && rExit.ok) {
                    stepHasBelt = true;
                    jumpedUnderground = true;
                    placedDelta += 2;
                    session.placedCount += 2;
                    session.touchedKeys.add(tileKey(jump.entryGx, jump.entryGz));
                    session.touchedKeys.add(stepKey);
                    changedTiles.push(
                      { gx: jump.entryGx, gz: jump.entryGz, kind: 'place' },
                      { gx: jump.exitGx, gz: jump.exitGz, kind: 'place' }
                    );
                  } else {
                    // Roll back partial failure so the original pre-obstacle belt stays intact
                    if (rEntry.ok) this.demolishAt(jump.entryGx, jump.entryGz);
                    this.placeMachine(savedEntryToolId, jump.entryGx, jump.entryGz, savedEntryDir);
                  }
                }
                break;
              }
            }
          }
        }

        if (!jumpedUnderground) {
          if (allowAutoCraft && this.canFootprintFit(step.gx, step.gz, 1, 1)) {
            this.ensureAutoCraftSmartDragStock(session.toolId, 1);
          }
          const placedRes = this.placeMachine(session.toolId, step.gx, step.gz, targetDir);
          if (placedRes.ok) {
            stepHasBelt = true;
            placedDelta++;
            session.placedCount++;
            session.touchedKeys.add(stepKey);
            changedTiles.push({ gx: step.gx, gz: step.gz, kind: 'place' });
          }
        }
      }

      if (
        stepHasBelt &&
        !jumpedUnderground &&
        !skippedBacktrack &&
        activeFlowMode === 'forward' &&
        session.lastTravelDir !== null &&
        step.travelDir !== session.lastTravelDir &&
        step.travelDir !== oppositeCapytorioDir(session.lastTravelDir)
      ) {
        // Only pivot the corner tile if we actually placed/touched it in this drag or it was
        // aligned with our prior travel leg — never corrupt an untouched perpendicular belt we hopped!
        const prevKey = tileKey(prevGx, prevGz);
        const prevM = this.getMachineAt(prevGx, prevGz);
        const prevOwnedOrAligned = Boolean(
          prevM &&
            prevM.type === 'belt' &&
            (session.touchedKeys.has(prevKey) ||
              prevM.dir === session.lastTravelDir ||
              session.lastStepHadBelt)
        );
        if (prevOwnedOrAligned && this.setBeltDirectionAt(prevGx, prevGz, targetDir)) {
          reorientedDelta++;
          session.reorientedCount++;
          changedTiles.push({ gx: prevGx, gz: prevGz, kind: 'reorient' });
        }
      }

      session.cursorGx = step.gx;
      session.cursorGz = step.gz;
      if (!skippedBacktrack) {
        session.lastTravelDir = step.travelDir;
      }
      session.lastStepHadBelt = stepHasBelt;
    }

    return {
      changed: placedDelta > 0 || reorientedDelta > 0,
      placedDelta,
      reorientedDelta,
      appliedDir: this.selectedDir,
      changedTiles,
    };
  }

  /**
   * Begins a stateful smart Underground Belt drag session anchored at `(startGx, startGz)`.
   * Deferring entry placement until the first drag step allows single clicks to behave normally
   * while dragging smoothly replaces a straight section of regular belts with paired underground hoods.
   */
  public createSmartUndergroundBeltDragSession(
    toolId: string,
    startGx: number,
    startGz: number,
    autoCraft: boolean = true
  ): SmartUndergroundBeltDragSession | null {
    const resolved = resolveCapytorioPlaceableSpec(toolId);
    if (!resolved || resolved.baseType !== 'tunnel') return null;
    const startM = this.getMachineAt(startGx, startGz);
    let startBeltDir: CapytorioDirection | null =
      startM && startM.type === 'belt' ? startM.dir : null;
    if (startBeltDir === null && !startM) {
      const inferred = inferSmartBeltPlacementDir(
        startGx,
        startGz,
        this.selectedDir,
        this.smartBeltNeighborQuery
      );
      // Only lock inferred direction as startBeltDir if an adjacent feeder/receiver actively suggested it
      _smartDirProbe: {
        const probe: SmartBeltTileSignal = { feedsInto: false, acceptsFrom: false };
        this.probeSmartBeltNeighborDir(startGx, startGz, inferred, probe);
        if (probe.feedsInto || probe.acceptsFrom) {
          startBeltDir = inferred;
        }
        break _smartDirProbe;
      }
    }
    return {
      toolId: resolved.id,
      autoCraft,
      maxSpan: CAPYTORIO_UNDERGROUND_BELT_MAX_SPAN[resolved.id] ?? 5,
      anchorEntryGx: startGx,
      anchorEntryGz: startGz,
      entryPlaced: false,
      startBeltDir,
      flowDir: startBeltDir ?? this.selectedDir,
      travelDir: null,
      currentExitGx: null,
      currentExitGz: null,
      currentExitReplacedBelt: null,
      removedIntermediates: [],
      placedCount: 0,
    };
  }

  /**
   * Steps a smart Underground Belt drag along the dominant straight axis:
   * - Fast-replaces any regular belt at the entry and exit hoods (refunding replaced belts)
   * - Clears & refunds straight same-direction regular belts strictly between the hoods while
   *   preserving perpendicular crossing belts, pipes, splitters, and machines untouched
   * - Restores belts cleanly if the player shortens the span before releasing
   * - Chains automatically to a fresh underground pair when dragging straight past `maxSpan`
   */
  public stepSmartUndergroundBeltDrag(
    session: SmartUndergroundBeltDragSession,
    cursorGx: number,
    cursorGz: number
  ): {
    changed: boolean;
    placedDelta: number;
    appliedDir: CapytorioDirection;
    placedTiles: Array<{ gx: number; gz: number }>;
  } {
    const placedTiles: Array<{ gx: number; gz: number }> = [];
    let placedDelta = 0;

    let dx = cursorGx - session.anchorEntryGx;
    let dz = cursorGz - session.anchorEntryGz;
    if (dx === 0 && dz === 0) {
      return { changed: false, placedDelta: 0, appliedDir: session.flowDir, placedTiles };
    }

    const pickAxis = (
      ddx: number,
      ddz: number
    ): { travelDir: CapytorioDirection; spanDist: number } => {
      if (Math.abs(ddx) >= Math.abs(ddz)) {
        return { travelDir: ddx > 0 ? 1 : 3, spanDist: Math.abs(ddx) };
      }
      return { travelDir: ddz > 0 ? 2 : 0, spanDist: Math.abs(ddz) };
    };

    let { travelDir, spanDist } = pickAxis(dx, dz);
    const resolveFlowDir = (tDir: CapytorioDirection): CapytorioDirection => {
      if (
        session.startBeltDir !== null &&
        (tDir === session.startBeltDir || tDir === oppositeCapytorioDir(session.startBeltDir))
      ) {
        return session.startBeltDir;
      }
      return tDir;
    };
    let flowDir = resolveFlowDir(travelDir);

    const ensureStock = (): boolean => {
      if (this.freeBuildMode) return true;
      if (this.getPocketItemCount(session.toolId) > 0) return true;
      if (!session.autoCraft) return false;
      return this.ensureAutoCraftSmartDragStock(session.toolId, 1) > 0;
    };

    // 1. Place entry hood on first drag step
    if (!session.entryPlaced) {
      if (
        !this.canFootprintFit(
          session.anchorEntryGx,
          session.anchorEntryGz,
          1,
          1,
          undefined,
          false,
          true
        )
      ) {
        return { changed: false, placedDelta: 0, appliedDir: flowDir, placedTiles };
      }
      if (!ensureStock()) {
        return { changed: false, placedDelta: 0, appliedDir: flowDir, placedTiles };
      }
      const entryRes = this.placeMachine(
        session.toolId,
        session.anchorEntryGx,
        session.anchorEntryGz,
        flowDir
      );
      if (!entryRes.ok || !entryRes.machine) {
        return { changed: false, placedDelta: 0, appliedDir: flowDir, placedTiles };
      }
      if (entryRes.machine.dir !== flowDir) {
        entryRes.machine.dir = flowDir;
        this.topologyRevision++;
      }
      session.entryPlaced = true;
      session.flowDir = flowDir;
      session.travelDir = travelDir;
      session.placedCount++;
      placedDelta++;
      placedTiles.push({ gx: session.anchorEntryGx, gz: session.anchorEntryGz });
      this.selectedDir = flowDir;
    }

    // 2. Chain to a fresh underground pair if dragging straight past maxSpan
    if (
      session.travelDir !== null &&
      travelDir === session.travelDir &&
      spanDist > session.maxSpan &&
      session.currentExitGx !== null &&
      session.currentExitGz !== null
    ) {
      const nextEntryGx = session.currentExitGx + DIR_DX[travelDir];
      const nextEntryGz = session.currentExitGz + DIR_DZ[travelDir];
      if (
        this.canFootprintFit(nextEntryGx, nextEntryGz, 1, 1, undefined, false, true) &&
        ensureStock()
      ) {
        const nextM = this.getMachineAt(nextEntryGx, nextEntryGz);
        const nextBeltDir = nextM && nextM.type === 'belt' ? nextM.dir : null;
        const nextRes = this.placeMachine(session.toolId, nextEntryGx, nextEntryGz, flowDir);
        if (nextRes.ok && nextRes.machine) {
          if (nextRes.machine.dir !== flowDir) {
            nextRes.machine.dir = flowDir;
            this.topologyRevision++;
          }
          session.anchorEntryGx = nextEntryGx;
          session.anchorEntryGz = nextEntryGz;
          session.startBeltDir = nextBeltDir ?? session.startBeltDir;
          session.currentExitGx = null;
          session.currentExitGz = null;
          session.currentExitReplacedBelt = null;
          session.removedIntermediates = [];
          session.placedCount++;
          placedDelta++;
          placedTiles.push({ gx: nextEntryGx, gz: nextEntryGz });
          dx = cursorGx - session.anchorEntryGx;
          dz = cursorGz - session.anchorEntryGz;
          if (dx === 0 && dz === 0) {
            return { changed: true, placedDelta, appliedDir: flowDir, placedTiles };
          }
          const nextAxis = pickAxis(dx, dz);
          travelDir = nextAxis.travelDir;
          spanDist = nextAxis.spanDist;
          flowDir = resolveFlowDir(travelDir);
        }
      }
    }

    // 3. Slide exit hood to targetDist along straight axis (clamped strictly to maxSpan so resolveTunnelTopology pairs!)
    const targetDist = Math.min(spanDist, session.maxSpan);
    const tDx = DIR_DX[travelDir];
    const tDz = DIR_DZ[travelDir];
    const targetExitGx = session.anchorEntryGx + tDx * targetDist;
    const targetExitGz = session.anchorEntryGz + tDz * targetDist;

    if (
      targetExitGx === session.currentExitGx &&
      targetExitGz === session.currentExitGz &&
      flowDir === session.flowDir
    ) {
      return {
        changed: placedDelta > 0,
        placedDelta,
        appliedDir: session.flowDir,
        placedTiles,
      };
    }

    // Validate target exit tile (must be empty dry land or fast-replaceable regular belt, or our current exit)
    const isCurrentExitTile =
      targetExitGx === session.currentExitGx && targetExitGz === session.currentExitGz;
    if (
      !isCurrentExitTile &&
      !this.canFootprintFit(targetExitGx, targetExitGz, 1, 1, undefined, false, true)
    ) {
      return {
        changed: placedDelta > 0,
        placedDelta,
        appliedDir: session.flowDir,
        placedTiles,
      };
    }

    // Align entry hood if direction changed before locking span
    const entryM = this.getMachineAt(session.anchorEntryGx, session.anchorEntryGz);
    if (entryM && entryM.type === 'tunnel' && entryM.dir !== flowDir) {
      const beforeSnap = this.snapshotMachineForUndo(entryM);
      entryM.dir = flowDir;
      this.topologyRevision++;
      this.recordHistoryDelta(
        'Align Underground Belt',
        entryM.gx,
        entryM.gz,
        beforeSnap,
        this.snapshotMachineForUndo(entryM)
      );
    }

    // Helper: checks if a tile (gx, gz) sits strictly inside or on the new span [1..targetDist]
    const isInsideNewSpan = (gx: number, gz: number): boolean => {
      const rdx = gx - session.anchorEntryGx;
      const rdz = gz - session.anchorEntryGz;
      if (tDx !== 0) {
        if (rdz !== 0) return false;
        const proj = rdx * tDx;
        return proj >= 1 && proj <= targetDist;
      }
      if (rdx !== 0) return false;
      const proj = rdz * tDz;
      return proj >= 1 && proj <= targetDist;
    };

    // Remove previous sliding exit hood so we can relocate cleanly (and restore replaced belt if pulled back)
    const prevExitGx = session.currentExitGx;
    const prevExitGz = session.currentExitGz;
    const prevExitReplaced = session.currentExitReplacedBelt;
    if (prevExitGx !== null && prevExitGz !== null) {
      const prevM = this.getMachineAt(prevExitGx, prevExitGz);
      if (prevM && prevM.type === 'tunnel') {
        this.demolishAt(prevExitGx, prevExitGz);
      }
      if (prevExitReplaced) {
        if (isInsideNewSpan(prevExitGx, prevExitGz)) {
          // Still strictly inside the new span (user extended further): remember as removed intermediate
          if (!session.removedIntermediates.some((r) => r.gx === prevExitGx && r.gz === prevExitGz)) {
            session.removedIntermediates.push({
              gx: prevExitGx,
              gz: prevExitGz,
              toolId: prevExitReplaced.toolId,
              dir: prevExitReplaced.dir,
            });
          }
        } else if (this.canFootprintFit(prevExitGx, prevExitGz, 1, 1)) {
          // User pulled back shorter or switched axis: restore the regular belt!
          this.placeMachine(prevExitReplaced.toolId, prevExitGx, prevExitGz, prevExitReplaced.dir);
        }
      }
      session.currentExitGx = null;
      session.currentExitGz = null;
      session.currentExitReplacedBelt = null;
    }

    // Restore any previously removed intermediate belts that now lie outside the shortened span
    if (session.removedIntermediates.length > 0) {
      const stillRemoved: typeof session.removedIntermediates = [];
      for (const rem of session.removedIntermediates) {
        if (isInsideNewSpan(rem.gx, rem.gz)) {
          stillRemoved.push(rem);
        } else if (this.canFootprintFit(rem.gx, rem.gz, 1, 1)) {
          this.placeMachine(rem.toolId, rem.gx, rem.gz, rem.dir);
        }
      }
      session.removedIntermediates = stillRemoved;
    }

    // Save any regular belt currently at targetExit or strictly along the span (for clean pull-back restore)
    const targetOcc = this.getMachineAt(targetExitGx, targetExitGz);
    let savedTargetBelt: { toolId: string; dir: CapytorioDirection } | null = null;
    if (targetOcc && targetOcc.type === 'belt') {
      savedTargetBelt = {
        toolId: targetOcc.variantItemId ?? 'transport_belt',
        dir: targetOcc.dir,
      };
    } else {
      const remIdx = session.removedIntermediates.findIndex(
        (r) => r.gx === targetExitGx && r.gz === targetExitGz
      );
      if (remIdx >= 0) {
        const pulled = session.removedIntermediates.splice(remIdx, 1)[0];
        savedTargetBelt = { toolId: pulled.toolId, dir: pulled.dir };
      }
    }

    for (let k = 1; k < targetDist; k++) {
      const mx = session.anchorEntryGx + tDx * k;
      const mz = session.anchorEntryGz + tDz * k;
      const mid = this.getMachineAt(mx, mz);
      if (mid && mid.type === 'belt' && mid.dir === flowDir) {
        if (!session.removedIntermediates.some((r) => r.gx === mx && r.gz === mz)) {
          session.removedIntermediates.push({
            gx: mx,
            gz: mz,
            toolId: mid.variantItemId ?? 'transport_belt',
            dir: mid.dir,
          });
        }
      }
    }

    if (!ensureStock()) {
      return {
        changed: placedDelta > 0,
        placedDelta,
        appliedDir: flowDir,
        placedTiles,
      };
    }

    const exitRes = this.placeMachine(session.toolId, targetExitGx, targetExitGz, flowDir);
    if (exitRes.ok && exitRes.machine) {
      if (exitRes.machine.dir !== flowDir) {
        exitRes.machine.dir = flowDir;
        this.topologyRevision++;
      }
      // Also clear any remaining straight same-direction regular belts strictly between entry & exit
      // (covers cases where the exit hood landed on an empty tile beyond the belt line)
      for (let k = 1; k < targetDist; k++) {
        const mx = session.anchorEntryGx + tDx * k;
        const mz = session.anchorEntryGz + tDz * k;
        const mid = this.getMachineAt(mx, mz);
        if (mid && mid.type === 'belt' && mid.dir === flowDir) {
          this.demolishAt(mx, mz);
        }
      }
      session.currentExitGx = targetExitGx;
      session.currentExitGz = targetExitGz;
      session.currentExitReplacedBelt = savedTargetBelt;
      session.travelDir = travelDir;
      session.flowDir = flowDir;
      session.placedCount++;
      placedDelta++;
      placedTiles.push({ gx: targetExitGx, gz: targetExitGz });
      this.selectedDir = flowDir;
      return { changed: true, placedDelta, appliedDir: flowDir, placedTiles };
    }

    return {
      changed: placedDelta > 0,
      placedDelta,
      appliedDir: flowDir,
      placedTiles,
    };
  }

  public isPipeToolSelected(): boolean {
    return isCapytorioPipeToolId(this.selectedTool) || isCapytorioHeatPipeToolId(this.selectedTool);
  }

  public isUndergroundPipeToolSelected(): boolean {
    return this.selectedTool === 'pipe_to_ground';
  }

  /**
   * Flushes the fluid segment(s) attached to the machine at `(gx, gz)`.
   */
  public flushFluidAt(gx: number, gz: number, boxIndex?: number): boolean {
    this.ensureFluidNetworkSynced();
    const m = this.getMachineAt(gx, gz);
    if (!m) return false;
    return this.fluidNetwork.flushMachineFluid(m.id, boxIndex);
  }

  /**
   * Auto-snaps `selectedDir` when hovering an `Offshore pump` over a valid shoreline tile
   * so its water intake points directly into adjacent water and its pipe output faces land.
   */
  public autoOrientOffshorePumpForTile(gx: number, gz: number): void {
    if (this.selectedTool !== 'offshore_pump') return;
    const autoDir = resolveOffshorePumpAutoDir(gx, gz, this.selectedDir, this.isTileWaterFn);
    if (autoDir !== null) {
      this.selectedDir = autoDir;
    }
  }

  /**
   * Auto-snaps `selectedDir` when hovering a `Pipe to ground` over a tile aligned with an
   * unpaired underground pipe within 10 tiles so the exit automatically rotates to pair.
   */
  public autoOrientUndergroundPipeForTile(gx: number, gz: number): boolean {
    if (this.selectedTool !== 'pipe_to_ground') return false;
    this.ensureFluidNetworkSynced();
    const autoDir = this.fluidNetwork.resolveUndergroundPipeAutoDir(gx, gz, this.selectedDir);
    if (autoDir !== null && autoDir !== this.selectedDir) {
      this.selectedDir = autoDir;
      return true;
    }
    return false;
  }

  /**
   * Begins a stateful smart Underground Pipe (`pipe_to_ground`) drag session anchored at `(startGx, startGz)`.
   * - Starting on an empty tile or regular `pipe` defers entry placement until the first drag step so
   *   single clicks behave normally while dragging places a properly facing entry + opposite-facing exit pair.
   * - Starting on an already-placed `pipe_to_ground` anchors directly to it and drags out its paired exit!
   */
  public createSmartUndergroundPipeDragSession(
    toolId: string,
    startGx: number,
    startGz: number,
    autoCraft: boolean = true
  ): SmartUndergroundPipeDragSession | null {
    if (toolId !== 'pipe_to_ground') return null;
    const startM = this.getMachineAt(startGx, startGz);
    if (startM && startM.variantItemId === 'pipe_to_ground') {
      this.ensureFluidNetworkSynced();
      const hasPartner = Boolean(this.fluidNetwork.getUndergroundLinkForMachine(startM.id));
      const hasSurfaceConn = this.fluidNetwork.getPipeNeighborMask(startM.id) !== 0;
      const locked = hasPartner || hasSurfaceConn;
      return {
        toolId: 'pipe_to_ground',
        autoCraft,
        maxSpan: CAPYTORIO_UNDERGROUND_PIPE_MAX_SPAN,
        anchorEntryGx: startGx,
        anchorEntryGz: startGz,
        entryPlaced: true,
        anchoredOnExistingEntry: true,
        existingEntryLocked: locked,
        entryDir: startM.dir,
        travelDir: locked ? startM.dir : null,
        currentExitGx: null,
        currentExitGz: null,
        currentExitReplacedPipe: false,
        removedIntermediatePipes: [],
        placedCount: 0,
      };
    }
    return {
      toolId: 'pipe_to_ground',
      autoCraft,
      maxSpan: CAPYTORIO_UNDERGROUND_PIPE_MAX_SPAN,
      anchorEntryGx: startGx,
      anchorEntryGz: startGz,
      entryPlaced: false,
      anchoredOnExistingEntry: false,
      existingEntryLocked: false,
      entryDir: this.selectedDir,
      travelDir: null,
      currentExitGx: null,
      currentExitGz: null,
      currentExitReplacedPipe: false,
      removedIntermediatePipes: [],
      placedCount: 0,
    };
  }

  /**
   * Steps a smart Underground Pipe (`pipe_to_ground`) drag along the dominant cardinal axis:
   * - Entry `pipe_to_ground` faces `travelDir` (tunnel shoots toward exit; surface port connects behind).
   * - Exit `pipe_to_ground` automatically rotates to `opposite(travelDir)` (tunnel receives from entry;
   *   surface port continues forward along `travelDir`).
   * - Fast-replaces regular `pipe` tiles at entry/exit, clears & refunds straight-through intermediate
   *   regular `pipe`s (preserving perpendicular T-branches and crossing belts/buildings), restores
   *   pulled-back regular `pipe`s cleanly, and chains seamlessly past the 10-tile max span.
   */
  public stepSmartUndergroundPipeDrag(
    session: SmartUndergroundPipeDragSession,
    cursorGx: number,
    cursorGz: number
  ): {
    changed: boolean;
    placedDelta: number;
    appliedDir: CapytorioDirection;
    placedTiles: Array<{ gx: number; gz: number }>;
  } {
    const placedTiles: Array<{ gx: number; gz: number }> = [];
    let placedDelta = 0;

    let dx = cursorGx - session.anchorEntryGx;
    let dz = cursorGz - session.anchorEntryGz;
    if (dx === 0 && dz === 0) {
      return {
        changed: false,
        placedDelta: 0,
        appliedDir: oppositeCapytorioDir(session.entryDir),
        placedTiles,
      };
    }

    const pickAxis = (
      ddx: number,
      ddz: number
    ): { travelDir: CapytorioDirection; spanDist: number } => {
      if (Math.abs(ddx) >= Math.abs(ddz)) {
        return { travelDir: ddx > 0 ? 1 : 3, spanDist: Math.abs(ddx) };
      }
      return { travelDir: ddz > 0 ? 2 : 0, spanDist: Math.abs(ddz) };
    };

    let { travelDir, spanDist } = pickAxis(dx, dz);

    // If anchored on an existing connected/paired underground pipe, only drag forward along its tunnel axis
    if (session.anchoredOnExistingEntry && session.existingEntryLocked && travelDir !== session.entryDir) {
      return {
        changed: false,
        placedDelta: 0,
        appliedDir: oppositeCapytorioDir(session.entryDir),
        placedTiles,
      };
    }

    let entryDir: CapytorioDirection = travelDir;
    let exitDir: CapytorioDirection = oppositeCapytorioDir(travelDir);

    const ensureStock = (): boolean => {
      if (this.freeBuildMode) return true;
      if (this.getPocketItemCount(session.toolId) > 0) return true;
      if (!session.autoCraft) return false;
      return this.ensureAutoCraftSmartDragStock(session.toolId, 1) > 0;
    };

    // 1. Place entry pipe_to_ground on first drag step (facing travelDir)
    if (!session.entryPlaced) {
      if (
        !this.canFootprintFit(
          session.anchorEntryGx,
          session.anchorEntryGz,
          1,
          1,
          undefined,
          false,
          false,
          true
        )
      ) {
        return { changed: false, placedDelta: 0, appliedDir: exitDir, placedTiles };
      }
      if (!ensureStock()) {
        return { changed: false, placedDelta: 0, appliedDir: exitDir, placedTiles };
      }
      const entryRes = this.placeMachine(
        session.toolId,
        session.anchorEntryGx,
        session.anchorEntryGz,
        entryDir
      );
      if (!entryRes.ok || !entryRes.machine) {
        return { changed: false, placedDelta: 0, appliedDir: exitDir, placedTiles };
      }
      session.entryPlaced = true;
      session.entryDir = entryDir;
      session.travelDir = travelDir;
      session.placedCount++;
      placedDelta++;
      placedTiles.push({ gx: session.anchorEntryGx, gz: session.anchorEntryGz });
      this.selectedDir = exitDir;
    }

    // 2. Chain seamlessly past maxSpan (10 tiles) by placing the next entry right after currentExit
    if (
      session.travelDir !== null &&
      travelDir === session.travelDir &&
      spanDist > session.maxSpan &&
      session.currentExitGx !== null &&
      session.currentExitGz !== null
    ) {
      const nextEntryGx = session.currentExitGx + DIR_DX[travelDir];
      const nextEntryGz = session.currentExitGz + DIR_DZ[travelDir];
      if (
        this.canFootprintFit(nextEntryGx, nextEntryGz, 1, 1, undefined, false, false, true) &&
        ensureStock()
      ) {
        const nextRes = this.placeMachine(session.toolId, nextEntryGx, nextEntryGz, entryDir);
        if (nextRes.ok && nextRes.machine) {
          session.anchorEntryGx = nextEntryGx;
          session.anchorEntryGz = nextEntryGz;
          session.anchoredOnExistingEntry = false;
          session.existingEntryLocked = false;
          session.entryDir = entryDir;
          session.currentExitGx = null;
          session.currentExitGz = null;
          session.currentExitReplacedPipe = false;
          session.removedIntermediatePipes = [];
          session.placedCount++;
          placedDelta++;
          placedTiles.push({ gx: nextEntryGx, gz: nextEntryGz });
          dx = cursorGx - session.anchorEntryGx;
          dz = cursorGz - session.anchorEntryGz;
          if (dx === 0 && dz === 0) {
            this.selectedDir = exitDir;
            return { changed: true, placedDelta, appliedDir: exitDir, placedTiles };
          }
          const nextAxis = pickAxis(dx, dz);
          travelDir = nextAxis.travelDir;
          spanDist = nextAxis.spanDist;
          entryDir = travelDir;
          exitDir = oppositeCapytorioDir(travelDir);
        }
      }
    }

    // 3. Slide exit pipe_to_ground to targetDist along straight axis (clamped to maxSpan = 10)
    const targetDist = Math.min(spanDist, session.maxSpan);
    const tDx = DIR_DX[travelDir];
    const tDz = DIR_DZ[travelDir];
    const targetExitGx = session.anchorEntryGx + tDx * targetDist;
    const targetExitGz = session.anchorEntryGz + tDz * targetDist;

    if (
      targetExitGx === session.currentExitGx &&
      targetExitGz === session.currentExitGz &&
      entryDir === session.entryDir
    ) {
      return {
        changed: placedDelta > 0,
        placedDelta,
        appliedDir: exitDir,
        placedTiles,
      };
    }

    // Validate target exit tile (empty dry land, regular pipe, or our current sliding exit)
    const isCurrentExitTile =
      targetExitGx === session.currentExitGx && targetExitGz === session.currentExitGz;
    if (
      !isCurrentExitTile &&
      !this.canFootprintFit(targetExitGx, targetExitGz, 1, 1, undefined, false, false, true)
    ) {
      return {
        changed: placedDelta > 0,
        placedDelta,
        appliedDir: exitDir,
        placedTiles,
      };
    }

    // Pre-check fluid mixing at target exit before tearing down the previous sliding exit
    this.ensureFluidNetworkSynced();
    const targetOccPre = this.getMachineAt(targetExitGx, targetExitGz);
    const ignoreTargetId =
      targetOccPre && (targetOccPre.variantItemId === 'pipe' || isCurrentExitTile)
        ? targetOccPre.id
        : undefined;
    const exitMixCheck = this.fluidNetwork.checkFluidMixingForPlacement(
      'chest',
      'pipe_to_ground',
      targetExitGx,
      targetExitGz,
      exitDir,
      undefined,
      ignoreTargetId
    );
    if (!exitMixCheck.ok) {
      return {
        changed: placedDelta > 0,
        placedDelta,
        appliedDir: exitDir,
        placedTiles,
      };
    }

    // Auto-align entry pipe_to_ground if drag swung to another cardinal axis (when not locked)
    const entryM = this.getMachineAt(session.anchorEntryGx, session.anchorEntryGz);
    if (
      entryM &&
      entryM.variantItemId === 'pipe_to_ground' &&
      !session.existingEntryLocked &&
      entryM.dir !== entryDir
    ) {
      const entryMix = this.fluidNetwork.checkFluidMixingForPlacement(
        'chest',
        'pipe_to_ground',
        entryM.gx,
        entryM.gz,
        entryDir,
        undefined,
        entryM.id
      );
      if (!entryMix.ok) {
        return {
          changed: placedDelta > 0,
          placedDelta,
          appliedDir: oppositeCapytorioDir(session.entryDir),
          placedTiles,
        };
      }
      const beforeSnap = this.snapshotMachineForUndo(entryM);
      entryM.dir = entryDir;
      this.topologyRevision++;
      this.fluidNetwork.markDirty();
      this.ensureFluidNetworkSynced();
      this.recordHistoryDelta(
        'Align Pipe to ground',
        entryM.gx,
        entryM.gz,
        beforeSnap,
        this.snapshotMachineForUndo(entryM)
      );
    }

    // Helper: checks if a tile (gx, gz) sits strictly inside or on the new span [1..targetDist]
    const isInsideNewSpan = (gx: number, gz: number): boolean => {
      const rdx = gx - session.anchorEntryGx;
      const rdz = gz - session.anchorEntryGz;
      if (tDx !== 0) {
        if (rdz !== 0) return false;
        const proj = rdx * tDx;
        return proj >= 1 && proj <= targetDist;
      }
      if (rdx !== 0) return false;
      const proj = rdz * tDz;
      return proj >= 1 && proj <= targetDist;
    };

    // Remove previous sliding exit pipe_to_ground so we can relocate cleanly
    const prevExitGx = session.currentExitGx;
    const prevExitGz = session.currentExitGz;
    const prevExitReplaced = session.currentExitReplacedPipe;
    const axisMask = (1 << travelDir) | (1 << exitDir);
    if (prevExitGx !== null && prevExitGz !== null) {
      const prevM = this.getMachineAt(prevExitGx, prevExitGz);
      if (prevM && prevM.variantItemId === 'pipe_to_ground') {
        this.demolishAt(prevExitGx, prevExitGz);
      }
      if (prevExitReplaced) {
        this.ensureFluidNetworkSynced();
        const hasPerpBranch =
          (this.fluidNetwork.computePipePreviewNeighborMask(prevExitGx, prevExitGz) & ~axisMask) !==
          0;
        if (isInsideNewSpan(prevExitGx, prevExitGz) && !hasPerpBranch) {
          if (
            !session.removedIntermediatePipes.some(
              (r) => r.gx === prevExitGx && r.gz === prevExitGz
            )
          ) {
            session.removedIntermediatePipes.push({ gx: prevExitGx, gz: prevExitGz });
          }
        } else if (this.canFootprintFit(prevExitGx, prevExitGz, 1, 1)) {
          this.placeMachine('pipe', prevExitGx, prevExitGz, 0);
        }
      }
      session.currentExitGx = null;
      session.currentExitGz = null;
      session.currentExitReplacedPipe = false;
    }

    // Restore any previously cleared intermediate regular pipes now outside the shortened span
    if (session.removedIntermediatePipes.length > 0) {
      const stillRemoved: Array<{ gx: number; gz: number }> = [];
      for (const rem of session.removedIntermediatePipes) {
        if (isInsideNewSpan(rem.gx, rem.gz)) {
          stillRemoved.push(rem);
        } else if (this.canFootprintFit(rem.gx, rem.gz, 1, 1)) {
          this.placeMachine('pipe', rem.gx, rem.gz, 0);
        }
      }
      session.removedIntermediatePipes = stillRemoved;
    }

    // Remember if targetExit currently holds a regular pipe (for clean pull-back restore)
    const targetOcc = this.getMachineAt(targetExitGx, targetExitGz);
    let savedTargetPipe = false;
    if (targetOcc && targetOcc.variantItemId === 'pipe') {
      savedTargetPipe = true;
    } else {
      const remIdx = session.removedIntermediatePipes.findIndex(
        (r) => r.gx === targetExitGx && r.gz === targetExitGz
      );
      if (remIdx >= 0) {
        session.removedIntermediatePipes.splice(remIdx, 1);
        savedTargetPipe = true;
      }
    }

    // Identify straight-through regular pipes strictly between entry and exit (preserve T-branches!)
    this.ensureFluidNetworkSynced();
    const intermediatesToClear: Array<{ gx: number; gz: number }> = [];
    for (let k = 1; k < targetDist; k++) {
      const mx = session.anchorEntryGx + tDx * k;
      const mz = session.anchorEntryGz + tDz * k;
      const mid = this.getMachineAt(mx, mz);
      if (mid && mid.variantItemId === 'pipe') {
        const mask = this.fluidNetwork.getPipeNeighborMask(mid.id);
        if ((mask & ~axisMask) === 0) {
          intermediatesToClear.push({ gx: mx, gz: mz });
          if (!session.removedIntermediatePipes.some((r) => r.gx === mx && r.gz === mz)) {
            session.removedIntermediatePipes.push({ gx: mx, gz: mz });
          }
        }
      }
    }

    if (!ensureStock()) {
      return {
        changed: placedDelta > 0,
        placedDelta,
        appliedDir: exitDir,
        placedTiles,
      };
    }

    // Place sliding exit pipe_to_ground automatically rotated to opposite(travelDir)!
    const exitRes = this.placeMachine(session.toolId, targetExitGx, targetExitGz, exitDir);
    if (exitRes.ok && exitRes.machine) {
      for (let i = 0; i < intermediatesToClear.length; i++) {
        const pt = intermediatesToClear[i];
        const mid = this.getMachineAt(pt.gx, pt.gz);
        if (mid && mid.variantItemId === 'pipe') {
          this.demolishAt(pt.gx, pt.gz);
        }
      }
      this.ensureFluidNetworkSynced();
      session.currentExitGx = targetExitGx;
      session.currentExitGz = targetExitGz;
      session.currentExitReplacedPipe = savedTargetPipe;
      session.travelDir = travelDir;
      session.entryDir = entryDir;
      session.placedCount++;
      placedDelta++;
      placedTiles.push({ gx: targetExitGx, gz: targetExitGz });
      this.selectedDir = exitDir;
      return { changed: true, placedDelta, appliedDir: exitDir, placedTiles };
    }

    return {
      changed: placedDelta > 0,
      placedDelta,
      appliedDir: exitDir,
      placedTiles,
    };
  }

  /**
   * Starts a Factorio-style smart pipeline drag session for `Pipe` (auto-jumping obstacles with
   * `Pipe to ground`) or `Heat pipe` (laying continuous 4-connected orthogonal thermal lines).
   */
  public createSmartPipeDragSession(
    toolId: string,
    startGx: number,
    startGz: number
  ): SmartPipeDragSession | null {
    const isHeatPipe = toolId === 'heat_pipe';
    const mapping = isHeatPipe ? null : resolveSmartDragUndergroundMapping(toolId);
    if (!isHeatPipe && (!mapping || mapping.kind !== 'pipe')) return null;

    const straightToolId: CapytorioItemId = isHeatPipe ? 'heat_pipe' : mapping!.straightToolId;
    const session: SmartPipeDragSession = {
      toolId: straightToolId,
      undergroundToolId: isHeatPipe ? null : mapping!.undergroundToolId,
      lastGx: startGx,
      lastGz: startGz,
      lastPlacedGx: null,
      lastPlacedGz: null,
      lastPlacedWasThisDrag: false,
      preferredAxisDir: null,
      pendingObstacleStartGx: null,
      pendingObstacleStartGz: null,
      pendingObstacleDir: null,
      pendingObstacleLength: 0,
      placedCount: 0,
      jumpedCount: 0,
      placedTileKeys: new Set<string>(),
    };

    const existing = this.getMachineAt(startGx, startGz);
    if (isHeatPipe) {
      if (existing && existing.variantItemId === 'heat_pipe') {
        session.lastPlacedGx = startGx;
        session.lastPlacedGz = startGz;
        session.lastPlacedWasThisDrag = false;
        return session;
      }
      if (
        existing &&
        (existing.variantItemId === 'nuclear_reactor' ||
          existing.variantItemId === 'heating_tower' ||
          existing.variantItemId === 'heat_exchanger')
      ) {
        // Allow starting a drag directly on a reactor/tower/exchanger and pulling a heat pipe line outward
        return session;
      }
      if (this.canFootprintFit(startGx, startGz, 1, 1)) {
        this.ensureAutoCraftSmartDragStock('heat_pipe', 1);
      }
      const res = this.placeMachine('heat_pipe', startGx, startGz, this.selectedDir);
      if (res.ok) {
        session.lastPlacedGx = startGx;
        session.lastPlacedGz = startGz;
        session.lastPlacedWasThisDrag = true;
        session.placedCount = 1;
        session.placedTileKeys.add(tileKey(startGx, startGz));
      }
      return session;
    }

    if (existing && (existing.variantItemId === 'pipe' || existing.variantItemId === 'pipe_to_ground')) {
      session.lastPlacedGx = startGx;
      session.lastPlacedGz = startGz;
      session.lastPlacedWasThisDrag = false;
      return session;
    }

    if (this.canFootprintFit(startGx, startGz, 1, 1)) {
      this.ensureFluidNetworkSynced();
      if (
        this.fluidNetwork.checkFluidMixingForPlacement(
          'chest',
          'pipe',
          startGx,
          startGz,
          0
        ).ok
      ) {
        this.ensureAutoCraftSmartDragStock(straightToolId, 1);
      }
    }
    const res = this.placeMachine(straightToolId, startGx, startGz, this.selectedDir);
    if (res.ok) {
      session.lastPlacedGx = startGx;
      session.lastPlacedGz = startGz;
      session.lastPlacedWasThisDrag = true;
      session.placedCount = 1;
      session.placedTileKeys.add(tileKey(startGx, startGz));
    }
    return session;
  }

  public stepSmartPipeDrag(
    session: SmartPipeDragSession,
    targetGx: number,
    targetGz: number
  ): {
    changed: boolean;
    placedDelta: number;
    jumpedDelta: number;
    placedTiles: Array<{ gx: number; gz: number; toolId: CapytorioItemId }>;
  } {
    const placedTiles: Array<{ gx: number; gz: number; toolId: CapytorioItemId }> = [];
    if (targetGx === session.lastGx && targetGz === session.lastGz) {
      return { changed: false, placedDelta: 0, jumpedDelta: 0, placedTiles };
    }
    const isHeatPipe = session.toolId === 'heat_pipe';
    const mapping = isHeatPipe ? null : resolveSmartDragUndergroundMapping(session.toolId);
    if (!isHeatPipe && !mapping) {
      return { changed: false, placedDelta: 0, jumpedDelta: 0, placedTiles };
    }

    const steps = computeSmartBeltDragSteps(
      session.lastGx,
      session.lastGz,
      targetGx,
      targetGz,
      session.preferredAxisDir
    );
    let placedDelta = 0;
    let jumpedDelta = 0;

    for (let i = 0; i < steps.length; i++) {
      const step = steps[i];
      session.preferredAxisDir = step.travelDir;
      const existing = this.getMachineAt(step.gx, step.gz);
      const tileWater = isCapytorioWaterTerrain(sampleCapytorioTerrain(step.gx, step.gz));

      // Check whether this tile is blocked (non-empty, water, or fluid-mix conflict for fluid pipes)
      let isBlocked = Boolean(existing) || tileWater;
      if (!isBlocked && !isHeatPipe) {
        this.ensureFluidNetworkSynced();
        const mix = this.fluidNetwork.checkFluidMixingForPlacement(
          'chest',
          'pipe',
          step.gx,
          step.gz,
          0
        );
        if (!mix.ok) isBlocked = true;
      }

      if (isBlocked) {
        if (!isHeatPipe) {
          // Track straight obstacle run from last placed fluid pipe
          if (
            session.pendingObstacleStartGx === null &&
            session.lastPlacedGx !== null &&
            session.lastPlacedGz !== null
          ) {
            session.pendingObstacleStartGx = session.lastPlacedGx;
            session.pendingObstacleStartGz = session.lastPlacedGz;
            session.pendingObstacleDir = step.travelDir;
            session.pendingObstacleLength = 1;
          } else if (session.pendingObstacleDir === step.travelDir) {
            session.pendingObstacleLength++;
          } else {
            // Turned while inside an obstacle — cancel pending straight jump
            session.pendingObstacleStartGx = null;
            session.pendingObstacleStartGz = null;
            session.pendingObstacleDir = null;
            session.pendingObstacleLength = 0;
          }
        }
        session.lastGx = step.gx;
        session.lastGz = step.gz;
        continue;
      }

      // Tile is clear! Check if we just exited an obstacle and can jump with Pipe to ground
      let didJump = false;
      if (
        !isHeatPipe &&
        mapping &&
        session.pendingObstacleStartGx !== null &&
        session.pendingObstacleStartGz !== null &&
        session.pendingObstacleDir === step.travelDir
      ) {
        const entryGx = session.pendingObstacleStartGx;
        const entryGz = session.pendingObstacleStartGz;
        const entryExisting = this.getMachineAt(entryGx, entryGz);
        if (entryExisting && entryExisting.variantItemId === 'pipe') {
          this.ensureFluidNetworkSynced();
          const ugStock = this.freeBuildMode
            ? 999
            : this.getPocketItemCount(mapping.undergroundToolId);
          const ugAvailable =
            ugStock >= 2
              ? ugStock
              : this.canAutoCraftSmartDragStock(mapping.undergroundToolId, 2)
                ? 2
                : ugStock;
          const jump = evaluateUndergroundObstacleJump({
            mapping,
            entryGx,
            entryGz,
            exitGx: step.gx,
            exitGz: step.gz,
            travelDir: step.travelDir,
            undergroundAvailableCount: ugAvailable,
            canPlaceEntry: (ex, ez, eDir) =>
              this.fluidNetwork.checkFluidMixingForPlacement(
                'chest',
                'pipe_to_ground',
                ex,
                ez,
                eDir,
                undefined,
                entryExisting.id
              ).ok,
            canPlaceExit: (xx, xz, xDir) =>
              this.canFootprintFit(xx, xz, 1, 1) &&
              this.fluidNetwork.checkFluidMixingForPlacement(
                'chest',
                'pipe_to_ground',
                xx,
                xz,
                xDir
              ).ok,
          });
          if (jump) {
            this.demolishAt(jump.entryGx, jump.entryGz);
            this.ensureAutoCraftSmartDragStock(jump.undergroundToolId, 2);
            const rEntry = this.placeMachine(
              jump.undergroundToolId,
              jump.entryGx,
              jump.entryGz,
              jump.entryDir
            );
            const rExit = this.placeMachine(
              jump.undergroundToolId,
              jump.exitGx,
              jump.exitGz,
              jump.exitDir
            );
            if (rEntry.ok && rExit.ok) {
              didJump = true;
              placedDelta += 2;
              jumpedDelta++;
              session.placedCount += 2;
              session.jumpedCount++;
              session.lastPlacedGx = jump.exitGx;
              session.lastPlacedGz = jump.exitGz;
              session.lastPlacedWasThisDrag = true;
              session.placedTileKeys.add(tileKey(jump.exitGx, jump.exitGz));
              placedTiles.push(
                { gx: jump.entryGx, gz: jump.entryGz, toolId: jump.undergroundToolId },
                { gx: jump.exitGx, gz: jump.exitGz, toolId: jump.undergroundToolId }
              );
            }
          }
        }
        session.pendingObstacleStartGx = null;
        session.pendingObstacleStartGz = null;
        session.pendingObstacleDir = null;
        session.pendingObstacleLength = 0;
      }

      if (!didJump) {
        if (this.canFootprintFit(step.gx, step.gz, 1, 1)) {
          this.ensureAutoCraftSmartDragStock(session.toolId, 1);
        }
        const res = this.placeMachine(session.toolId, step.gx, step.gz, step.travelDir);
        if (res.ok) {
          placedDelta++;
          session.placedCount++;
          session.lastPlacedGx = step.gx;
          session.lastPlacedGz = step.gz;
          session.lastPlacedWasThisDrag = true;
          session.placedTileKeys.add(tileKey(step.gx, step.gz));
          placedTiles.push({ gx: step.gx, gz: step.gz, toolId: session.toolId });
        }
      }

      session.lastGx = step.gx;
      session.lastGz = step.gz;
    }

    return {
      changed: placedDelta > 0,
      placedDelta,
      jumpedDelta,
      placedTiles,
    };
  }

  /**
   * Starts a Factorio-style smart electric pole drag session:
   * placing the first pole (or adopting an existing pole / Landing Pad hub as anchor)
   * and auto-spacing subsequent poles at maximum wire reach or right before leaving
   * supply coverage of an unpowered electric machine along the drag path.
   */
  public createSmartPoleDragSession(
    toolId: string,
    startGx: number,
    startGz: number
  ): SmartPoleDragSession | null {
    const poleSpec = getCapytorioElectricPoleSpec(toolId);
    if (!poleSpec) return null;
    this.ensureMachineList();
    if (this.electricNetwork.isDirty()) {
      this.recomputePowerMetrics();
    }
    const fp = getCapytorioFootprint('chest', toolId, this.selectedDir);
    const session: SmartPoleDragSession = {
      toolId,
      width: fp.width,
      height: fp.height,
      maxWireDistance: poleSpec.maxWireDistance,
      anchorMaxWireDistance: poleSpec.maxWireDistance,
      supplyAreaDistance: poleSpec.supplyAreaDistance,
      anchorCx: startGx + (fp.width - 1) * 0.5,
      anchorCz: startGz + (fp.height - 1) * 0.5,
      hasAnchor: false,
      lastValidGx: startGx,
      lastValidGz: startGz,
      hasLastValid: false,
      lastCursorGx: startGx,
      lastCursorGz: startGz,
      placedCount: 0,
    };

    const existing = this.getMachineAt(startGx, startGz);
    if (existing && isCapytorioElectricPoleVariant(existing.variantItemId)) {
      const node = this.electricNetwork.getNodeById(existing.id);
      if (node) {
        session.anchorCx = node.cx;
        session.anchorCz = node.cz;
        session.anchorMaxWireDistance = node.maxWireDistance;
        session.hasAnchor = true;
      }
      return session;
    }

    if (this.isLandingPadTile(startGx, startGz)) {
      const hub = this.electricNetwork.getNodeById(CAPYTORIO_LANDING_PAD_NODE_ID);
      if (hub) {
        session.anchorCx = hub.cx;
        session.anchorCz = hub.cz;
        session.anchorMaxWireDistance = hub.maxWireDistance;
        session.hasAnchor = true;
      }
      return session;
    }

    if (this.canFootprintFit(startGx, startGz, fp.width, fp.height)) {
      this.ensureAutoCraftSmartDragStock(toolId, 1);
    }
    const res = this.placeMachine(toolId, startGx, startGz, this.selectedDir);
    if (res.ok && res.machine) {
      session.anchorCx = res.machine.gx + (fp.width - 1) * 0.5;
      session.anchorCz = res.machine.gz + (fp.height - 1) * 0.5;
      session.anchorMaxWireDistance = poleSpec.maxWireDistance;
      session.hasAnchor = true;
      session.placedCount = 1;
      return session;
    }

    // If start tile was occupied (e.g., dragging off a machine), adopt nearest reachable pole as anchor
    let bestNode: ElectricPoleNode | null = null;
    let bestDistSq = Infinity;
    const startCx = startGx + (fp.width - 1) * 0.5;
    const startCz = startGz + (fp.height - 1) * 0.5;
    for (let i = 0; i < this.electricNetwork.nodes.length; i++) {
      const node = this.electricNetwork.nodes[i];
      const reach = Math.min(poleSpec.maxWireDistance, node.maxWireDistance);
      const dx = startCx - node.cx;
      const dz = startCz - node.cz;
      const dSq = dx * dx + dz * dz;
      if (dSq <= reach * reach + 1e-6 && dSq < bestDistSq) {
        bestDistSq = dSq;
        bestNode = node;
      }
    }
    if (bestNode) {
      session.anchorCx = bestNode.cx;
      session.anchorCz = bestNode.cz;
      session.anchorMaxWireDistance = bestNode.maxWireDistance;
      session.hasAnchor = true;
    }
    return session;
  }

  public stepSmartPoleDrag(
    session: SmartPoleDragSession,
    targetGx: number,
    targetGz: number
  ): {
    changed: boolean;
    placedDelta: number;
    placedTiles: Array<{ gx: number; gz: number }>;
  } {
    const placedTiles: Array<{ gx: number; gz: number }> = [];
    let placedDelta = 0;
    const steps = computeSmartBeltDragSteps(
      session.lastCursorGx,
      session.lastCursorGz,
      targetGx,
      targetGz,
      null,
      96
    );
    if (steps.length === 0) {
      return { changed: false, placedDelta: 0, placedTiles };
    }

    const getEffectiveReach = () =>
      Math.min(session.maxWireDistance, session.anchorMaxWireDistance ?? session.maxWireDistance);

    const tryPlaceAnchorAt = (gx: number, gz: number): boolean => {
      if (this.canFootprintFit(gx, gz, session.width, session.height)) {
        this.ensureAutoCraftSmartDragStock(session.toolId, 1);
      }
      const res = this.placeMachine(session.toolId, gx, gz, this.selectedDir);
      if (res.ok && res.machine) {
        this.ensureMachineList();
        session.anchorCx = res.machine.gx + (session.width - 1) * 0.5;
        session.anchorCz = res.machine.gz + (session.height - 1) * 0.5;
        session.anchorMaxWireDistance = session.maxWireDistance;
        session.hasAnchor = true;
        session.hasLastValid = false;
        session.placedCount++;
        placedDelta++;
        placedTiles.push({ gx: res.machine.gx, gz: res.machine.gz });
        return true;
      }
      return false;
    };

    for (let i = 0; i < steps.length; i++) {
      const st = steps[i];
      const cx = st.gx + (session.width - 1) * 0.5;
      const cz = st.gz + (session.height - 1) * 0.5;
      const fits = this.canFootprintFit(st.gx, st.gz, session.width, session.height);

      if (!session.hasAnchor) {
        if (fits) {
          tryPlaceAnchorAt(st.gx, st.gz);
        }
        session.lastCursorGx = st.gx;
        session.lastCursorGz = st.gz;
        continue;
      }

      const effectiveReach = getEffectiveReach();
      const distFromAnchor = Math.hypot(cx - session.anchorCx, cz - session.anchorCz);

      // 1. If cursor just stepped beyond max wire reach from anchor, drop a pole/substation on the last valid in-reach tile
      if (distFromAnchor > effectiveReach + 1e-4) {
        if (session.hasLastValid) {
          tryPlaceAnchorAt(session.lastValidGx, session.lastValidGz);
        }
        // Re-check distance against updated anchor; if still beyond reach and current tile fits, place here
        const updatedReach = getEffectiveReach();
        const newDist = Math.hypot(cx - session.anchorCx, cz - session.anchorCz);
        if (fits && newDist <= updatedReach + 1e-4) {
          session.lastValidGx = st.gx;
          session.lastValidGz = st.gz;
          session.hasLastValid = true;
        } else if (fits && newDist > updatedReach + 1e-4) {
          tryPlaceAnchorAt(st.gx, st.gz);
        }
        session.lastCursorGx = st.gx;
        session.lastCursorGz = st.gz;
        continue;
      }

      // 2. If last valid tile covered an uncovered electric machine that the new tile no longer covers, drop right before leaving coverage
      if (session.hasLastValid) {
        const coveredPrev = doesPolePlacementCoverUnpoweredMachine(
          session.lastValidGx,
          session.lastValidGz,
          session.width,
          session.height,
          session.supplyAreaDistance,
          this.machineStepList
        );
        if (coveredPrev) {
          const stillCovered =
            fits &&
            doesPolePlacementCoverUnpoweredMachine(
              st.gx,
              st.gz,
              session.width,
              session.height,
              session.supplyAreaDistance,
              [coveredPrev]
            ) !== null;
          if (!stillCovered) {
            tryPlaceAnchorAt(session.lastValidGx, session.lastValidGz);
          }
        }
      }

      if (fits) {
        const curReach = getEffectiveReach();
        const curDist = Math.hypot(cx - session.anchorCx, cz - session.anchorCz);
        if (curDist <= curReach + 1e-4) {
          session.lastValidGx = st.gx;
          session.lastValidGz = st.gz;
          session.hasLastValid = true;
        }
      }

      session.lastCursorGx = st.gx;
      session.lastCursorGz = st.gz;
    }

    return {
      changed: placedDelta > 0,
      placedDelta,
      placedTiles,
    };
  }

  public getElectricNetworkSnapshot(networkId: number = 1): ElectricNetworkInfoSnapshot | null {
    this.ensureMachineList();
    if (this.electricNetwork.isDirty()) {
      this.recomputePowerMetrics();
    }
    const genBonus = this.unlockedTechs.has('logistics_3') ? 1.25 : 1.0;
    return this.electricNetwork.buildNetworkSnapshot(
      networkId,
      genBonus,
      this.getMachinePowerDemandMult
    );
  }

  private snapshotMachineForUndo(m: CapytorioMachine): CapytorioMachineUndoSnapshot {
    return {
      gx: m.gx,
      gz: m.gz,
      toolId: m.variantItemId ?? CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[m.type],
      baseType: m.type,
      dir: m.dir,
      turretDir8: m.turretDir8,
      flipped: m.flipped ? true : undefined,
      recipeId: m.recipeId,
      recipeQuality: m.recipeQuality,
      splitterInputPriority: m.splitterInputPriority,
      splitterOutputPriority: m.splitterOutputPriority,
      splitterFilterItem: m.splitterFilterItem,
      inserterFilterMode: m.inserterFilterMode,
      inserterFilters: m.inserterFilters ? [...m.inserterFilters] : undefined,
      inserterStackLimit: m.inserterStackLimit,
      inserterSpoilPriority: m.inserterSpoilPriority,
      pumpFilterFluidId: m.pumpFilterFluidId,
      chestSlotLimit: m.chestSlotLimit,
      manualDepositHold: m.manualDepositHold,
      modules: m.modules && m.modules.length > 0 ? [...m.modules] : undefined,
      constantConfig: m.constantConfig
        ? {
            enabled: m.constantConfig.enabled,
            signals: m.constantConfig.signals.map((s) => ({ ...s })),
          }
        : undefined,
      arithmeticConfig: m.arithmeticConfig ? { ...m.arithmeticConfig } : undefined,
      deciderConfig: m.deciderConfig
        ? {
            conditions: m.deciderConfig.conditions.map((c) => ({ ...c })),
            outputs: m.deciderConfig.outputs.map((o) => ({ ...o })),
          }
        : undefined,
      selectorConfig: m.selectorConfig ? { ...m.selectorConfig } : undefined,
      circuitBehavior: m.circuitBehavior
        ? {
            ...m.circuitBehavior,
            condition: m.circuitBehavior.condition ? { ...m.circuitBehavior.condition } : undefined,
          }
        : undefined,
      logisticConfig: m.logisticConfig
        ? {
            ...m.logisticConfig,
            requests: m.logisticConfig.requests
              ? m.logisticConfig.requests.map((r) => ({ ...r }))
              : undefined,
          }
        : undefined,
      integrity: m.integrity,
      inputBuffer: { ...m.inputBuffer },
      outputBuffer: { ...m.outputBuffer },
      beltItems: m.beltItems.map((bi) => {
        const snap: CapytorioBeltItem = {
          item: bi.item,
          progress: bi.progress,
        };
        if (bi.uid !== undefined) snap.uid = bi.uid;
        if (bi.quality !== undefined) snap.quality = bi.quality;
        if (bi.lane !== undefined) snap.lane = bi.lane;
        if (bi.squish !== undefined) snap.squish = bi.squish;
        if (bi.edgeProgress !== undefined) snap.edgeProgress = bi.edgeProgress;
        if (bi.stackCount !== undefined) snap.stackCount = bi.stackCount;
        if (bi.spoilage01 !== undefined) snap.spoilage01 = bi.spoilage01;
        if (bi.splitterSide !== undefined) snap.splitterSide = bi.splitterSide;
        if (bi.splitterRouted !== undefined) snap.splitterRouted = bi.splitterRouted;
        return snap;
      }),
      holdingItem: m.holdingItem,
      inserterHeldCount: m.inserterHeldCount,
      inserterPhase: m.inserterPhase,
    };
  }

  public isInHistoryBatch(): boolean {
    return this.activeHistoryBatch !== null;
  }

  public beginHistoryBatch(label: string): void {
    if (this.isReplayingHistory || this.activeHistoryBatch) return;
    this.activeHistoryBatch = { label, deltas: [], railDeltas: [] };
  }

  public commitHistoryBatch(labelOverride?: string): void {
    if (!this.activeHistoryBatch) return;
    const batch = this.activeHistoryBatch;
    this.activeHistoryBatch = null;
    if (batch.deltas.length === 0 && batch.railDeltas.length === 0) return;
    this.pushHistoryEntry({
      label: labelOverride ?? batch.label,
      deltas: batch.deltas,
      ...(batch.railDeltas.length > 0 ? { railDeltas: batch.railDeltas } : {}),
    });
  }

  private pushHistoryEntry(entry: CapytorioHistoryEntry): void {
    if (entry.deltas.length === 0 && (!entry.railDeltas || entry.railDeltas.length === 0)) return;
    this.undoStack.push(entry);
    if (this.undoStack.length > MAX_CAPYTORIO_UNDO_HISTORY) {
      this.undoStack.shift();
    }
    this.redoStack.length = 0;
  }

  public recordRailHistoryDelta(label: string, delta: CapytorioRailUndoDelta): void {
    if (this.isReplayingHistory) return;
    if (this.activeHistoryBatch) {
      this.activeHistoryBatch.railDeltas.push(delta);
      return;
    }
    this.pushHistoryEntry({
      label,
      deltas: [],
      railDeltas: [delta],
    });
  }

  private recordHistoryDelta(
    label: string,
    gx: number,
    gz: number,
    before: CapytorioMachineUndoSnapshot | null,
    after: CapytorioMachineUndoSnapshot | null
  ): void {
    if (this.isReplayingHistory) return;
    if (this.activeHistoryBatch) {
      const deltas = this.activeHistoryBatch.deltas;
      for (let i = deltas.length - 1; i >= 0; i--) {
        if (deltas[i].gx === gx && deltas[i].gz === gz) {
          deltas[i].after = after;
          if (deltas[i].before === null && deltas[i].after === null) {
            deltas.splice(i, 1);
          }
          return;
        }
      }
      deltas.push({ gx, gz, before, after });
      return;
    }
    this.pushHistoryEntry({
      label,
      deltas: [{ gx, gz, before, after }],
    });
  }

  private applyConfigSnapshotToMachine(
    m: CapytorioMachine,
    snap: Pick<
      CapytorioBlueprintEntry,
      | 'flipped'
      | 'turretDir8'
      | 'quality'
      | 'recipeId'
      | 'recipeQuality'
      | 'splitterInputPriority'
      | 'splitterOutputPriority'
      | 'splitterFilterItem'
      | 'inserterFilterMode'
      | 'inserterFilters'
      | 'inserterStackLimit'
      | 'inserterSpoilPriority'
      | 'pumpFilterFluidId'
      | 'chestSlotLimit'
      | 'manualDepositHold'
      | 'constantConfig'
      | 'arithmeticConfig'
      | 'deciderConfig'
      | 'selectorConfig'
      | 'circuitBehavior'
      | 'logisticConfig'
      | 'speakerConfig'
      | 'displayPanelConfig'
      | 'powerSwitchClosed'
    >
  ): void {
    const mToolId = m.variantItemId ?? CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[m.type];
    if (canCapytorioToolFlip(mToolId)) {
      m.flipped = snap.flipped ? true : undefined;
    }
    if (m.variantItemId === 'flamethrower_turret' && snap.turretDir8 !== undefined) {
      m.turretDir8 = (snap.turretDir8 & 7) as CapytorioDir8;
    }
    if (snap.quality !== undefined) {
      m.quality = normalizeCapytorioQuality(snap.quality);
    }
    if (m.type === 'assembler' && snap.recipeId) {
      const snapRec = RECIPE_BY_ID.get(snap.recipeId);
      if (snapRec && canMachineCraftRecipe(m.variantItemId, snapRec)) {
        m.recipeId = snap.recipeId;
      }
    }
    if (snap.recipeQuality !== undefined) {
      m.recipeQuality = normalizeCapytorioQuality(snap.recipeQuality);
    }
    if (m.type === 'splitter') {
      m.splitterInputPriority = snap.splitterInputPriority ?? 'none';
      m.splitterOutputPriority = snap.splitterOutputPriority ?? 'none';
      m.splitterFilterItem = snap.splitterFilterItem ?? null;
    }
    if (m.type === 'inserter') {
      m.inserterFilterMode = snap.inserterFilterMode ?? 'whitelist';
      m.inserterFilters = snap.inserterFilters ? [...snap.inserterFilters] : [];
      m.inserterStackLimit = snap.inserterStackLimit ?? null;
      m.inserterSpoilPriority = snap.inserterSpoilPriority ?? 'none';
    }
    if (m.variantItemId === 'pump' && snap.pumpFilterFluidId !== undefined) {
      m.pumpFilterFluidId = snap.pumpFilterFluidId ?? null;
    }
    if (m.type === 'chest') {
      m.chestSlotLimit = snap.chestSlotLimit ?? null;
      if (snap.manualDepositHold !== undefined) {
        m.manualDepositHold = snap.manualDepositHold;
      }
      if (snap.logisticConfig) {
        m.logisticConfig = {
          ...snap.logisticConfig,
          requests: snap.logisticConfig.requests
            ? snap.logisticConfig.requests.map((r) => ({ ...r }))
            : undefined,
        };
      }
    }
    let circuitTouched = false;
    if (snap.constantConfig) {
      m.constantConfig = {
        enabled: snap.constantConfig.enabled,
        signals: snap.constantConfig.signals.map((s) => ({ ...s })),
      };
      circuitTouched = true;
    }
    if (snap.arithmeticConfig) {
      m.arithmeticConfig = { ...snap.arithmeticConfig };
      circuitTouched = true;
    }
    if (snap.deciderConfig) {
      m.deciderConfig = {
        conditions: snap.deciderConfig.conditions.map((c) => ({ ...c })),
        outputs: snap.deciderConfig.outputs.map((o) => ({ ...o })),
      };
      circuitTouched = true;
    }
    if (snap.selectorConfig) {
      m.selectorConfig = { ...snap.selectorConfig };
      circuitTouched = true;
    }
    if (snap.circuitBehavior) {
      m.circuitBehavior = {
        ...snap.circuitBehavior,
        condition: snap.circuitBehavior.condition ? { ...snap.circuitBehavior.condition } : undefined,
      };
      circuitTouched = true;
    }
    if (snap.speakerConfig) {
      m.speakerConfig = { ...snap.speakerConfig };
      circuitTouched = true;
    }
    if (snap.displayPanelConfig) {
      m.displayPanelConfig = {
        ...snap.displayPanelConfig,
        rules: snap.displayPanelConfig.rules
          ? snap.displayPanelConfig.rules.map((r) => ({
              ...r,
              condition: { ...r.condition },
            }))
          : undefined,
      };
      m.activeDisplayIcon = snap.displayPanelConfig.iconItemId;
      m.activeDisplayLabel = snap.displayPanelConfig.label;
      circuitTouched = true;
    }
    if (snap.powerSwitchClosed !== undefined) {
      m.powerSwitchClosed = snap.powerSwitchClosed;
      this.electricNetwork.markDirty();
      circuitTouched = true;
    }
    if (circuitTouched) {
      this.circuitNetwork.markDirty();
    }
  }

  private reinstallModulesFromPocket(
    m: CapytorioMachine,
    modules?: ReadonlyArray<CapytorioItemId>,
    moduleQualities?: ReadonlyArray<CapytorioQualityId | undefined>
  ): number {
    if (!modules || modules.length === 0) return 0;
    const limit = this.getMachineModuleSlotLimit(m);
    if (limit <= 0) return 0;
    if (!m.modules) m.modules = [];
    let installed = 0;
    for (let i = 0; i < modules.length && m.modules.length < limit; i++) {
      const rawModId = modules[i];
      const decoded = decodeQualityItemKey(rawModId, _qualityDecodeScratch);
      const qOverride = moduleQualities?.[i];
      const resolvedQ = qOverride ? normalizeCapytorioQuality(qOverride) : decoded.quality;
      const encodedKey = encodeQualityItemKey(decoded.itemId as CapytorioItemId, resolvedQ);
      if (!isCapytorioModuleItem(encodedKey)) continue;
      if (this.getModuleInstallRestrictionReason(m, decoded.itemId) !== null) {
        continue;
      }
      const consumed = this.consumePocketItem(encodedKey, 1);
      if (consumed || this.freeBuildMode) {
        m.modules.push(encodedKey);
        installed++;
      }
    }
    if (installed > 0) {
      this.powerDirty = true;
      this.topologyRevision++;
      this.recomputePowerMetrics();
    }
    return installed;
  }

  private restoreMachineSnapshotFromPocket(snap: CapytorioMachineUndoSnapshot): boolean {
    const key = tileKey(snap.gx, snap.gz);
    const snapVariantId =
      resolveCapytorioPlaceableSpec(snap.toolId)?.id ??
      CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[snap.baseType];
    const snapFp = getCapytorioFootprint(snap.baseType, snapVariantId, snap.dir);
    const allowWater = snapVariantId === 'offshore_pump';
    const existing = this.machines.get(key);
    if (existing) {
      const existingVariant =
        existing.variantItemId ?? CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[existing.type];
      const sameTool = existing.type === snap.baseType && existingVariant === snapVariantId;
      if (sameTool) {
        // Check footprint clearance before rotating asymmetric buildings (e.g., 2x1 <-> 1x2)
        if (!this.canFootprintFit(existing.gx, existing.gz, snapFp.width, snapFp.height, existing, allowWater)) {
          for (let dx = 0; dx < snapFp.width; dx++) {
            for (let dz = 0; dz < snapFp.height; dz++) {
              const occ = this.getMachineAt(existing.gx + dx, existing.gz + dz);
              if (occ && occ !== existing) {
                this.demolishAt(occ.gx, occ.gz);
              }
            }
          }
          if (!this.canFootprintFit(existing.gx, existing.gz, snapFp.width, snapFp.height, existing, allowWater)) {
            return false;
          }
        }
        this.unregisterMachineOccupancy(existing);
        existing.dir = snap.dir;
        this.registerMachineOccupancy(existing);
        this.applyConfigSnapshotToMachine(existing, snap);
        if (existing.modules && existing.modules.length > 0) {
          for (let i = 0; i < existing.modules.length; i++) {
            this.addPocketItem(existing.modules[i], 1);
          }
          existing.modules.length = 0;
        }
        if (snap.modules && snap.modules.length > 0) {
          const limit = this.getMachineModuleSlotLimit(existing);
          if (!existing.modules) existing.modules = [];
          for (let i = 0; i < snap.modules.length && existing.modules.length < limit; i++) {
            const modId = snap.modules[i];
            if (isCapytorioModuleItem(modId) && this.consumePocketItem(modId, 1)) {
              existing.modules.push(modId);
            }
          }
        }
        if (typeof snap.integrity === 'number') {
          existing.integrity = snap.integrity;
        }
        this.powerDirty = true;
        this.topologyRevision++;
        this.recomputePowerMetrics();
        return true;
      }
      this.demolishAt(snap.gx, snap.gz);
    }

    // Clear any overlapping occupants inside target footprint before restoring
    for (let dx = 0; dx < snapFp.width; dx++) {
      for (let dz = 0; dz < snapFp.height; dz++) {
        const occ = this.getMachineAt(snap.gx + dx, snap.gz + dz);
        if (occ) this.demolishAt(occ.gx, occ.gz);
      }
    }

    const placed = this.placeMachine(snap.toolId, snap.gx, snap.gz, snap.dir, snap.recipeId);
    if (!placed.ok || !placed.machine) return false;
    this.applyConfigSnapshotToMachine(placed.machine, snap);
    if (snap.modules && snap.modules.length > 0) {
      const limit = this.getMachineModuleSlotLimit(placed.machine);
      if (limit > 0) {
        placed.machine.modules = [];
        for (let i = 0; i < snap.modules.length && placed.machine.modules.length < limit; i++) {
          const modId = snap.modules[i];
          if (isCapytorioModuleItem(modId) && this.consumePocketItem(modId, 1)) {
            placed.machine.modules.push(modId);
          }
        }
        this.powerDirty = true;
        this.recomputePowerMetrics();
      }
    }
    if (typeof snap.integrity === 'number') {
      placed.machine.integrity = snap.integrity;
    }
    for (const [k, qty] of Object.entries(snap.inputBuffer) as Array<[CapytorioItemId, number]>) {
      const take = Math.min(qty, this.pocketItems[k] ?? 0);
      if (take > 0) {
        this.consumePocketItem(k, take);
        placed.machine.inputBuffer[k] = (placed.machine.inputBuffer[k] ?? 0) + take;
      }
    }
    for (const [k, qty] of Object.entries(snap.outputBuffer) as Array<[CapytorioItemId, number]>) {
      const take = Math.min(qty, this.pocketItems[k] ?? 0);
      if (take > 0) {
        this.consumePocketItem(k, take);
        placed.machine.outputBuffer[k] = (placed.machine.outputBuffer[k] ?? 0) + take;
      }
    }
    for (let bi = 0; bi < snap.beltItems.length; bi++) {
      const bItem = snap.beltItems[bi];
      if ((this.pocketItems[bItem.item] ?? 0) > 0) {
        this.consumePocketItem(bItem.item, 1);
        placed.machine.beltItems.push({ ...bItem });
      }
    }
    if (snap.holdingItem && (this.pocketItems[snap.holdingItem] ?? 0) > 0) {
      const wantCount = Math.max(1, snap.inserterHeldCount ?? 1);
      const takeCount = Math.min(wantCount, this.pocketItems[snap.holdingItem] ?? 0);
      if (takeCount > 0) {
        this.consumePocketItem(snap.holdingItem, takeCount);
        placed.machine.holdingItem = snap.holdingItem;
        placed.machine.inserterHeldCount = takeCount;
        placed.machine.inserterPhase =
          snap.inserterPhase === 'reaching' || snap.inserterPhase === 'carrying'
            ? snap.inserterPhase
            : 'carrying';
        placed.machine.armExtend = 1.0;
      }
    }
    return true;
  }

  public getUndoCount(): number {
    return this.undoStack.length;
  }

  public undoLastAction(): { ok: boolean; label: string; changedCount: number } {
    if (this.activeHistoryBatch) {
      this.commitHistoryBatch();
    }
    const entry = this.undoStack.pop();
    if (!entry) {
      return { ok: false, label: '', changedCount: 0 };
    }
    let changedCount = 0;
    this.isReplayingHistory = true;
    try {
      for (let i = entry.deltas.length - 1; i >= 0; i--) {
        const d = entry.deltas[i];
        if (d.before === null) {
          if (this.demolishAt(d.gx, d.gz) !== null) {
            changedCount++;
          }
        } else {
          if (this.restoreMachineSnapshotFromPocket(d.before)) {
            changedCount++;
          }
        }
      }
      if (entry.railDeltas && entry.railDeltas.length > 0 && this.railNetwork) {
        for (let i = entry.railDeltas.length - 1; i >= 0; i--) {
          const rd = entry.railDeltas[i];
          const itemId: CapytorioItemId =
            rd.entityKind === 'ramp'
              ? 'rail_ramp'
              : rd.entityKind === 'support'
                ? 'rail_support'
                : 'rail';
          const itemCount =
            rd.entityKind === 'rail'
              ? Math.max(
                  1,
                  rd.railCost ??
                    (rd.railKind ? this.railNetwork.getRailItemCostForKind(rd.railKind) : 1)
                )
              : 1;
          if (rd.action === 'place') {
            let removed = false;
            if (rd.entityKind === 'rail') {
              removed = this.railNetwork.removeRail(
                rd.gx,
                rd.gz,
                rd.elevated,
                rd.dir16,
                rd.curveEndDir16
              );
            } else if (rd.entityKind === 'ramp') {
              removed = this.railNetwork.removeRamp(rd.gx, rd.gz);
            } else {
              removed = this.railNetwork.removeSupport(rd.gx, rd.gz);
            }
            if (removed) {
              if (rd.consumedPocket) {
                this.addPocketItem(itemId, itemCount);
                rd.consumedPocket = false;
              }
              changedCount++;
              this.topologyRevision++;
            }
          } else {
            if (!this.freeBuildMode && this.getPocketItemCount(itemId) < itemCount) continue;
            let placed = false;
            if (rd.entityKind === 'rail') {
              placed =
                this.railNetwork.placeRail(
                  rd.gx,
                  rd.gz,
                  rd.dir16,
                  rd.elevated,
                  rd.railKind,
                  rd.curveEndDir16
                ) !== null;
            } else if (rd.entityKind === 'ramp') {
              placed = this.railNetwork.placeRamp(rd.gx, rd.gz, rd.dir16) !== null;
            } else {
              placed = this.railNetwork.placeSupport(rd.gx, rd.gz) !== null;
            }
            if (placed) {
              if (!this.freeBuildMode) {
                this.consumePocketItem(itemId, itemCount);
              }
              rd.consumedPocket = !this.freeBuildMode;
              changedCount++;
              this.topologyRevision++;
            }
          }
        }
      }
    } finally {
      this.isReplayingHistory = false;
    }
    this.redoStack.push(entry);
    if (this.redoStack.length > MAX_CAPYTORIO_UNDO_HISTORY) {
      this.redoStack.shift();
    }
    // If the user undid a Cut action, clear the legacy single-cut snapshot
    if (this.undoCutSnapshot.length > 0 && entry.label.startsWith('Cut ')) {
      this.undoCutSnapshot.length = 0;
      if (this.clipboard?.mode === 'cut') {
        this.clipboard = null;
        this.clipboardToolState = 'off';
        this.pasteAnchor = null;
      }
    }
    return { ok: true, label: entry.label, changedCount };
  }

  public redoLastAction(): { ok: boolean; label: string; changedCount: number } {
    if (this.activeHistoryBatch) {
      this.commitHistoryBatch();
    }
    const entry = this.redoStack.pop();
    if (!entry) {
      return { ok: false, label: '', changedCount: 0 };
    }
    let changedCount = 0;
    this.isReplayingHistory = true;
    try {
      for (let i = 0; i < entry.deltas.length; i++) {
        const d = entry.deltas[i];
        if (d.after === null) {
          if (this.demolishAt(d.gx, d.gz) !== null) {
            changedCount++;
          }
        } else {
          if (this.restoreMachineSnapshotFromPocket(d.after)) {
            changedCount++;
          }
        }
      }
      if (entry.railDeltas && entry.railDeltas.length > 0 && this.railNetwork) {
        for (let i = 0; i < entry.railDeltas.length; i++) {
          const rd = entry.railDeltas[i];
          const itemId: CapytorioItemId =
            rd.entityKind === 'ramp'
              ? 'rail_ramp'
              : rd.entityKind === 'support'
                ? 'rail_support'
                : 'rail';
          const itemCount =
            rd.entityKind === 'rail'
              ? Math.max(
                  1,
                  rd.railCost ??
                    (rd.railKind ? this.railNetwork.getRailItemCostForKind(rd.railKind) : 1)
                )
              : 1;
          if (rd.action === 'place') {
            if (!this.freeBuildMode && this.getPocketItemCount(itemId) < itemCount) continue;
            let placed = false;
            if (rd.entityKind === 'rail') {
              placed =
                this.railNetwork.placeRail(
                  rd.gx,
                  rd.gz,
                  rd.dir16,
                  rd.elevated,
                  rd.railKind,
                  rd.curveEndDir16
                ) !== null;
            } else if (rd.entityKind === 'ramp') {
              placed = this.railNetwork.placeRamp(rd.gx, rd.gz, rd.dir16) !== null;
            } else {
              placed = this.railNetwork.placeSupport(rd.gx, rd.gz) !== null;
            }
            if (placed) {
              if (!this.freeBuildMode) {
                this.consumePocketItem(itemId, itemCount);
              }
              rd.consumedPocket = !this.freeBuildMode;
              changedCount++;
              this.topologyRevision++;
            }
          } else {
            let removed = false;
            if (rd.entityKind === 'rail') {
              removed = this.railNetwork.removeRail(
                rd.gx,
                rd.gz,
                rd.elevated,
                rd.dir16,
                rd.curveEndDir16
              );
            } else if (rd.entityKind === 'ramp') {
              removed = this.railNetwork.removeRamp(rd.gx, rd.gz);
            } else {
              removed = this.railNetwork.removeSupport(rd.gx, rd.gz);
            }
            if (removed) {
              if (rd.consumedPocket) {
                this.addPocketItem(itemId, itemCount);
                rd.consumedPocket = false;
              }
              changedCount++;
              this.topologyRevision++;
            }
          }
        }
      }
    } finally {
      this.isReplayingHistory = false;
    }
    this.undoStack.push(entry);
    if (this.undoStack.length > MAX_CAPYTORIO_UNDO_HISTORY) {
      this.undoStack.shift();
    }
    return { ok: true, label: entry.label, changedCount };
  }

  public setBlueprintAnchor(gx: number, gz: number): void {
    this.pasteAnchor = { gx, gz };
    this.hoveredGx = gx;
    this.hoveredGz = gz;
  }

  public clearBlueprintAnchor(): void {
    this.pasteAnchor = null;
  }

  /**
   * Returns true if grid tile (gx, gz) falls on or within `paddingTiles` of any entity
   * in the currently active paste blueprint ghost. Used so dragging ON the ghost repositions it
   * while dragging OUTSIDE the ghost moves the Capybara & camera across the factory.
   */
  public isTileInsideActiveBlueprint(
    gx: number,
    gz: number,
    paddingTiles: number = 0
  ): boolean {
    if (
      this.clipboardToolState !== 'paste' ||
      !this.clipboard ||
      this.clipboard.entries.length === 0
    ) {
      return false;
    }
    const anchorGx = this.pasteAnchor ? this.pasteAnchor.gx : this.hoveredGx;
    const anchorGz = this.pasteAnchor ? this.pasteAnchor.gz : this.hoveredGz;
    const pad = Math.max(0, Math.floor(paddingTiles));
    const entries = this.clipboard.entries;
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      const fp = getCapytorioToolFootprint(e.toolId, e.dir);
      const minX = anchorGx + e.dx - pad;
      const maxX = anchorGx + e.dx + fp.width - 1 + pad;
      const minZ = anchorGz + e.dz - pad;
      const maxZ = anchorGz + e.dz + fp.height - 1 + pad;
      if (gx >= minX && gx <= maxX && gz >= minZ && gz <= maxZ) {
        return true;
      }
    }
    return false;
  }

  /**
   * Keeps the blueprint ghost traveling smoothly with the player as they walk/pan in Paste mode.
   * - If pasteAnchor is locked and the player walks > `maxLockedDistTiles` away, unlocks pasteAnchor
   *   so the ghost never stays stranded offscreen.
   * - When pasteAnchor is unlocked, updates hoveredGx/hoveredGz to the re-projected pointer tile
   *   (or hero tile when no mouse pointer is hovering).
   */
  public syncPasteGhostForHeroMovement(
    heroGx: number,
    heroGz: number,
    pointerTargetGx: number | null,
    pointerTargetGz: number | null,
    maxLockedDistTiles: number = 10
  ): boolean {
    if (
      this.clipboardToolState !== 'paste' ||
      !this.clipboard ||
      this.clipboard.entries.length === 0
    ) {
      return false;
    }
    let changed = false;
    if (this.pasteAnchor) {
      const dx = heroGx - this.pasteAnchor.gx;
      const dz = heroGz - this.pasteAnchor.gz;
      if (dx * dx + dz * dz > maxLockedDistTiles * maxLockedDistTiles) {
        this.pasteAnchor = null;
        changed = true;
      }
    }
    if (!this.pasteAnchor) {
      const nextGx = pointerTargetGx !== null ? pointerTargetGx : heroGx;
      const nextGz = pointerTargetGz !== null ? pointerTargetGz : heroGz;
      if (nextGx !== this.hoveredGx || nextGz !== this.hoveredGz) {
        this.hoveredGx = nextGx;
        this.hoveredGz = nextGz;
        changed = true;
      }
    }
    return changed;
  }

  public setClipboardToolMode(
    state: CapytorioClipboardToolState,
    shape?: CapytorioSelectionShape
  ): void {
    if (shape) this.selectionShape = shape;
    this.pasteAnchor = null;
    if (state !== 'off') {
      this.clearHeldToolForClipboard();
    }
    if (state === 'paste') {
      if (!this.clipboard || this.clipboard.entries.length === 0) {
        // Automatically remember the most recently copied/cut selection from the library
        if (this.blueprintLibrary.length > 0) {
          this.selectBlueprintFromLibrary(this.blueprintLibrary[0].id);
          return;
        }
        this.clipboardToolState = 'select_copy';
      } else {
        this.clipboardToolState = 'paste';
      }
    } else {
      this.clipboardToolState = state;
    }
    this.previewSelectedKeys.clear();
    this.previewSelectedExtraTiles.clear();
  }

  public setDeconstructFilters(
    patch: Partial<CapytorioDeconstructFilters>
  ): CapytorioDeconstructFilters {
    if (typeof patch.buildings === 'boolean') {
      this.deconstructFilters.buildings = patch.buildings;
    }
    if (typeof patch.trees === 'boolean') {
      this.deconstructFilters.trees = patch.trees;
    }
    if (typeof patch.groundItems === 'boolean') {
      this.deconstructFilters.groundItems = patch.groundItems;
    }
    this.previewSelectedKeys.clear();
    this.previewSelectedExtraTiles.clear();
    return { ...this.deconstructFilters };
  }

  public clearClipboard(): void {
    this.clipboardToolState = 'off';
    this.pasteAnchor = null;
    // End active cut session, while keeping copied selections remembered in clipboard & library
    if (this.clipboard?.mode === 'cut') {
      this.clipboard = null;
    }
    this.previewSelectedKeys.clear();
    this.previewSelectedExtraTiles.clear();
    this.undoCutSnapshot.length = 0;
  }

  public activateLastBlueprint(): boolean {
    this.pasteAnchor = null;
    if (this.clipboard && this.clipboard.entries.length > 0) {
      this.clipboardToolState = 'paste';
      this.clearHeldToolForClipboard();
      this.previewSelectedKeys.clear();
      return true;
    }
    if (this.blueprintLibrary.length > 0) {
      return this.selectBlueprintFromLibrary(this.blueprintLibrary[0].id) !== null;
    }
    return false;
  }

  public getBlueprintById(id: string): CapytorioSavedBlueprint | null {
    return (
      this.blueprintLibrary.find((bp) => bp.id === id) ??
      this.presetBlueprints.find((bp) => bp.id === id) ??
      null
    );
  }

  public selectBlueprintFromLibrary(id: string): CapytorioSavedBlueprint | null {
    return selectBlueprintFromLibraryInHost(this.blueprintHost, id);
  }

  public applyClipboardBlueprintParameters(values: Readonly<Record<string, string>>): boolean {
    return applyBlueprintParametersToClipboardInHost(this.blueprintHost, values);
  }

  public deleteBlueprintFromLibrary(id: string): boolean {
    return deleteBlueprintFromLibraryInHost(this.blueprintHost, id);
  }

  public clearBlueprintLibrary(): void {
    this.blueprintLibrary = [];
    this.activeBlueprintId = null;
    if (this.clipboard) {
      this.clipboard.blueprintId = null;
    }
  }

  /**
   * Imports a Factorio Blueprint String (`0e...`), Blueprint Book, or raw Factorio 2.0 JSON
   * into the Blueprint Library using exact-match entity filtering. Arms the first imported
   * blueprint for immediate 3D ghost placement.
   */
  public async importFactorioBlueprintString(
    rawInput: string
  ): Promise<FactorioBlueprintImportResult & { addedIds: string[] }> {
    return importFactorioBlueprintStringIntoHost(this.blueprintHost, rawInput);
  }

  /** Exports any saved blueprint or built-in preset as a genuine Factorio `0e...` string. */
  public async exportBlueprintToFactorioString(id: string): Promise<{
    ok: boolean;
    label: string;
    encoded: string;
    entityCount: number;
    error?: string;
  }> {
    return exportBlueprintToFactorioStringFromHost(this.blueprintHost, id);
  }

  /** Serializes every machine currently built on the map into a Factorio `0e...` blueprint string. */
  public async exportFactoryToFactorioString(label: string = 'Capytorio Factory'): Promise<{
    ok: boolean;
    label: string;
    encoded: string;
    entityCount: number;
    error?: string;
  }> {
    return exportFactoryToFactorioStringFromHost(this.blueprintHost, label);
  }

  /** Packages the player's Blueprint Library (or built-in presets if library is empty) into a Factorio Blueprint Book string. */
  public async exportBlueprintLibraryAsFactorioBookString(
    bookLabel: string = 'Capytorio Blueprint Book'
  ): Promise<{
    ok: boolean;
    label: string;
    encoded: string;
    blueprintCount: number;
    entityCount: number;
    error?: string;
  }> {
    return exportBlueprintLibraryAsFactorioBookStringFromHost(this.blueprintHost, bookLabel);
  }

  /**
   * Builds the self-powered Starter Mall sample factory directly onto the starter plain
   * (producing Transport Belts, Inserters, and Electronic Circuits), wrapped in a single
   * atomic Undo history entry (`Build Starter Mall`) so `Ctrl+Z` cleanly reverts it.
   */
  public buildSampleStarterMall(): {
    ok: boolean;
    placedCount: number;
    clearedCount: number;
    message: string;
  } {
    const plan = getSampleStarterMallAbsoluteEntries();
    let clearedCount = 0;
    let placedCount = 0;

    this.beginHistoryBatch('Build Starter Mall');
    try {
      // 1. Demolish any existing machines overlapping the Starter Mall footprint (100% refunded)
      const conflictingAnchors = new Set<string>();
      for (let i = 0; i < plan.length; i++) {
        const item = plan[i];
        const fp = getCapytorioFootprint(item.baseType, item.toolId, item.dir);
        for (let dx = 0; dx < fp.width; dx++) {
          for (let dz = 0; dz < fp.height; dz++) {
            const existing = this.getMachineAt(item.gx + dx, item.gz + dz);
            if (existing) {
              conflictingAnchors.add(tileKey(existing.gx, existing.gz));
            }
          }
        }
      }
      conflictingAnchors.forEach((anchorKey) => {
        const existing = this.machines.get(anchorKey);
        if (existing) {
          if (this.demolishAt(existing.gx, existing.gz) !== null) {
            clearedCount++;
          }
        }
      });

      // 2. Provision exact kit counts needed so the sample mall builds completely on demand
      const neededItems = new Map<CapytorioItemId, number>();
      for (let i = 0; i < plan.length; i++) {
        const resolved = resolveCapytorioPlaceableSpec(plan[i].toolId);
        if (!resolved) continue;
        neededItems.set(resolved.id, (neededItems.get(resolved.id) ?? 0) + 1);
      }
      neededItems.forEach((reqCount, itemId) => {
        const have = this.getPocketItemCount(itemId);
        if (have < reqCount) {
          this.addPocketItem(itemId, reqCount - have);
        }
      });

      // 3. Place every building with exact recipe, chest slot cap, and initial generator fuel
      for (let i = 0; i < plan.length; i++) {
        const item = plan[i];
        if (item.baseType === 'drill' && !this.findFirstOreInFootprint(item.gx, item.gz, 3, 3, 'solid')) {
          // Ensure the one-click Starter Mall demo works cleanly on any Factorio Capys World seed
          const demoRes: CapytorioItemId =
            item.gz >= 2 ? 'coal' : item.gx >= 0 ? 'copper_ore' : 'iron_ore';
          this.demoOreOverrides.set(tileKey(item.gx + 1, item.gz + 1), {
            resource: demoRes,
            initialAmount: 4500,
          });
        }
        const res = this.placeMachine(item.toolId, item.gx, item.gz, item.dir, item.recipeId);
        if (res.ok && res.machine) {
          placedCount++;
          if (item.chestSlotLimit && res.machine.type === 'chest') {
            res.machine.chestSlotLimit = Math.max(
              1,
              Math.min(getCapytorioChestSlotCount(res.machine.variantItemId), item.chestSlotLimit)
            );
          }
          if (
            res.machine.type === 'generator' ||
            res.machine.type === 'boiler' ||
            isCapytorioBurnerMachine(res.machine)
          ) {
            // Pre-seed coal & startup fuel so Starter Mall burners & power are immediately online
            res.machine.inputBuffer.coal = (res.machine.inputBuffer.coal ?? 0) + 20;
            res.machine.fuelTimer = Math.max(res.machine.fuelTimer, 24);
          }
        }
      }
    } finally {
      this.commitHistoryBatch();
    }

    this.machineListDirty = true;
    this.recomputePowerMetrics();
    this.topologyRevision++;
    this.clearClipboard();

    return {
      ok: placedCount > 0,
      placedCount,
      clearedCount,
      message: `Built Starter Mall (${placedCount} buildings · Belts, Inserters & Circuits) — [Ctrl+Z] to undo`,
    };
  }

  private buildBlueprintLabel(entries: ReadonlyArray<CapytorioBlueprintEntry>): string {
    return buildBlueprintLabelPure(entries);
  }

  private computeBlueprintBounds(entries: ReadonlyArray<CapytorioBlueprintEntry>): {
    width: number;
    height: number;
  } {
    return computeBlueprintBoundsPure(entries);
  }

  private recordBlueprintToLibrary(
    entries: ReadonlyArray<CapytorioBlueprintEntry>,
    sourceMode: 'copy' | 'cut'
  ): CapytorioSavedBlueprint {
    return recordBlueprintToLibraryInHost(this.blueprintHost, entries, sourceMode);
  }

  public selectMachinesInBox(gxA: number, gzA: number, gxB: number, gzB: number): CapytorioMachine[] {
    return selectMachinesInBoxInHost(this.blueprintHost, gxA, gzA, gxB, gzB);
  }

  public selectMachinesInPolygon(
    points: ReadonlyArray<{ gx: number; gz: number }>
  ): CapytorioMachine[] {
    return selectMachinesInPolygonInHost(this.blueprintHost, points);
  }

  private isPointInGridPolygon(
    px: number,
    pz: number,
    points: ReadonlyArray<{ gx: number; gz: number }>
  ): boolean {
    if (points.length < 3) return false;
    let inside = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const xi = points[i].gx;
      const zi = points[i].gz;
      const xj = points[j].gx;
      const zj = points[j].gz;
      const intersect =
        zi > pz !== zj > pz && px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-9) + xi;
      if (intersect) inside = !inside;
    }
    return inside;
  }

  public previewSelectionBox(gxA: number, gzA: number, gxB: number, gzB: number): number {
    this.previewSelectedKeys.clear();
    this.previewSelectedExtraTiles.clear();
    const isDeconstruct = this.clipboardToolState === 'select_deconstruct';
    if (!isDeconstruct || this.deconstructFilters.buildings) {
      const list = this.selectMachinesInBox(gxA, gzA, gxB, gzB);
      for (let i = 0; i < list.length; i++) {
        this.previewSelectedKeys.add(tileKey(list[i].gx, list[i].gz));
      }
    }
    let extraCount = 0;
    if (isDeconstruct) {
      const minGx = Math.min(Math.floor(gxA), Math.floor(gxB));
      const maxGx = Math.max(Math.floor(gxA), Math.floor(gxB));
      const minGz = Math.min(Math.floor(gzA), Math.floor(gzB));
      const maxGz = Math.max(Math.floor(gzA), Math.floor(gzB));
      if (this.deconstructFilters.trees) {
        const spanX = maxGx - minGx;
        const spanZ = maxGz - minGz;
        if (spanX <= 160 && spanZ <= 160) {
          for (let gz = minGz; gz <= maxGz; gz++) {
            for (let gx = minGx; gx <= maxGx; gx++) {
              if (this.hasTreeAt(gx, gz)) {
                this.previewSelectedExtraTiles.add(tileKey(gx, gz));
                extraCount++;
              }
            }
          }
        }
      }
      if (this.deconstructFilters.groundItems && this.spilledItems.length > 0) {
        const minLx = (minGx - 0.5) * CAPYTORIO_TILE_SIZE;
        const maxLx = (maxGx + 0.5) * CAPYTORIO_TILE_SIZE;
        const minLz = (minGz - 0.5) * CAPYTORIO_TILE_SIZE;
        const maxLz = (maxGz + 0.5) * CAPYTORIO_TILE_SIZE;
        for (let i = 0; i < this.spilledItems.length; i++) {
          const sp = this.spilledItems[i];
          if (sp.lx >= minLx && sp.lx <= maxLx && sp.lz >= minLz && sp.lz <= maxLz) {
            this.previewSelectedExtraTiles.add(
              tileKey(Math.round(sp.lx / CAPYTORIO_TILE_SIZE), Math.round(sp.lz / CAPYTORIO_TILE_SIZE))
            );
            extraCount++;
          }
        }
      }
    }
    return this.previewSelectedKeys.size + extraCount;
  }

  public previewSelectionPolygon(points: ReadonlyArray<{ gx: number; gz: number }>): number {
    this.previewSelectedKeys.clear();
    this.previewSelectedExtraTiles.clear();
    const isDeconstruct = this.clipboardToolState === 'select_deconstruct';
    if (!isDeconstruct || this.deconstructFilters.buildings) {
      const list = this.selectMachinesInPolygon(points);
      for (let i = 0; i < list.length; i++) {
        this.previewSelectedKeys.add(tileKey(list[i].gx, list[i].gz));
      }
    }
    let extraCount = 0;
    if (isDeconstruct && points.length >= 3) {
      let minGx = Infinity;
      let maxGx = -Infinity;
      let minGz = Infinity;
      let maxGz = -Infinity;
      for (let i = 0; i < points.length; i++) {
        const pt = points[i];
        if (pt.gx < minGx) minGx = pt.gx;
        if (pt.gx > maxGx) maxGx = pt.gx;
        if (pt.gz < minGz) minGz = pt.gz;
        if (pt.gz > maxGz) maxGz = pt.gz;
      }
      const bMinGx = Math.floor(minGx);
      const bMaxGx = Math.ceil(maxGx);
      const bMinGz = Math.floor(minGz);
      const bMaxGz = Math.ceil(maxGz);
      if (this.deconstructFilters.trees && bMaxGx - bMinGx <= 160 && bMaxGz - bMinGz <= 160) {
        for (let gz = bMinGz; gz <= bMaxGz; gz++) {
          for (let gx = bMinGx; gx <= bMaxGx; gx++) {
            if (this.hasTreeAt(gx, gz) && this.isPointInGridPolygon(gx, gz, points)) {
              this.previewSelectedExtraTiles.add(tileKey(gx, gz));
              extraCount++;
            }
          }
        }
      }
      if (this.deconstructFilters.groundItems && this.spilledItems.length > 0) {
        for (let i = 0; i < this.spilledItems.length; i++) {
          const sp = this.spilledItems[i];
          const spGx = sp.lx / CAPYTORIO_TILE_SIZE;
          const spGz = sp.lz / CAPYTORIO_TILE_SIZE;
          if (
            spGx >= bMinGx - 0.5 &&
            spGx <= bMaxGx + 0.5 &&
            spGz >= bMinGz - 0.5 &&
            spGz <= bMaxGz + 0.5 &&
            this.isPointInGridPolygon(spGx, spGz, points)
          ) {
            this.previewSelectedExtraTiles.add(
              tileKey(Math.round(spGx), Math.round(spGz))
            );
            extraCount++;
          }
        }
      }
    }
    return this.previewSelectedKeys.size + extraCount;
  }

  /**
   * Mass-deconstructs selected buildings (100% refunded, undo-batched), chops standing trees,
   * and/or collects fallen ground items (never touching items on belts) within the given box.
   */
  public deconstructInBox(
    gxA: number,
    gzA: number,
    gxB: number,
    gzB: number,
    filtersOverride?: Partial<CapytorioDeconstructFilters>
  ): CapytorioDeconstructResult {
    this.previewSelectedKeys.clear();
    this.previewSelectedExtraTiles.clear();
    const f: CapytorioDeconstructFilters = {
      buildings: filtersOverride?.buildings ?? this.deconstructFilters.buildings,
      trees: filtersOverride?.trees ?? this.deconstructFilters.trees,
      groundItems: filtersOverride?.groundItems ?? this.deconstructFilters.groundItems,
    };

    const minGx = Math.min(Math.floor(gxA), Math.floor(gxB));
    const maxGx = Math.max(Math.floor(gxA), Math.floor(gxB));
    const minGz = Math.min(Math.floor(gzA), Math.floor(gzB));
    const maxGz = Math.max(Math.floor(gzA), Math.floor(gzB));

    let demolishedBuildings = 0;
    let choppedTrees = 0;
    let collectedGroundItems = 0;

    if (f.buildings) {
      const machines = this.selectMachinesInBox(minGx, minGz, maxGx, maxGz);
      if (machines.length > 0) {
        this.beginHistoryBatch(`Deconstruct ${machines.length} building${machines.length === 1 ? '' : 's'}`);
        for (let i = 0; i < machines.length; i++) {
          if (this.demolishAt(machines[i].gx, machines[i].gz)) {
            demolishedBuildings++;
          }
        }
        this.commitHistoryBatch();
      }
    }

    // Collect fallen ground items BEFORE chopping trees (or collect existing ground items in the box;
    // strictly only `spilledItems`, never `beltItems` carried on belts).
    if (f.groundItems && this.spilledItems.length > 0) {
      const minLx = (minGx - 0.5) * CAPYTORIO_TILE_SIZE;
      const maxLx = (maxGx + 0.5) * CAPYTORIO_TILE_SIZE;
      const minLz = (minGz - 0.5) * CAPYTORIO_TILE_SIZE;
      const maxLz = (maxGz + 0.5) * CAPYTORIO_TILE_SIZE;
      for (let i = this.spilledItems.length - 1; i >= 0; i--) {
        const sp = this.spilledItems[i];
        if (sp.lx >= minLx && sp.lx <= maxLx && sp.lz >= minLz && sp.lz <= maxLz) {
          this.addPocketItem(sp.item, 1);
          this.spilledItems.splice(i, 1);
          collectedGroundItems++;
        }
      }
      if (collectedGroundItems > 0) {
        this.spilledSpatialGridDirty = true;
        this.spilledSeparationDirty = true;
      }
    }

    if (f.trees) {
      const clampedMaxGx = Math.min(maxGx, minGx + 160);
      const clampedMaxGz = Math.min(maxGz, minGz + 160);
      for (let gz = minGz; gz <= clampedMaxGz; gz++) {
        for (let gx = minGx; gx <= clampedMaxGx; gx++) {
          if (this.hasTreeAt(gx, gz) && this.harvestTreeAt(gx, gz)) {
            choppedTrees++;
          } else if (this.hasCliffAt(gx, gz)) {
            this.markCliffForDeconstruction(gx, gz);
          }
        }
      }
    }

    return {
      demolishedBuildings,
      choppedTrees,
      collectedGroundItems,
      totalCount: demolishedBuildings + choppedTrees + collectedGroundItems,
    };
  }

  /**
   * Mass-deconstructs selected buildings, chops standing trees, and/or collects fallen ground items
   * (excluding items on belts) inside a freeform lasso polygon.
   */
  public deconstructInPolygon(
    points: ReadonlyArray<{ gx: number; gz: number }>,
    filtersOverride?: Partial<CapytorioDeconstructFilters>
  ): CapytorioDeconstructResult {
    this.previewSelectedKeys.clear();
    this.previewSelectedExtraTiles.clear();
    if (points.length < 3) {
      return { demolishedBuildings: 0, choppedTrees: 0, collectedGroundItems: 0, totalCount: 0 };
    }
    const f: CapytorioDeconstructFilters = {
      buildings: filtersOverride?.buildings ?? this.deconstructFilters.buildings,
      trees: filtersOverride?.trees ?? this.deconstructFilters.trees,
      groundItems: filtersOverride?.groundItems ?? this.deconstructFilters.groundItems,
    };

    let minGx = Infinity;
    let maxGx = -Infinity;
    let minGz = Infinity;
    let maxGz = -Infinity;
    for (let i = 0; i < points.length; i++) {
      const pt = points[i];
      if (pt.gx < minGx) minGx = pt.gx;
      if (pt.gx > maxGx) maxGx = pt.gx;
      if (pt.gz < minGz) minGz = pt.gz;
      if (pt.gz > maxGz) maxGz = pt.gz;
    }
    const bMinGx = Math.floor(minGx);
    const bMaxGx = Math.min(Math.ceil(maxGx), bMinGx + 160);
    const bMinGz = Math.floor(minGz);
    const bMaxGz = Math.min(Math.ceil(maxGz), bMinGz + 160);

    let demolishedBuildings = 0;
    let choppedTrees = 0;
    let collectedGroundItems = 0;

    if (f.buildings) {
      const machines = this.selectMachinesInPolygon(points);
      if (machines.length > 0) {
        this.beginHistoryBatch(`Deconstruct ${machines.length} building${machines.length === 1 ? '' : 's'}`);
        for (let i = 0; i < machines.length; i++) {
          if (this.demolishAt(machines[i].gx, machines[i].gz)) {
            demolishedBuildings++;
          }
        }
        this.commitHistoryBatch();
      }
    }

    if (f.groundItems && this.spilledItems.length > 0) {
      for (let i = this.spilledItems.length - 1; i >= 0; i--) {
        const sp = this.spilledItems[i];
        const spGx = sp.lx / CAPYTORIO_TILE_SIZE;
        const spGz = sp.lz / CAPYTORIO_TILE_SIZE;
        if (
          spGx >= bMinGx - 0.5 &&
          spGx <= bMaxGx + 0.5 &&
          spGz >= bMinGz - 0.5 &&
          spGz <= bMaxGz + 0.5 &&
          this.isPointInGridPolygon(spGx, spGz, points)
        ) {
          this.addPocketItem(sp.item, 1);
          this.spilledItems.splice(i, 1);
          collectedGroundItems++;
        }
      }
      if (collectedGroundItems > 0) {
        this.spilledSpatialGridDirty = true;
        this.spilledSeparationDirty = true;
      }
    }

    if (f.trees) {
      for (let gz = bMinGz; gz <= bMaxGz; gz++) {
        for (let gx = bMinGx; gx <= bMaxGx; gx++) {
          if (!this.isPointInGridPolygon(gx, gz, points)) continue;
          if (this.hasTreeAt(gx, gz)) {
            if (this.harvestTreeAt(gx, gz)) {
              choppedTrees++;
            }
          }
          if (this.hasCliffAt(gx, gz)) {
            this.markCliffForDeconstruction(gx, gz);
          }
        }
      }
    }

    return {
      demolishedBuildings,
      choppedTrees,
      collectedGroundItems,
      totalCount: demolishedBuildings + choppedTrees + collectedGroundItems,
    };
  }

  public deconstructAtTile(
    gx: number,
    gz: number,
    filtersOverride?: Partial<CapytorioDeconstructFilters>
  ): CapytorioDeconstructResult {
    return this.deconstructInBox(gx, gz, gx, gz, filtersOverride);
  }

  public captureBlueprint(
    machines: ReadonlyArray<CapytorioMachine>,
    mode: 'copy' | 'cut'
  ): { count: number; mode: 'copy' | 'cut' } {
    this.previewSelectedKeys.clear();
    if (machines.length === 0) {
      return { count: 0, mode };
    }
    let minGx = Infinity;
    let maxGx = -Infinity;
    let minGz = Infinity;
    let maxGz = -Infinity;
    for (let i = 0; i < machines.length; i++) {
      const m = machines[i];
      const fp = this.getMachineFootprint(m);
      if (m.gx < minGx) minGx = m.gx;
      if (m.gx + fp.width - 1 > maxGx) maxGx = m.gx + fp.width - 1;
      if (m.gz < minGz) minGz = m.gz;
      if (m.gz + fp.height - 1 > maxGz) maxGz = m.gz + fp.height - 1;
    }
    const anchorGx = Math.round((minGx + maxGx) * 0.5);
    const anchorGz = Math.round((minGz + maxGz) * 0.5);

    const entries: CapytorioBlueprintEntry[] = [];
    this.undoCutSnapshot.length = 0;

    for (let i = 0; i < machines.length; i++) {
      const m = machines[i];
      const toolId = m.variantItemId ?? CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[m.type];
      entries.push({
        dx: m.gx - anchorGx,
        dz: m.gz - anchorGz,
        toolId,
        baseType: m.type,
        dir: m.dir,
        turretDir8: m.turretDir8,
        flipped: m.flipped ? true : undefined,
        quality: m.quality && m.quality !== 'normal' ? m.quality : undefined,
        recipeId: m.recipeId,
        recipeQuality: m.recipeQuality,
        splitterInputPriority: m.splitterInputPriority,
        splitterOutputPriority: m.splitterOutputPriority,
        splitterFilterItem: m.splitterFilterItem,
        inserterFilterMode: m.inserterFilterMode,
        inserterFilters: m.inserterFilters ? [...m.inserterFilters] : undefined,
        inserterStackLimit: m.inserterStackLimit,
        inserterSpoilPriority: m.inserterSpoilPriority,
        pumpFilterFluidId: m.pumpFilterFluidId,
        chestSlotLimit: m.chestSlotLimit,
        manualDepositHold: m.manualDepositHold,
        ...(() => {
          if (!m.modules || m.modules.length === 0) return {};
          const baseMods: CapytorioItemId[] = [];
          const modQuals: Array<CapytorioQualityId | undefined> = [];
          let hasNonNormal = false;
          for (let mi = 0; mi < m.modules.length; mi++) {
            const decoded = decodeQualityItemKey(m.modules[mi], _qualityDecodeScratch);
            baseMods.push(decoded.itemId as CapytorioItemId);
            if (decoded.quality !== 'normal') {
              modQuals.push(decoded.quality);
              hasNonNormal = true;
            } else {
              modQuals.push(undefined);
            }
          }
          return {
            modules: baseMods,
            ...(hasNonNormal ? { moduleQualities: modQuals } : {}),
          };
        })(),
        constantConfig: m.constantConfig
          ? {
              enabled: m.constantConfig.enabled,
              signals: m.constantConfig.signals.map((s) => ({ ...s })),
            }
          : undefined,
        arithmeticConfig: m.arithmeticConfig ? { ...m.arithmeticConfig } : undefined,
        deciderConfig: m.deciderConfig
          ? {
              conditions: m.deciderConfig.conditions.map((c) => ({ ...c })),
              outputs: m.deciderConfig.outputs.map((o) => ({ ...o })),
            }
          : undefined,
        selectorConfig: m.selectorConfig ? { ...m.selectorConfig } : undefined,
        circuitBehavior: m.circuitBehavior
          ? {
              ...m.circuitBehavior,
              condition: m.circuitBehavior.condition ? { ...m.circuitBehavior.condition } : undefined,
            }
          : undefined,
        logisticConfig: m.logisticConfig
          ? {
              ...m.logisticConfig,
              requests: m.logisticConfig.requests
                ? m.logisticConfig.requests.map((r) => ({ ...r }))
                : undefined,
            }
          : undefined,
      });
      if (mode === 'cut') {
        this.undoCutSnapshot.push(this.snapshotMachineForUndo(m));
      }
    }

    const capturedWires: CapytorioBlueprintWireEntry[] = [];
    const entryIndexByMachineId = new Map<number, number>();
    for (let i = 0; i < machines.length; i++) {
      entryIndexByMachineId.set(machines[i].id, i);
    }
    const allWires = this.circuitNetwork.wires;
    for (let wi = 0; wi < allWires.length; wi++) {
      const w = allWires[wi];
      const fromIndex = entryIndexByMachineId.get(w.machineIdA);
      const toIndex = entryIndexByMachineId.get(w.machineIdB);
      if (fromIndex === undefined || toIndex === undefined) continue;
      const defaultConn = w.color === 'red' ? 1 : w.color === 'green' ? 2 : 5;
      capturedWires.push({
        fromIndex,
        fromConnector: w.connectorA ?? defaultConn,
        toIndex,
        toConnector: w.connectorB ?? defaultConn,
      });
    }

    if (mode === 'cut') {
      const cutCount = this.undoCutSnapshot.length;
      this.beginHistoryBatch(`Cut ${cutCount} building${cutCount === 1 ? '' : 's'}`);
      for (let i = 0; i < this.undoCutSnapshot.length; i++) {
        const snap = this.undoCutSnapshot[i];
        this.demolishAt(snap.gx, snap.gz);
      }
      this.commitHistoryBatch();
    }

    const savedBp = this.recordBlueprintToLibrary(entries, mode);
    if (capturedWires.length > 0) {
      savedBp.wires = capturedWires.map((w) => ({ ...w }));
    }
    this.clipboard = {
      mode,
      entries,
      wires: capturedWires.length > 0 ? capturedWires : undefined,
      canUndoCut: mode === 'cut' && this.undoCutSnapshot.length > 0,
      blueprintId: savedBp.id,
      label: savedBp.label,
    };
    this.clipboardToolState = 'paste';
    this.clearHeldToolForClipboard();
    this.pasteAnchor = null;
    return { count: entries.length, mode };
  }

  public moveMachineAt(
    gx: number,
    gz: number
  ): { ok: boolean; label?: string; anchorGx?: number; anchorGz?: number; reason?: string } {
    const m = this.getMachineAt(gx, gz);
    if (!m) {
      return { ok: false, reason: 'No movable building on this tile' };
    }
    const fp = this.getMachineFootprint(m);
    const anchorGx = Math.round((m.gx + m.gx + fp.width - 1) * 0.5);
    const anchorGz = Math.round((m.gz + m.gz + fp.height - 1) * 0.5);
    const res = this.captureBlueprint([m], 'cut');
    if (res.count === 0) {
      return { ok: false, reason: 'Could not capture building to move' };
    }
    this.setBlueprintAnchor(anchorGx, anchorGz);
    this.clearInspection();
    return {
      ok: true,
      label: this.clipboard?.label,
      anchorGx,
      anchorGz,
    };
  }

  public rotateBlueprint90(ccw: boolean = false): boolean {
    if (!this.clipboard || this.clipboard.entries.length === 0) return false;
    return rotateBlueprintEntries90(this.clipboard.entries, ccw);
  }

  public flipBlueprintHorizontal(): boolean {
    if (!this.clipboard || this.clipboard.entries.length === 0) return false;
    return flipBlueprintEntriesHorizontal(this.clipboard.entries);
  }

  public flipBlueprintVertical(): boolean {
    if (!this.clipboard || this.clipboard.entries.length === 0) return false;
    return flipBlueprintEntriesVertical(this.clipboard.entries);
  }

  public evaluateBlueprintPlacementAt(
    originGx: number,
    originGz: number
  ): CapytorioBlueprintPlacementCheck[] {
    return evaluateBlueprintPlacementAtInHost(this.blueprintHost, originGx, originGz);
  }

  public pasteBlueprintAtAnchor(): {
    placedCount: number;
    skippedCount: number;
    updatedRecipesCount: number;
    anchorGx: number;
    anchorGz: number;
  } {
    const anchorGx = this.pasteAnchor ? this.pasteAnchor.gx : this.hoveredGx;
    const anchorGz = this.pasteAnchor ? this.pasteAnchor.gz : this.hoveredGz;
    const res = this.pasteBlueprintAt(anchorGx, anchorGz);
    return { ...res, anchorGx, anchorGz };
  }

  public pasteBlueprintAt(
    originGx: number,
    originGz: number
  ): { placedCount: number; skippedCount: number; updatedRecipesCount: number } {
    return pasteBlueprintAtInHost(this.blueprintHost, originGx, originGz);
  }

  public getActiveBlueprintStride(): { width: number; height: number } | null {
    if (!this.clipboard) return null;
    const bounds = computeBlueprintBoundsPure(
      this.clipboard.entries,
      this.clipboard.rails,
      this.clipboard.tiles
    );
    if (bounds.width <= 0 && bounds.height <= 0) return null;
    return {
      width: Math.max(1, bounds.width),
      height: Math.max(1, bounds.height),
    };
  }

  public undoCut(): { restoredCount: number } {
    if (this.undoCutSnapshot.length === 0) return { restoredCount: 0 };
    let restoredCount = 0;
    this.isReplayingHistory = true;
    try {
      for (let i = 0; i < this.undoCutSnapshot.length; i++) {
        const item = this.undoCutSnapshot[i];
        if (this.machines.has(tileKey(item.gx, item.gz))) continue;
        if (this.restoreMachineSnapshotFromPocket(item)) {
          restoredCount++;
        }
      }
    } finally {
      this.isReplayingHistory = false;
    }
    // Pop matching Cut history entry from undoStack if it's on top so Undo doesn't double-apply
    if (
      this.undoStack.length > 0 &&
      this.undoStack[this.undoStack.length - 1].label.startsWith('Cut ')
    ) {
      this.undoStack.pop();
    }
    this.undoCutSnapshot.length = 0;
    this.clipboard = null;
    this.clipboardToolState = 'off';
    this.pasteAnchor = null;
    this.previewSelectedKeys.clear();
    return { restoredCount };
  }

  /**
   * Factorio `[Q]` Smart Pipette: samples the hovered machine's type & assembler recipe,
   * or clears the active build tool back to Inspect/Hand-Mine if the tile is empty.
   */
  public pipetteAt(gx: number, gz: number): {
    tool: string;
    picked: boolean;
    copiedRecipeId?: CapytorioRecipeId;
  } {
    const existing = this.getMachineAt(gx, gz);
    if (existing) {
      const toolId = existing.variantItemId ?? CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[existing.type];
      this.clipboardToolState = 'off';
      this.previewSelectedKeys.clear();
      this.previewSelectedExtraTiles.clear();
      this.selectedTool = toolId;
      this.selectedDir = existing.dir;
      if (toolId === 'flamethrower_turret') {
        this.selectedTurretDir8 =
          typeof existing.turretDir8 === 'number'
            ? (existing.turretDir8 & 7) as CapytorioDir8
            : (((existing.dir & 3) * 2) as CapytorioDir8);
      }
      this.selectedFlipped = canCapytorioToolFlip(toolId) ? Boolean(existing.flipped) : false;
      this.clearInspection();
      if (existing.type === 'assembler' && existing.recipeId) {
        this.selectedRecipeId = existing.recipeId;
      }
      this.recordRecentTool(toolId);
      return {
        tool: toolId,
        picked: true,
        copiedRecipeId: existing.recipeId,
      };
    }
    if (
      this.railNetwork &&
      (this.railNetwork.getSegmentAt(gx, gz, false) !== null ||
        this.railNetwork.getSegmentAt(gx, gz, true) !== null ||
        this.railNetwork.hasGhostRailAt(gx, gz))
    ) {
      this.clipboardToolState = 'off';
      this.previewSelectedKeys.clear();
      this.previewSelectedExtraTiles.clear();
      this.selectedTool = 'rail';
      this.clearInspection();
      this.recordRecentTool('rail');
      return { tool: 'rail', picked: true };
    }
    const resourceTile = this.getResourceAt(gx, gz);
    if (resourceTile) {
      let pickedTool: CapytorioItemId;
      if (isFluidResourcePatch(resourceTile.resource)) {
        pickedTool = 'pumpjack';
      } else if (resourceTile.resource === 'tungsten_ore') {
        pickedTool = 'big_mining_drill';
      } else if (resourceTile.resource === 'uranium_ore') {
        const hasBigDrill =
          this.getPocketItemCount('big_mining_drill') > 0 ||
          this.isRecipeUnlocked('big_mining_drill');
        pickedTool = hasBigDrill ? 'big_mining_drill' : 'electric_mining_drill';
      } else {
        if (this.getPocketItemCount('big_mining_drill') > 0) {
          pickedTool = 'big_mining_drill';
        } else if (
          this.getPocketItemCount('electric_mining_drill') > 0 ||
          this.isRecipeUnlocked('electric_mining_drill')
        ) {
          pickedTool = 'electric_mining_drill';
        } else {
          pickedTool = 'burner_mining_drill';
        }
      }
      this.clipboardToolState = 'off';
      this.previewSelectedKeys.clear();
      this.previewSelectedExtraTiles.clear();
      this.selectedTool = pickedTool;
      this.selectedFlipped = false;
      this.clearInspection();
      this.recordRecentTool(pickedTool);
      return { tool: pickedTool, picked: true };
    }
    if (this.clipboardToolState !== 'off') {
      this.clearClipboard();
    }
    this.selectedTool = 'mine';
    this.activeRailPlannerPreview = null;
    return { tool: 'mine', picked: false };
  }

  /**
   * Manually loads solid or chemical fuel from pocket into any Burner machine
   * (`boiler`, `stone_furnace`, `steel_furnace`, `burner_mining_drill`, `burner_inserter`)
   * or legacy fuel-burning generator, igniting immediately if idle.
   */
  public insertPocketFuelToGenerator(gx: number, gz: number, maxAmount: number = 5): number {
    const m = this.getMachineAt(gx, gz);
    if (!m) return 0;

    if (m.variantItemId === 'nuclear_reactor') {
      const curBuf = m.inputBuffer.uranium_fuel_cell ?? 0;
      const room = getCapytorioFuelInventoryRemainingCapacity(m, m.inputBuffer, 'uranium_fuel_cell');
      if (room <= 0) return 0;
      const avail = this.getPocketItemCount('uranium_fuel_cell');
      const take = this.freeBuildMode
        ? Math.min(maxAmount, room)
        : Math.min(maxAmount, room, avail);
      if (take <= 0) return 0;
      if (avail >= take) {
        this.consumePocketItem('uranium_fuel_cell', take);
      } else if (avail > 0) {
        this.consumePocketItem('uranium_fuel_cell', avail);
      }
      m.inputBuffer.uranium_fuel_cell = curBuf + take;
      this.wakeMachineAndNeighbors(m);
      this.heatNetwork.markDirty();
      this.recomputePowerMetrics();
      if (this.inspectedTile?.gx === m.gx && this.inspectedTile?.gz === m.gz) {
        this.inspectTileAt(m.gx, m.gz);
      }
      return take;
    }

    const isBurner = Boolean(isCapytorioBurnerMachine(m));
    if (!isBurner && !isCapytorioFuelGenerator(m)) return 0;

    let loaded = 0;
    for (let f = 0; f < CAPYTORIO_FUEL_PRIORITY_ORDER.length && loaded < maxAmount; f++) {
      const fuelId = CAPYTORIO_FUEL_PRIORITY_ORDER[f];
      if (!isCapytorioMachineFuelBufferItem(m, fuelId)) continue;
      const room = getCapytorioFuelInventoryRemainingCapacity(m, m.inputBuffer, fuelId);
      if (room <= 0) continue;
      const curBuf = m.inputBuffer[fuelId] ?? 0;
      const avail = this.getPocketItemCount(fuelId);
      const take = Math.min(maxAmount - loaded, room, avail);
      if (take > 0 && this.consumePocketItem(fuelId, take)) {
        m.inputBuffer[fuelId] = curBuf + take;
        loaded += take;
      }
    }

    if (loaded === 0 && this.freeBuildMode && isCapytorioMachineFuelBufferItem(m, 'coal')) {
      const room = getCapytorioFuelInventoryRemainingCapacity(m, m.inputBuffer, 'coal');
      const freeTake = Math.min(maxAmount, room);
      if (freeTake > 0) {
        m.inputBuffer.coal = (m.inputBuffer.coal ?? 0) + freeTake;
        loaded += freeTake;
      }
    }

    if (m.fuelTimer <= 0) {
      for (let f = 0; f < CAPYTORIO_FUEL_PRIORITY_ORDER.length; f++) {
        const fuelId = CAPYTORIO_FUEL_PRIORITY_ORDER[f];
        if (!isCapytorioMachineFuelBufferItem(m, fuelId)) continue;
        const cur = m.inputBuffer[fuelId] ?? 0;
        if (cur > 0) {
          if (cur <= 1) delete m.inputBuffer[fuelId];
          else m.inputBuffer[fuelId] = cur - 1;
          m.fuelTimer = isBurner
            ? getCapytorioBurnerFuelDurationSec(fuelId, m)
            : getCapytorioLegacyGeneratorFuelDurationSec(fuelId);
          break;
        }
      }
    }
    if (loaded > 0) {
      this.wakeMachineAndNeighbors(m);
      this.recomputePowerMetrics();
      this.score += loaded * 2;
      if (this.inspectedTile?.gx === m.gx && this.inspectedTile?.gz === m.gz) {
        this.inspectTileAt(m.gx, m.gz);
      }
    }
    return loaded;
  }

  /**
   * Moves `itemId` from player pocket inventory into a storage chest (`outputBuffer`),
   * respecting per-item stack sizes and any red-bar `chestSlotLimit`.
   * When Free Build Mode is enabled, grants missing stock automatically so chests can be stocked freely.
   */
  public depositPocketItemToChest(
    gx: number,
    gz: number,
    itemId: CapytorioItemId,
    maxAmount?: number
  ): number {
    if (!itemId || isCapytorioFluidId(itemId)) return 0;
    if (typeof maxAmount === 'number' && (Number.isNaN(maxAmount) || maxAmount <= 0)) return 0;
    const m = this.getMachineAt(gx, gz);
    if (!m) return 0;

    if (isCapytorioAmmoTurretVariant(m.variantItemId)) {
      if (!isCapytorioAmmoItemForTurret(m.variantItemId, itemId)) return 0;
      const room = getCapytorioTurretManualAmmoRemainingCapacity(
        m.variantItemId,
        m.inputBuffer,
        itemId
      );
      if (room <= 0) return 0;
      const stackSize = getCapytorioTurretAmmoSlotStackLimit(m.variantItemId, itemId);
      const requested =
        typeof maxAmount === 'number' && Number.isFinite(maxAmount)
          ? Math.floor(maxAmount)
          : stackSize;
      if (requested <= 0) return 0;
      const pocketHave = this.getPocketItemCount(itemId);
      const move = this.freeBuildMode
        ? Math.min(requested, room)
        : Math.min(requested, pocketHave, room);
      if (move <= 0) return 0;

      if (pocketHave >= move) {
        if (!this.consumePocketItem(itemId, move)) return 0;
      } else if (this.freeBuildMode) {
        if (pocketHave > 0) {
          this.consumePocketItem(itemId, pocketHave);
        }
      } else {
        return 0;
      }

      m.inputBuffer[itemId] = (m.inputBuffer[itemId] ?? 0) + move;
      this.wakeMachineAndNeighbors(m);
      if (this.inspectedTile?.gx === m.gx && this.inspectedTile?.gz === m.gz) {
        this.inspectTileAt(m.gx, m.gz);
      }
      return move;
    }

    if (m.variantItemId === 'beeport') {
      const room = getCapytorioBeeportRemainingCapacityForItem(m.inputBuffer, m.outputBuffer, itemId);
      if (room <= 0) return 0;
      const stackSize = getCapytorioItemStackSize(itemId);
      const requested =
        typeof maxAmount === 'number' && Number.isFinite(maxAmount)
          ? Math.floor(maxAmount)
          : stackSize;
      if (requested <= 0) return 0;
      const pocketHave = this.getPocketItemCount(itemId);
      const move = this.freeBuildMode
        ? Math.min(requested, room)
        : Math.min(requested, pocketHave, room);
      if (move <= 0) return 0;

      if (pocketHave >= move) {
        if (!this.consumePocketItem(itemId, move)) return 0;
      } else if (this.freeBuildMode) {
        if (pocketHave > 0) {
          this.consumePocketItem(itemId, pocketHave);
        }
      } else {
        return 0;
      }

      m.outputBuffer[itemId] = (m.outputBuffer[itemId] ?? 0) + move;
      m.manualDepositHold = true;
      this.wakeMachineAndNeighbors(m);
      if (this.inspectedTile?.gx === m.gx && this.inspectedTile?.gz === m.gz) {
        this.inspectTileAt(m.gx, m.gz);
      }
      return move;
    }

    if (m.variantItemId === 'agricultural_tower') {
      if (!isCapytorioAgTowerSeedItem(itemId)) return 0;
      const room = getCapytorioAgTowerInputRemainingCapacity(m.inputBuffer, itemId);
      if (room <= 0) return 0;
      const stackSize = getCapytorioItemStackSize(itemId);
      const requested =
        typeof maxAmount === 'number' && Number.isFinite(maxAmount)
          ? Math.floor(maxAmount)
          : stackSize;
      if (requested <= 0) return 0;
      const pocketHave = this.getPocketItemCount(itemId);
      const move = this.freeBuildMode
        ? Math.min(requested, room)
        : Math.min(requested, pocketHave, room);
      if (move <= 0) return 0;

      if (pocketHave >= move) {
        if (!this.consumePocketItem(itemId, move)) return 0;
      } else if (this.freeBuildMode) {
        if (pocketHave > 0) {
          this.consumePocketItem(itemId, pocketHave);
        }
      } else {
        return 0;
      }

      m.inputBuffer[itemId] = (m.inputBuffer[itemId] ?? 0) + move;
      this.wakeMachineAndNeighbors(m);
      if (this.inspectedTile?.gx === m.gx && this.inspectedTile?.gz === m.gz) {
        this.inspectTileAt(m.gx, m.gz);
      }
      return move;
    }

    if (isCapytorioResearchLab(m)) {
      const room = getCapytorioLabSciencePackRemainingCapacity(m.inputBuffer, itemId);
      if (room <= 0) return 0;
      const stackSize = getCapytorioItemStackSize(itemId);
      const requested =
        typeof maxAmount === 'number' && Number.isFinite(maxAmount)
          ? Math.floor(maxAmount)
          : stackSize;
      if (requested <= 0) return 0;
      const pocketHave = this.getPocketItemCount(itemId);
      const move = this.freeBuildMode
        ? Math.min(requested, room)
        : Math.min(requested, pocketHave, room);
      if (move <= 0) return 0;

      if (pocketHave >= move) {
        if (!this.consumePocketItem(itemId, move)) return 0;
      } else if (this.freeBuildMode) {
        if (pocketHave > 0) {
          this.consumePocketItem(itemId, pocketHave);
        }
      } else {
        return 0;
      }

      m.inputBuffer[itemId] = (m.inputBuffer[itemId] ?? 0) + move;
      this.wakeMachineAndNeighbors(m);
      if (this.inspectedTile?.gx === m.gx && this.inspectedTile?.gz === m.gz) {
        this.inspectTileAt(m.gx, m.gz);
      }
      return move;
    }

    if (!isCapytorioStorageChest(m)) return 0;

    const totalSlots = getCapytorioChestSlotCount(m.variantItemId);
    const room = getCapytorioChestRemainingCapacityForItem(
      m.outputBuffer,
      itemId,
      m.chestSlotLimit,
      totalSlots
    );
    if (room <= 0) return 0;

    const stackSize = getCapytorioItemStackSize(itemId);
    const requested =
      typeof maxAmount === 'number' && Number.isFinite(maxAmount)
        ? Math.floor(maxAmount)
        : stackSize;
    if (requested <= 0) return 0;
    const pocketHave = this.getPocketItemCount(itemId);
    const move = this.freeBuildMode
      ? Math.min(requested, room)
      : Math.min(requested, pocketHave, room);
    if (move <= 0) return 0;

    if (pocketHave >= move) {
      if (!this.consumePocketItem(itemId, move)) return 0;
    } else if (this.freeBuildMode) {
      if (pocketHave > 0) {
        this.consumePocketItem(itemId, pocketHave);
      }
    } else {
      return 0;
    }

    m.outputBuffer[itemId] = (m.outputBuffer[itemId] ?? 0) + move;
    m.manualDepositHold = true;
    this.wakeMachineAndNeighbors(m);
    if (this.inspectedTile?.gx === m.gx && this.inspectedTile?.gz === m.gz) {
      this.inspectTileAt(m.gx, m.gz);
    }
    return move;
  }

  /**
   * Withdraws `itemId` from a storage chest (`outputBuffer`), Beeport (`outputBuffer`/`inputBuffer`),
   * Agricultural tower (`outputBuffer`/`inputBuffer`), Lab/Biolab (`inputBuffer`), or Ammo turret slot (`inputBuffer`)
   * back into player pocket inventory.
   */
  public withdrawChestItemToPocket(
    gx: number,
    gz: number,
    itemId: CapytorioItemId,
    maxAmount?: number
  ): number {
    if (!itemId || isCapytorioFluidId(itemId)) return 0;
    if (typeof maxAmount === 'number' && Number.isFinite(maxAmount) && maxAmount <= 0) return 0;
    const m = this.getMachineAt(gx, gz);
    if (!m) return 0;

    if (isCapytorioAmmoTurretVariant(m.variantItemId)) {
      if (!isCapytorioAmmoItemForTurret(m.variantItemId, itemId)) return 0;
      const stored = Math.max(0, Math.floor(m.inputBuffer[itemId] ?? 0));
      if (stored <= 0) return 0;
      const stackSize = getCapytorioTurretAmmoSlotStackLimit(m.variantItemId, itemId);
      const requested =
        typeof maxAmount === 'number' && Number.isFinite(maxAmount)
          ? Math.floor(maxAmount)
          : stackSize;
      if (requested <= 0) return 0;
      const take = Math.min(stored, requested);
      if (take <= 0) return 0;
      const remaining = stored - take;
      if (remaining <= 0) {
        delete m.inputBuffer[itemId];
      } else {
        m.inputBuffer[itemId] = remaining;
      }
      this.addPocketItem(itemId, take);
      this.wakeMachineAndNeighbors(m);
      if (this.inspectedTile?.gx === m.gx && this.inspectedTile?.gz === m.gz) {
        this.inspectTileAt(m.gx, m.gz);
      }
      return take;
    }

    if (m.variantItemId === 'beeport' || m.variantItemId === 'agricultural_tower') {
      const storedOut = Math.max(0, Math.floor(m.outputBuffer[itemId] ?? 0));
      const storedIn = Math.max(0, Math.floor(m.inputBuffer[itemId] ?? 0));
      const storedTotal = storedOut + storedIn;
      if (storedTotal <= 0) return 0;
      const stackSize = getCapytorioItemStackSize(itemId);
      const requested =
        typeof maxAmount === 'number' && Number.isFinite(maxAmount)
          ? Math.floor(maxAmount)
          : stackSize;
      if (requested <= 0) return 0;
      const take = Math.min(storedTotal, requested);
      if (take <= 0) return 0;
      const takeFromOut = Math.min(storedOut, take);
      const takeFromIn = take - takeFromOut;
      if (takeFromOut > 0) {
        const remOut = storedOut - takeFromOut;
        if (remOut <= 0) delete m.outputBuffer[itemId];
        else m.outputBuffer[itemId] = remOut;
      }
      if (takeFromIn > 0) {
        const remIn = storedIn - takeFromIn;
        if (remIn <= 0) delete m.inputBuffer[itemId];
        else m.inputBuffer[itemId] = remIn;
      }
      this.addPocketItem(itemId, take);
      this.wakeMachineAndNeighbors(m);
      if (this.inspectedTile?.gx === m.gx && this.inspectedTile?.gz === m.gz) {
        this.inspectTileAt(m.gx, m.gz);
      }
      return take;
    }

    if (isCapytorioResearchLab(m)) {
      const stored = Math.max(0, Math.floor(m.inputBuffer[itemId] ?? 0));
      if (stored <= 0) return 0;
      const stackSize = getCapytorioItemStackSize(itemId);
      const requested =
        typeof maxAmount === 'number' && Number.isFinite(maxAmount)
          ? Math.floor(maxAmount)
          : stackSize;
      if (requested <= 0) return 0;
      const take = Math.min(stored, requested);
      if (take <= 0) return 0;
      const remaining = stored - take;
      if (remaining <= 0) delete m.inputBuffer[itemId];
      else m.inputBuffer[itemId] = remaining;
      this.addPocketItem(itemId, take);
      this.wakeMachineAndNeighbors(m);
      if (this.inspectedTile?.gx === m.gx && this.inspectedTile?.gz === m.gz) {
        this.inspectTileAt(m.gx, m.gz);
      }
      return take;
    }

    if (!isCapytorioStorageChest(m)) return 0;

    const stored = Math.max(0, Math.floor(m.outputBuffer[itemId] ?? 0));
    if (stored <= 0) return 0;

    const stackSize = getCapytorioItemStackSize(itemId);
    const requested =
      typeof maxAmount === 'number' && Number.isFinite(maxAmount)
        ? Math.floor(maxAmount)
        : stackSize;
    if (requested <= 0) return 0;
    const take = Math.min(stored, requested);
    if (take <= 0) return 0;

    const remaining = stored - take;
    if (remaining <= 0) {
      delete m.outputBuffer[itemId];
    } else {
      m.outputBuffer[itemId] = remaining;
    }
    this.addPocketItem(itemId, take);
    this.wakeMachineAndNeighbors(m);
    if (this.inspectedTile?.gx === m.gx && this.inspectedTile?.gz === m.gz) {
      this.inspectTileAt(m.gx, m.gz);
    }
    return take;
  }

  public insertPocketFuelToBurner(gx: number, gz: number, maxAmount: number = 5): number {
    return this.insertPocketFuelToGenerator(gx, gz, maxAmount);
  }

  /**
   * Zero-friction manual input loading (Ctrl-Click style): feeds matching ingredients,
   * turret ammo, seeds, or fuel from pocket into Furnace, Assembler, Boiler, Generator, Burner Drill/Inserter, Turret, Agricultural tower, or Lab.
   */
  public insertPocketInputsForMachine(
    gx: number,
    gz: number,
    batches: number = 4,
    preferredItemId?: CapytorioItemId
  ): number {
    const m = this.getMachineAt(gx, gz);
    if (!m) return 0;

    if (isCapytorioAmmoTurretVariant(m.variantItemId)) {
      const tryAmmo = (ammoId: CapytorioItemId): number => {
        const room = getCapytorioTurretManualAmmoRemainingCapacity(
          m.variantItemId,
          m.inputBuffer,
          ammoId
        );
        const have = this.getPocketItemCount(ammoId);
        const take = Math.min(have, Math.max(1, Math.floor(batches)), room);
        if (take > 0 && this.consumePocketItem(ammoId, take)) {
          m.inputBuffer[ammoId] = (m.inputBuffer[ammoId] ?? 0) + take;
          this.wakeMachineAndNeighbors(m);
          if (this.inspectedTile?.gx === m.gx && this.inspectedTile?.gz === m.gz) {
            this.inspectTileAt(m.gx, m.gz);
          }
          return take;
        }
        return 0;
      };
      if (preferredItemId && isCapytorioAmmoItemForTurret(m.variantItemId, preferredItemId)) {
        const loaded = tryAmmo(preferredItemId);
        if (loaded > 0) return loaded;
      }
      const allowedAmmo = getCapytorioTurretAllowedAmmoIds(m.variantItemId);
      for (let i = 0; i < allowedAmmo.length; i++) {
        const loaded = tryAmmo(allowedAmmo[i]);
        if (loaded > 0) return loaded;
      }
      return 0;
    }

    if (m.variantItemId === 'agricultural_tower') {
      const trySeed = (seedId: CapytorioItemId): number => {
        const room = getCapytorioAgTowerInputRemainingCapacity(m.inputBuffer, seedId);
        const have = this.getPocketItemCount(seedId);
        const take = Math.min(have, Math.max(1, Math.floor(batches)), room);
        if (take > 0 && this.consumePocketItem(seedId, take)) {
          m.inputBuffer[seedId] = (m.inputBuffer[seedId] ?? 0) + take;
          this.wakeMachineAndNeighbors(m);
          if (this.inspectedTile?.gx === m.gx && this.inspectedTile?.gz === m.gz) {
            this.inspectTileAt(m.gx, m.gz);
          }
          return take;
        }
        return 0;
      };
      if (preferredItemId && isCapytorioAgTowerSeedItem(preferredItemId)) {
        const loaded = trySeed(preferredItemId);
        if (loaded > 0) return loaded;
      }
      for (let i = 0; i < CAPYTORIO_AG_TOWER_SEED_IDS.length; i++) {
        const loaded = trySeed(CAPYTORIO_AG_TOWER_SEED_IDS[i]);
        if (loaded > 0) return loaded;
      }
      return 0;
    }

    if (
      isCapytorioFuelGenerator(m) ||
      (isCapytorioBurnerMachine(m) && m.type !== 'furnace') ||
      (isCapytorioBurnerMachine(m) && preferredItemId && isCapytorioChemicalFuelItem(preferredItemId))
    ) {
      return this.insertPocketFuelToGenerator(m.gx, m.gz, batches);
    }

    let transferred = 0;
    if (m.type === 'furnace') {
      if (m.variantItemId === 'recycler') {
        if (
          preferredItemId &&
          !isCapytorioFluidId(decodeQualityItemKey(preferredItemId, _decodeKeyScratch).itemId)
        ) {
          const qty = this.getPocketItemCount(preferredItemId);
          const cur = m.inputBuffer[preferredItemId] ?? 0;
          const cap = this.getMachineManualInputSlotCap(m, preferredItemId);
          const take = Math.min(qty, batches, Math.max(0, cap - cur));
          if (take > 0 && this.consumePocketItem(preferredItemId, take)) {
            m.inputBuffer[preferredItemId] = cur + take;
            this.wakeMachineAndNeighbors(m);
            return take;
          }
        }
        return 0;
      }
      if (preferredItemId) {
        const qty = this.getPocketItemCount(preferredItemId);
        const spec = getCapytorioSmeltSpec(preferredItemId);
        if (qty > 0 && spec && this.isRecipeUnlocked(spec.recipeId)) {
          const cur = m.inputBuffer[preferredItemId] ?? 0;
          const cap = this.getMachineManualInputSlotCap(m, preferredItemId);
          const take = Math.min(qty, batches * spec.inputCount, Math.max(0, cap - cur));
          if (take > 0 && this.consumePocketItem(preferredItemId, take)) {
            m.inputBuffer[preferredItemId] = cur + take;
            this.wakeMachineAndNeighbors(m);
            return take;
          }
        }
      }
      for (const [itemId, qty] of Object.entries(this.pocketItems) as Array<[CapytorioItemId, number]>) {
        if (!qty || qty <= 0) continue;
        const spec = getCapytorioSmeltSpec(itemId);
        if (!spec || !this.isRecipeUnlocked(spec.recipeId)) continue;
        const cur = m.inputBuffer[itemId] ?? 0;
        const cap = this.getMachineManualInputSlotCap(m, itemId);
        const take = Math.min(qty, batches * spec.inputCount, Math.max(0, cap - cur));
        if (take > 0 && this.consumePocketItem(itemId, take)) {
          m.inputBuffer[itemId] = cur + take;
          transferred += take;
          break;
        }
      }
      if (transferred > 0) this.wakeMachineAndNeighbors(m);
      return transferred;
    }

    if (m.type === 'assembler') {
      const rec = RECIPE_BY_ID.get(m.recipeId ?? getDefaultAssemblerRecipeId());
      if (!rec) return 0;
      for (let i = 0; i < rec.ingredients.length; i++) {
        const ing = rec.ingredients[i];
        const cur = m.inputBuffer[ing.item] ?? 0;
        const cap = this.getMachineManualInputSlotCap(m, ing.item);
        const take = Math.min(
          this.getPocketItemCount(ing.item),
          batches * ing.count,
          Math.max(0, cap - cur)
        );
        if (take > 0 && this.consumePocketItem(ing.item, take)) {
          m.inputBuffer[ing.item] = cur + take;
          transferred += take;
        }
      }
      if (transferred > 0) this.wakeMachineAndNeighbors(m);
      return transferred;
    }

    if (isCapytorioResearchLab(m)) {
      const activeTech = this.activeTechId ? TECH_BY_ID.get(this.activeTechId) : null;
      const targetScienceIds: CapytorioItemId[] = activeTech
        ? (Object.keys(activeTech.cost) as CapytorioItemId[])
        : (Object.keys(this.pocketItems).filter(
            (id) => getCapytorioItemMeta(id).category === 'science'
          ) as CapytorioItemId[]);
      for (let i = 0; i < targetScienceIds.length; i++) {
        const sciId = targetScienceIds[i];
        const room = getCapytorioLabSciencePackRemainingCapacity(m.inputBuffer, sciId);
        const take = Math.min(this.getPocketItemCount(sciId), batches, room);
        if (take > 0 && this.consumePocketItem(sciId, take)) {
          m.inputBuffer[sciId] = (m.inputBuffer[sciId] ?? 0) + take;
          transferred += take;
        }
      }
      if (transferred > 0) this.wakeMachineAndNeighbors(m);
      return transferred;
    }

    return 0;
  }

  public getLandingPadStoredCount(): number {
    let total = 0;
    for (const k in this.landingPadStorage) {
      const qty = this.landingPadStorage[k as CapytorioItemId] ?? 0;
      if (qty > 0) total += qty;
    }
    return total;
  }

  public getLandingPadItemCount(item: CapytorioItemId): number {
    return this.landingPadStorage[item] ?? 0;
  }

  public canLandingPadAcceptItem(): boolean {
    return this.getLandingPadStoredCount() < CAPYTORIO_LANDING_PAD_STORAGE_CAPACITY;
  }

  public tryAcceptItemIntoLandingPad(item: CapytorioItemId, count: number = 1): boolean {
    if (count <= 0) return false;
    const stored = this.getLandingPadStoredCount();
    if (stored + count > CAPYTORIO_LANDING_PAD_STORAGE_CAPACITY) return false;
    this.landingPadStorage[item] = (this.landingPadStorage[item] ?? 0) + count;
    return true;
  }

  public takeLandingPadItemsToPocket(itemId?: CapytorioItemId): number {
    let taken = 0;
    if (itemId) {
      const qty = this.landingPadStorage[itemId] ?? 0;
      if (qty > 0) {
        this.addPocketItem(itemId, qty);
        delete this.landingPadStorage[itemId];
        taken = qty;
      }
    } else {
      for (const [k, v] of Object.entries(this.landingPadStorage) as Array<
        [CapytorioItemId, number]
      >) {
        if (v > 0) {
          this.addPocketItem(k, v);
          taken += v;
          delete this.landingPadStorage[k];
        }
      }
    }
    if (
      taken > 0 &&
      this.inspectedTile?.gx === CAPYTORIO_LANDING_PAD_GX &&
      this.inspectedTile?.gz === CAPYTORIO_LANDING_PAD_GZ
    ) {
      this.inspectTileAt(CAPYTORIO_LANDING_PAD_GX, CAPYTORIO_LANDING_PAD_GZ);
    }
    return taken;
  }

  public depositPocketItemsToLandingPad(itemId?: CapytorioItemId): number {
    let deposited = 0;
    let remainingSpace = Math.max(
      0,
      CAPYTORIO_LANDING_PAD_STORAGE_CAPACITY - this.getLandingPadStoredCount()
    );
    if (remainingSpace <= 0) return 0;
    if (itemId) {
      const have = this.getPocketItemCount(itemId);
      const move = Math.min(have, remainingSpace);
      if (move > 0 && this.consumePocketItem(itemId, move)) {
        this.landingPadStorage[itemId] = (this.landingPadStorage[itemId] ?? 0) + move;
        deposited = move;
      }
    } else {
      for (const [k, v] of Object.entries(this.pocketItems) as Array<[CapytorioItemId, number]>) {
        if (remainingSpace <= 0) break;
        if (v > 0) {
          const move = Math.min(v, remainingSpace);
          if (move > 0 && this.consumePocketItem(k, move)) {
            this.landingPadStorage[k] = (this.landingPadStorage[k] ?? 0) + move;
            deposited += move;
            remainingSpace -= move;
          }
        }
      }
    }
    if (
      deposited > 0 &&
      this.inspectedTile?.gx === CAPYTORIO_LANDING_PAD_GX &&
      this.inspectedTile?.gz === CAPYTORIO_LANDING_PAD_GZ
    ) {
      this.inspectTileAt(CAPYTORIO_LANDING_PAD_GX, CAPYTORIO_LANDING_PAD_GZ);
    }
    return deposited;
  }

  /**
   * Collects stored items from a Sausage Dog Kennel chest at `(gx, gz)` into the player's pocket.
   * When `itemId` is omitted, takes all items stored in the kennel chest.
   */
  public takeKennelItemsToPocket(
    gx: number,
    gz: number,
    itemId?: CapytorioItemId,
    maxAmount?: number
  ): number {
    const ds = this.sausageDogSystem;
    if (!ds) return 0;
    const kennel = ds.getKennelAt(gx, gz);
    if (!kennel) return 0;
    const withdrawn = ds.withdrawItemFromKennel
      ? ds.withdrawItemFromKennel(kennel.id, itemId, maxAmount)
      : (() => {
          const out: Array<{ item: CapytorioItemId; count: number }> = [];
          if (!kennel.storage) return out;
          if (itemId) {
            const qty = Math.max(0, Math.floor(kennel.storage[itemId] ?? 0));
            const take = maxAmount ? Math.min(qty, Math.max(1, Math.floor(maxAmount))) : qty;
            if (take > 0) {
              if (qty - take <= 0) delete kennel.storage[itemId];
              else kennel.storage[itemId] = qty - take;
              out.push({ item: itemId, count: take });
            }
          } else {
            for (const [k, v] of Object.entries(kennel.storage) as Array<[CapytorioItemId, number]>) {
              if (v > 0) {
                out.push({ item: k, count: Math.floor(v) });
                delete kennel.storage[k];
              }
            }
          }
          return out;
        })();

    let taken = 0;
    for (let i = 0; i < withdrawn.length; i++) {
      const entry = withdrawn[i];
      if (entry.count > 0) {
        this.addPocketItem(entry.item, entry.count);
        taken += entry.count;
      }
    }
    if (taken > 0) {
      this.wakeMachinesAroundKennel(kennel.gx, kennel.gz);
      if (this.inspectedTile) {
        const inspectedKennel = ds.getKennelAt(this.inspectedTile.gx, this.inspectedTile.gz);
        if (inspectedKennel && inspectedKennel.id === kennel.id) {
          this.inspectTileAt(this.inspectedTile.gx, this.inspectedTile.gz);
        }
      }
    }
    return taken;
  }

  /**
   * Deposits pocket items into a Sausage Dog Kennel chest at `(gx, gz)`, respecting the kennel
   * soft item limit for manual player deposits (while returning dogs can always overfill freely).
   */
  public depositPocketItemToKennel(
    gx: number,
    gz: number,
    itemId?: CapytorioItemId,
    maxAmount?: number
  ): number {
    const ds = this.sausageDogSystem;
    if (!ds) return 0;
    const kennel = ds.getKennelAt(gx, gz);
    if (!kennel) return 0;

    let deposited = 0;
    if (itemId) {
      if (isCapytorioFluidId(itemId)) return 0;
      const have = this.getPocketItemCount(itemId);
      const stackSize = getCapytorioItemStackSize(itemId);
      const requested =
        typeof maxAmount === 'number' && Number.isFinite(maxAmount)
          ? Math.max(1, Math.floor(maxAmount))
          : stackSize;
      const candidate = this.freeBuildMode ? requested : Math.min(have, requested);
      if (candidate <= 0) return 0;
      const moved = ds.depositItemIntoKennel
        ? ds.depositItemIntoKennel(kennel.id, itemId, candidate, true)
        : 0;
      if (moved > 0) {
        if (have >= moved) {
          this.consumePocketItem(itemId, moved);
        } else if (this.freeBuildMode && have > 0) {
          this.consumePocketItem(itemId, have);
        }
        deposited = moved;
      }
    } else {
      for (const [k, v] of Object.entries(this.pocketItems) as Array<[CapytorioItemId, number]>) {
        if (v <= 0 || isCapytorioFluidId(k)) continue;
        const moved = ds.depositItemIntoKennel
          ? ds.depositItemIntoKennel(kennel.id, k, v, true)
          : 0;
        if (moved > 0) {
          this.consumePocketItem(k, moved);
          deposited += moved;
        } else {
          break;
        }
      }
    }
    if (deposited > 0) {
      this.wakeMachinesAroundKennel(kennel.gx, kennel.gz);
      if (this.inspectedTile) {
        const inspectedKennel = ds.getKennelAt(this.inspectedTile.gx, this.inspectedTile.gz);
        if (inspectedKennel && inspectedKennel.id === kennel.id) {
          this.inspectTileAt(this.inspectedTile.gx, this.inspectedTile.gz);
        }
      }
    }
    return deposited;
  }

  /**
   * Collects all output buffer items (or belt items) from a specific inspected machine into pocket.
   * When invoked on the Landing Pad at (0, 0) or a Sausage Dog Kennel with no machine on top,
   * collects from that chest.
   */
  public takeMachineOutputsToPocket(gx: number, gz: number): number {
    const m = this.getMachineAt(gx, gz);
    if (!m) {
      if (this.isLandingPadTile(gx, gz)) {
        return this.takeLandingPadItemsToPocket();
      }
      if (this.sausageDogSystem?.getKennelAt(gx, gz)) {
        return this.takeKennelItemsToPocket(gx, gz);
      }
      return 0;
    }
    let taken = 0;
    for (const [k, v] of Object.entries(m.outputBuffer) as Array<[CapytorioItemId, number]>) {
      if (v > 0) {
        this.addPocketItem(k, v);
        taken += v;
        delete m.outputBuffer[k];
      }
    }
    if (m.beltItems.length > 0) {
      for (let i = 0; i < m.beltItems.length; i++) {
        const sc = m.beltItems[i].stackCount ?? 1;
        this.addPocketItem(m.beltItems[i].item, sc);
        taken += sc;
      }
      m.beltItems.length = 0;
    }
    if (isCapytorioStorageChest(m) && taken > 0) {
      m.manualDepositHold = false;
    }
    if (taken > 0) {
      this.wakeMachineAndNeighbors(m);
    }
    if (
      taken > 0 &&
      (this.inspectedKey === tileKey(m.gx, m.gz) ||
        (this.inspectedTile?.gx === gx && this.inspectedTile?.gz === gz))
    ) {
      this.inspectTileAt(gx, gz);
    }
    return taken;
  }

  public pickupItemsAtTile(gx: number, gz: number): {
    total: number;
    source: 'belt' | 'floor' | null;
    items: Array<{ item: CapytorioItemId; count: number }>;
  } {
    const counts = new Map<CapytorioItemId, number>();
    let total = 0;
    let source: 'belt' | 'floor' | null = null;

    const m = this.getMachineAt(gx, gz);
    if (m && m.beltItems.length > 0) {
      for (let i = 0; i < m.beltItems.length; i++) {
        const itemId = m.beltItems[i].item;
        const sc = m.beltItems[i].stackCount ?? 1;
        this.addPocketItem(itemId, sc);
        counts.set(itemId, (counts.get(itemId) ?? 0) + sc);
        total += sc;
      }
      m.beltItems.length = 0;
      this.wakeMachineAndNeighbors(m);
      source = 'belt';
    }

    for (let i = this.spilledItems.length - 1; i >= 0; i--) {
      const sp = this.spilledItems[i];
      const spGx = Math.round(sp.lx / CAPYTORIO_TILE_SIZE);
      const spGz = Math.round(sp.lz / CAPYTORIO_TILE_SIZE);
      if (spGx === gx && spGz === gz) {
        this.addPocketItem(sp.item, 1);
        counts.set(sp.item, (counts.get(sp.item) ?? 0) + 1);
        this.spilledItems.splice(i, 1);
        this.spilledSpatialGridDirty = true;
        total++;
        if (!source) source = 'floor';
      }
    }

    if (!m && total === 0 && this.isLandingPadTile(gx, gz)) {
      for (const [k, v] of Object.entries(this.landingPadStorage) as Array<
        [CapytorioItemId, number]
      >) {
        if (v > 0) {
          this.addPocketItem(k, v);
          counts.set(k, (counts.get(k) ?? 0) + v);
          total += v;
          delete this.landingPadStorage[k];
          if (!source) source = 'floor';
        }
      }
    }

    let pickedKennelId = -1;
    if (!m && total === 0 && this.sausageDogSystem) {
      const kennel = this.sausageDogSystem.getKennelAt(gx, gz);
      if (kennel && this.sausageDogSystem.withdrawItemFromKennel) {
        const withdrawn = this.sausageDogSystem.withdrawItemFromKennel(kennel.id);
        for (let i = 0; i < withdrawn.length; i++) {
          const entry = withdrawn[i];
          if (entry.count > 0) {
            this.addPocketItem(entry.item, entry.count);
            counts.set(entry.item, (counts.get(entry.item) ?? 0) + entry.count);
            total += entry.count;
            if (!source) source = 'floor';
          }
        }
        if (total > 0) {
          pickedKennelId = kennel.id;
          this.wakeMachinesAroundKennel(kennel.gx, kennel.gz);
        }
      }
    }

    if (total > 0) {
      if (
        this.inspectedKey === tileKey(gx, gz) ||
        (this.inspectedTile?.gx === gx && this.inspectedTile?.gz === gz)
      ) {
        this.inspectTileAt(gx, gz);
      } else if (
        pickedKennelId >= 0 &&
        this.inspectedTile &&
        this.sausageDogSystem?.getKennelAt(this.inspectedTile.gx, this.inspectedTile.gz)?.id ===
          pickedKennelId
      ) {
        this.inspectTileAt(this.inspectedTile.gx, this.inspectedTile.gz);
      }
    }

    const items: Array<{ item: CapytorioItemId; count: number }> = [];
    for (const [item, count] of counts.entries()) {
      items.push({ item, count });
    }
    items.sort((a, b) => b.count - a.count || a.item.localeCompare(b.item));
    return { total, source, items };
  }

  /**
   * Launches an Orbital Yuzu Rocket using a crafted Rocket Launch Core (`rocket_part`)
   * from pocket or inspected Assembler output, granting +15% permanent factory productivity.
   */
  public launchRocketManual(
    callbacks?: CapytorioStepCallbacks,
    universeHost: CapytorioUniverseHostLike | null = null,
    createSurfaceEngine: CapytorioSurfaceEngineFactoryFn | null = null
  ): {
    ok: boolean;
    reason?: string;
    rocketLaunches: number;
    foundedPlatformId?: string;
    deliveredCount?: number;
  } {
    // Prefer an authentic 9x9 ready Rocket silo when orbitalLogistics is attached
    if (this.orbitalLogistics) {
      this.ensureMachineList();
      let foundReadySilo = false;
      let lastSiloReason: string | undefined;
      for (let i = 0; i < this.machineStepList.length; i++) {
        const m = this.machineStepList[i];
        if (m.variantItemId !== 'rocket_silo') continue;
        const silo = this.orbitalLogistics.ensureSiloState(m);
        if (silo.rocketPartsBuilt >= 50 && silo.phase === 'ready') {
          foundReadySilo = true;
          const res = this.orbitalLogistics.launchSilo(
            this,
            m,
            this.spacePlatformEngine,
            universeHost,
            createSurfaceEngine,
            callbacks
          );
          if (res.ok) {
            this.evaluateMilestones(callbacks);
            callbacks?.onTechCompleted?.(
              'rocket_part_productivity',
              'Orbital Yuzu Rocket Launch',
              15,
              0,
              true
            );
            return {
              ok: true,
              rocketLaunches: this.rocketLaunches,
              foundedPlatformId: res.foundedPlatformId,
              deliveredCount: res.deliveredCount,
            };
          }
          lastSiloReason = res.reason ?? lastSiloReason;
        }
      }
      if (foundReadySilo) {
        return {
          ok: false,
          reason: lastSiloReason ?? 'Rocket silo could not launch',
          rocketLaunches: this.rocketLaunches,
        };
      }
    }

    let consumedPart = this.consumePocketItem('rocket_part', 1);
    if (!consumedPart) {
      this.ensureMachineList();
      for (let i = 0; i < this.machineStepList.length; i++) {
        const m = this.machineStepList[i];
        const count = m.outputBuffer.rocket_part ?? 0;
        if (count > 0) {
          if (count === 1) delete m.outputBuffer.rocket_part;
          else m.outputBuffer.rocket_part = count - 1;
          consumedPart = true;
          break;
        }
      }
    }
    if (!consumedPart) {
      return {
        ok: false,
        reason: 'Assemble 1 Rocket part (rocket_part) or complete Rocket part productivity research to launch!',
        rocketLaunches: this.rocketLaunches,
      };
    }

    this.rocketLaunches += 1;
    this.score += 500;
    this.evaluateMilestones(callbacks);
    callbacks?.onTechCompleted?.(
      'rocket_part_productivity',
      'Orbital Yuzu Rocket Launch',
      15,
      0,
      true
    );
    return {
      ok: true,
      rocketLaunches: this.rocketLaunches,
    };
  }

  private countPocketSciencePacks(): number {
    return (
      (this.pocketItems.automation_science_pack ?? 0) +
      (this.pocketItems.logistic_science_pack ?? 0) +
      (this.pocketItems.military_science_pack ?? 0) +
      (this.pocketItems.chemical_science_pack ?? 0) +
      (this.pocketItems.production_science_pack ?? 0) +
      (this.pocketItems.utility_science_pack ?? 0) +
      (this.pocketItems.space_science_pack ?? 0) +
      (this.pocketItems.metallurgic_science_pack ?? 0) +
      (this.pocketItems.agricultural_science_pack ?? 0) +
      (this.pocketItems.electromagnetic_science_pack ?? 0)
    );
  }

  private hasAnyTechDelivered(): boolean {
    for (const k in this.techDelivered) {
      if ((this.techDelivered[k as CapytorioItemId] ?? 0) > 0) return true;
    }
    return false;
  }

  private evaluateMilestonesIfDirty(
    activeGenerators: number,
    callbacks?: CapytorioStepCallbacks
  ): void {
    if (this.completedMilestones.size >= 6) return;
    const totalSci = this.countPocketSciencePacks();
    const totalOreMined =
      (this.pocketItems.iron_ore ?? 0) +
      (this.pocketItems.copper_ore ?? 0) +
      (this.pocketItems.stone ?? 0) +
      (this.pocketItems.uranium_ore ?? 0);
    const hasTechDelivered = this.hasAnyTechDelivered();
    if (
      this.topologyRevision === this.lastMilestoneTopoRev &&
      this.totalProduced === this.lastMilestoneTotalProduced &&
      this.unlockedTechs.size === this.lastMilestoneUnlockedCount &&
      this.rocketLaunches === this.lastMilestoneRocketLaunches &&
      totalOreMined === this.lastMilestoneOreCount &&
      totalSci === this.lastMilestoneSciCount &&
      hasTechDelivered === this.lastMilestoneHasTechDelivered &&
      activeGenerators === this.lastMilestoneActiveGenerators
    ) {
      return;
    }
    this.lastMilestoneTopoRev = this.topologyRevision;
    this.lastMilestoneTotalProduced = this.totalProduced;
    this.lastMilestoneUnlockedCount = this.unlockedTechs.size;
    this.lastMilestoneRocketLaunches = this.rocketLaunches;
    this.lastMilestoneOreCount = totalOreMined;
    this.lastMilestoneSciCount = totalSci;
    this.lastMilestoneHasTechDelivered = hasTechDelivered;
    this.lastMilestoneActiveGenerators = activeGenerators;
    this.evaluateMilestones(callbacks);
  }

  public evaluateMilestones(
    callbacks?: CapytorioStepCallbacks,
    readOnly: boolean = false
  ): CapytorioMilestoneStatus[] {
    let drillCount = 0;
    let beltCount = 0;
    let furnaceOrGenActive = false;
    let labCount = 0;
    this.ensureMachineList();
    for (let i = 0; i < this.machineStepList.length; i++) {
      const m = this.machineStepList[i];
      if (m.type === 'drill') drillCount++;
      else if (m.type === 'belt' || m.type === 'tunnel' || m.type === 'splitter') beltCount++;
      else if (
        m.type === 'furnace' ||
        (m.type === 'generator' && (!isCapytorioFuelGenerator(m) || m.fuelTimer > 0))
      ) {
        furnaceOrGenActive = true;
      } else if (isCapytorioResearchLab(m)) labCount++;
    }

    const totalSci = this.countPocketSciencePacks();
    const totalOreMined =
      (this.pocketItems.iron_ore ?? 0) +
      (this.pocketItems.copper_ore ?? 0) +
      (this.pocketItems.stone ?? 0) +
      (this.pocketItems.uranium_ore ?? 0);
    const hasTechDelivered = this.hasAnyTechDelivered();

    const defs: Array<{ id: string; label: string; hint: string; met: boolean }> = [
      {
        id: 'mine_ore',
        label: 'Mine starter ore',
        hint: 'Press [E] over a glowing ore seam or drill it',
        met: this.completedMilestones.has('mine_ore') || totalOreMined >= 2 || drillCount >= 1,
      },
      {
        id: 'place_drill',
        label: 'Place electric mining drill',
        hint: 'Equip Electric mining drill [1] and click on iron or copper ore',
        met: this.completedMilestones.has('place_drill') || drillCount >= 1,
      },
      {
        id: 'lay_belts',
        label: 'Run conveyor line',
        hint: 'Select Transport belt [2] & drag across 3 tiles from a drill',
        met: this.completedMilestones.has('lay_belts') || beltCount >= 3,
      },
      {
        id: 'smelt_power',
        label: 'Smelt & power grid',
        hint: 'Place an Electric furnace [4] or fuel Steam engine [6]',
        met:
          this.completedMilestones.has('smelt_power') ||
          (furnaceOrGenActive && this.totalProduced >= 2),
      },
      {
        id: 'research_lab',
        label: 'Automate lab research',
        hint: 'Craft science packs, place Lab [7] & click Feed Sci',
        met:
          this.completedMilestones.has('research_lab') ||
          this.unlockedTechs.size >= 1 ||
          (labCount >= 1 && (totalSci >= 1 || hasTechDelivered)),
      },
      {
        id: 'launch_rocket',
        label: 'Launch orbital rocket',
        hint: 'Reach Rocket part productivity & launch into orbit',
        met: this.completedMilestones.has('launch_rocket') || this.rocketLaunches >= 1,
      },
    ];

    const out: CapytorioMilestoneStatus[] = [];
    for (let i = 0; i < defs.length; i++) {
      const d = defs[i];
      if (!readOnly && d.met && !this.completedMilestones.has(d.id)) {
        this.completedMilestones.add(d.id);
        this.score += 40;
        callbacks?.onMilestoneCompleted?.(d.id, d.label, 0);
      }
      out.push({
        id: d.id,
        label: d.label,
        hint: d.hint,
        completed: readOnly ? this.completedMilestones.has(d.id) || d.met : this.completedMilestones.has(d.id),
      });
    }
    return out;
  }

  public feedPocketScienceToLabs(callbacks?: CapytorioStepCallbacks): number {
    if (!this.activeTechId) return 0;
    const tech = TECH_BY_ID.get(this.activeTechId);
    if (!tech || tech.researchTrigger) return 0;
    const effectiveCost = this.getEffectiveTechCost(tech.id);
    let fed = 0;
    for (const [itemId, reqCount] of Object.entries(effectiveCost) as Array<[CapytorioItemId, number]>) {
      const delivered = this.techDelivered[itemId] ?? 0;
      const needed = Math.max(0, reqCount - delivered);
      if (needed <= 0) continue;
      const take = Math.min(needed, this.getPocketItemCount(itemId));
      if (take > 0) {
        this.consumePocketItem(itemId, take);
        this.techDelivered[itemId] = delivered + take;
        fed += take;
      }
    }
    if (fed > 0) {
      this.checkAndCompleteActiveTech(callbacks);
    }
    return fed;
  }

  public collectFromNearbyChestsAndOutputs(
    heroLocalX: number,
    heroLocalZ: number,
    pickupRadiusMeters: number = 3.6,
    includeChests: boolean = true
  ): number {
    let collected = 0;
    this.ensureMachineList();
    if (includeChests) {
      for (let i = 0; i < this.machineStepList.length; i++) {
        const m = this.machineStepList[i];
        if (!isCapytorioStorageChest(m)) continue;
        // Never auto-vacuum supply chests stocked manually by the player or bot-managed
        // logistic chests (requester/provider/buffer/storage).
        if (m.manualDepositHold) continue;
        if (isLogisticChestVariant(m.variantItemId)) continue;
        const fp = this.getMachineFootprint(m);
        const wx = capytorioMachineCenterLocalX(m.gx, fp.width);
        const wz = capytorioMachineCenterLocalZ(m.gz, fp.height);
        const extraRadius = (Math.max(fp.width, fp.height) - 1) * CAPYTORIO_TILE_SIZE * 0.5;
          if (Math.hypot(wx - heroLocalX, wz - heroLocalZ) <= pickupRadiusMeters + extraRadius) {
            for (const [k, v] of Object.entries(m.outputBuffer) as Array<[CapytorioItemId, number]>) {
              if (v > 0) {
                this.addPocketItem(k, v);
                collected += v;
                delete m.outputBuffer[k];
                this.wakeMachineAndNeighbors(m);
              }
            }
          }
        }
        // Also collect from nearby Sausage Dog Kennel chests when walking right up to them
        const ds = this.sausageDogSystem;
        if (ds) {
          const kennels = ds.getKennels();
          for (let ki = 0; ki < kennels.length; ki++) {
            const k = kennels[ki];
            if (!k.storage) continue;
            let kTotal = 0;
            for (const key in k.storage) {
              const q = k.storage[key as CapytorioItemId];
              if (typeof q === 'number' && q > 0) kTotal += Math.floor(q);
            }
            if (kTotal <= 0) continue;
            const klx = (k.gx + 1.5) * CAPYTORIO_TILE_SIZE;
            const klz = (k.gz + 1.5) * CAPYTORIO_TILE_SIZE;
            const fill01 = Math.min(1, kTotal / 200);
            const overfillBonus = Math.min(0.2, Math.max(0, (kTotal - 200) / 200) * 0.15);
            const kScale = 1.0 + fill01 * 0.55 + overfillBonus;
            const extraRadius = 3.4 * kScale + 1.2;
            if (Math.hypot(klx - heroLocalX, klz - heroLocalZ) <= pickupRadiusMeters + extraRadius) {
              collected += this.takeKennelItemsToPocket(k.gx, k.gz);
            }
          }
        }
      }
    const radiusSq = pickupRadiusMeters * pickupRadiusMeters;
    const orangeWalkPickupRadius = Math.min(pickupRadiusMeters, 1.95);
    const orangeRadiusSq = orangeWalkPickupRadius * orangeWalkPickupRadius;
    for (let i = this.spilledItems.length - 1; i >= 0; i--) {
      const sp = this.spilledItems[i];
      if (sp.pickupGraceSec && sp.pickupGraceSec > 0) continue;
      const dx = sp.lx - heroLocalX;
      const dz = sp.lz - heroLocalZ;
      const limitSq = sp.item === 'orange' ? orangeRadiusSq : radiusSq;
      if (dx * dx + dz * dz <= limitSq) {
        this.addPocketItem(sp.item, 1);
        collected += 1;
        this.spilledItems.splice(i, 1);
        this.spilledSpatialGridDirty = true;
      }
    }
    return collected;
  }

  public collectAllChestsAndOutputs(): number {
    let collected = 0;
    this.ensureMachineList();
    for (let i = 0; i < this.machineStepList.length; i++) {
      const m = this.machineStepList[i];
      if (isCapytorioStorageChest(m) && (m.manualDepositHold || isLogisticChestVariant(m.variantItemId))) {
        continue;
      }
      for (const [k, v] of Object.entries(m.outputBuffer) as Array<[CapytorioItemId, number]>) {
        if (v > 0) {
          this.addPocketItem(k, v);
          collected += v;
          delete m.outputBuffer[k];
        }
      }
    }
    for (let i = 0; i < this.spilledItems.length; i++) {
      this.addPocketItem(this.spilledItems[i].item, 1);
      collected += 1;
    }
    this.spilledItems.length = 0;
    return collected;
  }

  /**
   * Computes belt & splitter push velocity at local coordinates relative to CAPYTORIO_WORLD_ORIGIN
   * into caller-owned `[0]=vx, [1]=vz` with zero heap allocations.
   *
   * When the capybara rides a belt into a splitter, it is sucked into the splitter and routed
   * through its Left/Right exit ports just like an item on the belt (honoring output priority,
   * item filter exclusion, connected outgoing belts, and alternating 50/50 split).
   */
  /**
   * Checks whether the hero at `(localX, localZ)` is standing on an underground belt entry that
   * links to a downstream matching exit tunnel; if so, writes the transit endpoints, IDs, and exact
   * belt item travel speed into `outExit` (zero allocations) and returns `true`.
   */
  public findUndergroundBeltHeroExit(
    localX: number,
    localZ: number,
    outExit: {
      x: number;
      z: number;
      dir: CapytorioDirection;
      exitId: number;
      entryId?: number;
      entryGx?: number;
      entryGz?: number;
      exitGx?: number;
      exitGz?: number;
      startX?: number;
      startZ?: number;
      speedMetersPerSec?: number;
    }
  ): boolean {
    const gx = Math.round(localX / CAPYTORIO_TILE_SIZE);
    const gz = Math.round(localZ / CAPYTORIO_TILE_SIZE);
    const m = this.getMachineAt(gx, gz);
    if (!m || m.type !== 'tunnel') return false;

    const variantKey = m.variantItemId ?? 'underground_belt';
    const maxSpan = CAPYTORIO_UNDERGROUND_BELT_MAX_SPAN[variantKey] ?? 5;
    const dx = DIR_DX[m.dir];
    const dz = DIR_DZ[m.dir];

    for (let dist = 1; dist <= maxSpan + 1; dist++) {
      const ex = m.gx + dx * dist;
      const ez = m.gz + dz * dist;
      const exitM = this.getMachineAt(ex, ez);
      if (
        exitM &&
        exitM.type === 'tunnel' &&
        exitM.dir === m.dir &&
        (exitM.variantItemId ?? 'underground_belt') === variantKey
      ) {
        const tierMult = m.tierMult && m.tierMult > 0 ? m.tierMult : 1;
        outExit.entryId = m.id;
        outExit.entryGx = m.gx;
        outExit.entryGz = m.gz;
        outExit.exitGx = exitM.gx;
        outExit.exitGz = exitM.gz;
        // Start right at the open belt-mouth of the entrance hood so the nose-down dive disappears cleanly inside the ramp
        outExit.startX = (m.gx - dx * 0.4) * CAPYTORIO_TILE_SIZE;
        outExit.startZ = (m.gz - dz * 0.4) * CAPYTORIO_TILE_SIZE;
        outExit.x = (exitM.gx + dx * 0.72) * CAPYTORIO_TILE_SIZE;
        outExit.z = (exitM.gz + dz * 0.72) * CAPYTORIO_TILE_SIZE;
        outExit.dir = exitM.dir;
        outExit.exitId = exitM.id;
        // Exact item travel speed along the underground belt in meters/sec
        outExit.speedMetersPerSec = this.getBeltSpeedTilesPerSec() * tierMult * CAPYTORIO_TILE_SIZE;
        return true;
      }
    }
    return false;
  }

  /**
   * Returns true when grid tile `(gx, gz)` is completely empty dry ground (no water, no machine,
   * no landing pad, and no citrus tree), safe for an idle inserter to set the Capybara down on.
   */
  public isTileEmptyWalkableSpace(gx: number, gz: number): boolean {
    return (
      !this.isTileWater(gx, gz) &&
      !this.getMachineAt(gx, gz) &&
      !this.isLandingPadTile(gx, gz) &&
      !this.hasTreeAt(gx, gz)
    );
  }

  /**
   * Verifies that an inserter currently performing a playful Capybara relocation still exists,
   * retains its direction, has power, and is not busy holding a factory item.
   */
  public isInserterValidForHeroPickup(
    inserterId: number,
    inserterGx: number,
    inserterGz: number,
    inserterDir: CapytorioDirection
  ): boolean {
    const m = this.getMachineAt(inserterGx, inserterGz);
    if (!m || m.id !== inserterId || m.dir !== inserterDir || !isCapytorioFunctionalInserter(m)) {
      return false;
    }
    if (m.holdingItem !== null) return false;
    const mPower = doesCapytorioMachineRequireElectricPower(m)
      ? (m.powerSatisfaction01 ?? 0)
      : 1.0;
    return mPower > 0;
  }

  /**
   * Finds an idle powered inserter directly in front of the hero at `(localX, localZ)` that has
   * an empty walkable tile within arm reach to playfully relocate the Capybara into.
   * Zero per-frame allocations (scans a bounded 5x5 tile window around the hero).
   */
  public findIdleInserterForHero(
    localX: number,
    localZ: number,
    excludedInserterId: number,
    outTarget: {
      inserterId: number;
      inserterGx: number;
      inserterGz: number;
      inserterDir: CapytorioDirection;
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
    }
  ): boolean {
    const heroGx = Math.round(localX / CAPYTORIO_TILE_SIZE);
    const heroGz = Math.round(localZ / CAPYTORIO_TILE_SIZE);
    const maxSpotDist = CAPYTORIO_TILE_SIZE * 0.58;
    const maxSpotDistSq = maxSpotDist * maxSpotDist;

    let bestScore = Infinity;
    let found = false;

    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        if (dx === 0 && dz === 0) continue;
        const m = this.getMachineAt(heroGx + dx, heroGz + dz);
        if (!m || m.id === excludedInserterId || !isCapytorioFunctionalInserter(m)) continue;
        if (m.holdingItem !== null) continue;
        if ((m.inserterPhase ?? 'idle_pickup') !== 'idle_pickup') continue;
        if ((m.armSwing ?? 0) > 0.02) continue;
        const mPower = doesCapytorioMachineRequireElectricPower(m)
          ? (m.powerSatisfaction01 ?? 0)
          : 1.0;
        if (mPower <= 0) continue;

        const reach = getCapytorioInserterReach(m.variantItemId);
        const fwdDx = DIR_DX[m.dir];
        const fwdDz = DIR_DZ[m.dir];
        const rightDx = -fwdDz;
        const rightDz = fwdDx;

        const srcGx = m.gx - fwdDx * reach;
        const srcGz = m.gz - fwdDz * reach;
        const dstGx = m.gx + fwdDx * reach;
        const dstGz = m.gz + fwdDz * reach;

        const srcX = srcGx * CAPYTORIO_TILE_SIZE;
        const srcZ = srcGz * CAPYTORIO_TILE_SIZE;
        const dstX = dstGx * CAPYTORIO_TILE_SIZE;
        const dstZ = dstGz * CAPYTORIO_TILE_SIZE;

        const dSrcSq = (localX - srcX) * (localX - srcX) + (localZ - srcZ) * (localZ - srcZ);
        const dDstSq = (localX - dstX) * (localX - dstX) + (localZ - dstZ) * (localZ - dstZ);

        const atPickup = dSrcSq <= maxSpotDistSq;
        const atDrop = dDstSq <= maxSpotDistSq;
        if (!atPickup && !atDrop) continue;

        // Prefer canonical pickup side (claw hovering directly in front of hero) when equidistant
        const fromPickup = atPickup && (!atDrop || dSrcSq <= dDstSq + 0.05);
        const spotDistSq = fromPickup ? dSrcSq : dDstSq;

        // Candidate empty drop tiles within arm reach: opposite side first, then left/right flanks
        const oppGx = fromPickup ? dstGx : srcGx;
        const oppGz = fromPickup ? dstGz : srcGz;
        const leftGx = m.gx - rightDx * reach;
        const leftGz = m.gz - rightDz * reach;
        const rightGx = m.gx + rightDx * reach;
        const rightGz = m.gz + rightDz * reach;

        let chosenDropGx = 0;
        let chosenDropGz = 0;
        let hasDrop = false;
        if (this.isTileEmptyWalkableSpace(oppGx, oppGz)) {
          chosenDropGx = oppGx;
          chosenDropGz = oppGz;
          hasDrop = true;
        } else if (this.isTileEmptyWalkableSpace(leftGx, leftGz)) {
          chosenDropGx = leftGx;
          chosenDropGz = leftGz;
          hasDrop = true;
        } else if (this.isTileEmptyWalkableSpace(rightGx, rightGz)) {
          chosenDropGx = rightGx;
          chosenDropGz = rightGz;
          hasDrop = true;
        }
        if (!hasDrop) continue;

        const score = spotDistSq + (fromPickup ? 0 : 0.25);
        if (score < bestScore) {
          bestScore = score;
          found = true;
          outTarget.inserterId = m.id;
          outTarget.inserterGx = m.gx;
          outTarget.inserterGz = m.gz;
          outTarget.inserterDir = m.dir;
          outTarget.reachTiles = reach;
          outTarget.tierMult = m.tierMult && m.tierMult > 0 ? m.tierMult : 1.0;
          outTarget.inserterOriginX = m.gx * CAPYTORIO_TILE_SIZE;
          outTarget.inserterOriginZ = m.gz * CAPYTORIO_TILE_SIZE;
          // Blend slightly toward exact tile center if hero is perched near the far edge of reach
          const anchorX = fromPickup ? srcX : dstX;
          const anchorZ = fromPickup ? srcZ : dstZ;
          outTarget.pickupWorldX = anchorX + Math.max(-0.55, Math.min(0.55, localX - anchorX));
          outTarget.pickupWorldZ = anchorZ + Math.max(-0.55, Math.min(0.55, localZ - anchorZ));
          outTarget.dropGx = chosenDropGx;
          outTarget.dropGz = chosenDropGz;
          outTarget.dropWorldX = chosenDropGx * CAPYTORIO_TILE_SIZE;
          outTarget.dropWorldZ = chosenDropGz * CAPYTORIO_TILE_SIZE;
        }
      }
    }

    return found;
  }

  public getBeltMomentumAtLocalPos(
    localX: number,
    localZ: number,
    outVzVx: [number, number],
    walkVx: number = 0,
    walkVz: number = 0
  ): boolean {
    const gx = Math.round(localX / CAPYTORIO_TILE_SIZE);
    const gz = Math.round(localZ / CAPYTORIO_TILE_SIZE);
    const m = this.getMachineAt(gx, gz);
    if (!m || (m.type !== 'belt' && m.type !== 'splitter' && m.type !== 'tunnel')) {
      this.heroSplitterRideId = -1;
      outVzVx[0] = 0;
      outVzVx[1] = 0;
      return false;
    }

    const tierMult = m.tierMult && m.tierMult > 0 ? m.tierMult : 1;
    const baseSpeed = this.getBeltSpeedTilesPerSec() * CAPYTORIO_TILE_SIZE * 0.65 * tierMult;
    const fwdDx = DIR_DX[m.dir];
    const fwdDz = DIR_DZ[m.dir];
    const walkSpeedSq = walkVx * walkVx + walkVz * walkVz;
    const isActivelyWalking = walkSpeedSq > 0.25;

    if (m.type === 'belt' || m.type === 'tunnel') {
      this.heroSplitterRideId = -1;
      // Check if this belt feeds directly into a same-direction splitter: only suck hero in when riding passively
      const ahead = this.getMachineAt(gx + fwdDx, gz + fwdDz);
      if (m.type === 'belt' && !isActivelyWalking && ahead && ahead.type === 'splitter' && ahead.dir === m.dir) {
        const suctionSpeed = baseSpeed * 1.18;
        const maxLat = suctionSpeed * 0.85;
        if (fwdDx !== 0) {
          const latErr = gz * CAPYTORIO_TILE_SIZE - localZ;
          const latVel = latErr * (suctionSpeed * 0.9);
          outVzVx[0] = fwdDx * suctionSpeed;
          outVzVx[1] = latVel < -maxLat ? -maxLat : latVel > maxLat ? maxLat : latVel;
        } else {
          const latErr = gx * CAPYTORIO_TILE_SIZE - localX;
          const latVel = latErr * (suctionSpeed * 0.9);
          outVzVx[0] = latVel < -maxLat ? -maxLat : latVel > maxLat ? maxLat : latVel;
          outVzVx[1] = fwdDz * suctionSpeed;
        }
        return true;
      }

      outVzVx[0] = fwdDx * baseSpeed;
      outVzVx[1] = fwdDz * baseSpeed;
      return true;
    }

    // Allow walking smoothly through splitters from any direction (front, back, side, diagonal)
    // without opposing pushback or lateral port-suction yanking the player off course.
    if (isActivelyWalking) {
      this.heroSplitterRideId = -1;
      const walkSpeed = Math.sqrt(walkSpeedSq);
      const forwardAlign = (walkVx * fwdDx + walkVz * fwdDz) / walkSpeed;
      if (forwardAlign >= 0.85) {
        const assistSpeed = baseSpeed * 0.65;
        outVzVx[0] = fwdDx * assistSpeed;
        outVzVx[1] = fwdDz * assistSpeed;
        return true;
      }
      outVzVx[0] = 0;
      outVzVx[1] = 0;
      return false;
    }

    // Splitter transit: compute canonical Left (0) & Right (1) port tiles inline (zero allocations)
    let leftGx = m.gx;
    let leftGz = m.gz;
    let rightGx = m.gx;
    let rightGz = m.gz;
    if (m.dir === 0) {
      rightGx = m.gx + 1;
    } else if (m.dir === 1) {
      rightGz = m.gz + 1;
    } else if (m.dir === 2) {
      leftGx = m.gx + 1;
    } else {
      leftGz = m.gz + 1;
    }

    if (this.heroSplitterRideId !== m.id) {
      const leftOutGx = leftGx + fwdDx;
      const leftOutGz = leftGz + fwdDz;
      const rightOutGx = rightGx + fwdDx;
      const rightOutGz = rightGz + fwdDz;
      const leftOutM = this.getMachineAt(leftOutGx, leftOutGz);
      const rightOutM = this.getMachineAt(rightOutGx, rightOutGz);
      const oppDir = (m.dir + 2) & 3;
      const leftHasBelt =
        leftOutM !== undefined &&
        (leftOutM.type === 'belt' || leftOutM.type === 'splitter' || leftOutM.type === 'tunnel') &&
        leftOutM.dir !== oppDir;
      const rightHasBelt =
        rightOutM !== undefined &&
        (rightOutM.type === 'belt' || rightOutM.type === 'splitter' || rightOutM.type === 'tunnel') &&
        rightOutM.dir !== oppDir;
      const leftOpen = leftHasBelt || (!leftOutM && !this.isTileWater(leftOutGx, leftOutGz));
      const rightOpen = rightHasBelt || (!rightOutM && !this.isTileWater(rightOutGx, rightOutGz));

      const outPrio = m.splitterOutputPriority ?? 'none';
      const filterItem = m.splitterFilterItem ?? null;
      let useRight = false;

      if (filterItem) {
        // Treat capybara as a non-matching item: route to the non-filtered side unless blocked
        const nonFilteredIsRight = outPrio !== 'right';
        if (nonFilteredIsRight) {
          useRight = rightOpen || !leftOpen;
        } else {
          useRight = !leftOpen && rightOpen;
        }
      } else if (outPrio === 'right') {
        useRight = rightOpen || !leftOpen;
      } else if (outPrio === 'left') {
        useRight = !leftOpen && rightOpen;
      } else if (leftHasBelt !== rightHasBelt) {
        // When only one exit port has a continuing belt/logistics line, ride seamlessly onto it
        useRight = rightHasBelt;
      } else if (leftOpen !== rightOpen) {
        useRight = rightOpen;
      } else {
        // Dedicated 50/50 hero toggle so live item traffic or a backed-up branch never pins the player to one side
        const nextToggle = m.splitterHeroToggle ?? 0;
        useRight = (nextToggle & 1) === 1;
        m.splitterHeroToggle = useRight ? 0 : 1;
      }

      this.heroSplitterRideId = m.id;
      this.heroSplitterRideSide = useRight ? 1 : 0;
    }

    const targetPortGx = this.heroSplitterRideSide === 1 ? rightGx : leftGx;
    const targetPortGz = this.heroSplitterRideSide === 1 ? rightGz : leftGz;
    const suctionSpeed = baseSpeed * 1.25;
    const maxLat = suctionSpeed * 2.2;
    const latGain = suctionSpeed * 2.6;

    if (fwdDx !== 0) {
      const latErr = targetPortGz * CAPYTORIO_TILE_SIZE - localZ;
      const fwdSpeed = Math.abs(latErr) > 0.35 ? suctionSpeed * 0.45 : suctionSpeed;
      const latVel = latErr * latGain;
      outVzVx[0] = fwdDx * fwdSpeed;
      outVzVx[1] = latVel < -maxLat ? -maxLat : latVel > maxLat ? maxLat : latVel;
    } else {
      const latErr = targetPortGx * CAPYTORIO_TILE_SIZE - localX;
      const fwdSpeed = Math.abs(latErr) > 0.35 ? suctionSpeed * 0.45 : suctionSpeed;
      const latVel = latErr * latGain;
      outVzVx[0] = latVel < -maxLat ? -maxLat : latVel > maxLat ? maxLat : latVel;
      outVzVx[1] = fwdDz * fwdSpeed;
    }
    return true;
  }

  private ensureMachineList(): void {
    if (!this.machineListDirty) return;
    this.machineStepList.length = 0;
    this.activeMachineStepList.length = 0;
    this.nonBeltActiveStepList.length = 0;
    this.beltLikeStepList.length = 0;
    this.beaconStepList.length = 0;
    this.machineByIdMap.clear();
    for (const m of this.machines.values()) {
      m._simAwake = true;
      m._simIdleTicks = 0;
      this.machineStepList.push(m);
      if (
        m.type === 'drill' ||
        m.type === 'furnace' ||
        m.type === 'assembler' ||
        m.type === 'lab' ||
        m.type === 'belt' ||
        m.type === 'splitter' ||
        m.type === 'tunnel' ||
        isCapytorioFunctionalInserter(m) ||
        isCapytorioGateVariant(m.variantItemId) ||
        isCapytorioTurretVariant(m.variantItemId)
      ) {
        this.activeMachineStepList.push(m);
        if (m.type !== 'belt') {
          this.nonBeltActiveStepList.push(m);
        }
      }
      if (m.type === 'belt' || m.type === 'splitter' || m.type === 'tunnel') {
        this.beltLikeStepList.push(m);
      }
      if ((m.overclockTimer ?? 0) > 0) {
        this.hasAnyOverclockedMachine = true;
      }
      this.machineByIdMap.set(m.id, m);
      if (m.variantItemId === 'beacon') {
        this.beaconStepList.push(m);
      }
    }
    this.beltLinesTopoRev = -1;
    this.machineListDirty = false;
  }

  public wakeMachine(m: CapytorioMachine | null | undefined): void {
    if (!m) return;
    m._simAwake = true;
    m._simIdleTicks = 0;
    if (m.type === 'belt' && m._simBeltLineIdx !== undefined) {
      const line = this.beltTransportLines[m._simBeltLineIdx];
      if (line) {
        line.sleeping = false;
        line.idleTicks = 0;
      }
    }
  }

  public wakeNeighborsAroundTile(gx: number, gz: number, radius: number = 2): void {
    for (let dx = -radius; dx <= radius; dx++) {
      for (let dz = -radius; dz <= radius; dz++) {
        const nb = this.occupancyGridByNum.get(packNumericTileKey(gx + dx, gz + dz));
        if (nb) {
          this.wakeMachine(nb);
        }
      }
    }
  }

  public wakeMachineAndNeighbors(m: CapytorioMachine): void {
    this.wakeMachine(m);
    const fp = this.getMachineFootprint(m);
    const minGx = m.gx - 2;
    const maxGx = m.gx + fp.width + 1;
    const minGz = m.gz - 2;
    const maxGz = m.gz + fp.height + 1;
    for (let tx = minGx; tx <= maxGx; tx++) {
      for (let tz = minGz; tz <= maxGz; tz++) {
        const nb = this.occupancyGridByNum.get(packNumericTileKey(tx, tz));
        if (nb) {
          this.wakeMachine(nb);
        }
      }
    }
  }

  public wakeAllMachines(): void {
    for (let i = 0; i < this.nonBeltActiveStepList.length; i++) {
      const m = this.nonBeltActiveStepList[i];
      m._simAwake = true;
      m._simIdleTicks = 0;
    }
    for (let i = 0; i < this.beltTransportLines.length; i++) {
      this.beltTransportLines[i].sleeping = false;
      this.beltTransportLines[i].idleTicks = 0;
    }
  }

  public getSimulationEfficiencyStats(): CapytorioSimulationEfficiencyStats {
    const total = this.activeMachineStepList.length;
    const awake = Math.min(total, this.lastAwakeMachineCount);
    const sleeping = Math.max(0, total - awake);
    this.efficiencyStatsScratch.totalStepMachines = total;
    this.efficiencyStatsScratch.awakeMachines = awake;
    this.efficiencyStatsScratch.sleepingMachines = sleeping;
    this.efficiencyStatsScratch.sleepingPct =
      total > 0 ? Math.round((sleeping / total) * 100) : 0;
    this.efficiencyStatsScratch.beltLineCount = this.beltTransportLines.length;
    this.efficiencyStatsScratch.awakeBeltLines = this.lastAwakeBeltLineCount;
    this.efficiencyStatsScratch.pollutionUnits = Math.round(this.pollutionUnits * 10) / 10;
    this.efficiencyStatsScratch.pollutionRatePerMin = Math.round(this.pollutionRatePerMin * 10) / 10;
    this.efficiencyStatsScratch.pollutionRadiusTiles = Math.round(this.pollutionRadiusTiles * 10) / 10;
    return this.efficiencyStatsScratch;
  }

  private rebuildSpilledSpatialGridIfDirty(): void {
    if (!this.spilledSpatialGridDirty) return;
    this.spilledSpatialGrid.clear();
    const len = this.spilledItems.length;
    for (let i = 0; i < len; i++) {
      const sp = this.spilledItems[i];
      this.spilledSpatialGrid.insertPoint(i, sp.lx, sp.lz);
    }
    this.spilledSpatialGridDirty = false;
  }

  /**
   * Resolves and caches a tunnel's Factorio chain-parity role (`'input'` vs `'output'`) and paired
   * partner within `CAPYTORIO_UNDERGROUND_BELT_MAX_SPAN` for the current `topologyRevision`.
   * Even upstream collinear count -> entrance (`'input'`), odd -> exit (`'output'`).
   */
  private resolveTunnelTopology(m: CapytorioMachine, topoRev: number): void {
    if (m._simTopoRev === topoRev) return;
    const tunnelVariant = m.variantItemId ?? 'underground_belt';
    const maxSpan = CAPYTORIO_UNDERGROUND_BELT_MAX_SPAN[tunnelVariant] ?? 5;
    const dx = DIR_DX[m.dir];
    const dz = DIR_DZ[m.dir];

    let upstreamCount = 0;
    let nearestUpstream: CapytorioMachine | null = null;
    let curGx = m.gx;
    let curGz = m.gz;
    for (let hop = 0; hop < 32; hop++) {
      let foundPrev = false;
      for (let dist = 1; dist <= maxSpan; dist++) {
        const prevM = this.getMachineAt(curGx - dx * dist, curGz - dz * dist);
        if (
          prevM &&
          prevM.type === 'tunnel' &&
          prevM.dir === m.dir &&
          (prevM.variantItemId ?? 'underground_belt') === tunnelVariant
        ) {
          if (upstreamCount === 0) nearestUpstream = prevM;
          upstreamCount++;
          curGx = prevM.gx;
          curGz = prevM.gz;
          foundPrev = true;
          break;
        }
      }
      if (!foundPrev) break;
    }

    if ((upstreamCount & 1) === 1) {
      m._cachedTunnelRole = 'output';
      m._cachedTunnelPartner = nearestUpstream;
      m._cachedTunnelExit = null;
      m._cachedTunnelAfterExit = null;
      m._cachedFrontTarget = this.getMachineAt(m.gx + dx, m.gz + dz) ?? null;
      m._simTopoRev = topoRev;
      return;
    }

    let exitFound: CapytorioMachine | null = null;
    let afterFound: CapytorioMachine | null = null;
    for (let dist = 1; dist <= maxSpan; dist++) {
      const exitM = this.getMachineAt(m.gx + dx * dist, m.gz + dz * dist);
      if (
        exitM &&
        exitM.type === 'tunnel' &&
        exitM.dir === m.dir &&
        (exitM.variantItemId ?? 'underground_belt') === tunnelVariant
      ) {
        exitFound = exitM;
        afterFound = this.getMachineAt(exitM.gx + dx, exitM.gz + dz) ?? null;
        break;
      }
    }
    m._cachedTunnelRole = 'input';
    m._cachedTunnelPartner = exitFound;
    m._cachedTunnelExit = exitFound;
    m._cachedTunnelAfterExit = afterFound;
    m._cachedFrontTarget = exitFound ? null : (this.getMachineAt(m.gx + dx, m.gz + dz) ?? null);
    m._simTopoRev = topoRev;
  }

  /** Returns the cached Factorio underground belt role (`'input'` entrance or `'output'` exit) with O(1) memoization. */
  public getTunnelRole(m: CapytorioMachine): 'input' | 'output' {
    if (m.type !== 'tunnel') return 'input';
    this.resolveTunnelTopology(m, this.topologyRevision);
    return m._cachedTunnelRole ?? 'input';
  }

  /** Returns the cached paired underground belt partner (exit for entrance, entrance for exit), or null if unpaired. */
  public getTunnelPartner(m: CapytorioMachine): CapytorioMachine | null {
    if (m.type !== 'tunnel') return null;
    this.resolveTunnelTopology(m, this.topologyRevision);
    return m._cachedTunnelPartner ?? null;
  }

  /**
   * Compiles contiguous 1-to-1 transport belt chains into downstream-to-upstream Transport Lines
   * whenever `topologyRevision` changes. Downstream-first evaluation allows items to propagate
   * seamlessly across adjacent belts in a single tick, while empty or backed-up lines sleep in O(1).
   */
  private ensureBeltTransportLines(topoRev: number): void {
    if (this.beltLinesTopoRev === topoRev) return;
    this.beltLinesTopoRev = topoRev;
    this.beltTransportLines.length = 0;

    // 1. Resolve cached front targets and in-degree for every belt tile
    const belts: CapytorioMachine[] = [];
    const inFeedCount = new Map<number, number>();
    const singleBackFeeder = new Map<number, CapytorioMachine>();

    for (let i = 0; i < this.beltLikeStepList.length; i++) {
      const m = this.beltLikeStepList[i];
      if (m.type !== 'belt') continue;
      belts.push(m);
      m._simBeltLineIdx = -1;

      const ft = this.getMachineAt(m.gx + DIR_DX[m.dir], m.gz + DIR_DZ[m.dir]) ?? null;
      let ftCurve: CapytorioBeltCurveShape = 'straight';
      let continuous = false;
      let frontSplitterSide: 0 | 1 | undefined = undefined;
      if (ft && ft.type === 'belt') {
        ftCurve = this.getCachedBeltCurveShape(ft, topoRev);
        const ftDx = DIR_DX[ft.dir];
        const ftDz = DIR_DZ[ft.dir];
        const ftRightDx = -ftDz;
        const ftRightDz = ftDx;
        const relX = m.gx - ft.gx;
        const relZ = m.gz - ft.gz;
        continuous =
          (relX === -ftDx && relZ === -ftDz) ||
          (ftCurve === 'curve_from_left' && relX === -ftRightDx && relZ === -ftRightDz) ||
          (ftCurve === 'curve_from_right' && relX === ftRightDx && relZ === ftRightDz);
      } else if (ft && ft.type === 'tunnel' && ft.dir === m.dir) {
        this.resolveTunnelTopology(ft, topoRev);
        const ftDx = DIR_DX[ft.dir];
        const ftDz = DIR_DZ[ft.dir];
        if (
          m.gx - ft.gx === -ftDx &&
          m.gz - ft.gz === -ftDz &&
          ft._cachedTunnelRole !== 'output'
        ) {
          continuous = true;
        }
      } else if (ft && ft.type === 'splitter' && ft.dir === m.dir) {
        const ports = this.getSplitterPortsScratch(ft);
        const ftDx = DIR_DX[ft.dir];
        const ftDz = DIR_DZ[ft.dir];
        if (m.gx === ports.leftGx - ftDx && m.gz === ports.leftGz - ftDz) {
          continuous = true;
          frontSplitterSide = 0;
        } else if (m.gx === ports.rightGx - ftDx && m.gz === ports.rightGz - ftDz) {
          continuous = true;
          frontSplitterSide = 1;
        }
      }
      m._cachedFrontTarget = ft;
      m._cachedFrontCurve = ftCurve;
      m._cachedIsContinuousBeltFront = continuous;
      m._cachedFrontSplitterSide = frontSplitterSide;
      m._simTopoRev = topoRev;

      if (continuous && ft && ft.type === 'belt') {
        const nextCount = (inFeedCount.get(ft.id) ?? 0) + 1;
        inFeedCount.set(ft.id, nextCount);
        if (nextCount === 1) {
          singleBackFeeder.set(ft.id, m);
        } else {
          singleBackFeeder.delete(ft.id);
        }
      }
    }

    // 2. Trace chains upstream from each line head (a belt whose front is not a 1-to-1 continuous belt)
    const visited = new Set<number>();
    const traceChain = (head: CapytorioMachine): void => {
      if (visited.has(head.id)) return;
      const lineIdx = this.beltTransportLines.length;
      const tiles: CapytorioMachine[] = [];
      let cur: CapytorioMachine | undefined = head;
      while (cur && !visited.has(cur.id)) {
        visited.add(cur.id);
        cur._simBeltLineIdx = lineIdx;
        tiles.push(cur);
        const back = singleBackFeeder.get(cur.id);
        if (!back || visited.has(back.id)) break;
        cur = back;
      }
      this.beltTransportLines.push({
        tiles,
        sleeping: false,
        idleTicks: 0,
      });
    };

    for (let i = 0; i < belts.length; i++) {
      const m = belts[i];
      const ft = m._cachedFrontTarget;
      const feedsContinuousChain =
        Boolean(m._cachedIsContinuousBeltFront) &&
        ft !== null &&
        ft !== undefined &&
        ft.type === 'belt' &&
        (inFeedCount.get(ft.id) ?? 0) === 1;
      if (!feedsContinuousChain) {
        traceChain(m);
      }
    }
    // Handle pure closed belt loops (no head with non-chain exit)
    for (let i = 0; i < belts.length; i++) {
      const m = belts[i];
      if (!visited.has(m.id)) {
        traceChain(m);
      }
    }
  }

  private stepBeltTransportLines(
    clampedDt: number,
    beltRate: number,
    hasActiveDogs: boolean,
    topoRev: number
  ): { awakeBeltTiles: number; awakeLines: number } {
    this.ensureBeltTransportLines(topoRev);
    let awakeBeltTiles = 0;
    let awakeLines = 0;
    const lines = this.beltTransportLines;

    // Wake all belt lines immediately whenever dog belt-jamming state changes (e.g. jam clears or Peaceful toggles)
    const currentBeltJamCount = this.sausageDogSystem
      ? this.sausageDogSystem.getSnapshot().jammedBeltTileCount
      : 0;
    if (currentBeltJamCount !== this.lastBeltJamCount) {
      this.lastBeltJamCount = currentBeltJamCount;
      for (let li = 0; li < lines.length; li++) {
        lines[li].sleeping = false;
        lines[li].idleTicks = 0;
      }
    }

    for (let li = 0; li < lines.length; li++) {
      const line = lines[li];
      if (
        this.sleepWakeEnabled &&
        line.sleeping &&
        ((li + this.simTickCounter) & 31) !== 0
      ) {
        continue;
      }
      awakeLines++;

      const tiles = line.tiles;
      let lineActive = false;
      for (let ti = 0; ti < tiles.length; ti++) {
        const m = tiles[ti];
        if (m.beltItems.length === 0) continue;
        awakeBeltTiles++;
        if (m.circuitEnabled === false) {
          lineActive = true;
          continue;
        }
        if (hasActiveDogs && this.isMachineBeltTileJammed(m)) {
          lineActive = true;
          continue;
        }
        if (
          hasActiveDogs &&
          m._cachedFrontTarget &&
          this.isMachineBeltTileJammed(m._cachedFrontTarget)
        ) {
          lineActive = true;
        }
        const mTierMult = m.tierMult ?? 1.0;
        let slopeSpeedMult = 1.0;
        if (m.type === 'belt') {
          const slopeRev = this.groundHeightRevision + topoRev * 7;
          if (m._cachedBeltSlopeRev !== slopeRev) {
            const sInfo = this.getBeltTileSlopeInfo(m, this.beltSlopeScratch);
            m._cachedBeltSlopeSpeedMult = sInfo.speedMult;
            m._cachedBeltBucketGrowth01 = sInfo.bucketGrowth01;
            m._cachedBeltSlopeRev = slopeRev;
          }
          slopeSpeedMult = m._cachedBeltSlopeSpeedMult ?? 1.0;
        }
        const tileBeltRate = beltRate * mTierMult * slopeSpeedMult;
        const curveShape = this.getCachedBeltCurveShape(m, topoRev);

        // Sort beltItems highest-progress first (<= 8 items, zero-allocation insertion sort)
        for (let a = 1; a < m.beltItems.length; a++) {
          const cur = m.beltItems[a];
          let b = a - 1;
          while (b >= 0 && m.beltItems[b].progress < cur.progress) {
            m.beltItems[b + 1] = m.beltItems[b];
            b--;
          }
          m.beltItems[b + 1] = cur;
        }

        const frontTarget = m._cachedFrontTarget ?? undefined;
        const frontCurve: CapytorioBeltCurveShape = m._cachedFrontCurve ?? 'straight';
        const isContinuousBeltFront = Boolean(m._cachedIsContinuousBeltFront);

        const arc0 = getBeltLaneArcMeters(curveShape, 0);
        const arc1 = getBeltLaneArcMeters(curveShape, 1);
        const endFlush0 = Math.max(0.5, 1.0 - CAPYTORIO_BELT_HALF_ITEM_M / arc0);
        const endFlush1 = Math.max(0.5, 1.0 - CAPYTORIO_BELT_HALF_ITEM_M / arc1);

        let lane0Max: number;
        let lane1Max: number;
        if (isContinuousBeltFront && frontTarget) {
          const isSplitterFront = frontTarget.type === 'splitter';
          const targetSplitSide: 0 | 1 = m._cachedFrontSplitterSide === 1 ? 1 : 0;
          const frontArc0 = isSplitterFront ? CAPYTORIO_TILE_SIZE : getBeltLaneArcMeters(frontCurve, 0);
          const frontArc1 = isSplitterFront ? CAPYTORIO_TILE_SIZE : getBeltLaneArcMeters(frontCurve, 1);
          const frontCap0 = isSplitterFront ? CAPYTORIO_BELT_ITEMS_PER_LANE : getBeltLaneCapacity(frontCurve, 0);
          const frontCap1 = isSplitterFront ? CAPYTORIO_BELT_ITEMS_PER_LANE : getBeltLaneCapacity(frontCurve, 1);
          let minFront0 = Infinity;
          let minFront1 = Infinity;
          let countFront0 = 0;
          let countFront1 = 0;
          for (let fi = 0; fi < frontTarget.beltItems.length; fi++) {
            const fb = frontTarget.beltItems[fi];
            if (isSplitterFront) {
              const fbSide: 0 | 1 = fb.splitterSide !== undefined ? fb.splitterSide : (fb.lane === 1 ? 1 : 0);
              if (fbSide !== targetSplitSide) continue;
            }
            if ((fb.lane ?? 0) === 0) {
              countFront0++;
              if (fb.progress < minFront0) minFront0 = fb.progress;
            } else {
              countFront1++;
              if (fb.progress < minFront1) minFront1 = fb.progress;
            }
          }
          const tailM0 = minFront0 < Infinity ? minFront0 * frontArc0 : Infinity;
          const tailM1 = minFront1 < Infinity ? minFront1 * frontArc1 : Infinity;
          lane0Max =
            tailM0 < CAPYTORIO_BELT_ITEM_SPACING_M - 1e-4 || countFront0 >= frontCap0
              ? Math.max(0, 1.0 - Math.max(0, CAPYTORIO_BELT_ITEM_SPACING_M - Math.min(tailM0, CAPYTORIO_BELT_ITEM_SPACING_M)) / arc0)
              : 1.0;
          lane1Max =
            tailM1 < CAPYTORIO_BELT_ITEM_SPACING_M - 1e-4 || countFront1 >= frontCap1
              ? Math.max(0, 1.0 - Math.max(0, CAPYTORIO_BELT_ITEM_SPACING_M - Math.min(tailM1, CAPYTORIO_BELT_ITEM_SPACING_M)) / arc1)
              : 1.0;
        } else if (frontTarget) {
          lane0Max = this.computeSideLoadFeederLaneMax(frontTarget, m.gx, m.gz, 0, arc0, endFlush0);
          lane1Max = this.computeSideLoadFeederLaneMax(frontTarget, m.gx, m.gz, 1, arc1, endFlush1);
        } else {
          lane0Max = this.beltEndSpillEnabled ? 1.0 : endFlush0;
          lane1Max = this.beltEndSpillEnabled ? 1.0 : endFlush1;
        }

        const worldStepMeters = clampedDt * tileBeltRate * CAPYTORIO_TILE_SIZE;
        let writeIdx = 0;
        let tileTransferredOut = false;
        let hadSideGlide = false;

        for (let bi = 0; bi < m.beltItems.length; bi++) {
          const bItem = m.beltItems[bi];
          if (bItem.uid === undefined) bItem.uid = this.nextBeltItemUid++;
          const lane: 0 | 1 = bItem.lane === 1 ? 1 : 0;
          const arcMeters = lane === 0 ? arc0 : arc1;
          const endFlush = lane === 0 ? endFlush0 : endFlush1;
          const laneAdvance = worldStepMeters / arcMeters;
          const maxAllow = lane === 0 ? lane0Max : lane1Max;

          const prevProgress = bItem.progress;
          const sameTickTransfer = bItem.sideGlideTick === this.simTickCounter;
          const rawNext = sameTickTransfer ? prevProgress : prevProgress + laneAdvance;
          const wasSideGliding = this.stepBeltItemSideGlide(bItem, worldStepMeters, arcMeters, maxAllow);
          if (wasSideGliding) {
            lineActive = true;
            hadSideGlide = true;
          } else {
            bItem.progress = Math.min(maxAllow, rawNext);
            if (bItem.progress > prevProgress + 1e-5) {
              lineActive = true;
            }
          }

          const stillGliding = bItem.sideGlideX !== undefined;
          if (frontTarget) {
            if (isContinuousBeltFront) {
              const canHandoffWhileGliding =
                !stillGliding ||
                (frontTarget.type === 'belt' &&
                  frontCurve === 'straight' &&
                  frontTarget.dir === m.dir);
              if (
                canHandoffWhileGliding &&
                maxAllow >= 0.999 &&
                (rawNext >= 1.0 || bItem.progress >= 0.995)
              ) {
                const frontArcMeters = getBeltLaneArcMeters(frontCurve, lane);
                const carryoverProg = Math.max(0.002, (rawNext - 1.0) * (arcMeters / frontArcMeters));
                if (
                  this.tryAcceptItemIntoTarget(
                    frontTarget,
                    bItem.item,
                    m.gx,
                    m.gz,
                    lane,
                    carryoverProg,
                    false,
                    bItem.stackCount,
                    bItem.spoilage01
                  )
                ) {
                  const placedItem = frontTarget.beltItems[frontTarget.beltItems.length - 1];
                  if (placedItem && stillGliding) {
                    placedItem.sideGlideX = bItem.sideGlideX;
                    if (bItem.sideGlideZ !== undefined) {
                      placedItem.sideGlideZ = bItem.sideGlideZ;
                    }
                    placedItem.sideGlideTick = this.simTickCounter;
                  }
                  const placedTailMeters = (placedItem ? placedItem.progress : carryoverProg) * frontArcMeters;
                  const afterSeamMax = Math.max(
                    0,
                    1.0 - Math.max(0, CAPYTORIO_BELT_ITEM_SPACING_M - placedTailMeters) / arcMeters
                  );
                  if (lane === 0) {
                    if (afterSeamMax < lane0Max) lane0Max = afterSeamMax;
                  } else {
                    if (afterSeamMax < lane1Max) lane1Max = afterSeamMax;
                  }
                  tileTransferredOut = true;
                  lineActive = true;
                  continue; // Zero-splice removal: omit from writeIdx compaction
                }
              }
            } else if (
              !stillGliding &&
              maxAllow >= endFlush - 0.005 &&
              (rawNext >= endFlush - 0.005 || bItem.progress >= endFlush - 0.005)
            ) {
              const sideRemainM = (1.0 - rawNext) * arcMeters;
              if (
                this.tryAcceptItemIntoTarget(
                  frontTarget,
                  bItem.item,
                  m.gx,
                  m.gz,
                  lane,
                  undefined,
                  false,
                  bItem.stackCount,
                  bItem.spoilage01,
                  sideRemainM
                )
              ) {
                const afterSideMax = this.computeSideLoadFeederLaneMax(
                  frontTarget,
                  m.gx,
                  m.gz,
                  lane,
                  arcMeters,
                  endFlush
                );
                if (lane === 0) {
                  if (afterSideMax < lane0Max) lane0Max = afterSideMax;
                } else {
                  if (afterSideMax < lane1Max) lane1Max = afterSideMax;
                }
                tileTransferredOut = true;
                lineActive = true;
                continue; // Zero-splice removal
              }
            }
          }

          // Open belt end overhang & spill-off when enabled by user option
          if (bItem.progress >= 0.99 && !frontTarget && this.beltEndSpillEnabled) {
            let pushedFromBehind = false;
            for (let k = bi + 1; k < m.beltItems.length; k++) {
              if ((m.beltItems[k].lane === 1 ? 1 : 0) === lane && m.beltItems[k].progress >= 0.65) {
                pushedFromBehind = true;
                break;
              }
            }
            const edgeRate = tileBeltRate * (pushedFromBehind ? 3.2 : 2.1);
            const nextEdge = (bItem.edgeProgress ?? 0) + clampedDt * edgeRate;
            bItem.edgeProgress = nextEdge;
            bItem.squish = 0;
            lineActive = true;
            if (nextEdge >= 1.0) {
              this.spawnSpilledItemFromBelt(m, curveShape, lane, bItem.item, tileBeltRate, pushedFromBehind);
              this.spilledSpatialGridDirty = true;
              tileTransferredOut = true;
              continue; // Zero-splice removal
            }
          } else {
            if ((bItem.edgeProgress ?? 0) > 0) {
              bItem.edgeProgress = Math.max(0, (bItem.edgeProgress ?? 0) - clampedDt * 6.0);
              lineActive = true;
            }
            bItem.squish = 0;
          }

          const minGapProg = CAPYTORIO_BELT_ITEM_SPACING_M / arcMeters;
          const nextLimit = Math.max(0, bItem.progress - minGapProg);
          if (lane === 0) {
            if (nextLimit < lane0Max) lane0Max = nextLimit;
          } else {
            if (nextLimit < lane1Max) lane1Max = nextLimit;
          }
          m.beltItems[writeIdx++] = bItem;
        }
        if (writeIdx !== m.beltItems.length) {
          m.beltItems.length = writeIdx;
        }
        if (tileTransferredOut || hadSideGlide) {
          // Wake upstream & side feeders (e.g. T-merges, drills, inserters) when space opens
          this.wakeNeighborsAroundTile(m.gx, m.gz, 1);
        }
      }

      if (lineActive) {
        line.sleeping = false;
        line.idleTicks = 0;
      } else if (this.sleepWakeEnabled) {
        line.idleTicks++;
        if (line.idleTicks >= 2) {
          line.sleeping = true;
        }
      }
    }
    return { awakeBeltTiles, awakeLines };
  }

  private isContinuousFrontHandoff(
    srcGx: number,
    srcGz: number,
    srcDir: CapytorioDirection,
    target: CapytorioMachine | undefined,
    topoRev: number
  ): { continuous: boolean; curve: CapytorioBeltCurveShape; splitterSide: 0 | 1 } {
    const out = this.continuousHandoffScratch;
    out.continuous = false;
    out.curve = 'straight';
    out.splitterSide = 0;
    if (!target) return out;
    if (target.type === 'belt') {
      const curve = this.getCachedBeltCurveShape(target, topoRev);
      const tDx = DIR_DX[target.dir];
      const tDz = DIR_DZ[target.dir];
      const tRightDx = -tDz;
      const tRightDz = tDx;
      const relX = srcGx - target.gx;
      const relZ = srcGz - target.gz;
      out.continuous =
        (relX === -tDx && relZ === -tDz) ||
        (curve === 'curve_from_left' && relX === -tRightDx && relZ === -tRightDz) ||
        (curve === 'curve_from_right' && relX === tRightDx && relZ === tRightDz);
      out.curve = curve;
      return out;
    }
    if (target.type === 'tunnel' && target.dir === srcDir) {
      this.resolveTunnelTopology(target, topoRev);
      const tDx = DIR_DX[target.dir];
      const tDz = DIR_DZ[target.dir];
      if (
        srcGx - target.gx === -tDx &&
        srcGz - target.gz === -tDz &&
        target._cachedTunnelRole !== 'output'
      ) {
        out.continuous = true;
        return out;
      }
    }
    if (target.type === 'splitter' && target.dir === srcDir) {
      const ports = this.getSplitterPortsScratch(target);
      const tDx = DIR_DX[target.dir];
      const tDz = DIR_DZ[target.dir];
      if (srcGx === ports.leftGx - tDx && srcGz === ports.leftGz - tDz) {
        out.continuous = true;
        out.splitterSide = 0;
        return out;
      }
      if (srcGx === ports.rightGx - tDx && srcGz === ports.rightGz - tDz) {
        out.continuous = true;
        out.splitterSide = 1;
        return out;
      }
    }
    return out;
  }

  private computeContinuousLaneMaxForTarget(
    target: CapytorioMachine,
    targetCurve: CapytorioBeltCurveShape,
    targetSplitSide: 0 | 1,
    lane: 0 | 1,
    srcArcMeters: number
  ): number {
    const isSplitterTarget = target.type === 'splitter';
    const frontArc = isSplitterTarget ? CAPYTORIO_TILE_SIZE : getBeltLaneArcMeters(targetCurve, lane);
    const frontCap = isSplitterTarget
      ? CAPYTORIO_BELT_ITEMS_PER_LANE
      : getBeltLaneCapacity(targetCurve, lane);
    let minFront = Infinity;
    let countFront = 0;
    for (let fi = 0; fi < target.beltItems.length; fi++) {
      const fb = target.beltItems[fi];
      if (isSplitterTarget) {
        const fbSide: 0 | 1 =
          fb.splitterSide !== undefined ? fb.splitterSide : fb.lane === 1 ? 1 : 0;
        if (fbSide !== targetSplitSide) continue;
      }
      if ((fb.lane ?? 0) !== lane) continue;
      countFront++;
      if (fb.progress < minFront) minFront = fb.progress;
    }
    const tailM = minFront < Infinity ? minFront * frontArc : Infinity;
    return tailM < CAPYTORIO_BELT_ITEM_SPACING_M - 1e-4 || countFront >= frontCap
      ? Math.max(
          0,
          1.0 -
            Math.max(0, CAPYTORIO_BELT_ITEM_SPACING_M - Math.min(tailM, CAPYTORIO_BELT_ITEM_SPACING_M)) /
              srcArcMeters
        )
      : 1.0;
  }

  /**
   * Computes the maximum safe progress on a side-loading feeder lane (`0 | 1`) so trailing items
   * stay spaced `>= CAPYTORIO_BELT_ITEM_SPACING_M` behind any lead item currently gliding across
   * the tile seam onto a perpendicular `belt` or `tunnel`. Zero heap allocations.
   */
  private computeSideLoadFeederLaneMax(
    frontTarget: CapytorioMachine,
    srcGx: number,
    srcGz: number,
    feederLane: 0 | 1,
    feederArcMeters: number,
    endFlush: number
  ): number {
    if (frontTarget.type !== 'belt' && frontTarget.type !== 'tunnel') {
      return endFlush;
    }
    const items = frontTarget.beltItems;
    if (items.length === 0) return endFlush;
    const tDx = DIR_DX[frontTarget.dir];
    const tDz = DIR_DZ[frontTarget.dir];
    const rightDx = -tDz;
    const rightDz = tDx;
    const relX = srcGx - frontTarget.gx;
    const relZ = srcGz - frontTarget.gz;
    const isLeftSide = relX === -rightDx && relZ === -rightDz;
    const isRightSide = relX === rightDx && relZ === rightDz;
    if (!isLeftSide && !isRightSide) {
      return endFlush;
    }
    let limit = endFlush;
    for (let i = 0; i < items.length; i++) {
      const fb = items[i];
      const gx = fb.sideGlideX;
      if (gx === undefined) continue;
      if (isLeftSide ? gx >= -1e-4 : gx <= 1e-4) continue;
      if (fb.sideGlideFromLane !== undefined && fb.sideGlideFromLane !== feederLane) continue;
      const absX = gx < 0 ? -gx : gx;
      const equivFeederMeters = feederArcMeters + (BELT_SIDE_GLIDE_SEAM_DIST_M - absX);
      const maxProg = Math.max(
        0,
        (equivFeederMeters - CAPYTORIO_BELT_ITEM_SPACING_M) / feederArcMeters
      );
      if (maxProg < limit) {
        limit = maxProg;
      }
    }
    return limit;
  }

  /**
   * Advances an item's perpendicular side-load glide smoothly at belt speed in two phases while
   * advancing `progress` at full `1.0x` belt speed so side-loading matches full straight-belt
   * single-lane throughput:
   * - Phase 1 (`absX > 0.76m`): rides straight off the feeder lip toward the tile seam (`sideGlideZ`
   *   absorbs the Phase 1 progress delta so visual Z stays locked to the feeder lane).
   * - Phase 2 (`absX <= 0.76m`): glides laterally onto the target belt lane while smoothly
   *   decaying `sideGlideZ` to `0`.
   * Returns `true` while the item had an active glide on this tick. Zero heap allocations.
   */
  private stepBeltItemSideGlide(
    bItem: CapytorioBeltItem,
    worldStepMeters: number,
    arcMeters: number,
    maxAllow: number
  ): boolean {
    const glideX = bItem.sideGlideX;
    if (glideX === undefined || (glideX <= 1e-4 && glideX >= -1e-4)) {
      return false;
    }
    if (bItem.sideGlideTick !== this.simTickCounter) {
      const sign = glideX < 0 ? -1 : 1;
      let absX = glideX < 0 ? -glideX : glideX;
      let remStep = worldStepMeters;

      const prevProg = bItem.progress;
      const nextProg = Math.min(maxAllow, prevProg + worldStepMeters / arcMeters);
      const actualForwardM = nextProg > prevProg ? (nextProg - prevProg) * arcMeters : 0;
      if (nextProg > prevProg) {
        bItem.progress = nextProg;
      }

      if (absX > BELT_SIDE_GLIDE_SEAM_DIST_M) {
        const toSeam = absX - BELT_SIDE_GLIDE_SEAM_DIST_M;
        const phase1Step = remStep <= toSeam ? remStep : toSeam;
        absX -= phase1Step;
        remStep -= phase1Step;
        if (actualForwardM > 0 && worldStepMeters > 1e-9) {
          const phase1ForwardM = actualForwardM * (phase1Step / worldStepMeters);
          bItem.sideGlideZ = (bItem.sideGlideZ ?? 0) + phase1ForwardM;
        }
      }
      if (remStep > 0 && absX > 0) {
        const prevPhase2AbsX = absX;
        const lateralStep = remStep < absX ? remStep : absX;
        const nextAbsX = absX - lateralStep;
        if (bItem.sideGlideZ !== undefined) {
          if (nextAbsX <= 1e-4) {
            bItem.sideGlideZ = undefined;
          } else {
            bItem.sideGlideZ *= nextAbsX / prevPhase2AbsX;
          }
        }
        absX = nextAbsX;
      }
      if (absX <= 1e-4) {
        bItem.sideGlideX = undefined;
        bItem.sideGlideZ = undefined;
        bItem.sideGlideFromLane = undefined;
        bItem.sideGlideTick = undefined;
      } else {
        bItem.sideGlideX = sign * absX;
      }
    }
    return true;
  }

  private stepSplitterMachine(
    m: CapytorioMachine,
    clampedDt: number,
    beltRate: number,
    hasActiveDogs: boolean,
    topoRev: number
  ): void {
    if (m.beltItems.length === 0) return;
    if (hasActiveDogs && this.isMachineBeltTileJammed(m)) return;

    if (m._simTopoRev !== topoRev) {
      const ports = this.getSplitterPortsScratch(m);
      const leftOutM = this.getMachineAt(ports.leftOutGx, ports.leftOutGz) ?? null;
      const rightOutM = this.getMachineAt(ports.rightOutGx, ports.rightOutGz) ?? null;
      m._cachedSplitterLeftOut = leftOutM;
      m._cachedSplitterRightOut = rightOutM;
      m._cachedSplitterLeftGx = ports.leftGx;
      m._cachedSplitterLeftGz = ports.leftGz;
      m._cachedSplitterRightGx = ports.rightGx;
      m._cachedSplitterRightGz = ports.rightGz;
      const leftHandoff = this.isContinuousFrontHandoff(
        ports.leftGx,
        ports.leftGz,
        m.dir,
        leftOutM ?? undefined,
        topoRev
      );
      m._cachedSplitterLeftOutCont = leftHandoff.continuous;
      m._cachedSplitterLeftOutSide = leftHandoff.splitterSide;
      const rightHandoff = this.isContinuousFrontHandoff(
        ports.rightGx,
        ports.rightGz,
        m.dir,
        rightOutM ?? undefined,
        topoRev
      );
      m._cachedSplitterRightOutCont = rightHandoff.continuous;
      m._cachedSplitterRightOutSide = rightHandoff.splitterSide;
      m._simTopoRev = topoRev;
    }

    const leftOut = m._cachedSplitterLeftOut ?? undefined;
    const rightOut = m._cachedSplitterRightOut ?? undefined;
    const leftGx = m._cachedSplitterLeftGx!;
    const leftGz = m._cachedSplitterLeftGz!;
    const rightGx = m._cachedSplitterRightGx!;
    const rightGz = m._cachedSplitterRightGz!;
    const leftCont = Boolean(m._cachedSplitterLeftOutCont);
    const rightCont = Boolean(m._cachedSplitterRightOutCont);
    const leftOutSide: 0 | 1 = m._cachedSplitterLeftOutSide === 1 ? 1 : 0;
    const rightOutSide: 0 | 1 = m._cachedSplitterRightOutSide === 1 ? 1 : 0;
    const leftCurve: CapytorioBeltCurveShape =
      leftCont && leftOut && leftOut.type === 'belt'
        ? this.getCachedBeltCurveShape(leftOut, topoRev)
        : 'straight';
    const rightCurve: CapytorioBeltCurveShape =
      rightCont && rightOut && rightOut.type === 'belt'
        ? this.getCachedBeltCurveShape(rightOut, topoRev)
        : 'straight';

    const mTierMult = m.tierMult ?? 1.0;
    const stepProg = clampedDt * beltRate * mTierMult;
    const minGapProg = CAPYTORIO_BELT_ITEM_SPACING_M / CAPYTORIO_TILE_SIZE;
    const endFlush = Math.max(0.5, 1.0 - CAPYTORIO_BELT_HALF_ITEM_M / CAPYTORIO_TILE_SIZE);
    const filterItem = m.splitterFilterItem ?? null;
    const outPrio = m.splitterOutputPriority ?? 'none';
    const inPrio = m.splitterInputPriority ?? 'none';

    const trackMax = this.splitterTrackMaxScratch;
    const inTrackMax = this.splitterInTrackMaxScratch;
    const trackCount = this.splitterTrackCountScratch;

    for (let s = 0; s < 2; s++) {
      const outTgt = s === 0 ? leftOut : rightOut;
      const isCont = s === 0 ? leftCont : rightCont;
      const outCurve = s === 0 ? leftCurve : rightCurve;
      const outSplitSide: 0 | 1 = s === 0 ? leftOutSide : rightOutSide;
      const outFromGx = s === 0 ? leftGx : rightGx;
      const outFromGz = s === 0 ? leftGz : rightGz;
      for (let l = 0; l < 2; l++) {
        const idx = s * 2 + l;
        trackCount[idx] = 0;
        inTrackMax[idx] = 0.5;
        if (isCont && outTgt) {
          trackMax[idx] = this.computeContinuousLaneMaxForTarget(
            outTgt,
            outCurve,
            outSplitSide,
            l as 0 | 1,
            CAPYTORIO_TILE_SIZE
          );
        } else if (outTgt) {
          trackMax[idx] = this.computeSideLoadFeederLaneMax(
            outTgt,
            outFromGx,
            outFromGz,
            l as 0 | 1,
            CAPYTORIO_TILE_SIZE,
            endFlush
          );
        } else {
          trackMax[idx] = endFlush;
        }
      }
    }

    // Normalize legacy items (from pre-transit saves) and count current per-(side, lane) occupancy
    for (let i = 0; i < m.beltItems.length; i++) {
      const bi = m.beltItems[i];
      if (bi.uid === undefined) bi.uid = this.nextBeltItemUid++;
      const lane: 0 | 1 = bi.lane === 1 ? 1 : 0;
      if (bi.splitterSide === undefined) {
        bi.splitterSide = lane;
      }
      if (bi.splitterRouted === undefined) {
        bi.splitterRouted = bi.progress >= 0.5;
      }
      trackCount[bi.splitterSide * 2 + lane]++;
    }

    // Sort highest progress first (<= 16 items, zero-allocation insertion sort)
    for (let a = 1; a < m.beltItems.length; a++) {
      const cur = m.beltItems[a];
      let b = a - 1;
      while (b >= 0 && m.beltItems[b].progress < cur.progress) {
        m.beltItems[b + 1] = m.beltItems[b];
        b--;
      }
      m.beltItems[b + 1] = cur;
    }

    let transferredOut = false;
    let writeIdx = 0;

    // Pass 1: Advance already-routed items (progress >= 0.50) toward their exit port
    for (let i = 0; i < m.beltItems.length; i++) {
      const bItem = m.beltItems[i];
      if (!bItem.splitterRouted) {
        m.beltItems[writeIdx++] = bItem;
        continue;
      }
      const outSide: 0 | 1 = bItem.splitterSide === 1 ? 1 : 0;
      const lane: 0 | 1 = bItem.lane === 1 ? 1 : 0;
      const tIdx = outSide * 2 + lane;
      const outTgt = outSide === 0 ? leftOut : rightOut;
      const outFromGx = outSide === 0 ? leftGx : rightGx;
      const outFromGz = outSide === 0 ? leftGz : rightGz;
      const isCont = outSide === 0 ? leftCont : rightCont;
      const outCurve = outSide === 0 ? leftCurve : rightCurve;

      const maxAllow = trackMax[tIdx];
      const rawNext = bItem.progress + stepProg;
      bItem.progress = Math.min(maxAllow, rawNext);
      if (bItem.splitterPrevSide !== undefined && bItem.progress >= 0.64) {
        bItem.splitterPrevSide = undefined;
      }

      let exited = false;
      if (outTgt) {
        if (isCont) {
          if (maxAllow >= 0.999 && (rawNext >= 1.0 || bItem.progress >= 0.995)) {
            const frontArcMeters =
              outTgt.type === 'belt' ? getBeltLaneArcMeters(outCurve, lane) : CAPYTORIO_TILE_SIZE;
            const carryoverProg = Math.max(0.002, (rawNext - 1.0) * (CAPYTORIO_TILE_SIZE / frontArcMeters));
            if (
              this.tryAcceptItemIntoTarget(
                outTgt,
                bItem.item,
                outFromGx,
                outFromGz,
                lane,
                carryoverProg,
                false,
                bItem.stackCount,
                bItem.spoilage01
              )
            ) {
              const placedItem = outTgt.beltItems[outTgt.beltItems.length - 1];
              const placedTailMeters = (placedItem ? placedItem.progress : carryoverProg) * frontArcMeters;
              const afterSeamMax = Math.max(
                0,
                1.0 - Math.max(0, CAPYTORIO_BELT_ITEM_SPACING_M - placedTailMeters) / CAPYTORIO_TILE_SIZE
              );
              if (afterSeamMax < trackMax[tIdx]) trackMax[tIdx] = afterSeamMax;
              trackCount[tIdx] = Math.max(0, trackCount[tIdx] - 1);
              transferredOut = true;
              exited = true;
            }
          }
        } else if (
          maxAllow >= endFlush - 0.005 &&
          (rawNext >= endFlush - 0.005 || bItem.progress >= endFlush - 0.005)
        ) {
          const sideRemainM = (1.0 - rawNext) * CAPYTORIO_TILE_SIZE;
          if (
            this.tryAcceptItemIntoTarget(
              outTgt,
              bItem.item,
              outFromGx,
              outFromGz,
              lane,
              undefined,
              false,
              bItem.stackCount,
              bItem.spoilage01,
              sideRemainM
            )
          ) {
            const afterSideMax = this.computeSideLoadFeederLaneMax(
              outTgt,
              outFromGx,
              outFromGz,
              lane,
              CAPYTORIO_TILE_SIZE,
              endFlush
            );
            if (afterSideMax < trackMax[tIdx]) trackMax[tIdx] = afterSideMax;
            trackCount[tIdx] = Math.max(0, trackCount[tIdx] - 1);
            transferredOut = true;
            exited = true;
          }
        }
      }

      if (!exited) {
        const nextLimit = Math.max(0, bItem.progress - minGapProg);
        if (nextLimit < trackMax[tIdx]) trackMax[tIdx] = nextLimit;
        m.beltItems[writeIdx++] = bItem;
      }
    }
    m.beltItems.length = writeIdx;

    // Pass 2: Advance unrouted items inside the entrance half (progress 0.0 -> 0.50) and route at midpoint
    const firstInputSide: 0 | 1 =
      inPrio === 'right'
        ? 1
        : inPrio === 'left'
          ? 0
          : ((m.splitterInputToggle ?? 0) & 1) === 1
            ? 1
            : 0;
    let routedAnyFromInput = false;
    for (let sidePass = 0; sidePass < 2; sidePass++) {
      const targetInSide: 0 | 1 = sidePass === 0 ? firstInputSide : firstInputSide === 0 ? 1 : 0;
      for (let i = 0; i < m.beltItems.length; i++) {
        const bItem = m.beltItems[i];
        if (bItem.splitterRouted) continue;
        const inSide: 0 | 1 = bItem.splitterSide === 1 ? 1 : 0;
        if (inSide !== targetInSide) continue;
        const lane: 0 | 1 = bItem.lane === 1 ? 1 : 0;
        const inIdx = inSide * 2 + lane;
        const rawNext = bItem.progress + stepProg;

        if (rawNext >= 0.5 && inTrackMax[inIdx] >= 0.495) {
          let routedSide: -1 | 0 | 1 = -1;
          if (filterItem) {
            const filterSideIsRight = outPrio === 'right';
            const wantsRight = bItem.item === filterItem ? filterSideIsRight : !filterSideIsRight;
            const candSide: 0 | 1 = wantsRight ? 1 : 0;
            const candIdx = candSide * 2 + lane;
            const candTgt = candSide === 0 ? leftOut : rightOut;
            const roomOk =
              candTgt !== undefined &&
              trackMax[candIdx] >= 0.495 &&
              (candSide === inSide || trackCount[candIdx] < CAPYTORIO_BELT_ITEMS_PER_LANE);
            if (roomOk) {
              routedSide = candSide;
            }
          } else {
            const tryRightFirst =
              outPrio === 'right'
                ? true
                : outPrio === 'left'
                  ? false
                  : (m.splitterToggle & 1) === 1;
            for (let attempt = 0; attempt < 2; attempt++) {
              const useRight = attempt === 0 ? tryRightFirst : !tryRightFirst;
              const candSide: 0 | 1 = useRight ? 1 : 0;
              const candIdx = candSide * 2 + lane;
              const candTgt = candSide === 0 ? leftOut : rightOut;
              if (!candTgt) continue;
              const roomOk =
                trackMax[candIdx] >= 0.495 &&
                (candSide === inSide || trackCount[candIdx] < CAPYTORIO_BELT_ITEMS_PER_LANE);
              if (roomOk) {
                routedSide = candSide;
                if (outPrio === 'none') {
                  m.splitterToggle = useRight ? 0 : 1;
                }
                break;
              }
            }
          }

          if (routedSide !== -1) {
            const outIdx = routedSide * 2 + lane;
            if (routedSide !== inSide) {
              trackCount[inIdx] = Math.max(0, trackCount[inIdx] - 1);
              trackCount[outIdx]++;
              bItem.splitterPrevSide = inSide;
            } else {
              bItem.splitterPrevSide = undefined;
            }
            bItem.splitterSide = routedSide;
            bItem.splitterRouted = true;
            bItem.progress = Math.min(trackMax[outIdx], rawNext);
            const nextOutLimit = Math.max(0, bItem.progress - minGapProg);
            if (nextOutLimit < trackMax[outIdx]) trackMax[outIdx] = nextOutLimit;
            routedAnyFromInput = true;
            continue;
          }
        }

        const clampedIn = Math.min(0.495, inTrackMax[inIdx], rawNext);
        bItem.progress = clampedIn;
        const nextInLimit = Math.max(0, bItem.progress - minGapProg);
        if (nextInLimit < inTrackMax[inIdx]) inTrackMax[inIdx] = nextInLimit;
      }
    }

    if (routedAnyFromInput && inPrio === 'none') {
      m.splitterInputToggle = firstInputSide === 1 ? 0 : 1;
    }
    if (transferredOut || routedAnyFromInput) {
      this.wakeMachineAndNeighbors(m);
    }
  }

  private stepTunnelMachine(
    m: CapytorioMachine,
    clampedDt: number,
    beltRate: number,
    hasActiveDogs: boolean,
    topoRev: number
  ): void {
    if (m._simTunnelSteppedTick === this.simTickCounter) return;
    this.resolveTunnelTopology(m, topoRev);

    // Downstream-first guarantee: always step paired exit tunnel before its entrance tunnel
    const exitTunnel = m._cachedTunnelExit ?? null;
    if (exitTunnel && exitTunnel._simTunnelSteppedTick !== this.simTickCounter) {
      this.stepTunnelMachine(exitTunnel, clampedDt, beltRate, hasActiveDogs, topoRev);
    }
    m._simTunnelSteppedTick = this.simTickCounter;

    if (m.circuitEnabled === false) return;
    if (m.beltItems.length === 0) return;
    if (hasActiveDogs && this.isMachineBeltTileJammed(m)) return;

    const mTierMult = m.tierMult ?? 1.0;
    const stepProg = clampedDt * beltRate * mTierMult;
    const minGapProg = CAPYTORIO_BELT_ITEM_SPACING_M / CAPYTORIO_TILE_SIZE;
    const endFlush = Math.max(0.5, 1.0 - CAPYTORIO_BELT_HALF_ITEM_M / CAPYTORIO_TILE_SIZE);

    let transferTarget: CapytorioMachine | undefined;
    let isContinuousTransfer = false;
    let targetCurve: CapytorioBeltCurveShape = 'straight';
    let targetSplitSide: 0 | 1 = 0;

    if (exitTunnel) {
      transferTarget = exitTunnel;
      isContinuousTransfer = true;
    } else {
      transferTarget = m._cachedFrontTarget ?? undefined;
      if (transferTarget) {
        const handoff = this.isContinuousFrontHandoff(m.gx, m.gz, m.dir, transferTarget, topoRev);
        isContinuousTransfer = handoff.continuous;
        targetCurve = handoff.curve;
        targetSplitSide = handoff.splitterSide;
      }
    }

    // Compute per-lane ceilings independently so one blocked lane NEVER stalls the opposite lane
    let lane0Max: number;
    let lane1Max: number;
    if (isContinuousTransfer && transferTarget) {
      lane0Max = this.computeContinuousLaneMaxForTarget(
        transferTarget,
        targetCurve,
        targetSplitSide,
        0,
        CAPYTORIO_TILE_SIZE
      );
      lane1Max = this.computeContinuousLaneMaxForTarget(
        transferTarget,
        targetCurve,
        targetSplitSide,
        1,
        CAPYTORIO_TILE_SIZE
      );
    } else if (transferTarget) {
      lane0Max = this.computeSideLoadFeederLaneMax(
        transferTarget,
        m.gx,
        m.gz,
        0,
        CAPYTORIO_TILE_SIZE,
        endFlush
      );
      lane1Max = this.computeSideLoadFeederLaneMax(
        transferTarget,
        m.gx,
        m.gz,
        1,
        CAPYTORIO_TILE_SIZE,
        endFlush
      );
    } else {
      lane0Max = endFlush;
      lane1Max = endFlush;
    }

    // Sort highest progress first (<= 8 items, zero-allocation insertion sort)
    for (let a = 1; a < m.beltItems.length; a++) {
      const cur = m.beltItems[a];
      let b = a - 1;
      while (b >= 0 && m.beltItems[b].progress < cur.progress) {
        m.beltItems[b + 1] = m.beltItems[b];
        b--;
      }
      m.beltItems[b + 1] = cur;
    }

    const worldStepMeters = stepProg * CAPYTORIO_TILE_SIZE;
    let writeIdx = 0;
    let transferredOut = false;
    let hadSideGlide = false;
    for (let bi = 0; bi < m.beltItems.length; bi++) {
      const bItem = m.beltItems[bi];
      if (bItem.uid === undefined) bItem.uid = this.nextBeltItemUid++;
      const lane: 0 | 1 = bItem.lane === 1 ? 1 : 0;
      const maxAllow = lane === 0 ? lane0Max : lane1Max;

      const prevProgress = bItem.progress;
      const sameTickTransfer = bItem.sideGlideTick === this.simTickCounter;
      const rawNext = sameTickTransfer ? prevProgress : prevProgress + stepProg;
      if (this.stepBeltItemSideGlide(bItem, worldStepMeters, CAPYTORIO_TILE_SIZE, maxAllow)) {
        hadSideGlide = true;
      } else {
        bItem.progress = Math.min(maxAllow, rawNext);
      }

      const stillGliding = bItem.sideGlideX !== undefined;
      if (transferTarget) {
        if (isContinuousTransfer) {
          const canHandoffWhileGliding =
            !stillGliding ||
            (transferTarget.type === 'belt' &&
              targetCurve === 'straight' &&
              transferTarget.dir === m.dir);
          if (
            canHandoffWhileGliding &&
            maxAllow >= 0.999 &&
            (rawNext >= 1.0 || bItem.progress >= 0.995)
          ) {
            const frontArcMeters =
              transferTarget.type === 'belt'
                ? getBeltLaneArcMeters(targetCurve, lane)
                : CAPYTORIO_TILE_SIZE;
            const carryoverProg = Math.max(0.002, (rawNext - 1.0) * (CAPYTORIO_TILE_SIZE / frontArcMeters));
            if (
              this.tryAcceptItemIntoTarget(
                transferTarget,
                bItem.item,
                m.gx,
                m.gz,
                lane,
                carryoverProg,
                false,
                bItem.stackCount,
                bItem.spoilage01
              )
            ) {
              const placedItem = transferTarget.beltItems[transferTarget.beltItems.length - 1];
              if (placedItem && stillGliding) {
                placedItem.sideGlideX = bItem.sideGlideX;
                if (bItem.sideGlideZ !== undefined) {
                  placedItem.sideGlideZ = bItem.sideGlideZ;
                }
                placedItem.sideGlideTick = this.simTickCounter;
              }
              const placedTailMeters = (placedItem ? placedItem.progress : carryoverProg) * frontArcMeters;
              const afterSeamMax = Math.max(
                0,
                1.0 - Math.max(0, CAPYTORIO_BELT_ITEM_SPACING_M - placedTailMeters) / CAPYTORIO_TILE_SIZE
              );
              if (lane === 0) {
                if (afterSeamMax < lane0Max) lane0Max = afterSeamMax;
              } else {
                if (afterSeamMax < lane1Max) lane1Max = afterSeamMax;
              }
              transferredOut = true;
              continue;
            }
          }
        } else if (
          !stillGliding &&
          maxAllow >= endFlush - 0.005 &&
          (rawNext >= endFlush - 0.005 || bItem.progress >= endFlush - 0.005)
        ) {
          const sideRemainM = (1.0 - rawNext) * CAPYTORIO_TILE_SIZE;
          if (
            this.tryAcceptItemIntoTarget(
              transferTarget,
              bItem.item,
              m.gx,
              m.gz,
              lane,
              undefined,
              false,
              bItem.stackCount,
              bItem.spoilage01,
              sideRemainM
            )
          ) {
            const afterSideMax = this.computeSideLoadFeederLaneMax(
              transferTarget,
              m.gx,
              m.gz,
              lane,
              CAPYTORIO_TILE_SIZE,
              endFlush
            );
            if (lane === 0) {
              if (afterSideMax < lane0Max) lane0Max = afterSideMax;
            } else {
              if (afterSideMax < lane1Max) lane1Max = afterSideMax;
            }
            transferredOut = true;
            continue;
          }
        }
      }

      const nextLimit = Math.max(0, bItem.progress - minGapProg);
      if (lane === 0) {
        if (nextLimit < lane0Max) lane0Max = nextLimit;
      } else {
        if (nextLimit < lane1Max) lane1Max = nextLimit;
      }
      m.beltItems[writeIdx++] = bItem;
    }
    if (writeIdx !== m.beltItems.length) {
      m.beltItems.length = writeIdx;
    }
    if (transferredOut || hadSideGlide) {
      this.wakeNeighborsAroundTile(m.gx, m.gz, 1);
      if (m._cachedTunnelRole === 'output' && m._cachedTunnelPartner) {
        this.wakeMachine(m._cachedTunnelPartner);
      }
    }
  }

  public getMachineListReadonly(): readonly CapytorioMachine[] {
    this.ensureMachineList();
    return this.machineStepList;
  }

  private computeCraftingFluidOutputScale(m: CapytorioMachine): number {
    if (m.type !== 'assembler' && m.variantItemId !== 'fusion_reactor' && m.variantItemId !== 'fusion_generator') {
      return 1;
    }
    const baseTier = m.tierMult ?? 1;
    const qualityMult = getCapytorioQualityInfo(m.quality).statMultiplier;
    const mods = this.computeMachineModuleModifiers(m, _moduleModScratch);
    const effectiveSpeed = Math.max(0.2, baseTier * qualityMult * mods.speedMult);
    const rec = m.recipeId ? RECIPE_BY_ID.get(m.recipeId) : undefined;
    const machineBaseProd = getCapytorioMachineBaseProductivity(m.variantItemId);
    const recipeTechProd = rec ? this.getRecipeProductivityBonus(rec.id) : 0;
    const prodBonus =
      rec && rec.allowProductivity === true
        ? Math.min(
            MAX_RECIPE_PRODUCTIVITY_BONUS,
            mods.prodBonus + machineBaseProd + recipeTechProd
          )
        : 0;
    return Math.max(1, effectiveSpeed * (1 + prodBonus));
  }

  public ensureFluidNetworkSynced(): void {
    this.fluidNetwork.setSurfacePlanetId(this.surfaceId);
    const topoDirty =
      this.topologyRevision !== this.lastFluidTopologyRevision || this.fluidNetwork.isDirty();
    const needsScaleScan = topoDirty || this.simTickCounter !== this.lastFluidScaleCheckTick;
    if (!needsScaleScan) {
      return;
    }
    this.ensureMachineList();
    let scaleChanged = false;
    for (let i = 0; i < this.machineStepList.length; i++) {
      const m = this.machineStepList[i];
      if (m.type === 'assembler' || m.variantItemId === 'fusion_reactor' || m.variantItemId === 'fusion_generator') {
        const nextScale = Math.round(this.computeCraftingFluidOutputScale(m) * 100) * 0.01;
        if (Math.abs((m.fluidOutputScale ?? 1) - nextScale) > 0.05) {
          m.fluidOutputScale = nextScale;
          scaleChanged = true;
        }
      }
    }
    this.lastFluidScaleCheckTick = this.simTickCounter;
    if (scaleChanged || topoDirty) {
      this.fluidNetwork.rebuild(this.machineStepList);
      this.lastFluidTopologyRevision = this.topologyRevision;
    }
  }

  public ensureHeatNetworkSynced(): void {
    this.ensureMachineList();
    if (this.heatNetwork.isDirty()) {
      this.heatNetwork.syncFromMachines(this.machineStepList);
    }
  }

  private recomputePowerMetrics(dt: number = 0): void {
    this.ensureMachineList();
    const genBonus = this.getGeneratorPowerBonusMultiplier();
    const biofluxUnlocked = genBonus > 1.001;

    if (
      this.powerDirty ||
      this.topologyRevision !== this.lastPowerTopologyRevision ||
      this.electricNetwork.isDirty()
    ) {
      this.electricNetwork.markDirty();
    }

    let activeGenerators = 0;
    for (let i = 0; i < this.machineStepList.length; i++) {
      const m = this.machineStepList[i];
      if (m.type === 'generator' && (!isCapytorioFuelGenerator(m) || m.fuelTimer > 0)) {
        activeGenerators++;
      }
    }

    if (this.surfaceId.startsWith('space_platform')) {
      // Factorio 2.0 authentic Space Platform conductive hull: unified platform-wide electric grid (no poles needed)
      let supplyMw = 0;
      let demandMw = 0;
      for (let i = 0; i < this.machineStepList.length; i++) {
        const m = this.machineStepList[i];
        if (m.type === 'generator') {
          supplyMw += getCapytorioMachinePowerSupplyMw(m, genBonus, this.solarOutput01);
        }
        const baseDemand = getCapytorioMachineBasePowerDemandMw(m);
        if (baseDemand > 0) {
          demandMw += baseDemand * this.getMachinePowerDemandMult(m);
        }
      }
      const sat = demandMw <= 1e-6 ? (supplyMw > 0 ? 1 : 0) : Math.min(1, supplyMw / demandMw);
      let unpowered = 0;
      for (let i = 0; i < this.machineStepList.length; i++) {
        const m = this.machineStepList[i];
        m.powerNetworkId = 1;
        if (doesCapytorioMachineRequireElectricPower(m)) {
          m.powerSatisfaction01 = sat;
          if (sat < 0.05) unpowered++;
        } else {
          m.powerSatisfaction01 = 1;
        }
      }
      this.powerSupplyMw = Math.round(supplyMw * 1000) / 1000;
      this.powerDemandMw = Math.round(demandMw * 1000) / 1000;
      this.powerEfficiency = Math.round(sat * 1000) / 1000;
      this.unpoweredMachineCount = unpowered;
      this.electricNetwork.recordConductiveHullTelemetry(
        this.machineStepList,
        genBonus,
        this.solarOutput01,
        this.getMachinePowerDemandMult,
        sat,
        supplyMw,
        demandMw
      );
      this.lastPowerTopologyRevision = this.topologyRevision;
      this.lastPowerBiofluxUnlocked = biofluxUnlocked;
      this.lastActiveGeneratorCount = activeGenerators;
      this.powerDirty = false;
      return;
    }

    this.electricNetwork.step(
      dt,
      this.machineStepList,
      genBonus,
      this.solarOutput01,
      this.getMachinePowerDemandMult,
      this.ufoDockedOnLandingPad,
      this.circuitNetwork.getCopperWireLinks()
    );

    this.powerSupplyMw = Math.round(this.electricNetwork.summarySupplyMw * 1000) / 1000;
    this.powerDemandMw = Math.round(this.electricNetwork.summaryDemandMw * 1000) / 1000;
    this.powerEfficiency = Math.round(this.electricNetwork.summarySatisfaction01 * 1000) / 1000;
    this.unpoweredMachineCount = this.electricNetwork.unpoweredMachineCount;
    this.lastPowerTopologyRevision = this.topologyRevision;
    this.lastPowerBiofluxUnlocked = biofluxUnlocked;
    this.lastActiveGeneratorCount = activeGenerators;
    this.powerDirty = false;
  }

  private isBeltLaneProgressClear(
    target: CapytorioMachine,
    lane: 0 | 1,
    cand: number,
    minAcceptGapProg: number
  ): boolean {
    for (let i = 0; i < target.beltItems.length; i++) {
      const existing = target.beltItems[i];
      if ((existing.lane ?? 0) !== lane) continue;
      if (Math.abs(existing.progress - cand) < minAcceptGapProg) {
        return false;
      }
    }
    return true;
  }

  private tryAcceptItemIntoTarget(
    target: CapytorioMachine,
    item: CapytorioItemId,
    fromGx: number,
    fromGz: number,
    preferredLane?: 0 | 1,
    initialProgress?: number,
    isInserterDrop: boolean = false,
    stackCount?: number,
    spoilage01?: number,
    sideLoadRemainMeters?: number
  ): boolean {
    const accepted = this.tryAcceptItemIntoTargetCore(
      target,
      item,
      fromGx,
      fromGz,
      preferredLane,
      initialProgress,
      isInserterDrop,
      stackCount,
      spoilage01,
      sideLoadRemainMeters
    );
    if (accepted) {
      this.wakeMachineAndNeighbors(target);
    }
    return accepted;
  }

  private tryAcceptItemIntoTargetCore(
    target: CapytorioMachine,
    item: CapytorioItemId,
    fromGx: number,
    fromGz: number,
    preferredLane?: 0 | 1,
    initialProgress?: number,
    isInserterDrop: boolean = false,
    stackCount?: number,
    spoilage01?: number,
    sideLoadRemainMeters?: number
  ): boolean {
    const clampedStack =
      typeof stackCount === 'number' && stackCount > 1
        ? Math.min(4, Math.floor(stackCount))
        : undefined;
    if (target.type === 'splitter') {
      if (this.isMachineBeltTileJammed(target)) return false;
      const maxSplitterItems = CAPYTORIO_BELT_MAX_ITEMS_PER_TILE * 2;
      if (target.beltItems.length >= maxSplitterItems) return false;
      const ports = this.getSplitterPortsScratch(target);
      const tDx = DIR_DX[target.dir];
      const tDz = DIR_DZ[target.dir];
      const leftInGx = ports.leftGx - tDx;
      const leftInGz = ports.leftGz - tDz;
      const rightInGx = ports.rightGx - tDx;
      const rightInGz = ports.rightGz - tDz;
      const isLeftBehind = fromGx === leftInGx && fromGz === leftInGz;
      const isRightBehind = fromGx === rightInGx && fromGz === rightInGz;
      // Reject head-on belt feed into the front exit ports of a splitter
      if (
        !isInserterDrop &&
        ((fromGx === ports.leftOutGx && fromGz === ports.leftOutGz) ||
          (fromGx === ports.rightOutGx && fromGz === ports.rightOutGz))
      ) {
        return false;
      }

      let side: 0 | 1;
      if (isRightBehind) {
        side = 1;
      } else if (isLeftBehind) {
        side = 0;
      } else {
        const distLeftSq =
          (fromGx - ports.leftGx) * (fromGx - ports.leftGx) +
          (fromGz - ports.leftGz) * (fromGz - ports.leftGz);
        const distRightSq =
          (fromGx - ports.rightGx) * (fromGx - ports.rightGx) +
          (fromGz - ports.rightGz) * (fromGz - ports.rightGz);
        if (distRightSq < distLeftSq) {
          side = 1;
        } else if (distLeftSq < distRightSq) {
          side = 0;
        } else {
          side = preferredLane === 1 ? 1 : 0;
        }
      }

      const primaryLane: 0 | 1 =
        preferredLane === 0 || preferredLane === 1
          ? preferredLane
          : ((target.splitterInputToggle ?? 0) & 1) === 1
            ? 1
            : 0;
      const allowAltLane = !isInserterDrop && preferredLane === undefined;
      const minGapProg = CAPYTORIO_BELT_ITEM_SPACING_M / CAPYTORIO_TILE_SIZE;
      const minAcceptGapProg = (CAPYTORIO_BELT_ITEM_SPACING_M * 0.96) / CAPYTORIO_TILE_SIZE;
      const isInlineBehind = isLeftBehind || isRightBehind;

      for (let attempt = 0; attempt < (allowAltLane ? 2 : 1); attempt++) {
        const lane: 0 | 1 = attempt === 0 ? primaryLane : primaryLane === 0 ? 1 : 0;
        let trackCount = 0;
        let minExistingProg = Infinity;
        for (let i = 0; i < target.beltItems.length; i++) {
          const existing = target.beltItems[i];
          const exSide: 0 | 1 =
            existing.splitterSide !== undefined
              ? existing.splitterSide
              : existing.lane === 1
                ? 1
                : 0;
          if (exSide !== side || (existing.lane ?? 0) !== lane) continue;
          trackCount++;
          if (existing.progress < minExistingProg) {
            minExistingProg = existing.progress;
          }
        }
        if (trackCount >= CAPYTORIO_BELT_ITEMS_PER_LANE) continue;

        let chosenProgress = -1;
        if (isInlineBehind && initialProgress !== undefined && Number.isFinite(initialProgress)) {
          if (minExistingProg < minAcceptGapProg) continue;
          let prog = Math.max(0.002, Math.min(0.24, initialProgress));
          if (minExistingProg < Infinity) {
            prog = Math.max(0.002, Math.min(prog, minExistingProg - minGapProg));
          }
          chosenProgress = prog;
        } else {
          // FFF-442 Splitter Input Rule: inserter drops ALWAYS enter pre-midpoint (progress < 0.5,
          // splitterRouted = false) on the approached input half so every item passes through
          // splitter filter & output-priority routing.
          const cand0 = isInserterDrop ? 0.22 : isInlineBehind ? 0.06 : 0.22;
          const cand1 = isInserterDrop ? 0.06 : isInlineBehind ? 0.002 : 0.08;
          const cand2 = isInserterDrop ? 0.38 : -1;
          const candCount = cand2 >= 0 ? 3 : 2;
          for (let ci = 0; ci < candCount; ci++) {
            const cand = ci === 0 ? cand0 : ci === 1 ? cand1 : cand2;
            let blocked = false;
            for (let i = 0; i < target.beltItems.length; i++) {
              const existing = target.beltItems[i];
              const exSide: 0 | 1 =
                existing.splitterSide !== undefined
                  ? existing.splitterSide
                  : existing.lane === 1
                    ? 1
                    : 0;
              if (exSide !== side || (existing.lane ?? 0) !== lane) continue;
              if (Math.abs(existing.progress - cand) < minAcceptGapProg) {
                blocked = true;
                break;
              }
            }
            if (!blocked) {
              chosenProgress = cand;
              break;
            }
          }
        }

        if (chosenProgress >= 0) {
          if (preferredLane === undefined) {
            target.splitterInputToggle = ((target.splitterInputToggle ?? 0) + 1) & 1;
          }
          target.beltItems.push({
            uid: this.nextBeltItemUid++,
            item,
            progress: isInserterDrop ? Math.min(0.45, chosenProgress) : chosenProgress,
            lane,
            splitterSide: side,
            splitterRouted: false,
            squish: 0,
            edgeProgress: 0,
            ...(clampedStack ? { stackCount: clampedStack } : {}),
            ...(spoilage01 !== undefined ? { spoilage01 } : {}),
          });
          return true;
        }
      }
      return false;
    }

    if (target.type === 'belt' || target.type === 'tunnel') {
      if (this.isMachineBeltTileJammed(target)) return false;
      if (target.beltItems.length >= CAPYTORIO_BELT_MAX_ITEMS_PER_TILE) return false;
      const tDx = DIR_DX[target.dir];
      const tDz = DIR_DZ[target.dir];
      const relX = fromGx - target.gx;
      const relZ = fromGz - target.gz;

      let tunnelRole: 'input' | 'output' = 'input';
      let isPairedTunnelHandoff = false;
      if (target.type === 'tunnel') {
        this.resolveTunnelTopology(target, this.topologyRevision);
        tunnelRole = target._cachedTunnelRole ?? 'input';
        const partner = target._cachedTunnelPartner;
        isPairedTunnelHandoff = Boolean(
          tunnelRole === 'output' && partner && partner.gx === fromGx && partner.gz === fromGz
        );
      }

      // Reject head-on belt-to-belt feed into the front exit of an opposing belt or tunnel
      if (!isInserterDrop && !isPairedTunnelHandoff && relX === tDx && relZ === tDz) {
        return false;
      }
      const rightDx = -tDz;
      const rightDz = tDx;

      const isInlineBehind = isPairedTunnelHandoff || (relX === -tDx && relZ === -tDz);
      const isLeftSide = !isPairedTunnelHandoff && relX === -rightDx && relZ === -rightDz;
      const isRightSide = !isPairedTunnelHandoff && relX === rightDx && relZ === rightDz;

      // Surface belts cannot push straight through the closed rear bulkhead of a paired exit underground belt
      if (
        !isInserterDrop &&
        !isPairedTunnelHandoff &&
        target.type === 'tunnel' &&
        tunnelRole === 'output' &&
        isInlineBehind
      ) {
        return false;
      }

      const targetCurve = target.type === 'belt' ? getBeltCurveShape(this.occupancyGrid, target) : 'straight';
      const isCurveEntry =
        (targetCurve === 'curve_from_left' && isLeftSide) ||
        (targetCurve === 'curve_from_right' && isRightSide);
      const isContinuousEntry =
        (target.type === 'belt' && (isInlineBehind || isCurveEntry)) ||
        (target.type === 'tunnel' && (isPairedTunnelHandoff || (isInlineBehind && tunnelRole !== 'output')));

      let primaryLane: 0 | 1;
      if (isInserterDrop && (preferredLane === 0 || preferredLane === 1)) {
        // FFF-442 explicit inserter lane targeting (far/near on perpendicular, right/left on parallel)
        primaryLane = preferredLane;
      } else if (isInserterDrop && (isLeftSide || isRightSide)) {
        // Canonical Factorio rule: inserters drop onto the FAR lane of perpendicular belts
        primaryLane = isLeftSide ? 1 : 0;
      } else if (!isCurveEntry && isLeftSide) {
        primaryLane = 0;
      } else if (!isCurveEntry && isRightSide) {
        primaryLane = 1;
      } else if (preferredLane === 0 || preferredLane === 1) {
        primaryLane = preferredLane;
      } else if (target.type === 'belt') {
        primaryLane = (target.splitterToggle & 1) as 0 | 1;
        target.splitterToggle = (target.splitterToggle + 1) & 1;
      } else {
        primaryLane = 0;
      }

      const fallbackLane: 0 | 1 = primaryLane === 0 ? 1 : 0;
      const allowAltLane =
        !isInserterDrop && !isCurveEntry && !isLeftSide && !isRightSide && preferredLane === undefined;

      for (let attempt = 0; attempt < (allowAltLane ? 2 : 1); attempt++) {
        const lane: 0 | 1 = attempt === 0 ? primaryLane : fallbackLane;
        const arcMeters = target.type === 'belt' ? getBeltLaneArcMeters(targetCurve, lane) : CAPYTORIO_TILE_SIZE;
        const laneCap = target.type === 'belt' ? getBeltLaneCapacity(targetCurve, lane) : CAPYTORIO_BELT_ITEMS_PER_LANE;
        const minGapProg = CAPYTORIO_BELT_ITEM_SPACING_M / arcMeters;
        const minAcceptGapProg = (CAPYTORIO_BELT_ITEM_SPACING_M * 0.96) / arcMeters;
        const halfItemProg = CAPYTORIO_BELT_HALF_ITEM_M / arcMeters;
        const endFlushProg = Math.max(0.5, 1.0 - halfItemProg);

        let laneCount = 0;
        let minExistingProg = Infinity;
        for (let i = 0; i < target.beltItems.length; i++) {
          const existing = target.beltItems[i];
          if ((existing.lane ?? 0) !== lane) continue;
          laneCount++;
          if (existing.progress < minExistingProg) {
            minExistingProg = existing.progress;
          }
        }
        if (laneCount >= laneCap) continue;

        if (isContinuousEntry) {
          if (initialProgress !== undefined && Number.isFinite(initialProgress)) {
            if (minExistingProg < minAcceptGapProg) continue;
            let progress = Math.max(0.002, Math.min(0.24, initialProgress));
            if (minExistingProg < Infinity) {
              progress = Math.max(0.002, Math.min(progress, minExistingProg - minGapProg));
            }
            target.beltItems.push({
              uid: this.nextBeltItemUid++,
              item,
              progress,
              lane,
              squish: 0,
              edgeProgress: 0,
              ...(clampedStack ? { stackCount: clampedStack } : {}),
              ...(spoilage01 !== undefined ? { spoilage01 } : {}),
            });
            return true;
          }

          const inlineProg = Math.min(0.18, halfItemProg);
          let blocked = false;
          for (let i = 0; i < target.beltItems.length; i++) {
            const existing = target.beltItems[i];
            if ((existing.lane ?? 0) !== lane) continue;
            if (Math.abs(existing.progress - inlineProg) < minAcceptGapProg) {
              blocked = true;
              break;
            }
          }
          if (!blocked) {
            target.beltItems.push({
              uid: this.nextBeltItemUid++,
              item,
              progress: inlineProg,
              lane,
              squish: 0,
              edgeProgress: 0,
              ...(clampedStack ? { stackCount: clampedStack } : {}),
              ...(spoilage01 !== undefined ? { spoilage01 } : {}),
            });
            return true;
          }
          continue;
        }

        let chosenProgress = -1;
        const isPerpBeltSideLoad =
          !isInserterDrop &&
          (isLeftSide || isRightSide) &&
          (preferredLane === 0 || preferredLane === 1);
        if (isPerpBeltSideLoad) {
          // Physical lane-aligned perpendicular side-loading:
          // - Feeder's downstream lane enters at 0.5 + BELT_LANE_OFFSET_M / TILE_SIZE (~0.696)
          // - Feeder's upstream lane enters at 0.5 - BELT_LANE_OFFSET_M / TILE_SIZE (~0.304)
          // Bounded strictly within the incoming lane's zone so items never jump sideways to 0.45
          // or teleport backwards to 0.125 behind the perpendicular feeder belt.
          const zone = computeBeltSideLoadZoneInto(
            isLeftSide,
            preferredLane,
            CAPYTORIO_TILE_SIZE,
            BELT_LANE_OFFSET_M,
            endFlushProg,
            this.sideLoadZoneScratch
          );
          if (target.type === 'tunnel') {
            // Side-loading onto an underground belt always places onto its exposed open belt half
            // (rear half ~0.304 on entrance, front half ~0.696 on exit) without teleporting under the hood.
            const laneOffsetProg = BELT_LANE_OFFSET_M / CAPYTORIO_TILE_SIZE;
            if (tunnelRole === 'input') {
              zone.centerProg = 0.5 - laneOffsetProg;
              zone.minProg = 0.22;
              zone.maxProg = 0.46;
            } else {
              zone.centerProg = Math.min(endFlushProg, 0.5 + laneOffsetProg);
              zone.minProg = 0.54;
              zone.maxProg = endFlushProg;
            }
          }
          if (this.isBeltLaneProgressClear(target, lane, zone.centerProg, minAcceptGapProg)) {
            chosenProgress = zone.centerProg;
          } else {
            // Try flush-packing directly behind a blocking item ahead (or just ahead of one behind)
            // strictly inside the incoming lane's physical footprint [zone.minProg, zone.maxProg]
            let bestDist = Infinity;
            for (let i = 0; i < target.beltItems.length; i++) {
              const existing = target.beltItems[i];
              if ((existing.lane ?? 0) !== lane) continue;
              if (Math.abs(existing.progress - zone.centerProg) >= minAcceptGapProg) continue;
              const behindCand = existing.progress - minGapProg;
              if (
                behindCand >= zone.minProg &&
                behindCand <= zone.maxProg &&
                this.isBeltLaneProgressClear(target, lane, behindCand, minAcceptGapProg)
              ) {
                const d = Math.abs(behindCand - zone.centerProg);
                if (d < bestDist) {
                  bestDist = d;
                  chosenProgress = behindCand;
                }
              }
              const aheadCand = existing.progress + minGapProg;
              if (
                aheadCand >= zone.minProg &&
                aheadCand <= zone.maxProg &&
                this.isBeltLaneProgressClear(target, lane, aheadCand, minAcceptGapProg)
              ) {
                const d = Math.abs(aheadCand - zone.centerProg);
                if (d < bestDist) {
                  bestDist = d;
                  chosenProgress = aheadCand;
                }
              }
            }
          }
        } else if (target.type === 'tunnel' && (isLeftSide || isRightSide)) {
          // Non-belt side drop (inserter/drill) onto the exposed open belt half of an underground belt
          const cand0 = tunnelRole === 'output' ? 0.68 : 0.24;
          const cand1 = tunnelRole === 'output' ? 0.86 : 0.08;
          const cand2 = tunnelRole === 'output' ? 0.54 : 0.40;
          for (let ci = 0; ci < 3; ci++) {
            const cand = ci === 0 ? cand0 : ci === 1 ? cand1 : cand2;
            if (this.isBeltLaneProgressClear(target, lane, cand, minAcceptGapProg)) {
              chosenProgress = cand;
              break;
            }
          }
        } else {
          for (let c = 0; c <= laneCap; c++) {
            let cand: number;
            if (c === 0) {
              cand = 0.45;
              if (cand > endFlushProg + 1e-4) continue;
            } else {
              cand = endFlushProg - (c - 1) * minGapProg;
              if (cand > 0.55 || cand < 0.01) continue;
            }
            if (this.isBeltLaneProgressClear(target, lane, cand, minAcceptGapProg)) {
              chosenProgress = cand;
              break;
            }
          }
        }

        if (chosenProgress >= 0) {
          let placedProgress = chosenProgress;
          const createdItem: CapytorioBeltItem = {
            uid: this.nextBeltItemUid++,
            item,
            progress: chosenProgress,
            lane,
            squish: 0,
            edgeProgress: 0,
          };
          if (clampedStack) createdItem.stackCount = clampedStack;
          if (spoilage01 !== undefined) createdItem.spoilage01 = spoilage01;
          if (isPerpBeltSideLoad) {
            const remainM =
              sideLoadRemainMeters !== undefined && Number.isFinite(sideLoadRemainMeters)
                ? sideLoadRemainMeters
                : CAPYTORIO_BELT_HALF_ITEM_M;
            const pastFlushM = CAPYTORIO_BELT_HALF_ITEM_M - remainM;
            if (pastFlushM > 1e-5) {
              let maxAdvanceProg = endFlushProg;
              for (let i = 0; i < target.beltItems.length; i++) {
                const existing = target.beltItems[i];
                if ((existing.lane ?? 0) !== lane) continue;
                if (existing.progress > chosenProgress) {
                  const lim = existing.progress - minGapProg;
                  if (lim < maxAdvanceProg) maxAdvanceProg = lim;
                }
              }
              const candProg = chosenProgress + pastFlushM / arcMeters;
              if (candProg > placedProgress) {
                placedProgress =
                  candProg < maxAdvanceProg ? candProg : Math.max(placedProgress, maxAdvanceProg);
                createdItem.progress = placedProgress;
              }
            }
            const totalLateralM = BELT_SIDE_GLIDE_SEAM_DIST_M + remainM;
            if (totalLateralM > 1e-4) {
              createdItem.sideGlideX = isLeftSide ? -totalLateralM : totalLateralM;
              const isDownstream =
                (isLeftSide && preferredLane === 0) || (!isLeftSide && preferredLane === 1);
              const departLocalZ = isDownstream ? -BELT_LANE_OFFSET_M : BELT_LANE_OFFSET_M;
              const targetLocalZ = (0.5 - placedProgress) * CAPYTORIO_TILE_SIZE;
              let glideZ = departLocalZ - targetLocalZ;
              if (remainM < 0) {
                glideZ *= totalLateralM / BELT_SIDE_GLIDE_SEAM_DIST_M;
              }
              if (glideZ > 1e-4 || glideZ < -1e-4) {
                createdItem.sideGlideZ = glideZ;
              }
              createdItem.sideGlideFromLane = preferredLane;
              createdItem.sideGlideTick = this.simTickCounter;
            }
          }
          target.beltItems.push(createdItem);
          return true;
        }
      }
      return false;
    }

    if (target.variantItemId === 'beeport') {
      if (!canBeeportAcceptItem(target.inputBuffer, target.outputBuffer, item, 1)) {
        return false;
      }
      target.outputBuffer[item] = (target.outputBuffer[item] ?? 0) + 1;
      return true;
    }

    if (isCapytorioStorageChest(target)) {
      if (
        !canChestAcceptItem(
          target.outputBuffer,
          item,
          1,
          target.chestSlotLimit,
          getCapytorioChestSlotCount(target.variantItemId)
        )
      ) {
        return false;
      }
      target.outputBuffer[item] = (target.outputBuffer[item] ?? 0) + 1;
      if (this.spoilageSystem.isItemSpoilable(item)) {
        this.spoilageSystem.insertIntoContainerSlots(
          CapytorioSpoilageSystem.chestSlotKey(target.id, item),
          item,
          1,
          spoilage01 ?? 1.0
        );
      }
      return true;
    }

    if (target.variantItemId === 'space_platform_hub') {
      const cluster = this.orbitalLogistics?.resolveCargoClusterForMachine(this, target);
      const maxSlots = cluster?.totalSlots ?? getCapytorioChestSlotCount('space_platform_hub');
      if (!canChestAcceptItem(target.outputBuffer, item, 1, null, maxSlots)) {
        return false;
      }
      target.outputBuffer[item] = (target.outputBuffer[item] ?? 0) + 1;
      if (this.spoilageSystem.isItemSpoilable(item)) {
        this.spoilageSystem.insertIntoContainerSlots(
          CapytorioSpoilageSystem.chestSlotKey(target.id, item),
          item,
          1,
          spoilage01 ?? 1.0
        );
      }
      return true;
    }

    if (target.type === 'furnace') {
      if (target.variantItemId === 'recycler') {
        const baseId = decodeQualityItemKey(item, _decodeKeyScratch).itemId;
        if (isCapytorioFluidId(baseId)) return false;
        const cur = target.inputBuffer[item] ?? 0;
        if (cur >= this.getMachineAutoInsertInputCap(target, item)) return false;
        target.inputBuffer[item] = cur + 1;
        if (this.spoilageSystem.isItemSpoilable(item)) {
          this.spoilageSystem.blendMachineInputFreshness(target.id, item, cur, 1, spoilage01 ?? 1.0);
        }
        return true;
      }
      if (isCapytorioBurnerMachine(target) && isCapytorioChemicalFuelItem(item)) {
        if (getCapytorioInserterFuelRemainingCapacity(target, target.inputBuffer, item) > 0) {
          const cur = target.inputBuffer[item] ?? 0;
          target.inputBuffer[item] = cur + 1;
          if (this.spoilageSystem.isItemSpoilable(item)) {
            this.spoilageSystem.blendMachineInputFreshness(target.id, item, cur, 1, spoilage01 ?? 1.0);
          }
          return true;
        }
      }
      const decoded = decodeQualityItemKey(item, _decodeKeyScratch);
      const spec = getCapytorioSmeltSpec(decoded.itemId);
      if (!spec || !this.isRecipeUnlocked(spec.recipeId)) return false;
      const cur = target.inputBuffer[item] ?? 0;
      if (cur >= this.getMachineAutoInsertInputCap(target, item)) return false;
      target.inputBuffer[item] = cur + 1;
      if (this.spoilageSystem.isItemSpoilable(item)) {
        this.spoilageSystem.blendMachineInputFreshness(target.id, item, cur, 1, spoilage01 ?? 1.0);
      }
      return true;
    }

    if (target.type === 'assembler') {
      const recId = target.recipeId ?? getDefaultAssemblerRecipeId();
      const rec = RECIPE_BY_ID.get(recId);
      if (!rec) return false;
      const reqQuality = target.recipeQuality ?? 'normal';
      let needed = false;
      for (let i = 0; i < rec.ingredients.length; i++) {
        const expectedKey = encodeQualityItemKey(rec.ingredients[i].item, reqQuality);
        if (expectedKey === item) {
          needed = true;
          break;
        }
      }
      if (needed) {
        const cur = target.inputBuffer[item] ?? 0;
        if (cur >= this.getMachineAutoInsertInputCap(target, item)) return false;
        target.inputBuffer[item] = cur + 1;
        if (this.spoilageSystem.isItemSpoilable(item)) {
          this.spoilageSystem.blendMachineInputFreshness(target.id, item, cur, 1, spoilage01 ?? 1.0);
        }
        return true;
      }
      // Biochambers burn Nutrients as biological fuel alongside recipe ingredients
      if (target.variantItemId === 'biochamber' && item === 'nutrients') {
        const cur = target.inputBuffer.nutrients ?? 0;
        const cap = Math.max(20, this.getMachineAutoInsertInputCap(target, item));
        if (cur >= cap) return false;
        target.inputBuffer.nutrients = cur + 1;
        this.spoilageSystem.blendMachineInputFreshness(target.id, item, cur, 1, spoilage01 ?? 1.0);
        return true;
      }
      // Allow inserters to load rocket cargo into a Rocket silo respecting 1,000 kg payload cap
      if (target.variantItemId === 'rocket_silo' && this.orbitalLogistics) {
        const ok = this.orbitalLogistics.tryInsertSiloCargoItem(target, item, 1);
        if (ok && this.spoilageSystem.isItemSpoilable(item)) {
          this.spoilageSystem.insertIntoContainerSlots(
            CapytorioSpoilageSystem.siloSlotKey(target.id, item),
            item,
            1,
            spoilage01 ?? 1.0
          );
        }
        return ok;
      }
      return false;
    }

    if (target.variantItemId === 'nuclear_reactor') {
      if (item !== 'uranium_fuel_cell') return false;
      if (getCapytorioInserterFuelRemainingCapacity(target, target.inputBuffer, item) <= 0) return false;
      target.inputBuffer[item] = (target.inputBuffer[item] ?? 0) + 1;
      return true;
    }

    if (target.variantItemId === 'fusion_reactor') {
      if (item !== 'fusion_power_cell') return false;
      const curCells = target.inputBuffer.fusion_power_cell ?? 0;
      if (curCells >= 5) return false;
      target.inputBuffer.fusion_power_cell = curCells + 1;
      return true;
    }

    if (isCapytorioBurnerMachine(target) || isCapytorioFuelGenerator(target)) {
      if (getCapytorioInserterFuelRemainingCapacity(target, target.inputBuffer, item) <= 0) {
        return false;
      }
      const cur = target.inputBuffer[item] ?? 0;
      target.inputBuffer[item] = cur + 1;
      if (this.spoilageSystem.isItemSpoilable(item)) {
        this.spoilageSystem.blendMachineInputFreshness(target.id, item, cur, 1, spoilage01 ?? 1.0);
      }
      return true;
    }

    if (isCapytorioResearchLab(target)) {
      if (getCapytorioLabSciencePackRemainingCapacity(target.inputBuffer, item) <= 0) return false;
      const cur = target.inputBuffer[item] ?? 0;
      if (cur >= this.getMachineAutoInsertInputCap(target, item)) return false;
      target.inputBuffer[item] = cur + 1;
      if (this.spoilageSystem.isItemSpoilable(item)) {
        this.spoilageSystem.blendMachineInputFreshness(target.id, item, cur, 1, spoilage01 ?? 1.0);
      }
      return true;
    }

    if (isCapytorioAmmoTurretVariant(target.variantItemId)) {
      if (
        getCapytorioTurretInserterAmmoRemainingCapacity(
          target.variantItemId,
          target.inputBuffer,
          item
        ) <= 0
      ) {
        return false;
      }
      target.inputBuffer[item] = (target.inputBuffer[item] ?? 0) + 1;
      return true;
    }

    if (target.variantItemId === 'agricultural_tower') {
      if (getCapytorioAgTowerInputRemainingCapacity(target.inputBuffer, item) <= 0) return false;
      const cur = target.inputBuffer[item] ?? 0;
      target.inputBuffer[item] = cur + 1;
      if (this.spoilageSystem.isItemSpoilable(item)) {
        this.spoilageSystem.blendMachineInputFreshness(target.id, item, cur, 1, spoilage01 ?? 1.0);
      }
      return true;
    }

    if (target.variantItemId === 'captive_sausage_dog_kennel') {
      if (item !== 'bio_nectar') return false;
      const curBio = target.inputBuffer.bio_nectar ?? 0;
      if (curBio >= 20) return false;
      target.inputBuffer.bio_nectar = curBio + 1;
      this.spoilageSystem.blendMachineInputFreshness(target.id, item, curBio, 1, spoilage01 ?? 1.0);
      return true;
    }

    return false;
  }

  private countMapValues(rec: Partial<Record<CapytorioItemId, number>>): number {
    let sum = 0;
    for (const k in rec) {
      sum += rec[k as CapytorioItemId] ?? 0;
    }
    return sum;
  }

  private popFirstItem(rec: Partial<Record<CapytorioItemId, number>>): CapytorioItemId | null {
    for (const k in rec) {
      const id = k as CapytorioItemId;
      const count = rec[id] ?? 0;
      if (count > 0) {
        if (count === 1) delete rec[id];
        else rec[id] = count - 1;
        return id;
      }
    }
    return null;
  }

  private checkAndCompleteActiveTech(callbacks?: CapytorioStepCallbacks): void {
    if (!this.activeTechId) return;
    const tech = TECH_BY_ID.get(this.activeTechId);
    if (!tech) return;
    // CRITICAL: Trigger techs have empty `cost: {}` and must NEVER auto-complete via lab checks
    if (tech.researchTrigger || !hasTechScienceCost(tech)) return;

    const costMult = this.getEffectiveTechCostMultiplier(tech);
    for (const itemId in tech.cost) {
      if (!Object.prototype.hasOwnProperty.call(tech.cost, itemId)) continue;
      const baseReq = tech.cost[itemId as CapytorioItemId] ?? 0;
      if (baseReq <= 0) continue;
      const reqCount = costMult > 1 ? Math.max(1, Math.round(baseReq * costMult)) : baseReq;
      if ((this.techDelivered[itemId] ?? 0) < reqCount) {
        return;
      }
    }

    // Completed tech!
    this.unlockedTechs.add(tech.id);
    this.techDelivered = {};
    this.score += 150;
    let isRocketLaunch = false;

    if (tech.repeatable) {
      this.repeatableTechLevels[tech.id] = (this.repeatableTechLevels[tech.id] ?? 0) + 1;
    }

    if (tech.id === 'automation') {
      this.addPocketItem('electric_mining_drill', 2);
      this.addPocketItem('transport_belt', 8);
    } else if (tech.id === 'rocket_part_productivity') {
      this.rocketLaunches += 1;
      isRocketLaunch = true;
    } else if (tech.id === 'research_productivity') {
      this.researchProductivityLevel = Math.max(
        this.researchProductivityLevel + 1,
        this.repeatableTechLevels.research_productivity ?? 1
      );
    }

    this.refreshTechModifiers();

    callbacks?.onTechCompleted?.(
      tech.id,
      tech.name,
      tech.rewardDna,
      tech.rewardCoins,
      isRocketLaunch
    );

    const reachedFiniteMax =
      typeof tech.maxLevel === 'number' &&
      (this.repeatableTechLevels[tech.id] ?? 0) >= tech.maxLevel;
    if (!tech.repeatable || reachedFiniteMax || this.researchQueue.length > 0) {
      // Auto-advance from 7-slot Research Queue (or next available lab tech)
      this.activeTechId = this.advanceResearchQueueOrFallback();
    }
  }

  /**
   * Ensures a burner machine has an active burn timer by igniting 1 chemical fuel item
   * from `m.inputBuffer` if `m.fuelTimer <= 0`. Zero allocations.
   */
  private ensureBurnerIgnited(m: CapytorioMachine): boolean {
    if (m.fuelTimer > 0) return true;
    if (m.variantItemId === 'heat_exchanger') return false;
    const isBurner = isCapytorioBurnerMachine(m);
    for (let f = 0; f < CAPYTORIO_FUEL_PRIORITY_ORDER.length; f++) {
      const fuelId = CAPYTORIO_FUEL_PRIORITY_ORDER[f];
      if (!isCapytorioMachineFuelBufferItem(m, fuelId)) continue;
      const cur = m.inputBuffer[fuelId] ?? 0;
      if (cur > 0) {
        if (cur <= 1) delete m.inputBuffer[fuelId];
        else m.inputBuffer[fuelId] = cur - 1;
        this.statsHistory.recordItemConsumed(fuelId, 1);
        m.fuelTimer = isBurner
          ? getCapytorioBurnerFuelDurationSec(fuelId, m)
          : getCapytorioLegacyGeneratorFuelDurationSec(fuelId);
        return true;
      }
    }
    return false;
  }

  /**
   * Consumes burner fuel only while a burner machine is actively working (idle burners pause burn).
   */
  private consumeBurnerFuelForActiveStep(
    m: CapytorioMachine,
    dt: number,
    loadScale: number = 1.0
  ): boolean {
    if (!this.ensureBurnerIgnited(m)) return false;
    if (loadScale > 0) {
      m.fuelTimer = Math.max(0, m.fuelTimer - dt * loadScale);
    }
    return true;
  }

  private trySelfFuelBurnerInserter(
    m: CapytorioMachine,
    srcM: CapytorioMachine | undefined,
    srcIsLandingPad: boolean
  ): void {
    if (m.fuelTimer > 0.5) return;
    let bufferedFuel = 0;
    for (let f = 0; f < CAPYTORIO_FUEL_PRIORITY_ORDER.length; f++) {
      const fid = CAPYTORIO_FUEL_PRIORITY_ORDER[f];
      if (!isCapytorioChemicalFuelItem(fid)) continue;
      bufferedFuel += m.inputBuffer[fid] ?? 0;
    }
    if (bufferedFuel >= 2) return;

    if (srcM) {
      if (srcM.type === 'belt' || srcM.type === 'splitter' || srcM.type === 'tunnel') {
        for (let bi = 0; bi < srcM.beltItems.length; bi++) {
          const item = srcM.beltItems[bi].item;
          if (
            isCapytorioChemicalFuelItem(item) &&
            getCapytorioFuelInventoryRemainingCapacity(m, m.inputBuffer, item) > 0
          ) {
            const sc = srcM.beltItems[bi].stackCount ?? 1;
            if (sc > 1) {
              srcM.beltItems[bi].stackCount = sc - 1;
            } else {
              srcM.beltItems.splice(bi, 1);
            }
            m.inputBuffer[item] = (m.inputBuffer[item] ?? 0) + 1;
            this.ensureBurnerIgnited(m);
            return;
          }
        }
      } else if (
        srcM.type === 'drill' ||
        srcM.type === 'furnace' ||
        srcM.type === 'assembler' ||
        isCapytorioStorageChest(srcM)
      ) {
        for (let f = 0; f < CAPYTORIO_FUEL_PRIORITY_ORDER.length; f++) {
          const fid = CAPYTORIO_FUEL_PRIORITY_ORDER[f];
          if (!isCapytorioChemicalFuelItem(fid)) continue;
          if (getCapytorioFuelInventoryRemainingCapacity(m, m.inputBuffer, fid) <= 0) continue;
          const avail = srcM.outputBuffer[fid] ?? 0;
          if (avail > 0) {
            if (avail <= 1) delete srcM.outputBuffer[fid];
            else srcM.outputBuffer[fid] = avail - 1;
            m.inputBuffer[fid] = (m.inputBuffer[fid] ?? 0) + 1;
            this.ensureBurnerIgnited(m);
            return;
          }
        }
      }
    } else if (srcIsLandingPad) {
      for (let f = 0; f < CAPYTORIO_FUEL_PRIORITY_ORDER.length; f++) {
        const fid = CAPYTORIO_FUEL_PRIORITY_ORDER[f];
        if (!isCapytorioChemicalFuelItem(fid)) continue;
        if (getCapytorioFuelInventoryRemainingCapacity(m, m.inputBuffer, fid) <= 0) continue;
        const avail = this.landingPadStorage[fid] ?? 0;
        if (avail > 0) {
          if (avail <= 1) delete this.landingPadStorage[fid];
          else this.landingPadStorage[fid] = avail - 1;
          m.inputBuffer[fid] = (m.inputBuffer[fid] ?? 0) + 1;
          this.ensureBurnerIgnited(m);
          return;
        }
      }
    }
  }

  private static readonly URANIUM_ACID_REQ: readonly { fluid: CapytorioFluidId; amount: number }[] =
    Object.freeze([Object.freeze({ fluid: 'sulfuric_acid' as CapytorioFluidId, amount: 1 })]);

  public step(dt: number, callbacks?: CapytorioStepCallbacks): void {
    if (dt <= 0) return;
    const clampedDt = Math.min(0.1, dt);
    if (hasSimLabObserver()) {
      notifySimLabStep('factory', this, clampedDt);
    }
    this.activeStepCallbacks = callbacks;
    this.ensureMachineList();
    this.stepCraftingQueue(clampedDt, callbacks);
    if (this.activeTechId && this.hasAnyTechDelivered()) {
      this.checkAndCompleteActiveTech(callbacks);
    }

    // Ignite Boilers and legacy non-steam fuel generators before heat & fluid steps
    // (Nuclear Reactor and Heating Tower fuel burning is handled directly inside heatNetwork.step()).
    profSubStart('capy_sim_networks');
    for (let i = 0; i < this.machineStepList.length; i++) {
      const m = this.machineStepList[i];
      if (m.variantItemId === 'nuclear_reactor' || m.variantItemId === 'heating_tower') {
        continue;
      } else if (m.type === 'boiler' && m.variantItemId !== 'heat_exchanger') {
        this.ensureBurnerIgnited(m);
      } else if (m.type === 'generator' && isCapytorioFuelGenerator(m)) {
        if (m.fuelTimer > 0) {
          m.fuelTimer = Math.max(0, m.fuelTimer - clampedDt);
        }
        if (m.fuelTimer <= 0) {
          this.ensureBurnerIgnited(m);
        }
      }
    }

    // Step finite-difference Heat Network (Nuclear Reactor -> Heat Pipe -> Heat Exchanger) before fluid step
    this.ensureHeatNetworkSynced();
    this.heatNetwork.step(clampedDt);

    // Step fluid segments (Offshore pump, Pumpjack with yield/20% floor, Boiler & Heat Exchanger -> Steam, Pumps),
    // solve electric networks, and throttle Steam engine/turbine consumption proportionally to electric load.
    this.ensureFluidNetworkSynced();
    this.fluidNetwork.step(
      clampedDt,
      this.machineStepList,
      this.isTileWaterFn,
      this.sampleAndDepleteOilFn,
      this.drawHeatForExchangerFn,
      this.sampleShorelineFluidFn,
      this.samplePumpjackFluidFn
    );
    // Decrement Boiler fuel strictly proportional to actual steam boiled (idle boilers conserve fuel)
    let frameEmissionUnits = 0;
    for (let i = 0; i < this.machineStepList.length; i++) {
      const m = this.machineStepList[i];
      if (m.type === 'boiler' && m.variantItemId !== 'heating_tower' && m.fuelTimer > 0) {
        const load01 = m.lastBoilerLoad01 ?? 0;
        if (load01 > 0) {
          m.fuelTimer = Math.max(0, m.fuelTimer - clampedDt * load01);
          // Active coal boiler emits authentic Factorio-proportional pollution (~30/min = 0.5/s at full load)
          const boilerEmit = 0.5 * load01 * clampedDt;
          frameEmissionUnits += boilerEmit;
          this.pollutionGrid.emitAtTile(m.gx, m.gz, boilerEmit);
        }
      } else if (m.type === 'generator' && isCapytorioFuelGenerator(m) && m.fuelTimer > 0) {
        const genEmit = 0.35 * clampedDt;
        frameEmissionUnits += genEmit;
        this.pollutionGrid.emitAtTile(m.gx, m.gz, genEmit);
      }
    }
    this.recomputePowerMetrics(clampedDt);
    this.fluidNetwork.consumeSteamForElectricLoad(this.getGeneratorLoad01Fn);
    if (this.railNetwork && this.railNetwork.getAllTrains().length > 0) {
      this.stepPumpFluidWagonDocking(clampedDt);
    }
    profSubEnd('capy_sim_networks');

    // Step Circuit Network (1-tick double-buffered Int32 signals, combinators, radar bus, lamp RGB, Train Stops 2.0)
    profSubStart('capy_sim_circuit_bots');
    let extraEmCount = 0;
    if (this.railNetwork && this.railNetwork.getAllTrainStops().length > 0) {
      this.railNetwork.collectTrainStopCircuitEmissions(this.stopEmissionsScratch);
      for (let i = 0; i < this.stopEmissionsScratch.length; i++) {
        const stEm = this.stopEmissionsScratch[i];
        const vId = railStopCircuitId(stEm.stopId);
        let slot = this.circuitExtraEmissionPool[i];
        if (!slot) {
          slot = { machineId: vId, signals: stEm.signals };
          this.circuitExtraEmissionPool.push(slot);
        } else {
          slot.machineId = vId;
          slot.signals = stEm.signals;
        }
        this.circuitExtraEmissionsScratch[extraEmCount++] = slot;
      }
    }
    this.circuitExtraEmissionsScratch.length = extraEmCount;
    this.circuitNetwork.stepTick(
      this.machineStepList,
      this.readMachineFluidSegmentCb,
      this.circuitExtraEmissionsScratch,
      this.circuitStepCallbacks
    );
    if (this.circuitNetwork.consumePowerSwitchDirty()) {
      this.electricNetwork.markDirty();
    }
    // Step Logistic & Construction Bot Network (SoA zero-allocation flight solver + stopped rolling stock upgrades)
    let rsWrite = 0;
    if (this.railNetwork) {
      const trains = this.railNetwork.getAllTrains();
      for (let t = 0; t < trains.length; t++) {
        const tr = trains[t];
        if (!tr.holdForBotUpgrade || Math.abs(tr.speedMps) > 0.15) continue;
        for (let c = 0; c < tr.cars.length; c++) {
          const car = tr.cars[c];
          const targetQ = car.markedUpgradeQuality;
          if (!targetQ) continue;
          const gx = Math.round(car.lx / CAPYTORIO_TILE_SIZE);
          const gz = Math.round(car.lz / CAPYTORIO_TILE_SIZE);
          let slot = this.botRollingStockTargetsScratch[rsWrite];
          if (!slot) {
            slot = { trainId: tr.id, carId: car.id, gx, gz, toQuality: targetQ };
            this.botRollingStockTargetsScratch.push(slot);
          } else {
            slot.trainId = tr.id;
            slot.carId = car.id;
            slot.gx = gx;
            slot.gz = gz;
            slot.toQuality = targetQ;
          }
          rsWrite++;
        }
      }
    }
    this.botRollingStockTargetsScratch.length = rsWrite;
    this.botNetwork.step(
      clampedDt,
      this.machineStepList,
      this.botStepCallbacks,
      this.botRollingStockTargetsScratch
    );
    this.stepBotCliffDeconstructions(clampedDt);
    // Step Personal Equipment Grid (portable solar/fission/fusion, batteries, shields, exoskeleton, belt immunity, personal beeports, lasers)
    stepPersonalEquipmentGrid(this.equipmentGrid, clampedDt, this.solarOutput01, this.equipmentEffects);
    this.stepPersonalEquipmentActiveBehaviors(clampedDt);
    this.stepLandMineTriggers(clampedDt);
    profSubEnd('capy_sim_circuit_bots');
    profSubStart('capy_sim_machines');
    this.simTickCounter = (this.simTickCounter + 1) >>> 0;
    const hasActiveDogs =
      this.sausageDogsEnabled && (this.sausageDogSystem?.getActiveDogs().length ?? 0) > 0;

    const baseCraftRate = this.getCraftSpeedMultiplier();
    const beltRate = this.getBeltSpeedTilesPerSec();
    const prodBonus = this.getProductivityBonusFraction();
    const miningProdBonus = this.getMiningProductivityBonusFraction();
    const labSpeedMult = this.getLabSpeedMultiplier();
    const maxUnlockedQuality = this.freeBuildMode
      ? 'legendary'
      : getMaxUnlockedQuality(this.unlockedTechs);

    // Advance belt surface phase strictly 1:1 with simulation item advancement
    this.beltScrollPhase = (this.beltScrollPhase + clampedDt * beltRate) % 1000.0;

    // Reusable scratch tuple for zero-allocation inserter pickup target calculation
    const poseScratch = _inserterPoseScratch;
    const topoRev = this.topologyRevision;
    const hasRailTrains =
      this.railNetwork !== null && this.railNetwork.getAllTrains().length > 0;

    if (this.hasAnyOverclockedMachine) {
      let anyOverclockLeft = false;
      for (let i = 0; i < this.machineStepList.length; i++) {
        const om = this.machineStepList[i];
        if ((om.overclockTimer ?? 0) > 0) {
          const nextTimer = Math.max(0, om.overclockTimer! - clampedDt);
          om.overclockTimer = nextTimer;
          if (nextTimer > 0) anyOverclockLeft = true;
        }
      }
      this.hasAnyOverclockedMachine = anyOverclockLeft;
    }

    // Step contiguous downstream-to-upstream Belt Transport Lines (zero-splice, O(1) sleep)
    const beltStats = this.stepBeltTransportLines(clampedDt, beltRate, hasActiveDogs, topoRev);
    let awakeNonBeltCount = 0;

    // Keep spilled-item spatial hash warm when inserters may pick up ground items
    if (this.spilledItems.length > 0) {
      this.rebuildSpilledSpatialGridIfDirty();
    }

    this.turretTargetCountsScratch.clear();

    for (let i = 0; i < this.nonBeltActiveStepList.length; i++) {
      const m = this.nonBeltActiveStepList[i];
      if (!this.hasAnyOverclockedMachine && m.overclockTimer !== undefined && m.overclockTimer > 0) {
        m.overclockTimer = Math.max(0, m.overclockTimer - clampedDt);
      }

      // Factorio-style entity sleep/wake with O(1) buffer-change check + 1/32 staggered heartbeat
      const neverSleeps =
        m.type === 'generator' ||
        m.variantItemId === 'offshore_pump' ||
        m.variantItemId === 'pumpjack' ||
        m.variantItemId === 'oil_refinery' ||
        m.variantItemId === 'chemical_plant' ||
        m.variantItemId === 'cryogenic_plant' ||
        isCapytorioGateVariant(m.variantItemId) ||
        isCapytorioTurretVariant(m.variantItemId);
      if (
        this.sleepWakeEnabled &&
        m._simAwake === false &&
        !neverSleeps &&
        m.beltItems.length === 0 &&
        ((i + this.simTickCounter) & 31) !== 0 &&
        this.countMapValues(m.outputBuffer) === (m._simSleepOutCount ?? 0) &&
        this.countMapValues(m.inputBuffer) === (m._simSleepInCount ?? 0)
      ) {
        continue;
      }
      awakeNonBeltCount++;

      const prevProgress = m.craftProgress;
      const prevFuel = m.fuelTimer;
      const prevArmSwing = m.armSwing;
      const prevArmExtend = m.armExtend ?? 0;
      const prevPhase = m.inserterPhase;
      const prevHolding = m.holdingItem;
      const prevHeldCount = m.inserterHeldCount ?? 0;
      const prevBeltLen = m.beltItems.length;
      const prevTotalProduced = this.totalProduced;

      const mPower = doesCapytorioMachineRequireElectricPower(m)
        ? (m.powerSatisfaction01 ?? 0)
        : 1.0;
      const wearMult = m.integrity01 !== undefined ? Math.max(0.25, m.integrity01) : 1.0;
      const craftRate = baseCraftRate * mPower * wearMult;
      const mTierMult = m.tierMult ?? 1.0;

      // Non-destructive Zappy World lightning overload stun pauses machine work (~2.5s) without deleting buildings
      if (this.zappyWorldKernel && this.zappyWorldKernel.isMachineStunned(m.id)) {
        continue;
      }
      // Penguin World < 30 C freezing pauses unheated buildings cleanly until thawed by an adjacent Heat pipe
      if (m.frozen === true) {
        continue;
      }

      if (m.type === 'drill') {
        if (m.variantItemId === 'offshore_pump' || m.variantItemId === 'pumpjack') {
          // Offshore pumps (Water) and Pumpjacks (Crude oil / Lithium brine / Sulfuric acid / Fluorine)
          // output directly into their connected fluid segments
          const pumpCircuitOk = m.variantItemId !== 'pumpjack' || m.circuitEnabled !== false;
          if (pumpCircuitOk && (m.variantItemId === 'offshore_pump' || mPower > 0)) {
            const nextProg = m.craftProgress + clampedDt * 0.5;
            if (nextProg >= 1) {
              m.craftProgress = nextProg % 1;
              if (m.variantItemId === 'pumpjack' && this.triggerTechs) {
                const geyserFluid = this.samplePumpjackFluidFn(m.gx, m.gz);
                if (geyserFluid) {
                  this.emitTriggerEventFast('mine-entity', geyserFluid, 1, callbacks);
                }
              }
            } else {
              m.craftProgress = nextProg;
            }
          } else {
            m.craftProgress = 0;
          }
        } else {
          if (m._simTopoRev !== topoRev) {
            const fp = this.getMachineFootprint(m);
            const pick = this.drillPickScratch;
            const found = this.pickNextOreTileForDrill(m, fp.width, fp.height, pick);
            m._cachedOreResource = found ? pick.resource : null;
            m._cachedOreGx = found ? pick.gx : 0;
            m._cachedOreGz = found ? pick.gz : 0;
            const eject = this.getMachineFrontEjectTileScratch(m);
            m._cachedEjectTarget = this.getMachineAt(eject.targetGx, eject.targetGz) ?? null;
            m._cachedEjectEdgeGx = eject.edgeGx;
            m._cachedEjectEdgeGz = eject.edgeGz;
            m._simTopoRev = topoRev;
          }
          const oreRes = m._cachedOreResource ?? null;
          m.depleted = !oreRes;
          const bufferedOut = this.countMapValues(m.outputBuffer);
          const circuitOk = m.circuitEnabled !== false;
          const canMineHardOre =
            !oreRes ||
            oreRes !== 'tungsten_ore' ||
            (this.lavaWorldKernel
              ? this.lavaWorldKernel.canDrillMineResource(m.variantItemId, oreRes)
              : m.variantItemId === 'big_mining_drill');
          const needsAcid =
            oreRes === 'uranium_ore' &&
            (m.variantItemId === 'electric_mining_drill' ||
              m.variantItemId === 'big_mining_drill');
          const hasAcid =
            !needsAcid ||
            this.fluidNetwork.hasMachineFluidIngredients(m.id, CapytorioFactoryEngine.URANIUM_ACID_REQ);
          if (oreRes && canMineHardOre && circuitOk && hasAcid && bufferedOut < CAPYTORIO_DRILL_OUTPUT_CAP) {
            const isBurnerDrill = isCapytorioBurnerMachine(m);
            const hasEnergy = isBurnerDrill
              ? this.consumeBurnerFuelForActiveStep(m, clampedDt)
              : mPower > 0;
            if (hasEnergy) {
              const mods = this.computeMachineModuleModifiers(m, _moduleModScratch);
              m.craftProgress += (clampedDt * craftRate * mTierMult * mods.speedMult) / 2.2;
              if (m.craftProgress >= 1.0) {
                m.craftProgress -= 1.0;
                if (needsAcid) {
                  this.fluidNetwork.consumeMachineFluidIngredients(
                    m.id,
                    CapytorioFactoryEngine.URANIUM_ACID_REQ
                  );
                }
                const drillDrainFactor = this.lavaWorldKernel
                  ? this.lavaWorldKernel.getDrillResourceDrainMultiplier(m.variantItemId)
                  : m.variantItemId === 'big_mining_drill'
                    ? 0.5
                    : 1.0;
                const drainMult =
                  getCapytorioQualityInfo(m.quality).miningDrillDrainMultiplier * drillDrainFactor;
                const shouldDeplete = drainMult >= 0.999 || Math.random() < drainMult;
                let mined = shouldDeplete
                  ? this.depleteOreAt(m._cachedOreGx!, m._cachedOreGz!, 1)
                  : oreRes;
                if (!mined) {
                  // Neighboring miner may have finished that tile — immediately re-pick across extended + area
                  const fp = this.getMachineFootprint(m);
                  const repick = this.drillPickScratch;
                  if (this.pickNextOreTileForDrill(m, fp.width, fp.height, repick) && repick.resource) {
                    m._cachedOreResource = repick.resource;
                    m._cachedOreGx = repick.gx;
                    m._cachedOreGz = repick.gz;
                    mined = shouldDeplete ? this.depleteOreAt(repick.gx, repick.gz, 1) : repick.resource;
                  } else {
                    m._cachedOreResource = null;
                    m.depleted = true;
                  }
                }
                if (!mined) {
                  m._simTopoRev = -1;
                } else {
                  if (shouldDeplete) {
                    // Rotate target tile cleanly across footprint + outer + tiles so the ground lowers smoothly
                    const fp = this.getMachineFootprint(m);
                    const nextPick = this.drillPickScratch;
                    const hasMore = this.pickNextOreTileForDrill(m, fp.width, fp.height, nextPick);
                    m._cachedOreResource = hasMore ? nextPick.resource : null;
                    m._cachedOreGx = hasMore ? nextPick.gx : 0;
                    m._cachedOreGz = hasMore ? nextPick.gz : 0;
                    m.depleted = !hasMore;
                  }
                  const outQuality =
                    mods.qualityBonus > 0
                      ? rollCapytorioQualityUpgrade('normal', mods.qualityBonus, maxUnlockedQuality)
                      : 'normal';
                  const outKey = encodeQualityItemKey(mined, outQuality);
                  m.outputBuffer[outKey] = (m.outputBuffer[outKey] ?? 0) + 1;
                  this.totalProduced += 1;
                  this.statsHistory.recordItemProduced(mined, 1);
                  this.score += 1;
                  this.emitTriggerEventFast('mine-entity', mined, 1, callbacks);
                  m.productivityProgress += miningProdBonus + mods.prodBonus;
                  if (m.productivityProgress >= 1.0) {
                    if (this.countMapValues(m.outputBuffer) + 1 <= CAPYTORIO_DRILL_OUTPUT_CAP) {
                      m.productivityProgress -= 1.0;
                      const prodQuality =
                        mods.qualityBonus > 0
                          ? rollCapytorioQualityUpgrade('normal', mods.qualityBonus, maxUnlockedQuality)
                          : 'normal';
                      const prodKey = encodeQualityItemKey(mined, prodQuality);
                      m.outputBuffer[prodKey] = (m.outputBuffer[prodKey] ?? 0) + 1;
                      this.totalProduced += 1;
                      this.statsHistory.recordItemProduced(mined, 1);
                      this.emitTriggerEventFast('mine-entity', mined, 1, callbacks);
                    } else {
                      m.productivityProgress = Math.min(m.productivityProgress, 1.0);
                    }
                  }
                }
                if (this.countMapValues(m.outputBuffer) >= CAPYTORIO_DRILL_OUTPUT_CAP) {
                  m.craftProgress = 0;
                }
              }
            }
          } else {
            m.craftProgress = 0;
          }
          const ejectTarget = m._cachedEjectTarget;
          if (ejectTarget) {
            const edgeGx = m._cachedEjectEdgeGx!;
            const edgeGz = m._cachedEjectEdgeGz!;
            for (const k in m.outputBuffer) {
              const id = k as CapytorioItemId;
              if (
                (m.outputBuffer[id] ?? 0) > 0 &&
                this.tryAcceptItemIntoTarget(ejectTarget, id, edgeGx, edgeGz)
              ) {
                m.outputBuffer[id] = (m.outputBuffer[id] ?? 1) - 1;
                if (m.outputBuffer[id]! <= 0) delete m.outputBuffer[id];
                break;
              }
            }
          }
        }
      } else if (m.type === 'furnace') {
        const circuitOk = m.circuitEnabled !== false;
        if (m.variantItemId === 'recycler') {
          let recycleKey: CapytorioItemId | null = null;
          for (const k in m.inputBuffer) {
            const id = k as CapytorioItemId;
            if (
              (m.inputBuffer[id] ?? 0) >= 1 &&
              !isCapytorioFluidId(decodeQualityItemKey(id, _decodeKeyScratch).itemId)
            ) {
              recycleKey = id;
              break;
            }
          }
          const recycleBaseId = recycleKey
            ? decodeQualityItemKey(recycleKey, _decodeKeyScratch).itemId
            : undefined;
          if (recycleKey && circuitOk && this.hasRecyclerOutputRoom(m, recycleBaseId) && mPower > 0) {
            const mods = this.computeMachineModuleModifiers(m, _moduleModScratch);
            const decodedIn = decodeQualityItemKey(recycleKey, _decodeKeyScratch);
            const baseRec = RECIPE_BY_ID.get(decodedIn.itemId);
            const recycleSec = Math.max(0.25, (baseRec?.craftTimeSec ?? 1.0) / 8);
            m.craftProgress += (clampedDt * craftRate * 0.5 * mods.speedMult) / recycleSec;
            if (m.craftProgress >= 1.0) {
              m.craftProgress -= 1.0;
              const recycleFreshness01 = this.spoilageSystem.isItemSpoilable(recycleKey)
                ? this.spoilageSystem.getMachineInputFreshness01(m.id, recycleKey)
                : 1.0;
              m.inputBuffer[recycleKey] = (m.inputBuffer[recycleKey] ?? 1) - 1;
              if (m.inputBuffer[recycleKey]! <= 0) delete m.inputBuffer[recycleKey];
              this.statsHistory.recordItemConsumed(decodedIn.itemId, 1);
              const salvage = computeRecyclerSalvageOutputs(
                decodedIn.itemId,
                decodedIn.quality,
                mods.qualityBonus,
                maxUnlockedQuality
              );
              for (let si = 0; si < salvage.length; si++) {
                const sOut = salvage[si];
                const outKey = encodeQualityItemKey(sOut.item, sOut.quality);
                if (canRecyclerAcceptOutputItem(m.outputBuffer, outKey, sOut.count)) {
                  const prevOut = m.outputBuffer[outKey] ?? 0;
                  m.outputBuffer[outKey] = prevOut + sOut.count;
                  if (this.spoilageSystem.isItemSpoilable(outKey)) {
                    this.spoilageSystem.blendMachineOutputFreshness(
                      m.id,
                      outKey,
                      prevOut,
                      sOut.count,
                      recycleFreshness01
                    );
                  }
                  this.totalProduced += sOut.count;
                  this.statsHistory.recordItemProduced(sOut.item, sOut.count);
                }
              }
              if (
                (m.inputBuffer[recycleKey] ?? 0) < 1 ||
                !this.hasRecyclerOutputRoom(m, decodedIn.itemId)
              ) {
                m.craftProgress = 0;
              }
            }
          } else {
            m.craftProgress = 0;
          }
        } else {
          let activeInput: CapytorioItemId | null = null;
          let activeInputQuality: CapytorioQualityId = 'normal';
          let smeltSpec: { recipeId: CapytorioRecipeId; result: CapytorioItemId; inputCount: number } | undefined;
          for (const k in m.inputBuffer) {
            const id = k as CapytorioItemId;
            const decoded = decodeQualityItemKey(id, _decodeKeyScratch);
            const spec = getCapytorioSmeltSpec(decoded.itemId);
            if (spec && this.isRecipeUnlocked(spec.recipeId) && (m.inputBuffer[id] ?? 0) >= spec.inputCount) {
              activeInput = id;
              activeInputQuality = decoded.quality;
              smeltSpec = spec;
              break;
            }
          }
          const rec = activeInput && smeltSpec ? RECIPE_BY_ID.get(smeltSpec.recipeId) : undefined;
          const resultCount = rec?.resultCount ?? 1;
          const outCount = this.countMapValues(m.outputBuffer);
          const furnaceOutCap = this.getFurnaceOutputCap(m, smeltSpec?.result, resultCount);
          if (activeInput && smeltSpec && circuitOk && outCount + resultCount <= furnaceOutCap) {
            const isBurnerFurnace = isCapytorioBurnerMachine(m);
            const hasEnergy = isBurnerFurnace
              ? this.consumeBurnerFuelForActiveStep(m, clampedDt)
              : mPower > 0;
            if (hasEnergy) {
              const craftSec = rec?.craftTimeSec ?? 1.6;
              const mods = this.computeMachineModuleModifiers(m, _moduleModScratch);
              m.craftProgress += (clampedDt * craftRate * mTierMult * mods.speedMult) / craftSec;
              if (m.craftProgress >= 1.0) {
                m.craftProgress -= 1.0;
                m.inputBuffer[activeInput] = (m.inputBuffer[activeInput] ?? smeltSpec.inputCount) - smeltSpec.inputCount;
                if (m.inputBuffer[activeInput]! <= 0) delete m.inputBuffer[activeInput];
                this.statsHistory.recordItemConsumed(
                  decodeQualityItemKey(activeInput, _decodeKeyScratch).itemId,
                  smeltSpec.inputCount
                );
                const outQuality =
                  mods.qualityBonus > 0
                    ? rollCapytorioQualityUpgrade(activeInputQuality, mods.qualityBonus, maxUnlockedQuality)
                    : activeInputQuality;
                const outKey = encodeQualityItemKey(smeltSpec.result, outQuality);
                m.outputBuffer[outKey] = (m.outputBuffer[outKey] ?? 0) + resultCount;
                this.totalProduced += resultCount;
                this.statsHistory.recordItemProduced(smeltSpec.result, resultCount);
                this.score += 3 * resultCount;
                this.emitTriggerEventFast('craft-item', smeltSpec.result, resultCount, callbacks);
                m.productivityProgress += prodBonus + mods.prodBonus;
                if (m.productivityProgress >= 1.0) {
                  if (this.countMapValues(m.outputBuffer) + resultCount <= furnaceOutCap) {
                    m.productivityProgress -= 1.0;
                    const prodQuality =
                      mods.qualityBonus > 0
                        ? rollCapytorioQualityUpgrade(activeInputQuality, mods.qualityBonus, maxUnlockedQuality)
                        : activeInputQuality;
                    const prodKey = encodeQualityItemKey(smeltSpec.result, prodQuality);
                    m.outputBuffer[prodKey] = (m.outputBuffer[prodKey] ?? 0) + resultCount;
                    this.totalProduced += resultCount;
                    this.statsHistory.recordItemProduced(smeltSpec.result, resultCount);
                    this.emitTriggerEventFast('craft-item', smeltSpec.result, resultCount, callbacks);
                  } else {
                    m.productivityProgress = Math.min(m.productivityProgress, 1.0);
                  }
                }
                if (
                  this.countMapValues(m.outputBuffer) + resultCount > furnaceOutCap ||
                  (m.inputBuffer[activeInput] ?? 0) < smeltSpec.inputCount
                ) {
                  m.craftProgress = 0;
                }
              }
            }
          } else {
            m.craftProgress = 0;
          }
        }
        // Friendly auto-eject onto front-center belt or chest
        if (m._simTopoRev !== topoRev) {
          const eject = this.getMachineFrontEjectTileScratch(m);
          const candidate = this.getMachineAt(eject.targetGx, eject.targetGz);
          m._cachedEjectTarget =
            candidate &&
            (candidate.type === 'belt' ||
              candidate.type === 'splitter' ||
              isCapytorioStorageChest(candidate) ||
              candidate.type === 'tunnel')
              ? candidate
              : null;
          m._cachedEjectEdgeGx = eject.edgeGx;
          m._cachedEjectEdgeGz = eject.edgeGz;
          m._simTopoRev = topoRev;
        }
        const ejectTarget = m._cachedEjectTarget;
        if (ejectTarget) {
          const edgeGx = m._cachedEjectEdgeGx!;
          const edgeGz = m._cachedEjectEdgeGz!;
          for (const k in m.outputBuffer) {
            const id = k as CapytorioItemId;
            if (
              (m.outputBuffer[id] ?? 0) > 0 &&
              this.tryAcceptItemIntoTarget(ejectTarget, id, edgeGx, edgeGz)
            ) {
              m.outputBuffer[id] = (m.outputBuffer[id] ?? 1) - 1;
              if (m.outputBuffer[id]! <= 0) delete m.outputBuffer[id];
              break;
            }
          }
        }
      } else if (m.type === 'assembler') {
        m.circuitIsWorking = false;
        m.circuitRecipeFinishedPulse = false;
        const rec = RECIPE_BY_ID.get(m.recipeId ?? getDefaultAssemblerRecipeId());
        const circuitOk = m.circuitEnabled !== false;
        const surfaceCondOk = rec ? doesRecipeMeetSurfaceConditions(rec, this.surfaceProperties) : false;
        const isManagedSilo =
          m.variantItemId === 'rocket_silo' &&
          rec?.id === 'rocket_part' &&
          this.orbitalLogistics !== null;
        const managedSiloState = isManagedSilo
          ? this.orbitalLogistics!.ensureSiloState(m)
          : null;
        const siloCanBuildPart =
          !isManagedSilo ||
          (managedSiloState !== null &&
            managedSiloState.phase === 'building' &&
            managedSiloState.rocketPartsBuilt < 50);

        if (rec && circuitOk && surfaceCondOk && siloCanBuildPart) {
          const reqQuality = m.recipeQuality ?? 'normal';
          let hasAll = true;
          for (let j = 0; j < rec.ingredients.length; j++) {
            const ing = rec.ingredients[j];
            const ingKey = encodeQualityItemKey(ing.item, reqQuality);
            if ((m.inputBuffer[ingKey] ?? 0) < ing.count) {
              hasAll = false;
              break;
            }
          }
          if (hasAll && rec.fluidIngredients && rec.fluidIngredients.length > 0) {
            hasAll = this.fluidNetwork.hasMachineFluidIngredients(m.id, rec.fluidIngredients);
          }

          const hasSolidResult =
            !isManagedSilo &&
            ((rec.solidResults && rec.solidResults.length > 0) || !isCapytorioFluidId(rec.result));
          const solidRoomOk = !hasSolidResult || this.hasAssemblerSolidOutputRoom(m, rec);
          const fluidRoomOk =
            !rec.fluidResults ||
            rec.fluidResults.length === 0 ||
            this.fluidNetwork.hasMachineFluidOutputRoom(m.id, rec.fluidResults);

          if (hasAll && solidRoomOk) {
            let biochamberFuelOk = true;
            if (m.variantItemId === 'biochamber' && !this.freeBuildMode) {
              if (m.fuelTimer <= 0) {
                const availNutr = m.inputBuffer.nutrients ?? 0;
                if (availNutr >= 1) {
                  if (availNutr <= 1) delete m.inputBuffer.nutrients;
                  else m.inputBuffer.nutrients = availNutr - 1;
                  m.fuelTimer = 4.0; // 2 MJ nutrient / 500 kW Biochamber draw = 4.0s
                } else {
                  biochamberFuelOk = false;
                }
              }
              if (biochamberFuelOk) {
                m.fuelTimer = Math.max(0, m.fuelTimer - clampedDt);
              }
            }
            if (mPower > 0 && biochamberFuelOk) {
              const mods = this.computeMachineModuleModifiers(m, _moduleModScratch);
              const effectiveQualityBonus = this.canRecipeAcceptQuality(rec.id)
                ? mods.qualityBonus
                : 0;
              if (m.craftProgress < 1.0) {
                m.craftProgress +=
                  (clampedDt * craftRate * mTierMult * mods.speedMult) / rec.craftTimeSec;
                m.circuitIsWorking = true;
              }
              let craftsThisTick = 0;
              while (m.craftProgress >= 1.0 && craftsThisTick < 32) {
                const cycleSolidOk = !hasSolidResult || this.hasAssemblerSolidOutputRoom(m, rec);
                const cycleFluidOk =
                  !rec.fluidResults ||
                  rec.fluidResults.length === 0 ||
                  this.fluidNetwork.hasMachineFluidOutputRoom(m.id, rec.fluidResults);
                let cycleInputsOk = true;
                if (craftsThisTick > 0) {
                  for (let j = 0; j < rec.ingredients.length; j++) {
                    const ing = rec.ingredients[j];
                    const ingKey = encodeQualityItemKey(ing.item, reqQuality);
                    if ((m.inputBuffer[ingKey] ?? 0) < ing.count) {
                      cycleInputsOk = false;
                      break;
                    }
                  }
                  if (cycleInputsOk && rec.fluidIngredients && rec.fluidIngredients.length > 0) {
                    cycleInputsOk = this.fluidNetwork.hasMachineFluidIngredients(
                      m.id,
                      rec.fluidIngredients
                    );
                  }
                }
                if (!cycleSolidOk || !cycleFluidOk || !cycleInputsOk) {
                  // Hold at 100% ("Output full") without consuming ingredients or voiding fluids/barrels
                  m.craftProgress = cycleInputsOk ? 1.0 : 0;
                  break;
                }
                craftsThisTick++;
                m.circuitIsWorking = true;
                m.circuitRecipeFinishedPulse = true;
                m.craftProgress -= 1.0;
                let stillHasAll = true;
                let spoilIngWeight = 0;
                let spoilIngFreshSum = 0;
                for (let j = 0; j < rec.ingredients.length; j++) {
                  const ing = rec.ingredients[j];
                  const ingKey = encodeQualityItemKey(ing.item, reqQuality);
                  if (!rec.resultIsAlwaysFresh && this.spoilageSystem.isItemSpoilable(ingKey)) {
                    const ingFresh = this.spoilageSystem.getMachineInputFreshness01(m.id, ingKey);
                    spoilIngWeight += ing.count;
                    spoilIngFreshSum += ing.count * ingFresh;
                  }
                  m.inputBuffer[ingKey] = (m.inputBuffer[ingKey] ?? ing.count) - ing.count;
                  if (m.inputBuffer[ingKey]! <= 0) delete m.inputBuffer[ingKey];
                  this.statsHistory.recordItemConsumed(ing.item, ing.count);
                  if ((m.inputBuffer[ingKey] ?? 0) < ing.count) {
                    stillHasAll = false;
                  }
                }
                const craftedFreshness01 =
                  !rec.resultIsAlwaysFresh && spoilIngWeight > 0
                    ? spoilIngFreshSum / spoilIngWeight
                    : 1.0;
                if (rec.fluidIngredients && rec.fluidIngredients.length > 0) {
                  this.fluidNetwork.consumeMachineFluidIngredients(m.id, rec.fluidIngredients);
                  if (stillHasAll) {
                    stillHasAll = this.fluidNetwork.hasMachineFluidIngredients(m.id, rec.fluidIngredients);
                  }
                }

                const emitSolidOutputs = (isBonus: boolean): number => {
                  if (isManagedSilo && this.orbitalLogistics) {
                    this.orbitalLogistics.onSiloRocketPartCrafted(m, rec.resultCount);
                    this.statsHistory.recordItemProduced('rocket_part', rec.resultCount);
                    if (!isBonus) {
                      callbacks?.onMilestoneItem?.('rocket_part', rec.resultCount);
                    }
                    this.emitTriggerEventFast('craft-item', 'rocket_part', rec.resultCount, callbacks);
                    return rec.resultCount;
                  }
                  let emitted = 0;
                  if (rec.solidResults && rec.solidResults.length > 0) {
                    const sharedRoll = Math.random();
                    for (let sr = 0; sr < rec.solidResults.length; sr++) {
                      const res = rec.solidResults[sr];
                      if (res.count <= 0) continue;
                      let hit = true;
                      if (
                        typeof res.sharedProbabilityMin === 'number' &&
                        typeof res.sharedProbabilityMax === 'number'
                      ) {
                        hit = sharedRoll >= res.sharedProbabilityMin && sharedRoll < res.sharedProbabilityMax;
                      } else if (typeof res.probability === 'number' && res.probability < 1) {
                        hit = Math.random() < res.probability;
                      }
                      if (!hit) continue;
                      const outQ =
                        effectiveQualityBonus > 0
                          ? rollCapytorioQualityUpgrade(reqQuality, effectiveQualityBonus, maxUnlockedQuality)
                          : reqQuality;
                      const outKey = encodeQualityItemKey(res.item, outQ);
                      const prevOut = m.outputBuffer[outKey] ?? 0;
                      m.outputBuffer[outKey] = prevOut + res.count;
                      if (this.spoilageSystem.isItemSpoilable(outKey)) {
                        this.spoilageSystem.blendMachineOutputFreshness(
                          m.id,
                          outKey,
                          prevOut,
                          res.count,
                          craftedFreshness01
                        );
                      }
                      this.statsHistory.recordItemProduced(res.item, res.count);
                      emitted += res.count;
                      if (!isBonus) {
                        callbacks?.onMilestoneItem?.(res.item, res.count);
                      }
                      this.emitTriggerEventFast('craft-item', res.item, res.count, callbacks);
                    }
                  } else if (!isCapytorioFluidId(rec.result)) {
                    const outQ =
                      effectiveQualityBonus > 0
                        ? rollCapytorioQualityUpgrade(reqQuality, effectiveQualityBonus, maxUnlockedQuality)
                        : reqQuality;
                    const outKey = encodeQualityItemKey(rec.result, outQ);
                    const prevOut = m.outputBuffer[outKey] ?? 0;
                    m.outputBuffer[outKey] = prevOut + rec.resultCount;
                    if (this.spoilageSystem.isItemSpoilable(outKey)) {
                      this.spoilageSystem.blendMachineOutputFreshness(
                        m.id,
                        outKey,
                        prevOut,
                        rec.resultCount,
                        craftedFreshness01
                      );
                    }
                    this.statsHistory.recordItemProduced(rec.result, rec.resultCount);
                    emitted += rec.resultCount;
                    if (!isBonus) {
                      callbacks?.onMilestoneItem?.(rec.result, rec.resultCount);
                    }
                    this.emitTriggerEventFast('craft-item', rec.result, rec.resultCount, callbacks);
                  }
                  return emitted;
                };

                const emittedCount = emitSolidOutputs(false);
                if (rec.fluidResults && rec.fluidResults.length > 0) {
                  this.fluidNetwork.emitMachineFluidResults(m.id, rec.fluidResults);
                  for (let fr = 0; fr < rec.fluidResults.length; fr++) {
                    this.emitTriggerEventFast(
                      'craft-fluid',
                      rec.fluidResults[fr].fluid,
                      rec.fluidResults[fr].amount,
                      callbacks
                    );
                  }
                }
                const counted = emittedCount > 0 ? emittedCount : rec.resultCount;
                this.totalProduced += counted;
                this.score += 6 * counted;

                if (rec.allowProductivity === true) {
                  const machineBaseProd = getCapytorioMachineBaseProductivity(m.variantItemId);
                  const recipeTechProd = this.getRecipeProductivityBonus(rec.id);
                  const totalRecipeProd = Math.min(
                    MAX_RECIPE_PRODUCTIVITY_BONUS,
                    prodBonus + mods.prodBonus + machineBaseProd + recipeTechProd
                  );
                  m.productivityProgress += totalRecipeProd;
                  while (m.productivityProgress >= 1.0) {
                    const bonusSolidOk = !hasSolidResult || this.hasAssemblerSolidOutputRoom(m, rec);
                    const bonusFluidOk =
                      !rec.fluidResults ||
                      rec.fluidResults.length === 0 ||
                      this.fluidNetwork.hasMachineFluidOutputRoom(m.id, rec.fluidResults);
                    const bonusSiloOk =
                      !isManagedSilo || (managedSiloState !== null && managedSiloState.rocketPartsBuilt < 50);
                    if (bonusSolidOk && bonusFluidOk && bonusSiloOk) {
                      m.productivityProgress -= 1.0;
                      const bonusEmitted = emitSolidOutputs(true);
                      if (rec.fluidResults && rec.fluidResults.length > 0) {
                        this.fluidNetwork.emitMachineFluidResults(m.id, rec.fluidResults);
                        for (let fr = 0; fr < rec.fluidResults.length; fr++) {
                          this.emitTriggerEventFast(
                            'craft-fluid',
                            rec.fluidResults[fr].fluid,
                            rec.fluidResults[fr].amount,
                            callbacks
                          );
                        }
                      }
                      this.totalProduced += bonusEmitted > 0 ? bonusEmitted : rec.resultCount;
                    } else {
                      m.productivityProgress = Math.min(m.productivityProgress, 1.0);
                      break;
                    }
                  }
                } else {
                  m.productivityProgress = 0;
                }

                const nextSolidRoomOk = !hasSolidResult || this.hasAssemblerSolidOutputRoom(m, rec);
                const nextFluidRoomOk =
                  !rec.fluidResults ||
                  rec.fluidResults.length === 0 ||
                  this.fluidNetwork.hasMachineFluidOutputRoom(m.id, rec.fluidResults);
                const nextSiloOk =
                  !isManagedSilo ||
                  (managedSiloState !== null &&
                    managedSiloState.phase === 'building' &&
                    managedSiloState.rocketPartsBuilt < 50);
                if (!nextSolidRoomOk || !nextFluidRoomOk || !stillHasAll || !nextSiloOk) {
                  m.craftProgress = 0;
                  break;
                }
              }
            }
          } else {
            m.craftProgress = 0;
          }
        } else {
          m.craftProgress = 0;
        }
        // Authentic Factorio behavior: Assembling machines never auto-eject solid outputs directly
        // into adjacent chests or belts — finished items stay in `m.outputBuffer` until extracted
        // by an Inserter (e.g., into a Passive provider chest, Iron chest, belt, or downstream machine).
      } else if (m.type === 'lab') {
        if (mPower > 0 && this.activeTechId && isCapytorioResearchLab(m)) {
          const tech = TECH_BY_ID.get(this.activeTechId);
          if (tech && !tech.researchTrigger && hasTechScienceCost(tech)) {
            let consumedPack = false;
            const mods = this.computeMachineModuleModifiers(m, _moduleModScratch);
            const isBiolab = m.variantItemId === 'biolab';
            const biolabSpeedMult = isBiolab ? 2.0 : 1.0;
            const labQualityInfo = getCapytorioQualityInfo(m.quality);
            const labDrainMult =
              getCapytorioLabSciencePackDrain(m.variantItemId) *
              labQualityInfo.scienceDrainMultiplier;
            const labCostMult = this.getEffectiveTechCostMultiplier(tech);
            for (const sciId in tech.cost) {
              if (!Object.prototype.hasOwnProperty.call(tech.cost, sciId)) continue;
              const baseReq = tech.cost[sciId as CapytorioItemId] ?? 0;
              if (baseReq <= 0) continue;
              const reqCount = labCostMult > 1 ? Math.max(1, Math.round(baseReq * labCostMult)) : baseReq;
              const deliv = this.techDelivered[sciId] ?? 0;
              if (deliv >= reqCount) continue;

              let storedSciKey: CapytorioItemId | null = null;
              let storedPackQuality: CapytorioQualityId = 'normal';
              if ((m.inputBuffer[sciId] ?? 0) > 0) {
                storedSciKey = sciId;
              } else {
                const prefixLen = sciId.length;
                for (const rawKey in m.inputBuffer) {
                  if (!Object.prototype.hasOwnProperty.call(m.inputBuffer, rawKey)) continue;
                  if ((m.inputBuffer[rawKey] ?? 0) <= 0) continue;
                  if (
                    rawKey.length > prefixLen + 1 &&
                    rawKey.charCodeAt(prefixLen) === 64 &&
                    rawKey.startsWith(sciId)
                  ) {
                    storedSciKey = rawKey;
                    storedPackQuality = normalizeCapytorioQuality(rawKey.slice(prefixLen + 1));
                    break;
                  }
                }
              }

              if (storedSciKey) {
                const freshnessMult =
                  sciId === 'agricultural_science_pack'
                    ? this.spoilageSystem.getAgriculturalPackFreshness01(m.id, storedSciKey)
                    : 1.0;
                const researchProdMult = 1 + this.getLabProductivityBonusFraction() + mods.prodBonus;
                m.craftProgress +=
                  (clampedDt *
                    craftRate *
                    labSpeedMult *
                    biolabSpeedMult *
                    mods.speedMult *
                    freshnessMult *
                    researchProdMult) /
                  1.4;
                if (m.craftProgress >= 1.0) {
                  m.craftProgress -= 1.0;
                  const packDurability =
                    getCapytorioQualityInfo(storedPackQuality).sciencePackDurabilityMultiplier;
                  const effectivePackDrain = labDrainMult / packDurability;
                  const prevRem = m.scienceDrainByPack
                    ? (m.scienceDrainByPack[sciId] ?? 0)
                    : (m.scienceDrainRemainder ?? 0);
                  const nextDrain = prevRem + effectivePackDrain;
                  if (!m.scienceDrainByPack) m.scienceDrainByPack = {};
                  if (nextDrain >= 0.9999) {
                    const remAfter = Math.max(0, nextDrain - 1.0);
                    m.scienceDrainByPack[sciId] = remAfter;
                    m.scienceDrainRemainder = remAfter;
                    m.inputBuffer[storedSciKey] = (m.inputBuffer[storedSciKey] ?? 1) - 1;
                    if (m.inputBuffer[storedSciKey]! <= 0) delete m.inputBuffer[storedSciKey];
                    this.statsHistory.recordItemConsumed(sciId, 1);
                  } else {
                    m.scienceDrainByPack[sciId] = nextDrain;
                    m.scienceDrainRemainder = nextDrain;
                  }
                  this.techDelivered[sciId] = deliv + 1;
                  this.score += 25;
                  callbacks?.onMilestoneItem?.(sciId, 1);
                  consumedPack = true;
                }
                break;
              }
            }
            if (consumedPack) {
              this.checkAndCompleteActiveTech(callbacks);
            }
          }
        }
      } else if (m.type === 'splitter') {
        this.stepSplitterMachine(m, clampedDt, beltRate, hasActiveDogs, topoRev);
      } else if (m.type === 'tunnel') {
        this.stepTunnelMachine(m, clampedDt, beltRate, hasActiveDogs, topoRev);
      } else if (isCapytorioFunctionalInserter(m)) {
        if (mPower <= 0 || m.circuitEnabled === false) continue;
        if (
          this.heroPlayfulInserterPose.active &&
          this.heroPlayfulInserterPose.inserterId === m.id
        ) {
          continue;
        }
        const iFwdDx = DIR_DX[m.dir];
        const iFwdDz = DIR_DZ[m.dir];
        const iRightDx = -iFwdDz;
        const iRightDz = iFwdDx;
        const reach = getCapytorioInserterReach(m.variantItemId);
        const srcGx = m.gx - iFwdDx * reach;
        const srcGz = m.gz - iFwdDz * reach;
        const dstGx = m.gx + iFwdDx * reach;
        const dstGz = m.gz + iFwdDz * reach;
        const dropFromGx = dstGx - iFwdDx;
        const dropFromGz = dstGz - iFwdDz;
        const defaultReachDist = CAPYTORIO_TILE_SIZE * (reach - 0.1);
        if (m._simTopoRev !== topoRev) {
          const sM = this.getMachineAt(srcGx, srcGz) ?? null;
          const dM = this.getMachineAt(dstGx, dstGz) ?? null;
          m._cachedInsSrc = sM;
          m._cachedInsDst = dM;
          m._cachedInsSrcLandingPad = !sM && this.isLandingPadTile(srcGx, srcGz);
          m._cachedInsDstLandingPad = !dM && this.isLandingPadTile(dstGx, dstGz);
          if (dM && (dM.type === 'belt' || dM.type === 'splitter' || dM.type === 'tunnel')) {
            const tDx = DIR_DX[dM.dir];
            const tDz = DIR_DZ[dM.dir];
            const relX = dropFromGx - dstGx;
            const relZ = dropFromGz - dstGz;
            const tRightDx = -tDz;
            const tRightDz = tDx;
            const isLeft = relX === -tRightDx && relZ === -tRightDz;
            const isRight = relX === tRightDx && relZ === tRightDz;
            const dropLane: 0 | 1 = computeInserterBeltDropLane(m.dir, dM.dir, Boolean(m.flipped));
            const fCurve = dM.type === 'belt' ? this.getCachedBeltCurveShape(dM, topoRev) : 'straight';
            const dropProg = dM.type === 'splitter' ? 0.22 : isLeft || isRight ? 0.45 : 0.22;
            evalBeltItemLocalPose(fCurve, dropLane, dropProg, poseScratch);
            const tgtDx = (dstGx - m.gx) * CAPYTORIO_TILE_SIZE + tRightDx * poseScratch[0] - tDx * poseScratch[1];
            const tgtDz = (dstGz - m.gz) * CAPYTORIO_TILE_SIZE + tRightDz * poseScratch[0] - tDz * poseScratch[1];
            m._cachedInsDropLocalX = iRightDx * tgtDx + iRightDz * tgtDz;
            m._cachedInsDropLocalZ = -(iFwdDx * tgtDx + iFwdDz * tgtDz);
          } else {
            m._cachedInsDropLocalX = 0;
            m._cachedInsDropLocalZ = -defaultReachDist;
          }
          m._simTopoRev = topoRev;
        }
        const srcM = m._cachedInsSrc ?? undefined;
        const dstTarget = m._cachedInsDst ?? undefined;
        const preferredDropLane: 0 | 1 | undefined =
          dstTarget &&
          (dstTarget.type === 'belt' || dstTarget.type === 'splitter' || dstTarget.type === 'tunnel')
            ? computeInserterBeltDropLane(m.dir, dstTarget.dir, Boolean(m.flipped))
            : undefined;
        const spoilPrio = m.inserterSpoilPriority ?? 'none';
        const srcIsLandingPad = Boolean(m._cachedInsSrcLandingPad);
        if (m.variantItemId === 'burner_inserter') {
          this.trySelfFuelBurnerInserter(m, srcM, srcIsLandingPad);
          if (!this.ensureBurnerIgnited(m)) continue;
          if (m.inserterPhase && m.inserterPhase !== 'idle_pickup') {
            m.fuelTimer = Math.max(0, m.fuelTimer - clampedDt);
          }
        }
        const dstIsLandingPad = Boolean(m._cachedInsDstLandingPad);
        const srcCargoWagon =
          hasRailTrains && !srcM && !srcIsLandingPad
            ? this.railNetwork!.findParkedCargoWagonAt(srcGx, srcGz, this.srcCargoWagonScratch)
            : null;
        const dstCargoWagon =
          hasRailTrains && !dstTarget && !dstIsLandingPad
            ? this.railNetwork!.findParkedCargoWagonAt(dstGx, dstGz, this.dstCargoWagonScratch)
            : null;
        const dstLoco =
          hasRailTrains && !dstTarget && !dstIsLandingPad && !dstCargoWagon
            ? this.railNetwork!.findParkedLocomotiveAt(dstGx, dstGz, this.dstLocoScratch)
            : null;
        const srcKennel =
          !srcM && !srcIsLandingPad && !srcCargoWagon && this.sausageDogSystem
            ? this.sausageDogSystem.getKennelAt(srcGx, srcGz)
            : null;
        const dstKennel =
          !dstTarget && !dstIsLandingPad && !dstCargoWagon && !dstLoco && this.sausageDogSystem
            ? this.sausageDogSystem.getKennelAt(dstGx, dstGz)
            : null;
        this.activeInserterDstKennel = dstKennel;
        const hasValidDst = Boolean(
          dstTarget || dstIsLandingPad || dstCargoWagon || dstLoco || dstKennel
        );
        const effectiveStack = this.getEffectiveInserterStack(m);
        const insQualityMult = getCapytorioQualityInfo(m.quality).statMultiplier;
        const swingSpeed = 2.05 * mTierMult * insQualityMult * mPower;
        const reachSpeed = 4.6 * mTierMult * insQualityMult * mPower;
        const returnSpeed = 2.3 * mTierMult * insQualityMult * mPower;

        if (!m.inserterPhase) {
          m.inserterPhase = m.holdingItem
            ? 'carrying'
            : m.armSwing > 0.01
              ? 'returning'
              : 'idle_pickup';
          m.armExtend = m.holdingItem ? 1.0 : 0;
        } else if (m.inserterPhase === 'idle_pickup' && m.holdingItem) {
          const heldRecover = Math.max(1, m.inserterHeldCount ?? 1);
          m.inserterPhase =
            m.variantItemId === 'stack_inserter' && heldRecover < effectiveStack
              ? 'reaching'
              : 'carrying';
          m.armExtend = 1.0;
        }

        m.dropLocalX = m._cachedInsDropLocalX!;
        m.dropLocalZ = m._cachedInsDropLocalZ!;

        if (m.inserterPhase === 'idle_pickup') {
          m.armSwing = 0;
          m.armExtend = Math.max(0, (m.armExtend ?? 0) - clampedDt * reachSpeed);
          if (!m.holdingItem && hasValidDst) {
            if (srcM) {
              if (srcM.type === 'belt' || srcM.type === 'splitter' || srcM.type === 'tunnel') {
                let chosenBeltIdx = -1;
                let bestScore = spoilPrio === 'spoiled_first' ? Infinity : -Infinity;
                let bestInputCount = Infinity;
                const preferLeastBuffered =
                  spoilPrio === 'none' &&
                  dstTarget != null &&
                  (dstTarget.type === 'lab' || dstTarget.type === 'assembler');
                for (let bi = 0; bi < srcM.beltItems.length; bi++) {
                  const candItem = srcM.beltItems[bi];
                  if (
                    this.doesInserterAllowItem(m, candItem.item) &&
                    this.canInserterAcceptTargetItem(
                      dstTarget,
                      dstIsLandingPad,
                      dstCargoWagon,
                      dstLoco,
                      candItem.item,
                      dropFromGx,
                      dropFromGz,
                      undefined,
                      preferredDropLane
                    )
                  ) {
                    if (spoilPrio === 'none') {
                      if (!preferLeastBuffered) {
                        chosenBeltIdx = bi;
                        break;
                      }
                      const curCnt = dstTarget!.inputBuffer[candItem.item] ?? 0;
                      if (curCnt < bestInputCount) {
                        bestInputCount = curCnt;
                        chosenBeltIdx = bi;
                        if (curCnt === 0) break;
                      }
                      continue;
                    }
                    const score = this.scoreInserterSpoilCandidate(
                      candItem.item,
                      candItem.spoilage01,
                      spoilPrio
                    );
                    if (
                      spoilPrio === 'spoiled_first'
                        ? score < bestScore
                        : score > bestScore
                    ) {
                      bestScore = score;
                      chosenBeltIdx = bi;
                    }
                  }
                }
                if (chosenBeltIdx !== -1) {
                  const candItem = srcM.beltItems[chosenBeltIdx];
                  if (candItem.uid === undefined) candItem.uid = this.nextBeltItemUid++;
                  m.targetBeltUid = candItem.uid;
                  m.pickupLane = candItem.lane === 1 ? 1 : 0;
                  m.inserterPhase = 'reaching';
                  m.armExtend = 0.05;
                }
              } else if (
                srcM.type === 'drill' ||
                srcM.type === 'furnace' ||
                srcM.type === 'assembler' ||
                srcM.variantItemId === 'nuclear_reactor' ||
                srcM.variantItemId === 'asteroid_collector' ||
                srcM.variantItemId === 'agricultural_tower' ||
                srcM.variantItemId === 'captive_sausage_dog_kennel' ||
                srcM.variantItemId === 'cargo_landing_pad' ||
                srcM.variantItemId === 'space_platform_hub' ||
                srcM.variantItemId === 'landing_pad_unloading_bay' ||
                isCapytorioStorageChest(srcM)
              ) {
                const storageSrc =
                  srcM.variantItemId === 'landing_pad_unloading_bay'
                    ? (this.orbitalLogistics?.resolveLinkedStorageAnchor(this, srcM) ?? null)
                    : srcM;
                if (storageSrc) {
                  for (const k in storageSrc.outputBuffer) {
                    const cand = k as CapytorioItemId;
                    if (
                      (storageSrc.outputBuffer[cand] ?? 0) > 0 &&
                      this.doesInserterAllowItem(m, cand) &&
                      this.canInserterAcceptTargetItem(
                        dstTarget,
                        dstIsLandingPad,
                        dstCargoWagon,
                        dstLoco,
                        cand,
                        dropFromGx,
                        dropFromGz,
                        undefined,
                        preferredDropLane
                      )
                    ) {
                      m.targetBeltUid = undefined;
                      m.pickupLane = 0;
                      m.pickupLocalX = 0;
                      m.pickupLocalZ = defaultReachDist;
                      m.inserterPhase = 'reaching';
                      m.armExtend = 0.05;
                      break;
                    }
                  }
                }
              }
            } else if (srcCargoWagon && srcCargoWagon.car.cargoInventory) {
              for (const k in srcCargoWagon.car.cargoInventory) {
                const cand = k as CapytorioItemId;
                if (
                  (srcCargoWagon.car.cargoInventory[cand] ?? 0) > 0 &&
                  this.doesInserterAllowItem(m, cand) &&
                  this.canInserterAcceptTargetItem(
                    dstTarget,
                    dstIsLandingPad,
                    dstCargoWagon,
                    dstLoco,
                    cand,
                    dropFromGx,
                    dropFromGz,
                    srcCargoWagon,
                    preferredDropLane
                  )
                ) {
                  m.targetBeltUid = undefined;
                  m.pickupLane = 0;
                  m.pickupLocalX = 0;
                  m.pickupLocalZ = defaultReachDist;
                  m.inserterPhase = 'reaching';
                  m.armExtend = 0.05;
                  break;
                }
              }
            } else if (srcIsLandingPad) {
              for (const k in this.landingPadStorage) {
                const cand = k as CapytorioItemId;
                if (
                  (this.landingPadStorage[cand] ?? 0) > 0 &&
                  this.doesInserterAllowItem(m, cand) &&
                  this.canInserterAcceptTargetItem(
                    dstTarget,
                    dstIsLandingPad,
                    dstCargoWagon,
                    dstLoco,
                    cand,
                    dropFromGx,
                    dropFromGz,
                    undefined,
                    preferredDropLane
                  )
                ) {
                  m.targetBeltUid = undefined;
                  m.pickupLane = 0;
                  m.pickupLocalX = 0;
                  m.pickupLocalZ = defaultReachDist;
                  m.inserterPhase = 'reaching';
                  m.armExtend = 0.05;
                  break;
                }
              }
            } else if (srcKennel && srcKennel.storage) {
              for (const k in srcKennel.storage) {
                const cand = k as CapytorioItemId;
                if (
                  (srcKennel.storage[cand] ?? 0) > 0 &&
                  this.doesInserterAllowItem(m, cand) &&
                  this.canInserterAcceptTargetItem(
                    dstTarget,
                    dstIsLandingPad,
                    dstCargoWagon,
                    dstLoco,
                    cand,
                    dropFromGx,
                    dropFromGz,
                    undefined,
                    preferredDropLane
                  )
                ) {
                  m.targetBeltUid = undefined;
                  m.pickupLane = 0;
                  m.pickupLocalX = 0;
                  m.pickupLocalZ = defaultReachDist;
                  m.inserterPhase = 'reaching';
                  m.armExtend = 0.05;
                  break;
                }
              }
            } else if (this.spilledItems.length > 0) {
              const srcCenterX = srcGx * CAPYTORIO_TILE_SIZE;
              const srcCenterZ = srcGz * CAPYTORIO_TILE_SIZE;
              const halfTile = CAPYTORIO_TILE_SIZE * 0.65;
              const hitCount = this.spilledSpatialGrid.queryRectInto(
                srcCenterX - halfTile,
                srcCenterZ - halfTile,
                srcCenterX + halfTile,
                srcCenterZ + halfTile,
                this.spilledQueryScratch
              );
              for (let qi = 0; qi < hitCount; qi++) {
                const si = this.spilledQueryScratch[qi];
                const sp = this.spilledItems[si];
                if (!sp) continue;
                if (
                  sp.y <= 0.35 &&
                  Math.abs(sp.lx - srcCenterX) <= halfTile &&
                  Math.abs(sp.lz - srcCenterZ) <= halfTile &&
                  this.doesInserterAllowItem(m, sp.item) &&
                  this.canInserterAcceptTargetItem(
                    dstTarget,
                    dstIsLandingPad,
                    dstCargoWagon,
                    dstLoco,
                    sp.item,
                    dropFromGx,
                    dropFromGz,
                    undefined,
                    preferredDropLane
                  )
                ) {
                  m.targetBeltUid = -sp.uid;
                  m.pickupLane = 0;
                  const deltaX = sp.lx - m.gx * CAPYTORIO_TILE_SIZE;
                  const deltaZ = sp.lz - m.gz * CAPYTORIO_TILE_SIZE;
                  m.pickupLocalX = iRightDx * deltaX + iRightDz * deltaZ;
                  m.pickupLocalZ = -(iFwdDx * deltaX + iFwdDz * deltaZ);
                  m.inserterPhase = 'reaching';
                  m.armExtend = 0.05;
                  break;
                }
              }
            }
          }
        }

        if (m.inserterPhase === 'reaching') {
          m.armSwing = 0;
          const isStackInserter = m.variantItemId === 'stack_inserter';
          const targetHandCount = effectiveStack;
          let heldNow = m.holdingItem ? Math.max(1, m.inserterHeldCount ?? 1) : 0;
          let remaining = Math.max(0, targetHandCount - heldNow);
          let targetReady = heldNow > 0;

          m.armExtend = Math.min(1.0, (m.armExtend ?? 0) + clampedDt * reachSpeed);
          const shouldGrabNow = (m.armExtend ?? 0) >= 1.0 && remaining > 0;

          if (hasValidDst && remaining > 0) {
            if (srcM) {
              if (srcM.type === 'belt' || srcM.type === 'splitter' || srcM.type === 'tunnel') {
                let foundIdx = -1;
                if (spoilPrio === 'none' && !m.holdingItem) {
                  for (let bi = 0; bi < srcM.beltItems.length; bi++) {
                    if (srcM.beltItems[bi].uid === m.targetBeltUid) {
                      foundIdx = bi;
                      break;
                    }
                  }
                }
                if (foundIdx === -1 && srcM.beltItems.length > 0) {
                  let bestScore = spoilPrio === 'spoiled_first' ? Infinity : -Infinity;
                  let bestInputCount = Infinity;
                  const preferLeastBuffered =
                    spoilPrio === 'none' &&
                    !m.holdingItem &&
                    dstTarget != null &&
                    (dstTarget.type === 'lab' || dstTarget.type === 'assembler');
                  for (let bi = 0; bi < srcM.beltItems.length; bi++) {
                    const candItem = srcM.beltItems[bi];
                    if (m.holdingItem && candItem.item !== m.holdingItem) continue;
                    if (
                      this.doesInserterAllowItem(m, candItem.item) &&
                      this.canInserterAcceptTargetItem(
                        dstTarget,
                        dstIsLandingPad,
                        dstCargoWagon,
                        dstLoco,
                        candItem.item,
                        dropFromGx,
                        dropFromGz,
                        undefined,
                        preferredDropLane
                      )
                    ) {
                      if (spoilPrio === 'none') {
                        if (!preferLeastBuffered) {
                          foundIdx = bi;
                          m.targetBeltUid = candItem.uid;
                          break;
                        }
                        const curCnt = dstTarget!.inputBuffer[candItem.item] ?? 0;
                        if (curCnt < bestInputCount) {
                          bestInputCount = curCnt;
                          foundIdx = bi;
                          m.targetBeltUid = candItem.uid;
                          if (curCnt === 0) break;
                        }
                        continue;
                      }
                      const score = this.scoreInserterSpoilCandidate(
                        candItem.item,
                        candItem.spoilage01,
                        spoilPrio
                      );
                      if (spoilPrio === 'spoiled_first' ? score < bestScore : score > bestScore) {
                        bestScore = score;
                        foundIdx = bi;
                        m.targetBeltUid = candItem.uid;
                      }
                    }
                  }
                }
                if (foundIdx !== -1) {
                  const bItem = srcM.beltItems[foundIdx];
                  if (
                    (!m.holdingItem || bItem.item === m.holdingItem) &&
                    this.doesInserterAllowItem(m, bItem.item) &&
                    this.canInserterAcceptTargetItem(
                      dstTarget,
                      dstIsLandingPad,
                      dstCargoWagon,
                      dstLoco,
                      bItem.item,
                      dropFromGx,
                      dropFromGz,
                      undefined,
                      preferredDropLane
                    )
                  ) {
                    targetReady = true;
                    m.pickupLane = bItem.lane === 1 ? 1 : 0;
                    const sCurve = srcM.type === 'belt' ? this.getCachedBeltCurveShape(srcM, topoRev) : 'straight';
                    evalBeltItemLocalPose(sCurve, m.pickupLane, bItem.progress, poseScratch);
                    applyBeltItemSideGlideToPose(bItem, poseScratch);
                    const sDx = DIR_DX[srcM.dir];
                    const sDz = DIR_DZ[srcM.dir];
                    const sRightDx = -sDz;
                    const sRightDz = sDx;
                    const itemWorldDeltaX = (srcGx - m.gx) * CAPYTORIO_TILE_SIZE + sRightDx * poseScratch[0] - sDx * poseScratch[1];
                    const itemWorldDeltaZ = (srcGz - m.gz) * CAPYTORIO_TILE_SIZE + sRightDz * poseScratch[0] - sDz * poseScratch[1];
                    m.pickupLocalX = iRightDx * itemWorldDeltaX + iRightDz * itemWorldDeltaZ;
                    m.pickupLocalZ = -(iFwdDx * itemWorldDeltaX + iFwdDz * itemWorldDeltaZ);

                    if (shouldGrabNow) {
                      const pickedId = bItem.item;
                      const pickedSpoilable = this.spoilageSystem.isItemSpoilable(pickedId);
                      const firstSc = bItem.stackCount ?? 1;
                      const takeFirst = Math.min(firstSc, remaining);
                      if (takeFirst > 0) {
                        if (heldNow > 0 && m.holdingItem === pickedId) {
                          if (pickedSpoilable) {
                            const prevF = m.holdingSpoilage01 ?? 1.0;
                            const nextF = bItem.spoilage01 ?? 1.0;
                            m.holdingSpoilage01 = Math.max(
                              0,
                              Math.min(1, (prevF * heldNow + nextF * takeFirst) / (heldNow + takeFirst))
                            );
                          }
                          heldNow += takeFirst;
                          m.inserterHeldCount = heldNow;
                        } else {
                          m.holdingItem = pickedId;
                          heldNow = takeFirst;
                          m.inserterHeldCount = heldNow;
                          m.holdingSpoilage01 = bItem.spoilage01;
                        }
                        remaining -= takeFirst;
                        if (firstSc > takeFirst) {
                          bItem.stackCount = firstSc - takeFirst;
                        } else {
                          srcM.beltItems.splice(foundIdx, 1);
                        }
                      }
                      // Gather additional matching items currently on the belt tile up to targetHandCount
                      for (let bi = srcM.beltItems.length - 1; bi >= 0 && remaining > 0; bi--) {
                        const extraB = srcM.beltItems[bi];
                        if (extraB.item !== pickedId) continue;
                        const sc = extraB.stackCount ?? 1;
                        const takeExtra = Math.min(sc, remaining);
                        if (takeExtra <= 0) continue;
                        if (pickedSpoilable) {
                          const prevF = m.holdingSpoilage01 ?? 1.0;
                          const nextF = extraB.spoilage01 ?? 1.0;
                          m.holdingSpoilage01 = Math.max(
                            0,
                            Math.min(1, (prevF * heldNow + nextF * takeExtra) / (heldNow + takeExtra))
                          );
                        }
                        heldNow += takeExtra;
                        m.inserterHeldCount = heldNow;
                        remaining -= takeExtra;
                        if (sc > takeExtra) {
                          extraB.stackCount = sc - takeExtra;
                        } else {
                          srcM.beltItems.splice(bi, 1);
                        }
                      }
                    }
                  }
                }
              } else if (
                srcM.type === 'drill' ||
                srcM.type === 'furnace' ||
                srcM.type === 'assembler' ||
                srcM.variantItemId === 'nuclear_reactor' ||
                srcM.variantItemId === 'asteroid_collector' ||
                srcM.variantItemId === 'agricultural_tower' ||
                srcM.variantItemId === 'captive_sausage_dog_kennel' ||
                srcM.variantItemId === 'cargo_landing_pad' ||
                srcM.variantItemId === 'space_platform_hub' ||
                srcM.variantItemId === 'landing_pad_unloading_bay' ||
                isCapytorioStorageChest(srcM)
              ) {
                const storageSrc =
                  srcM.variantItemId === 'landing_pad_unloading_bay'
                    ? (this.orbitalLogistics?.resolveLinkedStorageAnchor(this, srcM) ?? null)
                    : srcM;
                m.pickupLocalX = 0;
                m.pickupLocalZ = defaultReachDist;
                if (storageSrc) {
                  const isSlotContainer = isSlotTrackedOutputContainer(storageSrc);
                  let chosenCand: CapytorioItemId | null = null;
                  let chosenFreshness: number | undefined = undefined;
                  let bestScore = spoilPrio === 'spoiled_first' ? Infinity : -Infinity;
                  for (const k in storageSrc.outputBuffer) {
                    const cand = k as CapytorioItemId;
                    if (m.holdingItem && cand !== m.holdingItem) continue;
                    if (
                      (storageSrc.outputBuffer[cand] ?? 0) > 0 &&
                      this.doesInserterAllowItem(m, cand) &&
                      this.canInserterAcceptTargetItem(
                        dstTarget,
                        dstIsLandingPad,
                        dstCargoWagon,
                        dstLoco,
                        cand,
                        dropFromGx,
                        dropFromGz,
                        undefined,
                        preferredDropLane
                      )
                    ) {
                      const bucketFresh = this.spoilageSystem.isItemSpoilable(cand)
                        ? this.spoilageSystem.getMachineOutputFreshness01(
                            storageSrc.id,
                            cand,
                            isSlotContainer,
                            spoilPrio
                          )
                        : undefined;
                      if (spoilPrio === 'none') {
                        chosenCand = cand;
                        chosenFreshness = bucketFresh;
                        break;
                      }
                      const score = this.scoreInserterSpoilCandidate(cand, bucketFresh, spoilPrio);
                      if (spoilPrio === 'spoiled_first' ? score < bestScore : score > bestScore) {
                        bestScore = score;
                        chosenCand = cand;
                        chosenFreshness = bucketFresh;
                      }
                    }
                  }
                  if (chosenCand) {
                    targetReady = true;
                    if (shouldGrabNow) {
                      const avail = storageSrc.outputBuffer[chosenCand] ?? 0;
                      const take = Math.min(avail, remaining);
                      if (take > 0) {
                        const isSpoil = this.spoilageSystem.isItemSpoilable(chosenCand);
                        let takeFresh = chosenFreshness;
                        if (isSlotContainer && isSpoil) {
                          this.spoilageSystem.extractFromContainerSlots(
                            CapytorioSpoilageSystem.chestSlotKey(storageSrc.id, chosenCand),
                            chosenCand,
                            take,
                            spoilPrio,
                            this.spoilageSlotExtractScratch
                          );
                          takeFresh = this.spoilageSlotExtractScratch.freshness01;
                        }
                        if (heldNow > 0 && m.holdingItem === chosenCand) {
                          if (isSpoil) {
                            const prevF = m.holdingSpoilage01 ?? 1.0;
                            const nextF = takeFresh ?? 1.0;
                            m.holdingSpoilage01 = Math.max(
                              0,
                              Math.min(1, (prevF * heldNow + nextF * take) / (heldNow + take))
                            );
                          }
                          heldNow += take;
                          m.inserterHeldCount = heldNow;
                        } else {
                          m.holdingItem = chosenCand;
                          heldNow = take;
                          m.inserterHeldCount = heldNow;
                          m.holdingSpoilage01 = takeFresh;
                        }
                        remaining -= take;
                        const nextAvail = avail - take;
                        if (nextAvail <= 0) {
                          delete storageSrc.outputBuffer[chosenCand];
                        } else {
                          storageSrc.outputBuffer[chosenCand] = nextAvail;
                        }
                      }
                    }
                  }
                }
              }
            } else if (srcCargoWagon && srcCargoWagon.car.cargoInventory) {
              m.pickupLocalX = 0;
              m.pickupLocalZ = defaultReachDist;
              let chosenWagonCand: CapytorioItemId | null = null;
              let bestWagonScore = spoilPrio === 'spoiled_first' ? Infinity : -Infinity;
              for (const k in srcCargoWagon.car.cargoInventory) {
                const cand = k as CapytorioItemId;
                if (m.holdingItem && cand !== m.holdingItem) continue;
                if (
                  (srcCargoWagon.car.cargoInventory[cand] ?? 0) > 0 &&
                  this.doesInserterAllowItem(m, cand) &&
                  this.canInserterAcceptTargetItem(
                    dstTarget,
                    dstIsLandingPad,
                    dstCargoWagon,
                    dstLoco,
                    cand,
                    dropFromGx,
                    dropFromGz,
                    srcCargoWagon,
                    preferredDropLane
                  )
                ) {
                  if (spoilPrio === 'none') {
                    chosenWagonCand = cand;
                    break;
                  }
                  const wFresh = this.spoilageSystem.isItemSpoilable(cand)
                    ? this.spoilageSystem.peekContainerSlotFreshness01(
                        CapytorioSpoilageSystem.wagonSlotKey(
                          srcCargoWagon.train.id,
                          srcCargoWagon.car.id,
                          cand
                        ),
                        spoilPrio
                      )
                    : undefined;
                  const score = this.scoreInserterSpoilCandidate(cand, wFresh, spoilPrio);
                  if (spoilPrio === 'spoiled_first' ? score < bestWagonScore : score > bestWagonScore) {
                    bestWagonScore = score;
                    chosenWagonCand = cand;
                  }
                }
              }
              if (chosenWagonCand) {
                targetReady = true;
                if (shouldGrabNow) {
                  const ext = this.railNetwork!.extractFromCargoWagon(
                    srcCargoWagon.train.id,
                    srcCargoWagon.car.id,
                    chosenWagonCand,
                    remaining,
                    this.cargoExtractScratch
                  );
                  if (ext && ext.count > 0) {
                    const isSpoil = this.spoilageSystem.isItemSpoilable(ext.itemId);
                    let takeFresh: number | undefined = undefined;
                    if (isSpoil) {
                      this.spoilageSystem.extractFromContainerSlots(
                        CapytorioSpoilageSystem.wagonSlotKey(
                          srcCargoWagon.train.id,
                          srcCargoWagon.car.id,
                          ext.itemId
                        ),
                        ext.itemId,
                        ext.count,
                        spoilPrio,
                        this.spoilageSlotExtractScratch
                      );
                      takeFresh = this.spoilageSlotExtractScratch.freshness01;
                    }
                    if (heldNow > 0 && m.holdingItem === ext.itemId) {
                      if (isSpoil) {
                        const prevF = m.holdingSpoilage01 ?? 1.0;
                        const nextF = takeFresh ?? 1.0;
                        m.holdingSpoilage01 = Math.max(
                          0,
                          Math.min(1, (prevF * heldNow + nextF * ext.count) / (heldNow + ext.count))
                        );
                      }
                      heldNow += ext.count;
                      m.inserterHeldCount = heldNow;
                    } else {
                      m.holdingItem = ext.itemId;
                      heldNow = ext.count;
                      m.inserterHeldCount = heldNow;
                      m.holdingSpoilage01 = takeFresh;
                    }
                    remaining -= ext.count;
                  }
                }
              }
            } else if (srcIsLandingPad) {
              m.pickupLocalX = 0;
              m.pickupLocalZ = defaultReachDist;
              for (const k in this.landingPadStorage) {
                const cand = k as CapytorioItemId;
                if (m.holdingItem && cand !== m.holdingItem) continue;
                const avail = this.landingPadStorage[cand] ?? 0;
                if (
                  avail > 0 &&
                  this.doesInserterAllowItem(m, cand) &&
                  this.canInserterAcceptTargetItem(
                    dstTarget,
                    dstIsLandingPad,
                    dstCargoWagon,
                    dstLoco,
                    cand,
                    dropFromGx,
                    dropFromGz,
                    undefined,
                    preferredDropLane
                  )
                ) {
                  targetReady = true;
                  if (shouldGrabNow) {
                    const take = Math.min(avail, remaining);
                    if (take > 0) {
                      if (heldNow > 0 && m.holdingItem === cand) {
                        heldNow += take;
                        m.inserterHeldCount = heldNow;
                      } else {
                        m.holdingItem = cand;
                        heldNow = take;
                        m.inserterHeldCount = heldNow;
                        m.holdingSpoilage01 = undefined;
                      }
                      remaining -= take;
                      const nextAvail = avail - take;
                      if (nextAvail <= 0) delete this.landingPadStorage[cand];
                      else this.landingPadStorage[cand] = nextAvail;
                    }
                  }
                  break;
                }
              }
            } else if (srcKennel && srcKennel.storage) {
              m.pickupLocalX = 0;
              m.pickupLocalZ = defaultReachDist;
              for (const k in srcKennel.storage) {
                const cand = k as CapytorioItemId;
                if (m.holdingItem && cand !== m.holdingItem) continue;
                if (
                  (srcKennel.storage[cand] ?? 0) > 0 &&
                  this.doesInserterAllowItem(m, cand) &&
                  this.canInserterAcceptTargetItem(
                    dstTarget,
                    dstIsLandingPad,
                    dstCargoWagon,
                    dstLoco,
                    cand,
                    dropFromGx,
                    dropFromGz,
                    undefined,
                    preferredDropLane
                  )
                ) {
                  targetReady = true;
                  if (shouldGrabNow) {
                    const takenCount =
                      this.sausageDogSystem?.takeSingleItemFromKennel?.(srcKennel.id, cand, remaining) ?? 0;
                    if (takenCount > 0) {
                      if (heldNow > 0 && m.holdingItem === cand) {
                        heldNow += takenCount;
                        m.inserterHeldCount = heldNow;
                      } else {
                        m.holdingItem = cand;
                        heldNow = takenCount;
                        m.inserterHeldCount = heldNow;
                        m.holdingSpoilage01 = undefined;
                      }
                      remaining -= takenCount;
                      this.wakeMachinesAroundKennel(srcKennel.gx, srcKennel.gz);
                    }
                  }
                  break;
                }
              }
            } else if (this.spilledItems.length > 0) {
              const targetSpillUid = m.targetBeltUid !== undefined && m.targetBeltUid < 0 ? -m.targetBeltUid : -1;
              const srcCenterX = srcGx * CAPYTORIO_TILE_SIZE;
              const srcCenterZ = srcGz * CAPYTORIO_TILE_SIZE;
              const halfTile = CAPYTORIO_TILE_SIZE * 0.65;
              let foundIdx = -1;
              if (targetSpillUid > 0 && !m.holdingItem) {
                for (let si = 0; si < this.spilledItems.length; si++) {
                  if (this.spilledItems[si].uid === targetSpillUid) {
                    foundIdx = si;
                    break;
                  }
                }
              }
              if (foundIdx === -1) {
                for (let si = 0; si < this.spilledItems.length; si++) {
                  const sp = this.spilledItems[si];
                  if (m.holdingItem && sp.item !== m.holdingItem) continue;
                  if (
                    sp.y <= 0.35 &&
                    Math.abs(sp.lx - srcCenterX) <= halfTile &&
                    Math.abs(sp.lz - srcCenterZ) <= halfTile &&
                    this.doesInserterAllowItem(m, sp.item) &&
                    this.canInserterAcceptTargetItem(
                      dstTarget,
                      dstIsLandingPad,
                      dstCargoWagon,
                      dstLoco,
                      sp.item,
                      dropFromGx,
                      dropFromGz,
                      undefined,
                      preferredDropLane
                    )
                  ) {
                    foundIdx = si;
                    m.targetBeltUid = -sp.uid;
                    break;
                  }
                }
              }
              if (foundIdx !== -1) {
                const sp = this.spilledItems[foundIdx];
                if (
                  (!m.holdingItem || sp.item === m.holdingItem) &&
                  this.doesInserterAllowItem(m, sp.item) &&
                  this.canInserterAcceptTargetItem(
                    dstTarget,
                    dstIsLandingPad,
                    dstCargoWagon,
                    dstLoco,
                    sp.item,
                    dropFromGx,
                    dropFromGz,
                    undefined,
                    preferredDropLane
                  )
                ) {
                  targetReady = true;
                  const deltaX = sp.lx - m.gx * CAPYTORIO_TILE_SIZE;
                  const deltaZ = sp.lz - m.gz * CAPYTORIO_TILE_SIZE;
                  m.pickupLocalX = iRightDx * deltaX + iRightDz * deltaZ;
                  m.pickupLocalZ = -(iFwdDx * deltaX + iFwdDz * deltaZ);
                  if (shouldGrabNow) {
                    const pickedId = sp.item;
                    if (heldNow > 0 && m.holdingItem === pickedId) {
                      heldNow += 1;
                      m.inserterHeldCount = heldNow;
                    } else {
                      m.holdingItem = pickedId;
                      heldNow = 1;
                      m.inserterHeldCount = heldNow;
                      m.holdingSpoilage01 = undefined;
                    }
                    remaining -= 1;
                    this.spilledItems.splice(foundIdx, 1);
                    // Gather additional matching spilled items in pickup footprint up to targetHandCount
                    for (let si = this.spilledItems.length - 1; si >= 0 && remaining > 0; si--) {
                      const extraSp = this.spilledItems[si];
                      if (
                        extraSp.item === pickedId &&
                        extraSp.y <= 0.35 &&
                        Math.abs(extraSp.lx - srcCenterX) <= halfTile &&
                        Math.abs(extraSp.lz - srcCenterZ) <= halfTile
                      ) {
                        heldNow += 1;
                        m.inserterHeldCount = heldNow;
                        remaining -= 1;
                        this.spilledItems.splice(si, 1);
                      }
                    }
                    this.spilledSpatialGridDirty = true;
                  }
                }
              }
            }
          }

          if (m.holdingItem && heldNow > 0) {
            // Factorio 2.1.26 Space Age: stack_inserter strictly enforces wait_for_full_hand
            // before swinging to drop; all other inserters swing immediately once holding items.
            const handFull = heldNow >= targetHandCount;
            if (!isStackInserter || handFull) {
              m.targetBeltUid = undefined;
              m.inserterPhase = 'carrying';
              m.armExtend = 1.0;
              m.armSwing = 0;
            } else {
              m.armExtend = 1.0;
              m.targetBeltUid = undefined;
            }
          } else if (!targetReady) {
            m.inserterPhase = 'idle_pickup';
            m.armExtend = 0;
            m.targetBeltUid = undefined;
          }
        } else if (m.inserterPhase === 'carrying') {
          if (!m.holdingItem) {
            m.inserterHeldCount = 0;
            m.inserterPhase = 'returning';
          } else {
            m.armSwing = Math.min(1.0, m.armSwing + clampedDt * swingSpeed);
            m.armExtend = 1.0;
            if (m.armSwing >= 1.0 && hasValidDst) {
              let held = Math.max(1, m.inserterHeldCount ?? 1);
              const dstIsBeltLike =
                dstTarget !== undefined &&
                (dstTarget.type === 'belt' || dstTarget.type === 'splitter' || dstTarget.type === 'tunnel');

              if (dstIsBeltLike && dstTarget) {
                const dropCount =
                  m.variantItemId === 'stack_inserter'
                    ? Math.min(held, this.getBeltStackHeight())
                    : 1;
                const delivered = this.tryAcceptItemIntoTarget(
                  dstTarget,
                  m.holdingItem,
                  dropFromGx,
                  dropFromGz,
                  preferredDropLane,
                  undefined,
                  true,
                  dropCount,
                  m.holdingSpoilage01
                );
                if (delivered) {
                  held -= dropCount;
                }
              } else {
                const heldIsSpoilable = this.spoilageSystem.isItemSpoilable(m.holdingItem);
                let kennelDeposited = false;
                while (held > 0) {
                  const delivered = dstTarget
                    ? this.tryAcceptItemIntoTarget(
                        dstTarget,
                        m.holdingItem,
                        dropFromGx,
                        dropFromGz,
                        preferredDropLane,
                        undefined,
                        true,
                        1,
                        m.holdingSpoilage01
                      )
                    : dstIsLandingPad
                      ? this.tryAcceptItemIntoLandingPad(m.holdingItem, 1)
                      : dstCargoWagon
                        ? this.railNetwork!.insertIntoCargoWagon(
                            dstCargoWagon.train.id,
                            dstCargoWagon.car.id,
                            m.holdingItem,
                            1
                          ) > 0
                        : dstLoco
                          ? this.railNetwork!.insertFuelIntoLocomotive(
                              dstLoco.trainId,
                              dstLoco.carId,
                              m.holdingItem,
                              1
                            ) > 0
                          : dstKennel
                            ? (this.sausageDogSystem?.depositItemIntoKennel?.(
                                dstKennel.id,
                                m.holdingItem,
                                1,
                                true
                              ) ?? 0) > 0
                            : false;
                  if (!delivered) break;
                  if (dstCargoWagon && heldIsSpoilable) {
                    this.spoilageSystem.insertIntoContainerSlots(
                      CapytorioSpoilageSystem.wagonSlotKey(
                        dstCargoWagon.train.id,
                        dstCargoWagon.car.id,
                        m.holdingItem
                      ),
                      m.holdingItem,
                      1,
                      m.holdingSpoilage01 ?? 1.0
                    );
                  }
                  if (!dstTarget && !dstIsLandingPad && !dstCargoWagon && !dstLoco && dstKennel) {
                    kennelDeposited = true;
                  }
                  held -= 1;
                }
                if (kennelDeposited && dstKennel) {
                  this.wakeMachinesAroundKennel(dstKennel.gx, dstKennel.gz);
                }
              }

              if (held <= 0) {
                m.holdingItem = null;
                m.inserterHeldCount = 0;
                m.holdingSpoilage01 = undefined;
                m.armSwing = 1.0;
                m.inserterPhase = 'returning';
              } else {
                m.inserterHeldCount = held;
              }
            }
          }
        } else if (m.inserterPhase === 'returning') {
          m.armSwing = Math.max(0, m.armSwing - clampedDt * returnSpeed);
          m.armExtend = Math.max(0, (m.armExtend ?? 1.0) - clampedDt * returnSpeed * 1.4);
          if (m.armSwing <= 0.001) {
            m.armSwing = 0;
            m.armExtend = 0;
            m.inserterPhase = 'idle_pickup';
          }
        }
        this.activeInserterDstKennel = null;
      } else if (isCapytorioGateVariant(m.variantItemId)) {
        // Gate auto-open for Capybara hero, friendly vehicles, and trains — NEVER for Sausage Dogs!
        const gateLx = m.gx * CAPYTORIO_TILE_SIZE;
        const gateLz = m.gz * CAPYTORIO_TILE_SIZE;
        const openRadiusSq = 64.0; // 8.0m (3.2 tiles)
        const hdx = this.heroLx - gateLx;
        const hdz = this.heroLz - gateLz;
        let shouldOpen = hdx * hdx + hdz * hdz <= openRadiusSq;
        if (!shouldOpen && this.vehicleSystem) {
          const vehicles = this.vehicleSystem.getAllVehicles();
          for (let vi = 0; vi < vehicles.length; vi++) {
            const v = vehicles[vi];
            const dx = v.lx - gateLx;
            const dz = v.lz - gateLz;
            if (dx * dx + dz * dz <= openRadiusSq) {
              shouldOpen = true;
              break;
            }
          }
        }
        if (!shouldOpen && this.railNetwork) {
          const trains = this.railNetwork.getAllTrains();
          for (let ti = 0; ti < trains.length && !shouldOpen; ti++) {
            const cars = trains[ti].cars;
            for (let ci = 0; ci < cars.length; ci++) {
              const c = cars[ci];
              const dx = c.lx - gateLx;
              const dz = c.lz - gateLz;
              if (dx * dx + dz * dz <= openRadiusSq) {
                shouldOpen = true;
                break;
              }
            }
          }
        }
        const curOpen = m.gateOpen01 ?? 0;
        m.gateOpen01 = shouldOpen
          ? Math.min(1, curOpen + clampedDt * 4.5)
          : Math.max(0, curOpen - clampedDt * 4.5);
      } else if (isCapytorioTurretVariant(m.variantItemId)) {
        this.stepTurretMachine(m, clampedDt, hasActiveDogs, callbacks);
      }

      // Accumulate active industrial emissions ONLY from machines actively working this tick
      const progressed =
        m.craftProgress !== prevProgress ||
        m.fuelTimer !== prevFuel ||
        this.totalProduced !== prevTotalProduced;
      if (progressed) {
        let machineEmit = 0;
        if (m.type === 'drill') {
          machineEmit = (isCapytorioBurnerMachine(m) ? 0.2 : 0.167) * clampedDt;
        } else if (m.type === 'furnace') {
          machineEmit = (isCapytorioBurnerMachine(m) ? 0.035 : 0.067) * clampedDt;
        } else if (m.type === 'assembler') {
          machineEmit = 0.067 * clampedDt;
        }
        if (machineEmit > 0) {
          frameEmissionUnits += machineEmit;
          this.pollutionGrid.emitAtTile(m.gx, m.gz, machineEmit);
        }
        if (this.totalProduced !== prevTotalProduced) {
          this.wakeMachineAndNeighbors(m);
        }
      }

      // Update Factorio-style entity sleep state (never sleeps gates, turrets, fluid/heat generators, or active workers)
      if (this.sleepWakeEnabled && !neverSleeps) {
        const inserterActive =
          isCapytorioFunctionalInserter(m) &&
          (m.inserterPhase !== 'idle_pickup' ||
            m.holdingItem !== null ||
            m.armSwing !== prevArmSwing ||
            (m.armExtend ?? 0) !== prevArmExtend ||
            m.inserterPhase !== prevPhase ||
            m.holdingItem !== prevHolding ||
            hasRailTrains);
        const beltLikeActive =
          (m.type === 'splitter' || m.type === 'tunnel') &&
          (m.beltItems.length > 0 || prevBeltLen > 0);
        const didWork = progressed || inserterActive || beltLikeActive;
        if (didWork) {
          m._simAwake = true;
          m._simIdleTicks = 0;
          if (
            isCapytorioFunctionalInserter(m) &&
            (m.holdingItem !== prevHolding || (m.inserterHeldCount ?? 0) !== prevHeldCount) &&
            m._cachedInsSrc
          ) {
            this.wakeMachineAndNeighbors(m._cachedInsSrc);
            if (this.spilledItems.length > 0) this.spilledSpatialGridDirty = true;
          }
        } else {
          const nextIdle = (m._simIdleTicks ?? 0) + 1;
          m._simIdleTicks = nextIdle;
          if (nextIdle >= 3) {
            m._simAwake = false;
            m._simSleepInCount = this.countMapValues(m.inputBuffer);
            m._simSleepOutCount = this.countMapValues(m.outputBuffer);
          }
        }
      }
    }

    // Update Factorio-authentic 32x32-tile chunk Pollution Grid (grass/tree absorption + 2%/s diffusion)
    const instantRatePerMin = clampedDt > 1e-5 ? (frameEmissionUnits / clampedDt) * 60 : 0;
    this.pollutionRatePerMin = this.pollutionRatePerMin * 0.9 + instantRatePerMin * 0.1;
    this.pollutionGrid.step(clampedDt, this.pollutionTerrainSampler);
    this.pollutionUnits = this.pollutionGrid.getTotalPollutionUnits();
    this.pollutionRadiusTiles = this.pollutionGrid.getEffectiveRadiusTiles();

    this.lastAwakeMachineCount = beltStats.awakeBeltTiles + awakeNonBeltCount;
    this.lastSleepingMachineCount = Math.max(
      0,
      this.activeMachineStepList.length - this.lastAwakeMachineCount
    );
    this.lastAwakeBeltLineCount = beltStats.awakeLines;
    profGauge('awake_machines', this.lastAwakeMachineCount);
    profGauge('sleeping_machines', this.lastSleepingMachineCount);
    profGauge('belt_lines', this.beltTransportLines.length);
    profGauge('pollution_radius', Math.round(this.pollutionRadiusTiles));
    profSubEnd('capy_sim_machines');

    // Step rolling felled trees (PR #62 + PR #67 solid-body logs & orange drops)
    profSubStart('capy_sim_world');
    this.invalidateTileMemo();
    this.tileMemoActive = true;
    try {
      if (this.fallenTrees.length > 0) {
        profSubStart('capy_world_trees');
        this.fallenTreeStepCallbacks.onTreeGroundImpact = callbacks?.onTreeGroundImpact;
        stepFallenTrees(this.fallenTrees, clampedDt, this.fallenTreeStepCallbacks);
        profSubEnd('capy_world_trees');
      }

      // Step Milestone 2 & 3 subsystems (zero per-frame heap allocations!)
      const embarkedVeh = this.vehicleSystem?.getEmbarkedVehicle() ?? null;
      const embarkedTrainNow = this.getEmbarkedTrain();
      const heroInVehicle = embarkedVeh !== null || embarkedTrainNow !== null;
      if (this.railNetwork) {
        profSubStart('capy_world_rails');
        this.railStepCtx.heroLx = this.heroLx;
        this.railStepCtx.heroLz = this.heroLz;
        this.railStepCtx.heroInVehicle = heroInVehicle;
        this.railStepCtx.freeBuildMode = this.freeBuildMode;
        this.railNetwork.step(clampedDt, this.railStepCtx);
        profSubEnd('capy_world_rails');
      }
      if (this.vehicleSystem) {
        profSubStart('capy_world_vehicles');
        this.vehicleStepCtx.moveX = this.vehicleMoveX;
        this.vehicleStepCtx.moveZ = this.vehicleMoveZ;
        this.vehicleStepCtx.fireHeld = this.vehicleFireHeld;
        this.vehicleStepCtx.freeBuildMode = this.freeBuildMode;
        this.vehicleSystem.step(clampedDt, this.vehicleStepCtx);
        this.stepCapytronLogisticRequests(clampedDt);
        profSubEnd('capy_world_vehicles');
      }
      if (this.sausageDogSystem) {
        if (!this.sausageDogsEnabled || this.surfaceId === 'zappy_world') {
          if (
            this.sausageDogSystem.getActiveDogs().length > 0 ||
            this.sausageDogSystem.getKennels().length > 0
          ) {
            this.sausageDogSystem.reset();
          }
        } else {
          this.dogStepCtx.heroLx = this.heroLx;
          this.dogStepCtx.heroLy = this.heroLy;
          this.dogStepCtx.heroLz = this.heroLz;
          this.dogStepCtx.heroRadius = HERO_COLLISION_RADIUS;
          this.dogStepCtx.heroInVehicle = heroInVehicle;
          this.dogStepCtx.topologyRevision = this.topologyRevision;
          // Activity score now reflects genuine active industrial pollution + produced output
          // (passive belts/chests/poles contribute 0 so early-game layouts are never rushed).
          this.dogStepCtx.factoryActivityScore =
            this.pollutionUnits * 0.85 + this.totalProduced * 0.12;
          this.dogStepCtx.pollutionUnits = this.pollutionUnits;
          this.dogStepCtx.pollutionRadiusTiles = this.pollutionRadiusTiles;
          this.sausageDogSystem.step(clampedDt, this.dogStepCtx);
        }
      }
      if (this.heroWeaponCooldownSec > 0) {
        this.heroWeaponCooldownSec = Math.max(0, this.heroWeaponCooldownSec - clampedDt);
      }
      if (this.localArtilleryTurretCooldowns.size > 0) {
        for (const [id, cd] of this.localArtilleryTurretCooldowns) {
          const next = cd - clampedDt;
          if (next <= 0) this.localArtilleryTurretCooldowns.delete(id);
          else this.localArtilleryTurretCooldowns.set(id, next);
        }
      }
      if (this.localArtilleryWagonCooldowns.size > 0) {
        for (const [id, cd] of this.localArtilleryWagonCooldowns) {
          const next = cd - clampedDt;
          if (next <= 0) this.localArtilleryWagonCooldowns.delete(id);
          else this.localArtilleryWagonCooldowns.set(id, next);
        }
      }
      const combatPool = this.sausageDogSystem?.getCombatPool?.();
      if (combatPool) {
        this.combatPoolStepCtx.heroLx = this.heroLx;
        this.combatPoolStepCtx.heroLz = this.heroLz;
        combatPool.step(clampedDt, this.combatPoolStepCtx);
      }
      this.lavaWorldKernel?.step(this, clampedDt, this.heroLx, this.heroLz, callbacks);
      this.zappyWorldKernel?.step(this, clampedDt, this.heroLx, this.heroLz, callbacks);
      this.isSteppingEngineTick = true;
      try {
        this.swampWorldKernel?.step(this, clampedDt, this.heroLx, this.heroLz, callbacks);
      } finally {
        this.isSteppingEngineTick = false;
      }
      this.penguinWorldKernel?.step(this, clampedDt, this.heroLx, this.heroLz, callbacks);
      // Cross-surface Factorio 2.1.26 Spoilage & Freshness step (active on ALL surfaces including Capys World Biolabs)
      let wagonRefCount = 0;
      if (this.railNetwork) {
        const trains = this.railNetwork.getAllTrains();
        for (let ti = 0; ti < trains.length; ti++) {
          const tr = trains[ti];
          for (let ci = 0; ci < tr.cars.length; ci++) {
            const car = tr.cars[ci];
            if (car.kind !== 'cargo_wagon' || !car.cargoInventory) continue;
            const slot = this.spoilageWagonsScratch[wagonRefCount];
            const gx = Math.round(car.lx / CAPYTORIO_TILE_SIZE);
            const gz = Math.round(car.lz / CAPYTORIO_TILE_SIZE);
            if (slot) {
              slot.trainId = tr.id;
              slot.carId = car.id;
              slot.gx = gx;
              slot.gz = gz;
              slot.cargoInventory = car.cargoInventory;
            } else {
              this.spoilageWagonsScratch.push({
                trainId: tr.id,
                carId: car.id,
                gx,
                gz,
                cargoInventory: car.cargoInventory,
              });
            }
            wagonRefCount++;
          }
        }
      }
      this.spoilageWagonsScratch.length = wagonRefCount;
      profSubStart('capy_world_spoilage');
      this.spoilageSystem.step(
        clampedDt,
        this.machineStepList,
        this.pocketItems,
        Math.round(this.heroLx / CAPYTORIO_TILE_SIZE),
        Math.round(this.heroLz / CAPYTORIO_TILE_SIZE),
        wagonRefCount > 0 ? this.spoilageWagonsScratch : null,
        this.botNetwork,
        this.spoilageHatchEggCallback
      );
      profSubEnd('capy_world_spoilage');
      this.orbitalLogistics?.stepSiloTimers(this, clampedDt);
      profSubStart('capy_world_spills');
      this.stepSpilledItems(clampedDt);
      profSubEnd('capy_world_spills');
    } finally {
      this.tileMemoActive = false;
    }
    profSubEnd('capy_sim_world');
    this.statsHistory.stepTick(clampedDt, this.electricNetwork.getLastTelemetryScratch());
    this.evaluateMilestonesIfDirty(this.lastActiveGeneratorCount, callbacks);

    if (this.score !== this.lastReportedScore) {
      this.lastReportedScore = this.score;
      callbacks?.onScoreChanged?.(this.score);
    }
    this.activeStepCallbacks = undefined;
  }

  private stepPumpFluidWagonDocking(clampedDt: number): void {
    const rn = this.railNetwork;
    if (!rn) return;
    for (let i = 0; i < this.machineStepList.length; i++) {
      const m = this.machineStepList[i];
      if (m.variantItemId !== 'pump') continue;
      if (m.circuitEnabled === false) continue;
      if ((m.powerSatisfaction01 ?? 0) <= 0.1) continue;
      const pumpQualityMult = getCapytorioQualityInfo(m.quality).statMultiplier;
      const effectiveDt = clampedDt * pumpQualityMult;
      const frameCap = 1200 * effectiveDt;
      const pumpFilter = m.pumpFilterFluidId ?? null;
      const dx = DIR_DX[m.dir];
      const dz = DIR_DZ[m.dir];
      const fp = this.getMachineFootprint(m);
      const aheadGx = m.gx + dx * (dx > 0 ? fp.width : 1);
      const aheadGz = m.gz + dz * (dz > 0 ? fp.height : 1);
      const behindGx = m.gx - dx * (dx < 0 ? fp.width : 1);
      const behindGz = m.gz - dz * (dz < 0 ? fp.height : 1);

      const loadWagon = rn.findParkedFluidWagonAt(aheadGx, aheadGz, this.fluidWagonScratch);
      if (loadWagon) {
        // Require pump axis to couple perpendicularly to the straight, level fluid wagon
        const wagonFx = -Math.sin(loadWagon.car.yaw);
        const wagonFz = -Math.cos(loadWagon.car.yaw);
        const isPerpendicular = Math.abs(dx * wagonFx + dz * wagonFz) <= 0.25;
        if (isPerpendicular) {
          const outBoxSeg = this.fluidNetwork.getMachineBoxSegment(m.id, 1);
          const inBoxSeg = this.fluidNetwork.getMachineBoxSegment(m.id, 0);
          let loadedTotal = 0;
          if (
            outBoxSeg &&
            outBoxSeg.fluidId &&
            outBoxSeg.amount > 1e-4 &&
            (!pumpFilter || outBoxSeg.fluidId === pumpFilter)
          ) {
            const res = rn.transferFluidWithWagon(
              loadWagon.train.id,
              loadWagon.car.id,
              'load',
              outBoxSeg.fluidId,
              outBoxSeg.amount,
              outBoxSeg.temperature,
              effectiveDt,
              this.fluidTransferScratch
            );
            if (res.transferred > 0) {
              this.fluidNetwork.pullFluidFromSegment(
                outBoxSeg.segmentId,
                outBoxSeg.fluidId,
                res.transferred
              );
              loadedTotal += res.transferred;
            }
          }
          const remainingCap = Math.max(0, frameCap - loadedTotal);
          if (
            remainingCap > 1e-4 &&
            inBoxSeg &&
            (!outBoxSeg || inBoxSeg.segmentId !== outBoxSeg.segmentId) &&
            inBoxSeg.fluidId &&
            inBoxSeg.amount > 1e-4 &&
            (!pumpFilter || inBoxSeg.fluidId === pumpFilter)
          ) {
            const res = rn.transferFluidWithWagon(
              loadWagon.train.id,
              loadWagon.car.id,
              'load',
              inBoxSeg.fluidId,
              Math.min(inBoxSeg.amount, remainingCap),
              inBoxSeg.temperature,
              effectiveDt,
              this.fluidTransferScratch
            );
            if (res.transferred > 0) {
              this.fluidNetwork.pullFluidFromSegment(
                inBoxSeg.segmentId,
                inBoxSeg.fluidId,
                res.transferred
              );
            }
          }
        }
      }

      const unloadWagon = rn.findParkedFluidWagonAt(behindGx, behindGz, this.fluidWagonScratch);
      if (unloadWagon) {
        const wagonFx = -Math.sin(unloadWagon.car.yaw);
        const wagonFz = -Math.cos(unloadWagon.car.yaw);
        const isPerpendicular = Math.abs(dx * wagonFx + dz * wagonFz) <= 0.25;
        if (!isPerpendicular) continue;

        const outSeg =
          this.fluidNetwork.getMachineBoxSegment(m.id, 1) ??
          this.fluidNetwork.getMachineBoxSegment(m.id, 0);
        if (outSeg && !outSeg.overExtent) {
          const wagonFluidId = unloadWagon.car.fluidId ?? null;
          if (pumpFilter && wagonFluidId && wagonFluidId !== pumpFilter) {
            continue;
          }
          if (outSeg.filterFluidId && wagonFluidId && outSeg.filterFluidId !== wagonFluidId) {
            continue;
          }
          if (
            outSeg.allowedFluidIds &&
            wagonFluidId &&
            !outSeg.allowedFluidIds.includes(wagonFluidId)
          ) {
            continue;
          }
          const free = Math.max(0, outSeg.capacity - outSeg.amount);
          if (free > 1e-4) {
            const res = rn.transferFluidWithWagon(
              unloadWagon.train.id,
              unloadWagon.car.id,
              'unload',
              outSeg.fluidId,
              free,
              undefined,
              effectiveDt,
              this.fluidTransferScratch
            );
            if (res.transferred > 0 && res.fluidId) {
              const accepted = this.fluidNetwork.pushFluidToSegment(
                outSeg.segmentId,
                res.fluidId,
                res.transferred,
                res.temperatureC
              );
              const unaccepted = res.transferred - accepted;
              if (unaccepted > 1e-6) {
                rn.transferFluidWithWagon(
                  unloadWagon.train.id,
                  unloadWagon.car.id,
                  'load',
                  res.fluidId,
                  unaccepted,
                  res.temperatureC,
                  undefined,
                  this.fluidTransferScratch
                );
              }
            }
          }
        }
      }
    }
  }

  /**
   * Zero-allocation spoilage priority ranking for Factorio 2.0 `spoiled_first` / `freshest_first`.
   * Lower score wins for `spoiled_first`; higher score wins for `freshest_first`.
   */
  private scoreInserterSpoilCandidate(
    itemId: CapytorioItemId,
    freshness01: number | undefined,
    mode: CapytorioInserterSpoilPriority
  ): number {
    const baseId = decodeQualityItemKey(itemId, _decodeKeyScratch).itemId;
    if (baseId === 'spoilage') return -1;
    const meta = getCapytorioItemMeta(baseId);
    const isSpoilable =
      freshness01 !== undefined || (typeof meta.spoilTicks === 'number' && meta.spoilTicks > 0);
    if (isSpoilable) {
      return freshness01 !== undefined && Number.isFinite(freshness01)
        ? Math.max(0, Math.min(1, freshness01))
        : 1.0;
    }
    return mode === 'spoiled_first' ? 2.0 : -0.5;
  }

  private canInserterAcceptTargetItem(
    dstTarget: CapytorioMachine | null | undefined,
    dstIsLandingPad: boolean,
    dstCargoWagon: CapytorioParkedWagonMatch | null,
    dstLoco: CapytorioParkedLocomotiveMatch | null,
    item: CapytorioItemId,
    dropFromGx: number,
    dropFromGz: number,
    srcCargoWagon?: CapytorioParkedWagonMatch | null,
    preferredLane?: 0 | 1
  ): boolean {
    if (dstTarget) {
      return this.wouldMachineAccept(dstTarget, item, dropFromGx, dropFromGz, true, preferredLane);
    }
    if (dstIsLandingPad) {
      return this.canLandingPadAcceptItem();
    }
    if (dstCargoWagon) {
      if (
        srcCargoWagon &&
        dstCargoWagon.train.id === srcCargoWagon.train.id &&
        dstCargoWagon.car.id === srcCargoWagon.car.id
      ) {
        return false;
      }
      return this.railNetwork
        ? this.railNetwork.canCargoWagonAcceptItem(dstCargoWagon.train.id, dstCargoWagon.car.id, item)
        : false;
    }
    if (dstLoco) {
      return this.railNetwork
        ? this.railNetwork.canLocomotiveAcceptFuel(dstLoco.trainId, dstLoco.carId, item)
        : false;
    }
    if (this.activeInserterDstKennel && this.sausageDogSystem) {
      return !this.sausageDogSystem.isKennelFull?.(this.activeInserterDstKennel.id);
    }
    return false;
  }

  private stepTurretMachine(
    m: CapytorioMachine,
    clampedDt: number,
    hasActiveDogs: boolean,
    callbacks?: CapytorioStepCallbacks
  ): void {
    const kind = m.variantItemId;
    if (kind !== 'gun_turret' && kind !== 'laser_turret' && kind !== 'flamethrower_turret') {
      return;
    }
    if ((m.turretCooldownSec ?? 0) > 0) {
      m.turretCooldownSec = Math.max(0, (m.turretCooldownSec ?? 0) - clampedDt);
    }
    if ((m.turretFiringTimer ?? 0) > 0) {
      m.turretFiringTimer = Math.max(0, (m.turretFiringTimer ?? 0) - clampedDt);
    }
    if ((m.turretAudioCooldownSec ?? 0) > 0) {
      m.turretAudioCooldownSec = Math.max(0, (m.turretAudioCooldownSec ?? 0) - clampedDt);
    }
    if (!hasActiveDogs || !this.sausageDogSystem) {
      m.turretTargetDogId = null;
      if (kind === 'laser_turret') {
        m.turretFiringTimer = 0;
        this.sausageDogSystem?.clearLaserBeamVfx?.(m.id);
      }
      return;
    }

    // Check whether this turret has ammo/power/oil available before claiming a target slot
    // so an unpowered or empty turret never steals a target-spread slot from active weapons.
    let canEngage = true;
    if (kind === 'gun_turret') {
      canEngage =
        this.freeBuildMode ||
        (m.turretMagShotsLeft ?? 0) > 0 ||
        resolveBestGunTurretAmmo(m.inputBuffer, this.gunAmmoResolveScratch).bufferKey !== null;
    } else if (kind === 'laser_turret') {
      canEngage = this.freeBuildMode || (m.powerSatisfaction01 ?? 0) > 0.25;
    } else {
      const seg = this.fluidNetwork.getMachineBoxSegment(m.id, 0);
      canEngage =
        this.freeBuildMode ||
        Boolean(
          seg &&
            seg.amount >= 0.5 &&
            (seg.fluidId === 'light_oil' || seg.fluidId === 'heavy_oil' || seg.fluidId === 'crude_oil')
        );
    }
    if (!canEngage) {
      m.turretTargetDogId = null;
      if (kind === 'laser_turret') {
        m.turretFiringTimer = 0;
        this.sausageDogSystem.clearLaserBeamVfx?.(m.id);
      }
      return;
    }

    const fp = this.getMachineFootprint(m);
    const turretLx = capytorioMachineCenterLocalX(m.gx, fp.width);
    const turretLz = capytorioMachineCenterLocalZ(m.gz, fp.height);
    const qualityRangeMult = getCapytorioTurretQualityRangeMultiplier(m.quality);
    const target = this.sausageDogSystem.findBestTurretTarget(
      turretLx,
      turretLz,
      kind,
      m.dir,
      this.turretTargetCountsScratch,
      m.turretTargetDogId,
      kind === 'flamethrower_turret' ? m.turretDir8 : undefined,
      qualityRangeMult
    );
    if (!target) {
      m.turretTargetDogId = null;
      if (kind === 'laser_turret') {
        m.turretFiringTimer = 0;
        this.sausageDogSystem.clearLaserBeamVfx?.(m.id);
      }
      return;
    }
    m.turretTargetDogId = target.dogId;
    const desiredYaw = Math.atan2(-(target.lx - turretLx), -(target.lz - turretLz));
    const curYaw =
      m.turretAimYaw ??
      (kind === 'flamethrower_turret' && typeof m.turretDir8 === 'number'
        ? dir8ToTurretAimYaw(m.turretDir8)
        : dirToTurretAimYaw(m.dir));
    const rotSpeed = getCapytorioTurretRotationSpeedRadPerSec(kind);
    const yawStep = stepTurretYawTowardTarget(curYaw, desiredYaw, rotSpeed * clampedDt, this.turretYawScratch);
    m.turretAimYaw = yawStep.nextYaw;
    this.turretTargetCountsScratch.set(
      target.dogId,
      (this.turretTargetCountsScratch.get(target.dogId) ?? 0) + 1
    );

    if (!yawStep.aligned) {
      if (kind === 'laser_turret') {
        m.turretFiringTimer = 0;
        this.sausageDogSystem.clearLaserBeamVfx?.(m.id);
      }
      return;
    }

    if (kind === 'laser_turret') {
      // Factorio 2.1.26 laser turret: 1.5 shots/s base, 20 base damage, scaled by laser weapon tech.
      m.turretFiringTimer = 0.22;
      if (this.sausageDogSystem.upsertLaserBeamVfx) {
        this.sausageDogSystem.upsertLaserBeamVfx(
          m.id,
          turretLx,
          1.65,
          turretLz,
          target.lx,
          0.7,
          target.lz,
          0.16,
          0xf43f5e,
          1.0
        );
      } else {
        this.sausageDogSystem.recordTurretVfx(
          'laser',
          turretLx,
          1.65,
          turretLz,
          target.lx,
          0.7,
          target.lz,
          0.16,
          0xf43f5e,
          1.0
        );
      }
      if ((m.turretCooldownSec ?? 0) > 0) return;
      const laserSpeedMult = Math.max(0.1, this.getWeaponSpeedMultiplier('laser'));
      const laserDmg = 20 * this.getWeaponDamageMultiplier('laser');
      m.turretCooldownSec = 1 / (1.5 * laserSpeedMult);
      const dmgRes = this.sausageDogSystem.applyTurretDamage(
        target.dogId,
        laserDmg,
        'laser',
        this.dogStepCtx
      );
      if ((m.turretAudioCooldownSec ?? 0) <= 0) {
        m.turretAudioCooldownSec = 0.32;
        callbacks?.onTurretFire?.('laser', turretLx, turretLz);
      }
      if (dmgRes.enteredRetreat) {
        m.turretShooCount = (m.turretShooCount ?? 0) + 1;
        m.turretTargetDogId = null;
        m.turretFiringTimer = 0;
        this.sausageDogSystem.clearLaserBeamVfx?.(m.id);
        const curAssigned = this.turretTargetCountsScratch.get(target.dogId) ?? 0;
        if (curAssigned > 1) this.turretTargetCountsScratch.set(target.dogId, curAssigned - 1);
        else this.turretTargetCountsScratch.delete(target.dogId);
      }
      return;
    }

    if ((m.turretCooldownSec ?? 0) > 0) return;

    if (kind === 'gun_turret') {
      let rawDmg = 0;
      if (this.freeBuildMode) {
        const resolved = resolveBestGunTurretAmmo(m.inputBuffer, this.gunAmmoResolveScratch);
        rawDmg = resolved.rawDamage > 0 ? resolved.rawDamage : 8;
      } else if ((m.turretMagShotsLeft ?? 0) > 0) {
        rawDmg = getGunAmmoRawDamageWithQuality(m.turretLoadedAmmoKey);
        if (rawDmg <= 0) {
          const fallback = resolveBestGunTurretAmmo(m.inputBuffer, this.gunAmmoResolveScratch);
          rawDmg = fallback.rawDamage > 0 ? fallback.rawDamage : 5;
        }
        const rem = (m.turretMagShotsLeft ?? 1) - 1;
        m.turretMagShotsLeft = rem;
        if (rem <= 0) {
          m.turretLoadedAmmoKey = undefined;
        }
      } else {
        const resolved = resolveBestGunTurretAmmo(m.inputBuffer, this.gunAmmoResolveScratch);
        if (!resolved.bufferKey || resolved.rawDamage <= 0) return;
        const cur = m.inputBuffer[resolved.bufferKey] ?? 0;
        if (cur <= 1) delete m.inputBuffer[resolved.bufferKey];
        else m.inputBuffer[resolved.bufferKey] = cur - 1;
        rawDmg = resolved.rawDamage;
        const remAfterFirstShot = Math.max(0, resolved.shotsPerMagazine - 1);
        m.turretMagShotsLeft = remAfterFirstShot;
        m.turretLoadedAmmoKey = remAfterFirstShot > 0 ? resolved.bufferKey : undefined;
      }
      const bulletSpeedMult = Math.max(0.1, this.getWeaponSpeedMultiplier('bullet'));
      const bulletDmgMult = this.getWeaponDamageMultiplier('bullet', 'gun_turret');
      m.turretCooldownSec = 1 / (10 * bulletSpeedMult);
      m.turretFiringTimer = 0.14;
      const dmgRes = this.sausageDogSystem.applyTurretDamage(
        target.dogId,
        rawDmg * bulletDmgMult,
        'physical',
        this.dogStepCtx
      );
      if (dmgRes.enteredRetreat) {
        m.turretShooCount = (m.turretShooCount ?? 0) + 1;
        m.turretTargetDogId = null;
        const curAssigned = this.turretTargetCountsScratch.get(target.dogId) ?? 0;
        if (curAssigned > 1) this.turretTargetCountsScratch.set(target.dogId, curAssigned - 1);
        else this.turretTargetCountsScratch.delete(target.dogId);
      }
      this.sausageDogSystem.recordTurretVfx(
        'muzzle',
        turretLx,
        1.55,
        turretLz,
        target.lx,
        0.7,
        target.lz,
        0.1,
        0xfde047,
        1.0
      );
      callbacks?.onTurretFire?.('physical', turretLx, turretLz);
    } else {
      const seg = this.fluidNetwork.getMachineBoxSegment(m.id, 0);
      let oilMult = 0;
      if (seg && seg.fluidId && seg.amount >= 0.5) {
        if (seg.fluidId === 'light_oil') oilMult = 1.1;
        else if (seg.fluidId === 'heavy_oil') oilMult = 1.05;
        else if (seg.fluidId === 'crude_oil') oilMult = 1.0;
        if (oilMult > 0) {
          this.fluidNetwork.pullFluidFromSegment(seg.segmentId, seg.fluidId, 0.5);
        }
      } else if (this.freeBuildMode) {
        oilMult = 1.0;
      }
      if (oilMult <= 0) return;
      const flameSpeedMult = Math.max(0.1, this.getWeaponSpeedMultiplier('flamethrower'));
      const flameDmgMult = this.getWeaponDamageMultiplier('flamethrower', 'flamethrower_turret');
      m.turretCooldownSec = 1 / (6 * flameSpeedMult);
      m.turretFiringTimer = 0.22;
      const dmgRes = this.sausageDogSystem.applyTurretDamage(
        target.dogId,
        12 * oilMult * flameDmgMult,
        'fire',
        this.dogStepCtx
      );
      if (dmgRes.enteredRetreat) {
        m.turretShooCount = (m.turretShooCount ?? 0) + 1;
        m.turretTargetDogId = null;
        const curAssigned = this.turretTargetCountsScratch.get(target.dogId) ?? 0;
        if (curAssigned > 1) this.turretTargetCountsScratch.set(target.dogId, curAssigned - 1);
        else this.turretTargetCountsScratch.delete(target.dogId);
      }
      this.sausageDogSystem.recordTurretVfx(
        'flame',
        turretLx,
        1.55,
        turretLz,
        target.lx,
        0.7,
        target.lz,
        0.22,
        0xf97316,
        1.25
      );
      callbacks?.onTurretFire?.('fire', turretLx, turretLz);
    }
  }

  private spawnSpilledItemFromBelt(
    belt: CapytorioMachine,
    curveShape: CapytorioBeltCurveShape,
    lane: 0 | 1,
    item: CapytorioItemId,
    tileBeltRate: number,
    pushedFromBehind: boolean
  ): void {
    const uid = this.nextSpilledItemUid++;
    const fwdDx = DIR_DX[belt.dir];
    const fwdDz = DIR_DZ[belt.dir];
    const rightDx = -fwdDz;
    const rightDz = fwdDx;

    evalBeltItemLocalPose(curveShape, lane, 1.0, _inserterPoseScratch);
    // Start just past the belt roller lip
    const lipLocalX = _inserterPoseScratch[0];
    const lipLocalZ = _inserterPoseScratch[1] - 0.34;
    const lx = belt.gx * CAPYTORIO_TILE_SIZE + rightDx * lipLocalX - fwdDx * lipLocalZ;
    const lz = belt.gz * CAPYTORIO_TILE_SIZE + rightDz * lipLocalX - fwdDz * lipLocalZ;

    // Deterministic pseudo-random jitter from uid so piles fan out naturally without Math.random instability
    const h1 = Math.sin(uid * 12.9898 + belt.gx * 78.233 + belt.gz * 37.719) * 43758.5453;
    const jitterA = (h1 - Math.floor(h1)) * 2 - 1; // -1..1
    const h2 = Math.sin(uid * 93.989 + belt.gz * 19.19) * 24634.6345;
    const jitterB = (h2 - Math.floor(h2)) * 2 - 1;

    const launchSpeed = Math.max(1.35, tileBeltRate * CAPYTORIO_TILE_SIZE * (pushedFromBehind ? 1.15 : 0.85));
    const lateralSpeed = jitterA * 0.55;

    if (this.spilledItems.length >= MAX_CAPYTORIO_SPILLED_ITEMS) {
      // Never evict protected recovery items popped off Sausage Dogs; prefer oldest settled unprotected spill.
      let evictIdx = -1;
      for (let i = 0; i < this.spilledItems.length; i++) {
        const sp = this.spilledItems[i];
        if (!sp.isProtectedRecovery && sp.settled) {
          evictIdx = i;
          break;
        }
      }
      if (evictIdx === -1) {
        for (let i = 0; i < this.spilledItems.length; i++) {
          if (!this.spilledItems[i].isProtectedRecovery) {
            evictIdx = i;
            break;
          }
        }
      }
      if (evictIdx >= 0) {
        this.spilledItems.splice(evictIdx, 1);
      }
    }

    this.spilledItems.push({
      uid,
      item,
      lx,
      y: CAPYTORIO_BELT_SURFACE_Y,
      lz,
      vx: fwdDx * launchSpeed + rightDx * lateralSpeed,
      vy: 0.72 + Math.abs(jitterB) * 0.35,
      vz: fwdDz * launchSpeed + rightDz * lateralSpeed,
      rx: -0.45,
      ry: -belt.dir * (Math.PI * 0.5) + jitterB * 0.35,
      rz: 0,
      vrx: (fwdDz !== 0 ? -fwdDz : fwdDx) * (3.2 + Math.abs(jitterA) * 2.4),
      vrz: jitterB * 3.4,
      squish: 0.35,
      settled: false,
      ageSec: 0,
      originBeltId: belt.id,
    });
    this.spilledSeparationDirty = true;
    this.spilledSpatialGridDirty = true;
    this.wakeNeighborsAroundTile(
      Math.round(lx / CAPYTORIO_TILE_SIZE),
      Math.round(lz / CAPYTORIO_TILE_SIZE)
    );
  }

  /**
   * Spawns a 100% protected recovery ground item (popped off a Sausage Dog) onto the nearest dry,
   * non-water ground tile around `(lx, lz)` with `isProtectedRecovery = true` so it can never be
   * evicted by `MAX_CAPYTORIO_SPILLED_ITEMS`.
   */
  public spawnProtectedRecoveryItem(itemId: CapytorioItemId, lx: number, lz: number): boolean {
    if (!itemId) return false;
    const baseGx = Math.round(lx / CAPYTORIO_TILE_SIZE);
    const baseGz = Math.round(lz / CAPYTORIO_TILE_SIZE);
    let landLx = lx;
    let landLz = lz;

    if (this.isTileWater(baseGx, baseGz)) {
      let foundDry = false;
      for (let radius = 1; radius <= 12 && !foundDry; radius++) {
        for (let dz = -radius; dz <= radius && !foundDry; dz++) {
          for (let dx = -radius; dx <= radius; dx++) {
            if (Math.abs(dx) !== radius && Math.abs(dz) !== radius) continue;
            const gx = baseGx + dx;
            const gz = baseGz + dz;
            if (!this.isTileWater(gx, gz)) {
              landLx = gx * CAPYTORIO_TILE_SIZE;
              landLz = gz * CAPYTORIO_TILE_SIZE;
              foundDry = true;
              break;
            }
          }
        }
      }
      if (!foundDry) {
        landLx = CAPYTORIO_LANDING_PAD_GX * CAPYTORIO_TILE_SIZE;
        landLz = CAPYTORIO_LANDING_PAD_GZ * CAPYTORIO_TILE_SIZE;
      }
    } else {
      // If on a dry shoreline tile bordering water, pull the spawn safely inside the tile center
      // away from any water-facing seam so popped recovery items start well clear of water.
      const waterEast = this.isTileWater(baseGx + 1, baseGz);
      const waterWest = this.isTileWater(baseGx - 1, baseGz);
      const waterSouth = this.isTileWater(baseGx, baseGz + 1);
      const waterNorth = this.isTileWater(baseGx, baseGz - 1);
      if (waterEast || waterWest || waterSouth || waterNorth) {
        const centerLx = baseGx * CAPYTORIO_TILE_SIZE;
        const centerLz = baseGz * CAPYTORIO_TILE_SIZE;
        const maxSafeOffset = CAPYTORIO_TILE_SIZE * 0.22;
        const dxCenter = landLx - centerLx;
        const dzCenter = landLz - centerLz;
        landLx = centerLx + Math.max(-maxSafeOffset, Math.min(maxSafeOffset, dxCenter));
        landLz = centerLz + Math.max(-maxSafeOffset, Math.min(maxSafeOffset, dzCenter));
        if (waterEast && landLx > centerLx) landLx = centerLx;
        if (waterWest && landLx < centerLx) landLx = centerLx;
        if (waterSouth && landLz > centerLz) landLz = centerLz;
        if (waterNorth && landLz < centerLz) landLz = centerLz;
      }
    }

    const uid = this.nextSpilledItemUid++;
    const h1 = Math.sin(uid * 17.31 + landLx * 0.43 + landLz * 0.71) * 43758.5453;
    const angle = (h1 - Math.floor(h1)) * Math.PI * 2;
    const popSpeed = 0.55;

    this.spilledItems.push({
      uid,
      item: itemId,
      lx: landLx,
      y: 0.42,
      lz: landLz,
      vx: Math.cos(angle) * popSpeed,
      vy: 1.55,
      vz: Math.sin(angle) * popSpeed,
      rx: 0,
      ry: angle,
      rz: 0,
      vrx: 1.8,
      vrz: 1.4,
      squish: 0.25,
      settled: false,
      ageSec: 0,
      isProtectedRecovery: true,
    });
    this.spilledSeparationDirty = true;
    this.spilledSpatialGridDirty = true;
    this.wakeNeighborsAroundTile(
      Math.round(landLx / CAPYTORIO_TILE_SIZE),
      Math.round(landLz / CAPYTORIO_TILE_SIZE)
    );
    return true;
  }

  /**
   * Attempts to transfer a dropped/fallen ground item (such as fruit falling from a chopped tree
   * or an item dropped/popped above a belt) onto a transport belt, splitter, or underground belt
   * tile directly beneath it so the belt carries it just like an inserter-placed item.
   */
  private tryPickupSpilledItemOntoBelt(sp: CapytorioSpilledItem): boolean {
    // Wait until airborne items descend to belt deck height
    if (sp.y > CAPYTORIO_BELT_SURFACE_Y + 0.14) return false;
    if (!sp.settled && sp.vy > 0.25) return false;

    const gx = Math.round(sp.lx / CAPYTORIO_TILE_SIZE);
    const gz = Math.round(sp.lz / CAPYTORIO_TILE_SIZE);
    const belt = this.getMachineAt(gx, gz);
    if (!belt) return false;
    if (belt.type !== 'belt' && belt.type !== 'splitter' && belt.type !== 'tunnel') {
      return false;
    }
    // Avoid immediately re-capturing an item that just spilled off the lip of this exact belt
    if (sp.originBeltId !== undefined && sp.originBeltId === belt.id && sp.ageSec < 0.45) {
      return false;
    }

    const fwdDx = DIR_DX[belt.dir];
    const fwdDz = DIR_DZ[belt.dir];
    const rightDx = -fwdDz;
    const rightDz = fwdDx;
    const tileCenterX = gx * CAPYTORIO_TILE_SIZE;
    const tileCenterZ = gz * CAPYTORIO_TILE_SIZE;
    const relX = sp.lx - tileCenterX;
    const relZ = sp.lz - tileCenterZ;
    const halfTile = CAPYTORIO_TILE_SIZE * 0.5;
    if (Math.abs(relX) > halfTile || Math.abs(relZ) > halfTile) {
      return false;
    }

    const lat = relX * rightDx + relZ * rightDz;
    const primaryLane: 0 | 1 = lat >= 0 ? 1 : 0;
    if (this.tryAcceptItemIntoTarget(belt, sp.item, belt.gx, belt.gz, primaryLane, undefined, true)) {
      return true;
    }
    // If the item landed near the belt centerline and the primary lane is full, try the opposite lane
    if (Math.abs(lat) <= 0.55) {
      const altLane: 0 | 1 = primaryLane === 0 ? 1 : 0;
      if (this.tryAcceptItemIntoTarget(belt, sp.item, belt.gx, belt.gz, altLane, undefined, true)) {
        return true;
      }
    }
    return false;
  }

  private stepSpilledItems(dt: number): void {
    const count = this.spilledItems.length;
    if (count === 0) {
      this.spilledSeparationDirty = false;
      return;
    }

    const gravity = 14.5;
    const baseRestitution = 0.28;
    const orangeRestitution = 0.46;
    const baseGroundDrag = Math.exp(-7.5 * dt);
    const orangeGroundDrag = Math.exp(-2.65 * dt);
    const airDrag = Math.exp(-0.9 * dt);
    const minSep = 0.34;
    const minSepSq = minSep * minSep;
    let unsettledCount = 0;

    for (let i = 0; i < count; i++) {
      const sp = this.spilledItems[i];
      sp.ageSec += dt;
      if (sp.pickupGraceSec && sp.pickupGraceSec > 0) {
        sp.pickupGraceSec = Math.max(0, sp.pickupGraceSec - dt);
      }
      if (sp.squish > 0) {
        sp.squish = Math.max(0, sp.squish - dt * 4.8);
      }

      if (!sp.settled) {
        const isOrange = sp.item === 'orange';
        sp.vy -= gravity * dt;
        const nextLx = sp.lx + sp.vx * dt;
        const nextLz = sp.lz + sp.vz * dt;
        if (
          (sp.isProtectedRecovery || isOrange) &&
          this.isTileWaterFn(
            Math.round(nextLx / CAPYTORIO_TILE_SIZE),
            Math.round(nextLz / CAPYTORIO_TILE_SIZE)
          )
        ) {
          const bounceBack = sp.isProtectedRecovery ? 0.35 : 0.55;
          sp.vx = -sp.vx * bounceBack;
          sp.vz = -sp.vz * bounceBack;
        } else {
          sp.lx = nextLx;
          sp.lz = nextLz;
        }
        sp.y += sp.vy * dt;
        if (isOrange && sp.y <= 0.04) {
          // True spherical rolling spin on ground for oranges
          sp.rx += (sp.vz / 0.28) * dt;
          sp.rz -= (sp.vx / 0.28) * dt;
        } else {
          sp.rx += sp.vrx * dt;
          sp.rz += sp.vrz * dt;
        }

        if (sp.y <= 0) {
          sp.y = 0;
          if (sp.vy < -0.55) {
            sp.vy = -sp.vy * (isOrange ? orangeRestitution : baseRestitution);
            sp.squish = Math.min(1.0, Math.max(sp.squish, 0.72));
            const bounceHoriz = isOrange ? 0.84 : 0.72;
            sp.vx *= bounceHoriz;
            sp.vz *= bounceHoriz;
            sp.vrx *= 0.5;
            sp.vrz *= 0.5;
          } else {
            sp.vy = 0;
            const gDrag = isOrange ? orangeGroundDrag : baseGroundDrag;
            sp.vx *= gDrag;
            sp.vz *= gDrag;
            if (!isOrange) {
              // Ease flat items flat on the meadow
              sp.rx *= Math.exp(-8.0 * dt);
              sp.rz *= Math.exp(-8.0 * dt);
            }
            sp.vrx = 0;
            sp.vrz = 0;
            if (
              Math.hypot(sp.vx, sp.vz) < 0.06 &&
              (isOrange || (Math.abs(sp.rx) < 0.05 && Math.abs(sp.rz) < 0.05))
            ) {
              sp.vx = 0;
              sp.vz = 0;
              if (!isOrange) {
                sp.rx = 0;
                sp.rz = 0;
              }
              sp.settled = true;
            }
          }
        } else {
          sp.vx *= airDrag;
          sp.vz *= airDrag;
        }
        if (!sp.settled) {
          unsettledCount++;
          this.spilledSeparationDirty = true;
        }
      }
    }

    // Pick up any dropped/fallen ground items (including fruit from chopped trees) that land on belts
    let anyPickedByBelt = false;
    for (let i = this.spilledItems.length - 1; i >= 0; i--) {
      if (this.tryPickupSpilledItemOntoBelt(this.spilledItems[i])) {
        this.spilledItems.splice(i, 1);
        anyPickedByBelt = true;
      }
    }
    if (anyPickedByBelt) {
      this.spilledSpatialGridDirty = true;
      this.spilledSeparationDirty = true;
    }

    const remainingCount = this.spilledItems.length;
    if (remainingCount === 0) {
      this.spilledSeparationDirty = false;
      return;
    }

    // Skip pairwise collision loop once all spilled items are settled and separated
    if (unsettledCount === 0 && !this.spilledSeparationDirty) {
      return;
    }

    // Rebuild uniform spatial grid for O(N) local pile separation & inserter queries
    this.spilledSpatialGridDirty = true;
    this.rebuildSpilledSpatialGridIfDirty();

    // Gentle local pile separation via O(1) spatial-grid neighborhood queries
    let anySeparated = false;
    for (let i = 0; i < remainingCount; i++) {
      const a = this.spilledItems[i];
      if (a.y > 0.12) continue;
      const hitCount = this.spilledSpatialGrid.queryRectInto(
        a.lx - minSep,
        a.lz - minSep,
        a.lx + minSep,
        a.lz + minSep,
        this.spilledQueryScratch
      );
      for (let qi = 0; qi < hitCount; qi++) {
        const j = this.spilledQueryScratch[qi];
        if (j <= i) continue;
        const b = this.spilledItems[j];
        if (b.y > 0.12) continue;
        let dx = b.lx - a.lx;
        let dz = b.lz - a.lz;
        const distSq = dx * dx + dz * dz;
        if (distSq < minSepSq) {
          const dist = Math.sqrt(distSq);
          if (dist < 1e-4) {
            const angle = ((a.uid + b.uid) * 2.399963) % (Math.PI * 2);
            dx = Math.cos(angle);
            dz = Math.sin(angle);
          } else {
            dx /= dist;
            dz /= dist;
          }
          const overlap = (minSep - dist) * 0.35;
          const nextALx = a.lx - dx * overlap;
          const nextALz = a.lz - dz * overlap;
          const nextBLx = b.lx + dx * overlap;
          const nextBLz = b.lz + dz * overlap;
          let movedPair = false;
          if (a.isProtectedRecovery) {
            const curAGz = Math.round(a.lz / CAPYTORIO_TILE_SIZE);
            if (!this.isTileWater(Math.round(nextALx / CAPYTORIO_TILE_SIZE), curAGz)) {
              a.lx = nextALx;
              movedPair = true;
            }
            const curAGx = Math.round(a.lx / CAPYTORIO_TILE_SIZE);
            if (!this.isTileWater(curAGx, Math.round(nextALz / CAPYTORIO_TILE_SIZE))) {
              a.lz = nextALz;
              movedPair = true;
            }
          } else {
            a.lx = nextALx;
            a.lz = nextALz;
            movedPair = true;
          }
          if (b.isProtectedRecovery) {
            const curBGz = Math.round(b.lz / CAPYTORIO_TILE_SIZE);
            if (!this.isTileWater(Math.round(nextBLx / CAPYTORIO_TILE_SIZE), curBGz)) {
              b.lx = nextBLx;
              movedPair = true;
            }
            const curBGx = Math.round(b.lx / CAPYTORIO_TILE_SIZE);
            if (!this.isTileWater(curBGx, Math.round(nextBLz / CAPYTORIO_TILE_SIZE))) {
              b.lz = nextBLz;
              movedPair = true;
            }
          } else {
            b.lx = nextBLx;
            b.lz = nextBLz;
            movedPair = true;
          }
          if (movedPair) {
            anySeparated = true;
          }
        }
      }
    }
    if (anySeparated) {
      this.spilledSpatialGridDirty = true;
    }
    if (unsettledCount === 0 && !anySeparated) {
      this.spilledSeparationDirty = false;
    }
  }

  private wouldMachineAccept(
    target: CapytorioMachine,
    item: CapytorioItemId,
    dropFromGx?: number,
    dropFromGz?: number,
    isInserterDrop: boolean = false,
    preferredLane?: 0 | 1
  ): boolean {
    if (target.type === 'splitter') {
      if (this.isMachineBeltTileJammed(target)) return false;
      if (target.beltItems.length >= CAPYTORIO_BELT_MAX_ITEMS_PER_TILE * 2) return false;
      if (isInserterDrop && (preferredLane === 0 || preferredLane === 1) && dropFromGx !== undefined && dropFromGz !== undefined) {
        const ports = this.getSplitterPortsScratch(target);
        const distLeftSq =
          (dropFromGx - ports.leftGx) * (dropFromGx - ports.leftGx) +
          (dropFromGz - ports.leftGz) * (dropFromGz - ports.leftGz);
        const distRightSq =
          (dropFromGx - ports.rightGx) * (dropFromGx - ports.rightGx) +
          (dropFromGz - ports.rightGz) * (dropFromGz - ports.rightGz);
        const side: 0 | 1 = distRightSq < distLeftSq ? 1 : distLeftSq < distRightSq ? 0 : preferredLane;
        let trackCount = 0;
        for (let i = 0; i < target.beltItems.length; i++) {
          const ex = target.beltItems[i];
          const exSide: 0 | 1 = ex.splitterSide !== undefined ? ex.splitterSide : ex.lane === 1 ? 1 : 0;
          if (exSide === side && (ex.lane ?? 0) === preferredLane) trackCount++;
        }
        return trackCount < CAPYTORIO_BELT_ITEMS_PER_LANE;
      }
      return true;
    }
    if (target.type === 'belt') {
      if (this.isMachineBeltTileJammed(target)) return false;
      if (isInserterDrop && (preferredLane === 0 || preferredLane === 1)) {
        const targetCurve = getBeltCurveShape(this.occupancyGrid, target);
        const laneCap = getBeltLaneCapacity(targetCurve, preferredLane);
        let laneCount = 0;
        for (let i = 0; i < target.beltItems.length; i++) {
          if ((target.beltItems[i].lane ?? 0) === preferredLane) laneCount++;
        }
        return laneCount < laneCap;
      }
      if (isInserterDrop && dropFromGx !== undefined && dropFromGz !== undefined) {
        const tDx = DIR_DX[target.dir];
        const tDz = DIR_DZ[target.dir];
        const relX = dropFromGx - target.gx;
        const relZ = dropFromGz - target.gz;
        const tRightDx = -tDz;
        const tRightDz = tDx;
        const isLeftSide = relX === -tRightDx && relZ === -tRightDz;
        const isRightSide = relX === tRightDx && relZ === tRightDz;
        if (isLeftSide || isRightSide) {
          const targetLane: 0 | 1 = isLeftSide ? 1 : 0;
          const targetCurve = getBeltCurveShape(this.occupancyGrid, target);
          const laneCap = getBeltLaneCapacity(targetCurve, targetLane);
          let laneCount = 0;
          for (let i = 0; i < target.beltItems.length; i++) {
            if ((target.beltItems[i].lane ?? 0) === targetLane) laneCount++;
          }
          return laneCount < laneCap;
        }
      }
      return target.beltItems.length < CAPYTORIO_BELT_MAX_ITEMS_PER_TILE;
    }
    if (target.type === 'tunnel') {
      if (this.isMachineBeltTileJammed(target)) return false;
      if (isInserterDrop && (preferredLane === 0 || preferredLane === 1)) {
        let laneCount = 0;
        for (let i = 0; i < target.beltItems.length; i++) {
          if ((target.beltItems[i].lane ?? 0) === preferredLane) laneCount++;
        }
        return laneCount < CAPYTORIO_BELT_ITEMS_PER_LANE;
      }
      return target.beltItems.length < CAPYTORIO_BELT_MAX_ITEMS_PER_TILE;
    }
    if (target.variantItemId === 'beeport') {
      return canBeeportAcceptItem(target.inputBuffer, target.outputBuffer, item, 1);
    }
    if (isCapytorioStorageChest(target)) {
      return canChestAcceptItem(
        target.outputBuffer,
        item,
        1,
        target.chestSlotLimit,
        getCapytorioChestSlotCount(target.variantItemId)
      );
    }
    if (target.variantItemId === 'space_platform_hub') {
      const cluster = this.orbitalLogistics?.resolveCargoClusterForMachine(this, target);
      const maxSlots = cluster?.totalSlots ?? getCapytorioChestSlotCount('space_platform_hub');
      return canChestAcceptItem(target.outputBuffer, item, 1, null, maxSlots);
    }
    if (target.type === 'furnace') {
      if (target.variantItemId === 'recycler') {
        const baseId = decodeQualityItemKey(item, _decodeKeyScratch).itemId;
        if (isCapytorioFluidId(baseId)) return false;
        return (target.inputBuffer[item] ?? 0) < this.getMachineAutoInsertInputCap(target, item);
      }
      if (isCapytorioBurnerMachine(target) && isCapytorioChemicalFuelItem(item)) {
        if (getCapytorioInserterFuelRemainingCapacity(target, target.inputBuffer, item) > 0) return true;
      }
      const decoded = decodeQualityItemKey(item, _decodeKeyScratch);
      const spec = getCapytorioSmeltSpec(decoded.itemId);
      return (
        Boolean(spec && this.isRecipeUnlocked(spec.recipeId)) &&
        (target.inputBuffer[item] ?? 0) < this.getMachineAutoInsertInputCap(target, item)
      );
    }
    if (target.type === 'assembler') {
      const rec = RECIPE_BY_ID.get(target.recipeId ?? getDefaultAssemblerRecipeId());
      if (!rec) return false;
      const reqQuality = target.recipeQuality ?? 'normal';
      for (let i = 0; i < rec.ingredients.length; i++) {
        if (encodeQualityItemKey(rec.ingredients[i].item, reqQuality) === item) {
          return (target.inputBuffer[item] ?? 0) < this.getMachineAutoInsertInputCap(target, item);
        }
      }
      if (target.variantItemId === 'biochamber' && item === 'nutrients') {
        const cap = Math.max(20, this.getMachineAutoInsertInputCap(target, item));
        return (target.inputBuffer.nutrients ?? 0) < cap;
      }
      if (target.variantItemId === 'rocket_silo' && this.orbitalLogistics) {
        const addWeight = getCapytorioItemWeightGrams(item);
        if (addWeight <= 0) return false;
        const silo = this.orbitalLogistics.ensureSiloState(target);
        const curWeight = this.orbitalLogistics.computePayloadWeightGrams(silo.cargoInventory);
        return curWeight + addWeight <= getCapytorioRocketPayloadWeightGrams();
      }
      return false;
    }
    if (target.variantItemId === 'nuclear_reactor') {
      if (item !== 'uranium_fuel_cell') return false;
      return getCapytorioInserterFuelRemainingCapacity(target, target.inputBuffer, item) > 0;
    }
    if (target.variantItemId === 'fusion_reactor') {
      if (item !== 'fusion_power_cell') return false;
      return (target.inputBuffer.fusion_power_cell ?? 0) < 5;
    }
    if (isCapytorioBurnerMachine(target) || isCapytorioFuelGenerator(target)) {
      return getCapytorioInserterFuelRemainingCapacity(target, target.inputBuffer, item) > 0;
    }
    if (isCapytorioResearchLab(target)) {
      return (
        getCapytorioLabSciencePackRemainingCapacity(target.inputBuffer, item) > 0 &&
        (target.inputBuffer[item] ?? 0) < this.getMachineAutoInsertInputCap(target, item)
      );
    }
    if (isCapytorioAmmoTurretVariant(target.variantItemId)) {
      return (
        getCapytorioTurretInserterAmmoRemainingCapacity(
          target.variantItemId,
          target.inputBuffer,
          item
        ) > 0
      );
    }
    if (target.variantItemId === 'agricultural_tower') {
      return getCapytorioAgTowerInputRemainingCapacity(target.inputBuffer, item) > 0;
    }
    if (target.variantItemId === 'captive_sausage_dog_kennel') {
      if (item !== 'bio_nectar') return false;
      return (target.inputBuffer.bio_nectar ?? 0) < 20;
    }
    return false;
  }

  public getScore(): number {
    return this.score;
  }

  public getTotalProduced(): number {
    return this.totalProduced;
  }

  public getRocketLaunches(): number {
    return this.rocketLaunches;
  }

  public inspectTileAt(gx: number, gz: number): CapytorioTileInspection {
    const tileLx = gx * CAPYTORIO_TILE_SIZE;
    const tileLz = gz * CAPYTORIO_TILE_SIZE;
    const train = this.railNetwork?.findTrainAt(tileLx, tileLz, 4.0) ?? null;
    if (train) {
      this.inspectedTrainId = train.id;
      this.inspectedVehicleId = null;
      const lead = train.cars[0];
      const tx = lead ? Math.round(lead.lx / CAPYTORIO_TILE_SIZE) : gx;
      const tz = lead ? Math.round(lead.lz / CAPYTORIO_TILE_SIZE) : gz;
      this.inspectedTile = { gx: tx, gz: tz };
      this.inspectedRawTile = null;
      this.inspectedKey = null;
      return this.inspectTileSnapshot(tx, tz, train, null);
    }
    const vehicle = this.vehicleSystem?.getVehicleAt(tileLx, tileLz, 3.5) ?? null;
    if (vehicle) {
      this.inspectedTrainId = null;
      this.inspectedVehicleId = vehicle.id;
      const vx = Math.round(vehicle.lx / CAPYTORIO_TILE_SIZE);
      const vz = Math.round(vehicle.lz / CAPYTORIO_TILE_SIZE);
      this.inspectedTile = { gx: vx, gz: vz };
      this.inspectedRawTile = null;
      this.inspectedKey = null;
      return this.inspectTileSnapshot(vx, vz, null, vehicle);
    }
    this.inspectedTrainId = null;
    this.inspectedVehicleId = null;
    const machine = this.getMachineAt(gx, gz);
    this.inspectedTile = machine ? { gx: machine.gx, gz: machine.gz } : { gx, gz };
    this.inspectedRawTile = { gx, gz };
    this.inspectedKey = machine ? tileKey(machine.gx, machine.gz) : null;
    return this.inspectTileSnapshot(gx, gz);
  }

  public clearInspection(): void {
    this.inspectedTile = null;
    this.inspectedRawTile = null;
    this.inspectedKey = null;
    this.inspectedTrainId = null;
    this.inspectedVehicleId = null;
  }

  public isLandingPadTile(gx: number, gz: number): boolean {
    return gx === CAPYTORIO_LANDING_PAD_GX && gz === CAPYTORIO_LANDING_PAD_GZ;
  }

  public isBeaconTile(gx: number, gz: number): boolean {
    return this.isLandingPadTile(gx, gz);
  }

  public getSpilledItemsAtTile(gx: number, gz: number): CapytorioTileItemCount[] {
    if (this.spilledItems.length === 0) return [];
    const counts = new Map<CapytorioItemId, number>();
    for (let i = 0; i < this.spilledItems.length; i++) {
      const sp = this.spilledItems[i];
      const spGx = Math.round(sp.lx / CAPYTORIO_TILE_SIZE);
      const spGz = Math.round(sp.lz / CAPYTORIO_TILE_SIZE);
      if (spGx === gx && spGz === gz) {
        counts.set(sp.item, (counts.get(sp.item) ?? 0) + 1);
      }
    }
    if (counts.size === 0) return [];
    const out: CapytorioTileItemCount[] = [];
    for (const [item, count] of counts.entries()) {
      out.push({ item, count });
    }
    out.sort((a, b) => b.count - a.count || a.item.localeCompare(b.item));
    return out;
  }

  public inspectTileSnapshot(
    gx: number,
    gz: number,
    forcedTrain?: CapytorioTrainState | null,
    forcedVehicle?: CapytorioVehicleState | null
  ): CapytorioTileInspection {
    const key = tileKey(gx, gz);
    const machine = this.getMachineAt(gx, gz) ?? null;
    let oreTile = this.getResourceAt(gx, gz);
    if (!oreTile && machine && machine.type === 'drill') {
      const fp = this.getMachineFootprint(machine);
      oreTile = this.findFirstOreInMiningArea(
        machine.gx,
        machine.gz,
        fp.width,
        fp.height,
        machine.variantItemId,
        machine.variantItemId === 'pumpjack' ? 'oil' : 'solid'
      );
    }
    const hasTree = this.hasTreeAt(gx, gz);
    const spilledItems = this.getSpilledItemsAtTile(gx, gz);
    let spilledTotalCount = 0;
    for (let i = 0; i < spilledItems.length; i++) {
      spilledTotalCount += spilledItems[i].count;
    }
    const isBeacon = this.isBeaconTile(gx, gz);

    let machineDetail: CapytorioInspectedMachineDetail | null = null;
    if (machine) {
      const fp = this.getMachineFootprint(machine);
      const resolved = resolveCapytorioPlaceableSpec(machine.variantItemId ?? machine.type);
      const baseSpec = CAPYTORIO_MACHINE_SPECS[machine.type];
      const tierMult = machine.tierMult ?? resolved?.tierMult ?? 1.0;
      const inputTotal = this.countMapValues(machine.inputBuffer);
      const outputTotal = this.countMapValues(machine.outputBuffer);
      const curveShape =
        machine.type === 'belt' ? getBeltCurveShape(this.occupancyGrid, machine) : 'straight';
      const leftCap =
        machine.type === 'belt'
          ? getBeltLaneCapacity(curveShape, 0)
          : machine.type === 'splitter'
            ? CAPYTORIO_BELT_ITEMS_PER_LANE * 2
            : machine.type === 'tunnel'
              ? CAPYTORIO_BELT_ITEMS_PER_LANE
              : 0;
      const rightCap =
        machine.type === 'belt'
          ? getBeltLaneCapacity(curveShape, 1)
          : machine.type === 'splitter'
            ? CAPYTORIO_BELT_ITEMS_PER_LANE * 2
            : machine.type === 'tunnel'
              ? CAPYTORIO_BELT_ITEMS_PER_LANE
              : 0;
      let leftCount = 0;
      let rightCount = 0;
      const beltTypeMap = new Map<CapytorioItemId, number>();
      for (let i = 0; i < machine.beltItems.length; i++) {
        const bi = machine.beltItems[i];
        const sc = bi.stackCount ?? 1;
        if (bi.lane === 1) rightCount += sc;
        else leftCount += sc;
        beltTypeMap.set(bi.item, (beltTypeMap.get(bi.item) ?? 0) + sc);
      }
      const beltItemsByType: CapytorioTileItemCount[] = [];
      for (const [item, count] of beltTypeMap.entries()) {
        beltItemsByType.push({ item, count });
      }
      beltItemsByType.sort((a, b) => b.count - a.count || a.item.localeCompare(b.item));

      const recipeMeta = machine.recipeId ? RECIPE_BY_ID.get(machine.recipeId) : undefined;
      const storageChest = isCapytorioStorageChest(machine);
      const functionalInserter = isCapytorioFunctionalInserter(machine);
      const researchLab = isCapytorioResearchLab(machine);
      const fuelGenerator = isCapytorioFuelGenerator(machine);
      const electricPole = isCapytorioElectricPoleVariant(machine.variantItemId);
      const poleSpec = electricPole ? getCapytorioElectricPoleSpec(machine.variantItemId) : null;
      const chestCap = storageChest ? this.getEffectiveChestCapacity(machine) : CAPYTORIO_CHEST_MAX_ITEMS;
      const inserterReach = functionalInserter ? getCapytorioInserterReach(machine.variantItemId) : undefined;
      const inserterMaxStack = functionalInserter ? this.getEffectiveInserterMaxStack(machine) : undefined;
      const mods = this.computeMachineModuleModifiers(machine, _moduleModScratch);
      const baseDemandMw = getCapytorioMachineBasePowerDemandMw(machine);
      const effectiveDemandMw =
        baseDemandMw > 0 ? +(baseDemandMw * this.getMachinePowerDemandMult(machine)).toFixed(3) : 0;
      const genBonus = this.getGeneratorPowerBonusMultiplier();
      const effectiveSupplyMw = +getCapytorioMachinePowerSupplyMw(machine, genBonus, this.solarOutput01).toFixed(3);
      const machineSat01 = doesCapytorioMachineRequireElectricPower(machine)
        ? (machine.powerSatisfaction01 ?? 0)
        : 1.0;
      const isUnpowered = baseDemandMw > 0 && machineSat01 <= 0.001;

      let status: CapytorioInspectedMachineDetail['status'] = 'Idle';
      if (machine.type === 'belt' || machine.type === 'splitter' || machine.type === 'tunnel') {
        const cap = leftCap + rightCap;
        status =
          cap > 0 && machine.beltItems.length >= cap
            ? 'Full'
            : machine.beltItems.length > 0
              ? 'Working'
              : 'Idle';
      } else if (machine.type === 'boiler') {
        if (machine.variantItemId === 'heat_exchanger') {
          status = (machine.temperatureC ?? 15) >= 500 ? 'Working' : 'Idle';
        } else {
          status = machine.fuelTimer > 0 ? 'Working' : 'No Fuel';
        }
      } else if (machine.type === 'generator') {
        if (machine.variantItemId === 'solar_panel') {
          status = this.solarOutput01 > 0.01 ? 'Working' : 'Idle';
        } else if (machine.variantItemId === 'accumulator') {
          status = (machine.powerNetworkId ?? 0) > 0 ? 'Working' : 'Idle';
        } else if (machine.variantItemId === 'nuclear_reactor') {
          const spent = machine.outputBuffer.depleted_uranium_fuel_cell ?? 0;
          const maxSpent = getCapytorioBurntInventoryMaxCount(machine, 'depleted_uranium_fuel_cell');
          status =
            machine.fuelTimer > 0
              ? 'Working'
              : spent >= maxSpent
                ? 'Full'
                : 'No Fuel';
        } else if (
          (machine.variantItemId === 'steam_engine' ||
            machine.variantItemId === 'steam_turbine') &&
          machine.hasSteamConnection
        ) {
          status = (machine.steamSupplyMw ?? 0) > 0.001 ? 'Working' : 'Idle';
        } else {
          status = !fuelGenerator ? 'Working' : machine.fuelTimer > 0 ? 'Working' : 'No Fuel';
        }
      } else if (machine.type === 'chest') {
        if (electricPole) {
          const net = machine.powerNetworkId ? this.electricNetwork.getNetworkById(machine.powerNetworkId) : undefined;
          status = net && net.maxCapacityMw > 0.001 ? 'Working' : 'Idle';
        } else if (
          machine.variantItemId === 'pipe' ||
          machine.variantItemId === 'pipe_to_ground' ||
          machine.variantItemId === 'storage_tank' ||
          machine.variantItemId === 'pump'
        ) {
          if (isUnpowered) {
            status = 'No Power';
          } else {
            const pFluid = this.fluidNetwork.getActiveFluidIdForMachine(machine.id);
            status = pFluid ? 'Working' : 'Idle';
          }
        } else if (!storageChest) {
          status = isUnpowered ? 'No Power' : baseDemandMw > 0 ? 'Working' : 'Idle';
        } else {
          status = outputTotal >= chestCap ? 'Full' : outputTotal > 0 ? 'Working' : 'Idle';
        }
      } else if (isUnpowered) {
        status = 'No Power';
      } else if (isCapytorioBurnerMachine(machine) && machine.fuelTimer <= 0 && inputTotal === 0) {
        status = 'No Fuel';
      } else if (machine.type === 'drill') {
        if (machine.variantItemId === 'offshore_pump') {
          status = 'Working';
        } else if (machine.variantItemId === 'pumpjack') {
          const pjSeg = this.fluidNetwork.getMachineBoxSegment(machine.id, 0);
          status = !oreTile
            ? 'No Resource'
            : pjSeg && pjSeg.capacity > 0 && pjSeg.amount >= pjSeg.capacity - 0.5
              ? 'Full'
              : 'Working';
        } else {
          status = !oreTile ? 'No Resource' : outputTotal >= CAPYTORIO_DRILL_OUTPUT_CAP ? 'Full' : 'Working';
        }
      } else if (machine.type === 'inserter') {
        if (!functionalInserter) {
          status = isUnpowered ? 'No Power' : 'Idle';
        } else {
          status = machine.holdingItem || machine.inserterPhase !== 'idle_pickup' ? 'Working' : 'Idle';
        }
      } else if (machine.type === 'furnace') {
        const furnaceFull =
          machine.variantItemId === 'recycler'
            ? !this.hasRecyclerOutputRoom(machine)
            : outputTotal >= this.getFurnaceOutputCap(machine);
        status = furnaceFull
          ? 'Full'
          : machine.craftProgress > 0.01 || inputTotal > 0
            ? 'Working'
            : 'Idle';
      } else if (machine.type === 'assembler') {
        const hasSolidInputs = Boolean(recipeMeta && recipeMeta.ingredients.length > 0);
        const hasFluidInputs = Boolean(
          recipeMeta && recipeMeta.fluidIngredients && recipeMeta.fluidIngredients.length > 0
        );
        const hasFluidOutputs = Boolean(
          recipeMeta && recipeMeta.fluidResults && recipeMeta.fluidResults.length > 0
        );
        const hasSolidOutput = Boolean(
          recipeMeta &&
            ((recipeMeta.solidResults && recipeMeta.solidResults.length > 0) ||
              (recipeMeta.resultCount > 0 && !isCapytorioFluidId(recipeMeta.result)))
        );
        let hasAllRecipeInputs = Boolean(recipeMeta && (hasSolidInputs || hasFluidInputs));
        if (hasAllRecipeInputs && recipeMeta) {
          const reqQuality = machine.recipeQuality ?? 'normal';
          for (let ri = 0; ri < recipeMeta.ingredients.length; ri++) {
            const ing = recipeMeta.ingredients[ri];
            const ingKey = encodeQualityItemKey(ing.item, reqQuality);
            if ((machine.inputBuffer[ingKey] ?? 0) < ing.count) {
              hasAllRecipeInputs = false;
              break;
            }
          }
          if (hasAllRecipeInputs && hasFluidInputs && recipeMeta.fluidIngredients) {
            hasAllRecipeInputs = this.fluidNetwork.hasMachineFluidIngredients(
              machine.id,
              recipeMeta.fluidIngredients
            );
          }
        }
        const solidOutputFull = Boolean(
          recipeMeta && hasSolidOutput && !this.hasAssemblerSolidOutputRoom(machine, recipeMeta)
        );
        const fluidOutputFull =
          hasFluidOutputs &&
          recipeMeta?.fluidResults &&
          !this.fluidNetwork.hasMachineFluidOutputRoom(machine.id, recipeMeta.fluidResults);
        status =
          solidOutputFull || fluidOutputFull
            ? 'Full'
            : machine.craftProgress > 0.01 || hasAllRecipeInputs
              ? 'Working'
              : 'Idle';
      } else if (machine.type === 'lab') {
        if (!researchLab) {
          status = isUnpowered ? 'No Power' : 'Working';
        } else {
          status = machine.craftProgress > 0.01 || inputTotal > 0 ? 'Working' : 'Idle';
        }
      }

      const beltSpeedItemsPerSec =
        machine.type === 'belt' || machine.type === 'splitter' || machine.type === 'tunnel'
          ? +(
              this.getBeltSpeedTilesPerSec() *
              tierMult *
              CAPYTORIO_BELT_ITEMS_PER_LANE *
              2
            ).toFixed(1)
          : 0;
      const poleSupplyTiles = poleSpec ? Math.round(poleSpec.supplyAreaDistance * 2) : 0;
      this.ensureFluidNetworkSynced();
      const fluidBoxSnaps = this.fluidNetwork.getMachineFluidSnapshots(machine.id);
      const ugPartner =
        machine.variantItemId === 'pipe_to_ground'
          ? this.fluidNetwork.getUndergroundPipePartner(machine.id)
          : undefined;

      machineDetail = {
        gx: machine.gx,
        gz: machine.gz,
        width: fp.width,
        height: fp.height,
        type: machine.type,
        variantItemId: machine.variantItemId,
        name: resolved?.name ?? baseSpec.name,
        shortName: resolved?.shortName ?? baseSpec.shortName,
        dir: machine.dir,
        turretDir8: machine.turretDir8,
        flipped: machine.flipped ? true : undefined,
        canFlip: this.canMachineFlip(machine),
        tierMult: +tierMult.toFixed(2),
        colorHex: resolved?.tintHex ?? baseSpec.colorHex,
        status,
        powerDemandMw: effectiveDemandMw,
        powerSupplyMw: effectiveSupplyMw,
        powerNetworkId: machine.powerNetworkId ?? 0,
        powerSatisfaction01: +machineSat01.toFixed(3),
        poleSupplyArea: poleSpec ? `${poleSupplyTiles}×${poleSupplyTiles}` : undefined,
        poleWireReach: poleSpec ? poleSpec.maxWireDistance : undefined,
        accumulatorEnergyMj:
          machine.variantItemId === 'accumulator' ? +(machine.accumulatorEnergyMj ?? 0).toFixed(2) : undefined,
        accumulatorCapacityMj:
          machine.variantItemId === 'accumulator'
            ? +getCapytorioAccumulatorCapacityMj(machine.quality).toFixed(2)
            : undefined,
        fluidBoxes: fluidBoxSnaps.length > 0 ? fluidBoxSnaps : undefined,
        pumpFilterFluidId:
          machine.variantItemId === 'pump' ? (machine.pumpFilterFluidId ?? null) : undefined,
        hasSteamConnection: machine.hasSteamConnection ? true : undefined,
        undergroundPipePartner:
          machine.variantItemId === 'pipe_to_ground'
            ? ugPartner
              ? {
                  gx: ugPartner.partnerGx,
                  gz: ugPartner.partnerGz,
                  spanTiles: ugPartner.spanTiles,
                  dir: ugPartner.dir,
                }
              : null
            : undefined,
        recipeId: machine.recipeId,
        recipeName: recipeMeta?.name,
        craftProgress: +machine.craftProgress.toFixed(2),
        fuelTimer: +machine.fuelTimer.toFixed(1),
        holdingItem: machine.holdingItem,
        splitterInputPriority:
          machine.type === 'splitter' ? (machine.splitterInputPriority ?? 'none') : undefined,
        splitterOutputPriority:
          machine.type === 'splitter' ? (machine.splitterOutputPriority ?? 'none') : undefined,
        splitterFilterItem:
          machine.type === 'splitter' ? (machine.splitterFilterItem ?? null) : undefined,
        inserterFilterMode:
          functionalInserter ? (machine.inserterFilterMode ?? 'whitelist') : undefined,
        inserterFilters:
          functionalInserter ? [...(machine.inserterFilters ?? [])] : undefined,
        inserterStackLimit:
          functionalInserter ? (machine.inserterStackLimit ?? null) : undefined,
        inserterSpoilPriority:
          functionalInserter ? (machine.inserterSpoilPriority ?? 'none') : undefined,
        inserterMaxStack,
        inserterReach,
        inserterDropLaneLabel: functionalInserter
          ? (() => {
              const reach = inserterReach ?? 1;
              const dropGx = machine.gx + DIR_DX[machine.dir] * reach;
              const dropGz = machine.gz + DIR_DZ[machine.dir] * reach;
              const dropTarget = this.getMachineAt(dropGx, dropGz);
              const targetBeltDir =
                dropTarget &&
                (dropTarget.type === 'belt' ||
                  dropTarget.type === 'splitter' ||
                  dropTarget.type === 'tunnel')
                  ? dropTarget.dir
                  : null;
              return describeInserterDropLaneBadge(
                machine.dir,
                targetBeltDir,
                Boolean(machine.flipped)
              );
            })()
          : undefined,
        chestSlotLimit:
          storageChest ? (machine.chestSlotLimit ?? null) : undefined,
        chestCapacityItems: storageChest ? chestCap : undefined,
        inputTotal,
        inputCapacity: this.getMachineInputCapacity(machine),
        outputTotal,
        outputCapacity: this.getMachineOutputCapacity(machine),
        inputBuffer: { ...machine.inputBuffer },
        outputBuffer: { ...machine.outputBuffer },
        beltItemCount: machine.beltItems.length,
        beltCapacity: leftCap + rightCap,
        beltLeftLaneCount: leftCount,
        beltRightLaneCount: rightCount,
        beltLeftLaneCapacity: leftCap,
        beltRightLaneCapacity: rightCap,
        beltCurveShape: curveShape,
        beltSpeedItemsPerSec,
        beltItemsByType,
        beltNetwork:
          machine.type === 'belt' || machine.type === 'tunnel' || machine.type === 'splitter'
            ? this.buildBeltNetworkInspectorSummaryForMachine(machine)
            : undefined,
        moduleSlots: this.getMachineModuleSlotLimit(machine),
        modules: machine.modules ? [...machine.modules] : [],
        integrity: machine.integrity ?? 100,
        overclockTimer: +(machine.overclockTimer ?? 0).toFixed(1),
        beeportFleetCount:
          machine.variantItemId === 'beeport' ? this.getBeeportFleetCount(machine) : undefined,
        isStorageChest: storageChest,
        isFunctionalInserter: functionalInserter,
        isResearchLab: researchLab,
        isFuelGenerator: fuelGenerator,
        isElectricPole: electricPole,
        quality: machine.quality ?? 'normal',
        recipeQuality: machine.type === 'assembler' ? (machine.recipeQuality ?? 'normal') : undefined,
        temperatureC:
          isCapytorioHeatMachineVariant(machine.variantItemId)
            ? +this.heatNetwork.getMachineTemperatureC(machine.id).toFixed(1)
            : undefined,
        heatNeighborBonus:
          machine.variantItemId === 'nuclear_reactor'
            ? this.heatNetwork.getMachineNeighborBonus(machine.id)
            : undefined,
        heatLinkedReactors:
          machine.variantItemId === 'nuclear_reactor'
            ? this.heatNetwork.getAdjacentReactorCount(machine.id)
            : undefined,
        heatOutputMw:
          machine.variantItemId === 'nuclear_reactor' || machine.variantItemId === 'heating_tower'
            ? +this.heatNetwork.getMachineThermalOutputMw(machine.id).toFixed(1)
            : undefined,
        circuitEnabled: machine.circuitEnabled,
        lampColorHex: machine.lampColorHex,
        powerSwitchClosed:
          machine.variantItemId === 'power_switch' ? machine.powerSwitchClosed !== false : undefined,
        speakerConfig: machine.speakerConfig,
        speakerActive: machine.variantItemId === 'programmable_speaker' ? !!machine.speakerActive : undefined,
        displayPanelConfig: machine.displayPanelConfig,
        activeDisplayIcon: machine.activeDisplayIcon,
        activeDisplayLabel: machine.activeDisplayLabel,
        constantConfig: machine.constantConfig,
        arithmeticConfig: machine.arithmeticConfig,
        deciderConfig: machine.deciderConfig,
        selectorConfig: machine.selectorConfig,
        circuitBehavior: machine.circuitBehavior,
        hasCircuitWire: this.circuitNetwork.hasCircuitWire(machine.id),
        logisticConfig: machine.logisticConfig,
        circuitSignals: (() => {
          const sigs = this.circuitNetwork.getSignalsForMachine(machine.id);
          return sigs.size > 0 ? Object.fromEntries(sigs.entries()) : undefined;
        })(),
        siloState:
          machine.variantItemId === 'rocket_silo' && this.orbitalLogistics
            ? (() => {
                const s = this.orbitalLogistics.ensureSiloState(machine);
                return {
                  ...s,
                  cargoInventory: { ...s.cargoInventory },
                  payloadWeightGrams: this.orbitalLogistics.computePayloadWeightGrams(
                    s.cargoInventory
                  ),
                };
              })()
            : undefined,
        orbitalRequests: machine.orbitalRequests
          ? machine.orbitalRequests.map((r) => ({ ...r }))
          : undefined,
        cargoCluster:
          machine.variantItemId === 'cargo_landing_pad' ||
          machine.variantItemId === 'cargo_bay' ||
          machine.variantItemId === 'landing_pad_unloading_bay' ||
          machine.variantItemId === 'space_platform_hub'
            ? (this.orbitalLogistics?.resolveCargoClusterForMachine(this, machine) ?? null)
            : undefined,
        spacePlatformSnapshot:
          machine.variantItemId === 'space_platform_hub' && this.spacePlatformEngine
            ? this.spacePlatformEngine.getPlatform(this.surfaceId)
            : undefined,
      };
    }

    const resourceDetail = oreTile
      ? (() => {
          const meta = getCapytorioItemMeta(oreTile.resource);
          const handMinable = canHeroHandMineResource(oreTile.resource);
          const blockReason = getHandMineBlockReason(oreTile.resource);
          return {
            id: oreTile.resource,
            name: meta.name,
            shortName: meta.shortName,
            remaining: oreTile.richness,
            cssColor: meta.cssColor,
            harvestAmount: handMinable ? 2 : 0,
            handMinable,
            ...(blockReason ? { blockReason } : {}),
          };
        })()
      : null;

    const treeDetail = hasTree
      ? {
          name: 'Wild Tree',
          yieldItem: 'wood' as CapytorioItemId,
          yieldCount: 3,
        }
      : null;

    const terrainDetail = sampleCapytorioTerrainDetail(gx, gz);
    const tileOverlayKind = this.getTileOverlayAt(gx, gz);
    const isSpacePlatformSurface = this.surfaceId.startsWith('space_platform');
    const hasSpaceFoundation = isSpacePlatformSurface
      ? Boolean(this.spacePlatformEngine?.hasFoundationAt(this.surfaceId, gx, gz, 1, 1))
      : false;
    const hasActiveCliff = !isSpacePlatformSurface && this.hasCliffAt(gx, gz);
    const terrainInfo = describeCapytorioTerrainSample(
      terrainDetail,
      tileOverlayKind,
      isSpacePlatformSurface,
      hasSpaceFoundation
    );
    const inspectedLiquidKind =
      !tileOverlayKind && !isSpacePlatformSurface && terrainDetail.isWater
        ? (terrainDetail.liquidKind ?? 'water')
        : undefined;

    let primaryKind: CapytorioTileInspectionKind = 'terrain';
    let title = hasActiveCliff ? 'Cliff' : terrainInfo.name;
    let subtitle = hasActiveCliff ? 'Natural Rock Wall · Impassable' : terrainInfo.subtitle;
    let actionHint = hasActiveCliff
      ? 'Use Cliff explosives or mark for Construction robots to clear'
      : terrainInfo.hint;

    const tileLx = gx * CAPYTORIO_TILE_SIZE;
    const tileLz = gz * CAPYTORIO_TILE_SIZE;
    const inspectedTrain =
      forcedTrain !== undefined
        ? forcedTrain
        : (this.railNetwork?.findTrainAt(tileLx, tileLz, 4.0) ?? null);
    const inspectedVehicle =
      forcedVehicle !== undefined
        ? forcedVehicle
        : !inspectedTrain
          ? (this.vehicleSystem?.getVehicleAt(tileLx, tileLz, 3.5) ?? null)
          : null;
    let inspectedTrainStop: CapytorioTrainStopState | null = null;
    if (!inspectedTrain && !inspectedVehicle && this.railNetwork) {
      const stops = this.railNetwork.getAllTrainStops();
      for (let i = 0; i < stops.length; i++) {
        const st = stops[i];
        if (Math.abs(st.gx - gx) <= 1 && Math.abs(st.gz - gz) <= 1) {
          inspectedTrainStop = st;
          break;
        }
      }
    }
    let inspectedRailSignal: CapytorioRailSignalState | null = null;
    if (!inspectedTrain && !inspectedVehicle && !inspectedTrainStop && this.railNetwork) {
      const sigs = this.railNetwork.getAllSignals();
      for (let i = 0; i < sigs.length; i++) {
        const sg = sigs[i];
        if (sg.gx === gx && sg.gz === gz) {
          inspectedRailSignal = sg;
          break;
        }
      }
    }
    const inspectedKennel =
      !inspectedTrain &&
      !inspectedVehicle &&
      !inspectedTrainStop &&
      !inspectedRailSignal &&
      !machineDetail
        ? (this.sausageDogSystem?.getKennelAt(gx, gz) ?? null)
        : null;

    let inspectedTurret: CapytorioInspectedTurretSummary | null = null;
    if (
      machine &&
      (machine.variantItemId === 'gun_turret' ||
        machine.variantItemId === 'laser_turret' ||
        machine.variantItemId === 'flamethrower_turret' ||
        machine.variantItemId === 'rocket_turret' ||
        machine.variantItemId === 'tesla_turret' ||
        machine.variantItemId === 'artillery_turret' ||
        machine.variantItemId === 'railgun_turret')
    ) {
      const kind = machine.variantItemId;
      let ammoItem: CapytorioItemId | null = null;
      let ammoCount = 0;
      const allowedAmmo = getCapytorioTurretAllowedAmmoIds(kind);
      if (allowedAmmo.length > 0) {
        const bufKeys = Object.keys(machine.inputBuffer);
        for (let i = 0; i < bufKeys.length; i++) {
          const rawKey = bufKeys[i];
          if (!isCapytorioAmmoItemForTurret(kind, rawKey)) continue;
          const qty = Math.max(0, Math.floor(machine.inputBuffer[rawKey] ?? 0));
          if (qty > 0) {
            ammoCount += qty;
            if (!ammoItem) {
              const atIdx = rawKey.indexOf('@');
              ammoItem = (atIdx > 0 ? rawKey.slice(0, atIdx) : rawKey) as CapytorioItemId;
            }
          }
        }
      }
      const flameSeg = kind === 'flamethrower_turret' ? this.fluidNetwork.getMachineBoxSegment(machine.id, 0) : null;
      const inventorySize = getCapytorioTurretAmmoInventorySlots(kind);
      const defaultAmmoId = allowedAmmo[allowedAmmo.length - 1] ?? 'firearm_magazine';
      const baseRangeTiles =
        CAPYTORIO_ENTITY_CATALOG[kind]?.range ??
        (kind === 'artillery_turret'
          ? 224
          : kind === 'railgun_turret'
            ? 32
            : kind === 'rocket_turret'
              ? 36
              : kind === 'flamethrower_turret' || kind === 'tesla_turret'
                ? 30
                : kind === 'laser_turret'
                  ? 24
                  : 18);
      const scaledRangeTiles =
        Math.round(baseRangeTiles * getCapytorioTurretQualityRangeMultiplier(machine.quality) * 10) / 10;
      inspectedTurret = {
        kind,
        ammoItem,
        ammoCount,
        inventorySize,
        ammoStackSize:
          inventorySize > 0
            ? getCapytorioTurretAmmoSlotStackLimit(kind, ammoItem ?? defaultAmmoId)
            : 0,
        fluidId: flameSeg?.fluidId ?? null,
        fluidAmount: flameSeg ? +flameSeg.amount.toFixed(1) : 0,
        fluidBufferCapacity:
          kind === 'flamethrower_turret' ? getCapytorioFlamethrowerFluidBufferSize() : 0,
        powerOk:
          kind === 'laser_turret' || kind === 'tesla_turret' || kind === 'railgun_turret'
            ? (machine.powerSatisfaction01 ?? 0) > 0.25
            : true,
        shooCount: machine.turretShooCount ?? 0,
        rangeTiles: scaledRangeTiles,
        minRangeTiles: getCapytorioTurretMinRangeTiles(kind),
      };
    }

    if (inspectedTrain) {
      primaryKind = 'train';
      title = inspectedTrain.name;
      subtitle = `${inspectedTrain.mode === 'automatic' ? 'Automatic' : 'Manual'} · ${inspectedTrain.cars.length} car${inspectedTrain.cars.length === 1 ? '' : 's'} · ${Math.abs(inspectedTrain.speedMps).toFixed(1)} m/s`;
      actionHint = 'Open Train Inspector to edit groups, schedule, interrupts & presets';
    } else if (inspectedVehicle) {
      primaryKind = 'vehicle';
      title =
        inspectedVehicle.kind === 'capytron'
          ? 'Capytron'
          : inspectedVehicle.kind === 'tank'
            ? 'Tank'
            : 'Car';
      subtitle =
        inspectedVehicle.kind === 'capytron'
          ? `8-Leg All-Terrain Mech · ${inspectedVehicle.waypoints.length} waypoint${inspectedVehicle.waypoints.length === 1 ? '' : 's'}`
          : inspectedVehicle.kind === 'tank'
            ? 'Heavy Tracked Vehicle · Tree Clearing + 6×8 Grid'
            : 'Fast Scout Vehicle · Ackermann Steering';
      actionHint = 'Press Drive or [Enter] nearby to board · Tapping inspects only';
    } else if (inspectedTrainStop) {
      primaryKind = 'train_stop';
      title = inspectedTrainStop.name;
      subtitle = `Train Stop · Limit ${inspectedTrainStop.trainLimit === 0 ? 'Unlimited' : inspectedTrainStop.trainLimit}`;
      actionHint = 'Configure station name and train limit in Inspector';
    } else if (inspectedRailSignal) {
      primaryKind = 'rail_signal';
      title = inspectedRailSignal.isChain ? 'Rail chain signal' : 'Rail signal';
      subtitle = `${inspectedRailSignal.elevated ? 'Elevated' : 'Ground'} Block Signal · ${inspectedRailSignal.color.toUpperCase()}`;
      actionHint = 'Separates railway blocks to prevent train deadlocks';
    } else if (machineDetail) {
      primaryKind = 'machine';
      title = machineDetail.name;
      const fpLabel = `${machineDetail.width}×${machineDetail.height}`;
      if (machineDetail.type === 'belt') {
        const shapeLabel =
          machineDetail.beltCurveShape === 'straight'
            ? 'Straight'
            : machineDetail.beltCurveShape === 'curve_from_left'
              ? 'Curved (Left)'
              : 'Curved (Right)';
        const slopeInfo = machine ? this.getBeltTileSlopeInfo(machine, this.beltSlopeScratch) : null;
        if (slopeInfo && slopeInfo.bucketGrowth01 > 0.02) {
          const deg = Math.round((slopeInfo.pitchRad * 180) / Math.PI);
          const effSpeed = Math.max(0.1, machineDetail.beltSpeedItemsPerSec * slopeInfo.speedMult);
          subtitle = `Bucket Ramp · ${deg}° Uphill · ${effSpeed.toFixed(1)}/s (${Math.round(slopeInfo.speedMult * 100)}%)`;
        } else {
          subtitle = `Logistics · ${shapeLabel} · ${machineDetail.beltSpeedItemsPerSec}/s`;
        }
        actionHint = 'Press [R] to rotate · Click Open to collect items';
      } else if (machineDetail.type === 'splitter') {
        const filterLabel = machineDetail.splitterFilterItem
          ? `Filter ${getCapytorioItemMeta(machineDetail.splitterFilterItem).shortName}`
          : 'Balanced';
        subtitle = `${fpLabel} Splitter · ${filterLabel} · ${machineDetail.beltSpeedItemsPerSec}/s`;
        actionHint = 'Configure priority/filter · Shift+RMB copy · Shift+LMB paste';
      } else if (machineDetail.type === 'drill') {
        if (machineDetail.variantItemId === 'offshore_pump') {
          subtitle = `${fpLabel} Shoreline Water Intake · 0 MW`;
          actionHint = 'Pumps coastal water to feed boilers and chemical lines';
        } else if (machineDetail.variantItemId === 'burner_mining_drill') {
          const sideLabel = machineDetail.flipped ? 'Right Output' : 'Left Output';
          subtitle = resourceDetail
            ? `${fpLabel} Mining ${resourceDetail.shortName} · ${sideLabel}`
            : `${fpLabel} Burner mining drill · ${sideLabel} · No Resource Below`;
          actionHint = 'Drops ore off one front side · [R] Rotate · [H] Flip side';
        } else {
          const pad = getCapytorioMiningDrillAreaPadding(machineDetail.variantItemId);
          const areaLabel =
            pad > 0 ? ` · ${machineDetail.width + pad * 2}×${machineDetail.height + pad * 2} Area` : '';
          subtitle = resourceDetail
            ? `${fpLabel} Mining ${resourceDetail.shortName}${areaLabel} · ${machineDetail.tierMult.toFixed(1)}x`
            : `${fpLabel} Electric mining drill${areaLabel} · No Resource in Range`;
          actionHint = 'Mines all ore inside its highlighted + area, even under adjacent buildings';
        }
      } else if (machineDetail.type === 'inserter') {
        if (!machineDetail.isFunctionalInserter) {
          subtitle = `${fpLabel} Perimeter Defense · ${machineDetail.powerDemandMw.toFixed(1)} MW`;
          actionHint = 'Guards nearby factory sectors · Press [R] to orient';
        } else {
          const reachLabel = machineDetail.inserterReach === 2 ? '2-Tile Reach' : '1-Tile Reach';
          subtitle = `Logistics · ${reachLabel} · ${machineDetail.tierMult.toFixed(1)}x`;
          actionHint = 'Picks behind · Drops ahead · Shift+RMB copy · [R] Rotate';
        }
      } else if (machineDetail.type === 'chest') {
        if (machineDetail.isElectricPole) {
          const areaLabel = machineDetail.poleSupplyArea ?? '5×5';
          const reachLabel = machineDetail.poleWireReach ?? 7.5;
          const net =
            machineDetail.powerNetworkId && machineDetail.powerNetworkId > 0
              ? this.electricNetwork.getNetworkById(machineDetail.powerNetworkId)
              : undefined;
          const satPct = net ? Math.round(net.satisfaction01 * 100) : 0;
          subtitle = `${fpLabel} Electric Pole · ${areaLabel} Supply · ${reachLabel}m Wire · ${satPct}%`;
          actionHint = 'Tap Open to view Electric Network info · Drag pole to auto-space wires';
        } else if (!machineDetail.isStorageChest) {
          subtitle =
            machineDetail.powerDemandMw > 0
              ? `${fpLabel} Infrastructure · ${formatCapytorioPowerMw(machineDetail.powerDemandMw)}`
              : `${fpLabel} Infrastructure · 0 kW`;
          actionHint = 'Press [R] to rotate · Right-click or [X] to demolish';
        } else {
          const maxSlots = getCapytorioChestSlotCount(machineDetail.variantItemId);
          const slotsUsed = machineDetail.chestSlotLimit ?? maxSlots;
          subtitle = `Storage · ${machineDetail.outputTotal}/${machineDetail.chestCapacityItems ?? maxSlots * CAPYTORIO_CHEST_ITEMS_PER_SLOT} · ${slotsUsed}/${maxSlots} slots`;
          actionHint = 'Set red-bar slot cap · Shift+RMB copy · Shift+LMB paste';
        }
      } else if (machineDetail.type === 'boiler') {
        if (machineDetail.variantItemId === 'heat_exchanger') {
          subtitle = `${fpLabel} Heat Exchanger · 10 MW -> 103/s 500 C Steam`;
          actionHint = 'Connect 500+ C Heat pipes and 10.3/s Water to boil 500 C Steam for Steam turbines';
        } else if (machineDetail.variantItemId === 'heating_tower') {
          subtitle = `${fpLabel} Heating Tower · 40 MW (250% Efficiency)`;
          actionHint = 'Feed chemical fuel to generate up to 1,000 C heat for Heat pipes and Exchangers';
        } else {
          subtitle = `${fpLabel} Boiler · 1.8 MW -> 60/s 165 C Steam`;
          actionHint = 'Pipe 6/s Water in and feed Coal/Wood to boil 60/s 165 C Steam for Steam engines';
        }
      } else if (machineDetail.type === 'generator') {
        if (machineDetail.variantItemId === 'accumulator') {
          const curMj = machineDetail.accumulatorEnergyMj ?? 0;
          const capMj = machineDetail.accumulatorCapacityMj ?? CAPYTORIO_ACCUMULATOR_CAPACITY_MJ;
          subtitle = `${fpLabel} Accumulator · ${curMj.toFixed(2)}/${capMj.toFixed(0)} MJ`;
          actionHint = 'Stores surplus solar/grid power (300 kW max) and discharges at night';
        } else if (machineDetail.variantItemId === 'solar_panel') {
          subtitle = `${fpLabel} Solar · ${formatCapytorioPowerMw(machineDetail.powerSupplyMw)} (${Math.round(this.solarOutput01 * 100)}% sun)`;
          actionHint = 'Generates up to 60 kW in daylight; pair with Accumulators for night power';
        } else {
          subtitle = `${fpLabel} Power · ${formatCapytorioPowerMw(machineDetail.powerSupplyMw)}`;
          actionHint = machineDetail.isFuelGenerator
            ? 'Feed Coal, Wood, Solid fuel, or Bio-yuzu nutrient for peak output'
            : 'Fuel-free continuous power generation';
        }
      } else if (machineDetail.variantItemId === 'beacon') {
        subtitle = `${fpLabel} Aura Beacon · ${CAPYTORIO_BEACON_SPEC.supplyAreaTiles}×${CAPYTORIO_BEACON_SPEC.supplyAreaTiles} Supply Area · ${formatCapytorioPowerMw(machineDetail.powerDemandMw)}`;
        actionHint = 'Socket Speed or Efficiency modules to boost nearby machines';
      } else if (machineDetail.variantItemId === 'radar') {
        subtitle = `${fpLabel} Sector Scanner · ${formatCapytorioPowerMw(machineDetail.powerDemandMw)}`;
        actionHint = 'Charts distant ore deposits and terrain sectors';
      } else {
        subtitle = `${fpLabel} Building · ${machineDetail.status}`;
        actionHint = 'Click Open to manage buffers, recipes, or Shift+RMB copy';
      }
    } else if (treeDetail) {
      primaryKind = 'tree';
      title = treeDetail.name;
      subtitle = 'Harvestable Flora · Generator Fuel';
      actionHint = 'Chop [E] or click Chop for +3 Wood (+1 Fresh orange)';
    } else if (resourceDetail) {
      primaryKind = 'resource';
      title = resourceDetail.name;
      if (isFluidResourcePatch(resourceDetail.id)) {
        subtitle =
          resourceDetail.id === 'crude_oil'
            ? 'Pressurized Crude Oil Well'
            : `Pressurized ${resourceDetail.name} Geyser`;
        actionHint = `Place a Pumpjack over this ${resourceDetail.name.toLowerCase()} spot to extract ${resourceDetail.name}`;
      } else if (resourceDetail.id === 'uranium_ore') {
        subtitle = 'Radioactive Uranium Deposit';
        actionHint = 'Place an Electric or Big mining drill supplied with Sulfuric acid';
      } else if (resourceDetail.id === 'tungsten_ore') {
        subtitle = 'Dense Tungsten Deposit';
        actionHint = 'Place a Big mining drill over this tungsten deposit';
      } else {
        subtitle = 'Minable Resource Deposit';
        actionHint = 'Mine [E] by hand or place an Electric mining drill';
      }
    } else if (spilledTotalCount > 0) {
      primaryKind = 'spilled';
      title =
        spilledItems.length === 1
          ? getCapytorioItemMeta(spilledItems[0].item).name
          : 'Items on Ground';
      subtitle = `Ground Loot · ${spilledTotalCount} item${spilledTotalCount === 1 ? '' : 's'}`;
      actionHint = 'Walk near, use an Inserter, or click Collect';
    } else if (isBeacon) {
      primaryKind = 'beacon';
      title = 'Landing Pad';
      const padStored = this.getLandingPadStoredCount();
      const hubArea = Math.round(CAPYTORIO_LANDING_PAD_ELECTRIC_HUB_SPEC.supplyAreaDistance * 2);
      const activePadMw = this.ufoDockedOnLandingPad ? CAPYTORIO_LANDING_PAD_POWER_MW : 0;
      subtitle = this.ufoDockedOnLandingPad
        ? `Substation Hub ${activePadMw.toFixed(0)} MW (${hubArea}×${hubArea}) · Chest ${padStored}/${CAPYTORIO_LANDING_PAD_STORAGE_CAPACITY}`
        : `Substation Hub 0 MW (UFO Away) · Chest ${padStored}/${CAPYTORIO_LANDING_PAD_STORAGE_CAPACITY}`;
      actionHint = !this.ufoDockedOnLandingPad
        ? 'UFO is away — land back on the Landing Pad for 40 MW reactor power, or connect Coal/Solar power'
        : padStored > 0
          ? 'Open or press [E] to collect starter items & Electric poles · Run poles to outposts'
          : `Built-in ${CAPYTORIO_LANDING_PAD_POWER_MW.toFixed(0)} MW Substation hub (${CAPYTORIO_LANDING_PAD_ELECTRIC_HUB_SPEC.maxWireDistance}-tile wire reach) & storage chest`;
    }

    let landingPadDetail: CapytorioTileInspection['landingPad'] = null;
    if (isBeacon) {
      const padItems: CapytorioTileItemCount[] = [];
      let padTotal = 0;
      for (const [itemKey, qty] of Object.entries(this.landingPadStorage) as Array<
        [CapytorioItemId, number]
      >) {
        if (qty > 0) {
          padItems.push({ item: itemKey, count: qty });
          padTotal += qty;
        }
      }
      padItems.sort((a, b) => b.count - a.count || a.item.localeCompare(b.item));
      landingPadDetail = {
        powerSupplyMw: this.ufoDockedOnLandingPad ? CAPYTORIO_LANDING_PAD_POWER_MW : 0,
        storedTotal: padTotal,
        capacity: CAPYTORIO_LANDING_PAD_STORAGE_CAPACITY,
        items: padItems,
      };
    }

    let electricNetworkSnapshot: ElectricNetworkInfoSnapshot | null = null;
    if (machineDetail?.isElectricPole && (machineDetail.powerNetworkId ?? 0) > 0) {
      electricNetworkSnapshot = this.getElectricNetworkSnapshot(machineDetail.powerNetworkId!);
    } else if (isBeacon) {
      electricNetworkSnapshot = this.getElectricNetworkSnapshot(1);
    }

    let kennelChestDetail: CapytorioTileInspection['kennelChest'] = null;
    if (inspectedKennel) {
      const kennelItems: CapytorioTileItemCount[] = [];
      let kennelTotal = 0;
      if (inspectedKennel.storage) {
        for (const [itemKey, qty] of Object.entries(inspectedKennel.storage) as Array<
          [CapytorioItemId, number]
        >) {
          if (typeof qty === 'number' && Number.isFinite(qty) && qty > 0) {
            const clean = Math.floor(qty);
            kennelItems.push({ item: itemKey, count: clean });
            kennelTotal += clean;
          }
        }
      }
      kennelItems.sort((a, b) => b.count - a.count || a.item.localeCompare(b.item));
      const softLimit = 200;
      const isFull = kennelTotal >= softLimit;
      const isOverfilled = kennelTotal > softLimit;
      const fill01 = Math.min(1, kennelTotal / softLimit);
      const overfillBonus = Math.min(0.2, Math.max(0, (kennelTotal - softLimit) / softLimit) * 0.15);
      const visualScale = 1.0 + fill01 * 0.55 + overfillBonus;
      kennelChestDetail = {
        kennelId: inspectedKennel.id,
        storedTotal: kennelTotal,
        softLimit,
        isFull,
        isOverfilled,
        fillPct: Math.round((kennelTotal / softLimit) * 100),
        visualScale,
        items: kennelItems,
      };
    }

    if (inspectedKennel && primaryKind === 'terrain') {
      primaryKind = 'kennel';
      title = 'Sausage Dog Kennel';
      const kStored = kennelChestDetail?.storedTotal ?? 0;
      const kSoft = kennelChestDetail?.softLimit ?? 200;
      if (kennelChestDetail?.isFull) {
        subtitle = `Kennel Chest FULL (${kStored}/${kSoft}) · Spawning paused`;
        actionHint = 'Chest full — collect your items or attach an Inserter to empty this Kennel';
      } else {
        subtitle = inspectedKennel.sleeping
          ? `Cozy 4×4 Kennel · Sleeping · Chest ${kStored}/${kSoft}`
          : `Cozy 4×4 Kennel · ${inspectedKennel.activeDogIds.length} active pup${inspectedKennel.activeDogIds.length === 1 ? '' : 's'} · Chest ${kStored}/${kSoft}`;
        actionHint =
          kStored > 0
            ? 'Kennel acts as a chest — click items, press [E], walk up, or place an Inserter to collect'
            : 'Returning Sausage Dogs enter inside and stash items in this Kennel chest';
      }
    }

    const drillResourcesDetail =
      machine && machine.type === 'drill' && machine.variantItemId !== 'offshore_pump'
        ? this.buildDrillResourcesSummary(machine, gx, gz)
        : null;

    return {
      gx: machineDetail ? machineDetail.gx : gx,
      gz: machineDetail ? machineDetail.gz : gz,
      key: machineDetail ? tileKey(machineDetail.gx, machineDetail.gz) : key,
      primaryKind,
      title,
      subtitle,
      machine: machineDetail,
      train: inspectedTrain,
      vehicle: inspectedVehicle,
      trainStop: inspectedTrainStop,
      trainStopTelemetry:
        inspectedTrainStop && this.railNetwork
          ? {
              assignedCount: this.railNetwork.getTrainStopAssignedCount(inspectedTrainStop.id),
              stoppedTrainId: this.railNetwork.getTrainStopStoppedTrainId(inspectedTrainStop.id),
              effectiveLimit: this.railNetwork.getTrainStopEffectiveLimit(inspectedTrainStop.id),
              effectivePriority: this.railNetwork.getTrainStopEffectivePriority(inspectedTrainStop.id),
            }
          : null,
      railSignal: inspectedRailSignal,
      kennel: inspectedKennel,
      kennelChest: kennelChestDetail,
      turret: inspectedTurret,
      resource: resourceDetail,
      drillResources: drillResourcesDetail,
      tree: treeDetail,
      spilledItems,
      spilledTotalCount,
      isBeacon,
      landingPad: landingPadDetail,
      electricNetwork: electricNetworkSnapshot,
      terrainName: isBeacon ? 'Landing Pad' : terrainInfo.name,
      terrainBadge: isBeacon ? 'Landing Pad' : terrainInfo.badge,
      liquidKind: inspectedLiquidKind,
      factorioTileName: terrainDetail.factorioTileName,
      actionHint,
    };
  }

  private buildDrillResourcesSummary(
    machine: CapytorioMachine,
    inspectedGx: number,
    inspectedGz: number
  ): CapytorioDrillResourcesSummary {
    const fp = this.getMachineFootprint(machine);
    const isPumpjack = machine.variantItemId === 'pumpjack';
    const bounds = isPumpjack
      ? {
          minGx: machine.gx,
          maxGx: machine.gx + fp.width - 1,
          minGz: machine.gz,
          maxGz: machine.gz + fp.height - 1,
          padding: 0,
        }
      : getCapytorioMiningAreaBounds(
          machine.gx,
          machine.gz,
          fp.width,
          fp.height,
          machine.variantItemId,
          this.miningAreaScratch
        );
    const areaWidth = bounds.maxGx - bounds.minGx + 1;
    const areaHeight = bounds.maxGz - bounds.minGz + 1;
    const fpMaxX = machine.gx + fp.width;
    const fpMaxZ = machine.gz + fp.height;

    const byResource = new Map<
      CapytorioItemId,
      {
        remaining: number;
        initialTotal: number;
        tileCount: number;
        isFluid: boolean;
      }
    >();
    let totalRemaining = 0;
    let totalInitial = 0;
    let activeTileCount = 0;
    let totalOreTileCount = 0;

    // For Big Mining Drill (13x13), keep the mini-map focused on its 5x5 physical footprint
    // while still aggregating full 13x13 expectedResources totals.
    const showFullAreaGrid = areaWidth <= 5 && areaHeight <= 5;
    const gridMinGx = showFullAreaGrid ? bounds.minGx : machine.gx;
    const gridMaxGx = showFullAreaGrid ? bounds.maxGx : fpMaxX - 1;
    const gridMinGz = showFullAreaGrid ? bounds.minGz : machine.gz;
    const gridMaxGz = showFullAreaGrid ? bounds.maxGz : fpMaxZ - 1;
    const gridWidth = gridMaxGx - gridMinGx + 1;
    const gridHeight = gridMaxGz - gridMinGz + 1;
    const tiles: CapytorioDrillResourceTileCell[] = [];

    let inspectedTileSummary: CapytorioDrillResourcesSummary['inspectedTile'] = {
      gx: inspectedGx,
      gz: inspectedGz,
      resourceId: null,
      name: null,
      shortName: null,
      cssColor: null,
      remaining: 0,
      initialAmount: 0,
      depleted: false,
      isFluid: false,
    };

    for (let tz = bounds.minGz; tz <= bounds.maxGz; tz++) {
      for (let tx = bounds.minGx; tx <= bounds.maxGx; tx++) {
        const base =
          sampleCapytorioBaseResource(tx, tz) ??
          (this.demoOreOverrides.size > 0 ? this.demoOreOverrides.get(tileKey(tx, tz)) : undefined) ??
          null;
        const isFluidPatch = base ? CapytorioFactoryEngine.isFluidResourcePatch(base.resource) : false;
        const matchesDrill = Boolean(base && (isPumpjack ? isFluidPatch : !isFluidPatch));

        let resId: CapytorioItemId | null = null;
        let cssColor: string | null = null;
        let remaining = 0;
        let initialAmount = 0;
        let remFrac = 0;
        let depleted = false;

        if (matchesDrill && base) {
          resId = base.resource;
          const meta = getCapytorioItemMeta(resId);
          cssColor = meta.cssColor;
          initialAmount = Math.max(1, Math.round(base.initialAmount * this.configOreRichnessMult));
          if (this.oreRemainingOverrides.size > 0) {
            const k = tileKey(tx, tz);
            remaining = this.oreRemainingOverrides.has(k)
              ? Math.max(0, Math.round(this.oreRemainingOverrides.get(k)!))
              : initialAmount;
          } else {
            remaining = initialAmount;
          }
          remFrac = Math.max(0, Math.min(1, remaining / initialAmount));
          depleted = !isFluidPatch && remaining <= 0;

          totalRemaining += remaining;
          totalInitial += initialAmount;
          totalOreTileCount++;
          if (remaining > 0) {
            activeTileCount++;
          }

          let agg = byResource.get(resId);
          if (!agg) {
            agg = { remaining: 0, initialTotal: 0, tileCount: 0, isFluid: isFluidPatch };
            byResource.set(resId, agg);
          }
          agg.remaining += remaining;
          agg.initialTotal += initialAmount;
          if (remaining > 0) {
            agg.tileCount++;
          }

          if (tx === inspectedGx && tz === inspectedGz) {
            inspectedTileSummary = {
              gx: tx,
              gz: tz,
              resourceId: resId,
              name: meta.name,
              shortName: meta.shortName,
              cssColor: meta.cssColor,
              remaining,
              initialAmount,
              depleted,
              isFluid: isFluidPatch,
            };
          }
        }

        if (tx >= gridMinGx && tx <= gridMaxGx && tz >= gridMinGz && tz <= gridMaxGz) {
          tiles.push({
            dx: tx - gridMinGx,
            dz: tz - gridMinGz,
            gx: tx,
            gz: tz,
            inFootprint: tx >= machine.gx && tx < fpMaxX && tz >= machine.gz && tz < fpMaxZ,
            isInspectedTile: tx === inspectedGx && tz === inspectedGz,
            resourceId: resId,
            cssColor,
            remaining,
            initialAmount,
            remFrac,
            depleted,
          });
        }
      }
    }

    const expectedResources: CapytorioDrillResourceEntry[] = [];
    for (const [id, agg] of byResource.entries()) {
      if (agg.remaining <= 0) continue;
      const meta = getCapytorioItemMeta(id);
      expectedResources.push({
        id,
        name: meta.name,
        shortName: meta.shortName,
        cssColor: meta.cssColor,
        remaining: agg.remaining,
        initialTotal: agg.initialTotal,
        tileCount: agg.tileCount,
        isFluid: agg.isFluid,
      });
    }
    expectedResources.sort((a, b) => b.remaining - a.remaining || a.id.localeCompare(b.id));

    return {
      areaWidth,
      areaHeight,
      footprintWidth: fp.width,
      footprintHeight: fp.height,
      totalRemaining,
      totalInitial,
      activeTileCount,
      totalOreTileCount,
      inspectedTile: inspectedTileSummary,
      expectedResources,
      gridWidth,
      gridHeight,
      tiles,
    };
  }

  private cloneSavedBlueprintForUi(bp: CapytorioSavedBlueprint): CapytorioSavedBlueprint {
    let c = this.uiBlueprintCloneCache.get(bp);
    if (!c) {
      c = this.cloneSavedBlueprintDeep(bp);
      this.uiBlueprintCloneCache.set(bp, c);
    }
    return c;
  }

  /** Returns a stable array reference until library membership/order changes (React-friendly). */
  private getUiBlueprintLibraryClone(): CapytorioSavedBlueprint[] {
    const lib = this.blueprintLibrary;
    const prev = this.uiBlueprintLibrarySrcItems;
    let same = lib.length === prev.length;
    for (let i = 0; same && i < lib.length; i++) {
      if (lib[i] !== prev[i]) same = false;
    }
    if (!same) {
      this.uiBlueprintLibrarySrcItems = lib.slice();
      this.uiBlueprintLibraryClone = lib.map((bp) => this.cloneSavedBlueprintForUi(bp));
    }
    return this.uiBlueprintLibraryClone;
  }

  private getUiPresetBlueprintsClone(): CapytorioSavedBlueprint[] {
    if (!this.uiPresetBlueprintsClone) {
      this.uiPresetBlueprintsClone = this.presetBlueprints.map((bp) => this.cloneSavedBlueprintForUi(bp));
    }
    return this.uiPresetBlueprintsClone;
  }

  public getUiSnapshot(): CapytorioUiSnapshot {
    const inspected = this.inspectedKey ? this.machines.get(this.inspectedKey) ?? null : null;
    const hoveredOre = this.getResourceAt(this.hoveredGx, this.hoveredGz);
    const hoveredMachine = this.getMachineAt(this.hoveredGx, this.hoveredGz) ?? null;
    const activeTech = this.activeTechId ? TECH_BY_ID.get(this.activeTechId) : null;
    const hoveredTileInfo = this.inspectTileSnapshot(this.hoveredGx, this.hoveredGz);
    let inspectedTile: CapytorioTileInspection | null = null;
    if (this.inspectedTrainId !== null) {
      const liveTrain = this.railNetwork?.getTrainById(this.inspectedTrainId) ?? null;
      if (liveTrain) {
        const lead = liveTrain.cars[0];
        const tx = lead
          ? Math.round(lead.lx / CAPYTORIO_TILE_SIZE)
          : (this.inspectedTile?.gx ?? 0);
        const tz = lead
          ? Math.round(lead.lz / CAPYTORIO_TILE_SIZE)
          : (this.inspectedTile?.gz ?? 0);
        this.inspectedTile = { gx: tx, gz: tz };
        inspectedTile = this.inspectTileSnapshot(tx, tz, liveTrain, null);
      } else {
        this.inspectedTrainId = null;
        this.inspectedTile = null;
      }
    } else if (this.inspectedVehicleId !== null) {
      const liveVehicle = this.vehicleSystem?.getVehicleById(this.inspectedVehicleId) ?? null;
      if (liveVehicle) {
        const vx = Math.round(liveVehicle.lx / CAPYTORIO_TILE_SIZE);
        const vz = Math.round(liveVehicle.lz / CAPYTORIO_TILE_SIZE);
        this.inspectedTile = { gx: vx, gz: vz };
        inspectedTile = this.inspectTileSnapshot(vx, vz, null, liveVehicle);
      } else {
        this.inspectedVehicleId = null;
        this.inspectedTile = null;
      }
    } else if (this.inspectedTile) {
      const raw = this.inspectedRawTile;
      const rawStillMatches =
        raw !== null &&
        inspected !== null &&
        this.getMachineAt(raw.gx, raw.gz)?.id === inspected.id;
      const queryGx = rawStillMatches ? raw.gx : this.inspectedTile.gx;
      const queryGz = rawStillMatches ? raw.gz : this.inspectedTile.gz;
      inspectedTile = this.inspectTileSnapshot(queryGx, queryGz);
    } else if (inspected) {
      inspectedTile = this.inspectTileSnapshot(inspected.gx, inspected.gz);
    }

    let techFrac = 0;
    let activeTechIsTrigger = false;
    let activeTechTriggerLabel: string | undefined;
    if (activeTech) {
      if (activeTech.researchTrigger) {
        activeTechIsTrigger = true;
        const trigInfo = this.triggerTechs?.getTriggerProgress(activeTech.id, this.triggerProgress);
        const req = Math.max(1, activeTech.researchTrigger.count ?? 1);
        const cur = trigInfo ? trigInfo.current : Math.min(req, this.triggerProgress[activeTech.id] ?? 0);
        techFrac = cur / req;
        activeTechTriggerLabel =
          trigInfo?.description ??
          `${activeTech.researchTrigger.type} (${cur}/${req})`;
      } else {
        let totalReq = 0;
        let totalDeliv = 0;
        const effectiveCost = this.getEffectiveTechCost(activeTech.id);
        for (const [k, req] of Object.entries(effectiveCost) as Array<[CapytorioItemId, number]>) {
          totalReq += req;
          totalDeliv += Math.min(req, this.techDelivered[k] ?? 0);
        }
        techFrac = totalReq > 0 ? totalDeliv / totalReq : 0;
      }
    }
    let hasReadyRocketSilo = false;
    for (const m of this.machines.values()) {
      if (
        m.variantItemId === 'rocket_silo' &&
        m.siloState &&
        m.siloState.rocketPartsBuilt >= 50 &&
        m.siloState.phase === 'ready'
      ) {
        hasReadyRocketSilo = true;
        break;
      }
    }

    const unlockedRecipes: CapytorioRecipeId[] = [];
    for (let i = 0; i < CAPYTORIO_RECIPES.length; i++) {
      const r = CAPYTORIO_RECIPES[i];
      if (r.station === 'assembler' && this.isRecipeUnlocked(r.id)) {
        unlockedRecipes.push(r.id);
      }
    }

    const milestones = this.evaluateMilestones(undefined, true);
    let milestonesCompletedCount = 0;
    for (let i = 0; i < milestones.length; i++) {
      if (milestones[i].completed) milestonesCompletedCount++;
    }

    return {
      machineCount: this.machines.size,
      powerSupplyMw: this.powerSupplyMw,
      powerDemandMw: this.powerDemandMw,
      powerEfficiency: +this.powerEfficiency.toFixed(2),
      unpoweredMachineCount: this.unpoweredMachineCount,
      solarOutput01: +this.solarOutput01.toFixed(3),
      selectedTool: this.selectedTool,
      inspectPipetteMode: this.inspectPipetteMode,
      selectedDir: this.selectedDir,
      selectedTurretDir8: this.selectedTurretDir8,
      selectedFlipped: this.selectedFlipped,
      selectedRecipeId: this.selectedRecipeId,
      selectedRecipeQuality: this.selectedRecipeQuality,
      maxUnlockedQuality: this.freeBuildMode
        ? 'legendary'
        : getMaxUnlockedQuality(this.unlockedTechs),
      recentTools: this.getRecentTools(),
      harvestedTreeCount: this.harvestedTrees.size,
      inspectedMachine: inspected
        ? {
            gx: inspected.gx,
            gz: inspected.gz,
            type: inspected.type,
            variantItemId: inspected.variantItemId,
            dir: inspected.dir,
            turretDir8: inspected.turretDir8,
            flipped: inspected.flipped ? true : undefined,
            canFlip: this.canMachineFlip(inspected),
            recipeId: inspected.recipeId,
            craftProgress: +inspected.craftProgress.toFixed(2),
            fuelTimer: +inspected.fuelTimer.toFixed(1),
            beltItemCount: inspected.beltItems.length,
            inputTotal: this.countMapValues(inspected.inputBuffer),
            inputCapacity: this.getMachineInputCapacity(inspected),
            outputTotal: this.countMapValues(inspected.outputBuffer),
            outputCapacity: this.getMachineOutputCapacity(inspected),
            inputBuffer: { ...inspected.inputBuffer },
            outputBuffer: { ...inspected.outputBuffer },
            holdingItem: inspected.holdingItem,
          }
        : null,
      inspectedTile,
      hoveredTileInfo,
      hoveredTile: {
        gx: this.hoveredGx,
        gz: this.hoveredGz,
        resource: hoveredOre?.resource ?? null,
        resourceAmount: hoveredOre?.richness ?? 0,
        hasTree: this.hasTreeAt(this.hoveredGx, this.hoveredGz),
        machineType: hoveredMachine?.type ?? null,
        variantItemId: hoveredMachine?.variantItemId,
      },
      pocketItems: { ...this.pocketItems },
      landingPadStorage: { ...this.landingPadStorage },
      landingPadStoredCount: this.getLandingPadStoredCount(),
      activeTechId: this.activeTechId,
      activeTechName: activeTech ? activeTech.name : 'All Initial Techs Complete',
      activeTechProgress: +techFrac.toFixed(2),
      activeTechIsTrigger,
      activeTechTriggerLabel,
      triggerProgress: { ...this.triggerProgress },
      unlockedTechs: Array.from(this.unlockedTechs),
      unlockedRecipes,
      rocketLaunches: this.rocketLaunches,
      researchProductivityLevel: this.researchProductivityLevel,
      repeatableTechLevels: { ...this.repeatableTechLevels },
      researchQueue: [...this.researchQueue],
      hasReadyRocketSilo,
      spacePlatforms: this.spacePlatformEngine ? this.spacePlatformEngine.listPlatforms() : undefined,
      surfaceId: this.surfaceId,
      totalProduced: this.totalProduced,
      score: this.score,
      craftSpeedBonus: +this.getCraftSpeedMultiplier().toFixed(2),
      beltSpeedMultiplier: +this.getBeltSpeedTilesPerSec().toFixed(2),
      productivityBonus: +this.getProductivityBonusFraction().toFixed(2),
      milestones,
      milestonesCompletedCount,
      spilledItemCount: this.spilledItems.length,
      beltEndSpillEnabled: this.beltEndSpillEnabled,
      freeBuildMode: this.freeBuildMode,
      clipboard: {
        toolState: this.clipboardToolState,
        selectionShape: this.selectionShape,
        mode: this.clipboard?.mode ?? null,
        count: this.clipboard?.entries.length ?? 0,
        canUndoCut: this.undoCutSnapshot.length > 0,
        previewCount: this.previewSelectedKeys.size + this.previewSelectedExtraTiles.size,
        activeBlueprintId: this.clipboard?.blueprintId ?? this.activeBlueprintId,
        activeBlueprintLabel: this.clipboard?.label ?? null,
        libraryCount: this.blueprintLibrary.length,
        hasRememberedSelection:
          (this.clipboard !== null && this.clipboard.entries.length > 0) ||
          this.blueprintLibrary.length > 0,
        pasteAnchor: this.pasteAnchor ? { gx: this.pasteAnchor.gx, gz: this.pasteAnchor.gz } : null,
        deconstructFilters: { ...this.deconstructFilters },
        ...(this.clipboard?.parameters && this.clipboard.parameters.length > 0
          ? { pendingParameters: this.clipboard.parameters.map((p) => ({ ...p })) }
          : {}),
      },
      history: {
        canUndo: this.undoStack.length > 0,
        canRedo: this.redoStack.length > 0,
        undoCount: this.undoStack.length,
        redoCount: this.redoStack.length,
        nextUndoLabel:
          this.undoStack.length > 0 ? this.undoStack[this.undoStack.length - 1].label : null,
        nextRedoLabel:
          this.redoStack.length > 0 ? this.redoStack[this.redoStack.length - 1].label : null,
      },
      blueprintLibrary: this.getUiBlueprintLibraryClone(),
      presetBlueprints: this.getUiPresetBlueprintsClone(),
      altModeEnabled: this.altModeEnabled,
      entitySettingsClipboard: this.entitySettingsClipboard
        ? {
            sourceType: this.entitySettingsClipboard.sourceType,
            sourceLabel: this.entitySettingsClipboard.sourceLabel,
          }
        : null,
      mapGen: this.getMapGenConfig(),
      botNetwork: this.botNetwork.getSnapshot(this.machineStepList),
      equipmentGrid: {
        armorId: this.equipmentGrid.armorId,
        ...(this.equipmentGrid.armorQuality ? { armorQuality: this.equipmentGrid.armorQuality } : {}),
        modules: this.equipmentGrid.modules.map((m) => ({ ...m })),
        storedEnergyMj: +this.equipmentGrid.storedEnergyMj.toFixed(2),
        shieldHp: +(this.equipmentGrid.shieldHp ?? 0).toFixed(1),
      },
      equipmentEffects: { ...this.equipmentEffects },
      circuitWireCount: this.circuitNetwork.wires.length,
      fallenTreeCount: this.fallenTrees.length,
      fallenOrangeCount: this.getFallenOrangeCount(),
      sausageDogCount: this.sausageDogSystem?.getActiveDogs().length ?? 0,
      craftingQueue: this.craftingQueue.map((q) => ({
        uid: q.uid,
        kind: q.kind,
        resultId: q.resultId,
        resultName: q.resultName,
        remainingCount: q.batchesRemaining * q.resultCountPerBatch,
        batchesRemaining: q.batchesRemaining,
        progress: +q.progress.toFixed(2),
        isIntermediate: q.isIntermediate,
      })),
      railDir16: this.railDir16,
      railElevatedLayer: this.railElevatedLayer,
      railElevatedUnlocked: this.freeBuildMode || this.unlockedTechs.has('elevated_rail'),
      hasRailPlannerPreview:
        this.activeRailPlannerPreview !== null || this.activeRailPlannerAnchor !== null,
      railPreviewSegments: this.activeRailPlannerPreview?.pieces.length ?? 0,
      railPreviewRamps: this.activeRailPlannerPreview?.ramps.length ?? 0,
      railPreviewSupports: this.activeRailPlannerPreview?.supports.length ?? 0,
      railPreviewValid: this.activeRailPlannerPreview?.valid ?? true,
      railPreviewIsGhost: Boolean(this.activeRailPlannerPreview?.isGhostPlan),
      railPreviewAffordable: Boolean(
        this.activeRailPlannerPreview?.affordable ?? this.activeRailPlannerPreview?.valid ?? true
      ),
      railPreviewReason: this.activeRailPlannerPreview?.reason ?? null,
      railGhostLocked: this.railGhostLocked,
      railGhostCount: this.railNetwork ? this.railNetwork.getTotalGhostCount() : 0,
      beltPlanner: this.getBeltPlannerUiSnapshot(),
      hasEnterableVehicle: (() => {
        if (!this.vehicleSystem || this.vehicleSystem.getEmbarkedVehicle() !== null || this.getEmbarkedTrain() !== null) {
          return false;
        }
        const vs = this.vehicleSystem.getAllVehicles();
        for (let i = 0; i < vs.length; i++) {
          if (this.vehicleSystem.canBoard(vs[i].id, this.heroLx, this.heroLz)) return true;
        }
        return false;
      })(),
      hasEnterableTrain: (() => {
        if (!this.railNetwork || this.vehicleSystem?.getEmbarkedVehicle() !== null || this.getEmbarkedTrain() !== null) {
          return false;
        }
        return this.railNetwork.findNearestBoardableTrain(this.heroLx, this.heroLz, 12.0) !== null;
      })(),
      peacefulSausageDogs: this.sausageDogSystem
        ? this.sausageDogSystem.isPeacefulMode()
        : Boolean(this.mapGenConfig.peacefulSausageDogs),
      railNetwork: this.railNetwork ? this.railNetwork.getSnapshot() : null,
      vehicleSystem: this.vehicleSystem ? this.vehicleSystem.getSnapshot() : null,
      sausageDogs: this.sausageDogSystem ? this.sausageDogSystem.getSnapshot() : null,
      embarkedVehicle: this.vehicleSystem ? this.vehicleSystem.getEmbarkedVehicle() : null,
      embarkedTrain: this.getEmbarkedTrain(),
      embarkedTrainFuelPct: this.getEmbarkedTrainFuelPct(),
      embarkedTrainCanCouple: (() => {
        const tr = this.getEmbarkedTrain();
        if (!tr || !this.railNetwork) return false;
        return this.railNetwork.findManualCouplingCandidate(tr.id, 26.0) !== null;
      })(),
      embarkedTrainCanDecouple: (() => {
        const tr = this.getEmbarkedTrain();
        return Boolean(tr && tr.cars.length >= 2);
      })(),
      embarkedTrainSteerBias: this.getEmbarkedTrain()?.manualSteerBias ?? 0,
      embarkedTrainHasUpcomingJunction: (() => {
        const tr = this.getEmbarkedTrain();
        if (!tr || !this.railNetwork) return false;
        return this.railNetwork.getUpcomingManualJunction(tr.id) !== null;
      })(),
      nearestBoopDog:
        this.sausageDogSystem &&
        !this.vehicleSystem?.getEmbarkedVehicle() &&
        !this.getEmbarkedTrain()
          ? this.sausageDogSystem.getNearestDogForBoop(this.heroLx, this.heroLz, 3.8, undefined, false)
          : null,
      heroWeaponLoadout: {
        activeSlotIndex: this.heroWeaponLoadout.activeSlotIndex,
        slots: [
          { ...this.heroWeaponLoadout.slots[0] },
          { ...this.heroWeaponLoadout.slots[1] },
          { ...this.heroWeaponLoadout.slots[2] },
        ],
      },
      heroActiveWeaponAmmoCount: this.getHeroActiveWeaponAmmoCount(),
      activeEscortDroneCount: this.sausageDogSystem?.getCombatPool?.().getActiveDroneCount() ?? 0,
      activeCombatCloudCount: this.sausageDogSystem?.getCombatPool?.().getActiveCloudCount() ?? 0,
      allTrainStops: this.railNetwork
        ? this.railNetwork.getAllTrainStops().map((st) => ({
            id: st.id,
            name: st.name,
            trainLimit: st.trainLimit,
            priority: st.priority ?? 50,
            gx: st.gx,
            gz: st.gz,
            enabled: st.enabled !== false,
          }))
        : [],
      allTrainGroups: this.railNetwork ? this.railNetwork.getAllTrainGroupNames() : [],
      railMapSegments: this.railNetwork
        ? this.railNetwork.getAllSegments().slice(0, 600).map((seg) => ({
            id: seg.id,
            gx: seg.gx,
            gz: seg.gz,
            dir16: seg.dir16,
            elevated: seg.elevated,
          }))
        : [],
      goHerePickTrainId: this.goHerePickTrainId,
    };
  }

  public getEmbarkedTrain(): CapytorioTrainState | null {
    if (this.embarkedTrainId === null || !this.railNetwork) return null;
    const train = this.railNetwork.getTrainById(this.embarkedTrainId);
    if (!train || train.cars.length === 0) {
      this.embarkedTrainId = null;
      return null;
    }
    let hasLoco = false;
    for (let i = 0; i < train.cars.length; i++) {
      if (train.cars[i].kind === 'locomotive') {
        hasLoco = true;
        break;
      }
    }
    if (!hasLoco) {
      this.embarkedTrainId = null;
      return null;
    }
    return train;
  }

  public getEmbarkedTrainFuelPct(): number {
    const train = this.getEmbarkedTrain();
    if (!train) return 0;
    let locoCount = 0;
    let totalRatio = 0;
    for (let i = 0; i < train.cars.length; i++) {
      const car = train.cars[i];
      if (car.kind !== 'locomotive') continue;
      locoCount++;
      let storedItems = 0;
      if (car.fuelInventory) {
        for (const k in car.fuelInventory) {
          storedItems += car.fuelInventory[k as CapytorioItemId] ?? 0;
        }
      }
      const hasBurning = (car.fuelEnergyRemainingMj ?? 0) > 0 ? 1 : 0;
      const ratio = Math.min(1, (storedItems + hasBurning) / 50);
      totalRatio += ratio;
    }
    if (locoCount === 0) return 0;
    return Math.round((totalRatio / locoCount) * 100);
  }

  public refuelTrainFromPocket(
    trainId: number,
    maxItems = 10
  ): { inserted: number; itemId: CapytorioItemId | null } {
    const rn = this.railNetwork;
    if (!rn) return { inserted: 0, itemId: null };
    const train = rn.getTrainById(trainId);
    if (!train) return { inserted: 0, itemId: null };
    const fuelOrder: readonly CapytorioItemId[] = [
      'coal',
      'solid_fuel',
      'rocket_fuel',
      'nuclear_fuel',
      'wood',
    ];
    for (let f = 0; f < fuelOrder.length; f++) {
      const fuelId = fuelOrder[f];
      const available = this.freeBuildMode ? maxItems : this.getPocketItemCount(fuelId);
      if (available <= 0) continue;
      let totalInserted = 0;
      let remaining = Math.min(available, maxItems);
      for (let i = 0; i < train.cars.length && remaining > 0; i++) {
        const car = train.cars[i];
        if (car.kind !== 'locomotive') continue;
        const added = rn.insertFuelIntoLocomotive(train.id, car.id, fuelId, remaining);
        if (added > 0) {
          totalInserted += added;
          remaining -= added;
        }
      }
      if (totalInserted > 0) {
        if (!this.freeBuildMode) {
          this.consumePocketItem(fuelId, totalInserted);
        }
        return { inserted: totalInserted, itemId: fuelId };
      }
    }
    return { inserted: 0, itemId: null };
  }

  public isRailToolSelected(): boolean {
    return this.selectedTool === 'rail';
  }

  public isElevatedRailsUnlocked(): boolean {
    return this.freeBuildMode || this.unlockedTechs.has('elevated_rail');
  }

  public clearSmartRailPreview(): void {
    this.activeRailPlannerPreview = null;
    this.activeRailPlannerAnchor = null;
    this.railGhostLocked = false;
    this.railGhostLockedTarget = null;
  }

  public evaluateRailPreviewAffordability(
    preview: CapytorioRailPlannerPreview,
    forceGhost: boolean = false
  ): CapytorioRailPlannerPreview {
    let requiredRails = 0;
    for (let i = 0; i < preview.pieces.length; i++) {
      const p = preview.pieces[i];
      if (
        !this.railNetwork ||
        !this.railNetwork.hasEquivalentSegment(p.gx, p.gz, p.dir16, p.elevated, p.curveEndDir16)
      ) {
        requiredRails +=
          p.railCost ?? (this.railNetwork ? this.railNetwork.getRailItemCostForKind(p.kind) : 1);
      }
    }
    const requiredRamps = preview.ramps.length;
    const requiredSupports = preview.supports.length;

    const missingItems: Partial<Record<CapytorioItemId, number>> = {};
    const missingParts: string[] = [];
    if (!this.freeBuildMode) {
      const checkItem = (itemId: CapytorioItemId, required: number, label: string) => {
        if (required <= 0) return;
        const have = this.getPocketItemCount(itemId);
        if (required > have) {
          const diff = required - have;
          missingItems[itemId] = diff;
          missingParts.push(`${diff} ${label}`);
        }
      };
      checkItem('rail', requiredRails, 'Rail');
      checkItem('rail_ramp', requiredRamps, 'Ramp');
      checkItem('rail_support', requiredSupports, 'Pier');
    }

    const affordable = missingParts.length === 0;
    preview.requiredRails = requiredRails;
    preview.requiredRamps = requiredRamps;
    preview.requiredSupports = requiredSupports;
    preview.missingItems = missingItems;
    preview.affordable = affordable;
    preview.missingSummary =
      missingParts.length > 0 ? `Missing ${missingParts.join(', ')}` : undefined;
    preview.isGhostPlan = Boolean(forceGhost || !affordable);
    return preview;
  }

  public buildRailGhosts(): {
    builtRails: number;
    builtRamps: number;
    builtSupports: number;
    remaining: number;
  } {
    if (!this.railNetwork) {
      return { builtRails: 0, builtRamps: 0, builtSupports: 0, remaining: 0 };
    }
    const res = this.railNetwork.materializeRailGhosts({
      freeBuild: this.freeBuildMode,
      rails: this.getPocketItemCount('rail'),
      ramps: this.getPocketItemCount('rail_ramp'),
      supports: this.getPocketItemCount('rail_support'),
    });
    if (!this.freeBuildMode) {
      const consumedRails = res.consumedRailItems ?? res.builtRails;
      if (consumedRails > 0) this.consumePocketItem('rail', consumedRails);
      if (res.builtRamps > 0) this.consumePocketItem('rail_ramp', res.builtRamps);
      if (res.builtSupports > 0) this.consumePocketItem('rail_support', res.builtSupports);
    }
    if (res.builtRails > 0 || res.builtRamps > 0 || res.builtSupports > 0) {
      this.topologyRevision++;
    }
    return {
      builtRails: res.builtRails,
      builtRamps: res.builtRamps,
      builtSupports: res.builtSupports,
      remaining: this.railNetwork.getTotalGhostCount(),
    };
  }

  public clearAllRailGhosts(): number {
    if (!this.railNetwork) return 0;
    const cleared = this.railNetwork.clearAllRailGhosts();
    if (cleared > 0) {
      this.topologyRevision++;
    }
    return cleared;
  }

  public serializeSurface(surfaceId?: CapytorioSurfaceId): CapytorioSurfaceSnapshot {
    this.ensureFluidNetworkSynced();
    this.fluidNetwork.syncFluidBoxesToMachines();
    return serializeCapytorioSurfaceSnapshot(this.serializerHost, surfaceId);
  }

  public serializeSharedPlayer(): CapytorioSharedPlayerState {
    return serializeCapytorioSharedPlayerState(this.serializerHost);
  }

  // ===========================================================================
  // Intelligent Belt Planner, Network Inspector & Area Cleanup / Auto-Repair
  // ===========================================================================

  private getBeltPlannerEngineView(): import('../belt/CapytorioBeltPlannerContracts').BeltPlannerEngineView {
    let view = this.beltPlannerEngineViewCache;
    if (!view) {
      const self = this;
      view = {
        get machines() {
          return self.machines;
        },
        get freeBuildMode() {
          return self.freeBuildMode;
        },
        get topologyRevision() {
          return self.topologyRevision;
        },
        getMachineAt: (gx, gz) => self.getMachineAt(gx, gz),
        getMachineFootprint: (m) => self.getMachineFootprint(m as CapytorioMachine),
        canFootprintFit: (gx, gz, w, h, ignoreIds, allowReplaceBelts, allowReplacePipes) => {
          const occ = self.getMachineAt(gx, gz);
          const ignoreM = occ && ignoreIds?.has(occ.id) ? occ : undefined;
          return self.canFootprintFit(
            gx,
            gz,
            w,
            h,
            ignoreM,
            false,
            Boolean(allowReplaceBelts),
            Boolean(allowReplacePipes)
          );
        },
        getTunnelRole: (m) => self.getTunnelRole(m as CapytorioMachine),
        getTunnelPartner: (m) => self.getTunnelPartner(m as CapytorioMachine),
        getPocketItemCount: (id) => self.getPocketItemCount(id),
        getResourceAt: (gx, gz) => self.getResourceAt(gx, gz),
        isTileWater: (gx, gz) => self.isTileWater(gx, gz),
      };
      this.beltPlannerEngineViewCache = view;
    }
    return view;
  }

  private invalidateBeltNetworkCache(): void {
    this.cachedBeltNetworkSig = '';
  }

  private computeInspectedBeltHighlightSignature(m: CapytorioMachine): string {
    let itemSig = '';
    for (let i = 0; i < m.beltItems.length && i < 4; i++) {
      itemSig += m.beltItems[i].item + ',';
    }
    return `${m.id}|${this.topologyRevision}|${this.beltNetworkScope}|${this.beltNetworkFilterItemId ?? ''}|${itemSig}|${m.splitterFilterItem ?? ''}`;
  }

  /**
   * Returns the active Belt Network highlight state for the currently inspected belt,
   * underground belt, or splitter (cached per topology/item signature for zero per-frame work).
   */
  public getActiveBeltNetworkHighlight(): BeltNetworkHighlightState {
    const inspected = this.inspectedKey ? this.machines.get(this.inspectedKey) : undefined;
    if (!inspected || !isBeltNetworkTransportMachine(inspected)) {
      if (this.cachedBeltNetworkHighlight.active) {
        this.cachedBeltNetworkHighlight = createEmptyBeltNetworkHighlight();
        this.cachedBeltNetworkSig = '';
      }
      return this.cachedBeltNetworkHighlight;
    }

    const sig = this.computeInspectedBeltHighlightSignature(inspected);
    if (sig === this.cachedBeltNetworkSig && this.cachedBeltNetworkHighlight.active) {
      return this.cachedBeltNetworkHighlight;
    }

    const view = this.getBeltPlannerEngineView();
    const next = analyzeBeltNetwork(
      view,
      inspected,
      this.beltNetworkScope,
      this.beltNetworkFilterItemId
    );
    // Keep filter synced if selected filter item is no longer present on the inspected belt
    if (this.beltNetworkFilterItemId && next.filterItemId !== this.beltNetworkFilterItemId) {
      this.beltNetworkFilterItemId = next.filterItemId;
    }
    this.cachedBeltNetworkHighlight = next;
    this.cachedBeltNetworkSig = sig;
    return next;
  }

  private buildBeltNetworkInspectorSummaryForMachine(
    machine: CapytorioMachine
  ): BeltNetworkInspectorSummary {
    const isCurrentlyInspected =
      this.inspectedKey !== null && this.machines.get(this.inspectedKey)?.id === machine.id;
    const state = isCurrentlyInspected
      ? this.getActiveBeltNetworkHighlight()
      : analyzeBeltNetwork(
          this.getBeltPlannerEngineView(),
          machine,
          this.beltNetworkScope,
          this.beltNetworkFilterItemId
        );
    return {
      ...state.counts,
      scope: state.scope,
      detectedItems: state.detectedItems,
      filterItemId: state.filterItemId,
      hasSuggestedOptimization:
        state.counts.brokenCount > 0 || state.beltMachineIds.length >= 4,
    };
  }

  public setBeltPlannerMode(mode: BeltPlannerMode): void {
    this.beltPlannerMode = mode;
    if (mode === 'off') {
      this.beltPlannerStartSnap = null;
      this.beltPlannerEndSnap = null;
      this.activeBeltRoutePreview = null;
      this.activeBeltCleanupPreview = null;
      return;
    }
    if (mode === 'route') {
      this.activeBeltCleanupPreview = null;
      if (this.activeBeltRoutePreview?.kind === 'optimize') {
        this.activeBeltRoutePreview = null;
      }
    } else if (mode === 'optimize') {
      this.activeBeltCleanupPreview = null;
      this.beltPlannerStartSnap = null;
      this.beltPlannerEndSnap = null;
      this.suggestOptimalBeltsForInspected();
    } else if (mode === 'cleanup') {
      this.beltPlannerStartSnap = null;
      this.beltPlannerEndSnap = null;
      this.activeBeltRoutePreview = null;
    }
  }

  public clearBeltPlannerPreviews(): void {
    this.beltPlannerStartSnap = null;
    this.beltPlannerEndSnap = null;
    this.activeBeltRoutePreview = null;
    this.activeBeltCleanupPreview = null;
  }

  public setBeltNetworkScope(scope: BeltNetworkScope): BeltNetworkHighlightState {
    this.beltNetworkScope = scope;
    this.invalidateBeltNetworkCache();
    return this.getActiveBeltNetworkHighlight();
  }

  public setBeltNetworkFilterItem(itemId: CapytorioItemId | null): BeltNetworkHighlightState {
    this.beltNetworkFilterItemId = itemId;
    this.invalidateBeltNetworkCache();
    return this.getActiveBeltNetworkHighlight();
  }

  public setBeltPlannerOptions(patch: {
    tierMode?: BeltPlannerTierMode;
    replaceExisting?: boolean;
    ghostMode?: boolean;
    elbowBias?: BeltPlannerElbowBias;
    fixBroken?: boolean;
    removeUnused?: boolean;
    keepBeltsWithItems?: boolean;
  }): void {
    let routeChanged = false;
    let cleanupChanged = false;

    if (patch.tierMode !== undefined && patch.tierMode !== this.beltPlannerTierMode) {
      this.beltPlannerTierMode = patch.tierMode;
      routeChanged = true;
    }
    if (
      patch.replaceExisting !== undefined &&
      patch.replaceExisting !== this.beltPlannerReplaceExisting
    ) {
      this.beltPlannerReplaceExisting = patch.replaceExisting;
      routeChanged = true;
    }
    if (patch.ghostMode !== undefined && patch.ghostMode !== this.beltPlannerGhostMode) {
      this.beltPlannerGhostMode = patch.ghostMode;
      routeChanged = true;
    }
    if (patch.elbowBias !== undefined && patch.elbowBias !== this.beltPlannerElbowBias) {
      this.beltPlannerElbowBias = patch.elbowBias;
      routeChanged = true;
    }
    if (patch.fixBroken !== undefined && patch.fixBroken !== this.beltCleanupFixBroken) {
      this.beltCleanupFixBroken = patch.fixBroken;
      cleanupChanged = true;
    }
    if (patch.removeUnused !== undefined && patch.removeUnused !== this.beltCleanupRemoveUnused) {
      this.beltCleanupRemoveUnused = patch.removeUnused;
      cleanupChanged = true;
    }
    if (
      patch.keepBeltsWithItems !== undefined &&
      patch.keepBeltsWithItems !== this.beltCleanupKeepBeltsWithItems
    ) {
      this.beltCleanupKeepBeltsWithItems = patch.keepBeltsWithItems;
      cleanupChanged = true;
    }

    if (routeChanged) {
      if (this.activeBeltRoutePreview?.kind === 'optimize') {
        this.suggestOptimalBeltsForInspected();
      } else if (this.beltPlannerStartSnap && this.beltPlannerEndSnap) {
        this.activeBeltRoutePreview = planBeltRoute(
          this.getBeltPlannerEngineView(),
          this.beltPlannerStartSnap,
          this.beltPlannerEndSnap,
          {
            tierMode: this.beltPlannerTierMode,
            replaceExisting: this.beltPlannerReplaceExisting,
            forceGhost: this.beltPlannerGhostMode,
            elbowBias: this.beltPlannerElbowBias,
            locked: Boolean(this.activeBeltRoutePreview?.locked),
          }
        );
      }
    }

    if (cleanupChanged && this.activeBeltCleanupPreview) {
      this.activeBeltCleanupPreview = {
        ...this.activeBeltCleanupPreview,
        fixBroken: this.beltCleanupFixBroken,
        removeUnused: this.beltCleanupRemoveUnused,
        keepBeltsWithItems: this.beltCleanupKeepBeltsWithItems,
        summary: recomputeBeltCleanupSummary(
          this.activeBeltCleanupPreview.findings,
          this.beltCleanupFixBroken,
          this.beltCleanupRemoveUnused,
          this.beltCleanupKeepBeltsWithItems
        ),
      };
    }
  }

  public setBeltPlannerStartAt(gx: number, gz: number): BeltEndpointSnap {
    const snap = resolveBeltEndpointSnap(
      this.getBeltPlannerEngineView(),
      gx,
      gz,
      'start',
      this.beltPlannerEndSnap
    );
    this.beltPlannerStartSnap = snap;
    this.beltPlannerEndSnap = null;
    this.activeBeltRoutePreview = null;
    return snap;
  }

  public previewBeltPlannerEndAt(
    gx: number,
    gz: number,
    forceGhost?: boolean
  ): BeltRoutePreview | null {
    if (!this.beltPlannerStartSnap) return null;
    if (this.activeBeltRoutePreview?.locked) return this.activeBeltRoutePreview;
    const view = this.getBeltPlannerEngineView();
    // Re-resolve start snap if anchored on a machine so perimeter tile faces the hovered target
    const startSnap =
      this.beltPlannerStartSnap.sourceKind === 'machine' &&
      this.beltPlannerStartSnap.sourceMachineId !== undefined
        ? this.resolveMachineSnapById(this.beltPlannerStartSnap.sourceMachineId, 'start', { gx, gz }) ??
          this.beltPlannerStartSnap
        : this.beltPlannerStartSnap;
    const endSnap = resolveBeltEndpointSnap(view, gx, gz, 'end', startSnap);
    this.beltPlannerEndSnap = endSnap;
    const preview = planBeltRoute(view, startSnap, endSnap, {
      tierMode: this.beltPlannerTierMode,
      replaceExisting: this.beltPlannerReplaceExisting,
      forceGhost: Boolean(forceGhost ?? this.beltPlannerGhostMode),
      elbowBias: this.beltPlannerElbowBias,
      locked: false,
    });
    this.activeBeltRoutePreview = preview;
    return preview;
  }

  public lockBeltPlannerEndAt(
    gx: number,
    gz: number,
    forceGhost?: boolean
  ): BeltRoutePreview | null {
    if (!this.beltPlannerStartSnap) return null;
    const view = this.getBeltPlannerEngineView();
    const startSnap =
      this.beltPlannerStartSnap.sourceKind === 'machine' &&
      this.beltPlannerStartSnap.sourceMachineId !== undefined
        ? this.resolveMachineSnapById(this.beltPlannerStartSnap.sourceMachineId, 'start', { gx, gz }) ??
          this.beltPlannerStartSnap
        : this.beltPlannerStartSnap;
    this.beltPlannerStartSnap = startSnap;
    const endSnap = resolveBeltEndpointSnap(view, gx, gz, 'end', startSnap);
    this.beltPlannerEndSnap = endSnap;
    const preview = planBeltRoute(view, startSnap, endSnap, {
      tierMode: this.beltPlannerTierMode,
      replaceExisting: this.beltPlannerReplaceExisting,
      forceGhost: Boolean(forceGhost ?? this.beltPlannerGhostMode),
      elbowBias: this.beltPlannerElbowBias,
      locked: true,
    });
    this.activeBeltRoutePreview = preview;
    return preview;
  }

  private resolveMachineSnapById(
    machineId: number,
    role: 'start' | 'end',
    counterpart: { gx: number; gz: number }
  ): BeltEndpointSnap | null {
    for (const m of this.machines.values()) {
      if (m.id === machineId) {
        return resolveBeltEndpointSnap(
          this.getBeltPlannerEngineView(),
          m.gx,
          m.gz,
          role,
          counterpart
        );
      }
    }
    return null;
  }

  public cycleBeltPlannerElbowBias(): BeltPlannerElbowBias {
    const next: BeltPlannerElbowBias =
      this.beltPlannerElbowBias === 'auto'
        ? 'x'
        : this.beltPlannerElbowBias === 'x'
          ? 'z'
          : 'auto';
    this.setBeltPlannerOptions({ elbowBias: next });
    return next;
  }

  public swapBeltPlannerEndpoints(): BeltRoutePreview | null {
    if (!this.beltPlannerStartSnap || !this.beltPlannerEndSnap) return null;
    const prevStart = this.beltPlannerStartSnap;
    const prevEnd = this.beltPlannerEndSnap;
    this.beltPlannerStartSnap = { ...prevEnd, dir: null };
    this.beltPlannerEndSnap = { ...prevStart, dir: null };
    const preview = planBeltRoute(
      this.getBeltPlannerEngineView(),
      this.beltPlannerStartSnap,
      this.beltPlannerEndSnap,
      {
        tierMode: this.beltPlannerTierMode,
        replaceExisting: this.beltPlannerReplaceExisting,
        forceGhost: this.beltPlannerGhostMode,
        elbowBias: this.beltPlannerElbowBias,
        locked: true,
      }
    );
    this.activeBeltRoutePreview = preview;
    return preview;
  }

  public suggestOptimalBeltsForInspected(): BeltRoutePreview | null {
    const highlight = this.getActiveBeltNetworkHighlight();
    if (!highlight.active) {
      this.activeBeltRoutePreview = null;
      return null;
    }
    const suggestion = suggestOptimalBeltNetworkGhosts(
      this.getBeltPlannerEngineView(),
      highlight,
      {
        tierMode: this.beltPlannerTierMode,
        forceGhost: this.beltPlannerGhostMode,
      }
    );
    this.activeBeltRoutePreview = suggestion;
    if (suggestion) {
      this.beltPlannerStartSnap = suggestion.startSnap;
      this.beltPlannerEndSnap = suggestion.endSnap;
    }
    return suggestion;
  }

  public startRerouteFromInspectedBelt(): BeltEndpointSnap | null {
    const inspected = this.inspectedKey ? this.machines.get(this.inspectedKey) : undefined;
    if (!inspected || !isBeltNetworkTransportMachine(inspected)) return null;
    this.beltPlannerMode = 'route';
    this.activeBeltCleanupPreview = null;
    return this.setBeltPlannerStartAt(inspected.gx, inspected.gz);
  }

  public analyzeBeltCleanupInBox(
    gxA: number,
    gzA: number,
    gxB: number,
    gzB: number
  ): BeltCleanupPreview {
    const area: BeltCleanupSelectionArea = {
      kind: 'box',
      minGx: Math.min(Math.round(gxA), Math.round(gxB)),
      maxGx: Math.max(Math.round(gxA), Math.round(gxB)),
      minGz: Math.min(Math.round(gzA), Math.round(gzB)),
      maxGz: Math.max(Math.round(gzA), Math.round(gzB)),
    };
    const preview = analyzeBeltCleanupArea(this.getBeltPlannerEngineView(), area, {
      fixBroken: this.beltCleanupFixBroken,
      removeUnused: this.beltCleanupRemoveUnused,
      keepBeltsWithItems: this.beltCleanupKeepBeltsWithItems,
    });
    this.activeBeltCleanupPreview = preview;
    return preview;
  }

  public analyzeBeltCleanupInPolygon(
    points: Array<{ gx: number; gz: number }>
  ): BeltCleanupPreview {
    const area: BeltCleanupSelectionArea = {
      kind: 'polygon',
      points: points.map((p) => ({ gx: p.gx, gz: p.gz })),
    };
    const preview = analyzeBeltCleanupArea(this.getBeltPlannerEngineView(), area, {
      fixBroken: this.beltCleanupFixBroken,
      removeUnused: this.beltCleanupRemoveUnused,
      keepBeltsWithItems: this.beltCleanupKeepBeltsWithItems,
    });
    this.activeBeltCleanupPreview = preview;
    return preview;
  }

  private setMachineDirectionInPlaceForBeltRepair(
    m: CapytorioMachine,
    targetDir: CapytorioDirection
  ): boolean {
    if (m.dir === targetDir) return false;
    const beforeSnap = this.snapshotMachineForUndo(m);
    this.unregisterMachineOccupancy(m);
    m.dir = targetDir;
    if (m.beltItems.length > 0) {
      this.clearTransientBeltItemGlide(m);
    }
    this.registerMachineOccupancy(m);
    this.topologyRevision++;
    const resolved = resolveCapytorioPlaceableSpec(m.variantItemId ?? m.type);
    this.recordHistoryDelta(
      `Repair ${resolved?.shortName ?? CAPYTORIO_MACHINE_SPECS[m.type].shortName}`,
      m.gx,
      m.gz,
      beforeSnap,
      this.snapshotMachineForUndo(m)
    );
    return true;
  }

  /**
   * Atomically commits the active Belt Planner route or suggested optimal replacement:
   * - Rescues all belt items + 100% refunds demolished belts into pocket (via `demolishAt`)
   * - Builds every planned belt/underground tile using pocket + refunded stock
   * - Falls back to visible `botNetwork.pendingGhosts` when short on stock or in Ghost Mode
   * - Wrapped in a single `Ctrl+Z` Undo batch.
   */
  public commitBeltPlannerPreview(forceGhostOverride?: boolean): {
    ok: boolean;
    placedCount: number;
    ghostCount: number;
    removedCount: number;
    rescuedItemCount: number;
    reason?: string;
  } {
    const preview = this.activeBeltRoutePreview;
    if (!preview || !preview.valid || preview.pieces.length === 0) {
      return {
        ok: false,
        placedCount: 0,
        ghostCount: 0,
        removedCount: 0,
        rescuedItemCount: 0,
        reason: preview?.reason ?? 'No valid belt route preview to apply',
      };
    }

    const forceGhost = Boolean(forceGhostOverride || preview.forceGhost || this.beltPlannerGhostMode);
    let removedCount = 0;
    let rescuedItemCount = 0;
    let placedCount = 0;
    let ghostCount = 0;

    // Resolve machines scheduled for replacement before demolishing
    const toRemove: CapytorioMachine[] = [];
    if (preview.removeMachineIds.length > 0) {
      const idSet = new Set<number>(preview.removeMachineIds);
      for (const m of this.machines.values()) {
        if (idSet.has(m.id)) {
          toRemove.push(m);
        }
      }
    }

    const batchLabel =
      preview.kind === 'optimize' ? 'Optimize Belt Network' : 'Build Planned Belt Route';
    this.beginHistoryBatch(batchLabel);

    // 1. Demolish superseded belts/tunnels (100% refunds building + rescues all beltItems to pocket)
    if (!forceGhost) {
      for (let i = 0; i < toRemove.length; i++) {
        const rm = toRemove[i];
        for (let b = 0; b < rm.beltItems.length; b++) {
          rescuedItemCount += rm.beltItems[b].stackCount ?? 1;
        }
        if (this.demolishAt(rm.gx, rm.gz)) {
          removedCount++;
        }
      }
    }

    // 2. Place planned pieces (or queue visible construction ghosts if Ghost Mode / short on stock)
    for (let i = 0; i < preview.pieces.length; i++) {
      const piece = preview.pieces[i];
      const occ = this.getMachineAt(piece.gx, piece.gz);

      if (occ) {
        const curTool = (occ.variantItemId ??
          (occ.type === 'tunnel' ? 'underground_belt' : 'transport_belt')) as CapytorioItemId;
        if (curTool === piece.toolId && occ.dir === piece.dir) {
          continue;
        }
        if (forceGhost) {
          // In pure ghost mode, mark existing differing belt for deconstruction + queue replacement ghost
          if (occ.type === 'belt' || occ.type === 'tunnel') {
            occ.markedForDeconstruction = true;
            this.botNetwork.addConstructionGhost({
              gx: piece.gx,
              gz: piece.gz,
              toolId: piece.toolId,
              dir: piece.dir,
            });
            ghostCount++;
          }
          continue;
        }
        if (occ.type === 'belt' || occ.type === 'tunnel') {
          if (curTool === piece.toolId) {
            if (this.setMachineDirectionInPlaceForBeltRepair(occ, piece.dir)) {
              placedCount++;
            }
            continue;
          }
          for (let b = 0; b < occ.beltItems.length; b++) {
            rescuedItemCount += occ.beltItems[b].stackCount ?? 1;
          }
          if (this.demolishAt(occ.gx, occ.gz)) {
            removedCount++;
          }
        }
      }

      if (forceGhost) {
        this.botNetwork.addConstructionGhost({
          gx: piece.gx,
          gz: piece.gz,
          toolId: piece.toolId,
          dir: piece.dir,
        });
        ghostCount++;
        continue;
      }

      const hasStock = this.freeBuildMode || this.getPocketItemCount(piece.toolId) >= 1;
      if (hasStock) {
        const res = this.placeMachine(piece.toolId, piece.gx, piece.gz, piece.dir);
        if (res.ok) {
          placedCount++;
        } else {
          this.botNetwork.addConstructionGhost({
            gx: piece.gx,
            gz: piece.gz,
            toolId: piece.toolId,
            dir: piece.dir,
          });
          ghostCount++;
        }
      } else {
        this.botNetwork.addConstructionGhost({
          gx: piece.gx,
          gz: piece.gz,
          toolId: piece.toolId,
          dir: piece.dir,
        });
        ghostCount++;
      }
    }

    this.commitHistoryBatch(batchLabel);
    this.invalidateBeltNetworkCache();
    this.activeBeltRoutePreview = null;
    this.beltPlannerStartSnap = null;
    this.beltPlannerEndSnap = null;

    return {
      ok: placedCount > 0 || ghostCount > 0 || removedCount > 0,
      placedCount,
      ghostCount,
      removedCount,
      rescuedItemCount,
    };
  }

  /**
   * Atomically commits the active Area Belt Cleanup & Auto-Repair preview in a single Undo batch:
   * - Rotates misoriented / wrong-turn / reversed / unpaired-tunnel belts in-place (preserving items)
   * - Demolishes unused disconnected belts with 100% refund + item rescue (respecting `keepBeltsWithItems`)
   */
  public commitBeltCleanupPreview(): {
    ok: boolean;
    fixedCount: number;
    removedCount: number;
    rescuedItemCount: number;
    reason?: string;
  } {
    const preview = this.activeBeltCleanupPreview;
    if (!preview || !preview.active) {
      return {
        ok: false,
        fixedCount: 0,
        removedCount: 0,
        rescuedItemCount: 0,
        reason: 'No belt cleanup preview active',
      };
    }

    const actionable = preview.findings.filter((f) => isCleanupFindingActionable(f, preview));
    if (actionable.length === 0) {
      this.activeBeltCleanupPreview = null;
      return {
        ok: false,
        fixedCount: 0,
        removedCount: 0,
        rescuedItemCount: 0,
        reason: 'No actionable belt fixes or removals selected',
      };
    }

    const byId = new Map<number, CapytorioMachine>();
    for (const m of this.machines.values()) {
      byId.set(m.id, m);
    }

    let fixedCount = 0;
    let removedCount = 0;
    let rescuedItemCount = 0;

    this.beginHistoryBatch('Belt Cleanup & Auto-Repair');

    for (let i = 0; i < actionable.length; i++) {
      const f = actionable[i];
      const m = byId.get(f.machineId);
      if (!m) continue;
      if (f.kind === 'unused_disconnected') {
        for (let b = 0; b < m.beltItems.length; b++) {
          rescuedItemCount += m.beltItems[b].stackCount ?? 1;
        }
        if (this.demolishAt(m.gx, m.gz)) {
          removedCount++;
        }
      } else if (f.suggestedDir !== undefined) {
        if (this.setMachineDirectionInPlaceForBeltRepair(m, f.suggestedDir)) {
          fixedCount++;
        }
      }
    }

    this.commitHistoryBatch('Belt Cleanup & Auto-Repair');
    this.invalidateBeltNetworkCache();
    this.activeBeltCleanupPreview = null;

    return {
      ok: fixedCount > 0 || removedCount > 0,
      fixedCount,
      removedCount,
      rescuedItemCount,
    };
  }

  /**
   * Allows a player to directly click a pending belt/tunnel construction ghost to build it
   * immediately from pocket inventory (or Free Build Mode).
   */
  public materializeBeltGhostAt(gx: number, gz: number): boolean {
    const ghosts = this.botNetwork.pendingGhosts;
    for (let i = 0; i < ghosts.length; i++) {
      const g = ghosts[i];
      if (g.gx !== gx || g.gz !== gz) continue;
      const spec = resolveCapytorioPlaceableSpec(g.toolId);
      if (!spec || (spec.baseType !== 'belt' && spec.baseType !== 'tunnel' && spec.baseType !== 'splitter')) {
        continue;
      }
      if (!this.freeBuildMode && this.getPocketItemCount(g.toolId) < 1) {
        return false;
      }
      const occ = this.getMachineAt(gx, gz);
      if (occ && occ.markedForDeconstruction && (occ.type === 'belt' || occ.type === 'tunnel')) {
        this.demolishAt(gx, gz);
      }
      const res = this.placeMachine(g.toolId, g.gx, g.gz, g.dir);
      if (res.ok) {
        ghosts.splice(i, 1);
        this.invalidateBeltNetworkCache();
        return true;
      }
      return false;
    }
    return false;
  }

  public getBeltPlannerUiSnapshot(): BeltPlannerUiSnapshot {
    const rp = this.activeBeltRoutePreview;
    const cp = this.activeBeltCleanupPreview;
    let routeTunnelCount = 0;
    if (rp) {
      for (let i = 0; i < rp.pieces.length; i++) {
        if (rp.pieces[i].isTunnel) routeTunnelCount++;
      }
    }
    return {
      mode: this.beltPlannerMode,
      tierMode: this.beltPlannerTierMode,
      replaceExisting: this.beltPlannerReplaceExisting,
      ghostMode: this.beltPlannerGhostMode,
      elbowBias: this.beltPlannerElbowBias,
      networkScope: this.beltNetworkScope,
      networkFilterItemId: this.beltNetworkFilterItemId,
      hasStartSnap: this.beltPlannerStartSnap !== null,
      startLabel: this.beltPlannerStartSnap?.label ?? null,
      endLabel: this.beltPlannerEndSnap?.label ?? null,
      hasRoutePreview: rp !== null,
      routePreviewKind: rp?.kind ?? null,
      routePreviewValid: rp?.valid ?? true,
      routePreviewLocked: Boolean(rp?.locked),
      routePreviewReason: rp?.reason ?? null,
      routePreviewIsGhost: Boolean(rp?.isGhostPlan),
      routePreviewAffordable: Boolean(rp?.affordable ?? true),
      routePieceCount: rp?.pieces.length ?? 0,
      routeTunnelCount,
      routeRemoveCount: rp?.removeMachineIds.length ?? 0,
      routeNetBelts: rp?.netBelts ?? 0,
      routeNetUndergrounds: rp?.netUndergrounds ?? 0,
      routeMissingBelts: rp?.missingBelts ?? 0,
      routeMissingUndergrounds: rp?.missingUndergrounds ?? 0,
      routeSavingsTiles: rp?.savingsTiles ?? 0,
      routeSavingsTurns: rp?.savingsTurns ?? 0,
      routeFixedBrokenCount: rp?.fixedBrokenCount ?? 0,
      hasCleanupPreview: cp !== null && cp.active,
      cleanupFixBroken: this.beltCleanupFixBroken,
      cleanupRemoveUnused: this.beltCleanupRemoveUnused,
      cleanupKeepBeltsWithItems: this.beltCleanupKeepBeltsWithItems,
      cleanupSummary: cp ? cp.summary : null,
    };
  }

  public hydrateSharedPlayer(
    player: Partial<CapytorioSharedPlayerState> | null | undefined,
    visitedPlanets?: ReadonlyArray<CapytorioPlanetId>
  ): void {
    hydrateCapytorioSharedPlayerState(this.serializerHost, player, visitedPlanets);
  }

  public hydrateSurface(raw: CapytorioSurfaceSnapshot): void {
    this.applySurfaceContextFromSerialized(raw);
    this.sausageDogSystem?.reset();
    this.heroWeaponCooldownSec = 0;
    this.occupancyGridByNum.clear();
    this.beltLinesTopoRev = -1;
    this.spilledSpatialGridDirty = true;
    this.lastBeltJamCount = 0;
    this.pollutionGrid.reset();
    this.pollutionUnits = 0;
    this.pollutionRatePerMin = 0;
    this.pollutionRadiusTiles = 0;
    this.invalidateTileMemo();
    this.tileMemoMachine.fill(null);
    this.hasAnyOverclockedMachine = false;
    hydrateCapytorioSurfaceSnapshot(this.serializerHost, raw);
    this.spilledSpatialGridDirty = true;
  }

  public serialize(): CapytorioSaveEnvelope {
    this.ensureFluidNetworkSynced();
    this.fluidNetwork.syncFluidBoxesToMachines();
    return serializeCapytorioEngineState(this.serializerHost);
  }

  public hydrate(raw: CapytorioSaveEnvelope | CapytorioSurfaceSnapshot): void {
    this.applySurfaceContextFromSerialized(raw);
    this.sausageDogSystem?.reset();
    this.heroWeaponCooldownSec = 0;
    this.occupancyGridByNum.clear();
    this.beltLinesTopoRev = -1;
    this.spilledSpatialGridDirty = true;
    this.lastBeltJamCount = 0;
    this.pollutionGrid.reset();
    this.statsHistory.reset();
    this.pollutionUnits = 0;
    this.pollutionRatePerMin = 0;
    this.pollutionRadiusTiles = 0;
    this.invalidateTileMemo();
    this.tileMemoMachine.fill(null);
    this.hasAnyOverclockedMachine = false;
    hydrateCapytorioEngineState(this.serializerHost, raw);
    this.spilledSpatialGridDirty = true;
  }
}

export function sanitizeCapytorioState(raw: unknown): CapytorioSaveEnvelope | undefined {
  return sanitizeCapytorioSerializedState(raw, (surfaceId, spacePlatforms) => {
    const eng = new CapytorioFactoryEngine();
    eng.surfaceId = surfaceId;
    eng.surfaceProperties = resolveCapytorioSurfaceProperties(surfaceId, CAPYTORIO_PLANET_CATALOG);
    eng.sausageDogsEnabled = surfaceId === 'capys_world';
    if (surfaceId.startsWith('space_platform') && spacePlatforms && spacePlatforms.length > 0) {
      const plat = spacePlatforms.find((p) => p.surfaceId === surfaceId);
      if (plat) {
        const deckSet = new Set<string>();
        if (Array.isArray(plat.foundationTiles)) {
          for (let i = 0; i < plat.foundationTiles.length; i++) {
            const t = plat.foundationTiles[i];
            if (Array.isArray(t) && Number.isFinite(t[0]) && Number.isFinite(t[1])) {
              deckSet.add(tileKey(Math.floor(t[0]), Math.floor(t[1])));
            }
          }
        }
        if (deckSet.size === 0) {
          // Match CapytorioSpacePlatformEngine.hydrate() starter 10x10 fallback deck
          for (let gx = -5; gx <= 4; gx++) {
            for (let gz = -5; gz <= 4; gz++) {
              deckSet.add(tileKey(gx, gz));
            }
          }
        }
        eng.spacePlatformEngine = {
          hasFoundationAt: (sid: string, gx: number, gz: number, width = 1, height = 1) => {
            if (sid !== surfaceId) return false;
            const x0 = Math.floor(gx);
            const z0 = Math.floor(gz);
            for (let dx = 0; dx < width; dx++) {
              for (let dz = 0; dz < height; dz++) {
                if (!deckSet.has(tileKey(x0 + dx, z0 + dz))) return false;
              }
            }
            return true;
          },
        } as unknown as CapytorioSpacePlatformEngineHandle;
      }
    }
    return eng;
  });
}
