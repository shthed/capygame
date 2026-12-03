import {
  CAPYTORIO_ACCUMULATOR_CAPACITY_MJ,
  CAPYTORIO_BEACON_SPEC,
  CAPYTORIO_CHEST_ITEMS_PER_SLOT,
  CAPYTORIO_CHEST_MAX_ITEMS,
  CAPYTORIO_CHEST_SLOTS,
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
  canChestAcceptItem,
  canMachineCraftRecipe,
  computeEffectiveChestItemCapacity,
  computeEffectiveFuelInventoryCapacity,
  doesBeaconCoverMachine,
  doesCapytorioMachineRequireElectricPower,
  formatCapytorioPowerMw,
  getCapytorioBurnerFuelDurationSec,
  getCapytorioBurntInventoryMaxCount,
  getCapytorioChestRemainingCapacityForItem,
  getCapytorioChestSlotCount,
  getCapytorioElectricPoleSpec,
  getCapytorioFootprint,
  getCapytorioFuelInventoryRemainingCapacity,
  getCapytorioInserterFuelRemainingCapacity,
  getCapytorioInserterReach,
  getCapytorioItemMeta,
  getCapytorioItemStackSize,
  getCapytorioLegacyGeneratorFuelDurationSec,
  getCapytorioMachineBasePowerDemandMw,
  getCapytorioMachinePowerSupplyMw,
  getCapytorioSmeltSpec,
  isCapytorioBurnerMachine,
  isCapytorioChemicalFuelItem,
  isCapytorioElectricPoleVariant,
  isCapytorioFluidId,
  isCapytorioFuelGenerator,
  isCapytorioFunctionalInserter,
  isCapytorioHeatPipeToolId,
  isCapytorioMachineFuelBufferItem,
  isCapytorioPipeToolId,
  isCapytorioReplaceableChestVariant,
  isCapytorioResearchLab,
  isCapytorioStorageChest,
  type CapytorioDirection,
  type CapytorioFluidId,
  type CapytorioItemId,
  type CapytorioMachineType,
  type CapytorioModuleId,
  type CapytorioRecipeId,
  type CapytorioRecipeSpec,
  type CapytorioTechId,
} from './CapytorioData';
import {
  CAPYTORIO_LANDING_PAD_NODE_ID,
  CapytorioElectricNetwork,
  doesPolePlacementCoverUnpoweredMachine,
  type ElectricMachineRef,
  type ElectricNetworkInfoSnapshot,
  type ElectricPoleNode,
  type SmartPoleDragSession,
} from './capytorio/CapytorioElectricNetwork';
import {
  CapytorioHeatNetwork,
  isCapytorioHeatMachineVariant,
} from './capytorio/CapytorioHeatNetwork';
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
} from './capytorio/CapytorioQualitySystem';
import {
  CapytorioCircuitNetwork,
  type ArithmeticCombinatorConfig,
  type CircuitWireColor,
  type CircuitWireLink,
  type ConstantCombinatorConfig,
  type DeciderCombinatorConfig,
  type EntityCircuitBehavior,
  type SelectorCombinatorConfig,
} from './capytorio/CapytorioCircuitNetwork';
import {
  CapytorioBotNetwork,
  canPlaceEquipmentInGrid,
  isLogisticChestVariant,
  stepPersonalEquipmentGrid,
  type ArmorVariantId,
  type BotNetworkCallbacks,
  type BotNetworkSnapshot,
  type DeconstructionPlannerFilter,
  type EquipmentItemId,
  type LogisticChestConfig,
  type PersonalEquipmentGridEffects,
  type PersonalEquipmentGridState,
  type UpgradePlannerMapping,
} from './capytorio/CapytorioBotNetwork';
import {
  CapytorioFluidNetwork,
  isValidOffshorePumpShoreline,
  resolveOffshorePumpAutoDir,
  type CapytorioFluidBoxState,
  type CapytorioFluidBoxUiSnapshot,
} from './capytorio/CapytorioFluidNetwork';
import {
  CapytorioRailNetwork,
  capytorioDirToRailDir16,
  railNodeKey,
  type DrivableVehicleKind,
  type RailDir16,
  type RailLayer,
  type RailStepCallbacks,
  type SerializedCapytorioRailNetwork,
  type SmartRailPlan,
  type TrainCarKind,
} from './capytorio/CapytorioRailNetwork';
import {
  evaluateUndergroundObstacleJump,
  resolveSmartDragUndergroundMapping,
  type SmartPipeDragSession,
} from './capytorio/CapytorioSmartDragPlanner';
import {
  createSampleStarterMallBlueprint,
  getSampleStarterMallAbsoluteEntries,
  type FactorioBlueprintImportResult,
} from './FactorioBlueprintCodec';
import {
  getActiveCapytorioMapGen,
  isCapytorioWaterTerrain,
  resetActiveCapytorioMapGenToDefault,
  sampleCapytorioBaseResource,
  sampleCapytorioTerrain,
  sampleCapytorioTerrainDetail,
  sampleCapytorioTreeAt,
  sampleCapytorioTreeDetail,
  setActiveCapytorioMapGen,
  type CapytorioTerrainSample,
  type CapytorioTerrainType,
  type CapytorioTreeSample,
} from './capytorio/CapytorioTerrainGen';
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
  type CirclePushScratch,
} from './SurfaceCollisionMath';
import {
  computeCapytorioTreeScale,
  hashCapytorioTreeTile,
  nudgeFallenTreesFromCircle,
  pushFallenTreesOutOfFootprint,
  resolveCircleAgainstFallenTree,
  spawnFallenTreeFromHarvest,
  stepFallenTrees,
  type CapytorioFallenTree,
  type CapytorioFallenTreeSerialized,
  type CapytorioFallenTreeStepCallbacks,
} from './capytorio/CapytorioFallenTreeSystem';
import {
  CapytorioSausageDogSystem,
  type CapytorioDefenseTurretRef,
  type CapytorioSausageDog,
  type CapytorioSausageDogStepContext,
} from './capytorio/CapytorioSausageDogSystem';
import {
  cloneCapytorioMapGenConfig,
  type CapytorioMapGenConfig,
} from './capytorio/FactorioMapExchangeCodec';
import {
  cancelCraftQueueItem as cancelCraftQueueItemInHost,
  canInstantAutoCraftStockInHost,
  enqueuePocketCraft as enqueuePocketCraftInHost,
  getMaxAffordableCraftBatches as getMaxAffordableCraftBatchesInHost,
  stepCraftingQueue as stepCraftingQueueInHost,
  tryInstantAutoCraftStockInHost,
  type CapytorioCraftingQueueHost,
} from './capytorio/CapytorioCraftingQueue';
import {
  canCapytorioToolFlip,
  computeMachineFrontEjectTile,
  computeMachineFrontEjectTileInto,
  computeSmartBeltDragSteps,
  computeSplitterPorts,
  computeSplitterPortsInto,
  isCapytorioBeltToolId,
  oppositeCapytorioDir,
  resolveSmartBeltDragFlowMode,
  resolveSmartBeltStepTargetDir,
  type MachineFrontEjectCoords,
  type SmartBeltDragFlowMode,
  type SplitterPortCoords,
} from './capytorio/CapytorioLogisticsMath';
export { canCapytorioToolFlip };
import {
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
} from './capytorio/CapytorioBlueprintService';
import {
  hydrateCapytorioEngineState,
  sanitizeCapytorioSerializedState,
  serializeCapytorioEngineState,
  type CapytorioSerializerHost,
} from './capytorio/CapytorioSerializer';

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

export const MAX_RECENT_CAPYTORIO_TOOLS = 10;
export const MAX_CAPYTORIO_BLUEPRINT_LIBRARY = 100;
export const MAX_CAPYTORIO_UNDO_HISTORY = 100;
export const CAPYTORIO_DRILL_OUTPUT_CAP = 4;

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

export type CapytorioPlaceableToolId = CapytorioMachineType | CapytorioItemId;

export interface CapytorioPlaceableSpec {
  id: CapytorioItemId;
  baseType: CapytorioMachineType;
  name: string;
  shortName: string;
  description: string;
  tierMult: number;
  tintHex: number;
  hotkey: string;
}

export function resolveCapytorioPlaceableSpec(toolId: string): CapytorioPlaceableSpec | null {
  const canonicalId = Object.prototype.hasOwnProperty.call(
    CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE,
    toolId
  )
    ? toolId
    : Object.prototype.hasOwnProperty.call(CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE, toolId)
      ? CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[toolId as CapytorioMachineType]
      : null;
  if (!canonicalId) return null;
  const mapping = CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE[canonicalId];
  if (!mapping) return null;
  const baseSpec = CAPYTORIO_MACHINE_SPECS[mapping.baseType];
  const meta = getCapytorioItemMeta(canonicalId);
  const isCanonicalStarter = CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[mapping.baseType] === canonicalId;
  return {
    id: canonicalId,
    baseType: mapping.baseType,
    name: meta.name,
    shortName: meta.shortName,
    description: isCanonicalStarter
      ? baseSpec.description
      : `${meta.name} (${baseSpec.shortName} · ${mapping.tierMult.toFixed(1)}x speed)`,
    tierMult: mapping.tierMult,
    tintHex: mapping.tintHex ?? meta.colorHex,
    hotkey: baseSpec.hotkey,
  };
}

export type CapytorioBeltCurveShape = 'straight' | 'curve_from_left' | 'curve_from_right';
export type CapytorioInserterPhase = 'idle_pickup' | 'reaching' | 'carrying' | 'returning';

export const BELT_LANE_OFFSET_M = 0.49;
export const BELT_CURVE_INNER_RADIUS_M = CAPYTORIO_TILE_SIZE * 0.5 - BELT_LANE_OFFSET_M; // 0.76m
export const BELT_CURVE_OUTER_RADIUS_M = CAPYTORIO_TILE_SIZE * 0.5 + BELT_LANE_OFFSET_M; // 1.74m
export const BELT_CURVE_INNER_ARC_M = (Math.PI * 0.5) * BELT_CURVE_INNER_RADIUS_M; // ~1.194m
export const BELT_CURVE_OUTER_ARC_M = (Math.PI * 0.5) * BELT_CURVE_OUTER_RADIUS_M; // ~2.733m

// Canonical Factorio belt capacity: 4 items per lane = 8 items per straight tile (0.625 m slot pitch)
export const CAPYTORIO_BELT_ITEMS_PER_LANE = 4;
export const CAPYTORIO_BELT_MAX_ITEMS_PER_TILE = CAPYTORIO_BELT_ITEMS_PER_LANE * 2;
export const CAPYTORIO_BELT_ITEM_SPACING_M = CAPYTORIO_TILE_SIZE / CAPYTORIO_BELT_ITEMS_PER_LANE; // 0.625m
export const CAPYTORIO_BELT_HALF_ITEM_M = CAPYTORIO_BELT_ITEM_SPACING_M * 0.5; // 0.3125m

export const MAX_CAPYTORIO_SPILLED_ITEMS = 160;
export const CAPYTORIO_BELT_SURFACE_Y = 0.28;

export interface CapytorioBeltItem {
  uid?: number;
  item: CapytorioItemId;
  quality?: CapytorioQualityId;
  progress: number; // 0..1 along tile direction (straight or curve arc)
  lane?: 0 | 1; // 0 = left track (-X local), 1 = right track (+X local)
  squish?: number; // Legacy field retained as 0 for save compatibility (items stay rigid on belts)
  edgeProgress?: number; // 0..1 overhang progress off an open belt end (when beltEndSpillEnabled)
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
  pickupGraceSec?: number; // Brief grace period so freshly dropped oranges visibly bounce before walk-over pickup
}

export type CapytorioSplitterPriority = 'left' | 'none' | 'right';
export type CapytorioInserterFilterMode = 'whitelist' | 'blacklist';

export interface CapytorioEntitySettingsClipboard {
  sourceType: 'assembler' | 'splitter' | 'inserter' | 'chest';
  sourceLabel: string;
  recipeId?: CapytorioRecipeId;
  splitterInputPriority?: CapytorioSplitterPriority;
  splitterOutputPriority?: CapytorioSplitterPriority;
  splitterFilterItem?: CapytorioItemId | null;
  inserterFilterMode?: CapytorioInserterFilterMode;
  inserterFilters?: CapytorioItemId[];
  inserterStackLimit?: number | null;
  chestSlotLimit?: number | null;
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
  splitterToggle: number;
  splitterHeroToggle?: number;
  splitterInputToggle?: number;
  splitterInputPriority?: CapytorioSplitterPriority;
  splitterOutputPriority?: CapytorioSplitterPriority;
  splitterFilterItem?: CapytorioItemId | null;
  inserterFilterMode?: CapytorioInserterFilterMode;
  inserterFilters?: CapytorioItemId[];
  inserterStackLimit?: number | null;
  chestSlotLimit?: number | null;
  manualDepositHold?: boolean;
  modules?: CapytorioItemId[];
  integrity?: number; // 0..100 structural condition (restored by repair_pack)
  overclockTimer?: number; // Seconds of +20% maintenance tune-up boost from repair_pack
  powerNetworkId?: number;
  powerSatisfaction01?: number;
  accumulatorEnergyMj?: number;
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
  logisticConfig?: LogisticChestConfig;
  depleted?: boolean;
  markedForDeconstruction?: boolean;
  markedUpgradeVariant?: CapytorioItemId | null;
  inputBuffer: Partial<Record<CapytorioItemId, number>>;
  outputBuffer: Partial<Record<CapytorioItemId, number>>;
  beltItems: CapytorioBeltItem[];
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

export interface CapytorioSerializedState {
  version: 6;
  activeSurfaceId?: string;
  mapGen: CapytorioMapGenConfig;
  machines: Array<{
    id?: number;
    type: CapytorioMachineType;
    variantItemId?: CapytorioItemId;
    tierMult?: number;
    gx: number;
    gz: number;
    dir: CapytorioDirection;
    flipped?: boolean;
    recipeId?: CapytorioRecipeId;
    recipeQuality?: CapytorioQualityId;
    quality?: CapytorioQualityId;
    splitterInputPriority?: CapytorioSplitterPriority;
    splitterOutputPriority?: CapytorioSplitterPriority;
    splitterFilterItem?: CapytorioItemId | null;
    inserterFilterMode?: CapytorioInserterFilterMode;
    inserterFilters?: CapytorioItemId[];
    inserterStackLimit?: number | null;
    chestSlotLimit?: number | null;
    manualDepositHold?: boolean;
    modules?: CapytorioItemId[];
    integrity?: number;
    accumulatorEnergyMj?: number;
    fuelTimer?: number;
    temperatureC?: number;
    constantConfig?: ConstantCombinatorConfig;
    arithmeticConfig?: ArithmeticCombinatorConfig;
    deciderConfig?: DeciderCombinatorConfig;
    selectorConfig?: SelectorCombinatorConfig;
    circuitBehavior?: EntityCircuitBehavior;
    logisticConfig?: LogisticChestConfig;
    fluidBoxes?: CapytorioFluidBoxState[];
    inputBuffer?: Partial<Record<CapytorioItemId, number>>;
    outputBuffer?: Partial<Record<CapytorioItemId, number>>;
    beltItems?: Array<{
      item: CapytorioItemId;
      quality?: CapytorioQualityId;
      progress: number;
      lane?: 0 | 1;
      squish?: number;
      edgeProgress?: number;
    }>;
  }>;
  circuitWires?: CircuitWireLink[];
  equipmentGrid?: PersonalEquipmentGridState;
  railNetwork?: SerializedCapytorioRailNetwork;
  spilledItems?: Array<{
    item: CapytorioItemId;
    lx: number;
    y: number;
    lz: number;
    ry?: number;
  }>;
  fallenTrees?: CapytorioFallenTreeSerialized[];
  depletions: Array<[string, number]>;
  harvestedTrees?: string[];
  recentTools?: string[];
  pocketItems: Partial<Record<CapytorioItemId, number>>;
  landingPadStorage?: Partial<Record<CapytorioItemId, number>>;
  unlockedTechs: CapytorioTechId[];
  activeTechId: CapytorioTechId | null;
  techDelivered: Partial<Record<CapytorioItemId, number>>;
  completedMilestones?: string[];
  blueprintLibrary?: CapytorioSavedBlueprint[];
  altModeEnabled?: boolean;
  rocketLaunches: number;
  totalProduced: number;
  score: number;
}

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
  inserterMaxStack?: number;
  inserterReach?: 1 | 2;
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
  moduleSlots?: number;
  modules?: CapytorioItemId[];
  integrity?: number;
  overclockTimer?: number;
  roboportFleetCount?: number;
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
  constantConfig?: ConstantCombinatorConfig;
  arithmeticConfig?: ArithmeticCombinatorConfig;
  deciderConfig?: DeciderCombinatorConfig;
  selectorConfig?: SelectorCombinatorConfig;
  circuitBehavior?: EntityCircuitBehavior;
  logisticConfig?: LogisticChestConfig;
  circuitSignals?: Record<string, number>;
}

export type CapytorioTileInspectionKind =
  | 'machine'
  | 'resource'
  | 'tree'
  | 'spilled'
  | 'beacon'
  | 'terrain';

export interface CapytorioTileInspection {
  gx: number;
  gz: number;
  key: string;
  primaryKind: CapytorioTileInspectionKind;
  title: string;
  subtitle: string;
  machine: CapytorioInspectedMachineDetail | null;
  resource: {
    id: CapytorioItemId;
    name: string;
    shortName: string;
    remaining: number;
    cssColor: string;
    harvestAmount: number;
  } | null;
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
  actionHint: string;
}

export type CapytorioClipboardToolState = 'off' | 'select_copy' | 'select_cut' | 'paste';
export type CapytorioSelectionShape = 'box' | 'lasso';

export interface CapytorioBlueprintEntry {
  dx: number;
  dz: number;
  toolId: string;
  baseType: CapytorioMachineType;
  dir: CapytorioDirection;
  flipped?: boolean;
  recipeId?: CapytorioRecipeId;
  recipeQuality?: CapytorioQualityId;
  splitterInputPriority?: CapytorioSplitterPriority;
  splitterOutputPriority?: CapytorioSplitterPriority;
  splitterFilterItem?: CapytorioItemId | null;
  inserterFilterMode?: CapytorioInserterFilterMode;
  inserterFilters?: CapytorioItemId[];
  inserterStackLimit?: number | null;
  chestSlotLimit?: number | null;
  manualDepositHold?: boolean;
  modules?: CapytorioItemId[];
  constantConfig?: ConstantCombinatorConfig;
  arithmeticConfig?: ArithmeticCombinatorConfig;
  deciderConfig?: DeciderCombinatorConfig;
  selectorConfig?: SelectorCombinatorConfig;
  circuitBehavior?: EntityCircuitBehavior;
  logisticConfig?: LogisticChestConfig;
}

export interface CapytorioSavedBlueprint {
  id: string;
  label: string;
  sourceMode: 'copy' | 'cut' | 'import' | 'preset';
  createdAt: number;
  width: number;
  height: number;
  entries: CapytorioBlueprintEntry[];
}

export interface CapytorioBlueprintClipboard {
  mode: 'copy' | 'cut';
  entries: CapytorioBlueprintEntry[];
  canUndoCut: boolean;
  blueprintId?: string | null;
  label?: string;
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
  flipped?: boolean;
  recipeId?: CapytorioRecipeId;
  recipeQuality?: CapytorioQualityId;
  splitterInputPriority?: CapytorioSplitterPriority;
  splitterOutputPriority?: CapytorioSplitterPriority;
  splitterFilterItem?: CapytorioItemId | null;
  inserterFilterMode?: CapytorioInserterFilterMode;
  inserterFilters?: CapytorioItemId[];
  inserterStackLimit?: number | null;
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
}

export interface CapytorioTileDelta {
  gx: number;
  gz: number;
  before: CapytorioMachineUndoSnapshot | null;
  after: CapytorioMachineUndoSnapshot | null;
}

export interface CapytorioHistoryEntry {
  label: string;
  deltas: CapytorioTileDelta[];
}

export interface CapytorioUiSnapshot {
  machineCount: number;
  powerSupplyMw: number;
  powerDemandMw: number;
  powerEfficiency: number;
  unpoweredMachineCount: number;
  solarOutput01: number;
  selectedTool: string;
  selectedDir: CapytorioDirection;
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
  unlockedTechs: CapytorioTechId[];
  unlockedRecipes: CapytorioRecipeId[];
  rocketLaunches: number;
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
    sourceType: 'assembler' | 'splitter' | 'inserter' | 'chest';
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
  railSummary?: {
    railLayer: RailLayer;
    elevatedRailsUnlocked: boolean;
    railCount: number;
    signalCount: number;
    stopCount: number;
    trainCount: number;
    vehicleCount: number;
    mountedKind: DrivableVehicleKind | 'locomotive' | null;
    mountedSpeedKmh: number;
    mountedFuelPct: number;
    previewValid: boolean;
    previewSegments: number;
    previewRamps: number;
    previewSupports: number;
    previewAffordable: boolean;
    previewIsGhost: boolean;
    previewMissingSummary: string | null;
    previewReason: string | null;
    ghostPlannerActive: boolean;
    ghostModeEnabled: boolean;
    ghostCount: number;
    anchorGx: number | null;
    anchorGz: number | null;
    targetDir16: RailDir16 | null;
  };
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
  onTreeGroundImpact?: (tree: CapytorioFallenTree) => void;
  onOrangeStolen?: (dog: CapytorioSausageDog) => void;
  onDogBooped?: (dog: CapytorioSausageDog, poppedItem: CapytorioItemId | null) => void;
}

export const DIR_DX: readonly [number, number, number, number] = [0, 1, 0, -1];
export const DIR_DZ: readonly [number, number, number, number] = [-1, 0, 1, 0];
const _inserterPoseScratch: [number, number, number] = [0, 0, 0];

export function tileKey(gx: number, gz: number): string {
  return `${gx},${gz}`;
}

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

export function getCapytorioToolFootprint(
  toolId: string,
  dir: CapytorioDirection = 0
): { width: number; height: number } {
  const spec = resolveCapytorioPlaceableSpec(toolId);
  if (!spec) return { width: 1, height: 1 };
  return getCapytorioFootprint(spec.baseType, spec.id, dir);
}

/**
 * Maps a cursor-hovered tile `(hoveredGx, hoveredGz)` to the centered top-left placement anchor
 * for any multi-tile building (so 3x3 centers directly on the hovered tile, 2x2 / 2x1 include it cleanly).
 */
export function getCapytorioPlacementAnchor(
  hoveredGx: number,
  hoveredGz: number,
  toolId: string,
  dir: CapytorioDirection = 0
): { gx: number; gz: number; width: number; height: number } {
  const fp = getCapytorioToolFootprint(toolId, dir);
  return {
    gx: hoveredGx - Math.floor((fp.width - 1) * 0.5),
    gz: hoveredGz - Math.floor((fp.height - 1) * 0.5),
    width: fp.width,
    height: fp.height,
  };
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

// Terrain generation, hydrology, ore veins, and tree sampling live in ./capytorio/CapytorioTerrainGen.ts
// and are re-exported above to preserve 100% backwards-compatible imports.

function getDefaultTechId(): CapytorioTechId | null {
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

export function isCapytorioModuleItem(itemId: string): boolean {
  return Object.prototype.hasOwnProperty.call(CAPYTORIO_MODULE_EFFECTS, itemId);
}

function accumulateSingleModuleEffect(
  modId: string,
  scale: number,
  acc: CapytorioModuleModifiers,
  quality: CapytorioQualityId = 'normal'
): void {
  const spec = CAPYTORIO_MODULE_EFFECTS[modId as CapytorioModuleId];
  if (!spec) return;
  acc.speedMult += scaleModuleDeltaForQuality(spec.speedDelta, quality, false) * scale;
  acc.powerMult += scaleModuleDeltaForQuality(spec.powerDelta, quality, true) * scale;
  acc.prodBonus += scaleModuleDeltaForQuality(spec.prodDelta, quality, false) * scale;
  const qDelta = spec.qualityDelta ?? 0;
  if (qDelta !== 0) {
    acc.qualityBonus += scaleModuleDeltaForQuality(qDelta, quality, false) * scale;
  }
}

export class CapytorioFactoryEngine {
  /** Primary machine map keyed by top-left anchor `tileKey(m.gx, m.gz)` */
  public readonly machines = new Map<string, CapytorioMachine>();
  /** O(1) multi-tile spatial lookup mapping EVERY occupied sub-tile `tileKey(tx, tz)` to its owning machine */
  public readonly occupancyGrid = new Map<string, CapytorioMachine>();
  private readonly oreRemainingOverrides = new Map<string, number>();
  private readonly demoOreOverrides = new Map<string, { resource: CapytorioItemId; initialAmount: number }>();
  private readonly harvestedTrees = new Set<string>();
  private readonly pocketItems: Partial<Record<CapytorioItemId, number>> = {};
  public readonly landingPadStorage: Partial<Record<CapytorioItemId, number>> = {};
  private readonly unlockedTechs = new Set<CapytorioTechId>();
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
  public selectedDir: CapytorioDirection = 1; // East (+X) by default
  public selectedFlipped = false; // Left output by default; true = flipped Right output for asymmetric buildings
  public selectedRecipeId: CapytorioRecipeId = getDefaultAssemblerRecipeId();
  public selectedRecipeQuality: CapytorioQualityId = 'normal';
  public hoveredGx = 0;
  public hoveredGz = 0;
  public inspectedKey: string | null = null;
  public inspectedTile: { gx: number; gz: number } | null = null;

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
  public activeBlueprintId: string | null = null;
  private nextBlueprintUid = 1;
  public readonly previewSelectedKeys = new Set<string>();
  private undoCutSnapshot: CapytorioMachineUndoSnapshot[] = [];

  // Full building action Undo / Redo history stack
  private undoStack: CapytorioHistoryEntry[] = [];
  private redoStack: CapytorioHistoryEntry[] = [];
  private activeHistoryBatch: { label: string; deltas: CapytorioTileDelta[] } | null = null;
  private isReplayingHistory = false;
  public lastRotatedBeltKey: string | null = null;

  // Power, Fluid, Heat, Circuit, Bot & Personal Equipment networks (zero-allocation cached scalars)
  public readonly electricNetwork = new CapytorioElectricNetwork();
  public readonly fluidNetwork = new CapytorioFluidNetwork();
  public readonly heatNetwork = new CapytorioHeatNetwork();
  public readonly circuitNetwork = new CapytorioCircuitNetwork();
  public readonly botNetwork = new CapytorioBotNetwork();
  public readonly railNetwork = new CapytorioRailNetwork();
  private readonly railCircuitSignalScratch = new Map<string, number>();
  private readonly railDockedMachineIdsScratch = new Set<number>();
  private readonly railStepCallbacks: RailStepCallbacks = {
    getCircuitSignal: (stopMachineId, signalId) => {
      if (typeof stopMachineId !== 'number') return 0;
      const snap = this.circuitNetwork.getSignalsForMachine(
        stopMachineId,
        this.railCircuitSignalScratch
      );
      return snap.get(signalId) ?? 0;
    },
    transferFluidAtStation: (stop, wagon, dt) => {
      // Dock with any adjacent Pump or Storage Tank within 2 tiles of the stopped Fluid Wagon
      const wgx = Math.round(wagon.worldX / CAPYTORIO_TILE_SIZE);
      const wgz = Math.round(wagon.worldZ / CAPYTORIO_TILE_SIZE);
      const rate = 1200 * dt;
      const stopNameLower = stop.name.toLowerCase();
      const stationPrefersUnload =
        /\bunload\b|\bdrop\b|\bempty\b/.test(stopNameLower);
      const stationPrefersLoad =
        !stationPrefersUnload &&
        /\bload\b|\bmine\b|\bfill\b|\bpickup\b/.test(stopNameLower);
      this.railDockedMachineIdsScratch.clear();
      let moved = false;
      for (let dz = -2; dz <= 2; dz++) {
        for (let dx = -2; dx <= 2; dx++) {
          const m = this.getMachineAt(wgx + dx, wgz + dz);
          if (!m) continue;
          if (m.variantItemId !== 'pump' && m.variantItemId !== 'storage_tank') continue;
          if (this.railDockedMachineIdsScratch.has(m.id)) continue;
          this.railDockedMachineIdsScratch.add(m.id);
          const seg = this.fluidNetwork.getMachineBoxSegment(m.id, 0);
          if (!seg) continue;

          // Determine transfer direction cleanly so unloading stations never oscillate:
          // - Pumps follow their facing arrow (into track = load wagon, away from track = unload wagon).
          // - Storage tanks follow station naming hints or monotonic fill-ratio equalization.
          let direction: 'load' | 'unload' | 'none' = 'none';
          if (m.variantItemId === 'pump') {
            const toWagonX = wgx - m.gx;
            const toWagonZ = wgz - m.gz;
            const dot = DIR_DX[m.dir] * toWagonX + DIR_DZ[m.dir] * toWagonZ;
            if (dot > 0) direction = 'load';
            else if (dot < 0) direction = 'unload';
            else direction = stationPrefersUnload ? 'unload' : 'load';
          } else {
            if (stationPrefersUnload) {
              direction = 'unload';
            } else if (stationPrefersLoad) {
              direction = 'load';
            } else {
              const segRatio = seg.capacity > 0 ? seg.amount / seg.capacity : 0;
              const wagonRatio = wagon.fluidAmount / 50_000;
              if (segRatio > wagonRatio + 0.02) direction = 'load';
              else if (wagonRatio > segRatio + 0.02) direction = 'unload';
            }
          }

          if (
            direction === 'load' &&
            seg.fluidId &&
            seg.amount > 0.5 &&
            (!wagon.fluidId || wagon.fluidId === seg.fluidId) &&
            wagon.fluidAmount < 50_000
          ) {
            const take = Math.min(rate, seg.amount, 50_000 - wagon.fluidAmount);
            if (take > 0.01) {
              seg.amount -= take;
              wagon.fluidId = seg.fluidId;
              wagon.fluidAmount += take;
              wagon.fluidTemperature = seg.temperature;
              if (seg.amount <= 0.01) {
                seg.amount = 0;
                seg.fluidId = null;
              }
              moved = true;
            }
          } else if (
            direction === 'unload' &&
            wagon.fluidId &&
            wagon.fluidAmount > 0.5 &&
            (!seg.fluidId || seg.fluidId === wagon.fluidId)
          ) {
            const give = Math.min(rate, wagon.fluidAmount, Math.max(0, seg.capacity - seg.amount));
            if (give > 0.01) {
              wagon.fluidAmount -= give;
              seg.fluidId = wagon.fluidId;
              seg.amount += give;
              seg.temperature = wagon.fluidTemperature;
              if (wagon.fluidAmount <= 0.01) {
                wagon.fluidAmount = 0;
                wagon.fluidId = null;
              }
              moved = true;
            }
          }
        }
      }
      if (moved) {
        this.fluidNetwork.syncFluidBoxesToMachines();
      }
      return moved;
    },
    isWorldBlockedForGroundVehicle: (wx, wz) => {
      const gx = Math.round(wx / CAPYTORIO_TILE_SIZE);
      const gz = Math.round(wz / CAPYTORIO_TILE_SIZE);
      if (isCapytorioWaterTerrain(sampleCapytorioTerrain(gx, gz))) return true;
      const m = this.getMachineAt(gx, gz);
      if (!m) return false;
      return isCapytorioMachineSolid(m.type, m.variantItemId);
    },
    clearTreeAtWorld: (wx, wz) => {
      const gx = Math.round(wx / CAPYTORIO_TILE_SIZE);
      const gz = Math.round(wz / CAPYTORIO_TILE_SIZE);
      return this.harvestTreeAt(gx, gz);
    },
  };
  public readonly equipmentGrid: PersonalEquipmentGridState = {
    armorId: null,
    modules: [],
    storedEnergyMj: 0,
  };
  public readonly equipmentEffects: PersonalEquipmentGridEffects = {
    gridWidth: 0,
    gridHeight: 0,
    powerGenKw: 0,
    powerDrawKw: 0,
    batteryCapacityMj: 0,
    storedEnergyMj: 0,
    walkSpeedMultiplier: 1.0,
    beltImmunityActive: false,
    personalRoboportBots: 0,
    personalRoboportRadius: 0,
  };
  private readonly drawHeatForExchangerFn = (machineId: number, requestedMj: number): number =>
    this.heatNetwork.drawHeatForExchanger(machineId, requestedMj);
  private readonly botStepCallbacks: BotNetworkCallbacks = {
    onBuildGhost: (ghost) => {
      const res = this.placeMachine(ghost.toolId, ghost.gx, ghost.gz, ghost.dir, ghost.recipeId);
      return res.ok;
    },
    onDeconstructMachine: (machineId) => {
      for (const m of this.machines.values()) {
        if (m.id === machineId) {
          return this.demolishAt(m.gx, m.gz) !== null;
        }
      }
      return false;
    },
    onUpgradeMachine: (machineId, toVariant) => {
      for (const m of this.machines.values()) {
        if (m.id === machineId) {
          if (!this.freeBuildMode && this.getPocketItemCount(toVariant) < 1) return false;
          const gx = m.gx;
          const gz = m.gz;
          const dir = m.dir;
          const rec = m.recipeId;
          if (this.canFastReplaceChestAt(gx, gz, toVariant)) {
            return this.placeMachine(toVariant, gx, gz, dir, rec).ok;
          }
          if (this.demolishAt(gx, gz) !== null) {
            return this.placeMachine(toVariant, gx, gz, dir, rec).ok;
          }
          return false;
        }
      }
      return false;
    },
    onRepairMachine: (machineId) => {
      for (const m of this.machines.values()) {
        if (m.id === machineId) {
          m.integrity = 100;
          return true;
        }
      }
      return false;
    },
  };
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
  private readonly getMachinePowerDemandMult = (m: ElectricMachineRef): number =>
    this.computeMachineModuleModifiers(m as CapytorioMachine, _moduleModScratch).powerMult;
  private readonly isTileWaterFn = (gx: number, gz: number): boolean =>
    isCapytorioWaterTerrain(sampleCapytorioTerrain(gx, gz));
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
  public peacefulSausageDogs = false;
  public tutorialSausageDogPause = false;
  public sausageDogsEnabled = true;
  public heroLocalX = 0;
  public heroLocalY = 0;
  public heroLocalZ = 0;
  public readonly spilledItems: CapytorioSpilledItem[] = [];
  private nextSpilledItemUid = 1;
  public readonly fallenTrees: CapytorioFallenTree[] = [];
  private nextFallenTreeUid = 1;
  public readonly sausageDogSystem = new CapytorioSausageDogSystem();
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
  private readonly turretRefsScratch: CapytorioDefenseTurretRef[] = [];
  private readonly turretRefPool: CapytorioDefenseTurretRef[] = [];
  private readonly consumeFlamethrowerOilBound = (machineId: number, amount: number): boolean => {
    const seg = this.fluidNetwork.getMachineBoxSegment(machineId, 0);
    if (!seg || !seg.fluidId || seg.amount < amount) return false;
    const pulled = this.fluidNetwork.pullFluidFromSegment(seg.segmentId, seg.fluidId, amount);
    return pulled >= amount * 0.5;
  };
  private readonly noBoopSummary: { booped: boolean; poppedItem: CapytorioItemId | null } =
    Object.freeze({ booped: false, poppedItem: null });
  private readonly isTileSolidMachineFn = (gx: number, gz: number): boolean => {
    const m = this.occupancyGrid.get(tileKey(gx, gz));
    return Boolean(m && isCapytorioMachineSolid(m.type, m.variantItemId));
  };
  private readonly resolveSolidMachinePushFn = (
    lx: number,
    lz: number,
    radius: number,
    out: CirclePushScratch
  ): boolean => this.resolveSolidMachinePush(lx, lz, radius, out);
  private readonly resolveStandingTreePushFn = (
    lx: number,
    lz: number,
    radius: number,
    out: CirclePushScratch
  ): boolean => this.resolveStandingTreePush(lx, lz, radius, out);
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
  private readonly hasResourceAtFn = (gx: number, gz: number): boolean =>
    this.getResourceAt(gx, gz) !== null;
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
  private readonly removeSpilledItemByIndexFn = (idx: number): void => {
    if (idx >= 0 && idx < this.spilledItems.length) {
      this.spilledItems.splice(idx, 1);
    }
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
  private readonly sausageDogStepCtx: CapytorioSausageDogStepContext = {
    dt: 0,
    peaceful: false,
    tutorialPaused: false,
    heroLocalX: 0,
    heroLocalY: 0,
    heroLocalZ: 0,
    heroRadius: HERO_COLLISION_RADIUS,
    spilledItems: this.spilledItems,
    fallenTrees: this.fallenTrees,
    turrets: this.turretRefsScratch,
    isTileWater: this.isTileWaterFn,
    isTileSolidMachine: this.isTileSolidMachineFn,
    resolveSolidMachinePush: this.resolveSolidMachinePushFn,
    resolveStandingTreePush: this.resolveStandingTreePushFn,
    resolveUfoPush: this.resolveUfoPushFn,
    hasResourceAt: this.hasResourceAtFn,
    removeSpilledItemByIndex: this.removeSpilledItemByIndexFn,
    spawnFallenOrange: this.spawnFallenOrangeFn,
  };

  // Reusable ordered snapshot list for zero-allocation iteration inside step()
  private machineStepList: CapytorioMachine[] = [];
  private beaconStepList: CapytorioMachine[] = [];
  private machineListDirty = true;
  /** Monotonic revision incremented on machine placement/demolish/rotate, tree harvest, ore depletion, reset, or hydrate */
  public topologyRevision = 1;
  /** Active Factorio procedural world generation config */
  private mapGenConfig: CapytorioMapGenConfig = getActiveCapytorioMapGen();

  // Dirty-tracking state to avoid redundant 60 Hz recomputations & allocations
  private powerDirty = true;
  private lastPowerTopologyRevision = -1;
  private lastFluidTopologyRevision = -1;
  private lastPowerBiofluxUnlocked = false;
  // Zero-allocation hero splitter-transit state (tracks which exit lane the capybara was dispatched to)
  private heroSplitterRideId = -1;
  private heroSplitterRideSide: 0 | 1 = 0;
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

  // Cached zero-allocation subsystem host adapters
  private readonly craftingQueueHost: CapytorioCraftingQueueHost;
  private readonly blueprintHost: CapytorioBlueprintHost;
  private readonly serializerHost: CapytorioSerializerHost;

  constructor(initialState?: CapytorioSerializedState | null) {
    const self = this;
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
      selectBlueprintFromLibrary: (id) => this.selectBlueprintFromLibrary(id),
      beginHistoryBatch: (label) => this.beginHistoryBatch(label),
      commitHistoryBatch: (overrideLabel) => this.commitHistoryBatch(overrideLabel),
      placeMachine: (toolOrType, gx, gz, dir, recipeId, flipped) =>
        this.placeMachine(toolOrType, gx, gz, dir, recipeId, flipped),
      setAssemblerRecipeAt: (gx, gz, recipeId) => this.setAssemblerRecipeAt(gx, gz, recipeId),
      applyConfigSnapshotToMachine: (m, src) => this.applyConfigSnapshotToMachine(m, src),
      reinstallModulesFromPocket: (m, modules) => this.reinstallModulesFromPocket(m, modules),
    };

    this.serializerHost = {
      machines: this.machines,
      occupancyGrid: this.occupancyGrid,
      spilledItems: this.spilledItems,
      fallenTrees: this.fallenTrees,
      oreRemainingOverrides: this.oreRemainingOverrides,
      harvestedTrees: this.harvestedTrees,
      pocketItems: this.pocketItems,
      landingPadStorage: this.landingPadStorage,
      unlockedTechs: this.unlockedTechs,
      completedMilestones: this.completedMilestones,
      craftingQueue: this.craftingQueue,
      circuitNetwork: this.circuitNetwork,
      equipmentGrid: this.equipmentGrid,
      railNetwork: this.railNetwork,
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
      canFootprintFit: (gx, gz, width, height, ignoreMachine, allowWater) =>
        this.canFootprintFit(gx, gz, width, height, ignoreMachine, allowWater),
      getMachineModuleSlotLimit: (m) => this.getMachineModuleSlotLimit(m),
      registerMachineOccupancy: (m) => this.registerMachineOccupancy(m),
      getMapGenConfig: () => this.getMapGenConfig(),
      setMapGenConfig: (cfg) => {
        this.mapGenConfig = setActiveCapytorioMapGen(cfg);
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

    if (initialState && initialState.version === 6) {
      this.hydrate(initialState);
    } else {
      this.mapGenConfig = resetActiveCapytorioMapGenToDefault();
      this.resetToBlankStarterField();
    }
  }

  public getMapGenConfig(): CapytorioMapGenConfig {
    return cloneCapytorioMapGenConfig(this.mapGenConfig);
  }

  public applyMapGenConfig(
    config: CapytorioMapGenConfig,
    resetFactory: boolean = true
  ): CapytorioMapGenConfig {
    this.mapGenConfig = setActiveCapytorioMapGen(config);
    if (resetFactory) {
      this.resetToBlankStarterField();
    } else {
      this.topologyRevision++;
    }
    return this.getMapGenConfig();
  }

  public getMachineFootprint(m: CapytorioMachine): { width: number; height: number } {
    return getCapytorioFootprint(m.type, m.variantItemId, m.dir);
  }

  public getMachineAt(gx: number, gz: number): CapytorioMachine | undefined {
    return this.occupancyGrid.get(tileKey(gx, gz));
  }

  public isTileWater(gx: number, gz: number): boolean {
    return isCapytorioWaterTerrain(sampleCapytorioTerrain(gx, gz));
  }

  private registerMachineOccupancy(m: CapytorioMachine): void {
    const fp = this.getMachineFootprint(m);
    for (let dx = 0; dx < fp.width; dx++) {
      for (let dz = 0; dz < fp.height; dz++) {
        this.occupancyGrid.set(tileKey(m.gx + dx, m.gz + dz), m);
      }
    }
  }

  private unregisterMachineOccupancy(m: CapytorioMachine): void {
    const fp = this.getMachineFootprint(m);
    for (let dx = 0; dx < fp.width; dx++) {
      for (let dz = 0; dz < fp.height; dz++) {
        const k = tileKey(m.gx + dx, m.gz + dz);
        if (this.occupancyGrid.get(k) === m) {
          this.occupancyGrid.delete(k);
        }
      }
    }
  }

  public canFootprintFit(
    gx: number,
    gz: number,
    width: number,
    height: number,
    ignoreMachine?: CapytorioMachine,
    allowWater: boolean = false,
    allowReplaceBelts: boolean = false,
    allowReplacePipes: boolean = false
  ): boolean {
    for (let dx = 0; dx < width; dx++) {
      for (let dz = 0; dz < height; dz++) {
        const tx = gx + dx;
        const tz = gz + dz;
        const occ = this.occupancyGrid.get(tileKey(tx, tz));
        if (occ && occ !== ignoreMachine) {
          const canReplaceBelt = allowReplaceBelts && occ.type === 'belt';
          const canReplacePipe = allowReplacePipes && occ.variantItemId === 'pipe';
          if (!canReplaceBelt && !canReplacePipe) {
            return false;
          }
        }
        if (!allowWater && isCapytorioWaterTerrain(sampleCapytorioTerrain(tx, tz))) {
          return false;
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
        (mode === 'oil' ? centerOre.resource === 'crude_oil' : centerOre.resource !== 'crude_oil'))
    ) {
      return centerOre;
    }
    for (let dx = 0; dx < width; dx++) {
      for (let dz = 0; dz < height; dz++) {
        const ore = this.getResourceAt(gx + dx, gz + dz);
        if (
          ore &&
          (mode === 'any' ||
            (mode === 'oil' ? ore.resource === 'crude_oil' : ore.resource !== 'crude_oil'))
        ) {
          return ore;
        }
      }
    }
    return null;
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
    this.spilledItems.length = 0;
    this.fallenTrees.length = 0;
    this.sausageDogSystem.reset();
    this.oreRemainingOverrides.clear();
    this.demoOreOverrides.clear();
    this.harvestedTrees.clear();
    this.craftingQueue.length = 0;
    this.entitySettingsClipboard = null;
    this.altModeEnabled = true;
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
    this.score = 0;
    this.lastReportedScore = 0;
    this.inspectedKey = null;
    this.inspectedTile = null;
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
    this.railNetwork.clear();
    this.equipmentGrid.armorId = null;
    this.equipmentGrid.modules.length = 0;
    this.equipmentGrid.storedEnergyMj = 0;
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

  public equipPlaceableTool(toolId: string, promoteToRecent: boolean = false): boolean {
    if (toolId === 'mine' || toolId === 'demolish') {
      this.selectedTool = toolId;
      this.railNetwork.cancelRailGhostPlanner();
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
    if (canonical !== 'rail') {
      this.railNetwork.cancelRailGhostPlanner();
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
    this.topologyRevision++;
    this.addPocketItem('wood', 3);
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
      // Evict oldest settled non-orange first so fallen oranges stay around for players & dogs
      let evictIdx = 0;
      for (let i = 0; i < this.spilledItems.length; i++) {
        if (this.spilledItems[i].settled && this.spilledItems[i].item !== 'orange') {
          evictIdx = i;
          break;
        }
      }
      this.spilledItems.splice(evictIdx, 1);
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
    return item;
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
   * Resolves strict solid-trunk cylinder non-penetration against standing grove trees
   * in the 3x3 tile neighborhood around `(lx, lz)`. Zero heap allocations.
   */
  public resolveStandingTreePush(
    lx: number,
    lz: number,
    radius: number,
    out: CirclePushScratch
  ): boolean {
    let cx = lx;
    let cz = lz;
    let hitAny = false;
    let lastNx = 0;
    let lastNz = 0;
    const baseGx = Math.round(cx / CAPYTORIO_TILE_SIZE);
    const baseGz = Math.round(cz / CAPYTORIO_TILE_SIZE);

    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const gx = baseGx + dx;
        const gz = baseGz + dz;
        if (!this.hasTreeAt(gx, gz)) continue;
        const sample = sampleCapytorioTreeDetail(gx, gz, this.treeColSampleScratch);
        if (!sample.hasTree) continue;
        const style = sample.style || 1;
        const treeScale = computeCapytorioTreeScale(style, hashCapytorioTreeTile(gx, gz));
        const treeLx = (gx + sample.offsetX) * CAPYTORIO_TILE_SIZE;
        const treeLz = (gz + sample.offsetZ) * CAPYTORIO_TILE_SIZE;
        const trunkRad = 0.36 * treeScale;
        if (resolveCircleCirclePush(cx, cz, radius, treeLx, treeLz, trunkRad, this.solidPushScratch)) {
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
   * Resolves strict rounded-AABB non-penetration against nearby solid factory machines
   * in local Capytorio coordinates. Zero heap allocations.
   */
  public resolveSolidMachinePush(
    lx: number,
    lz: number,
    radius: number,
    out: CirclePushScratch
  ): boolean {
    let cx = lx;
    let cz = lz;
    let hitAny = false;
    let lastNx = 0;
    let lastNz = 0;
    const baseGx = Math.round(cx / CAPYTORIO_TILE_SIZE);
    const baseGz = Math.round(cz / CAPYTORIO_TILE_SIZE);
    this.nearbyColMachinesScratch.length = 0;

    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        const m = this.getMachineAt(baseGx + dx, baseGz + dz);
        if (!m || !isCapytorioMachineSolid(m.type, m.variantItemId)) continue;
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
        computeCapytorioMachineWorldAabb(
          0,
          0,
          m.gx,
          m.gz,
          fp.width,
          fp.height,
          this.machineColAabbScratch
        );
        if (
          resolveCircleRoundedAabbPush(
            cx,
            cz,
            radius,
            this.machineColAabbScratch.minX,
            this.machineColAabbScratch.minZ,
            this.machineColAabbScratch.maxX,
            this.machineColAabbScratch.maxZ,
            CAPYTORIO_BUILDING_CORNER_RADIUS,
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
      if (
        resolveCircleAgainstFallenTree(
          cx,
          cz,
          radius,
          minY,
          maxY,
          this.fallenTrees[i],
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
    if (!this.sausageDogsEnabled || this.sausageDogSystem.kennels.length === 0) {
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
    if (!this.sausageDogsEnabled || this.sausageDogSystem.dogs.length === 0) {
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
    if (!this.sausageDogsEnabled || this.sausageDogSystem.dogs.length === 0) {
      return this.noBoopSummary;
    }
    const res = this.sausageDogSystem.boopDogNear(
      localX,
      localZ,
      radius,
      this.spawnFallenOrangeFn
    );
    if (!res.booped) return this.noBoopSummary;
    return { booped: res.booped, poppedItem: res.poppedItem };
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

  private depleteOreAt(gx: number, gz: number, amount: number): CapytorioItemId | null {
    const tile = this.getResourceAt(gx, gz);
    if (!tile) return null;
    const next = Math.max(0, tile.richness - amount);
    this.oreRemainingOverrides.set(tileKey(gx, gz), next);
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
      this.oreRemainingOverrides.set(tileKey(oilTile.gx, oilTile.gz), nextRichness);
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

  private consumePocketItem(id: CapytorioItemId, count: number): boolean {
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
    if (!tech.repeatable && this.unlockedTechs.has(techId)) return false;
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
    return true;
  }

  /**
   * Sums all data-driven `modifiers` of `modifierType` across unlocked technologies
   * (zero hardcoded technology ID checks).
   */
  public sumUnlockedTechModifier(modifierType: string): number {
    let sum = 0;
    for (const techId of this.unlockedTechs) {
      const mods = TECH_BY_ID.get(techId)?.modifiers;
      if (!mods) continue;
      for (let i = 0; i < mods.length; i++) {
        if (mods[i].type === modifierType) {
          sum += mods[i].modifier;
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

  public getInserterStackSize(): number {
    return Math.max(1, Math.round(1 + this.sumUnlockedTechModifier('inserter-stack-size-bonus')));
  }

  public getProductivityBonusFraction(): number {
    const techProd = this.sumUnlockedTechModifier('productivity-bonus');
    return techProd + this.rocketLaunches * 0.15;
  }

  public getMiningProductivityBonusFraction(): number {
    return (
      this.getProductivityBonusFraction() +
      this.sumUnlockedTechModifier('mining-drill-productivity-bonus')
    );
  }

  public getLabSpeedMultiplier(): number {
    return 1 + this.sumUnlockedTechModifier('laboratory-speed');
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
      if (CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE[rec.result]) {
        this.recordRecentTool(rec.result);
      }
      return true;
    }
    let craftedAny = false;
    for (let b = 0; b < batches; b++) {
      if (!this.canAffordPocketRecipe(recipeId)) break;
      for (let i = 0; i < rec.ingredients.length; i++) {
        this.consumePocketItem(rec.ingredients[i].item, rec.ingredients[i].count);
      }
      this.addPocketItem(rec.result, rec.resultCount);
      this.totalProduced += rec.resultCount;
      this.score += 5 * rec.resultCount;
      craftedAny = true;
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

  public handMineAt(
    gx: number,
    gz: number,
    yieldCount: number = 2,
    pushFromLocalX?: number,
    pushFromLocalZ?: number
  ): CapytorioItemId | null {
    const res = this.depleteOreAt(gx, gz, yieldCount);
    if (res) {
      this.addPocketItem(res, yieldCount);
      this.score += 2 * yieldCount;
      return res;
    }
    if (this.harvestTreeAt(gx, gz, pushFromLocalX, pushFromLocalZ)) {
      return 'wood';
    }
    return null;
  }

  public placeMachine(
    toolOrType: string,
    gx: number,
    gz: number,
    dir: CapytorioDirection = this.selectedDir,
    recipeId?: CapytorioRecipeId,
    flipped?: boolean
  ): { ok: boolean; reason?: string; machine?: CapytorioMachine } {
    const resolved = resolveCapytorioPlaceableSpec(toolOrType);
    if (!resolved) {
      return { ok: false, reason: `Unknown building: ${toolOrType}` };
    }
    const baseType = resolved.baseType;
    const variantItemId = resolved.id;

    // Mobile drivable vehicles (Car, Tank, Spidertron) & rail rolling stock (Locomotive, Cargo/Fluid wagons)
    // live directly in CapytorioRailNetwork instead of occupying static machine tiles so they never
    // trap themselves in solid spawn footprints, never leave stationary clones behind, and can be placed
    // cleanly right on top of existing Rail tracks.
    if (
      variantItemId === 'car' ||
      variantItemId === 'tank' ||
      variantItemId === 'spidertron' ||
      variantItemId === 'locomotive' ||
      variantItemId === 'cargo_wagon' ||
      variantItemId === 'fluid_wagon'
    ) {
      const isRollingStock =
        variantItemId === 'locomotive' ||
        variantItemId === 'cargo_wagon' ||
        variantItemId === 'fluid_wagon';
      const activeRailLayer: RailLayer =
        this.railNetwork.railPlannerLayer === 'elevated' && this.isElevatedRailsUnlocked()
          ? 'elevated'
          : 'ground';

      if (isRollingStock) {
        const nearbyRail = this.railNetwork.findNearestRailKey(gx, gz, activeRailLayer, 2);
        if (!nearbyRail && activeRailLayer !== 'elevated') {
          if (isCapytorioWaterTerrain(sampleCapytorioTerrain(gx, gz))) {
            return { ok: false, reason: 'Cannot place rolling stock on water without elevated rails' };
          }
          const occ = this.getMachineAt(gx, gz);
          if (occ && isCapytorioMachineSolid(occ.type, occ.variantItemId)) {
            return { ok: false, reason: 'Clear solid buildings or place a Rail track first' };
          }
        }
      } else if (variantItemId !== 'spidertron') {
        if (isCapytorioWaterTerrain(sampleCapytorioTerrain(gx, gz))) {
          return { ok: false, reason: 'Cannot place Car or Tank on water — place on solid ground' };
        }
        const occ = this.getMachineAt(gx, gz);
        if (occ && isCapytorioMachineSolid(occ.type, occ.variantItemId)) {
          return { ok: false, reason: 'Clear solid buildings first before placing a ground vehicle here' };
        }
      }

      if (!this.freeBuildMode) {
        const itemQty = this.getPocketItemCount(resolved.id);
        if (itemQty > 0) {
          this.consumePocketItem(resolved.id, 1);
        } else {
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
            return { ok: false, reason: `Craft ${resolved.name} in the Craft menu first` };
          }
        }
      }

      if (isRollingStock) {
        const spawnedTrain = this.railNetwork.spawnRollingStock(
          variantItemId as TrainCarKind,
          gx,
          gz,
          activeRailLayer,
          this.selectedRecipeQuality ?? 'normal',
          undefined,
          true
        );
        if (!spawnedTrain) {
          if (!this.freeBuildMode) this.addPocketItem(resolved.id, 1);
          return { ok: false, reason: 'Place rolling stock onto or directly beside a Rail track' };
        }
      } else {
        const initialYaw = (dir * Math.PI) / 2;
        this.railNetwork.spawnVehicle(
          variantItemId as DrivableVehicleKind,
          gx * CAPYTORIO_TILE_SIZE,
          gz * CAPYTORIO_TILE_SIZE,
          initialYaw
        );
      }

      this.topologyRevision++;
      this.score += 10;
      this.recordRecentTool(resolved.id);
      return { ok: true };
    }
    const resolvedFlipped =
      canCapytorioToolFlip(variantItemId)
        ? flipped !== undefined
          ? Boolean(flipped)
          : this.selectedFlipped
        : false;
    let placeDir = dir;
    if (variantItemId === 'offshore_pump') {
      const autoDir = resolveOffshorePumpAutoDir(gx, gz, dir, this.isTileWaterFn);
      if (autoDir === null) {
        return {
          ok: false,
          reason: 'Offshore pump must sit on dry shoreline directly beside a water tile',
        };
      }
      placeDir = autoDir;
    }

    const fp = getCapytorioFootprint(baseType, variantItemId, placeDir);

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
          return { ok: true, machine: existingAnchor };
        }
        return { ok: false, reason: 'Not enough room to rotate this building here' };
      }
      const isReplacingChest =
        isCapytorioReplaceableChestVariant(variantItemId) &&
        isCapytorioReplaceableChestVariant(existingVariant);
      if (isReplacingChest) {
        if (!this.freeBuildMode) {
          const itemQty = this.getPocketItemCount(resolved.id);
          if (itemQty > 0) {
            this.consumePocketItem(resolved.id, 1);
          } else {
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
              return { ok: false, reason: `Craft ${resolved.name} in the Craft menu first` };
            }
          }
          // Friendly 100% refund of the replaced chest into the player's pocket
          this.addPocketItem(existingVariant, 1);
        }

        const beforeSnap = this.snapshotMachineForUndo(existingAnchor);
        const oldSpec = resolveCapytorioPlaceableSpec(existingVariant);
        existingAnchor.variantItemId = variantItemId;
        existingAnchor.tierMult = resolved.tierMult;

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
        this.inspectedKey = key;
        this.inspectedTile = { gx, gz };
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
        allowReplacePipes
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
      return {
        ok: false,
        reason: hasWater
          ? 'Cannot build on water — place on solid ground or tunnel under rivers'
          : `Needs clear ${fp.width}×${fp.height} footprint — Right-click or press X to clear space`,
      };
    }

    if (baseType === 'drill' && variantItemId !== 'offshore_pump') {
      const isPumpjack = variantItemId === 'pumpjack';
      const ore = this.findFirstOreInFootprint(
        gx,
        gz,
        fp.width,
        fp.height,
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
            : 'Electric mining drills must cover at least one solid ore tile',
        };
      }
    }

    // Resolve default recipe for specialized craft buildings honoring craftingCategories
    let resolvedRecipeId = baseType === 'assembler' ? recipeId ?? this.selectedRecipeId : undefined;
    if (baseType === 'assembler') {
      if (recipeId) {
        const explicitRec = RECIPE_BY_ID.get(recipeId);
        if (explicitRec && !canMachineCraftRecipe(variantItemId, explicitRec)) {
          resolvedRecipeId = undefined;
        }
      } else {
        const curRec = RECIPE_BY_ID.get(this.selectedRecipeId);
        if (curRec && canMachineCraftRecipe(variantItemId, curRec)) {
          resolvedRecipeId = this.selectedRecipeId;
        } else if (variantItemId === 'oil_refinery') {
          resolvedRecipeId = 'basic_oil_processing';
        } else if (variantItemId === 'chemical_plant') {
          resolvedRecipeId = 'plastic_bar';
        } else {
          const firstMatch = CAPYTORIO_RECIPES.find(
            (r) =>
              r.station === 'assembler' &&
              this.isRecipeUnlocked(r.id) &&
              canMachineCraftRecipe(variantItemId, r)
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
      replacedPipeForMix?.id
    );
    if (!mixCheck.ok) {
      return { ok: false, reason: mixCheck.reason ?? 'Cannot mix different fluids' };
    }

    if (!this.freeBuildMode) {
      const itemQty = this.getPocketItemCount(resolved.id);
      if (itemQty > 0) {
        this.consumePocketItem(resolved.id, 1);
      } else {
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
          return { ok: false, reason: `Craft ${resolved.name} in the Craft menu first` };
        }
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
    // tunnel (within maxSpan + 1), automatically clear & refund any straight same-direction
    // regular belts between the two hoods while preserving perpendicular crossing belts and
    // Factorio belt-weaving (placing tunnels on empty tiles leaves existing middle belts alone).
    if (baseType === 'tunnel' && existingAnchor?.type === 'belt' && !this.isReplayingHistory) {
      const maxSpan = CAPYTORIO_UNDERGROUND_BELT_MAX_SPAN[variantItemId] ?? 5;
      const fwdDx = DIR_DX[placeDir];
      const fwdDz = DIR_DZ[placeDir];
      const hasPartnerInDir = (origin: CapytorioMachine, sign: 1 | -1): boolean => {
        const oSpan =
          CAPYTORIO_UNDERGROUND_BELT_MAX_SPAN[origin.variantItemId ?? 'underground_belt'] ?? 5;
        const limit = Math.min(maxSpan, oSpan) + 1;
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
        for (let d = 1; d <= maxSpan + 1; d++) {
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
      flipped: resolvedFlipped ? true : undefined,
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
      chestSlotLimit: baseType === 'chest' ? null : undefined,
      recipeQuality: baseType === 'assembler' ? this.selectedRecipeQuality : undefined,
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
    const activeRailLayer: RailLayer =
      this.railNetwork.railPlannerLayer === 'elevated' && this.isElevatedRailsUnlocked()
        ? 'elevated'
        : 'ground';
    if (resolved.id === 'rail') {
      this.railNetwork.addRailNode(
        gx,
        gz,
        capytorioDirToRailDir16(dir),
        activeRailLayer,
        false,
        activeRailLayer === 'elevated' ? 1 : 0,
        machine.id
      );
    } else if (resolved.id === 'rail_support') {
      this.railNetwork.addRailSupport(gx, gz, machine.id);
    } else if (resolved.id === 'rail_ramp') {
      this.railNetwork.addRailRamp(gx, gz, dir, machine.id);
    } else if (resolved.id === 'train_stop') {
      this.railNetwork.addTrainStop(gx, gz, capytorioDirToRailDir16(dir), undefined, activeRailLayer, machine.id);
    } else if (resolved.id === 'rail_signal') {
      this.railNetwork.addRailSignal(gx, gz, capytorioDirToRailDir16(dir), false, activeRailLayer, machine.id);
    } else if (resolved.id === 'rail_chain_signal') {
      this.railNetwork.addRailSignal(gx, gz, capytorioDirToRailDir16(dir), true, activeRailLayer, machine.id);
    }
    this.inspectedKey = key;
    this.inspectedTile = { gx, gz };
    this.score += 10;
    this.recordRecentTool(resolved.id);
    this.ensureFluidNetworkSynced();
    this.recomputePowerMetrics();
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
    return { ok: true, machine };
  }

  public rotateMachineAt(gx: number, gz: number): CapytorioDirection | null {
    const m = this.getMachineAt(gx, gz);
    if (!m) return null;
    const nextDir = ((m.dir + 1) & 3) as CapytorioDirection;
    const curFp = this.getMachineFootprint(m);
    const nextFp = getCapytorioFootprint(m.type, m.variantItemId, nextDir);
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
    this.unregisterMachineOccupancy(m);
    m.dir = nextDir;
    this.registerMachineOccupancy(m);
    for (let dx = 0; dx < nextFp.width; dx++) {
      for (let dz = 0; dz < nextFp.height; dz++) {
        this.harvestTreeAt(m.gx + dx, m.gz + dz);
      }
    }
    this.topologyRevision++;
    this.heatNetwork.markDirty();
    if (m.type === 'belt') {
      const beltAnchorKey = tileKey(m.gx, m.gz);
      this.lastRotatedBeltKey = beltAnchorKey;
      this.inspectedKey = beltAnchorKey;
      this.inspectedTile = { gx: m.gx, gz: m.gz };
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

  /**
   * Flips an asymmetric placed building horizontally across its forward axis (e.g., switching a
   * 2×2 Burner mining drill between Left and Right front output chutes) with full Undo/Redo support.
   */
  public flipMachineAt(gx: number, gz: number): boolean | null {
    const m = this.getMachineAt(gx, gz);
    if (!m) return null;
    const toolId = m.variantItemId ?? CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[m.type];
    if (!canCapytorioToolFlip(toolId)) return null;
    const beforeSnap = this.snapshotMachineForUndo(m);
    m.flipped = m.flipped ? undefined : true;
    this.topologyRevision++;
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

  public setAssemblerRecipeAt(gx: number, gz: number, recipeId: CapytorioRecipeId): boolean {
    if (!this.isRecipeUnlocked(recipeId)) return false;
    const rec = RECIPE_BY_ID.get(recipeId);
    if (!rec || rec.station !== 'assembler') return false;
    const m = this.getMachineAt(gx, gz);
    if (m && m.type === 'assembler') {
      if (!canMachineCraftRecipe(m.variantItemId, rec)) return false;
      this.selectedRecipeId = recipeId;
      if (m.recipeId !== recipeId) {
        this.ensureFluidNetworkSynced();
        const mixCheck = this.fluidNetwork.checkFluidMixingForPlacement(
          m.type,
          m.variantItemId,
          m.gx,
          m.gz,
          m.dir,
          recipeId,
          m.id
        );
        if (!mixCheck.ok) return false;
        const beforeSnap = this.snapshotMachineForUndo(m);
        for (const [k, v] of Object.entries(m.inputBuffer) as Array<[CapytorioItemId, number]>) {
          if (v > 0) this.addPocketItem(k, v);
        }
        m.inputBuffer = {};
        m.craftProgress = 0;
        m.recipeId = recipeId;
        this.topologyRevision++;
        this.ensureFluidNetworkSynced();
        this.recordHistoryDelta(
          `Set Recipe: ${rec.name}`,
          m.gx,
          m.gz,
          beforeSnap,
          this.snapshotMachineForUndo(m)
        );
      }
      return true;
    }
    this.selectedRecipeId = recipeId;
    return false;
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
    const base = this.getInserterStackSize();
    if (m.variantItemId === 'bulk_inserter') {
      return Math.max(4, base + 2);
    }
    return base;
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

  private hasRecyclerOutputRoom(m: CapytorioMachine): boolean {
    for (const k in m.outputBuffer) {
      const qty = m.outputBuffer[k] ?? 0;
      if (qty > 0 && qty >= getCapytorioItemStackSize(k)) {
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
      if (v === 'rocket_silo' || v === 'recycler' || v === 'assembling_machine_3') return 4;
      if (v === 'electric_mining_drill' || v === 'oil_refinery' || v === 'chemical_plant') return 3;
      if (
        v === 'beacon' ||
        v === 'assembling_machine_2' ||
        v === 'electric_furnace' ||
        v === 'centrifuge' ||
        v === 'pumpjack' ||
        v === 'lab'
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

  public installModuleOnMachine(
    gx: number,
    gz: number,
    moduleItemId: CapytorioItemId
  ): { ok: boolean; reason?: string } {
    if (!isCapytorioModuleItem(moduleItemId)) {
      return { ok: false, reason: 'Item is not a supported factory module' };
    }
    const m = this.getMachineAt(gx, gz);
    if (!m) {
      return { ok: false, reason: 'No building at target tile' };
    }
    if (
      m.variantItemId === 'beacon' &&
      (moduleItemId.startsWith('productivity_') || moduleItemId.startsWith('quality_'))
    ) {
      return { ok: false, reason: 'Beacons only accept Speed and Efficiency modules' };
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
      if (this.getPocketItemCount(moduleItemId) < 1) {
        return { ok: false, reason: `No ${getCapytorioItemMeta(moduleItemId).name} in pocket` };
      }
      this.consumePocketItem(moduleItemId, 1);
    }
    m.modules.push(moduleItemId);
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
   * Quality tier, socketed modules, nearby placed Beacons (Factorio 2.0 diminishing returns
   * `1.5 / sqrt(n)`), and maintenance overclock.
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
        accumulateSingleModuleEffect(m.modules[i], 1.0, out, machineQuality);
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
              // Beacons transmit speed & efficiency only (canonical Factorio 2.0/2.1 rule)
              if (bMod.startsWith('speed_') || bMod.startsWith('efficiency_')) {
                accumulateSingleModuleEffect(bMod, beaconScale, out, normalizeCapytorioQuality(other.quality));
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

  public setSelectedRecipeQuality(quality: CapytorioQualityId): void {
    this.selectedRecipeQuality = normalizeCapytorioQuality(quality);
  }

  public setMachineRecipeQualityAt(gx: number, gz: number, quality: CapytorioQualityId): boolean {
    const m = this.getMachineAt(gx, gz);
    if (!m || m.type !== 'assembler') return false;
    m.recipeQuality = normalizeCapytorioQuality(quality);
    return true;
  }

  public connectCircuitWireAt(
    gxA: number,
    gzA: number,
    gxB: number,
    gzB: number,
    color: CircuitWireColor
  ): boolean {
    const a = this.getMachineAt(gxA, gzA);
    const b = this.getMachineAt(gxB, gzB);
    if (!a || !b || a.id === b.id) return false;
    const dist = Math.hypot(a.gx - b.gx, a.gz - b.gz);
    if (dist > 32) return false;
    const ok = this.circuitNetwork.connectWire(a.id, b.id, color);
    if (ok) this.topologyRevision++;
    return ok;
  }

  public disconnectCircuitWireAt(
    gxA: number,
    gzA: number,
    gxB: number,
    gzB: number,
    color: CircuitWireColor
  ): boolean {
    const a = this.getMachineAt(gxA, gzA);
    const b = this.getMachineAt(gxB, gzB);
    if (!a || !b) return false;
    const ok = this.circuitNetwork.disconnectWire(a.id, b.id, color);
    if (ok) this.topologyRevision++;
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
    }
  ): boolean {
    const m = this.getMachineAt(gx, gz);
    if (!m) return false;
    if (patch.constantConfig !== undefined) m.constantConfig = patch.constantConfig;
    if (patch.arithmeticConfig !== undefined) m.arithmeticConfig = patch.arithmeticConfig;
    if (patch.deciderConfig !== undefined) m.deciderConfig = patch.deciderConfig;
    if (patch.selectorConfig !== undefined) m.selectorConfig = patch.selectorConfig;
    if (patch.circuitBehavior !== undefined) m.circuitBehavior = patch.circuitBehavior;
    this.circuitNetwork.markDirty();
    this.topologyRevision++;
    return true;
  }

  public setLogisticChestConfigAt(gx: number, gz: number, config: LogisticChestConfig): boolean {
    const m = this.getMachineAt(gx, gz);
    if (!m) return false;
    m.logisticConfig = config;
    this.topologyRevision++;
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
    return this.botNetwork.applyUpgradePlanner(
      this.machineStepList,
      Math.min(minGx, maxGx),
      Math.min(minGz, maxGz),
      Math.max(minGx, maxGx),
      Math.max(minGz, maxGz),
      mappings
    );
  }

  public equipArmor(armorId: ArmorVariantId | null): boolean {
    if (armorId === null) {
      if (this.equipmentGrid.armorId) {
        this.addPocketItem(this.equipmentGrid.armorId, 1);
      }
      for (let i = 0; i < this.equipmentGrid.modules.length; i++) {
        this.addPocketItem(this.equipmentGrid.modules[i].id, 1);
      }
      this.equipmentGrid.armorId = null;
      this.equipmentGrid.modules.length = 0;
      this.equipmentGrid.storedEnergyMj = 0;
      stepPersonalEquipmentGrid(this.equipmentGrid, 0, this.solarOutput01, this.equipmentEffects);
      return true;
    }
    if (!this.freeBuildMode) {
      if (this.getPocketItemCount(armorId) < 1) return false;
      this.consumePocketItem(armorId, 1);
    }
    if (this.equipmentGrid.armorId) {
      this.addPocketItem(this.equipmentGrid.armorId, 1);
    }
    // Refund any modules that no longer fit if swapping to a smaller grid
    const prevModules = this.equipmentGrid.modules.splice(0);
    this.equipmentGrid.armorId = armorId;
    for (let i = 0; i < prevModules.length; i++) {
      const mod = prevModules[i];
      if (canPlaceEquipmentInGrid(this.equipmentGrid, mod.id, mod.x, mod.y)) {
        this.equipmentGrid.modules.push(mod);
      } else {
        this.addPocketItem(mod.id, 1);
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

  public removeEquipmentModule(x: number, y: number): EquipmentItemId | null {
    const idx = this.equipmentGrid.modules.findIndex((m) => m.x === x && m.y === y);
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
    const restored = Math.max(0, 100 - prev);
    m.integrity = 100;
    m.overclockTimer = 30.0;
    this.score += 10;
    return { ok: true, restored, overclockSec: 30.0 };
  }

  public getRoboportFleetCount(m: CapytorioMachine): number {
    if (m.variantItemId !== 'roboport') return 0;
    const stored =
      (m.outputBuffer.logistic_robot ?? 0) + (m.outputBuffer.construction_robot ?? 0);
    const pocket =
      this.getPocketItemCount('logistic_robot') + this.getPocketItemCount('construction_robot');
    // Always maintain 2 ambient station drones on a placed Roboport, scaling up to 6 with crafted bots
    return Math.min(6, Math.max(2, stored + pocket));
  }

  /**
   * Factorio `Shift + Right-Click` Entity Settings Copy.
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
    if (m.type === 'assembler') {
      const rec = m.recipeId ? RECIPE_BY_ID.get(m.recipeId) : null;
      const label = rec ? `Assembler · ${rec.name}` : 'Assembler Settings';
      this.entitySettingsClipboard = {
        sourceType: 'assembler',
        sourceLabel: label,
        recipeId: m.recipeId,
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
        sourceLabel: label,
        splitterInputPriority: m.splitterInputPriority ?? 'none',
        splitterOutputPriority: m.splitterOutputPriority ?? 'none',
        splitterFilterItem: m.splitterFilterItem ?? null,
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
        sourceLabel: label,
        inserterFilterMode: m.inserterFilterMode ?? 'whitelist',
        inserterFilters: m.inserterFilters ? [...m.inserterFilters] : [],
        inserterStackLimit: m.inserterStackLimit ?? null,
      };
      return { ok: true, label };
    }
    if (isCapytorioStorageChest(m)) {
      const slots = m.chestSlotLimit ?? getCapytorioChestSlotCount(m.variantItemId);
      const label = `Chest · ${slots} slots`;
      this.entitySettingsClipboard = {
        sourceType: 'chest',
        sourceLabel: label,
        chestSlotLimit: m.chestSlotLimit ?? null,
      };
      return { ok: true, label };
    }
    return { ok: false, reason: `${CAPYTORIO_MACHINE_SPECS[m.type].shortName} has no copyable settings` };
  }

  /**
   * Factorio `Shift + Left-Click` Entity Settings Paste.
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
    if (m.type !== clip.sourceType) {
      return {
        ok: false,
        reason: `Copied ${clip.sourceType} settings cannot paste onto ${m.type}`,
      };
    }
    if (m.type === 'assembler' && clip.recipeId) {
      const applied = this.setAssemblerRecipeAt(m.gx, m.gz, clip.recipeId);
      return applied
        ? { ok: true, label: clip.sourceLabel }
        : { ok: false, reason: 'Recipe is not unlocked yet' };
    }
    if (m.type === 'splitter') {
      this.setSplitterConfigAt(m.gx, m.gz, {
        inputPriority: clip.splitterInputPriority ?? 'none',
        outputPriority: clip.splitterOutputPriority ?? 'none',
        filterItem: clip.splitterFilterItem ?? null,
      });
      return { ok: true, label: clip.sourceLabel };
    }
    if (isCapytorioFunctionalInserter(m)) {
      this.setInserterConfigAt(m.gx, m.gz, {
        filterMode: clip.inserterFilterMode ?? 'whitelist',
        filters: clip.inserterFilters ? [...clip.inserterFilters] : [],
        stackLimit: clip.inserterStackLimit ?? null,
      });
      return { ok: true, label: clip.sourceLabel };
    }
    if (isCapytorioStorageChest(m)) {
      this.setChestSlotLimitAt(m.gx, m.gz, clip.chestSlotLimit ?? null);
      return { ok: true, label: clip.sourceLabel };
    }
    return { ok: false, reason: 'This building variant does not accept pasted settings' };
  }

  public demolishAt(gx: number, gz: number): CapytorioMachineType | null {
    const m = this.getMachineAt(gx, gz);
    if (!m) {
      // Fallback demolition for Smart-Rail-Planner tracks/ramps/supports, rolling stock, and vehicles
      const removedVeh = this.railNetwork.removeVehicleAtTile(gx, gz);
      if (removedVeh) {
        this.addPocketItem(removedVeh.kind, 1);
        for (const [k, v] of Object.entries(removedVeh.trunk) as Array<[CapytorioItemId, number]>) {
          if (v > 0) this.addPocketItem(k, v);
        }
        for (const [k, v] of Object.entries(removedVeh.fuelInventory) as Array<[CapytorioItemId, number]>) {
          if (v > 0) this.addPocketItem(k, v);
        }
        if (removedVeh.ammoItem && removedVeh.ammoCount > 0) {
          this.addPocketItem(removedVeh.ammoItem, removedVeh.ammoCount);
        }
        this.topologyRevision++;
        return 'chest';
      }
      const removedCar = this.railNetwork.removeTrainCarAtTile(gx, gz);
      if (removedCar) {
        this.addPocketItem(removedCar.kind, 1);
        for (const [k, v] of Object.entries(removedCar.cargo) as Array<[CapytorioItemId, number]>) {
          if (v > 0) this.addPocketItem(k, v);
        }
        for (const [k, v] of Object.entries(removedCar.fuelInventory) as Array<[CapytorioItemId, number]>) {
          if (v > 0) this.addPocketItem(k, v);
        }
        this.topologyRevision++;
        return 'chest';
      }
      if (this.railNetwork.removeSignalByMachineOrTile(gx, gz)) {
        this.addPocketItem('rail_signal', 1);
        this.topologyRevision++;
        return 'chest';
      }
      if (this.railNetwork.removeStopByMachineOrTile(gx, gz)) {
        this.addPocketItem('train_stop', 1);
        this.topologyRevision++;
        return 'chest';
      }
      if (this.railNetwork.removeRailRamp(gx, gz)) {
        this.addPocketItem('rail_ramp', 1);
        this.topologyRevision++;
        return 'chest';
      }
      if (this.railNetwork.removeRailSupport(gx, gz)) {
        this.addPocketItem('rail_support', 1);
        this.topologyRevision++;
        return 'chest';
      }
      if (this.railNetwork.removeRailAt(gx, gz)) {
        this.addPocketItem('rail', 1);
        this.topologyRevision++;
        return 'chest';
      }
      if (this.railNetwork.removeGhostRailAt(gx, gz)) {
        this.topologyRevision++;
        return 'chest';
      }
      return null;
    }
    const anchorKey = tileKey(m.gx, m.gz);
    const beforeSnap = this.snapshotMachineForUndo(m);
    const refundItemId = m.variantItemId ?? CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[m.type];
    const resolved = resolveCapytorioPlaceableSpec(refundItemId);
    // 100% friendly refund of building item + buffered items + belt items
    this.addPocketItem(refundItemId, 1);
    for (const [k, v] of Object.entries(m.inputBuffer) as Array<[CapytorioItemId, number]>) {
      if (v > 0) this.addPocketItem(k, v);
    }
    for (const [k, v] of Object.entries(m.outputBuffer) as Array<[CapytorioItemId, number]>) {
      if (v > 0) this.addPocketItem(k, v);
    }
    for (let i = 0; i < m.beltItems.length; i++) {
      this.addPocketItem(m.beltItems[i].item, 1);
    }
    if (m.holdingItem) {
      this.addPocketItem(m.holdingItem, 1);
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
    if (m.variantItemId === 'rail') {
      this.railNetwork.removeRailAt(m.gx, m.gz);
    } else if (m.variantItemId === 'rail_support') {
      this.railNetwork.removeRailSupport(m.gx, m.gz);
    } else if (m.variantItemId === 'rail_ramp') {
      this.railNetwork.removeRailRamp(m.gx, m.gz);
    } else if (m.variantItemId === 'rail_signal' || m.variantItemId === 'rail_chain_signal') {
      this.railNetwork.removeSignalByMachineOrTile(m.gx, m.gz, m.id);
    } else if (m.variantItemId === 'train_stop') {
      this.railNetwork.removeStopByMachineOrTile(m.gx, m.gz, m.id);
    } else if (m.variantItemId === 'car' || m.variantItemId === 'tank' || m.variantItemId === 'spidertron') {
      const veh = this.railNetwork.vehicles.find((v) => v.machineId === m.id);
      if (veh) this.railNetwork.removeVehicle(veh.id);
    } else if (
      m.variantItemId === 'locomotive' ||
      m.variantItemId === 'cargo_wagon' ||
      m.variantItemId === 'fluid_wagon'
    ) {
      this.railNetwork.removeTrainCarByMachineId(m.id);
    }
    if (this.inspectedKey === anchorKey) this.inspectedKey = null;
    if (this.lastRotatedBeltKey === anchorKey) this.lastRotatedBeltKey = null;
    if (this.inspectedTile && this.inspectedTile.gx === gx && this.inspectedTile.gz === gz) {
      this.inspectedTile = { gx, gz };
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
    if (
      !canReplaceChest &&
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
    if (isReverse180 && m.beltItems.length > 0) {
      for (let i = 0; i < m.beltItems.length; i++) {
        const bi = m.beltItems[i];
        bi.lane = bi.lane === 0 ? 1 : 0;
        const flipped = 1 - bi.progress;
        bi.progress = flipped < 0 ? 0 : flipped > 1 ? 1 : flipped;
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
      this.selectedDir = targetDir;

      const existingM = this.getMachineAt(step.gx, step.gz);
      let stepHasBelt = false;

      if (existingM) {
        if (existingM.type === 'belt') {
          stepHasBelt = true;
          if (this.setBeltDirectionAt(step.gx, step.gz, targetDir)) {
            reorientedDelta++;
            session.reorientedCount++;
            changedTiles.push({ gx: step.gx, gz: step.gz, kind: 'reorient' });
          }
        }
      } else if (session.allowPlace) {
        // Check if we crossed one or more obstacle tiles along this axis and can auto-jump with Underground belts!
        let jumpedUnderground = false;
        if (
          session.autoUnderground !== false &&
          activeFlowMode === 'forward' &&
          beltJumpMap &&
          this.canFootprintFit(step.gx, step.gz, 1, 1)
        ) {
          const backDx = -DIR_DX[step.travelDir];
          const backDz = -DIR_DZ[step.travelDir];
          const behindM = this.getMachineAt(step.gx + backDx, step.gz + backDz);
          const behindIsWater = isCapytorioWaterTerrain(
            sampleCapytorioTerrain(step.gx + backDx, step.gz + backDz)
          );
          const behindIsObstacle =
            behindIsWater ||
            Boolean(behindM && behindM.type !== 'belt' && behindM.type !== 'tunnel') ||
            Boolean(
              behindM &&
                behindM.type === 'belt' &&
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
                  canPlaceEntry: () => true,
                  canPlaceExit: (ex, ez) => this.canFootprintFit(ex, ez, 1, 1),
                });
                if (jump) {
                  // Demolish the pre-obstacle straight belt (100% refund) and install matched entry+exit tunnels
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
                  const rExit = this.placeMachine(
                    jump.undergroundToolId,
                    jump.exitGx,
                    jump.exitGz,
                    jump.exitDir
                  );
                  if (rEntry.ok && rExit.ok) {
                    stepHasBelt = true;
                    jumpedUnderground = true;
                    placedDelta += 2;
                    session.placedCount += 2;
                    changedTiles.push(
                      { gx: jump.entryGx, gz: jump.entryGz, kind: 'place' },
                      { gx: jump.exitGx, gz: jump.exitGz, kind: 'place' }
                    );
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
            changedTiles.push({ gx: step.gx, gz: step.gz, kind: 'place' });
          }
        }
      }

      if (
        stepHasBelt &&
        activeFlowMode === 'forward' &&
        session.lastTravelDir !== null &&
        step.travelDir !== session.lastTravelDir
      ) {
        if (this.setBeltDirectionAt(prevGx, prevGz, targetDir)) {
          reorientedDelta++;
          session.reorientedCount++;
          changedTiles.push({ gx: prevGx, gz: prevGz, kind: 'reorient' });
        }
      }

      session.cursorGx = step.gx;
      session.cursorGz = step.gz;
      session.lastTravelDir = step.travelDir;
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
    const startBeltDir = startM && startM.type === 'belt' ? startM.dir : null;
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
   * - Chains automatically to a fresh underground pair when dragging straight past `maxSpan + 1`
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

    // 2. Chain to a fresh underground pair if dragging straight past maxSpan + 1
    if (
      session.travelDir !== null &&
      travelDir === session.travelDir &&
      spanDist > session.maxSpan + 1 &&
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

    // 3. Slide exit hood to targetDist along straight axis (clamped to maxSpan + 1)
    const targetDist = Math.min(spanDist, session.maxSpan + 1);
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
      flipped: m.flipped ? true : undefined,
      recipeId: m.recipeId,
      recipeQuality: m.recipeQuality,
      splitterInputPriority: m.splitterInputPriority,
      splitterOutputPriority: m.splitterOutputPriority,
      splitterFilterItem: m.splitterFilterItem,
      inserterFilterMode: m.inserterFilterMode,
      inserterFilters: m.inserterFilters ? [...m.inserterFilters] : undefined,
      inserterStackLimit: m.inserterStackLimit,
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
      beltItems: m.beltItems.map((bi) => ({ ...bi })),
      holdingItem: m.holdingItem,
    };
  }

  public beginHistoryBatch(label: string): void {
    if (this.isReplayingHistory || this.activeHistoryBatch) return;
    this.activeHistoryBatch = { label, deltas: [] };
  }

  public commitHistoryBatch(labelOverride?: string): void {
    if (!this.activeHistoryBatch) return;
    const batch = this.activeHistoryBatch;
    this.activeHistoryBatch = null;
    if (batch.deltas.length === 0) return;
    this.pushHistoryEntry({
      label: labelOverride ?? batch.label,
      deltas: batch.deltas,
    });
  }

  private pushHistoryEntry(entry: CapytorioHistoryEntry): void {
    if (entry.deltas.length === 0) return;
    this.undoStack.push(entry);
    if (this.undoStack.length > MAX_CAPYTORIO_UNDO_HISTORY) {
      this.undoStack.shift();
    }
    this.redoStack.length = 0;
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
      CapytorioMachineUndoSnapshot,
      | 'flipped'
      | 'recipeId'
      | 'recipeQuality'
      | 'splitterInputPriority'
      | 'splitterOutputPriority'
      | 'splitterFilterItem'
      | 'inserterFilterMode'
      | 'inserterFilters'
      | 'inserterStackLimit'
      | 'chestSlotLimit'
      | 'manualDepositHold'
      | 'constantConfig'
      | 'arithmeticConfig'
      | 'deciderConfig'
      | 'selectorConfig'
      | 'circuitBehavior'
      | 'logisticConfig'
    >
  ): void {
    const mToolId = m.variantItemId ?? CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[m.type];
    if (canCapytorioToolFlip(mToolId)) {
      m.flipped = snap.flipped ? true : undefined;
    }
    if (m.type === 'assembler' && snap.recipeId) {
      m.recipeId = snap.recipeId;
    }
    if (snap.recipeQuality !== undefined) {
      m.recipeQuality = snap.recipeQuality;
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
    if (circuitTouched) {
      this.circuitNetwork.markDirty();
    }
  }

  private reinstallModulesFromPocket(
    m: CapytorioMachine,
    modules?: ReadonlyArray<CapytorioItemId>
  ): number {
    if (!modules || modules.length === 0) return 0;
    const limit = this.getMachineModuleSlotLimit(m);
    if (limit <= 0) return 0;
    if (!m.modules) m.modules = [];
    let installed = 0;
    for (let i = 0; i < modules.length && m.modules.length < limit; i++) {
      const modId = modules[i];
      if (!isCapytorioModuleItem(modId)) continue;
      if (
        m.variantItemId === 'beacon' &&
        (modId.startsWith('productivity_') || modId.startsWith('quality_'))
      ) {
        continue;
      }
      const consumed = this.consumePocketItem(modId, 1);
      if (consumed || this.freeBuildMode) {
        m.modules.push(modId);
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
      this.consumePocketItem(snap.holdingItem, 1);
      placed.machine.holdingItem = snap.holdingItem;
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
  }

  public clearClipboard(): void {
    this.clipboardToolState = 'off';
    this.pasteAnchor = null;
    // End active cut session, while keeping copied selections remembered in clipboard & library
    if (this.clipboard?.mode === 'cut') {
      this.clipboard = null;
    }
    this.previewSelectedKeys.clear();
    this.undoCutSnapshot.length = 0;
  }

  public activateLastBlueprint(): boolean {
    this.pasteAnchor = null;
    if (this.clipboard && this.clipboard.entries.length > 0) {
      this.clipboardToolState = 'paste';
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
          // Ensure the one-click Starter Mall demo works cleanly on any Factorio Nauvis seed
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

  public previewSelectionBox(gxA: number, gzA: number, gxB: number, gzB: number): number {
    this.previewSelectedKeys.clear();
    const list = this.selectMachinesInBox(gxA, gzA, gxB, gzB);
    for (let i = 0; i < list.length; i++) {
      this.previewSelectedKeys.add(tileKey(list[i].gx, list[i].gz));
    }
    return list.length;
  }

  public previewSelectionPolygon(points: ReadonlyArray<{ gx: number; gz: number }>): number {
    this.previewSelectedKeys.clear();
    const list = this.selectMachinesInPolygon(points);
    for (let i = 0; i < list.length; i++) {
      this.previewSelectedKeys.add(tileKey(list[i].gx, list[i].gz));
    }
    return list.length;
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
        flipped: m.flipped ? true : undefined,
        recipeId: m.recipeId,
        recipeQuality: m.recipeQuality,
        splitterInputPriority: m.splitterInputPriority,
        splitterOutputPriority: m.splitterOutputPriority,
        splitterFilterItem: m.splitterFilterItem,
        inserterFilterMode: m.inserterFilterMode,
        inserterFilters: m.inserterFilters ? [...m.inserterFilters] : undefined,
        inserterStackLimit: m.inserterStackLimit,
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
      });
      if (mode === 'cut') {
        this.undoCutSnapshot.push(this.snapshotMachineForUndo(m));
      }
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
    this.clipboard = {
      mode,
      entries,
      canUndoCut: mode === 'cut' && this.undoCutSnapshot.length > 0,
      blueprintId: savedBp.id,
      label: savedBp.label,
    };
    this.clipboardToolState = 'paste';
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
      this.selectedTool = toolId;
      this.selectedDir = existing.dir;
      this.selectedFlipped = canCapytorioToolFlip(toolId) ? Boolean(existing.flipped) : false;
      this.inspectedKey = tileKey(existing.gx, existing.gz);
      this.inspectedTile = { gx: existing.gx, gz: existing.gz };
      if (existing.type === 'assembler' && existing.recipeId) {
        this.selectedRecipeId = existing.recipeId;
      }
      if (toolId !== 'rail') {
        this.railNetwork.cancelRailGhostPlanner();
      }
      this.recordRecentTool(toolId);
      return {
        tool: toolId,
        picked: true,
        copiedRecipeId: existing.recipeId,
      };
    }
    if (
      this.railNetwork.rails.has(railNodeKey(gx, gz, 'ground')) ||
      this.railNetwork.rails.has(railNodeKey(gx, gz, 'elevated')) ||
      this.railNetwork.ghostRails.has(railNodeKey(gx, gz, 'ground')) ||
      this.railNetwork.ghostRails.has(railNodeKey(gx, gz, 'elevated'))
    ) {
      this.selectedTool = 'rail';
      this.recordRecentTool('rail');
      return { tool: 'rail', picked: true };
    }
    this.selectedTool = 'mine';
    this.railNetwork.cancelRailGhostPlanner();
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
    const m = this.getMachineAt(gx, gz);
    if (!m || !isCapytorioStorageChest(m)) return 0;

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
        ? Math.max(1, Math.floor(maxAmount))
        : stackSize;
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
    if (this.inspectedTile?.gx === m.gx && this.inspectedTile?.gz === m.gz) {
      this.inspectTileAt(m.gx, m.gz);
    }
    return move;
  }

  /**
   * Withdraws `itemId` from a storage chest (`outputBuffer`) back into player pocket inventory.
   */
  public withdrawChestItemToPocket(
    gx: number,
    gz: number,
    itemId: CapytorioItemId,
    maxAmount?: number
  ): number {
    if (!itemId || isCapytorioFluidId(itemId)) return 0;
    const m = this.getMachineAt(gx, gz);
    if (!m || !isCapytorioStorageChest(m)) return 0;

    const stored = Math.max(0, Math.floor(m.outputBuffer[itemId] ?? 0));
    if (stored <= 0) return 0;

    const stackSize = getCapytorioItemStackSize(itemId);
    const requested =
      typeof maxAmount === 'number' && Number.isFinite(maxAmount)
        ? Math.max(1, Math.floor(maxAmount))
        : stackSize;
    const take = Math.min(stored, requested);
    if (take <= 0) return 0;

    const remaining = stored - take;
    if (remaining <= 0) {
      delete m.outputBuffer[itemId];
    } else {
      m.outputBuffer[itemId] = remaining;
    }
    this.addPocketItem(itemId, take);
    if (this.inspectedTile?.gx === m.gx && this.inspectedTile?.gz === m.gz) {
      this.inspectTileAt(m.gx, m.gz);
    }
    return take;
  }

  public insertPocketFuelToBurner(gx: number, gz: number, maxAmount: number = 5): number {
    return this.insertPocketFuelToGenerator(gx, gz, maxAmount);
  }

  /**
   * Zero-friction manual input loading (Ctrl-Click style): feeds matching ingredients
   * or fuel from pocket into Furnace, Assembler, Boiler, Generator, Burner Drill/Inserter, or Lab.
   */
  public insertPocketInputsForMachine(
    gx: number,
    gz: number,
    batches: number = 4,
    preferredItemId?: CapytorioItemId
  ): number {
    const m = this.getMachineAt(gx, gz);
    if (!m) return 0;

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
        const cur = m.inputBuffer[sciId] ?? 0;
        const cap = this.getMachineManualInputSlotCap(m, sciId);
        const take = Math.min(
          this.getPocketItemCount(sciId),
          batches,
          Math.max(0, cap - cur)
        );
        if (take > 0 && this.consumePocketItem(sciId, take)) {
          m.inputBuffer[sciId] = cur + take;
          transferred += take;
        }
      }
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
   * Collects all output buffer items (or belt items) from a specific inspected machine into pocket.
   * When invoked on the Landing Pad at (0, 0) with no machine on top, collects from the Landing Pad chest.
   */
  public takeMachineOutputsToPocket(gx: number, gz: number): number {
    const m = this.getMachineAt(gx, gz);
    if (!m) {
      if (this.isLandingPadTile(gx, gz)) {
        return this.takeLandingPadItemsToPocket();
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
        this.addPocketItem(m.beltItems[i].item, 1);
        taken += 1;
      }
      m.beltItems.length = 0;
    }
    if (isCapytorioStorageChest(m) && taken > 0) {
      m.manualDepositHold = false;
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
        this.addPocketItem(itemId, 1);
        counts.set(itemId, (counts.get(itemId) ?? 0) + 1);
        total++;
      }
      m.beltItems.length = 0;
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

    if (
      total > 0 &&
      (this.inspectedKey === tileKey(gx, gz) ||
        (this.inspectedTile?.gx === gx && this.inspectedTile?.gz === gz))
    ) {
      this.inspectTileAt(gx, gz);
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
  public launchRocketManual(callbacks?: CapytorioStepCallbacks): {
    ok: boolean;
    reason?: string;
    rocketLaunches: number;
  } {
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
      (this.pocketItems.crude_oil ?? 0) +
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
      (this.pocketItems.crude_oil ?? 0) +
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
    if (!tech) return 0;
    let fed = 0;
    for (const [itemId, reqCount] of Object.entries(tech.cost) as Array<[CapytorioItemId, number]>) {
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
            }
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
      if (exitM && exitM.type === 'tunnel' && exitM.dir === m.dir) {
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
    this.beaconStepList.length = 0;
    this.machineByIdMap.clear();
    for (const m of this.machines.values()) {
      this.machineStepList.push(m);
      this.machineByIdMap.set(m.id, m);
      if (m.variantItemId === 'beacon') {
        this.beaconStepList.push(m);
      }
    }
    this.machineListDirty = false;
  }

  public ensureFluidNetworkSynced(): void {
    this.ensureMachineList();
    if (
      this.topologyRevision !== this.lastFluidTopologyRevision ||
      this.fluidNetwork.isDirty()
    ) {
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

    this.electricNetwork.step(
      dt,
      this.machineStepList,
      genBonus,
      this.solarOutput01,
      this.getMachinePowerDemandMult,
      this.ufoDockedOnLandingPad
    );

    this.powerSupplyMw = Math.round(this.electricNetwork.summarySupplyMw * 100) / 100;
    this.powerDemandMw = Math.round(this.electricNetwork.summaryDemandMw * 100) / 100;
    this.powerEfficiency = Math.round(this.electricNetwork.summarySatisfaction01 * 1000) / 1000;
    this.unpoweredMachineCount = this.electricNetwork.unpoweredMachineCount;
    this.lastPowerTopologyRevision = this.topologyRevision;
    this.lastPowerBiofluxUnlocked = biofluxUnlocked;
    this.lastActiveGeneratorCount = activeGenerators;
    this.powerDirty = false;
  }

  private tryAcceptItemIntoTarget(
    target: CapytorioMachine,
    item: CapytorioItemId,
    fromGx: number,
    fromGz: number,
    preferredLane?: 0 | 1,
    initialProgress?: number,
    isInserterDrop: boolean = false
  ): boolean {
    if (target.type === 'splitter') {
      const maxSplitterItems = CAPYTORIO_BELT_MAX_ITEMS_PER_TILE * 2;
      if (target.beltItems.length >= maxSplitterItems) return false;
      // Enforce splitter input priority (left/right) when prioritized feeder belt has ready items
      const inPrio = target.splitterInputPriority;
      if (inPrio === 'left' || inPrio === 'right') {
        const ports = this.getSplitterPortsScratch(target);
        const tDx = DIR_DX[target.dir];
        const tDz = DIR_DZ[target.dir];
        const prioInGx = (inPrio === 'left' ? ports.leftGx : ports.rightGx) - tDx;
        const prioInGz = (inPrio === 'left' ? ports.leftGz : ports.rightGz) - tDz;
        const isFromPrio = fromGx === prioInGx && fromGz === prioInGz;
        if (!isFromPrio && target.beltItems.length >= 2) {
          const prioBelt = this.getMachineAt(prioInGx, prioInGz);
          if (prioBelt && (prioBelt.type === 'belt' || prioBelt.type === 'tunnel' || prioBelt.type === 'splitter')) {
            for (let pi = 0; pi < prioBelt.beltItems.length; pi++) {
              if (prioBelt.beltItems[pi].progress >= 0.65) {
                return false;
              }
            }
          }
        }
      }
      target.beltItems.push({
        uid: this.nextBeltItemUid++,
        item,
        progress: 0.35,
        lane: preferredLane === 1 ? 1 : 0,
        squish: 0,
        edgeProgress: 0,
      });
      return true;
    }

    if (target.type === 'belt' || target.type === 'tunnel') {
      if (target.beltItems.length >= CAPYTORIO_BELT_MAX_ITEMS_PER_TILE) return false;
      const tDx = DIR_DX[target.dir];
      const tDz = DIR_DZ[target.dir];
      const relX = fromGx - target.gx;
      const relZ = fromGz - target.gz;
      // Reject head-on belt-to-belt feed into the front exit of an opposing belt
      if (!isInserterDrop && target.type === 'belt' && relX === tDx && relZ === tDz) {
        return false;
      }
      const rightDx = -tDz;
      const rightDz = tDx;

      const isInlineBehind = relX === -tDx && relZ === -tDz;
      const isLeftSide = relX === -rightDx && relZ === -rightDz;
      const isRightSide = relX === rightDx && relZ === rightDz;

      const targetCurve = target.type === 'belt' ? getBeltCurveShape(this.occupancyGrid, target) : 'straight';
      const isCurveEntry =
        (targetCurve === 'curve_from_left' && isLeftSide) ||
        (targetCurve === 'curve_from_right' && isRightSide);
      const isContinuousEntry = target.type === 'belt' && (isInlineBehind || isCurveEntry);

      let primaryLane: 0 | 1;
      if (isInserterDrop && (isLeftSide || isRightSide)) {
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
            });
            return true;
          }
          continue;
        }

        let chosenProgress = -1;
        for (let c = 0; c <= laneCap; c++) {
          let cand: number;
          if (c === 0) {
            cand = 0.45;
            if (cand > endFlushProg + 1e-4) continue;
          } else {
            cand = endFlushProg - (c - 1) * minGapProg;
            if (cand > 0.55 || cand < 0.01) continue;
          }
          let blocked = false;
          for (let i = 0; i < target.beltItems.length; i++) {
            const existing = target.beltItems[i];
            if ((existing.lane ?? 0) !== lane) continue;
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

        if (chosenProgress >= 0) {
          target.beltItems.push({
            uid: this.nextBeltItemUid++,
            item,
            progress: chosenProgress,
            lane,
            squish: 0,
            edgeProgress: 0,
          });
          return true;
        }
      }
      return false;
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
      return true;
    }

    if (target.type === 'furnace') {
      if (target.variantItemId === 'recycler') {
        const baseId = decodeQualityItemKey(item, _decodeKeyScratch).itemId;
        if (isCapytorioFluidId(baseId)) return false;
        const cur = target.inputBuffer[item] ?? 0;
        if (cur >= this.getMachineAutoInsertInputCap(target, item)) return false;
        target.inputBuffer[item] = cur + 1;
        return true;
      }
      if (isCapytorioBurnerMachine(target) && isCapytorioChemicalFuelItem(item)) {
        if (getCapytorioInserterFuelRemainingCapacity(target, target.inputBuffer, item) > 0) {
          target.inputBuffer[item] = (target.inputBuffer[item] ?? 0) + 1;
          return true;
        }
      }
      const decoded = decodeQualityItemKey(item, _decodeKeyScratch);
      const spec = getCapytorioSmeltSpec(decoded.itemId);
      if (!spec || !this.isRecipeUnlocked(spec.recipeId)) return false;
      const cur = target.inputBuffer[item] ?? 0;
      if (cur >= this.getMachineAutoInsertInputCap(target, item)) return false;
      target.inputBuffer[item] = cur + 1;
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
      if (!needed) return false;
      const cur = target.inputBuffer[item] ?? 0;
      if (cur >= this.getMachineAutoInsertInputCap(target, item)) return false;
      target.inputBuffer[item] = cur + 1;
      return true;
    }

    if (target.variantItemId === 'nuclear_reactor') {
      if (item !== 'uranium_fuel_cell') return false;
      if (getCapytorioInserterFuelRemainingCapacity(target, target.inputBuffer, item) <= 0) return false;
      target.inputBuffer[item] = (target.inputBuffer[item] ?? 0) + 1;
      return true;
    }

    if (isCapytorioBurnerMachine(target) || isCapytorioFuelGenerator(target)) {
      if (getCapytorioInserterFuelRemainingCapacity(target, target.inputBuffer, item) <= 0) {
        return false;
      }
      target.inputBuffer[item] = (target.inputBuffer[item] ?? 0) + 1;
      return true;
    }

    if (isCapytorioResearchLab(target)) {
      const meta = getCapytorioItemMeta(item);
      if (meta.category !== 'science') return false;
      const cur = target.inputBuffer[item] ?? 0;
      if (cur >= this.getMachineAutoInsertInputCap(target, item)) return false;
      target.inputBuffer[item] = cur + 1;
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

    for (const itemId in tech.cost) {
      if (!Object.prototype.hasOwnProperty.call(tech.cost, itemId)) continue;
      const reqCount = tech.cost[itemId] ?? 0;
      if ((this.techDelivered[itemId] ?? 0) < reqCount) {
        return;
      }
    }

    // Completed tech!
    this.unlockedTechs.add(tech.id);
    this.techDelivered = {};
    this.score += 150;
    let isRocketLaunch = false;

    if (tech.id === 'automation') {
      this.addPocketItem('electric_mining_drill', 2);
      this.addPocketItem('transport_belt', 8);
    } else if (tech.id === 'rocket_part_productivity') {
      this.rocketLaunches += 1;
      isRocketLaunch = true;
    }

    callbacks?.onTechCompleted?.(
      tech.id,
      tech.name,
      tech.rewardDna,
      tech.rewardCoins,
      isRocketLaunch
    );

    if (!tech.repeatable) {
      // Auto-select next available tech for zero-friction flow
      let nextTech: CapytorioTechId | null = null;
      for (let i = 0; i < CAPYTORIO_TECHS.length; i++) {
        if (this.isTechAvailable(CAPYTORIO_TECHS[i].id)) {
          nextTech = CAPYTORIO_TECHS[i].id;
          break;
        }
      }
      this.activeTechId = nextTech;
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
            srcM.beltItems.splice(bi, 1);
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
    this.ensureMachineList();
    this.stepCraftingQueue(clampedDt, callbacks);
    if (this.activeTechId && this.hasAnyTechDelivered()) {
      this.checkAndCompleteActiveTech(callbacks);
    }

    // Ignite Boilers and legacy non-steam fuel generators before heat & fluid steps
    // (Nuclear Reactor and Heating Tower fuel burning is handled directly inside heatNetwork.step()).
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
      this.drawHeatForExchangerFn
    );
    // Decrement Boiler fuel strictly proportional to actual steam boiled (idle boilers conserve fuel)
    for (let i = 0; i < this.machineStepList.length; i++) {
      const m = this.machineStepList[i];
      if (m.type === 'boiler' && m.variantItemId !== 'heating_tower' && m.fuelTimer > 0) {
        const load01 = m.lastBoilerLoad01 ?? 0;
        if (load01 > 0) {
          m.fuelTimer = Math.max(0, m.fuelTimer - clampedDt * load01);
        }
      }
    }
    this.recomputePowerMetrics(clampedDt);
    this.fluidNetwork.consumeSteamForElectricLoad(this.getGeneratorLoad01Fn);

    // Step Circuit Network (1-tick double-buffered Int32 signals, combinators, radar bus, lamp RGB)
    this.circuitNetwork.stepTick(this.machineStepList);
    // Step Logistic & Construction Bot Network (SoA zero-allocation flight solver)
    this.botNetwork.step(clampedDt, this.machineStepList, this.botStepCallbacks);
    // Step Personal Equipment Grid (portable solar/fission, batteries, exoskeleton, belt immunity, personal roboports)
    stepPersonalEquipmentGrid(this.equipmentGrid, clampedDt, this.solarOutput01, this.equipmentEffects);
    // Step 16-Direction Railways, Block/Chain Signals, Automated Trains & Drivable Vehicles
    this.railNetwork.step(clampedDt, this.railStepCallbacks);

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

    for (let i = 0; i < this.machineStepList.length; i++) {
      const m = this.machineStepList[i];
      if ((m.overclockTimer ?? 0) > 0) {
        m.overclockTimer = Math.max(0, (m.overclockTimer ?? 0) - clampedDt);
      }
      const mPower = doesCapytorioMachineRequireElectricPower(m)
        ? (m.powerSatisfaction01 ?? 0)
        : 1.0;
      const craftRate = baseCraftRate * mPower;
      const mTierMult = m.tierMult ?? 1.0;
      const fGx = m.gx + DIR_DX[m.dir];
      const fGz = m.gz + DIR_DZ[m.dir];
      const frontTarget = this.getMachineAt(fGx, fGz);

      if (m.type === 'drill') {
        if (m.variantItemId === 'offshore_pump' || m.variantItemId === 'pumpjack') {
          // Offshore pumps (Water) and Pumpjacks (Crude oil) output directly into their connected fluid segments
          m.craftProgress = m.variantItemId === 'offshore_pump' || mPower > 0 ? (m.craftProgress + clampedDt * 0.5) % 1 : 0;
        } else {
          const fp = this.getMachineFootprint(m);
          const oreTile = this.findFirstOreInFootprint(m.gx, m.gz, fp.width, fp.height, 'solid');
          m.depleted = !oreTile;
          const bufferedOut = this.countMapValues(m.outputBuffer);
          const circuitOk = m.circuitEnabled !== false;
          const needsAcid =
            oreTile?.resource === 'uranium_ore' && m.variantItemId === 'electric_mining_drill';
          const hasAcid =
            !needsAcid ||
            this.fluidNetwork.hasMachineFluidIngredients(m.id, CapytorioFactoryEngine.URANIUM_ACID_REQ);
          if (oreTile && circuitOk && hasAcid && bufferedOut < CAPYTORIO_DRILL_OUTPUT_CAP) {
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
                const drainMult = getCapytorioQualityInfo(m.quality).miningDrillDrainMultiplier;
                const shouldDeplete = drainMult >= 0.999 || Math.random() < drainMult;
                const mined = shouldDeplete
                  ? this.depleteOreAt(oreTile.gx, oreTile.gz, 1)
                  : oreTile.resource;
                if (mined) {
                  const outQuality =
                    mods.qualityBonus > 0
                      ? rollCapytorioQualityUpgrade('normal', mods.qualityBonus, maxUnlockedQuality)
                      : 'normal';
                  const outKey = encodeQualityItemKey(mined, outQuality);
                  m.outputBuffer[outKey] = (m.outputBuffer[outKey] ?? 0) + 1;
                  this.totalProduced += 1;
                  this.score += 1;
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
          const eject = this.getMachineFrontEjectTileScratch(m);
          const ejectTarget = this.getMachineAt(eject.targetGx, eject.targetGz);
          if (ejectTarget && this.countMapValues(m.outputBuffer) > 0) {
            for (const k in m.outputBuffer) {
              const id = k as CapytorioItemId;
              if (
                (m.outputBuffer[id] ?? 0) > 0 &&
                this.tryAcceptItemIntoTarget(ejectTarget, id, eject.edgeGx, eject.edgeGz)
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
          if (recycleKey && circuitOk && this.hasRecyclerOutputRoom(m) && mPower > 0) {
            const mods = this.computeMachineModuleModifiers(m, _moduleModScratch);
            const decodedIn = decodeQualityItemKey(recycleKey, _decodeKeyScratch);
            const baseRec = RECIPE_BY_ID.get(decodedIn.itemId);
            const recycleSec = Math.max(0.25, (baseRec?.craftTimeSec ?? 1.0) / 8);
            m.craftProgress += (clampedDt * craftRate * 0.5 * mods.speedMult) / recycleSec;
            if (m.craftProgress >= 1.0) {
              m.craftProgress -= 1.0;
              m.inputBuffer[recycleKey] = (m.inputBuffer[recycleKey] ?? 1) - 1;
              if (m.inputBuffer[recycleKey]! <= 0) delete m.inputBuffer[recycleKey];
              const salvage = computeRecyclerSalvageOutputs(
                decodedIn.itemId,
                decodedIn.quality,
                mods.qualityBonus,
                maxUnlockedQuality
              );
              for (let si = 0; si < salvage.length; si++) {
                const sOut = salvage[si];
                const outKey = encodeQualityItemKey(sOut.item, sOut.quality);
                const outCap = getCapytorioItemStackSize(sOut.item);
                if ((m.outputBuffer[outKey] ?? 0) + sOut.count <= outCap) {
                  m.outputBuffer[outKey] = (m.outputBuffer[outKey] ?? 0) + sOut.count;
                  this.totalProduced += sOut.count;
                }
              }
              if ((m.inputBuffer[recycleKey] ?? 0) < 1 || !this.hasRecyclerOutputRoom(m)) {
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
                const outQuality =
                  mods.qualityBonus > 0
                    ? rollCapytorioQualityUpgrade(activeInputQuality, mods.qualityBonus, maxUnlockedQuality)
                    : activeInputQuality;
                const outKey = encodeQualityItemKey(smeltSpec.result, outQuality);
                m.outputBuffer[outKey] = (m.outputBuffer[outKey] ?? 0) + resultCount;
                this.totalProduced += resultCount;
                this.score += 3 * resultCount;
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
        const eject = this.getMachineFrontEjectTileScratch(m);
        const ejectTarget = this.getMachineAt(eject.targetGx, eject.targetGz);
        if (
          ejectTarget &&
          (ejectTarget.type === 'belt' ||
            ejectTarget.type === 'splitter' ||
            isCapytorioStorageChest(ejectTarget) ||
            ejectTarget.type === 'tunnel')
        ) {
          for (const k in m.outputBuffer) {
            const id = k as CapytorioItemId;
            if (
              (m.outputBuffer[id] ?? 0) > 0 &&
              this.tryAcceptItemIntoTarget(ejectTarget, id, eject.edgeGx, eject.edgeGz)
            ) {
              m.outputBuffer[id] = (m.outputBuffer[id] ?? 1) - 1;
              if (m.outputBuffer[id]! <= 0) delete m.outputBuffer[id];
              break;
            }
          }
        }
      } else if (m.type === 'assembler') {
        const rec = RECIPE_BY_ID.get(m.recipeId ?? getDefaultAssemblerRecipeId());
        const circuitOk = m.circuitEnabled !== false;
        if (rec && circuitOk) {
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
            (rec.solidResults && rec.solidResults.length > 0) || !isCapytorioFluidId(rec.result);
          const solidRoomOk = !hasSolidResult || this.hasAssemblerSolidOutputRoom(m, rec);
          const fluidRoomOk =
            !rec.fluidResults ||
            rec.fluidResults.length === 0 ||
            this.fluidNetwork.hasMachineFluidOutputRoom(m.id, rec.fluidResults);

          if (hasAll && solidRoomOk && fluidRoomOk) {
            if (mPower > 0) {
              const mods = this.computeMachineModuleModifiers(m, _moduleModScratch);
              m.craftProgress += (clampedDt * craftRate * mTierMult * mods.speedMult) / rec.craftTimeSec;
              if (m.craftProgress >= 1.0) {
                m.craftProgress -= 1.0;
                let stillHasAll = true;
                for (let j = 0; j < rec.ingredients.length; j++) {
                  const ing = rec.ingredients[j];
                  const ingKey = encodeQualityItemKey(ing.item, reqQuality);
                  m.inputBuffer[ingKey] = (m.inputBuffer[ingKey] ?? ing.count) - ing.count;
                  if (m.inputBuffer[ingKey]! <= 0) delete m.inputBuffer[ingKey];
                  if ((m.inputBuffer[ingKey] ?? 0) < ing.count) {
                    stillHasAll = false;
                  }
                }
                if (rec.fluidIngredients && rec.fluidIngredients.length > 0) {
                  this.fluidNetwork.consumeMachineFluidIngredients(m.id, rec.fluidIngredients);
                  if (stillHasAll) {
                    stillHasAll = this.fluidNetwork.hasMachineFluidIngredients(m.id, rec.fluidIngredients);
                  }
                }

                const emitSolidOutputs = (isBonus: boolean): number => {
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
                        mods.qualityBonus > 0
                          ? rollCapytorioQualityUpgrade(reqQuality, mods.qualityBonus, maxUnlockedQuality)
                          : reqQuality;
                      const outKey = encodeQualityItemKey(res.item, outQ);
                      m.outputBuffer[outKey] = (m.outputBuffer[outKey] ?? 0) + res.count;
                      emitted += res.count;
                      if (!isBonus) {
                        callbacks?.onMilestoneItem?.(res.item, res.count);
                      }
                    }
                  } else if (!isCapytorioFluidId(rec.result)) {
                    const outQ =
                      mods.qualityBonus > 0
                        ? rollCapytorioQualityUpgrade(reqQuality, mods.qualityBonus, maxUnlockedQuality)
                        : reqQuality;
                    const outKey = encodeQualityItemKey(rec.result, outQ);
                    m.outputBuffer[outKey] = (m.outputBuffer[outKey] ?? 0) + rec.resultCount;
                    emitted += rec.resultCount;
                    if (!isBonus) {
                      callbacks?.onMilestoneItem?.(rec.result, rec.resultCount);
                    }
                  }
                  return emitted;
                };

                const emittedCount = emitSolidOutputs(false);
                if (rec.fluidResults && rec.fluidResults.length > 0) {
                  this.fluidNetwork.emitMachineFluidResults(m.id, rec.fluidResults);
                }
                const counted = emittedCount > 0 ? emittedCount : rec.resultCount;
                this.totalProduced += counted;
                this.score += 6 * counted;

                m.productivityProgress += prodBonus + mods.prodBonus;
                if (m.productivityProgress >= 1.0) {
                  const bonusSolidOk = !hasSolidResult || this.hasAssemblerSolidOutputRoom(m, rec);
                  const bonusFluidOk =
                    !rec.fluidResults ||
                    rec.fluidResults.length === 0 ||
                    this.fluidNetwork.hasMachineFluidOutputRoom(m.id, rec.fluidResults);
                  if (bonusSolidOk && bonusFluidOk) {
                    m.productivityProgress -= 1.0;
                    const bonusEmitted = emitSolidOutputs(true);
                    if (rec.fluidResults && rec.fluidResults.length > 0) {
                      this.fluidNetwork.emitMachineFluidResults(m.id, rec.fluidResults);
                    }
                    this.totalProduced += bonusEmitted > 0 ? bonusEmitted : rec.resultCount;
                  } else {
                    m.productivityProgress = Math.min(m.productivityProgress, 1.0);
                  }
                }

                const nextSolidRoomOk = !hasSolidResult || this.hasAssemblerSolidOutputRoom(m, rec);
                const nextFluidRoomOk =
                  !rec.fluidResults ||
                  rec.fluidResults.length === 0 ||
                  this.fluidNetwork.hasMachineFluidOutputRoom(m.id, rec.fluidResults);
                if (!nextSolidRoomOk || !nextFluidRoomOk || !stillHasAll) {
                  m.craftProgress = 0;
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
          if (tech) {
            let consumedPack = false;
            const mods = this.computeMachineModuleModifiers(m, _moduleModScratch);
            for (const sciId in tech.cost) {
              if (!Object.prototype.hasOwnProperty.call(tech.cost, sciId)) continue;
              const reqCount = tech.cost[sciId] ?? 0;
              const deliv = this.techDelivered[sciId] ?? 0;
              if (deliv < reqCount && (m.inputBuffer[sciId] ?? 0) > 0) {
                m.craftProgress += (clampedDt * craftRate * labSpeedMult * mods.speedMult) / 1.4;
                if (m.craftProgress >= 1.0) {
                  m.craftProgress -= 1.0;
                  m.inputBuffer[sciId] = (m.inputBuffer[sciId] ?? 1) - 1;
                  if (m.inputBuffer[sciId]! <= 0) delete m.inputBuffer[sciId];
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
      } else if (m.type === 'belt') {
        const tileBeltRate = beltRate * mTierMult;
        const curveShape = getBeltCurveShape(this.occupancyGrid, m);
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

        // Check if frontTarget is a continuously connected belt (inline continuation or 90° corner curve)
        let frontCurve: CapytorioBeltCurveShape = 'straight';
        let isContinuousBeltFront = false;
        if (frontTarget && frontTarget.type === 'belt') {
          frontCurve = getBeltCurveShape(this.occupancyGrid, frontTarget);
          const ftDx = DIR_DX[frontTarget.dir];
          const ftDz = DIR_DZ[frontTarget.dir];
          const ftRightDx = -ftDz;
          const ftRightDz = ftDx;
          const relX = m.gx - frontTarget.gx;
          const relZ = m.gz - frontTarget.gz;
          isContinuousBeltFront =
            (relX === -ftDx && relZ === -ftDz) ||
            (frontCurve === 'curve_from_left' && relX === -ftRightDx && relZ === -ftRightDz) ||
            (frontCurve === 'curve_from_right' && relX === ftRightDx && relZ === ftRightDz);
        }

        const arc0 = getBeltLaneArcMeters(curveShape, 0);
        const arc1 = getBeltLaneArcMeters(curveShape, 1);
        const endFlush0 = Math.max(0.5, 1.0 - CAPYTORIO_BELT_HALF_ITEM_M / arc0);
        const endFlush1 = Math.max(0.5, 1.0 - CAPYTORIO_BELT_HALF_ITEM_M / arc1);

        let lane0Max: number;
        let lane1Max: number;
        if (isContinuousBeltFront && frontTarget) {
          const frontArc0 = getBeltLaneArcMeters(frontCurve, 0);
          const frontArc1 = getBeltLaneArcMeters(frontCurve, 1);
          const frontCap0 = getBeltLaneCapacity(frontCurve, 0);
          const frontCap1 = getBeltLaneCapacity(frontCurve, 1);
          let minFront0 = Infinity;
          let minFront1 = Infinity;
          let countFront0 = 0;
          let countFront1 = 0;
          for (let fi = 0; fi < frontTarget.beltItems.length; fi++) {
            const fb = frontTarget.beltItems[fi];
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
          lane0Max = endFlush0;
          lane1Max = endFlush1;
        } else {
          lane0Max = this.beltEndSpillEnabled ? 1.0 : endFlush0;
          lane1Max = this.beltEndSpillEnabled ? 1.0 : endFlush1;
        }

        const worldStepMeters = clampedDt * tileBeltRate * CAPYTORIO_TILE_SIZE;
        for (let bi = 0; bi < m.beltItems.length; bi++) {
          const bItem = m.beltItems[bi];
          if (bItem.uid === undefined) bItem.uid = this.nextBeltItemUid++;
          const lane: 0 | 1 = bItem.lane === 1 ? 1 : 0;
          const arcMeters = lane === 0 ? arc0 : arc1;
          const endFlush = lane === 0 ? endFlush0 : endFlush1;
          const laneAdvance = worldStepMeters / arcMeters;
          const maxAllow = lane === 0 ? lane0Max : lane1Max;
          const rawNext = bItem.progress + laneAdvance;
          bItem.progress = Math.min(maxAllow, rawNext);

          if (frontTarget) {
            if (isContinuousBeltFront) {
              if (maxAllow >= 0.999 && (rawNext >= 1.0 || bItem.progress >= 0.995)) {
                const frontArcMeters = getBeltLaneArcMeters(frontCurve, lane);
                const carryoverProg = Math.max(0.002, (rawNext - 1.0) * (arcMeters / frontArcMeters));
                if (this.tryAcceptItemIntoTarget(frontTarget, bItem.item, m.gx, m.gz, lane, carryoverProg)) {
                  // Immediately propagate exact cross-seam backpressure to trailing items in this lane
                  const placedItem = frontTarget.beltItems[frontTarget.beltItems.length - 1];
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
                  m.beltItems.splice(bi, 1);
                  bi--;
                  continue;
                }
              }
            } else if (rawNext >= endFlush - 0.005 || bItem.progress >= endFlush - 0.005) {
              if (this.tryAcceptItemIntoTarget(frontTarget, bItem.item, m.gx, m.gz, lane)) {
                m.beltItems.splice(bi, 1);
                bi--;
                continue;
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
            if (nextEdge >= 1.0) {
              this.spawnSpilledItemFromBelt(m, curveShape, lane, bItem.item, tileBeltRate, pushedFromBehind);
              m.beltItems.splice(bi, 1);
              bi--;
              continue;
            }
          } else {
            if ((bItem.edgeProgress ?? 0) > 0) {
              bItem.edgeProgress = Math.max(0, (bItem.edgeProgress ?? 0) - clampedDt * 6.0);
            }
            bItem.squish = 0;
          }

          // Exact Factorio touching spacing (0.625 m along belt arc -> 0.25 tile on straight belts)
          const minGapProg = CAPYTORIO_BELT_ITEM_SPACING_M / arcMeters;
          const nextLimit = Math.max(0, bItem.progress - minGapProg);
          if (lane === 0) {
            if (nextLimit < lane0Max) lane0Max = nextLimit;
          } else {
            if (nextLimit < lane1Max) lane1Max = nextLimit;
          }
        }
      } else if (m.type === 'splitter') {
        if (m.beltItems.length > 0) {
          const ports = this.getSplitterPortsScratch(m);
          const leftOut = this.getMachineAt(ports.leftOutGx, ports.leftOutGz);
          const rightOut = this.getMachineAt(ports.rightOutGx, ports.rightOutGz);
          const filterItem = m.splitterFilterItem ?? null;
          const outPrio = m.splitterOutputPriority ?? 'none';

          // Process up to 2 items per step to sustain full dual-belt throughput
          let dispatches = 0;
          for (let bi = 0; bi < m.beltItems.length && dispatches < 2; bi++) {
            const candItem = m.beltItems[bi];
            let transferred = false;

            if (filterItem) {
              // Strict Factorio filter routing: matching items go strictly to prioritized output side
              const filterSideIsRight = outPrio === 'right';
              const wantsRight =
                candItem.item === filterItem ? filterSideIsRight : !filterSideIsRight;
              const tgt = wantsRight ? rightOut : leftOut;
              const fromGx = wantsRight ? ports.rightGx : ports.leftGx;
              const fromGz = wantsRight ? ports.rightGz : ports.leftGz;
              if (tgt && this.tryAcceptItemIntoTarget(tgt, candItem.item, fromGx, fromGz, candItem.lane)) {
                m.beltItems.splice(bi, 1);
                bi--;
                dispatches++;
                transferred = true;
              }
            } else {
              // Priority or alternating 50/50 split across Left & Right exit ports
              const tryRightFirst =
                outPrio === 'right'
                  ? true
                  : outPrio === 'left'
                    ? false
                    : (m.splitterToggle & 1) === 1;
              for (let attempt = 0; attempt < 2; attempt++) {
                const useRight = attempt === 0 ? tryRightFirst : !tryRightFirst;
                const tgt = useRight ? rightOut : leftOut;
                const fromGx = useRight ? ports.rightGx : ports.leftGx;
                const fromGz = useRight ? ports.rightGz : ports.leftGz;
                if (tgt && this.tryAcceptItemIntoTarget(tgt, candItem.item, fromGx, fromGz, candItem.lane)) {
                  m.beltItems.splice(bi, 1);
                  bi--;
                  dispatches++;
                  if (outPrio === 'none') {
                    m.splitterToggle = useRight ? 0 : 1;
                  }
                  transferred = true;
                  break;
                }
              }
            }

            if (!transferred && candItem.progress < 0.7) {
              candItem.progress = Math.min(0.7, candItem.progress + clampedDt * beltRate * mTierMult);
            }
          }
        }
      } else if (m.type === 'tunnel') {
        if (m.beltItems.length > 0) {
          const bItem = m.beltItems[0];
          const item = bItem.item;
          const lane: 0 | 1 = bItem.lane === 1 ? 1 : 0;
          const tunnelVariant = m.variantItemId ?? 'underground_belt';
          const maxSpan = CAPYTORIO_UNDERGROUND_BELT_MAX_SPAN[tunnelVariant] ?? 5;
          let foundExitTunnel = false;
          for (let dist = 1; dist <= maxSpan; dist++) {
            const exitM = this.getMachineAt(
              m.gx + DIR_DX[m.dir] * dist,
              m.gz + DIR_DZ[m.dir] * dist
            );
            if (
              exitM &&
              exitM.type === 'tunnel' &&
              exitM.dir === m.dir &&
              (exitM.variantItemId ?? 'underground_belt') === tunnelVariant
            ) {
              foundExitTunnel = true;
              const afterExit = this.getMachineAt(
                exitM.gx + DIR_DX[m.dir],
                exitM.gz + DIR_DZ[m.dir]
              );
              if (afterExit && this.tryAcceptItemIntoTarget(afterExit, item, exitM.gx, exitM.gz, lane)) {
                m.beltItems.shift();
              }
              break;
            }
          }
          // Only eject directly ahead if this tunnel is an unpaired exit hood
          if (!foundExitTunnel && frontTarget && this.tryAcceptItemIntoTarget(frontTarget, item, m.gx, m.gz, lane)) {
            m.beltItems.shift();
          }
        }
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
        const srcM = this.getMachineAt(srcGx, srcGz);
        const dstTarget = this.getMachineAt(dstGx, dstGz);
        const srcIsLandingPad = !srcM && this.isLandingPadTile(srcGx, srcGz);
        if (m.variantItemId === 'burner_inserter') {
          this.trySelfFuelBurnerInserter(m, srcM, srcIsLandingPad);
          if (!this.ensureBurnerIgnited(m)) continue;
          if (m.inserterPhase && m.inserterPhase !== 'idle_pickup') {
            m.fuelTimer = Math.max(0, m.fuelTimer - clampedDt);
          }
        }
        const dstIsLandingPad = !dstTarget && this.isLandingPadTile(dstGx, dstGz);
        const dropFromGx = dstGx - iFwdDx;
        const dropFromGz = dstGz - iFwdDz;
        const effectiveStack = this.getEffectiveInserterStack(m);
        const swingSpeed = 2.05 * mTierMult * mPower;
        const reachSpeed = 4.6 * mTierMult * mPower;
        const returnSpeed = 2.3 * mTierMult * mPower;
        const defaultReachDist = CAPYTORIO_TILE_SIZE * (reach - 0.1);

        if (!m.inserterPhase) {
          m.inserterPhase = m.holdingItem
            ? 'carrying'
            : m.armSwing > 0.01
              ? 'returning'
              : 'idle_pickup';
          m.armExtend = m.holdingItem ? 1.0 : 0;
        }

        // Compute drop target in inserter's local coordinates (-Z = forward, +X = right)
        if (dstTarget && (dstTarget.type === 'belt' || dstTarget.type === 'splitter' || dstTarget.type === 'tunnel')) {
          const tDx = DIR_DX[dstTarget.dir];
          const tDz = DIR_DZ[dstTarget.dir];
          const relX = dropFromGx - dstGx;
          const relZ = dropFromGz - dstGz;
          const tRightDx = -tDz;
          const tRightDz = tDx;
          const isLeft = relX === -tRightDx && relZ === -tRightDz;
          const isRight = relX === tRightDx && relZ === tRightDz;
          const dropLane: 0 | 1 = isLeft ? 1 : isRight ? 0 : 0;
          const fCurve = dstTarget.type === 'belt' ? getBeltCurveShape(this.occupancyGrid, dstTarget) : 'straight';
          evalBeltItemLocalPose(fCurve, dropLane, isLeft || isRight ? 0.45 : 0.08, poseScratch);
          const tgtDx = (dstGx - m.gx) * CAPYTORIO_TILE_SIZE + tRightDx * poseScratch[0] - tDx * poseScratch[1];
          const tgtDz = (dstGz - m.gz) * CAPYTORIO_TILE_SIZE + tRightDz * poseScratch[0] - tDz * poseScratch[1];
          m.dropLocalX = iRightDx * tgtDx + iRightDz * tgtDz;
          m.dropLocalZ = -(iFwdDx * tgtDx + iFwdDz * tgtDz);
        } else {
          m.dropLocalX = 0;
          m.dropLocalZ = -defaultReachDist;
        }

        if (m.inserterPhase === 'idle_pickup') {
          m.armSwing = 0;
          m.armExtend = Math.max(0, (m.armExtend ?? 0) - clampedDt * reachSpeed);
          if (!m.holdingItem && (dstTarget || dstIsLandingPad)) {
            if (srcM) {
              if (srcM.type === 'belt' || srcM.type === 'splitter' || srcM.type === 'tunnel') {
                for (let bi = 0; bi < srcM.beltItems.length; bi++) {
                  const candItem = srcM.beltItems[bi];
                  if (
                    this.doesInserterAllowItem(m, candItem.item) &&
                    (dstTarget
                      ? this.wouldMachineAccept(dstTarget, candItem.item, dropFromGx, dropFromGz, true)
                      : this.canLandingPadAcceptItem())
                  ) {
                    if (candItem.uid === undefined) candItem.uid = this.nextBeltItemUid++;
                    m.targetBeltUid = candItem.uid;
                    m.pickupLane = candItem.lane === 1 ? 1 : 0;
                    m.inserterPhase = 'reaching';
                    m.armExtend = 0.05;
                    break;
                  }
                }
              } else if (
                srcM.type === 'drill' ||
                srcM.type === 'furnace' ||
                srcM.type === 'assembler' ||
                srcM.variantItemId === 'nuclear_reactor' ||
                isCapytorioStorageChest(srcM)
              ) {
                for (const k in srcM.outputBuffer) {
                  const cand = k as CapytorioItemId;
                  if (
                    (srcM.outputBuffer[cand] ?? 0) > 0 &&
                    this.doesInserterAllowItem(m, cand) &&
                    (dstTarget
                      ? this.wouldMachineAccept(dstTarget, cand, dropFromGx, dropFromGz, true)
                      : this.canLandingPadAcceptItem())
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
            } else if (srcIsLandingPad) {
              for (const k in this.landingPadStorage) {
                const cand = k as CapytorioItemId;
                if (
                  (this.landingPadStorage[cand] ?? 0) > 0 &&
                  this.doesInserterAllowItem(m, cand) &&
                  (dstTarget
                    ? this.wouldMachineAccept(dstTarget, cand, dropFromGx, dropFromGz, true)
                    : this.canLandingPadAcceptItem())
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
              for (let si = 0; si < this.spilledItems.length; si++) {
                const sp = this.spilledItems[si];
                if (
                  sp.y <= 0.35 &&
                  Math.abs(sp.lx - srcCenterX) <= halfTile &&
                  Math.abs(sp.lz - srcCenterZ) <= halfTile &&
                  this.doesInserterAllowItem(m, sp.item) &&
                  (dstTarget
                    ? this.wouldMachineAccept(dstTarget, sp.item, dropFromGx, dropFromGz, true)
                    : this.canLandingPadAcceptItem())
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
          let targetReady = false;
          let grabbedItem: CapytorioItemId | null = null;
          let shouldGrabNow = false;

          m.armExtend = Math.min(1.0, (m.armExtend ?? 0) + clampedDt * reachSpeed);
          shouldGrabNow = (m.armExtend ?? 0) >= 1.0;

          if (dstTarget || dstIsLandingPad) {
            if (srcM) {
              if (srcM.type === 'belt' || srcM.type === 'splitter' || srcM.type === 'tunnel') {
                let foundIdx = -1;
                for (let bi = 0; bi < srcM.beltItems.length; bi++) {
                  if (srcM.beltItems[bi].uid === m.targetBeltUid) {
                    foundIdx = bi;
                    break;
                  }
                }
                if (foundIdx === -1 && srcM.beltItems.length > 0) {
                  for (let bi = 0; bi < srcM.beltItems.length; bi++) {
                    const candItem = srcM.beltItems[bi].item;
                    if (
                      this.doesInserterAllowItem(m, candItem) &&
                      (dstTarget
                        ? this.wouldMachineAccept(dstTarget, candItem, dropFromGx, dropFromGz, true)
                        : this.canLandingPadAcceptItem())
                    ) {
                      foundIdx = bi;
                      m.targetBeltUid = srcM.beltItems[bi].uid;
                      break;
                    }
                  }
                }
                if (foundIdx !== -1) {
                  const bItem = srcM.beltItems[foundIdx];
                  if (
                    this.doesInserterAllowItem(m, bItem.item) &&
                    (dstTarget
                      ? this.wouldMachineAccept(dstTarget, bItem.item, dropFromGx, dropFromGz, true)
                      : this.canLandingPadAcceptItem())
                  ) {
                    targetReady = true;
                    m.pickupLane = bItem.lane === 1 ? 1 : 0;
                    const sCurve = srcM.type === 'belt' ? getBeltCurveShape(this.occupancyGrid, srcM) : 'straight';
                    evalBeltItemLocalPose(sCurve, m.pickupLane, bItem.progress, poseScratch);
                    const sDx = DIR_DX[srcM.dir];
                    const sDz = DIR_DZ[srcM.dir];
                    const sRightDx = -sDz;
                    const sRightDz = sDx;
                    const itemWorldDeltaX = (srcGx - m.gx) * CAPYTORIO_TILE_SIZE + sRightDx * poseScratch[0] - sDx * poseScratch[1];
                    const itemWorldDeltaZ = (srcGz - m.gz) * CAPYTORIO_TILE_SIZE + sRightDz * poseScratch[0] - sDz * poseScratch[1];
                    m.pickupLocalX = iRightDx * itemWorldDeltaX + iRightDz * itemWorldDeltaZ;
                    m.pickupLocalZ = -(iFwdDx * itemWorldDeltaX + iFwdDz * itemWorldDeltaZ);

                    if (shouldGrabNow) {
                      grabbedItem = bItem.item;
                      srcM.beltItems.splice(foundIdx, 1);
                    }
                  }
                }
              } else if (
                srcM.type === 'drill' ||
                srcM.type === 'furnace' ||
                srcM.type === 'assembler' ||
                srcM.variantItemId === 'nuclear_reactor' ||
                isCapytorioStorageChest(srcM)
              ) {
                m.pickupLocalX = 0;
                m.pickupLocalZ = defaultReachDist;
                for (const k in srcM.outputBuffer) {
                  const cand = k as CapytorioItemId;
                  if (
                    (srcM.outputBuffer[cand] ?? 0) > 0 &&
                    this.doesInserterAllowItem(m, cand) &&
                    (dstTarget
                      ? this.wouldMachineAccept(dstTarget, cand, dropFromGx, dropFromGz, true)
                      : this.canLandingPadAcceptItem())
                  ) {
                    targetReady = true;
                    if (shouldGrabNow) {
                      grabbedItem = cand;
                      srcM.outputBuffer[cand] = (srcM.outputBuffer[cand] ?? 1) - 1;
                      if (srcM.outputBuffer[cand]! <= 0) delete srcM.outputBuffer[cand];
                    }
                    break;
                  }
                }
              }
            } else if (srcIsLandingPad) {
              m.pickupLocalX = 0;
              m.pickupLocalZ = defaultReachDist;
              for (const k in this.landingPadStorage) {
                const cand = k as CapytorioItemId;
                if (
                  (this.landingPadStorage[cand] ?? 0) > 0 &&
                  this.doesInserterAllowItem(m, cand) &&
                  (dstTarget
                    ? this.wouldMachineAccept(dstTarget, cand, dropFromGx, dropFromGz, true)
                    : this.canLandingPadAcceptItem())
                ) {
                  targetReady = true;
                  if (shouldGrabNow) {
                    grabbedItem = cand;
                    this.landingPadStorage[cand] = (this.landingPadStorage[cand] ?? 1) - 1;
                    if (this.landingPadStorage[cand]! <= 0) delete this.landingPadStorage[cand];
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
              if (targetSpillUid > 0) {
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
                  if (
                    sp.y <= 0.35 &&
                    Math.abs(sp.lx - srcCenterX) <= halfTile &&
                    Math.abs(sp.lz - srcCenterZ) <= halfTile &&
                    this.doesInserterAllowItem(m, sp.item) &&
                    (dstTarget
                      ? this.wouldMachineAccept(dstTarget, sp.item, dropFromGx, dropFromGz, true)
                      : this.canLandingPadAcceptItem())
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
                  this.doesInserterAllowItem(m, sp.item) &&
                  (dstTarget
                    ? this.wouldMachineAccept(dstTarget, sp.item, dropFromGx, dropFromGz, true)
                    : this.canLandingPadAcceptItem())
                ) {
                  targetReady = true;
                  const deltaX = sp.lx - m.gx * CAPYTORIO_TILE_SIZE;
                  const deltaZ = sp.lz - m.gz * CAPYTORIO_TILE_SIZE;
                  m.pickupLocalX = iRightDx * deltaX + iRightDz * deltaZ;
                  m.pickupLocalZ = -(iFwdDx * deltaX + iFwdDz * deltaZ);
                  if (shouldGrabNow) {
                    grabbedItem = sp.item;
                    this.spilledItems.splice(foundIdx, 1);
                  }
                }
              }
            }
          }

          if (!targetReady) {
            m.inserterPhase = 'idle_pickup';
            m.armExtend = 0;
            m.targetBeltUid = undefined;
          } else if (grabbedItem) {
            m.holdingItem = grabbedItem;
            m.targetBeltUid = undefined;
            m.inserterPhase = 'carrying';
            m.armExtend = 1.0;
            m.armSwing = 0;
          }
        } else if (m.inserterPhase === 'carrying') {
          if (!m.holdingItem) {
            m.inserterPhase = 'returning';
          } else {
            m.armSwing = Math.min(1.0, m.armSwing + clampedDt * swingSpeed);
            m.armExtend = 1.0;
            if (m.armSwing >= 1.0 && (dstTarget || dstIsLandingPad)) {
              const delivered = dstTarget
                ? this.tryAcceptItemIntoTarget(
                    dstTarget,
                    m.holdingItem,
                    dropFromGx,
                    dropFromGz,
                    undefined,
                    undefined,
                    true
                  )
                : this.tryAcceptItemIntoLandingPad(m.holdingItem, 1);
              if (delivered) {
                if (effectiveStack > 1) {
                  if (
                    srcM &&
                    (isCapytorioStorageChest(srcM) ||
                      srcM.type === 'furnace' ||
                      srcM.type === 'assembler' ||
                      srcM.type === 'drill' ||
                      srcM.variantItemId === 'nuclear_reactor')
                  ) {
                    for (let extra = 1; extra < effectiveStack; extra++) {
                      const avail = srcM.outputBuffer[m.holdingItem] ?? 0;
                      const extraDelivered =
                        avail > 0 &&
                        (dstTarget
                          ? this.tryAcceptItemIntoTarget(
                              dstTarget,
                              m.holdingItem,
                              dropFromGx,
                              dropFromGz,
                              undefined,
                              undefined,
                              true
                            )
                          : this.tryAcceptItemIntoLandingPad(m.holdingItem, 1));
                      if (extraDelivered) {
                        srcM.outputBuffer[m.holdingItem] = avail - 1;
                        if (avail - 1 <= 0) delete srcM.outputBuffer[m.holdingItem];
                      } else {
                        break;
                      }
                    }
                  } else if (srcIsLandingPad) {
                    for (let extra = 1; extra < effectiveStack; extra++) {
                      const avail = this.landingPadStorage[m.holdingItem] ?? 0;
                      const extraDelivered =
                        avail > 0 &&
                        (dstTarget
                          ? this.tryAcceptItemIntoTarget(
                              dstTarget,
                              m.holdingItem,
                              dropFromGx,
                              dropFromGz,
                              undefined,
                              undefined,
                              true
                            )
                          : this.tryAcceptItemIntoLandingPad(m.holdingItem, 1));
                      if (extraDelivered) {
                        this.landingPadStorage[m.holdingItem] = avail - 1;
                        if (avail - 1 <= 0) delete this.landingPadStorage[m.holdingItem];
                      } else {
                        break;
                      }
                    }
                  }
                }
                m.holdingItem = null;
                m.armSwing = 1.0;
                m.inserterPhase = 'returning';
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
      }
    }

    this.stepFallenTreesAndDogs(clampedDt, callbacks);
    this.stepSpilledItems(clampedDt);
    this.evaluateMilestonesIfDirty(this.lastActiveGeneratorCount, callbacks);

    if (this.score !== this.lastReportedScore) {
      this.lastReportedScore = this.score;
      callbacks?.onScoreChanged?.(this.score);
    }
  }

  private stepFallenTreesAndDogs(dt: number, callbacks?: CapytorioStepCallbacks): void {
    if (this.fallenTrees.length > 0) {
      this.fallenTreeStepCallbacks.onTreeGroundImpact = callbacks?.onTreeGroundImpact;
      stepFallenTrees(this.fallenTrees, dt, this.fallenTreeStepCallbacks);
    }

    if (!this.sausageDogsEnabled) {
      if (this.sausageDogSystem.dogs.length > 0 || this.sausageDogSystem.kennels.length > 0) {
        this.sausageDogSystem.reset();
      }
      return;
    }

    // Gather live Gun / Laser / Flamethrower turrets into pooled scratch list (zero per-frame heap allocations)
    this.turretRefsScratch.length = 0;
    this.ensureMachineList();
    let turretIdx = 0;
    for (let i = 0; i < this.machineStepList.length; i++) {
      const m = this.machineStepList[i];
      if (
        m.variantItemId !== 'gun_turret' &&
        m.variantItemId !== 'laser_turret' &&
        m.variantItemId !== 'flamethrower_turret'
      ) {
        continue;
      }
      const fp = this.getMachineFootprint(m);
      let isPowered = true;
      let flameFluidId: CapytorioFluidId | null = null;
      let flameFluidAmount = 0;
      if (m.variantItemId === 'laser_turret') {
        isPowered = (m.powerSatisfaction01 ?? this.powerEfficiency) >= 0.35;
      } else if (m.variantItemId === 'flamethrower_turret') {
        const seg = this.fluidNetwork.getMachineBoxSegment(m.id, 0);
        if (
          seg &&
          seg.amount >= 0.5 &&
          (seg.fluidId === 'crude_oil' ||
            seg.fluidId === 'heavy_oil' ||
            seg.fluidId === 'light_oil')
        ) {
          flameFluidId = seg.fluidId;
          flameFluidAmount = seg.amount;
          isPowered = true;
        } else {
          isPowered = false;
        }
      }
      let ref = this.turretRefPool[turretIdx];
      if (!ref) {
        ref = {
          id: m.id,
          variantItemId: m.variantItemId,
          lx: 0,
          lz: 0,
          dir: m.dir,
          isPowered: true,
          fireCooldownSec: 0,
          flameFluidId: null,
          flameFluidAmount: 0,
          consumeFlameFluid: this.consumeFlamethrowerOilBound,
        };
        this.turretRefPool.push(ref);
      }
      ref.id = m.id;
      ref.variantItemId = m.variantItemId;
      ref.lx = capytorioMachineCenterLocalX(m.gx, fp.width);
      ref.lz = capytorioMachineCenterLocalZ(m.gz, fp.height);
      ref.dir = m.dir;
      ref.isPowered = isPowered;
      ref.fireCooldownSec = 0;
      ref.flameFluidId = flameFluidId;
      ref.flameFluidAmount = flameFluidAmount;
      ref.consumeFlameFluid = this.consumeFlamethrowerOilBound;
      this.turretRefsScratch.push(ref);
      turretIdx++;
    }

    const dogCtx = this.sausageDogStepCtx;
    dogCtx.dt = dt;
    dogCtx.peaceful =
      this.peacefulSausageDogs || this.mapGenConfig.peacefulSausageDogs === true;
    dogCtx.tutorialPaused = this.tutorialSausageDogPause;
    dogCtx.kennelFrequency = this.mapGenConfig.sausageDogKennelFrequency ?? 1.0;
    dogCtx.heroLocalX = this.heroLocalX;
    dogCtx.heroLocalY = this.heroLocalY;
    dogCtx.heroLocalZ = this.heroLocalZ;
    dogCtx.onOrangeStolen = callbacks?.onOrangeStolen;
    dogCtx.onDogBooped = callbacks?.onDogBooped;
    this.sausageDogSystem.step(dogCtx);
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
      let evictIdx = 0;
      for (let i = 0; i < this.spilledItems.length; i++) {
        if (this.spilledItems[i].settled) {
          evictIdx = i;
          break;
        }
      }
      this.spilledItems.splice(evictIdx, 1);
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
    });
    this.spilledSeparationDirty = true;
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
        const prevLx = sp.lx;
        const prevLz = sp.lz;
        sp.lx += sp.vx * dt;
        sp.y += sp.vy * dt;
        sp.lz += sp.vz * dt;

        // Keep fallen oranges on dry meadow instead of rolling into water
        if (isOrange) {
          const ngx = Math.round(sp.lx / CAPYTORIO_TILE_SIZE);
          const ngz = Math.round(sp.lz / CAPYTORIO_TILE_SIZE);
          if (this.isTileWaterFn(ngx, ngz)) {
            sp.lx = prevLx;
            sp.lz = prevLz;
            sp.vx = -sp.vx * 0.55;
            sp.vz = -sp.vz * 0.55;
          }
        }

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

    // Skip O(N^2) pairwise collision loop once all spilled items are settled and separated
    if (unsettledCount === 0 && !this.spilledSeparationDirty) {
      return;
    }

    // Gentle local pile separation so spilled items fan out instead of stacking on one point
    let anySeparated = false;
    for (let i = 0; i < count; i++) {
      const a = this.spilledItems[i];
      if (a.y > 0.12) continue;
      for (let j = i + 1; j < count; j++) {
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
          a.lx -= dx * overlap;
          a.lz -= dz * overlap;
          b.lx += dx * overlap;
          b.lz += dz * overlap;
          anySeparated = true;
        }
      }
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
    isInserterDrop: boolean = false
  ): boolean {
    if (target.type === 'splitter') {
      return target.beltItems.length < CAPYTORIO_BELT_MAX_ITEMS_PER_TILE * 2;
    }
    if (target.type === 'belt') {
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
      return target.beltItems.length < CAPYTORIO_BELT_MAX_ITEMS_PER_TILE;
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
      return false;
    }
    if (target.variantItemId === 'nuclear_reactor') {
      if (item !== 'uranium_fuel_cell') return false;
      return getCapytorioInserterFuelRemainingCapacity(target, target.inputBuffer, item) > 0;
    }
    if (isCapytorioBurnerMachine(target) || isCapytorioFuelGenerator(target)) {
      return getCapytorioInserterFuelRemainingCapacity(target, target.inputBuffer, item) > 0;
    }
    if (isCapytorioResearchLab(target)) {
      const meta = getCapytorioItemMeta(item);
      return meta.category === 'science' && (target.inputBuffer[item] ?? 0) < this.getMachineAutoInsertInputCap(target, item);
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
    const machine = this.getMachineAt(gx, gz);
    this.inspectedTile = machine ? { gx: machine.gx, gz: machine.gz } : { gx, gz };
    this.inspectedKey = machine ? tileKey(machine.gx, machine.gz) : null;
    return this.inspectTileSnapshot(gx, gz);
  }

  public clearInspection(): void {
    this.inspectedTile = null;
    this.inspectedKey = null;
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

  public inspectTileSnapshot(gx: number, gz: number): CapytorioTileInspection {
    const key = tileKey(gx, gz);
    const machine = this.getMachineAt(gx, gz) ?? null;
    let oreTile = this.getResourceAt(gx, gz);
    if (!oreTile && machine && machine.type === 'drill') {
      const fp = this.getMachineFootprint(machine);
      oreTile = this.findFirstOreInFootprint(machine.gx, machine.gz, fp.width, fp.height);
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
        if (bi.lane === 1) rightCount++;
        else leftCount++;
        beltTypeMap.set(bi.item, (beltTypeMap.get(bi.item) ?? 0) + 1);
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
      const effectiveDemandMw = baseDemandMw > 0 ? +(baseDemandMw * mods.powerMult).toFixed(3) : 0;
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
            const pFluid = this.fluidNetwork.getPrimaryFluidIdForMachine(machine.id);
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
        flipped: machine.flipped ? true : undefined,
        canFlip: canCapytorioToolFlip(
          machine.variantItemId ?? CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[machine.type]
        ),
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
          machine.variantItemId === 'accumulator' ? CAPYTORIO_ACCUMULATOR_CAPACITY_MJ : undefined,
        fluidBoxes: fluidBoxSnaps.length > 0 ? fluidBoxSnaps : undefined,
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
        inserterMaxStack,
        inserterReach,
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
        moduleSlots: this.getMachineModuleSlotLimit(machine),
        modules: machine.modules ? [...machine.modules] : [],
        integrity: machine.integrity ?? 100,
        overclockTimer: +(machine.overclockTimer ?? 0).toFixed(1),
        roboportFleetCount:
          machine.variantItemId === 'roboport' ? this.getRoboportFleetCount(machine) : undefined,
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
        constantConfig: machine.constantConfig,
        arithmeticConfig: machine.arithmeticConfig,
        deciderConfig: machine.deciderConfig,
        selectorConfig: machine.selectorConfig,
        circuitBehavior: machine.circuitBehavior,
        logisticConfig: machine.logisticConfig,
        circuitSignals: (() => {
          const sigs = this.circuitNetwork.getSignalsForMachine(machine.id);
          return sigs.size > 0 ? Object.fromEntries(sigs.entries()) : undefined;
        })(),
      };
    }

    const resourceDetail = oreTile
      ? (() => {
          const meta = getCapytorioItemMeta(oreTile.resource);
          return {
            id: oreTile.resource,
            name: meta.name,
            shortName: meta.shortName,
            remaining: oreTile.richness,
            cssColor: meta.cssColor,
            harvestAmount: 2,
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

    const terrainType = sampleCapytorioTerrain(gx, gz);
    const terrainLabels: Record<
      CapytorioTerrainType,
      { name: string; subtitle: string; hint: string }
    > = {
      lush_grass: {
        name: 'Lush Meadow',
        subtitle: 'Fertile Buildable Terrain',
        hint: 'Rich emerald biome — select a building from quickbar to place',
      },
      grass: {
        name: 'Meadow Grass',
        subtitle: 'Buildable Terrain',
        hint: 'Select a building from quickbar to place',
      },
      dirt: {
        name: 'Dry Dirt',
        subtitle: 'Arid Buildable Plains',
        hint: 'Solid dry ground ideal for wide factory layouts',
      },
      sand: {
        name: 'Golden Sand',
        subtitle: 'Buildable Desert & Shore',
        hint: 'Build along dunes or place an Offshore pump by the shore',
      },
      red_desert: {
        name: 'Red Desert',
        subtitle: 'Terracotta Mesa · Buildable',
        hint: 'Warm arid plateau — great for solar fields and rail hubs',
      },
      shallow_water: {
        name: 'Coastal Shallows',
        subtitle: 'Shallow Shoreline Water',
        hint: 'Place an Offshore pump here or route underground belts beneath',
      },
      river: {
        name: 'Flowing River',
        subtitle: 'Meandering Waterway · Unbuildable',
        hint: 'Use Underground belts to cross rivers or place an Offshore pump',
      },
      lake: {
        name: 'Freshwater Lake',
        subtitle: 'Inland Lake · Water Source',
        hint: 'Place an Offshore pump along the lake shore',
      },
      ocean: {
        name: 'Deep Ocean',
        subtitle: 'Open Sea · Unbuildable Water',
        hint: 'Natural coastal frontier — build factories inland',
      },
    };
    const terrainInfo = terrainLabels[terrainType];

    let primaryKind: CapytorioTileInspectionKind = 'terrain';
    let title = terrainInfo.name;
    let subtitle = terrainInfo.subtitle;
    let actionHint = terrainInfo.hint;

    if (machineDetail) {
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
        subtitle = `Logistics · ${shapeLabel} · ${machineDetail.beltSpeedItemsPerSec}/s`;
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
          subtitle = resourceDetail
            ? `${fpLabel} Mining ${resourceDetail.shortName} · ${machineDetail.tierMult.toFixed(1)}x`
            : `${fpLabel} Electric mining drill · No Resource Below`;
          actionHint = 'Outputs directly onto front-center belt, chest, or furnace';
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
      if (resourceDetail.id === 'crude_oil') {
        subtitle = 'Pressurized Crude Oil Well';
        actionHint = 'Place a Pumpjack over this oil spot to extract Crude oil';
      } else if (resourceDetail.id === 'uranium_ore') {
        subtitle = 'Radioactive Uranium Deposit';
        actionHint = 'Mine [E] or place an Electric mining drill, then enrich in a Centrifuge';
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

    return {
      gx: machineDetail ? machineDetail.gx : gx,
      gz: machineDetail ? machineDetail.gz : gz,
      key: machineDetail ? tileKey(machineDetail.gx, machineDetail.gz) : key,
      primaryKind,
      title,
      subtitle,
      machine: machineDetail,
      resource: resourceDetail,
      tree: treeDetail,
      spilledItems,
      spilledTotalCount,
      isBeacon,
      landingPad: landingPadDetail,
      electricNetwork: electricNetworkSnapshot,
      terrainName: isBeacon ? 'Landing Pad' : terrainInfo.name,
      actionHint,
    };
  }

  public getUiSnapshot(): CapytorioUiSnapshot {
    const inspected = this.inspectedKey ? this.machines.get(this.inspectedKey) ?? null : null;
    const hoveredOre = this.getResourceAt(this.hoveredGx, this.hoveredGz);
    const hoveredMachine = this.getMachineAt(this.hoveredGx, this.hoveredGz) ?? null;
    const activeTech = this.activeTechId ? TECH_BY_ID.get(this.activeTechId) : null;
    const hoveredTileInfo = this.inspectTileSnapshot(this.hoveredGx, this.hoveredGz);
    const inspectedTile = this.inspectedTile
      ? this.inspectTileSnapshot(this.inspectedTile.gx, this.inspectedTile.gz)
      : inspected
        ? this.inspectTileSnapshot(inspected.gx, inspected.gz)
        : null;

    let techFrac = 0;
    if (activeTech) {
      let totalReq = 0;
      let totalDeliv = 0;
      for (const [k, req] of Object.entries(activeTech.cost) as Array<[CapytorioItemId, number]>) {
        totalReq += req;
        totalDeliv += Math.min(req, this.techDelivered[k] ?? 0);
      }
      techFrac = totalReq > 0 ? totalDeliv / totalReq : 0;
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
      selectedDir: this.selectedDir,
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
            flipped: inspected.flipped ? true : undefined,
            canFlip: canCapytorioToolFlip(
              inspected.variantItemId ?? CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[inspected.type]
            ),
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
      unlockedTechs: Array.from(this.unlockedTechs),
      unlockedRecipes,
      rocketLaunches: this.rocketLaunches,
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
        previewCount: this.previewSelectedKeys.size,
        activeBlueprintId: this.clipboard?.blueprintId ?? this.activeBlueprintId,
        activeBlueprintLabel: this.clipboard?.label ?? null,
        libraryCount: this.blueprintLibrary.length,
        hasRememberedSelection:
          (this.clipboard !== null && this.clipboard.entries.length > 0) ||
          this.blueprintLibrary.length > 0,
        pasteAnchor: this.pasteAnchor ? { gx: this.pasteAnchor.gx, gz: this.pasteAnchor.gz } : null,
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
      blueprintLibrary: this.blueprintLibrary.map((bp) => ({
        id: bp.id,
        label: bp.label,
        sourceMode: bp.sourceMode,
        createdAt: bp.createdAt,
        width: bp.width,
        height: bp.height,
        entries: bp.entries.map((e) => ({
          ...e,
          inserterFilters: e.inserterFilters ? [...e.inserterFilters] : undefined,
        })),
      })),
      presetBlueprints: this.presetBlueprints.map((bp) => ({
        id: bp.id,
        label: bp.label,
        sourceMode: bp.sourceMode,
        createdAt: bp.createdAt,
        width: bp.width,
        height: bp.height,
        entries: bp.entries.map((e) => ({
          ...e,
          inserterFilters: e.inserterFilters ? [...e.inserterFilters] : undefined,
        })),
      })),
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
        modules: this.equipmentGrid.modules.map((m) => ({ ...m })),
        storedEnergyMj: +this.equipmentGrid.storedEnergyMj.toFixed(2),
      },
      equipmentEffects: { ...this.equipmentEffects },
      circuitWireCount: this.circuitNetwork.wires.length,
      fallenTreeCount: this.fallenTrees.length,
      fallenOrangeCount: this.getFallenOrangeCount(),
      sausageDogCount: this.sausageDogSystem.dogs.length,
      railSummary: this.getRailNetworkSummary(),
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
    };
  }

  public isRailToolSelected(): boolean {
    return this.selectedTool === 'rail';
  }

  public isElevatedRailsUnlocked(): boolean {
    return this.freeBuildMode || this.unlockedTechs.has('elevated_rail');
  }

  public getRailPlannerLayer(): RailLayer {
    return this.railNetwork.railPlannerLayer;
  }

  public setRailPlannerLayer(layer: RailLayer): RailLayer {
    if (layer === 'elevated' && !this.isElevatedRailsUnlocked()) {
      return this.railNetwork.setRailPlannerLayer('ground');
    }
    return this.railNetwork.setRailPlannerLayer(layer);
  }

  public toggleRailPlannerLayer(): RailLayer {
    const next: RailLayer = this.railNetwork.railPlannerLayer === 'ground' ? 'elevated' : 'ground';
    return this.setRailPlannerLayer(next);
  }

  private evaluateSmartRailPlanAffordability(plan: SmartRailPlan): {
    netRails: number;
    netRamps: number;
    netSupports: number;
    affordable: boolean;
    missingSummary: string | null;
  } {
    let netRails = 0;
    for (let i = 0; i < plan.segments.length; i++) {
      const seg = plan.segments[i];
      if (!this.railNetwork.rails.has(railNodeKey(seg.gx, seg.gz, seg.layer))) {
        netRails++;
      }
    }
    let netRamps = 0;
    for (let i = 0; i < plan.ramps.length; i++) {
      const r = plan.ramps[i];
      if (!this.railNetwork.ramps.has(`${r.gx},${r.gz}`)) {
        netRamps++;
      }
    }
    let netSupports = 0;
    for (let i = 0; i < plan.supports.length; i++) {
      const s = plan.supports[i];
      if (!this.railNetwork.supports.has(`${s.gx},${s.gz}`)) {
        netSupports++;
      }
    }
    if (this.freeBuildMode) {
      return { netRails, netRamps, netSupports, affordable: true, missingSummary: null };
    }
    const railsAvail = this.getPocketItemCount('rail');
    const rampsAvail = this.getPocketItemCount('rail_ramp');
    const supsAvail = this.getPocketItemCount('rail_support');
    const missing: string[] = [];
    if (railsAvail < netRails) missing.push(`${netRails - railsAvail} Rail`);
    if (rampsAvail < netRamps) missing.push(`${netRamps - rampsAvail} Ramp`);
    if (supsAvail < netSupports) missing.push(`${netSupports - supsAvail} Pier`);
    return {
      netRails,
      netRamps,
      netSupports,
      affordable: missing.length === 0,
      missingSummary: missing.length > 0 ? `Need ${missing.join(', ')}` : null,
    };
  }

  public previewSmartRailPlan(
    startGx: number,
    startGz: number,
    endGx: number,
    endGz: number,
    startDir16?: RailDir16,
    startLayer?: RailLayer,
    endLayer?: RailLayer,
    opts?: {
      endDir16?: RailDir16 | null;
      autoInferStartHeading?: boolean;
      forceGhost?: boolean;
    }
  ): SmartRailPlan {
    const dir16 = startDir16 ?? capytorioDirToRailDir16(this.selectedDir);
    const activeLayer: RailLayer =
      this.railNetwork.railPlannerLayer === 'elevated' && this.isElevatedRailsUnlocked()
        ? 'elevated'
        : 'ground';
    const plan = this.railNetwork.planSmartRailPath(
      startGx,
      startGz,
      dir16,
      startLayer ?? activeLayer,
      endGx,
      endGz,
      endLayer ?? activeLayer,
      {
        elevatedRailsUnlocked: this.isElevatedRailsUnlocked(),
        endDir16: opts?.endDir16 ?? null,
        autoInferStartHeading: opts?.autoInferStartHeading ?? false,
        isTileWater: (gx, gz) => isCapytorioWaterTerrain(sampleCapytorioTerrain(gx, gz)),
        isTileBlockedGround: (gx, gz) => {
          const m = this.getMachineAt(gx, gz);
          if (!m) return false;
          if (m.variantItemId === 'rail') return false;
          return true;
        },
      }
    );
    if (plan.valid) {
      const afford = this.evaluateSmartRailPlanAffordability(plan);
      plan.requiredRails = afford.netRails;
      plan.requiredRamps = afford.netRamps;
      plan.requiredSupports = afford.netSupports;
      plan.affordable = afford.affordable;
      plan.missingSummary = afford.missingSummary ?? undefined;
      plan.isGhostPlan = Boolean(
        opts?.forceGhost || this.railNetwork.ghostPlanner.ghostModeEnabled || !afford.affordable
      );
    } else {
      plan.affordable = false;
      plan.missingSummary = undefined;
      plan.isGhostPlan = Boolean(opts?.forceGhost || this.railNetwork.ghostPlanner.ghostModeEnabled);
    }
    this.railNetwork.activeSmartRailPreview = plan;
    return plan;
  }

  public clearSmartRailPreview(): void {
    this.railNetwork.activeSmartRailPreview = null;
  }

  public commitSmartRailPlan(
    plan?: SmartRailPlan | null,
    opts?: { forceGhost?: boolean; fallbackToGhost?: boolean }
  ): {
    ok: boolean;
    placed: number;
    placedGhosts?: number;
    isGhost?: boolean;
    endGx?: number;
    endGz?: number;
    endDir16?: RailDir16;
    endLayer?: RailLayer;
    reason?: string;
  } {
    const activePlan = plan ?? this.railNetwork.activeSmartRailPreview;
    if (!activePlan || !activePlan.valid || activePlan.segments.length === 0) {
      return { ok: false, placed: 0, reason: activePlan?.reason ?? 'No valid rail plan to commit.' };
    }
    const afford = this.evaluateSmartRailPlanAffordability(activePlan);
    const commitAsGhost = Boolean(
      opts?.forceGhost ||
        this.railNetwork.ghostPlanner.ghostModeEnabled ||
        (opts?.fallbackToGhost && !afford.affordable)
    );

    if (commitAsGhost) {
      const placedGhosts = this.railNetwork.commitSmartRailPlanAsGhosts(activePlan);
      this.railNetwork.activeSmartRailPreview = null;
      if (placedGhosts > 0) {
        this.topologyRevision++;
        this.recordRecentTool('rail');
      }
      return {
        ok: true,
        placed: placedGhosts,
        placedGhosts,
        isGhost: true,
        endGx: activePlan.endGx,
        endGz: activePlan.endGz,
        endDir16: activePlan.endDir16,
        endLayer: activePlan.endLayer,
      };
    }

    if (!this.freeBuildMode) {
      const railsAvail = this.getPocketItemCount('rail');
      const rampsAvail = this.getPocketItemCount('rail_ramp');
      const supsAvail = this.getPocketItemCount('rail_support');
      if (railsAvail < afford.netRails) {
        return {
          ok: false,
          placed: 0,
          reason: `Need ${afford.netRails} Rail (have ${railsAvail}).`,
        };
      }
      if (rampsAvail < afford.netRamps) {
        return {
          ok: false,
          placed: 0,
          reason: `Need ${afford.netRamps} Rail ramp (have ${rampsAvail}).`,
        };
      }
      if (supsAvail < afford.netSupports) {
        return {
          ok: false,
          placed: 0,
          reason: `Need ${afford.netSupports} Rail support (have ${supsAvail}).`,
        };
      }
      if (afford.netRails > 0) this.consumePocketItem('rail', afford.netRails);
      if (afford.netRamps > 0) this.consumePocketItem('rail_ramp', afford.netRamps);
      if (afford.netSupports > 0) this.consumePocketItem('rail_support', afford.netSupports);
    }

    const placed = this.railNetwork.commitSmartRailPlan(activePlan);
    this.railNetwork.activeSmartRailPreview = null;
    if (placed > 0) {
      this.topologyRevision++;
      this.score += placed * 5;
      this.recordRecentTool('rail');
    }
    return {
      ok: true,
      placed,
      isGhost: false,
      endGx: activePlan.endGx,
      endGz: activePlan.endGz,
      endDir16: activePlan.endDir16,
      endLayer: activePlan.endLayer,
    };
  }

  public anchorRailGhostPlanner(
    gx: number,
    gz: number,
    opts?: { dir16?: RailDir16; layer?: RailLayer; headingLocked?: boolean }
  ): SmartRailPlan {
    const activeLayer: RailLayer =
      opts?.layer ??
      (this.railNetwork.railPlannerLayer === 'elevated' && this.isElevatedRailsUnlocked()
        ? 'elevated'
        : 'ground');
    const dir16 = opts?.dir16 ?? capytorioDirToRailDir16(this.selectedDir);
    this.railNetwork.anchorRailGhostPlanner(gx, gz, dir16, activeLayer, opts?.headingLocked ?? false);
    return this.updateRailGhostPlannerPreview(gx, gz);
  }

  public updateRailGhostPlannerPreview(
    hoverGx: number,
    hoverGz: number,
    forceGhost?: boolean
  ): SmartRailPlan {
    const gp = this.railNetwork.ghostPlanner;
    const endLayer: RailLayer =
      this.railNetwork.railPlannerLayer === 'elevated' && this.isElevatedRailsUnlocked()
        ? 'elevated'
        : 'ground';
    return this.previewSmartRailPlan(
      gp.anchorGx,
      gp.anchorGz,
      hoverGx,
      hoverGz,
      gp.anchorDir16,
      gp.anchorLayer,
      endLayer,
      {
        endDir16: gp.targetDir16,
        autoInferStartHeading: !gp.headingLocked,
        forceGhost,
      }
    );
  }

  public rotateRailGhostPlannerTarget(ccw = false): RailDir16 {
    return this.railNetwork.rotateRailGhostPlannerTarget(ccw);
  }

  public cancelRailGhostPlanner(): void {
    this.railNetwork.cancelRailGhostPlanner();
  }

  public setRailGhostMode(enabled: boolean): boolean {
    const next = this.railNetwork.setRailGhostMode(enabled);
    if (this.railNetwork.activeSmartRailPreview) {
      const p = this.railNetwork.activeSmartRailPreview;
      p.isGhostPlan = Boolean(next || p.affordable === false);
    }
    return next;
  }

  public toggleRailGhostMode(): boolean {
    return this.setRailGhostMode(!this.railNetwork.ghostPlanner.ghostModeEnabled);
  }

  public buildRailGhosts(): { builtRails: number; builtRamps: number; builtSupports: number; remaining: number } {
    const res = this.railNetwork.materializeRailGhosts({
      freeBuild: this.freeBuildMode,
      rails: this.getPocketItemCount('rail'),
      ramps: this.getPocketItemCount('rail_ramp'),
      supports: this.getPocketItemCount('rail_support'),
    });
    if (!this.freeBuildMode) {
      if (res.builtRails > 0) this.consumePocketItem('rail', res.builtRails);
      if (res.builtRamps > 0) this.consumePocketItem('rail_ramp', res.builtRamps);
      if (res.builtSupports > 0) this.consumePocketItem('rail_support', res.builtSupports);
    }
    const totalBuilt = res.builtRails + res.builtRamps + res.builtSupports;
    if (totalBuilt > 0) {
      this.topologyRevision++;
      this.score += totalBuilt * 5;
      this.recordRecentTool('rail');
    }
    return {
      ...res,
      remaining: this.railNetwork.getTotalGhostCount(),
    };
  }

  public clearAllRailGhosts(): number {
    const cleared = this.railNetwork.clearAllRailGhosts();
    if (cleared > 0) this.topologyRevision++;
    return cleared;
  }

  public embarkNearestVehicle(playerWx: number, playerWz: number): boolean {
    return this.railNetwork.embarkNearest(playerWx, playerWz);
  }

  public disembarkActiveVehicle(): { wx: number; wz: number } | null {
    return this.railNetwork.disembarkPlayer(this.railStepCallbacks.isWorldBlockedForGroundVehicle);
  }

  public applyActiveVehicleDriveInput(
    dt: number,
    steerInput: number,
    throttleInput: number,
    firePressed = false
  ): { wx: number; wy: number; wz: number; yaw: number; firedWeapon: boolean } | null {
    return this.railNetwork.applyPlayerDriveInput(
      dt,
      steerInput,
      throttleInput,
      firePressed,
      this.railStepCallbacks
    );
  }

  public getRailNetworkSummary(): NonNullable<CapytorioUiSnapshot['railSummary']> {
    const mv = this.railNetwork.getMountedVehicle();
    const mt = this.railNetwork.getMountedTrain();
    let mountedKind: DrivableVehicleKind | 'locomotive' | null = null;
    let mountedSpeedKmh = 0;
    let mountedFuelPct = 100;
    if (mv) {
      mountedKind = mv.kind;
      mountedSpeedKmh = Math.round(Math.abs(mv.speedMps) * 3.6);
      mountedFuelPct = mv.kind === 'spidertron' ? 100 : Math.min(100, Math.round((mv.fuelMj / 4) * 100));
    } else if (mt) {
      mountedKind = 'locomotive';
      mountedSpeedKmh = Math.round(Math.abs(mt.speedMps) * 3.6);
      const loco = mt.cars.find((c) => c.kind === 'locomotive');
      mountedFuelPct = loco ? Math.min(100, Math.round((loco.fuelMj / 4) * 100)) : 0;
    }
    const prev = this.railNetwork.activeSmartRailPreview;
    const gp = this.railNetwork.ghostPlanner;
    return {
      railLayer: this.railNetwork.railPlannerLayer,
      elevatedRailsUnlocked: this.isElevatedRailsUnlocked(),
      railCount: this.railNetwork.rails.size,
      signalCount: this.railNetwork.signals.size,
      stopCount: this.railNetwork.stops.size,
      trainCount: this.railNetwork.trains.length,
      vehicleCount: this.railNetwork.vehicles.length,
      mountedKind,
      mountedSpeedKmh,
      mountedFuelPct,
      previewValid: Boolean(prev?.valid),
      previewSegments: prev?.segments.length ?? 0,
      previewRamps: prev?.requiredRamps ?? 0,
      previewSupports: prev?.requiredSupports ?? 0,
      previewAffordable: Boolean(prev?.affordable ?? prev?.valid),
      previewIsGhost: Boolean(prev?.isGhostPlan),
      previewMissingSummary: prev?.missingSummary ?? null,
      previewReason: prev && !prev.valid ? (prev.reason ?? 'Blocked rail path') : null,
      ghostPlannerActive: gp.active,
      ghostModeEnabled: gp.ghostModeEnabled,
      ghostCount: this.railNetwork.getTotalGhostCount(),
      anchorGx: gp.active ? gp.anchorGx : null,
      anchorGz: gp.active ? gp.anchorGz : null,
      targetDir16: gp.active ? gp.targetDir16 : null,
    };
  }

  public serialize(): CapytorioSerializedState {
    this.ensureFluidNetworkSynced();
    this.fluidNetwork.syncFluidBoxesToMachines();
    return serializeCapytorioEngineState(this.serializerHost);
  }

  public hydrate(raw: CapytorioSerializedState): void {
    this.sausageDogSystem.reset();
    hydrateCapytorioEngineState(this.serializerHost, raw);
  }
}

export function sanitizeCapytorioState(raw: unknown): CapytorioSerializedState | undefined {
  return sanitizeCapytorioSerializedState(raw, (candidate) => new CapytorioFactoryEngine(candidate));
}
