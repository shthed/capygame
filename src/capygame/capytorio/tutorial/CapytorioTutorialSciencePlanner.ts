// Pure Deterministic Spatial Planner for the Capytorio Science & Labs Autopilot Tutorial
// Expands an existing Starter Factory (or runs after Starter auto-bootstrap) to automate
// Red (Automation), Green (Logistic), and Military science packs feeding a powered 4-Lab array.
// Zero Three.js dependencies — 100% unit-testable via node:test across any Capys World map seed.

import {
  CAPYTORIO_ELECTRIC_POLE_SPECS,
  CAPYTORIO_LANDING_PAD_GX,
  CAPYTORIO_LANDING_PAD_GZ,
  CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE,
  getCapytorioFootprint,
  getCapytorioSmeltSpec,
  isCapytorioElectricPoleVariant,
  isCapytorioStorageChest,
  type CapytorioDirection,
  type CapytorioItemId,
  type CapytorioMachineType,
  type CapytorioTechId,
} from '../core/CapytorioData';
import type { CapytorioFactoryEngine, CapytorioMachine } from '../sim/CapytorioFactoryEngine';
import { doesFootprintOverlapSupplyBounds } from '../networks/CapytorioElectricNetwork';
import {
  CAPYTORIO_DIR_DX,
  CAPYTORIO_DIR_DZ,
  computeMachineFrontEjectTile,
} from '../core/CapytorioLogisticsMath';
import {
  findNearestCapytorioResourceTiles,
  sampleCapytorioBaseResource,
} from '../mapgen/CapytorioTerrainGen';
import {
  createPlannedPowerNode,
  createTutorialPoleBudget,
  planMultiTierPoleBridge,
  reservePoleFootprint,
  type PlannedPowerNode,
  type TutorialElectricPoleId,
  type TutorialPoleBudget,
} from './CapytorioTutorialPowerRouter';
import {
  canUseTutorialLandfill,
  computeMachineSizeForDir,
  inferStaticBeltItemTopology,
  isRectAvailable,
  isTileAvailable,
  manhattan,
  reserveRect,
  tileKey,
  transformHubPoint,
  type GridCoord,
  type PlannedAdoptExisting,
  type PlannedBeltDrag,
  isSolidOreTile,
  type PlannedCopyPasteModule,
  type PlannedCopyPasteStampTarget,
  type PlannedMachineBuild,
  type PlannedPipeDrag,
  type PlannedTilePave,
  type PlannedVerifyOutput,
} from './CapytorioTutorialSpatialCore';
import {
  getMainGridNodes,
  reserveBeltTunnelSpans,
  routeBeltWithTunnels,
} from './CapytorioTutorialRouters';
import { inspectLiveFactorySupply } from './CapytorioFactorySupplyRegistry';
import {
  reserveInstantiatedStamp,
  type InstantiatedTutorialStamp,
  type ResolvedStampPort,
  type StampAnchorTarget,
  type TutorialStampMachineEntry,
  type TutorialStampSpec,
} from './CapytorioTutorialStampEngine';
import {
  attachSpineBehindModuleRunways,
  DEFAULT_MODULE_CLEARANCE_TILES,
  detectLiveFactoryZones,
  registerStampZone,
  searchSpacedStampPlacements,
  type BehindModuleExclusionStrip,
  type FactoryZoneMap,
} from './CapytorioTutorialZonePlanner';
import { solveProductionDag } from './CapytorioRecipeDagSolver';
import { createFactoryLibraryContext } from './CapytorioFactoryLibrary';
import {
  DEFAULT_INTRA_SPINE_BAY_GAP,
  DEFAULT_SPINE_CORRIDOR_WIDTH,
  getSpineCorridorLayout,
  inferLiveSpineFromEngine,
  planDualSidedSpineLayout,
  reserveCorridorExpansionAndSetbackLanes,
  reserveCorridorFluidChase,
  spineLocalToWorld,
  worldToSpineLocal,
  type PlacedSpineBay,
  type SpineSegment,
} from './CapytorioTutorialSpinePlanner';
import {
  planCorridorBusTapOff,
  planCorridorMainBusTrunk,
  routeSlimCorridorStreams,
  type CorridorEndpoint,
  type CorridorStreamRequest,
} from './CapytorioTutorialCorridorRouter';
import type { SynthesizedBayPlan } from './CapytorioTutorialBayGenerator';
import {
  findScalableMiningArrayCandidates,
  orientMiningArrayTowardTarget,
  STARTER_FULL_BELT_TARGET_DRILLS,
} from './CapytorioStarterTutorialPlanner';

/** Tighter intra-wing buffer between sibling Science stamps while foreign districts keep >= 12 tiles. */
const INTRA_SCIENCE_WING_BUFFER_TILES = 6;

export const MILITARY_SCIENCE_PREREQ_TECHS: readonly CapytorioTechId[] = [
  'stone_wall',
  'military',
  'steel_processing',
  'military_2',
  'military_science_pack',
] as const;

export const BLUE_OIL_GATHERING_PREREQ_TECHS: readonly CapytorioTechId[] = [
  'automation_2',
  'engine',
  'fluid_handling',
  'oil_gathering',
] as const;

export const BLUE_SCIENCE_PREREQ_TECHS: readonly CapytorioTechId[] = [
  'oil_processing',
  'sulfur_processing',
  'plastics',
  'advanced_circuit',
  'chemical_science_pack',
] as const;

export const PURPLE_SCIENCE_PREREQ_TECHS: readonly CapytorioTechId[] = [
  'railway',
  'advanced_material_processing_2',
  'productivity_module',
  'production_science_pack',
] as const;

export const YELLOW_SCIENCE_PREREQ_TECHS: readonly CapytorioTechId[] = [
  'advanced_oil_processing',
  'lubricant',
  'battery',
  'electric_engine',
  'robotics',
  'processing_unit',
  'low_density_structure',
  'utility_science_pack',
] as const;

export const SPACE_SCIENCE_PREREQ_TECHS: readonly CapytorioTechId[] = [
  'rocket_fuel',
  'rocket_silo',
] as const;

export const SCIENCE_LAB_TARGET_COUNT = 4;

export interface ScienceMilitaryTechGateAction {
  kind: 'await_military_tech';
  label: string;
  requiredTechs: readonly CapytorioTechId[];
  thought: string;
}

export interface ScienceTechGateAction {
  kind:
    | 'await_oil_gathering_tech'
    | 'await_blue_science_tech'
    | 'await_purple_science_tech'
    | 'await_yellow_science_tech'
    | 'await_space_science_tech';
  gateStage:
    | 'oil_gathering'
    | 'chemical_science'
    | 'production_science'
    | 'utility_science'
    | 'space_science';
  label: string;
  requiredTechs: readonly CapytorioTechId[];
  thought: string;
}

export interface ScienceVerifyOilTriggerAction {
  kind: 'verify_oil_trigger';
  label: string;
  pumpjackTile: GridCoord;
  thought: string;
}

export interface ScienceConfigureLandingPadAction {
  kind: 'configure_landing_pad';
  label: string;
  padCoord: GridCoord;
  requests: ReadonlyArray<{ itemId: CapytorioItemId; minCount: number }>;
  thought: string;
}

export interface ScienceLaunchOrbitalPlatformAction {
  kind: 'launch_orbital_platform';
  label: string;
  siloCoord: GridCoord;
  padCoord: GridCoord;
  thought: string;
}

export interface ScienceVerifyLabsAction {
  kind: 'verify_science_labs';
  label: string;
  stage: 'red_green' | 'all_three' | 'all_four' | 'purple' | 'yellow' | 'space';
  requiredPacks: readonly CapytorioItemId[];
  labAnchors: GridCoord[];
  thought: string;
}

export type ScienceTutorialAction =
  | PlannedAdoptExisting
  | PlannedTilePave
  | PlannedMachineBuild
  | PlannedBeltDrag
  | PlannedCopyPasteModule
  | PlannedPipeDrag
  | PlannedVerifyOutput
  | ScienceMilitaryTechGateAction
  | ScienceTechGateAction
  | ScienceVerifyOilTriggerAction
  | ScienceConfigureLandingPadAction
  | ScienceLaunchOrbitalPlatformAction
  | ScienceVerifyLabsAction;

export interface ScienceTutorialPhase {
  id: string;
  title: string;
  summary: string;
  actions: ScienceTutorialAction[];
}

export interface ScienceFactoryReadiness {
  hasIronPlates: boolean;
  hasCopperPlates: boolean;
  hasStoneBricks: boolean;
  hasGears: boolean;
  hasBelts: boolean;
  hasInserters: boolean;
  hasCoalSupply: boolean;
  starterReady: boolean;
  existingLabCount: number;
  existingRedAssemblerCount: number;
  existingGreenAssemblerCount: number;
  existingMilitaryAssemblerCount: number;
  existingBlueAssemblerCount: number;
  existingPurpleAssemblerCount?: number;
  existingYellowAssemblerCount?: number;
  existingRocketSiloCount?: number;
  existingCargoLandingPadCount?: number;
  existingPumpjackCount: number;
  existingRefineryCount: number;
  missingMilitaryTechs: CapytorioTechId[];
  militaryTechReady: boolean;
  missingOilGatheringTechs: CapytorioTechId[];
  oilGatheringTechReady: boolean;
  oilProcessingUnlocked: boolean;
  missingBlueScienceTechs: CapytorioTechId[];
  blueScienceTechReady: boolean;
  missingPurpleScienceTechs?: CapytorioTechId[];
  purpleScienceTechReady?: boolean;
  missingYellowScienceTechs?: CapytorioTechId[];
  yellowScienceTechReady?: boolean;
  missingSpaceScienceTechs?: CapytorioTechId[];
  spaceScienceTechReady?: boolean;
  factoryCenter: GridCoord;
}

export interface ScienceTutorialPlan {
  stage:
    | 'red_green_labs'
    | 'military_wing'
    | 'oil_gathering_pumpjack'
    | 'blue_science_wing'
    | 'purple_science_wing'
    | 'yellow_science_wing'
    | 'space_science_wing'
    | 'expand_in_place';
  phases: ScienceTutorialPhase[];
  labAnchors: GridCoord[];
  labStampBounds: { gx: number; gz: number; width: number; height: number } | null;
  labMilitaryPort: ResolvedStampPort | null;
  labBluePort: ResolvedStampPort | null;
  labPurpleYellowPort?: ResolvedStampPort | null;
  powerNodes: PlannedPowerNode[];
  targetRatesPerMin: {
    red: number;
    green: number;
    military: number;
    blue: number;
    purple?: number;
    yellow?: number;
    space?: number;
  };
}

export interface ScienceTutorialPlanResult {
  ok: boolean;
  plan: ScienceTutorialPlan | null;
  blockedReason: string | null;
}

export interface SciencePowerHeadroomAudit {
  needsPowerExpansion: boolean;
  satisfaction01: number;
  maxCapacityMw: number;
  totalDemandMw: number;
  headroomMw: number;
  utilization01: number;
  reason: string;
}

// ============================================================================
// Declarative Parametric Stamps (verified tile-by-tile, zero belt mixing)
// ============================================================================

function buildBeltRowEntries(
  lxStart: number,
  lxEnd: number,
  lz: number,
  dir: CapytorioDirection,
  label: string
): TutorialStampMachineEntry[] {
  const out: TutorialStampMachineEntry[] = [];
  if (dir === 3) {
    for (let lx = lxEnd; lx >= lxStart; lx--) {
      out.push({ machineType: 'belt', toolId: 'transport_belt', lx, lz, dir, label });
    }
  } else {
    for (let lx = lxStart; lx <= lxEnd; lx++) {
      out.push({ machineType: 'belt', toolId: 'transport_belt', lx, lz, dir, label });
    }
  }
  return out;
}

/**
 * 14x9 double-sided 4-Lab Research Array with Combined Red+Green Single-Belt Feed:
 * - Built-in West T-Junction Lane Merger:
 *     - (1,0) South (`red_in`, entry at (1,-1) outside North edge): loads Red Science onto Lane 0 (full half belt)
 *     - (0,2) East (`green_in`, entry at (-1,2) outside West edge) -> (1,2) North: loads Green Science onto Lane 1 (full half belt)
 *     - Row 1 (1..13, East): SINGLE Combined Red+Green Science Belt feeding all 4 Labs!
 * - Row 2: Standard inserters (lx=2,5,8,11) pull BOTH Red & Green from the 1 shared belt -> Labs Row 3
 * - Rows 3..5: 4 Labs (3x3 each at lx=2,5,8,11)
 * - Row 6: North-facing standard inserters (lx=3,6,9,12: Row 7 Military -> Lab Row 5) &
 *          North-facing long-handed inserters (lx=2,5,8,11: Row 8 Blue -> Lab Row 4)
 * - Row 7: Military Science Belt (East)
 * - Row 8: Chemical (Blue) Science Belt (East)
 * - Poles at (4,2), (10,2), (4,6), (10,6) guarantee 100% power coverage and wire links <= 6 tiles.
 * - Expansion Runway: 24-tile open East corridor (lx=14..37) for infinite 2-Lab extension slices!
 */
export const SCIENCE_LAB_ARRAY_STAMP: TutorialStampSpec = {
  id: 'science_lab_array_4',
  name: '4-Lab Combined Red+Green Single-Belt Research Array',
  width: 14,
  height: 9,
  allowMirror: true,
  entries: [
    // Built-in Red (Lane 0) + Green (Lane 1) half-belt T-junction merger onto 1 combined Lab belt
    { machineType: 'belt', toolId: 'transport_belt', lx: 1, lz: 0, dir: 2, label: 'Red Science Merge Entry' },
    ...buildBeltRowEntries(1, 13, 1, 1, 'Combined Red+Green Science Lab Belt'),
    { machineType: 'belt', toolId: 'transport_belt', lx: 0, lz: 2, dir: 1, label: 'Green Science Merge Stub' },
    { machineType: 'belt', toolId: 'transport_belt', lx: 1, lz: 2, dir: 0, label: 'Green Science Merge Entry' },
    {
      machineType: 'lab',
      toolId: 'lab',
      lx: 2,
      lz: 3,
      dir: 0,
      label: 'Research Lab #1',
      thought:
        'Red and Green Science merge onto opposite sides of one shared belt so all 4 Labs can grab both packs.',
    },
    { machineType: 'lab', toolId: 'lab', lx: 5, lz: 3, dir: 0, label: 'Research Lab #2' },
    { machineType: 'lab', toolId: 'lab', lx: 8, lz: 3, dir: 0, label: 'Research Lab #3' },
    { machineType: 'lab', toolId: 'lab', lx: 11, lz: 3, dir: 0, label: 'Research Lab #4' },
    // North single-belt Red+Green standard inserters & poles
    { machineType: 'inserter', toolId: 'inserter', lx: 2, lz: 2, dir: 2, label: 'Lab #1 Red+Green Inserter' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 4, lz: 2, dir: 0, label: 'Lab Array North Pole W' },
    { machineType: 'inserter', toolId: 'inserter', lx: 5, lz: 2, dir: 2, label: 'Lab #2 Red+Green Inserter' },
    { machineType: 'inserter', toolId: 'inserter', lx: 8, lz: 2, dir: 2, label: 'Lab #3 Red+Green Inserter' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 10, lz: 2, dir: 0, label: 'Lab Array North Pole E' },
    { machineType: 'inserter', toolId: 'inserter', lx: 11, lz: 2, dir: 2, label: 'Lab #4 Red+Green Inserter' },
    // South Military (reach 1: z=7 -> z=5) & Chemical/Blue (long-handed reach 2: z=8 -> z=4) inserters & poles
    ...buildBeltRowEntries(0, 13, 7, 1, 'Military Science Lab Belt'),
    ...buildBeltRowEntries(0, 13, 8, 1, 'Chemical Science Lab Belt'),
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 2, lz: 6, dir: 0, label: 'Lab #1 Blue Inserter' },
    { machineType: 'inserter', toolId: 'inserter', lx: 3, lz: 6, dir: 0, label: 'Lab #1 Military Inserter' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 4, lz: 6, dir: 0, label: 'Lab Array South Pole W' },
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 5, lz: 6, dir: 0, label: 'Lab #2 Blue Inserter' },
    { machineType: 'inserter', toolId: 'inserter', lx: 6, lz: 6, dir: 0, label: 'Lab #2 Military Inserter' },
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 8, lz: 6, dir: 0, label: 'Lab #3 Blue Inserter' },
    { machineType: 'inserter', toolId: 'inserter', lx: 9, lz: 6, dir: 0, label: 'Lab #3 Military Inserter' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 10, lz: 6, dir: 0, label: 'Lab Array South Pole E' },
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 11, lz: 6, dir: 0, label: 'Lab #4 Blue Inserter' },
    { machineType: 'inserter', toolId: 'inserter', lx: 12, lz: 6, dir: 0, label: 'Lab #4 Military Inserter' },
  ],
  ports: [
    { id: 'red_in', kind: 'belt', flow: 'input', lx: 1, lz: 0, dir: 2, resourceTag: 'automation_science_pack' },
    { id: 'green_in', kind: 'belt', flow: 'input', lx: 0, lz: 2, dir: 1, resourceTag: 'logistic_science_pack' },
    { id: 'military_in', kind: 'belt', flow: 'input', lx: 0, lz: 7, dir: 1, resourceTag: 'military_science_pack' },
    { id: 'blue_in', kind: 'belt', flow: 'input', lx: 0, lz: 8, dir: 1, resourceTag: 'chemical_science_pack' },
    { id: 'power_in', kind: 'power', flow: 'bidirectional', lx: 4, lz: 2, dir: 0 },
  ],
  expansionRunway: { lx: 14, lz: 0, width: 24, height: 9, required: false },
};

/**
 * 6x9 Repeatable 2-Lab Extension Slice:
 * Splices directly onto the downstream end of `SCIENCE_LAB_ARRAY_STAMP` (`lx = 14 + 6*k`) so
 * the combined Red+Green belt (Row 1), Military belt (Row 7), Blue belt (Row 8), and poles extend infinitely!
 */
export const SCIENCE_LAB_EXTENSION_STAMP: TutorialStampSpec = {
  id: 'science_lab_extension_2',
  name: '2-Lab Repeatable Extension Slice',
  width: 6,
  height: 9,
  allowMirror: true,
  entries: [
    ...buildBeltRowEntries(0, 5, 1, 1, 'Extended Combined Red+Green Science Belt'),
    {
      machineType: 'lab',
      toolId: 'lab',
      lx: 0,
      lz: 3,
      dir: 0,
      label: 'Expanded Research Lab #A',
      thought:
        'Splicing a 2-Lab extension directly onto the protected Lab runway extends the combined Red+Green belt with zero rerouting.',
    },
    { machineType: 'lab', toolId: 'lab', lx: 3, lz: 3, dir: 0, label: 'Expanded Research Lab #B' },
    { machineType: 'inserter', toolId: 'inserter', lx: 0, lz: 2, dir: 2, label: 'Ext Lab #A Red+Green Inserter' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 2, lz: 2, dir: 0, label: 'Ext Lab North Pole' },
    { machineType: 'inserter', toolId: 'inserter', lx: 3, lz: 2, dir: 2, label: 'Ext Lab #B Red+Green Inserter' },
    ...buildBeltRowEntries(0, 5, 7, 1, 'Extended Military Science Belt'),
    ...buildBeltRowEntries(0, 5, 8, 1, 'Extended Chemical Science Belt'),
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 0, lz: 6, dir: 0, label: 'Ext Lab #A Blue Inserter' },
    { machineType: 'inserter', toolId: 'inserter', lx: 1, lz: 6, dir: 0, label: 'Ext Lab #A Military Inserter' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 2, lz: 6, dir: 0, label: 'Ext Lab South Pole' },
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 3, lz: 6, dir: 0, label: 'Ext Lab #B Blue Inserter' },
    { machineType: 'inserter', toolId: 'inserter', lx: 4, lz: 6, dir: 0, label: 'Ext Lab #B Military Inserter' },
  ],
  ports: [
    { id: 'green_in', kind: 'belt', flow: 'input', lx: 0, lz: 1, dir: 1, resourceTag: 'logistic_science_pack' },
    { id: 'military_in', kind: 'belt', flow: 'input', lx: 0, lz: 7, dir: 1, resourceTag: 'military_science_pack' },
    { id: 'blue_in', kind: 'belt', flow: 'input', lx: 0, lz: 8, dir: 1, resourceTag: 'chemical_science_pack' },
    { id: 'power_in', kind: 'power', flow: 'bidirectional', lx: 2, lz: 2, dir: 0 },
  ],
  expansionRunway: { lx: 6, lz: 0, width: 12, height: 9, required: false },
};

/**
 * 6x7 Dedicated Extendable Iron Gear Line for Red Science (4.0 gears/s, open 12x7 East runway):
 * Completely separate from the Starter Mall so Science never drains base-expansion gear chests!
 */
export const SCIENCE_GEAR_LINE_STAMP: TutorialStampSpec = {
  id: 'science_red_gear_line',
  name: 'Dedicated Science Iron Gear Line',
  width: 6,
  height: 7,
  allowMirror: true,
  entries: [
    ...buildBeltRowEntries(0, 5, 0, 1, 'Science Gear Iron Belt'),
    { machineType: 'inserter', toolId: 'inserter', lx: 1, lz: 1, dir: 2, label: 'Sci Gear #1 Iron In' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 2, lz: 1, dir: 0, label: 'Sci Gear North Pole' },
    { machineType: 'inserter', toolId: 'inserter', lx: 4, lz: 1, dir: 2, label: 'Sci Gear #2 Iron In' },
    {
      machineType: 'assembler',
      toolId: 'assembling_machine_1',
      lx: 0,
      lz: 2,
      dir: 0,
      label: 'Science Iron Gear Assembler #1',
      recipeId: 'iron_gear_wheel',
      thought:
        'Dedicated extendable Iron Gear assemblers supply Red Science directly from the Iron plate bus—keeping the Starter Mall 100% separate for base expansion.',
    },
    {
      machineType: 'assembler',
      toolId: 'assembling_machine_1',
      lx: 3,
      lz: 2,
      dir: 0,
      label: 'Science Iron Gear Assembler #2',
      recipeId: 'iron_gear_wheel',
    },
    { machineType: 'inserter', toolId: 'inserter', lx: 1, lz: 5, dir: 2, label: 'Sci Gear #1 Out' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 2, lz: 5, dir: 0, label: 'Sci Gear South Pole' },
    { machineType: 'inserter', toolId: 'inserter', lx: 4, lz: 5, dir: 2, label: 'Sci Gear #2 Out' },
    ...buildBeltRowEntries(0, 5, 6, 3, 'Science Gear Output Belt'),
  ],
  ports: [
    { id: 'iron_in', kind: 'belt', flow: 'input', lx: 0, lz: 0, dir: 1, resourceTag: 'iron_plate' },
    { id: 'gear_out', kind: 'belt', flow: 'output', lx: 0, lz: 6, dir: 3, resourceTag: 'iron_gear_wheel' },
    { id: 'power_in', kind: 'power', flow: 'bidirectional', lx: 2, lz: 1, dir: 0 },
  ],
  expansionRunway: { lx: 6, lz: 0, width: 12, height: 7, required: false },
};

/**
 * 9x7 Dedicated Extendable Green Science Iron Gear Line with Built-In 50/50 Iron Pass-Through Splitter:
 * - Single `iron_in` at (0,0) splits 50/50 at (1,0..1): top feeds 2 East-expandable Iron Gear AM1s (lx=3..8, lz=2..4),
 *   bottom exits West at `iron_pass_out` (0,2) straight to the Belt & Inserter Feeder—keeping Main Bus Iron taps minimal.
 * - Open 12x7 East expansion runway allows tiling additional Iron Gear assemblers effortlessly.
 */
export const SCIENCE_GREEN_GEAR_LINE_STAMP: TutorialStampSpec = {
  id: 'science_green_gear_line',
  name: 'Dedicated Green Science Iron Gear Line',
  width: 9,
  height: 7,
  allowMirror: true,
  entries: [
    { machineType: 'belt', toolId: 'transport_belt', lx: 0, lz: 0, dir: 1, label: 'Green Gear Iron Intake' },
    { machineType: 'splitter', toolId: 'splitter', lx: 1, lz: 0, dir: 1, label: 'Green Logistics 50/50 Iron Splitter' },
    ...buildBeltRowEntries(2, 8, 0, 1, 'Green Gear Iron Feed Belt'),
    // Bottom 50% Iron pass-through routed cleanly out the West head at (0,2)
    { machineType: 'belt', toolId: 'transport_belt', lx: 2, lz: 1, dir: 2, label: 'Green Feeder Iron Turn' },
    { machineType: 'belt', toolId: 'transport_belt', lx: 2, lz: 2, dir: 3, label: 'Green Feeder Iron Pass E' },
    { machineType: 'belt', toolId: 'transport_belt', lx: 1, lz: 2, dir: 3, label: 'Green Feeder Iron Pass M' },
    { machineType: 'belt', toolId: 'transport_belt', lx: 0, lz: 2, dir: 3, label: 'Green Feeder Iron Pass Out' },
    { machineType: 'inserter', toolId: 'inserter', lx: 4, lz: 1, dir: 2, label: 'Green Gear #1 Iron In' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 5, lz: 1, dir: 0, label: 'Green Gear North Pole' },
    { machineType: 'inserter', toolId: 'inserter', lx: 7, lz: 1, dir: 2, label: 'Green Gear #2 Iron In' },
    {
      machineType: 'assembler',
      toolId: 'assembling_machine_1',
      lx: 3,
      lz: 2,
      dir: 0,
      label: 'Green Science Iron Gear Assembler #1',
      recipeId: 'iron_gear_wheel',
      thought:
        'A dedicated East-expandable Iron Gear line with a built-in 50/50 Iron pass-through feeds both Gears and Iron Plates to our Belt & Inserter rows from a single main-bus tap.',
    },
    {
      machineType: 'assembler',
      toolId: 'assembling_machine_1',
      lx: 6,
      lz: 2,
      dir: 0,
      label: 'Green Science Iron Gear Assembler #2',
      recipeId: 'iron_gear_wheel',
    },
    { machineType: 'inserter', toolId: 'inserter', lx: 4, lz: 5, dir: 2, label: 'Green Gear #1 Out' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 5, lz: 5, dir: 0, label: 'Green Gear South Pole' },
    { machineType: 'inserter', toolId: 'inserter', lx: 7, lz: 5, dir: 2, label: 'Green Gear #2 Out' },
    ...buildBeltRowEntries(0, 8, 6, 3, 'Green Gear Output Belt'),
  ],
  ports: [
    { id: 'iron_in', kind: 'belt', flow: 'input', lx: 0, lz: 0, dir: 1, resourceTag: 'iron_plate' },
    { id: 'iron_pass_out', kind: 'belt', flow: 'output', lx: 0, lz: 2, dir: 3, resourceTag: 'iron_plate' },
    { id: 'gear_out', kind: 'belt', flow: 'output', lx: 0, lz: 6, dir: 3, resourceTag: 'iron_gear_wheel' },
    { id: 'power_in', kind: 'power', flow: 'bidirectional', lx: 5, lz: 1, dir: 0 },
  ],
  expansionRunway: { lx: 9, lz: 0, width: 12, height: 7, required: false },
};

/**
 * 18x10 Extendable Double-Row 10-Assembler Red Science (Automation science pack) Production Line:
 * - Built-in West T-Junction Lane Merger with outer West stubs at (0,3) Copper & (0,5) Gear
 *   merges Copper (Lane 0) + Iron Gears (Lane 1) onto central mixed belt Row 4 East (lx=1..17).
 * - 5 North + 5 South assemblers (`10` AM1s = `2.0` packs/s nominal) output onto Row 5 West -> (2,9) South.
 * - Open 18x10 East expansion runway allows splicing repeatable 4-assembler slices right up to a full half-belt!
 */
export const RED_SCIENCE_WING_STAMP: TutorialStampSpec = {
  id: 'science_red_wing',
  name: 'Extendable 10-Assembler Red Science Line',
  width: 18,
  height: 10,
  allowMirror: true,
  entries: [
    // West T-merge head: Copper (0,3)->(1,3) South -> Lane 0, Gear (0,5)->(1,5) North -> Lane 1 of (1,4) East
    { machineType: 'belt', toolId: 'transport_belt', lx: 0, lz: 3, dir: 1, label: 'Red Line Copper Stub' },
    { machineType: 'belt', toolId: 'transport_belt', lx: 1, lz: 3, dir: 2, label: 'Red Line Copper Merge' },
    ...buildBeltRowEntries(1, 17, 4, 1, 'Red Science Mixed Copper+Gear Belt'),
    { machineType: 'belt', toolId: 'transport_belt', lx: 0, lz: 5, dir: 1, label: 'Red Line Gear Stub' },
    { machineType: 'belt', toolId: 'transport_belt', lx: 1, lz: 5, dir: 0, label: 'Red Line Gear Merge' },
    // Output spine: Row 5 West (17..3) -> vertical South exit (2,5..9)
    ...buildBeltRowEntries(3, 17, 5, 3, 'Red Science Output Spine'),
    { machineType: 'belt', toolId: 'transport_belt', lx: 2, lz: 5, dir: 2, label: 'Red Output Turn' },
    { machineType: 'belt', toolId: 'transport_belt', lx: 2, lz: 6, dir: 2, label: 'Red Output Exit' },
    { machineType: 'belt', toolId: 'transport_belt', lx: 2, lz: 7, dir: 2, label: 'Red Output Exit' },
    { machineType: 'belt', toolId: 'transport_belt', lx: 2, lz: 8, dir: 2, label: 'Red Output Exit' },
    { machineType: 'belt', toolId: 'transport_belt', lx: 2, lz: 9, dir: 2, label: 'Red Output Exit' },
    // North Row: 5 Red Science Assemblers + Inserters + Poles
    ...[3, 6, 9, 12, 15].flatMap((lx, idx) => [
      {
        machineType: 'assembler' as const,
        toolId: 'assembling_machine_1' as const,
        lx,
        lz: 0,
        dir: 0 as const,
        label: `Red Science Assembler #${idx + 1}`,
        recipeId: 'automation_science_pack' as const,
        ...(idx === 0
          ? {
              thought:
                'Red Science assemblers share one Copper and Gear belt down the middle and can be extended to the side whenever you need more research speed.',
            }
          : {}),
      },
      { machineType: 'inserter' as const, toolId: 'inserter' as const, lx, lz: 3, dir: 0 as const, label: `Red N#${idx + 1} In` },
      { machineType: 'inserter' as const, toolId: 'long_handed_inserter' as const, lx: lx + 1, lz: 3, dir: 2 as const, label: `Red N#${idx + 1} Out` },
    ]),
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 5, lz: 3, dir: 0, label: 'Red Line N Pole #1' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 11, lz: 3, dir: 0, label: 'Red Line N Pole #2' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 17, lz: 3, dir: 0, label: 'Red Line N Pole #3' },
    // South Row: 5 Red Science Assemblers + Inserters + Poles
    ...[3, 6, 9, 12, 15].flatMap((lx, idx) => [
      {
        machineType: 'assembler' as const,
        toolId: 'assembling_machine_1' as const,
        lx,
        lz: 7,
        dir: 0 as const,
        label: `Red Science Assembler #${idx + 6}`,
        recipeId: 'automation_science_pack' as const,
      },
      { machineType: 'inserter' as const, toolId: 'long_handed_inserter' as const, lx, lz: 6, dir: 2 as const, label: `Red S#${idx + 1} In` },
      { machineType: 'inserter' as const, toolId: 'inserter' as const, lx: lx + 1, lz: 6, dir: 0 as const, label: `Red S#${idx + 1} Out` },
    ]),
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 5, lz: 6, dir: 0, label: 'Red Line S Pole #1' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 11, lz: 6, dir: 0, label: 'Red Line S Pole #2' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 17, lz: 6, dir: 0, label: 'Red Line S Pole #3' },
  ],
  ports: [
    { id: 'copper_in', kind: 'belt', flow: 'input', lx: 0, lz: 3, dir: 1, resourceTag: 'copper_plate' },
    { id: 'gear_in', kind: 'belt', flow: 'input', lx: 0, lz: 5, dir: 1, resourceTag: 'iron_gear_wheel' },
    { id: 'red_out', kind: 'belt', flow: 'output', lx: 2, lz: 9, dir: 2, resourceTag: 'automation_science_pack' },
    { id: 'power_in', kind: 'power', flow: 'bidirectional', lx: 5, lz: 3, dir: 0 },
  ],
  expansionRunway: { lx: 18, lz: 0, width: 18, height: 10, required: false },
};

/**
 * 6x10 Repeatable 4-Assembler Red Science Extension Slice (splices onto Row 4 East + Row 5 West).
 */
export const RED_SCIENCE_WING_EXTENSION_STAMP: TutorialStampSpec = {
  id: 'science_red_wing_ext',
  name: 'Red Science 4-Assembler Extension Slice',
  width: 6,
  height: 10,
  allowMirror: true,
  entries: [
    ...buildBeltRowEntries(0, 5, 4, 1, 'Ext Red Mixed Input Belt'),
    ...buildBeltRowEntries(0, 5, 5, 3, 'Ext Red Output Belt'),
    ...[0, 3].flatMap((lx, idx) => [
      { machineType: 'assembler' as const, toolId: 'assembling_machine_1' as const, lx, lz: 0, dir: 0 as const, label: `Ext Red N#${idx + 1}`, recipeId: 'automation_science_pack' as const },
      { machineType: 'inserter' as const, toolId: 'inserter' as const, lx, lz: 3, dir: 0 as const, label: `Ext Red N#${idx + 1} In` },
      { machineType: 'inserter' as const, toolId: 'long_handed_inserter' as const, lx: lx + 1, lz: 3, dir: 2 as const, label: `Ext Red N#${idx + 1} Out` },
      { machineType: 'assembler' as const, toolId: 'assembling_machine_1' as const, lx, lz: 7, dir: 0 as const, label: `Ext Red S#${idx + 1}`, recipeId: 'automation_science_pack' as const },
      { machineType: 'inserter' as const, toolId: 'long_handed_inserter' as const, lx, lz: 6, dir: 2 as const, label: `Ext Red S#${idx + 1} In` },
      { machineType: 'inserter' as const, toolId: 'inserter' as const, lx: lx + 1, lz: 6, dir: 0 as const, label: `Ext Red S#${idx + 1} Out` },
    ]),
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 2, lz: 3, dir: 0, label: 'Ext Red N Pole' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 2, lz: 6, dir: 0, label: 'Ext Red S Pole' },
  ],
  ports: [
    { id: 'mixed_in', kind: 'belt', flow: 'input', lx: 0, lz: 4, dir: 1, resourceTag: 'copper_plate' },
    { id: 'red_out', kind: 'belt', flow: 'output', lx: 0, lz: 5, dir: 3, resourceTag: 'automation_science_pack' },
    { id: 'power_in', kind: 'power', flow: 'bidirectional', lx: 2, lz: 3, dir: 0 },
  ],
  expansionRunway: { lx: 6, lz: 0, width: 12, height: 10, required: false },
};

/**
 * 9x12 Dedicated Extendable 3:2 Copper Cable -> Electronic Circuit Line for Science (4.0 circuits/s):
 * Classic Factorio 3:2 direct-insertion ratio with open 12x12 East expansion runway.
 */
export const SCIENCE_CIRCUIT_LINE_STAMP: TutorialStampSpec = {
  id: 'science_circuit_line_3_2',
  name: 'Dedicated Science 3:2 Electronic Circuit Line',
  width: 9,
  height: 12,
  allowMirror: true,
  entries: [
    ...buildBeltRowEntries(0, 8, 0, 1, 'Science Circuit Copper Belt'),
    { machineType: 'inserter', toolId: 'inserter', lx: 1, lz: 1, dir: 2, label: 'Sci Cable #1 Copper In' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 2, lz: 1, dir: 0, label: 'Sci Circuit N Pole W' },
    { machineType: 'inserter', toolId: 'inserter', lx: 4, lz: 1, dir: 2, label: 'Sci Cable #2 Copper In' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 6, lz: 1, dir: 0, label: 'Sci Circuit N Pole E' },
    { machineType: 'inserter', toolId: 'inserter', lx: 7, lz: 1, dir: 2, label: 'Sci Cable #3 Copper In' },
    {
      machineType: 'assembler',
      toolId: 'assembling_machine_1',
      lx: 0,
      lz: 2,
      dir: 0,
      label: 'Science Copper Cable #1',
      recipeId: 'copper_cable',
      thought:
        'A dedicated 3:2 Copper Cable to Electronic Circuit line supplies Green Science mass production without touching our Starter Mall.',
    },
    { machineType: 'assembler', toolId: 'assembling_machine_1', lx: 3, lz: 2, dir: 0, label: 'Science Copper Cable #2', recipeId: 'copper_cable' },
    { machineType: 'assembler', toolId: 'assembling_machine_1', lx: 6, lz: 2, dir: 0, label: 'Science Copper Cable #3', recipeId: 'copper_cable' },
    // Direct-insertion 3:2 Cable -> Circuit bridge
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 0, lz: 5, dir: 0, label: 'Sci Circuit Mid Pole W' },
    { machineType: 'inserter', toolId: 'inserter', lx: 1, lz: 5, dir: 2, label: 'Cable #1 -> Circuit #1 A' },
    { machineType: 'inserter', toolId: 'inserter', lx: 2, lz: 5, dir: 2, label: 'Cable #1 -> Circuit #1 B' },
    { machineType: 'inserter', toolId: 'inserter', lx: 3, lz: 5, dir: 2, label: 'Cable #2 -> Circuit #1' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 4, lz: 5, dir: 0, label: 'Sci Circuit Mid Pole C' },
    { machineType: 'inserter', toolId: 'inserter', lx: 5, lz: 5, dir: 2, label: 'Cable #2 -> Circuit #2' },
    { machineType: 'inserter', toolId: 'inserter', lx: 6, lz: 5, dir: 2, label: 'Cable #3 -> Circuit #2 A' },
    { machineType: 'inserter', toolId: 'inserter', lx: 7, lz: 5, dir: 2, label: 'Cable #3 -> Circuit #2 B' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 8, lz: 5, dir: 0, label: 'Sci Circuit Mid Pole E' },
    { machineType: 'assembler', toolId: 'assembling_machine_1', lx: 1, lz: 6, dir: 0, label: 'Science Electronic Circuit #1', recipeId: 'electronic_circuit' },
    { machineType: 'assembler', toolId: 'assembling_machine_1', lx: 5, lz: 6, dir: 0, label: 'Science Electronic Circuit #2', recipeId: 'electronic_circuit' },
    // Row 9: Iron input (Row 10) & Circuit output (Row 11)
    { machineType: 'inserter', toolId: 'inserter', lx: 1, lz: 9, dir: 0, label: 'Sci Circuit #1 Iron In' },
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 2, lz: 9, dir: 2, label: 'Sci Circuit #1 Out' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 3, lz: 9, dir: 0, label: 'Sci Circuit S Pole W' },
    { machineType: 'inserter', toolId: 'inserter', lx: 5, lz: 9, dir: 0, label: 'Sci Circuit #2 Iron In' },
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 6, lz: 9, dir: 2, label: 'Sci Circuit #2 Out' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 7, lz: 9, dir: 0, label: 'Sci Circuit S Pole E' },
    ...buildBeltRowEntries(0, 8, 10, 1, 'Science Circuit Iron Belt'),
    ...buildBeltRowEntries(0, 8, 11, 3, 'Science Circuit Output Belt'),
  ],
  ports: [
    { id: 'copper_in', kind: 'belt', flow: 'input', lx: 0, lz: 0, dir: 1, resourceTag: 'copper_plate' },
    { id: 'iron_in', kind: 'belt', flow: 'input', lx: 0, lz: 10, dir: 1, resourceTag: 'iron_plate' },
    { id: 'circuit_out', kind: 'belt', flow: 'output', lx: 0, lz: 11, dir: 3, resourceTag: 'electronic_circuit' },
    { id: 'power_in', kind: 'power', flow: 'bidirectional', lx: 2, lz: 1, dir: 0 },
  ],
  expansionRunway: { lx: 9, lz: 0, width: 12, height: 12, required: false },
};

/**
 * 6x15 Dedicated Extendable Green Science Transport Belt & Inserter Production Line:
 * - North Row (lz=2..4): 2 Transport Belt assemblers (4.0/s) — pure single-recipe row, infinitely extendable East!
 * - Central Bus (lz=6..7): Shared Iron Plate (East) + dedicated Iron Gear (East, fed by `SCIENCE_GEAR_LINE_STAMP`)
 * - South Row (lz=9..11): 2 Inserter assemblers (2.0/s) — pure single-recipe row, infinitely extendable East!
 * - Bottom (lz=13..14): Electronic Circuit input (East) + Inserter output (West)
 * - Open 12x15 East expansion runway allows tiling additional 3-tile Belt/Inserter columns seamlessly.
 */
export const SCIENCE_LOGISTICS_FEEDER_STAMP: TutorialStampSpec = {
  id: 'science_green_logistics_feeder',
  name: 'Dedicated Science Belt & Inserter Feeder',
  width: 6,
  height: 15,
  allowMirror: true,
  entries: [
    ...buildBeltRowEntries(0, 5, 0, 3, 'Science Transport Belt Out'),
    { machineType: 'inserter', toolId: 'inserter', lx: 1, lz: 1, dir: 0, label: 'Sci Belt #1 Out Inserter' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 2, lz: 1, dir: 0, label: 'Sci Feeder Top Pole W' },
    { machineType: 'inserter', toolId: 'inserter', lx: 4, lz: 1, dir: 0, label: 'Sci Belt #2 Out Inserter' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 5, lz: 1, dir: 0, label: 'Sci Feeder Top Pole E' },
    // North Row: Pure extendable Transport Belt assemblers (tileable every 3 tiles East)
    {
      machineType: 'assembler',
      toolId: 'assembling_machine_1',
      lx: 0,
      lz: 2,
      dir: 0,
      label: 'Science Transport Belt Assembler #1',
      recipeId: 'transport_belt',
      thought:
        'Clean opposed Transport Belt and Inserter rows share a central Iron and Gear bus with an open East runway—so either line expands effortlessly by adding more assemblers to the right!',
    },
    { machineType: 'assembler', toolId: 'assembling_machine_1', lx: 3, lz: 2, dir: 0, label: 'Science Transport Belt Assembler #2', recipeId: 'transport_belt' },
    // Row 5: North inserter strip feeding Transport Belt assemblers from Row 6 Iron (East) & Row 7 Gear (East)
    { machineType: 'inserter', toolId: 'inserter', lx: 0, lz: 5, dir: 0, label: 'Sci Belt #1 Iron In' },
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 1, lz: 5, dir: 0, label: 'Sci Belt #1 Gear In' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 2, lz: 5, dir: 0, label: 'Sci Feeder Mid N Pole W' },
    { machineType: 'inserter', toolId: 'inserter', lx: 3, lz: 5, dir: 0, label: 'Sci Belt #2 Iron In' },
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 4, lz: 5, dir: 0, label: 'Sci Belt #2 Gear In' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 5, lz: 5, dir: 0, label: 'Sci Feeder Mid N Pole E' },
    // Row 6: Shared Iron Plate bus (East), Row 7: Dedicated Iron Gear bus (East)
    ...buildBeltRowEntries(0, 5, 6, 1, 'Science Logistics Iron Belt'),
    ...buildBeltRowEntries(0, 5, 7, 1, 'Science Logistics Gear Belt'),
    // Row 8: South inserter strip feeding Inserter assemblers from Row 6 Iron (East) & Row 7 Gear (East)
    // Place Inserter Gear In at lx=0,3 (1 tile upstream of Belt Gear In at lx=1,4) so both rows share trickle gears cleanly!
    { machineType: 'inserter', toolId: 'inserter', lx: 0, lz: 8, dir: 2, label: 'Sci Inserter #1 Gear In' },
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 1, lz: 8, dir: 2, label: 'Sci Inserter #1 Iron In' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 2, lz: 8, dir: 0, label: 'Sci Feeder Mid S Pole W' },
    { machineType: 'inserter', toolId: 'inserter', lx: 3, lz: 8, dir: 2, label: 'Sci Inserter #2 Gear In' },
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 4, lz: 8, dir: 2, label: 'Sci Inserter #2 Iron In' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 5, lz: 8, dir: 0, label: 'Sci Feeder Mid S Pole E' },
    // South Row: Pure extendable Inserter assemblers (tileable every 3 tiles East)
    { machineType: 'assembler', toolId: 'assembling_machine_1', lx: 0, lz: 9, dir: 0, label: 'Science Inserter Assembler #1', recipeId: 'inserter' },
    { machineType: 'assembler', toolId: 'assembling_machine_1', lx: 3, lz: 9, dir: 0, label: 'Science Inserter Assembler #2', recipeId: 'inserter' },
    // Row 12: Circuit input (Row 13 East) & Inserter output (Row 14 West)
    { machineType: 'inserter', toolId: 'inserter', lx: 0, lz: 12, dir: 0, label: 'Sci Inserter #1 Circuit In' },
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 1, lz: 12, dir: 2, label: 'Sci Inserter #1 Out' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 2, lz: 12, dir: 0, label: 'Sci Feeder Bottom Pole W' },
    { machineType: 'inserter', toolId: 'inserter', lx: 3, lz: 12, dir: 0, label: 'Sci Inserter #2 Circuit In' },
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 4, lz: 12, dir: 2, label: 'Sci Inserter #2 Out' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 5, lz: 12, dir: 0, label: 'Sci Feeder Bottom Pole E' },
    ...buildBeltRowEntries(0, 5, 13, 1, 'Science Logistics Circuit Belt'),
    ...buildBeltRowEntries(0, 5, 14, 3, 'Science Inserter Output Belt'),
  ],
  ports: [
    { id: 'belt_out', kind: 'belt', flow: 'output', lx: 0, lz: 0, dir: 3, resourceTag: 'transport_belt' },
    { id: 'iron_in', kind: 'belt', flow: 'input', lx: 0, lz: 6, dir: 1, resourceTag: 'iron_plate' },
    { id: 'gear_in', kind: 'belt', flow: 'input', lx: 0, lz: 7, dir: 1, resourceTag: 'iron_gear_wheel' },
    { id: 'circuit_in', kind: 'belt', flow: 'input', lx: 0, lz: 13, dir: 1, resourceTag: 'electronic_circuit' },
    { id: 'inserter_out', kind: 'belt', flow: 'output', lx: 0, lz: 14, dir: 3, resourceTag: 'inserter' },
    { id: 'power_in', kind: 'power', flow: 'bidirectional', lx: 2, lz: 5, dir: 0 },
  ],
  expansionRunway: { lx: 6, lz: 0, width: 12, height: 15, required: false },
};

/**
 * 21x10 Extendable Double-Row 12-Assembler Green Science (Logistic science pack) Production Line:
 * - Built-in West T-Junction Lane Merger with outer West stubs at (0,3) Belt & (0,5) Inserter
 *   merges Transport Belts (Lane 0) + Inserters (Lane 1) onto central mixed belt Row 4 East (lx=1..20).
 * - 6 North + 6 South assemblers (`12` AM1s = `2.0` packs/s nominal) output onto Row 5 West -> (2,9) South.
 * - Open 18x10 East expansion runway allows splicing repeatable 4-assembler slices right up to a full half-belt!
 */
export const GREEN_SCIENCE_WING_STAMP: TutorialStampSpec = {
  id: 'science_green_wing',
  name: 'Extendable 12-Assembler Green Science Line',
  width: 21,
  height: 10,
  allowMirror: true,
  entries: [
    // West T-merge head: Belt (0,3)->(1,3) South -> Lane 0, Inserter (0,5)->(1,5) North -> Lane 1 of (1,4) East
    { machineType: 'belt', toolId: 'transport_belt', lx: 0, lz: 3, dir: 1, label: 'Green Line Belt Stub' },
    { machineType: 'belt', toolId: 'transport_belt', lx: 1, lz: 3, dir: 2, label: 'Green Line Belt Merge' },
    ...buildBeltRowEntries(1, 20, 4, 1, 'Green Science Mixed Belt+Inserter Belt'),
    { machineType: 'belt', toolId: 'transport_belt', lx: 0, lz: 5, dir: 1, label: 'Green Line Inserter Stub' },
    { machineType: 'belt', toolId: 'transport_belt', lx: 1, lz: 5, dir: 0, label: 'Green Line Inserter Merge' },
    // Output spine: Row 5 West (20..3) -> vertical South exit (2,5..9)
    ...buildBeltRowEntries(3, 20, 5, 3, 'Green Science Output Spine'),
    { machineType: 'belt', toolId: 'transport_belt', lx: 2, lz: 5, dir: 2, label: 'Green Output Turn' },
    { machineType: 'belt', toolId: 'transport_belt', lx: 2, lz: 6, dir: 2, label: 'Green Output Exit' },
    { machineType: 'belt', toolId: 'transport_belt', lx: 2, lz: 7, dir: 2, label: 'Green Output Exit' },
    { machineType: 'belt', toolId: 'transport_belt', lx: 2, lz: 8, dir: 2, label: 'Green Output Exit' },
    { machineType: 'belt', toolId: 'transport_belt', lx: 2, lz: 9, dir: 2, label: 'Green Output Exit' },
    // North Row: 6 Green Science Assemblers + Inserters + Poles
    ...[3, 6, 9, 12, 15, 18].flatMap((lx, idx) => [
      {
        machineType: 'assembler' as const,
        toolId: 'assembling_machine_1' as const,
        lx,
        lz: 0,
        dir: 0 as const,
        label: `Green Science Assembler #${idx + 1}`,
        recipeId: 'logistic_science_pack' as const,
        ...(idx === 0
          ? {
              thought:
                'Twelve opposing Logistic Science assemblers turn our dedicated Belts and Inserters into Green Science, merging onto the opposite half-belt alongside Red Science for Labs!',
            }
          : {}),
      },
      { machineType: 'inserter' as const, toolId: 'inserter' as const, lx, lz: 3, dir: 0 as const, label: `Green N#${idx + 1} In` },
      { machineType: 'inserter' as const, toolId: 'long_handed_inserter' as const, lx: lx + 1, lz: 3, dir: 2 as const, label: `Green N#${idx + 1} Out` },
    ]),
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 5, lz: 3, dir: 0, label: 'Green Line N Pole #1' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 11, lz: 3, dir: 0, label: 'Green Line N Pole #2' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 17, lz: 3, dir: 0, label: 'Green Line N Pole #3' },
    // South Row: 6 Green Science Assemblers + Inserters + Poles
    ...[3, 6, 9, 12, 15, 18].flatMap((lx, idx) => [
      {
        machineType: 'assembler' as const,
        toolId: 'assembling_machine_1' as const,
        lx,
        lz: 7,
        dir: 0 as const,
        label: `Green Science Assembler #${idx + 7}`,
        recipeId: 'logistic_science_pack' as const,
      },
      { machineType: 'inserter' as const, toolId: 'long_handed_inserter' as const, lx, lz: 6, dir: 2 as const, label: `Green S#${idx + 1} In` },
      { machineType: 'inserter' as const, toolId: 'inserter' as const, lx: lx + 1, lz: 6, dir: 0 as const, label: `Green S#${idx + 1} Out` },
    ]),
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 5, lz: 6, dir: 0, label: 'Green Line S Pole #1' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 11, lz: 6, dir: 0, label: 'Green Line S Pole #2' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 17, lz: 6, dir: 0, label: 'Green Line S Pole #3' },
  ],
  ports: [
    { id: 'belt_in', kind: 'belt', flow: 'input', lx: 0, lz: 3, dir: 1, resourceTag: 'transport_belt' },
    { id: 'inserter_in', kind: 'belt', flow: 'input', lx: 0, lz: 5, dir: 1, resourceTag: 'inserter' },
    { id: 'green_out', kind: 'belt', flow: 'output', lx: 2, lz: 9, dir: 2, resourceTag: 'logistic_science_pack' },
    { id: 'power_in', kind: 'power', flow: 'bidirectional', lx: 5, lz: 3, dir: 0 },
  ],
  expansionRunway: { lx: 21, lz: 0, width: 18, height: 10, required: false },
};

/**
 * 6x10 Repeatable 4-Assembler Green Science Extension Slice (splices onto Row 4 East + Row 5 West).
 */
export const GREEN_SCIENCE_WING_EXTENSION_STAMP: TutorialStampSpec = {
  id: 'science_green_wing_ext',
  name: 'Green Science 4-Assembler Extension Slice',
  width: 6,
  height: 10,
  allowMirror: true,
  entries: [
    ...buildBeltRowEntries(0, 5, 4, 1, 'Ext Green Mixed Input Belt'),
    ...buildBeltRowEntries(0, 5, 5, 3, 'Ext Green Output Belt'),
    ...[0, 3].flatMap((lx, idx) => [
      { machineType: 'assembler' as const, toolId: 'assembling_machine_1' as const, lx, lz: 0, dir: 0 as const, label: `Ext Green N#${idx + 1}`, recipeId: 'logistic_science_pack' as const },
      { machineType: 'inserter' as const, toolId: 'inserter' as const, lx, lz: 3, dir: 0 as const, label: `Ext Green N#${idx + 1} In` },
      { machineType: 'inserter' as const, toolId: 'long_handed_inserter' as const, lx: lx + 1, lz: 3, dir: 2 as const, label: `Ext Green N#${idx + 1} Out` },
      { machineType: 'assembler' as const, toolId: 'assembling_machine_1' as const, lx, lz: 7, dir: 0 as const, label: `Ext Green S#${idx + 1}`, recipeId: 'logistic_science_pack' as const },
      { machineType: 'inserter' as const, toolId: 'long_handed_inserter' as const, lx, lz: 6, dir: 2 as const, label: `Ext Green S#${idx + 1} In` },
      { machineType: 'inserter' as const, toolId: 'inserter' as const, lx: lx + 1, lz: 6, dir: 0 as const, label: `Ext Green S#${idx + 1} Out` },
    ]),
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 2, lz: 3, dir: 0, label: 'Ext Green N Pole' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 2, lz: 6, dir: 0, label: 'Ext Green S Pole' },
  ],
  ports: [
    { id: 'mixed_in', kind: 'belt', flow: 'input', lx: 0, lz: 4, dir: 1, resourceTag: 'transport_belt' },
    { id: 'green_out', kind: 'belt', flow: 'output', lx: 0, lz: 5, dir: 3, resourceTag: 'logistic_science_pack' },
    { id: 'power_in', kind: 'power', flow: 'bidirectional', lx: 2, lz: 3, dir: 0 },
  ],
  expansionRunway: { lx: 6, lz: 0, width: 12, height: 10, required: false },
};

/**
 * 10x11 Splitter-Balanced Steel & Piercing Rounds Cell:
 * - Row 0..2: Iron Plate enters East at (9,0) West into an even 50/50 splitter at (8,0..1) so
 *   Firearm Magazine (top branch -> (1,2)) and Steel Furnace (bottom branch -> (9,2)) NEVER sit
 *   behind one another on a single serial belt — both receive supply immediately even under trickle flow!
 * - Row 3 (lx 0..8, dir=1 East): Coal Belt enters West (0,3) -> fuels Steel Furnace (8,5)
 * - Steel Furnace (8,5) -> direct inserter (7,5) -> Piercing Assembler (4,5)
 * - Firearm Assembler (0,5) -> direct inserter (3,5) -> Piercing Assembler (4,5)
 * - Row 10 (lx 0..6, dir=1 East): Copper Plate Belt -> long-handed inserter (4,8) -> Piercing Assembler (4,5)
 * - Row 9 (lx 5..9, dir=1 East): Piercing Rounds Output Belt (exits East at (9,9))
 */
export const MILITARY_STEEL_AMMO_STAMP: TutorialStampSpec = {
  id: 'science_military_steel_ammo',
  name: 'Steel & Piercing Rounds Cell',
  width: 10,
  height: 11,
  allowMirror: true,
  entries: [
    { machineType: 'belt', toolId: 'transport_belt', lx: 9, lz: 0, dir: 3, label: 'Ammo Iron Intake Belt' },
    { machineType: 'splitter', toolId: 'splitter', lx: 8, lz: 0, dir: 3, label: 'Ammo Iron 50/50 Splitter' },
    // Top 50% branch -> Firearm Magazine
    ...buildBeltRowEntries(2, 7, 0, 3, 'Firearm Iron Branch Belt'),
    { machineType: 'belt', toolId: 'transport_belt', lx: 1, lz: 0, dir: 2, label: 'Firearm Iron Corner' },
    { machineType: 'belt', toolId: 'transport_belt', lx: 1, lz: 1, dir: 2, label: 'Firearm Iron Turn' },
    { machineType: 'belt', toolId: 'transport_belt', lx: 1, lz: 2, dir: 2, label: 'Firearm Iron Feed' },
    // Bottom 50% branch -> Steel Furnace
    { machineType: 'belt', toolId: 'transport_belt', lx: 7, lz: 1, dir: 2, label: 'Steel Iron Branch Turn' },
    ...buildBeltRowEntries(7, 9, 2, 1, 'Steel Iron Feed Belt'),
    // Coal input belt
    ...buildBeltRowEntries(0, 8, 3, 1, 'Steel Furnace Coal Belt'),
    {
      machineType: 'assembler',
      toolId: 'assembling_machine_1',
      lx: 0,
      lz: 5,
      dir: 0,
      label: 'Firearm Magazine Assembler',
      recipeId: 'firearm_magazine',
    },
    {
      machineType: 'assembler',
      toolId: 'assembling_machine_1',
      lx: 4,
      lz: 5,
      dir: 0,
      label: 'Piercing Rounds Assembler',
      recipeId: 'piercing_rounds_magazine',
    },
    {
      machineType: 'furnace',
      toolId: 'stone_furnace',
      lx: 8,
      lz: 5,
      dir: 0,
      label: 'Steel Smelting Furnace',
      thought: 'Smelting Iron Plates a second time produces Steel Plates — splitting Iron evenly keeps both Steel and Firearm Magazines running together.',
    },
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 1, lz: 4, dir: 2, label: 'Firearm Iron Inserter' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 2, lz: 4, dir: 0, label: 'Ammo Cell Pole W' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 7, lz: 4, dir: 0, label: 'Ammo Cell Pole E' },
    { machineType: 'inserter', toolId: 'inserter', lx: 8, lz: 4, dir: 2, label: 'Steel Furnace Coal Inserter' },
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 9, lz: 4, dir: 2, label: 'Steel Furnace Iron Inserter' },
    { machineType: 'inserter', toolId: 'inserter', lx: 3, lz: 5, dir: 1, label: 'Firearm -> Piercing Direct Inserter' },
    { machineType: 'inserter', toolId: 'inserter', lx: 7, lz: 5, dir: 3, label: 'Steel -> Piercing Direct Inserter' },
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 4, lz: 8, dir: 0, label: 'Piercing Copper Inserter' },
    { machineType: 'inserter', toolId: 'inserter', lx: 5, lz: 8, dir: 2, label: 'Piercing Output Inserter' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 6, lz: 8, dir: 0, label: 'Ammo Cell Pole S' },
    ...buildBeltRowEntries(5, 9, 9, 1, 'Piercing Rounds Output Belt'),
    ...buildBeltRowEntries(0, 6, 10, 1, 'Piercing Copper Input Belt'),
  ],
  ports: [
    { id: 'iron_in', kind: 'belt', flow: 'input', lx: 9, lz: 0, dir: 3, resourceTag: 'iron_plate' },
    { id: 'coal_in', kind: 'belt', flow: 'input', lx: 0, lz: 3, dir: 1, resourceTag: 'coal' },
    { id: 'copper_in', kind: 'belt', flow: 'input', lx: 0, lz: 10, dir: 1, resourceTag: 'copper_plate' },
    { id: 'piercing_out', kind: 'belt', flow: 'output', lx: 9, lz: 9, dir: 1, resourceTag: 'piercing_rounds_magazine' },
    { id: 'power_in', kind: 'power', flow: 'bidirectional', lx: 2, lz: 4, dir: 0 },
  ],
};

/**
 * 7x8 Side-by-Side Grenade + Wall Cell (clean 1-tile center aisle prevents belt mixing):
 * - Row 0 (lx 0..2): Coal Belt East -> Grenade Assembler (0,3)
 * - Row 1 (lx 0..2): Iron Plate Belt East -> Grenade Assembler (0,3)
 * - Row 0 (lx 4..6): Stone Brick Belt West -> Wall Assembler (4,3)
 * - Row 7 (lx 0..2): Grenade Output Belt West (exits at (0,7))
 * - Row 7 (lx 4..6): Wall Output Belt East (exits at (6,7))
 */
export const MILITARY_GRENADE_WALL_STAMP: TutorialStampSpec = {
  id: 'science_military_grenade_wall',
  name: 'Grenade & Stone Wall Cell',
  width: 7,
  height: 8,
  allowMirror: true,
  entries: [
    ...buildBeltRowEntries(0, 2, 0, 1, 'Grenade Coal Belt'),
    ...buildBeltRowEntries(0, 2, 1, 1, 'Grenade Iron Belt'),
    ...buildBeltRowEntries(4, 6, 0, 3, 'Wall Stone Brick Belt'),
    {
      machineType: 'assembler',
      toolId: 'assembling_machine_1',
      lx: 0,
      lz: 3,
      dir: 0,
      label: 'Grenade Assembler',
      recipeId: 'grenade',
      thought: 'Grenades pair Coal and Iron Plates while Stone Walls convert Starter Stone Bricks — both feed Military Science.',
    },
    {
      machineType: 'assembler',
      toolId: 'assembling_machine_1',
      lx: 4,
      lz: 3,
      dir: 0,
      label: 'Stone Wall Assembler',
      recipeId: 'stone_wall',
    },
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 0, lz: 2, dir: 2, label: 'Grenade Coal Inserter' },
    { machineType: 'inserter', toolId: 'inserter', lx: 1, lz: 2, dir: 2, label: 'Grenade Iron Inserter' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 2, lz: 2, dir: 0, label: 'Grenade Cell Pole N' },
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 5, lz: 2, dir: 2, label: 'Wall Brick Inserter' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 6, lz: 2, dir: 0, label: 'Wall Cell Pole N' },
    { machineType: 'inserter', toolId: 'inserter', lx: 1, lz: 6, dir: 2, label: 'Grenade Output Inserter' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 2, lz: 6, dir: 0, label: 'Grenade Cell Pole S' },
    { machineType: 'inserter', toolId: 'inserter', lx: 5, lz: 6, dir: 2, label: 'Wall Output Inserter' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 6, lz: 6, dir: 0, label: 'Wall Cell Pole S' },
    ...buildBeltRowEntries(0, 2, 7, 3, 'Grenade Output Belt'),
    ...buildBeltRowEntries(4, 6, 7, 1, 'Wall Output Belt'),
  ],
  ports: [
    { id: 'coal_in', kind: 'belt', flow: 'input', lx: 0, lz: 0, dir: 1, resourceTag: 'coal' },
    { id: 'iron_in', kind: 'belt', flow: 'input', lx: 0, lz: 1, dir: 1, resourceTag: 'iron_plate' },
    { id: 'brick_in', kind: 'belt', flow: 'input', lx: 6, lz: 0, dir: 3, resourceTag: 'stone_brick' },
    { id: 'grenade_out', kind: 'belt', flow: 'output', lx: 0, lz: 7, dir: 3, resourceTag: 'grenade' },
    { id: 'wall_out', kind: 'belt', flow: 'output', lx: 6, lz: 7, dir: 1, resourceTag: 'stone_wall' },
    { id: 'power_in', kind: 'power', flow: 'bidirectional', lx: 2, lz: 2, dir: 0 },
  ],
};

/**
 * 6x9 Head-Fed / Head-Drained Two-Assembler Military Science Wing (3 un-mixed ingredient belts + 1 output belt):
 * - Row 0: Piercing Rounds Belt (East, enters (0,0)) -> long-handed inserters at Row 2
 * - Row 1: Grenade Belt (East, enters (0,1)) -> standard inserters at Row 2
 * - Rows 3..5: 2 Assemblers crafting `military_science_pack` (2 packs / 10s each)
 * - Row 6: long-handed inserters (North: Row 8 Wall Belt -> Row 4) + standard output inserters (South -> Row 7)
 * - Row 7: Military Science Output Belt (West, exits head at (0,7))
 * - Row 8: Stone Wall Belt (East, enters (0,8))
 * - Entire East tail (lx=6..17) stays 100% open for infinite 2-assembler expansion slices!
 */
export const MILITARY_SCIENCE_PACK_STAMP: TutorialStampSpec = {
  id: 'science_military_pack_wing',
  name: 'Military Science Wing',
  width: 6,
  height: 9,
  allowMirror: true,
  entries: [
    ...buildBeltRowEntries(0, 5, 0, 1, 'Military Piercing Input Belt'),
    ...buildBeltRowEntries(0, 5, 1, 1, 'Military Grenade Input Belt'),
    {
      machineType: 'assembler',
      toolId: 'assembling_machine_1',
      lx: 0,
      lz: 3,
      dir: 0,
      label: 'Military Science Assembler #1',
      recipeId: 'military_science_pack',
      thought:
        'Each Military Science craft yields 2 packs from Piercing Rounds, Grenades, and Walls — head-fed so the East tail stays wide open for scaling.',
    },
    {
      machineType: 'assembler',
      toolId: 'assembling_machine_1',
      lx: 3,
      lz: 3,
      dir: 0,
      label: 'Military Science Assembler #2',
      recipeId: 'military_science_pack',
    },
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 0, lz: 2, dir: 2, label: 'Mil #1 Piercing Inserter' },
    { machineType: 'inserter', toolId: 'inserter', lx: 1, lz: 2, dir: 2, label: 'Mil #1 Grenade Inserter' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 2, lz: 2, dir: 0, label: 'Military Wing Pole N' },
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 3, lz: 2, dir: 2, label: 'Mil #2 Piercing Inserter' },
    { machineType: 'inserter', toolId: 'inserter', lx: 4, lz: 2, dir: 2, label: 'Mil #2 Grenade Inserter' },
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 0, lz: 6, dir: 0, label: 'Mil #1 Wall Inserter' },
    { machineType: 'inserter', toolId: 'inserter', lx: 1, lz: 6, dir: 2, label: 'Mil #1 Output Inserter' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 2, lz: 6, dir: 0, label: 'Military Wing Pole S' },
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 3, lz: 6, dir: 0, label: 'Mil #2 Wall Inserter' },
    { machineType: 'inserter', toolId: 'inserter', lx: 4, lz: 6, dir: 2, label: 'Mil #2 Output Inserter' },
    ...buildBeltRowEntries(0, 5, 7, 3, 'Military Science Output Belt'),
    ...buildBeltRowEntries(0, 5, 8, 1, 'Military Wall Input Belt'),
  ],
  ports: [
    { id: 'piercing_in', kind: 'belt', flow: 'input', lx: 0, lz: 0, dir: 1, resourceTag: 'piercing_rounds_magazine' },
    { id: 'grenade_in', kind: 'belt', flow: 'input', lx: 0, lz: 1, dir: 1, resourceTag: 'grenade' },
    { id: 'wall_in', kind: 'belt', flow: 'input', lx: 0, lz: 8, dir: 1, resourceTag: 'stone_wall' },
    { id: 'military_out', kind: 'belt', flow: 'output', lx: 0, lz: 7, dir: 3, resourceTag: 'military_science_pack' },
    { id: 'power_in', kind: 'power', flow: 'bidirectional', lx: 2, lz: 2, dir: 0 },
  ],
  expansionRunway: { lx: 6, lz: 0, width: 12, height: 9, required: false },
};

export const MILITARY_SCIENCE_PACK_EXTENSION_STAMP: TutorialStampSpec = {
  ...MILITARY_SCIENCE_PACK_STAMP,
  id: 'science_military_pack_wing_ext',
  name: 'Military Science Wing Extension',
};

/**
 * 13x11 Corridor-Head (`lx = 0`) Splitter-Balanced Spine-Native Steel & Piercing Rounds Bay:
 * - All 5 belt ports live flush on `lx = 0` so the outward `+lx` runway stays 100% open.
 * - Splits Iron Plates via two even splitters (`50%` Main Bus Steel Furnace, `25%` Piercing Direct
 *   Steel Furnace, `25%` Firearm Magazine Assembler) so no module sits behind another on a serial
 *   belt and all three receive Iron simultaneously even under trickle flow!
 */
export const SPINE_MILITARY_STEEL_AMMO_STAMP: TutorialStampSpec = {
  id: 'science_spine_military_steel_ammo',
  name: 'Spine Steel & Piercing Rounds Bay',
  width: 13,
  height: 11,
  allowMirror: true,
  entries: [
    { machineType: 'belt', toolId: 'transport_belt', lx: 0, lz: 0, dir: 1, label: 'Spine Ammo Iron Intake' },
    { machineType: 'splitter', toolId: 'splitter', lx: 1, lz: 0, dir: 1, label: 'Spine Ammo Iron 50/50 Splitter' },
    // Bottom 50% branch of Splitter #1 -> Main Bus Steel Furnace (#2)
    { machineType: 'belt', toolId: 'transport_belt', lx: 2, lz: 1, dir: 2, label: 'Steel Bus Iron Branch Turn' },
    ...buildBeltRowEntries(1, 2, 2, 3, 'Steel Bus Iron Feed Belt'),
    // Top 50% branch of Splitter #1 -> Splitter #2 (25% Piercing Steel / 25% Firearm Magazine)
    ...buildBeltRowEntries(2, 4, 0, 1, 'Piercing Iron Trunk Belt'),
    { machineType: 'splitter', toolId: 'splitter', lx: 5, lz: 0, dir: 1, label: 'Piercing Iron 25/25 Splitter' },
    // Bottom 25% branch of Splitter #2 -> Piercing Direct Steel Furnace (#1)
    { machineType: 'belt', toolId: 'transport_belt', lx: 6, lz: 1, dir: 2, label: 'Piercing Steel Iron Turn' },
    ...buildBeltRowEntries(4, 6, 2, 3, 'Piercing Steel Iron Feed Belt'),
    // Top 25% branch of Splitter #2 -> Firearm Magazine Assembler
    ...buildBeltRowEntries(6, 10, 0, 1, 'Firearm Iron Branch Belt'),
    { machineType: 'belt', toolId: 'transport_belt', lx: 11, lz: 0, dir: 2, label: 'Firearm Iron Corner' },
    { machineType: 'belt', toolId: 'transport_belt', lx: 11, lz: 1, dir: 2, label: 'Firearm Iron Turn' },
    { machineType: 'belt', toolId: 'transport_belt', lx: 11, lz: 2, dir: 2, label: 'Firearm Iron Feed' },
    // Dedicated Coal Belt for both Stone Furnaces
    ...buildBeltRowEntries(0, 4, 3, 1, 'Spine Steel Furnace Coal Belt'),
    {
      machineType: 'furnace',
      toolId: 'stone_furnace',
      lx: 0,
      lz: 5,
      dir: 0,
      label: 'Steel Furnace',
      thought: 'Smelt extra Steel here so Engines and later science packs stay stocked.',
    },
    {
      machineType: 'furnace',
      toolId: 'stone_furnace',
      lx: 3,
      lz: 5,
      dir: 0,
      label: 'Steel Furnace (Piercing Direct)',
      thought: 'Splitting Iron evenly keeps both Steel furnaces and Firearm Magazines running together.',
    },
    {
      machineType: 'assembler',
      toolId: 'assembling_machine_1',
      lx: 6,
      lz: 5,
      dir: 0,
      label: 'Piercing Rounds Assembler',
      recipeId: 'piercing_rounds_magazine',
    },
    {
      machineType: 'assembler',
      toolId: 'assembling_machine_1',
      lx: 10,
      lz: 5,
      dir: 0,
      label: 'Firearm Magazine Assembler',
      recipeId: 'firearm_magazine',
    },
    { machineType: 'inserter', toolId: 'inserter', lx: 0, lz: 4, dir: 2, label: 'Steel #2 Coal Inserter' },
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 1, lz: 4, dir: 2, label: 'Steel #2 Iron Inserter' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 2, lz: 4, dir: 0, label: 'Spine Ammo Pole NW' },
    { machineType: 'inserter', toolId: 'inserter', lx: 3, lz: 4, dir: 2, label: 'Steel #1 Coal Inserter' },
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 4, lz: 4, dir: 2, label: 'Steel #1 Iron Inserter' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 7, lz: 4, dir: 0, label: 'Spine Ammo Pole NC' },
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 11, lz: 4, dir: 2, label: 'Firearm Iron Inserter' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 12, lz: 4, dir: 0, label: 'Spine Ammo Pole NE' },
    { machineType: 'inserter', toolId: 'inserter', lx: 5, lz: 5, dir: 1, label: 'Steel -> Piercing Direct Inserter' },
    { machineType: 'inserter', toolId: 'inserter', lx: 9, lz: 5, dir: 3, label: 'Firearm -> Piercing Direct Inserter' },
    { machineType: 'inserter', toolId: 'inserter', lx: 1, lz: 7, dir: 2, label: 'Steel Bus Output Inserter' },
    ...buildBeltRowEntries(0, 1, 8, 3, 'Spine Surplus Steel Output Belt'),
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 2, lz: 8, dir: 0, label: 'Spine Ammo Pole SW' },
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 6, lz: 8, dir: 0, label: 'Piercing Copper Inserter' },
    { machineType: 'inserter', toolId: 'inserter', lx: 7, lz: 8, dir: 2, label: 'Piercing Output Inserter' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 8, lz: 8, dir: 0, label: 'Spine Ammo Pole SE' },
    ...buildBeltRowEntries(0, 7, 9, 3, 'Spine Piercing Output Belt'),
    ...buildBeltRowEntries(0, 6, 10, 1, 'Spine Piercing Copper Belt'),
  ],
  ports: [
    { id: 'iron_in', kind: 'belt', flow: 'input', lx: 0, lz: 0, dir: 1, resourceTag: 'iron_plate' },
    { id: 'coal_in', kind: 'belt', flow: 'input', lx: 0, lz: 3, dir: 1, resourceTag: 'coal' },
    { id: 'steel_out', kind: 'belt', flow: 'output', lx: 0, lz: 8, dir: 3, resourceTag: 'steel_plate' },
    { id: 'piercing_out', kind: 'belt', flow: 'output', lx: 0, lz: 9, dir: 3, resourceTag: 'piercing_rounds_magazine' },
    { id: 'copper_in', kind: 'belt', flow: 'input', lx: 0, lz: 10, dir: 1, resourceTag: 'copper_plate' },
    { id: 'power_in', kind: 'power', flow: 'bidirectional', lx: 2, lz: 4, dir: 0 },
  ],
  expansionRunway: { lx: 13, lz: 0, width: 8, height: 11, required: false },
};

/**
 * 7x10 Corridor-Head (`lx = 0`) Spine-Native Grenade & Stone Wall Bay:
 * - All 5 belt ports live flush on `lx = 0`, leaving the outward `+lx` tail completely open.
 * - Coal stays strictly off the Main Bus (tapped locally into `coal_in` at `(0, 8)`).
 */
export const SPINE_MILITARY_GRENADE_WALL_STAMP: TutorialStampSpec = {
  id: 'science_spine_military_grenade_wall',
  name: 'Spine Grenade & Stone Wall Bay',
  width: 7,
  height: 10,
  allowMirror: true,
  entries: [
    ...buildBeltRowEntries(0, 6, 0, 1, 'Spine Wall Stone Brick Belt'),
    ...buildBeltRowEntries(0, 2, 1, 1, 'Spine Grenade Iron Belt'),
    {
      machineType: 'assembler',
      toolId: 'assembling_machine_1',
      lx: 0,
      lz: 3,
      dir: 0,
      label: 'Grenade Assembler',
      recipeId: 'grenade',
      thought: 'Grenades pair off-bus Coal with Main Bus Iron Plates while Stone Walls convert Starter Stone Bricks along the same corridor head.',
    },
    {
      machineType: 'assembler',
      toolId: 'assembling_machine_1',
      lx: 4,
      lz: 3,
      dir: 0,
      label: 'Stone Wall Assembler',
      recipeId: 'stone_wall',
    },
    { machineType: 'inserter', toolId: 'inserter', lx: 1, lz: 2, dir: 2, label: 'Grenade Iron Inserter' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 2, lz: 2, dir: 0, label: 'Spine Grenade Pole NW' },
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 5, lz: 2, dir: 2, label: 'Wall Brick Inserter' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 6, lz: 2, dir: 0, label: 'Spine Wall Pole NE' },
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 0, lz: 6, dir: 0, label: 'Grenade Coal Inserter' },
    { machineType: 'inserter', toolId: 'inserter', lx: 1, lz: 6, dir: 2, label: 'Grenade Output Inserter' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 2, lz: 6, dir: 0, label: 'Spine Grenade Pole SW' },
    { machineType: 'inserter', toolId: 'inserter', lx: 5, lz: 6, dir: 2, label: 'Wall Output Inserter' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 6, lz: 6, dir: 0, label: 'Spine Wall Pole SE' },
    ...buildBeltRowEntries(0, 2, 7, 3, 'Spine Grenade Output Belt'),
    { machineType: 'belt', toolId: 'transport_belt', lx: 5, lz: 7, dir: 2, label: 'Wall Output Chute #1' },
    ...buildBeltRowEntries(0, 2, 8, 1, 'Spine Grenade Coal Belt'),
    { machineType: 'belt', toolId: 'transport_belt', lx: 5, lz: 8, dir: 2, label: 'Wall Output Chute #2' },
    ...buildBeltRowEntries(0, 5, 9, 3, 'Spine Wall Output Belt'),
  ],
  ports: [
    { id: 'brick_in', kind: 'belt', flow: 'input', lx: 0, lz: 0, dir: 1, resourceTag: 'stone_brick' },
    { id: 'iron_in', kind: 'belt', flow: 'input', lx: 0, lz: 1, dir: 1, resourceTag: 'iron_plate' },
    { id: 'grenade_out', kind: 'belt', flow: 'output', lx: 0, lz: 7, dir: 3, resourceTag: 'grenade' },
    { id: 'coal_in', kind: 'belt', flow: 'input', lx: 0, lz: 8, dir: 1, resourceTag: 'coal' },
    { id: 'wall_out', kind: 'belt', flow: 'output', lx: 0, lz: 9, dir: 3, resourceTag: 'stone_wall' },
    { id: 'power_in', kind: 'power', flow: 'bidirectional', lx: 2, lz: 2, dir: 0 },
  ],
  expansionRunway: { lx: 7, lz: 0, width: 8, height: 10, required: false },
};

// ============================================================================
// Live Factory Inspection & Producer Tapping
// ============================================================================

export function getPort(inst: InstantiatedTutorialStamp, portId: string): ResolvedStampPort {
  const found = inst.ports.find((p) => p.id === portId);
  if (!found) {
    throw new Error(`Missing port "${portId}" on stamp "${inst.stampId}"`);
  }
  return found;
}

function getMachineFootprintRect(m: CapytorioMachine): { gx: number; gz: number; w: number; h: number } {
  const fp = getCapytorioFootprint(m.type, m.variantItemId, m.dir);
  return {
    gx: m.gx,
    gz: m.gz,
    w: fp.width,
    h: fp.height,
  };
}

function doesMachineProduceItem(engine: CapytorioFactoryEngine, m: CapytorioMachine, itemId: CapytorioItemId): boolean {
  if (m.type === 'assembler' && m.recipeId === itemId) return true;
  if (m.type === 'drill') {
    const fp = getMachineFootprintRect(m);
    for (let dx = 0; dx < fp.w; dx++) {
      for (let dz = 0; dz < fp.h; dz++) {
        const res = sampleCapytorioBaseResource(fp.gx + dx, fp.gz + dz);
        if (res?.resource === itemId) return true;
      }
    }
    if ((m.outputBuffer[itemId] ?? 0) > 0) return true;
  }
  if (m.type === 'furnace') {
    if ((m.outputBuffer[itemId] ?? 0) > 0) return true;
    const staticOut = inferStaticBeltItemTopology(engine).furnaceOutputByKey.get(tileKey(m.gx, m.gz));
    if (staticOut) return staticOut === itemId;
    // If the furnace already outputs a different item, it is definitively smelting that item, not itemId
    for (const k in m.outputBuffer) {
      if (k !== itemId && (m.outputBuffer[k as CapytorioItemId] ?? 0) > 0) return false;
    }
    let hasOtherSmeltInput = false;
    for (const k in m.inputBuffer) {
      if ((m.inputBuffer[k as CapytorioItemId] ?? 0) <= 0) continue;
      const spec = getCapytorioSmeltSpec(k as CapytorioItemId);
      if (spec) {
        if (spec.result === itemId) return true;
        hasOtherSmeltInput = true;
      }
    }
    if (hasOtherSmeltInput) return false;
    // Also detect furnace fed by an inserter that actually deposits ore/plates smelting to itemId INTO this furnace
    const fp = getMachineFootprintRect(m);
    for (let dx = -2; dx <= fp.w + 1; dx++) {
      for (let dz = -2; dz <= fp.h + 1; dz++) {
        if (dx >= 0 && dx < fp.w && dz >= 0 && dz < fp.h) continue;
        const nb = engine.getMachineAt(fp.gx + dx, fp.gz + dz);
        if (!nb || nb.type !== 'inserter') continue;
        const reach = nb.variantItemId === 'long_handed_inserter' ? 2 : 1;
        const dropGx = nb.gx + CAPYTORIO_DIR_DX[nb.dir] * reach;
        const dropGz = nb.gz + CAPYTORIO_DIR_DZ[nb.dir] * reach;
        if (dropGx < fp.gx || dropGx >= fp.gx + fp.w || dropGz < fp.gz || dropGz >= fp.gz + fp.h) {
          continue;
        }
        const srcGx = nb.gx - CAPYTORIO_DIR_DX[nb.dir] * reach;
        const srcGz = nb.gz - CAPYTORIO_DIR_DZ[nb.dir] * reach;
        const srcM = engine.getMachineAt(srcGx, srcGz);
        if (!srcM) continue;
        if (srcM.type === 'belt' || srcM.type === 'tunnel' || srcM.type === 'splitter') {
          for (let bi = 0; bi < srcM.beltItems.length; bi++) {
            const spec = getCapytorioSmeltSpec(srcM.beltItems[bi].item);
            if (spec && spec.result === itemId) return true;
          }
        }
      }
    }
  }
  if (isCapytorioStorageChest(m)) {
    if ((m.outputBuffer[itemId] ?? 0) > 0) return true;
    const staticTopo = inferStaticBeltItemTopology(engine);
    // Check if an adjacent inserter deposits from a producer of itemId into this chest
    for (let dir = 0; dir < 4; dir++) {
      const ix = m.gx - CAPYTORIO_DIR_DX[dir];
      const iz = m.gz - CAPYTORIO_DIR_DZ[dir];
      const ins = engine.getMachineAt(ix, iz);
      if (!ins || ins.type !== 'inserter' || ins.dir !== dir) continue;
      const sx = ix - CAPYTORIO_DIR_DX[dir];
      const sz = iz - CAPYTORIO_DIR_DZ[dir];
      const srcM = engine.getMachineAt(sx, sz);
      if (!srcM) continue;
      if (srcM.type === 'assembler' && srcM.recipeId === itemId) return true;
      if (srcM.type === 'furnace') {
        if ((srcM.outputBuffer[itemId] ?? 0) > 0) return true;
        if (staticTopo.furnaceOutputByKey.get(tileKey(srcM.gx, srcM.gz)) === itemId) return true;
        for (const k in srcM.inputBuffer) {
          if ((srcM.inputBuffer[k as CapytorioItemId] ?? 0) <= 0) continue;
          const spec = getCapytorioSmeltSpec(k as CapytorioItemId);
          if (spec && spec.result === itemId) return true;
        }
      }
      if (srcM.type === 'belt' || srcM.type === 'splitter' || srcM.type === 'tunnel') {
        for (let bi = 0; bi < srcM.beltItems.length; bi++) {
          if (srcM.beltItems[bi].item === itemId) return true;
        }
        const inf = staticTopo.beltItemsByTile.get(tileKey(sx, sz));
        if (inf && inf.size === 1 && inf.has(itemId)) return true;
      }
    }
  }
  return false;
}

export function inspectScienceFactoryReadiness(engine: CapytorioFactoryEngine): ScienceFactoryReadiness {
  const machines = Array.from(engine.machines.values());
  let hasIronPlates = false;
  let hasCopperPlates = false;
  let hasStoneBricks = false;
  let hasGears = false;
  let hasBelts = false;
  let hasInserters = false;
  let hasCoalSupply = false;
  let existingLabCount = 0;
  let existingRedAssemblerCount = 0;
  let existingGreenAssemblerCount = 0;
  let existingMilitaryAssemblerCount = 0;
  let existingBlueAssemblerCount = 0;
  let existingPurpleAssemblerCount = 0;
  let existingYellowAssemblerCount = 0;
  let existingRocketSiloCount = 0;
  let existingCargoLandingPadCount = 0;
  let existingPumpjackCount = 0;
  let existingRefineryCount = 0;

  let sumX = 0;
  let sumZ = 0;
  let countCenter = 0;

  for (let i = 0; i < machines.length; i++) {
    const m = machines[i];
    if (m.type === 'lab' && (m.variantItemId ?? 'lab') === 'lab') {
      existingLabCount++;
    }
    if (m.variantItemId === 'rocket_silo') existingRocketSiloCount++;
    if (m.variantItemId === 'cargo_landing_pad') existingCargoLandingPadCount++;
    if (m.type === 'assembler') {
      if (m.variantItemId === 'oil_refinery') existingRefineryCount++;
      if (m.recipeId === 'automation_science_pack') existingRedAssemblerCount++;
      if (m.recipeId === 'logistic_science_pack') existingGreenAssemblerCount++;
      if (m.recipeId === 'military_science_pack') existingMilitaryAssemblerCount++;
      if (m.recipeId === 'chemical_science_pack') existingBlueAssemblerCount++;
      if (m.recipeId === 'production_science_pack') existingPurpleAssemblerCount++;
      if (m.recipeId === 'utility_science_pack') existingYellowAssemblerCount++;
      if (m.recipeId === 'iron_gear_wheel') hasGears = true;
      if (m.recipeId === 'transport_belt') hasBelts = true;
      if (m.recipeId === 'inserter') hasInserters = true;
      sumX += m.gx;
      sumZ += m.gz;
      countCenter++;
    }
    if (m.type === 'furnace') {
      if (doesMachineProduceItem(engine, m, 'iron_plate')) hasIronPlates = true;
      if (doesMachineProduceItem(engine, m, 'copper_plate')) hasCopperPlates = true;
      if (doesMachineProduceItem(engine, m, 'stone_brick')) hasStoneBricks = true;
      sumX += m.gx;
      sumZ += m.gz;
      countCenter++;
    }
    if (isCapytorioStorageChest(m)) {
      if (doesMachineProduceItem(engine, m, 'iron_plate')) hasIronPlates = true;
      if (doesMachineProduceItem(engine, m, 'copper_plate')) hasCopperPlates = true;
      if (doesMachineProduceItem(engine, m, 'stone_brick')) hasStoneBricks = true;
      if (doesMachineProduceItem(engine, m, 'iron_gear_wheel')) hasGears = true;
      if (doesMachineProduceItem(engine, m, 'transport_belt')) hasBelts = true;
      if (doesMachineProduceItem(engine, m, 'inserter')) hasInserters = true;
      if (doesMachineProduceItem(engine, m, 'coal')) hasCoalSupply = true;
    }
    if (m.type === 'drill') {
      if (m.variantItemId === 'pumpjack') existingPumpjackCount++;
      if (doesMachineProduceItem(engine, m, 'coal')) {
        hasCoalSupply = true;
      }
    }
  }

  // Also allow checking items flowing on belts if furnaces were momentarily empty
  if (!hasIronPlates || !hasCopperPlates || !hasStoneBricks) {
    for (let i = 0; i < machines.length; i++) {
      const m = machines[i];
      if (m.type !== 'belt' && m.type !== 'splitter' && m.type !== 'tunnel') continue;
      for (let j = 0; j < m.beltItems.length; j++) {
        const it = m.beltItems[j].item;
        if (it === 'iron_plate') hasIronPlates = true;
        if (it === 'copper_plate') hasCopperPlates = true;
        if (it === 'stone_brick') hasStoneBricks = true;
      }
    }
  }

  const unlockedSet = new Set(engine.getUiSnapshot().unlockedTechs);
  const missingMilitaryTechs: CapytorioTechId[] = [];
  for (let i = 0; i < MILITARY_SCIENCE_PREREQ_TECHS.length; i++) {
    const tid = MILITARY_SCIENCE_PREREQ_TECHS[i];
    if (!unlockedSet.has(tid)) {
      missingMilitaryTechs.push(tid);
    }
  }

  const militaryTechReady =
    engine.isRecipeUnlocked('military_science_pack') &&
    engine.isRecipeUnlocked('piercing_rounds_magazine') &&
    engine.isRecipeUnlocked('grenade') &&
    engine.isRecipeUnlocked('stone_wall') &&
    engine.isRecipeUnlocked('steel_plate');

  const missingOilGatheringTechs: CapytorioTechId[] = [];
  for (let i = 0; i < BLUE_OIL_GATHERING_PREREQ_TECHS.length; i++) {
    const tid = BLUE_OIL_GATHERING_PREREQ_TECHS[i];
    if (!unlockedSet.has(tid)) {
      missingOilGatheringTechs.push(tid);
    }
  }

  const oilGatheringTechReady =
    unlockedSet.has('oil_gathering') && engine.isRecipeUnlocked('pumpjack');
  const oilProcessingUnlocked =
    unlockedSet.has('oil_processing') && engine.isRecipeUnlocked('oil_refinery');

  const missingBlueScienceTechs: CapytorioTechId[] = [];
  for (let i = 0; i < BLUE_SCIENCE_PREREQ_TECHS.length; i++) {
    const tid = BLUE_SCIENCE_PREREQ_TECHS[i];
    if (!unlockedSet.has(tid)) {
      missingBlueScienceTechs.push(tid);
    }
  }

  const blueScienceTechReady =
    oilProcessingUnlocked &&
    engine.isRecipeUnlocked('chemical_plant') &&
    engine.isRecipeUnlocked('basic_oil_processing') &&
    engine.isRecipeUnlocked('sulfur') &&
    engine.isRecipeUnlocked('plastic_bar') &&
    engine.isRecipeUnlocked('advanced_circuit') &&
    engine.isRecipeUnlocked('engine_unit') &&
    engine.isRecipeUnlocked('chemical_science_pack');

  const missingPurpleScienceTechs = PURPLE_SCIENCE_PREREQ_TECHS.filter((tid) => !unlockedSet.has(tid));
  const purpleScienceTechReady =
    engine.isRecipeUnlocked('production_science_pack') &&
    engine.isRecipeUnlocked('rail') &&
    engine.isRecipeUnlocked('electric_furnace') &&
    engine.isRecipeUnlocked('productivity_module');

  const missingYellowScienceTechs = YELLOW_SCIENCE_PREREQ_TECHS.filter((tid) => !unlockedSet.has(tid));
  const yellowScienceTechReady =
    engine.isRecipeUnlocked('utility_science_pack') &&
    engine.isRecipeUnlocked('processing_unit') &&
    engine.isRecipeUnlocked('low_density_structure') &&
    engine.isRecipeUnlocked('bee_frame') &&
    engine.isRecipeUnlocked('electric_engine_unit') &&
    engine.isRecipeUnlocked('battery') &&
    engine.isRecipeUnlocked('lubricant') &&
    engine.isRecipeUnlocked('sulfuric_acid');

  const missingSpaceScienceTechs = SPACE_SCIENCE_PREREQ_TECHS.filter((tid) => !unlockedSet.has(tid));
  const spaceScienceTechReady =
    engine.isRecipeUnlocked('rocket_silo') &&
    engine.isRecipeUnlocked('rocket_fuel') &&
    engine.isRecipeUnlocked('cargo_landing_pad');

  const factoryCenter: GridCoord =
    countCenter > 0
      ? { gx: Math.round(sumX / countCenter), gz: Math.round(sumZ / countCenter) }
      : { gx: CAPYTORIO_LANDING_PAD_GX, gz: CAPYTORIO_LANDING_PAD_GZ };

  return {
    hasIronPlates,
    hasCopperPlates,
    hasStoneBricks,
    hasGears,
    hasBelts,
    hasInserters,
    hasCoalSupply,
    starterReady:
      hasIronPlates &&
      hasCopperPlates &&
      hasStoneBricks &&
      hasGears &&
      hasBelts &&
      hasInserters,
    existingLabCount,
    existingRedAssemblerCount,
    existingGreenAssemblerCount,
    existingMilitaryAssemblerCount,
    existingBlueAssemblerCount,
    existingPurpleAssemblerCount,
    existingYellowAssemblerCount,
    existingRocketSiloCount,
    existingCargoLandingPadCount,
    existingPumpjackCount,
    existingRefineryCount,
    missingMilitaryTechs,
    militaryTechReady,
    missingOilGatheringTechs,
    oilGatheringTechReady,
    oilProcessingUnlocked,
    missingBlueScienceTechs,
    blueScienceTechReady,
    missingPurpleScienceTechs,
    purpleScienceTechReady,
    missingYellowScienceTechs,
    yellowScienceTechReady,
    missingSpaceScienceTechs,
    spaceScienceTechReady,
    factoryCenter,
  };
}

interface ProducerTapCandidate {
  sourceMachine: CapytorioMachine;
  inserterGx: number;
  inserterGz: number;
  inserterDir: CapytorioDirection;
  inserterToolId: 'inserter' | 'long_handed_inserter';
  beltStartGx: number;
  beltStartGz: number;
  score: number;
}

/**
 * Finds the cleanest open perimeter taps (1 Inserter or reach-2 Long-handed Inserter pulling out
 * onto 1 Belt start tile) on an existing chest, assembler, furnace, drill, or belt producing `itemId`.
 */
function findTapCandidatesOnExistingProducer(
  engine: CapytorioFactoryEngine,
  itemId: CapytorioItemId,
  targetPort: GridCoord,
  reserved: ReadonlySet<string>,
  preferChestsFirst: boolean = true,
  maxCandidates: number = 12,
  tappedSources?: ReadonlySet<string>
): ProducerTapCandidate[] {
  const machines = Array.from(engine.machines.values());
  const staticTopo = inferStaticBeltItemTopology(engine);
  const candidates: ProducerTapCandidate[] = [];

  let hasLiveBeltForItem = false;
  for (let i = 0; i < machines.length; i++) {
    const bm = machines[i];
    if (bm.type !== 'belt' || bm.beltItems.length === 0) continue;
    let allMatch = true;
    for (let bi = 0; bi < bm.beltItems.length; bi++) {
      if (bm.beltItems[bi].item !== itemId) {
        allMatch = false;
        break;
      }
    }
    if (allMatch) {
      hasLiveBeltForItem = true;
      break;
    }
  }

  for (let i = 0; i < machines.length; i++) {
    const m = machines[i];
    const isChest = isCapytorioStorageChest(m);
    const isBelt = m.type === 'belt';
    const isProducer =
      isChest || m.type === 'assembler' || m.type === 'furnace' || m.type === 'drill' || isBelt;
    if (!isProducer) continue;
    if (isBelt) {
      if (isSolidOreTile(m.gx, m.gz)) continue;
      const bKey = tileKey(m.gx, m.gz);
      if (m.beltItems.length === 0) {
        const inf = staticTopo.beltItemsByTile.get(bKey);
        if (!inf || inf.size !== 1 || !inf.has(itemId)) continue;
      } else {
        let allMatch = true;
        for (let bi = 0; bi < m.beltItems.length; bi++) {
          if (m.beltItems[bi].item !== itemId) {
            allMatch = false;
            break;
          }
        }
        if (!allMatch) continue;
      }
      // Also check immediate upstream belt tile so we never tap a sushi/mixed belt that momentarily holds one itemId
      const prevGx = m.gx - CAPYTORIO_DIR_DX[m.dir];
      const prevGz = m.gz - CAPYTORIO_DIR_DZ[m.dir];
      const prevM = engine.getMachineAt(prevGx, prevGz);
      if (prevM && prevM.type === 'belt') {
        if (prevM.beltItems.length > 0) {
          let prevPure = true;
          for (let bi = 0; bi < prevM.beltItems.length; bi++) {
            if (prevM.beltItems[bi].item !== itemId) {
              prevPure = false;
              break;
            }
          }
          if (!prevPure) continue;
        } else {
          const prevInf = staticTopo.beltItemsByTile.get(tileKey(prevGx, prevGz));
          if (prevInf && (prevInf.size > 1 || !prevInf.has(itemId))) continue;
        }
      }
    } else {
      if (!doesMachineProduceItem(engine, m, itemId)) continue;
      if (isChest) {
        // Never tap a mixed storage chest (e.g. a Starter mall chest holding multiple item types) with an unfiltered inserter
        let chestPure = true;
        for (const k in m.outputBuffer) {
          if ((m.outputBuffer[k as CapytorioItemId] ?? 0) > 0 && k !== itemId) {
            chestPure = false;
            break;
          }
        }
        if (!chestPure) continue;
      }
    }

    const fp = getMachineFootprintRect(m);
    const sourceKey = tileKey(m.gx, m.gz);
    const alreadyTappedInPlan = tappedSources?.has(sourceKey) ?? false;
    // Detect if a storage chest already has an existing output inserter pulling from it in the live world,
    // because adding a faster long_handed_inserter (1.4x) onto the same 1-item chest starves slower inserters (1.0x).
    let chestHasExistingOutTap = false;
    if (isChest) {
      for (let d = 0 as CapytorioDirection; d < 4; d = (d + 1) as CapytorioDirection) {
        const adj = engine.getMachineAt(m.gx + CAPYTORIO_DIR_DX[d], m.gz + CAPYTORIO_DIR_DZ[d]);
        if (adj && adj.type === 'inserter' && adj.dir === d) {
          chestHasExistingOutTap = true;
          break;
        }
      }
    }
    let beltDeadEndPenalty = 0;
    if (isBelt) {
      if (hasLiveBeltForItem && m.beltItems.length === 0) {
        beltDeadEndPenalty += 180;
      }
      const nextM = engine.getMachineAt(
        m.gx + CAPYTORIO_DIR_DX[m.dir],
        m.gz + CAPYTORIO_DIR_DZ[m.dir]
      );
      if (
        !nextM ||
        (nextM.type !== 'belt' && nextM.type !== 'tunnel' && nextM.type !== 'splitter')
      ) {
        beltDeadEndPenalty += 45;
      }
      // Check if an adjacent reach-1 or reach-2 inserter is already draining this belt tile into a consumer building
      for (let d = 0 as CapytorioDirection; d < 4; d = (d + 1) as CapytorioDirection) {
        for (let reach = 1; reach <= 2; reach++) {
          const adj = engine.getMachineAt(
            m.gx + CAPYTORIO_DIR_DX[d] * reach,
            m.gz + CAPYTORIO_DIR_DZ[d] * reach
          );
          if (adj && adj.type === 'inserter' && adj.dir === d) {
            const insReach = adj.variantItemId === 'long_handed_inserter' ? 2 : 1;
            if (insReach !== reach) continue;
            const dst = engine.getMachineAt(
              adj.gx + CAPYTORIO_DIR_DX[d] * insReach,
              adj.gz + CAPYTORIO_DIR_DZ[d] * insReach
            );
            if (dst && (dst.type === 'assembler' || dst.type === 'furnace' || dst.type === 'lab')) {
              beltDeadEndPenalty += 35;
              break;
            }
          }
        }
        if (beltDeadEndPenalty >= 80 && !hasLiveBeltForItem) break;
      }
    }
    const furnaceHasActivity =
      m.type === 'furnace' &&
      ((m.outputBuffer[itemId] ?? 0) > 0 || Object.keys(m.inputBuffer).length > 0);
    const basePriority =
      (isChest
        ? preferChestsFirst
          ? -100
          : -40
        : isBelt
          ? -60 + beltDeadEndPenalty
          : m.type === 'assembler'
            ? -50
            : m.type === 'furnace'
              ? furnaceHasActivity
                ? -20
                : 60
              : -10) + (alreadyTappedInPlan ? (isChest ? 220 : 90) : 0);

    for (let dir = 0 as CapytorioDirection; dir < 4; dir = (dir + 1) as CapytorioDirection) {
      const dx = CAPYTORIO_DIR_DX[dir];
      const dz = CAPYTORIO_DIR_DZ[dir];
      // Enumerate tiles along the face of `fp` facing `dir`
      const faceTiles: GridCoord[] = [];
      if (dir === 0) {
        for (let x = fp.gx; x < fp.gx + fp.w; x++) faceTiles.push({ gx: x, gz: fp.gz - 1 });
      } else if (dir === 2) {
        for (let x = fp.gx; x < fp.gx + fp.w; x++) faceTiles.push({ gx: x, gz: fp.gz + fp.h });
      } else if (dir === 1) {
        for (let z = fp.gz; z < fp.gz + fp.h; z++) faceTiles.push({ gx: fp.gx + fp.w, gz: z });
      } else {
        for (let z = fp.gz; z < fp.gz + fp.h; z++) faceTiles.push({ gx: fp.gx - 1, gz: z });
      }

      const depthAlongDir = dir === 0 || dir === 2 ? fp.h : fp.w;

      const isDrillSource = m.type === 'drill';
      for (let f = 0; f < faceTiles.length; f++) {
        const ins = faceTiles[f];
        // 1. Standard reach-1 inserter right on the face
        const bStartGx = ins.gx + dx;
        const bStartGz = ins.gz + dz;
        const stdOnOre = isSolidOreTile(ins.gx, ins.gz) || isSolidOreTile(bStartGx, bStartGz);
        if (
          (!stdOnOre || isDrillSource) &&
          isTileAvailable(engine, reserved, ins.gx, ins.gz) &&
          isTileAvailable(engine, reserved, bStartGx, bStartGz)
        ) {
          const dist = manhattan({ gx: bStartGx, gz: bStartGz }, targetPort);
          candidates.push({
            sourceMachine: m,
            inserterGx: ins.gx,
            inserterGz: ins.gz,
            inserterDir: dir,
            inserterToolId: 'inserter',
            beltStartGx: bStartGx,
            beltStartGz: bStartGz,
            score: basePriority + dist + (stdOnOre ? 400 : 0),
          });
        }

        // 2. Reach-2 long_handed_inserter on the face (for 2x2+ / 3x3+ buildings) jumping over a 1-tile perimeter belt
        if (depthAlongDir >= 2) {
          const longDropGx = ins.gx + dx * 2;
          const longDropGz = ins.gz + dz * 2;
          const longOnOre = isSolidOreTile(ins.gx, ins.gz) || isSolidOreTile(longDropGx, longDropGz);
          if (
            (!longOnOre || isDrillSource) &&
            isTileAvailable(engine, reserved, ins.gx, ins.gz) &&
            isTileAvailable(engine, reserved, longDropGx, longDropGz)
          ) {
            const dist = manhattan({ gx: longDropGx, gz: longDropGz }, targetPort);
            candidates.push({
              sourceMachine: m,
              inserterGx: ins.gx,
              inserterGz: ins.gz,
              inserterDir: dir,
              inserterToolId: 'long_handed_inserter',
              beltStartGx: longDropGx,
              beltStartGz: longDropGz,
              score: basePriority + 8 + dist + (longOnOre ? 400 : 0),
            });
          }
        }

        // 3. Reach-2 long_handed_inserter standing 2 tiles out from the face (works even on 1x1 chests!)
        const farInsGx = ins.gx + dx;
        const farInsGz = ins.gz + dz;
        const farDropGx = farInsGx + dx * 2;
        const farDropGz = farInsGz + dz * 2;
        const farOnOre = isSolidOreTile(farInsGx, farInsGz) || isSolidOreTile(farDropGx, farDropGz);
        if (
          (!farOnOre || isDrillSource) &&
          isTileAvailable(engine, reserved, farInsGx, farInsGz) &&
          isTileAvailable(engine, reserved, farDropGx, farDropGz)
        ) {
          const dist = manhattan({ gx: farDropGx, gz: farDropGz }, targetPort);
          const longChestPenalty = isChest && (chestHasExistingOutTap || alreadyTappedInPlan) ? 140 : 0;
          candidates.push({
            sourceMachine: m,
            inserterGx: farInsGx,
            inserterGz: farInsGz,
            inserterDir: dir,
            inserterToolId: 'long_handed_inserter',
            beltStartGx: farDropGx,
            beltStartGz: farDropGz,
            score: basePriority + 12 + longChestPenalty + dist + (farOnOre ? 400 : 0),
          });
        }
      }
    }
  }

  candidates.sort((a, b) => a.score - b.score);
  return candidates.slice(0, maxCandidates);
}

interface CoalDrillCandidate {
  gx: number;
  gz: number;
  dir: CapytorioDirection;
  ejectGx: number;
  ejectGz: number;
  poleGx: number;
  poleGz: number;
  score: number;
}

export interface PlannedCoalTrunkState {
  /** Straight off-ore Coal trunk belt tiles already scheduled in the current planning pass. */
  beltTiles: Array<{ gx: number; gz: number; dir: CapytorioDirection }>;
  /** Keys of trunk tiles already tapped by a splitter in this planning pass. */
  tappedKeys: Set<string>;
}

/**
 * Collects the full contiguous Coal patch tiles around the nearest Coal tile to `nearTarget`
 * so `findScalableMiningArrayCandidates` packs Coal identically to Iron and Copper patches.
 */
function collectNearestCoalPatchTiles(
  nearTarget: GridCoord,
  maxRadius: number = 360
): GridCoord[] {
  let seeds = findNearestCapytorioResourceTiles('coal', nearTarget.gx, nearTarget.gz, maxRadius, 12);
  if (seeds.length === 0) {
    seeds = findNearestCapytorioResourceTiles(
      'coal',
      CAPYTORIO_LANDING_PAD_GX,
      CAPYTORIO_LANDING_PAD_GZ,
      maxRadius,
      12
    );
  }
  if (seeds.length === 0) return [];

  const anchor = seeds[0];
  const patch: GridCoord[] = [];
  const visited = new Set<string>();
  const queue: GridCoord[] = [anchor];
  visited.add(tileKey(anchor.gx, anchor.gz));
  let head = 0;
  const maxPatchTiles = 1600;
  while (head < queue.length && patch.length < maxPatchTiles) {
    const cur = queue[head++];
    patch.push(cur);
    for (let dz = -2; dz <= 2; dz++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (dx === 0 && dz === 0) continue;
        const nx = cur.gx + dx;
        const nz = cur.gz + dz;
        const k = tileKey(nx, nz);
        if (visited.has(k)) continue;
        if (sampleCapytorioBaseResource(nx, nz)?.resource === 'coal') {
          visited.add(k);
          queue.push({ gx: nx, gz: nz });
        }
      }
    }
  }
  return patch;
}

/**
 * Records straight, off-ore, non-tunnel belt segments from a planned belt drag into `trunk`
 * so subsequent Coal consumers in the same tutorial stage can branch off via even 50/50 splitters.
 */
function recordStraightTrunkTiles(
  drag: PlannedBeltDrag,
  trunk: PlannedCoalTrunkState | undefined
): void {
  if (!trunk || drag.path.length < 3) return;
  const tunnelKeys = new Set<string>();
  if (drag.tunnels) {
    for (let i = 0; i < drag.tunnels.length; i++) {
      const t = drag.tunnels[i];
      const dx = CAPYTORIO_DIR_DX[t.dir];
      const dz = CAPYTORIO_DIR_DZ[t.dir];
      const span = Math.abs(t.exit.gx - t.entry.gx) + Math.abs(t.exit.gz - t.entry.gz);
      for (let s = 0; s <= span; s++) {
        tunnelKeys.add(tileKey(t.entry.gx + dx * s, t.entry.gz + dz * s));
      }
    }
  }
  const existing = new Set<string>(trunk.beltTiles.map((b) => tileKey(b.gx, b.gz)));
  for (let i = 1; i < drag.path.length - 1; i++) {
    const prev = drag.path[i - 1];
    const cur = drag.path[i];
    const next = drag.path[i + 1];
    const dx1 = cur.gx - prev.gx;
    const dz1 = cur.gz - prev.gz;
    const dx2 = next.gx - cur.gx;
    const dz2 = next.gz - cur.gz;
    if (Math.abs(dx1) + Math.abs(dz1) !== 1 || dx1 !== dx2 || dz1 !== dz2) continue;
    const k = tileKey(cur.gx, cur.gz);
    if (existing.has(k) || tunnelKeys.has(k) || isSolidOreTile(cur.gx, cur.gz)) continue;
    const dir: CapytorioDirection = dx1 === 1 ? 1 : dx1 === -1 ? 3 : dz1 === 1 ? 2 : 0;
    existing.add(k);
    trunk.beltTiles.push({ gx: cur.gx, gz: cur.gz, dir });
  }
}

/**
 * Splits a second/downstream Coal consumer cleanly 50/50 off a Coal trunk planned earlier
 * in the same planning pass — eliminating duplicate Coal mines!
 */
function trySplitFromPlannedCoalTrunk(
  engine: CapytorioFactoryEngine,
  sharedCoalTrunk: PlannedCoalTrunkState,
  targetPort: ResolvedStampPort,
  reserved: Set<string>,
  beltLabel: string,
  beltThought: string,
  softAvoidRunways?: ReadonlySet<string>,
  behindModuleStrips?: readonly BehindModuleExclusionStrip[]
): { ok: true; actions: ScienceTutorialAction[] } | null {
  if (sharedCoalTrunk.beltTiles.length < 3) return null;

  interface PlannedSplitCand {
    splitterGx: number;
    splitterGz: number;
    dir: CapytorioDirection;
    trunkKey: string;
    adjGx: number;
    adjGz: number;
    branchExitGx: number;
    branchExitGz: number;
    score: number;
  }

  const cands: PlannedSplitCand[] = [];
  for (let i = 0; i < sharedCoalTrunk.beltTiles.length; i++) {
    const b = sharedCoalTrunk.beltTiles[i];
    const bKey = tileKey(b.gx, b.gz);
    const dx = CAPYTORIO_DIR_DX[b.dir];
    const dz = CAPYTORIO_DIR_DZ[b.dir];
    const prevKey = tileKey(b.gx - dx, b.gz - dz);
    const nextKey = tileKey(b.gx + dx, b.gz + dz);
    if (
      sharedCoalTrunk.tappedKeys.has(bKey) ||
      sharedCoalTrunk.tappedKeys.has(prevKey) ||
      sharedCoalTrunk.tappedKeys.has(nextKey)
    ) {
      continue;
    }
    const isVert = b.dir === 0 || b.dir === 2;
    const offsets = isVert
      ? [
          { sGx: b.gx, sGz: b.gz, adjGx: b.gx + 1, adjGz: b.gz },
          { sGx: b.gx - 1, sGz: b.gz, adjGx: b.gx - 1, adjGz: b.gz },
        ]
      : [
          { sGx: b.gx, sGz: b.gz, adjGx: b.gx, adjGz: b.gz + 1 },
          { sGx: b.gx, sGz: b.gz - 1, adjGx: b.gx, adjGz: b.gz - 1 },
        ];
    for (let oi = 0; oi < offsets.length; oi++) {
      const o = offsets[oi];
      if (isSolidOreTile(o.adjGx, o.adjGz) || !isTileAvailable(engine, reserved, o.adjGx, o.adjGz)) {
        continue;
      }
      const exitGx = o.adjGx + dx;
      const exitGz = o.adjGz + dz;
      if (isSolidOreTile(exitGx, exitGz) || !isTileAvailable(engine, reserved, exitGx, exitGz)) {
        continue;
      }
      cands.push({
        splitterGx: o.sGx,
        splitterGz: o.sGz,
        dir: b.dir,
        trunkKey: bKey,
        adjGx: o.adjGx,
        adjGz: o.adjGz,
        branchExitGx: exitGx,
        branchExitGz: exitGz,
        score: manhattan({ gx: exitGx, gz: exitGz }, targetPort),
      });
    }
  }

  cands.sort((a, b) => a.score - b.score);
  const limit = Math.min(10, cands.length);
  for (let i = 0; i < limit; i++) {
    const c = cands[i];
    const tryRes = new Set(reserved);
    tryRes.add(tileKey(c.adjGx, c.adjGz));
    tryRes.add(tileKey(c.branchExitGx, c.branchExitGz));
    const drag = buildBeltDragAction(
      engine,
      { gx: c.branchExitGx, gz: c.branchExitGz },
      { gx: targetPort.gx, gz: targetPort.gz },
      targetPort.dir,
      tryRes,
      beltLabel,
      beltThought,
      true,
      softAvoidRunways,
      true,
      undefined,
      behindModuleStrips
    );
    if (!drag) continue;
    for (const k of tryRes) reserved.add(k);
    sharedCoalTrunk.tappedKeys.add(c.trunkKey);
    sharedCoalTrunk.tappedKeys.add(tileKey(c.adjGx, c.adjGz));
    recordStraightTrunkTiles(drag, sharedCoalTrunk);
    return {
      ok: true,
      actions: [
        {
          kind: 'place_machine',
          label: 'Split Shared Coal Trunk 50/50',
          machineType: 'splitter',
          toolId: 'splitter',
          gx: c.splitterGx,
          gz: c.splitterGz,
          dir: c.dir,
          thought: 'Splitting our unified Coal mining trunk evenly 50/50 avoids building a duplicate Coal mine.',
        },
        drag,
      ],
    };
  }
  return null;
}

/**
 * Unified Iron/Copper-style Coal mining array builder (middle-edge exit, longest single inward line
 * first up to full yellow-belt capacity of 24 drills, zero empty-row gaps).
 * - If `sharedCoalTrunk` already has a Coal trunk planned earlier in this same stage, branches off
 *   it with an even 50/50 splitter instead of building a second Coal mine.
 * - Falls back cleanly to a single drill only on tiny/cramped custom test patches where < 2 drills fit.
 */
export function planFallbackCoalDrillAndBelt(
  engine: CapytorioFactoryEngine,
  targetPort: ResolvedStampPort,
  reserved: Set<string>,
  powerNodes: PlannedPowerNode[],
  poleLabelPrefix: string,
  beltLabel: string,
  beltThought: string,
  poleBudget?: TutorialPoleBudget,
  softAvoidRunways?: ReadonlySet<string>,
  behindModuleStrips?: readonly BehindModuleExclusionStrip[],
  sharedCoalTrunk?: PlannedCoalTrunkState
): { ok: true; actions: ScienceTutorialAction[] } | { ok: false; reason: string } {
  // 1. Reuse an already-planned Coal trunk in this same stage via an even 50/50 splitter!
  if (sharedCoalTrunk && sharedCoalTrunk.beltTiles.length >= 3) {
    const splitRes = trySplitFromPlannedCoalTrunk(
      engine,
      sharedCoalTrunk,
      targetPort,
      reserved,
      beltLabel,
      beltThought,
      softAvoidRunways,
      behindModuleStrips
    );
    if (splitRes) return splitRes;
  }

  const nearTarget: GridCoord = { gx: targetPort.gx, gz: targetPort.gz };

  // 2. Unified Iron/Copper-style full-belt Coal mining array (middle-edge, longest-line-first, up to 24 drills)
  const patchTiles = collectNearestCoalPatchTiles(nearTarget, 360);
  if (patchTiles.length >= 6) {
    const rawArrays = findScalableMiningArrayCandidates(
      engine,
      patchTiles,
      'coal',
      reserved,
      STARTER_FULL_BELT_TARGET_DRILLS,
      2,
      12
    );
    const orientedArrays = rawArrays.map((arr) =>
      orientMiningArrayTowardTarget(engine, arr, reserved, nearTarget)
    );
    orientedArrays.sort((a, b) => {
      // Strongly prefer full long arrays whose collector exit faces toward the factory
      const distA = manhattan(a.exitTile, nearTarget);
      const distB = manhattan(b.exitTile, nearTarget);
      return b.drills.length * 140 - distB - (a.drills.length * 140 - distA);
    });

    for (let ai = 0; ai < Math.min(6, orientedArrays.length); ai++) {
      const arr = orientedArrays[ai];
      const trialReserved = new Set<string>(reserved);
      const trialPower = [...powerNodes];
      const trialBudget = poleBudget ? { ...poleBudget } : undefined;

      // Reserve all drills + collector belts + aux belts
      for (let di = 0; di < arr.drills.length; di++) {
        reserveRect(trialReserved, arr.drills[di].gx, arr.drills[di].gz, 3, 3);
      }
      for (let bi = 0; bi < arr.oreBelt.length; bi++) {
        trialReserved.add(tileKey(arr.oreBelt[bi].gx, arr.oreBelt[bi].gz));
      }
      if (arr.auxBelts) {
        for (let xi = 0; xi < arr.auxBelts.length; xi++) {
          const aux = arr.auxBelts[xi];
          for (let bi = 0; bi < aux.path.length; bi++) {
            trialReserved.add(tileKey(aux.path[bi].gx, aux.path[bi].gz));
          }
        }
      }

      const routeStart: GridCoord = {
        gx: arr.exitTile.gx + CAPYTORIO_DIR_DX[arr.beltDir],
        gz: arr.exitTile.gz + CAPYTORIO_DIR_DZ[arr.beltDir],
      };
      if (!isTileAvailable(engine, trialReserved, routeStart.gx, routeStart.gz)) continue;
      trialReserved.add(tileKey(routeStart.gx, routeStart.gz));

      const trunkBelt = buildBeltDragAction(
        engine,
        routeStart,
        { gx: targetPort.gx, gz: targetPort.gz },
        targetPort.dir,
        trialReserved,
        beltLabel,
        beltThought,
        true,
        softAvoidRunways,
        true,
        undefined,
        behindModuleStrips
      );
      if (!trunkBelt) continue;

      // Power every electric mining drill cleanly without blocking collector belts
      const poleActions: ScienceTutorialAction[] = [];
      for (let di = 0; di < arr.drills.length; di++) {
        const d = arr.drills[di];
        let powered = false;
        for (let oz = 0; oz < 3 && !powered; oz++) {
          for (let ox = 0; ox < 3 && !powered; ox++) {
            if (isTilePoweredByNodes(trialPower, d.gx + ox, d.gz + oz)) powered = true;
          }
        }
        if (powered) continue;

        // Try clean outer flank tiles adjacent to the 3x3 drill
        const flankCandidates: GridCoord[] = [
          { gx: d.gx - 1, gz: d.gz + 1 },
          { gx: d.gx + 3, gz: d.gz + 1 },
          { gx: d.gx + 1, gz: d.gz - 1 },
          { gx: d.gx + 1, gz: d.gz + 3 },
          { gx: d.gx - 1, gz: d.gz },
          { gx: d.gx + 3, gz: d.gz + 2 },
          { gx: d.gx, gz: d.gz - 1 },
          { gx: d.gx + 2, gz: d.gz + 3 },
        ];
        let chosenPole: GridCoord | null = null;
        for (let fi = 0; fi < flankCandidates.length; fi++) {
          const fc = flankCandidates[fi];
          if (isTileAvailable(engine, trialReserved, fc.gx, fc.gz)) {
            chosenPole = fc;
            break;
          }
        }
        if (!chosenPole) continue;
        trialReserved.add(tileKey(chosenPole.gx, chosenPole.gz));
        const link = planPowerLink(
          engine,
          trialPower,
          chosenPole,
          trialReserved,
          poleLabelPrefix,
          trialBudget
        );
        trialPower.push(createPlannedPowerNode(chosenPole.gx, chosenPole.gz, 'small_electric_pole'));
        poleActions.push(
          {
            kind: 'place_machine',
            label: `${poleLabelPrefix}`,
            machineType: 'chest',
            toolId: 'small_electric_pole',
            gx: chosenPole.gx,
            gz: chosenPole.gz,
            dir: 0,
          },
          ...link
        );
      }

      // Commit winning unified Coal mining array
      reserved.clear();
      for (const k of trialReserved) reserved.add(k);
      powerNodes.length = 0;
      for (let p = 0; p < trialPower.length; p++) powerNodes.push(trialPower[p]);
      if (poleBudget && trialBudget) Object.assign(poleBudget, trialBudget);

      const actions: ScienceTutorialAction[] = [];
      // Module-first order: collector belts, then electric mining drills, then power poles, then outgoing trunk
      if (arr.oreBelt.length > 0) {
        actions.push({
          kind: 'drag_belt_line',
          label: 'Coal Mining Collector Belt',
          path: arr.oreBelt.map((pt) => ({ gx: pt.gx, gz: pt.gz })),
          tunnels: [],
          finalDirOverride: arr.beltDir,
          thought: 'Collecting our middle-edge Coal mining rows onto one shared yellow belt.',
        });
      }
      if (arr.auxBelts) {
        for (let xi = 0; xi < arr.auxBelts.length; xi++) {
          const aux = arr.auxBelts[xi];
          if (aux.path.length === 0) continue;
          actions.push({
            kind: 'drag_belt_line',
            label: 'Coal Mining Branch Belt',
            path: aux.path.map((pt) => ({ gx: pt.gx, gz: pt.gz })),
            tunnels: [],
            finalDirOverride: aux.finalDir,
            thought: 'Merging parallel Coal drill rows cleanly into the primary Coal collector belt.',
          });
        }
      }
      for (let di = 0; di < arr.drills.length; di++) {
        const d = arr.drills[di];
        actions.push({
          kind: 'place_machine',
          label: `Coal Electric Mining Drill ${di + 1}`,
          machineType: 'drill',
          toolId: 'electric_mining_drill',
          gx: d.gx,
          gz: d.gz,
          dir: d.dir,
          thought: 'Mining Coal with the same full-belt middle-edge array layout used for Iron and Copper.',
        });
      }
      actions.push(...poleActions, trunkBelt);

      // Record trunk belt tiles so sibling consumers in the same planning pass split 50/50 off this trunk
      recordStraightTrunkTiles(trunkBelt, sharedCoalTrunk);
      return { ok: true, actions };
    }
  }

  // 3. Single-drill fallback ONLY for tiny/cramped patches where < 2 drills fit
  const candidates: CoalDrillCandidate[] = [];
  const tryDrillAt = (gx: number, gz: number): void => {
    let coalCount = 0;
    for (let ox = 0; ox < 3; ox++) {
      for (let oz = 0; oz < 3; oz++) {
        if (sampleCapytorioBaseResource(gx + ox, gz + oz)?.resource === 'coal') coalCount++;
      }
    }
    if (coalCount < 1) return;
    if (!isRectAvailable(engine, reserved, gx, gz, 3, 3)) return;

    for (let dir = 0 as CapytorioDirection; dir < 4; dir = (dir + 1) as CapytorioDirection) {
      const eject = computeMachineFrontEjectTile(gx, gz, 3, 3, dir);
      if (!isTileAvailable(engine, reserved, eject.targetGx, eject.targetGz)) continue;
      let poleSpot: GridCoord | null = null;
      const candPoles: GridCoord[] = [
        { gx: gx - 1, gz: gz + 1 },
        { gx: gx + 3, gz: gz + 1 },
        { gx: gx + 1, gz: gz - 1 },
        { gx: gx + 1, gz: gz + 3 },
        { gx: gx - 1, gz: gz },
        { gx: gx + 3, gz: gz + 2 },
      ];
      for (let p = 0; p < candPoles.length; p++) {
        const cp = candPoles[p];
        if (cp.gx === eject.targetGx && cp.gz === eject.targetGz) continue;
        if (isTileAvailable(engine, reserved, cp.gx, cp.gz)) {
          poleSpot = cp;
          break;
        }
      }
      if (!poleSpot) continue;

      const score = manhattan({ gx: eject.targetGx, gz: eject.targetGz }, nearTarget) - coalCount * 2;
      candidates.push({
        gx,
        gz,
        dir,
        ejectGx: eject.targetGx,
        ejectGz: eject.targetGz,
        poleGx: poleSpot.gx,
        poleGz: poleSpot.gz,
        score,
      });
    }
  };

  const searchRadius = 110;
  for (let dz = -searchRadius; dz <= searchRadius; dz += 2) {
    for (let dx = -searchRadius; dx <= searchRadius; dx += 2) {
      tryDrillAt(nearTarget.gx + dx, nearTarget.gz + dz);
    }
  }
  if (candidates.length < 4) {
    for (let dz = -48; dz <= 48; dz++) {
      for (let dx = -48; dx <= 48; dx++) {
        tryDrillAt(nearTarget.gx + dx, nearTarget.gz + dz);
      }
    }
  }
  if (candidates.length === 0) {
    const distantCoal = findNearestCapytorioResourceTiles('coal', nearTarget.gx, nearTarget.gz, 360, 48);
    const seenCoal = new Set<string>();
    for (let i = 0; i < distantCoal.length; i++) {
      const sp = distantCoal[i];
      for (const [ox, oz] of [
        [-1, -1],
        [0, 0],
        [-2, -1],
        [-1, -2],
      ] as const) {
        const key = `${sp.gx + ox},${sp.gz + oz}`;
        if (seenCoal.has(key)) continue;
        seenCoal.add(key);
        tryDrillAt(sp.gx + ox, sp.gz + oz);
      }
    }
  }
  if (candidates.length === 0) {
    for (let dz = -120; dz <= 120; dz += 2) {
      for (let dx = -120; dx <= 120; dx += 2) {
        tryDrillAt(CAPYTORIO_LANDING_PAD_GX + dx, CAPYTORIO_LANDING_PAD_GZ + dz);
      }
    }
  }

  if (candidates.length === 0) {
    return { ok: false, reason: 'Could not find an open Coal ore patch for a mining drill.' };
  }

  candidates.sort((a, b) => a.score - b.score);

  const triedEjects = new Set<string>();
  const triedDrillCenters: GridCoord[] = [];
  let attempts = 0;
  for (let i = 0; i < candidates.length && attempts < 24; i++) {
    const c = candidates[i];
    const ejKey = tileKey(c.ejectGx, c.ejectGz);
    if (triedEjects.has(ejKey)) continue;
    if (attempts >= 6) {
      let tooClose = false;
      for (let t = 0; t < triedDrillCenters.length; t++) {
        if (Math.abs(c.gx - triedDrillCenters[t].gx) + Math.abs(c.gz - triedDrillCenters[t].gz) < 4) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;
    }
    triedEjects.add(ejKey);
    triedDrillCenters.push({ gx: c.gx, gz: c.gz });
    attempts++;

    const trialReserved = new Set(reserved);
    reserveRect(trialReserved, c.gx, c.gz, 3, 3);
    trialReserved.add(tileKey(c.poleGx, c.poleGz));
    trialReserved.add(ejKey);

    const drillBelt = buildBeltDragAction(
      engine,
      { gx: c.ejectGx, gz: c.ejectGz },
      { gx: targetPort.gx, gz: targetPort.gz },
      targetPort.dir,
      trialReserved,
      beltLabel,
      beltThought,
      true,
      softAvoidRunways,
      true,
      undefined,
      behindModuleStrips
    );
    if (!drillBelt) continue;

    for (const k of trialReserved) reserved.add(k);
    const drillPow = planPowerLink(
      engine,
      powerNodes,
      { gx: c.poleGx, gz: c.poleGz },
      reserved,
      poleLabelPrefix,
      poleBudget
    );
    powerNodes.push(
      createPlannedPowerNode(c.poleGx, c.poleGz, 'small_electric_pole')
    );
    recordStraightTrunkTiles(drillBelt, sharedCoalTrunk);
    const actions: ScienceTutorialAction[] = [
      {
        kind: 'place_machine',
        label: 'Coal Electric Mining Drill',
        machineType: 'drill',
        toolId: 'electric_mining_drill',
        gx: c.gx,
        gz: c.gz,
        dir: c.dir,
        thought: 'Mining Coal to feed Grenades, Plastic, and Steel smelting.',
      },
      {
        kind: 'place_machine',
        label: 'Coal Drill Pole',
        machineType: 'chest',
        toolId: 'small_electric_pole',
        gx: c.poleGx,
        gz: c.poleGz,
        dir: 0,
      },
      ...drillPow,
      drillBelt,
    ];
    return { ok: true, actions };
  }

  return { ok: false, reason: `Could not route ${beltLabel}.` };
}

export function collectExistingPowerNodes(engine: CapytorioFactoryEngine): PlannedPowerNode[] {
  const mainNodes = getMainGridNodes(engine);
  const seen = new Set<string>();
  const nodes: PlannedPowerNode[] = [];
  for (let i = 0; i < mainNodes.length; i++) {
    const n = mainNodes[i];
    const k = `${n.cx},${n.cz}`;
    if (!seen.has(k)) {
      seen.add(k);
      nodes.push(n);
    }
  }
  for (const m of engine.machines.values()) {
    if (!isCapytorioElectricPoleVariant(m.variantItemId)) continue;
    const poleId: TutorialElectricPoleId =
      m.variantItemId === 'substation' ||
      m.variantItemId === 'big_electric_pole' ||
      m.variantItemId === 'medium_electric_pole'
        ? m.variantItemId
        : 'small_electric_pole';
    const pn = createPlannedPowerNode(m.gx, m.gz, poleId);
    const k = `${pn.cx},${pn.cz}`;
    if (!seen.has(k)) {
      seen.add(k);
      nodes.push(pn);
    }
  }
  return nodes;
}

export function appendStampPowerNodes(
  powerNodes: PlannedPowerNode[],
  inst: InstantiatedTutorialStamp
): void {
  for (let i = 0; i < inst.machines.length; i++) {
    const m = inst.machines[i];
    if (isCapytorioElectricPoleVariant(m.toolId)) {
      const poleId: TutorialElectricPoleId =
        m.toolId === 'substation' ||
        m.toolId === 'big_electric_pole' ||
        m.toolId === 'medium_electric_pole'
          ? m.toolId
          : 'small_electric_pole';
      powerNodes.push(createPlannedPowerNode(m.gx, m.gz, poleId));
    }
  }
}

export function planPowerLink(
  engine: CapytorioFactoryEngine,
  powerNodes: PlannedPowerNode[],
  target: GridCoord,
  reserved: Set<string>,
  labelPrefix: string,
  poleBudget?: TutorialPoleBudget
): PlannedMachineBuild[] {
  const budget = poleBudget ?? createTutorialPoleBudget(engine);
  const smallWireReach = CAPYTORIO_ELECTRIC_POLE_SPECS.small_electric_pole.maxWireDistance;
  const bridge = planMultiTierPoleBridge(
    engine,
    powerNodes,
    target.gx,
    target.gz,
    smallWireReach,
    reserved,
    budget,
    false
  );
  if (bridge && bridge.length > 0) {
    const actions: PlannedMachineBuild[] = [];
    for (let i = 0; i < bridge.length; i++) {
      const p = bridge[i];
      if (Number.isFinite(budget[p.toolId])) {
        budget[p.toolId] = Math.max(0, budget[p.toolId] - 1);
      }
      reservePoleFootprint(reserved, p.gx, p.gz, p.toolId);
      powerNodes.push(createPlannedPowerNode(p.gx, p.gz, p.toolId));
      actions.push({
        kind: 'place_machine',
        label: `${labelPrefix} ${i + 1}`,
        machineType: 'chest',
        toolId: p.toolId,
        gx: p.gx,
        gz: p.gz,
        dir: 0,
        thought: 'Extending electric poles links this Science wing cleanly to the factory power grid.',
      });
    }
    return actions;
  }
  return [];
}

export function reserveStampPortAprons(
  reserved: Set<string>,
  inst: InstantiatedTutorialStamp
): void {
  const outputBeltKeys = new Set<string>();
  const stampBeltKeys = new Set<string>();
  for (let i = 0; i < inst.ports.length; i++) {
    const p = inst.ports[i];
    if (p.kind !== 'belt') continue;
    if (p.flow === 'input') {
      const gx = p.gx - CAPYTORIO_DIR_DX[p.dir];
      const gz = p.gz - CAPYTORIO_DIR_DZ[p.dir];
      reserved.add(tileKey(gx, gz));
    } else if (p.flow === 'output') {
      outputBeltKeys.add(tileKey(p.gx, p.gz));
      const gx = p.gx + CAPYTORIO_DIR_DX[p.dir];
      const gz = p.gz + CAPYTORIO_DIR_DZ[p.dir];
      reserved.add(tileKey(gx, gz));
    }
  }
  for (let i = 0; i < inst.machines.length; i++) {
    const m = inst.machines[i];
    if (m.machineType === 'belt') {
      stampBeltKeys.add(tileKey(m.gx, m.gz));
    }
  }
  // Reserve the tile immediately ahead of any dead-end internal belt tip so no other routed belt
  // can pass directly in front of it and accidentally receive spilled items.
  for (let i = 0; i < inst.machines.length; i++) {
    const m = inst.machines[i];
    if (m.machineType !== 'belt') continue;
    const mk = tileKey(m.gx, m.gz);
    if (outputBeltKeys.has(mk)) continue;
    const fwdGx = m.gx + CAPYTORIO_DIR_DX[m.dir];
    const fwdGz = m.gz + CAPYTORIO_DIR_DZ[m.dir];
    const fwdKey = tileKey(fwdGx, fwdGz);
    if (!stampBeltKeys.has(fwdKey)) {
      reserved.add(fwdKey);
    }
  }
}

/**
 * Reserves a straight `depth`-tile approach corridor outside a belt port so earlier
 * belts/poles cannot wall off an inner or future-stage port inside a 1-tile pocket.
 * Returns only the newly-added coordinates so `releasePortCorridor` restores cleanly.
 */
export function reservePortCorridor(
  reserved: Set<string>,
  port: ResolvedStampPort,
  depth: number = 4
): GridCoord[] {
  const added: GridCoord[] = [];
  const stepSign = port.flow === 'input' ? -1 : 1;
  const dx = CAPYTORIO_DIR_DX[port.dir] * stepSign;
  const dz = CAPYTORIO_DIR_DZ[port.dir] * stepSign;
  for (let d = 1; d <= depth; d++) {
    const gx = port.gx + dx * d;
    const gz = port.gz + dz * d;
    const key = tileKey(gx, gz);
    if (!reserved.has(key)) {
      reserved.add(key);
      added.push({ gx, gz });
    }
  }
  return added;
}

export function releasePortCorridor(
  reserved: Set<string>,
  tiles: readonly GridCoord[]
): void {
  for (let i = 0; i < tiles.length; i++) {
    reserved.delete(tileKey(tiles[i].gx, tiles[i].gz));
  }
}

/**
 * Verifies that belt ports on `inst` open into clear, non-dead-end dry tiles
 * (never into an existing machine/pole, already-reserved tile, or 1-tile walled pocket).
 */
export function areStampBeltPortApronsOpen(
  engine: CapytorioFactoryEngine,
  inst: InstantiatedTutorialStamp,
  existingReserved: ReadonlySet<string>,
  minReachable: number = 6,
  outputOnly: boolean = false
): boolean {
  const stampTiles = new Set<string>();
  for (let i = 0; i < inst.machines.length; i++) {
    const m = inst.machines[i];
    const fp = computeMachineSizeForDir(m.machineType, m.dir, m.toolId);
    for (let dx = 0; dx < fp.w; dx++) {
      for (let dz = 0; dz < fp.h; dz++) {
        stampTiles.add(tileKey(m.gx + dx, m.gz + dz));
      }
    }
  }

  const hasOpenCorridor = (startGx: number, startGz: number): boolean => {
    const startKey = tileKey(startGx, startGz);
    if (stampTiles.has(startKey) || !isTileAvailable(engine, existingReserved, startGx, startGz)) {
      return false;
    }
    const visited = new Set<string>([startKey]);
    const queue: GridCoord[] = [{ gx: startGx, gz: startGz }];
    for (let head = 0; head < queue.length && visited.size < minReachable; head++) {
      const cur = queue[head];
      for (let d = 0 as CapytorioDirection; d < 4; d = (d + 1) as CapytorioDirection) {
        const nx = cur.gx + CAPYTORIO_DIR_DX[d];
        const nz = cur.gz + CAPYTORIO_DIR_DZ[d];
        const nk = tileKey(nx, nz);
        if (visited.has(nk) || stampTiles.has(nk)) continue;
        if (!isTileAvailable(engine, existingReserved, nx, nz)) continue;
        visited.add(nk);
        queue.push({ gx: nx, gz: nz });
      }
    }
    return visited.size >= minReachable;
  };

  for (let i = 0; i < inst.ports.length; i++) {
    const p = inst.ports[i];
    if (p.kind !== 'belt') continue;
    if (p.flow === 'output') {
      const gx1 = p.gx + CAPYTORIO_DIR_DX[p.dir];
      const gz1 = p.gz + CAPYTORIO_DIR_DZ[p.dir];
      const gx2 = p.gx + CAPYTORIO_DIR_DX[p.dir] * 2;
      const gz2 = p.gz + CAPYTORIO_DIR_DZ[p.dir] * 2;
      if (
        !hasOpenCorridor(gx1, gz1) ||
        stampTiles.has(tileKey(gx2, gz2)) ||
        !isTileAvailable(engine, existingReserved, gx2, gz2)
      ) {
        return false;
      }
    } else if (!outputOnly && p.flow === 'input') {
      const gx1 = p.gx - CAPYTORIO_DIR_DX[p.dir];
      const gz1 = p.gz - CAPYTORIO_DIR_DZ[p.dir];
      const gx2 = p.gx - CAPYTORIO_DIR_DX[p.dir] * 2;
      const gz2 = p.gz - CAPYTORIO_DIR_DZ[p.dir] * 2;
      if (
        !hasOpenCorridor(gx1, gz1) ||
        stampTiles.has(tileKey(gx2, gz2)) ||
        !isTileAvailable(engine, existingReserved, gx2, gz2)
      ) {
        return false;
      }
    }
  }
  return true;
}

export function isTilePoweredByNodes(
  powerNodes: readonly PlannedPowerNode[],
  gx: number,
  gz: number
): boolean {
  for (let i = 0; i < powerNodes.length; i++) {
    const n = powerNodes[i];
    if (doesFootprintOverlapSupplyBounds(gx, gz, 1, 1, n.minGx, n.maxGx, n.minGz, n.maxGz)) {
      return true;
    }
  }
  return false;
}

export function ensureTilePowered(
  engine: CapytorioFactoryEngine,
  powerNodes: PlannedPowerNode[],
  gx: number,
  gz: number,
  reserved: Set<string>,
  labelPrefix: string,
  poleBudget?: TutorialPoleBudget
): PlannedMachineBuild[] {
  if (isTilePoweredByNodes(powerNodes, gx, gz)) return [];
  // Find an open tile within small_electric_pole 5x5 supply range (|dx|<=2, |dz|<=2)
  let poleTile: GridCoord | null = null;
  let bestScore = Infinity;
  for (let dz = -2; dz <= 2; dz++) {
    for (let dx = -2; dx <= 2; dx++) {
      if (dx === 0 && dz === 0) continue;
      const px = gx + dx;
      const pz = gz + dz;
      if (!isTileAvailable(engine, reserved, px, pz)) continue;
      const d = Math.abs(dx) + Math.abs(dz);
      if (d < bestScore) {
        bestScore = d;
        poleTile = { gx: px, gz: pz };
      }
    }
  }
  if (!poleTile) return [];
  reservePoleFootprint(reserved, poleTile.gx, poleTile.gz, 'small_electric_pole');
  const bridge = planPowerLink(
    engine,
    powerNodes,
    poleTile,
    reserved,
    `${labelPrefix} Relay`,
    poleBudget
  );
  powerNodes.push(createPlannedPowerNode(poleTile.gx, poleTile.gz, 'small_electric_pole'));
  return [
    ...bridge,
    {
      kind: 'place_machine',
      label: labelPrefix,
      machineType: 'chest',
      toolId: 'small_electric_pole',
      gx: poleTile.gx,
      gz: poleTile.gz,
      dir: 0,
      thought: 'Adding a local electric pole ensures this tap inserter stays powered.',
    },
  ];
}

export function buildBeltDragAction(
  engine: CapytorioFactoryEngine,
  start: GridCoord,
  goal: GridCoord,
  goalEntryDir: CapytorioDirection,
  reserved: Set<string>,
  label: string,
  thought: string,
  allowGoalOccupied: boolean = true,
  softAvoidRunways?: ReadonlySet<string>,
  allowReleaseInlineApproach: boolean = true,
  longitudinalAvoidDir?: CapytorioDirection,
  behindModuleStrips?: readonly BehindModuleExclusionStrip[]
): PlannedBeltDrag | null {
  // Approach candidates: prefer inline preGoal (`goal - dir`), then orthogonal side-loading neighbors of `goal`
  const approachCandidates: GridCoord[] = [];
  if (allowGoalOccupied) {
    approachCandidates.push({
      gx: goal.gx - CAPYTORIO_DIR_DX[goalEntryDir],
      gz: goal.gz - CAPYTORIO_DIR_DZ[goalEntryDir],
    });
    const leftDir = ((goalEntryDir + 3) & 3) as CapytorioDirection;
    const rightDir = ((goalEntryDir + 1) & 3) as CapytorioDirection;
    approachCandidates.push({
      gx: goal.gx + CAPYTORIO_DIR_DX[leftDir],
      gz: goal.gz + CAPYTORIO_DIR_DZ[leftDir],
    });
    approachCandidates.push({
      gx: goal.gx + CAPYTORIO_DIR_DX[rightDir],
      gz: goal.gz + CAPYTORIO_DIR_DZ[rightDir],
    });
  } else {
    approachCandidates.push(goal);
  }

  let routed: { path: GridCoord[]; tunnels: Array<{ entry: GridCoord; exit: GridCoord; dir: CapytorioDirection }> } | null = null;
  let bestCost = Infinity;
  if (!engine.canFootprintFit(start.gx, start.gz, 1, 1, undefined, false, false)) return null;
  const startKey = tileKey(start.gx, start.gz);

  const hasBehindStrips = Boolean(behindModuleStrips && behindModuleStrips.length > 0);
  const behindModes: ReadonlyArray<'hard' | 'graded_soft'> = hasBehindStrips
    ? ['hard', 'graded_soft']
    : ['hard'];

  for (let mi = 0; mi < behindModes.length && !routed; mi++) {
    const mode = behindModes[mi];
    for (let c = 0; c < approachCandidates.length; c++) {
      const cand = approachCandidates[c];
      if (!engine.canFootprintFit(cand.gx, cand.gz, 1, 1, undefined, false, false)) continue;
      const candKey = tileKey(cand.gx, cand.gz);
      // Side-loading approach tiles (c > 0) — and inline tiles when `allowReleaseInlineApproach === false` —
      // MUST NOT overwrite any already-reserved stamp tile, sibling Main Bus head, or parallel belt!
      if ((c > 0 || !allowReleaseInlineApproach) && reserved.has(candKey)) continue;
      // Temporarily release only `start` and (when permitted) the port's own inline apron (`c === 0`) from the blocked set
      const blocked = new Set(reserved);
      blocked.delete(startKey);
      if (c === 0 && allowReleaseInlineApproach) {
        blocked.delete(candKey);
      }
      const spanDist = manhattan(start, cand);
      const baseBudget =
        spanDist > 260
          ? Math.min(200000, spanDist * 380)
          : spanDist > 140
            ? 150000
            : spanDist > 60
              ? 88000
              : spanDist > 30
                ? 56000
                : 32000;
      const distBudget = c === 0 ? baseBudget : Math.min(baseBudget, 88000);
      const res = routeBeltWithTunnels(
        engine,
        start,
        cand,
        blocked,
        true,
        distBudget,
        4,
        softAvoidRunways,
        2.5,
        undefined,
        undefined,
        c === 0 ? goalEntryDir : undefined,
        longitudinalAvoidDir,
        hasBehindStrips ? behindModuleStrips : undefined,
        mode
      );
      if (res) {
        const routeCost = res.path.length + res.tunnels.length * 4 + (c === 0 ? 0 : 0.5);
        if (routeCost < bestCost) {
          bestCost = routeCost;
          routed = res;
        }
        // Fast-exit only when inline approach is already near-optimal with zero tunnels!
        if (c === 0 && res.path.length <= spanDist + 4 && res.tunnels.length === 0) {
          break;
        }
      }
    }
  }
  if (!routed) return null;

  const fullPath: GridCoord[] = [...routed.path];
  // Do NOT overwrite the stamp's port belt itself if it's already placed by the stamp — stop at approach tile
  // and point the final tile directly into `goal`!
  const finalTail = fullPath[fullPath.length - 1];
  let finalDir: CapytorioDirection = goalEntryDir;
  if (finalTail) {
    const dx = goal.gx - finalTail.gx;
    const dz = goal.gz - finalTail.gz;
    if (Math.abs(dx) + Math.abs(dz) === 1) {
      if (dx === 1) finalDir = 1;
      else if (dx === -1) finalDir = 3;
      else if (dz === 1) finalDir = 2;
      else finalDir = 0;
    }
  }

  for (let i = 0; i < fullPath.length; i++) {
    reserved.add(tileKey(fullPath[i].gx, fullPath[i].gz));
  }
  for (let i = 0; i < routed.tunnels.length; i++) {
    const t = routed.tunnels[i];
    reserved.add(tileKey(t.entry.gx, t.entry.gz));
    reserved.add(tileKey(t.exit.gx, t.exit.gz));
  }
  reserveBeltTunnelSpans(reserved, routed.tunnels);

  return {
    kind: 'drag_belt_line',
    label,
    path: fullPath,
    tunnels: routed.tunnels,
    finalDirOverride: finalDir,
    thought,
  };
}

export function buildTapAndBeltActions(
  engine: CapytorioFactoryEngine,
  itemId: CapytorioItemId,
  itemDisplayName: string,
  destPort: ResolvedStampPort,
  reserved: Set<string>,
  powerNodes: PlannedPowerNode[],
  tappedSources?: Set<string>,
  softAvoidRunways?: ReadonlySet<string>,
  poleBudget?: TutorialPoleBudget,
  allowReleaseInlineApproach: boolean = true,
  behindModuleStrips?: readonly BehindModuleExclusionStrip[]
): { actions: ScienceTutorialAction[]; ok: boolean } {
  const tapCands = findTapCandidatesOnExistingProducer(
    engine,
    itemId,
    destPort,
    reserved,
    true,
    16,
    tappedSources
  );
  for (let tIdx = 0; tIdx < tapCands.length; tIdx++) {
    const tap = tapCands[tIdx];
    const tryReserved = new Set(reserved);
    const tryPower = [...powerNodes];
    const tryBudget = poleBudget ? { ...poleBudget } : undefined;
    tryReserved.add(tileKey(tap.inserterGx, tap.inserterGz));
    tryReserved.add(tileKey(tap.beltStartGx, tap.beltStartGz));

    const insPow = ensureTilePowered(
      engine,
      tryPower,
      tap.inserterGx,
      tap.inserterGz,
      tryReserved,
      `${itemDisplayName} Tap Pole`,
      tryBudget
    );

    const drag = buildBeltDragAction(
      engine,
      { gx: tap.beltStartGx, gz: tap.beltStartGz },
      { gx: destPort.gx, gz: destPort.gz },
      destPort.dir,
      tryReserved,
      `Route ${itemDisplayName} Belt`,
      `Belting ${itemDisplayName} straight into the Science wing with automatic underground tunnels around obstacles.`,
      true,
      softAvoidRunways,
      allowReleaseInlineApproach,
      undefined,
      behindModuleStrips
    );
    if (!drag) continue;

    // Commit winning tap & belt into caller's reserved/powerNodes/tappedSources/poleBudget
    reserved.clear();
    for (const k of tryReserved) reserved.add(k);
    powerNodes.length = 0;
    for (let p = 0; p < tryPower.length; p++) powerNodes.push(tryPower[p]);
    if (poleBudget && tryBudget) Object.assign(poleBudget, tryBudget);
    tappedSources?.add(tileKey(tap.sourceMachine.gx, tap.sourceMachine.gz));

    return {
      ok: true,
      actions: [
        {
          kind: 'place_machine',
          label: `Tap ${itemDisplayName} Inserter`,
          machineType: 'inserter',
          toolId: tap.inserterToolId,
          gx: tap.inserterGx,
          gz: tap.inserterGz,
          dir: tap.inserterDir,
          thought: `Pulling ${itemDisplayName} directly from the existing Starter Factory avoids rebuilding smelters or mall assemblers.`,
        },
        ...insPow,
        drag,
      ],
    };
  }

  return { actions: [], ok: false };
}

/**
 * High-throughput Main-Bus Plate Tap for mass-production Science lines (`iron_plate` / `copper_plate` / `coal`):
 * Searches for a straight pure `itemId` belt tile on the live factory (preferring smelter/miner trunk
 * belts away from Starter Mall chests/assemblers) where a 2x1 `splitter` can be dropped directly
 * onto the existing belt to peel off an even 50/50 branch without any inserter throughput cap.
 * Falls back cleanly to a non-chest producer tap if no open adjacent splitter tile is available.
 */
export function buildPlateSplitterTapAndBeltActions(
  engine: CapytorioFactoryEngine,
  itemId: CapytorioItemId,
  itemDisplayName: string,
  destPort: ResolvedStampPort,
  reserved: Set<string>,
  powerNodes: PlannedPowerNode[],
  tappedSources?: Set<string>,
  softAvoidRunways?: ReadonlySet<string>,
  poleBudget?: TutorialPoleBudget,
  preferredBeltTiles?: readonly GridCoord[],
  allowReleaseInlineApproach: boolean = true,
  longitudinalAvoidDir?: CapytorioDirection,
  behindModuleStrips?: readonly BehindModuleExclusionStrip[]
): { actions: ScienceTutorialAction[]; ok: boolean } {
  interface SplitterTapCand {
    splitterGx: number;
    splitterGz: number;
    dir: CapytorioDirection;
    sourceBeltKey: string;
    adjGx: number;
    adjGz: number;
    branchExitGx: number;
    branchExitGz: number;
    score: number;
  }

  let preferredKeys: Set<string> | null = null;
  if (preferredBeltTiles && preferredBeltTiles.length > 0) {
    preferredKeys = new Set<string>();
    for (let i = 0; i < preferredBeltTiles.length; i++) {
      preferredKeys.add(tileKey(preferredBeltTiles[i].gx, preferredBeltTiles[i].gz));
    }
  }

  const staticTopo = inferStaticBeltItemTopology(engine);
  const cands: SplitterTapCand[] = [];
  for (const m of engine.machines.values()) {
    if (m.type !== 'belt') continue;
    const beltKey = tileKey(m.gx, m.gz);
    const isPreferred = preferredKeys !== null && preferredKeys.has(beltKey);
    if (m.beltItems.length === 0) {
      if (!isPreferred) {
        const inf = staticTopo.beltItemsByTile.get(beltKey);
        if (!inf || inf.size !== 1 || !inf.has(itemId)) continue;
      }
    } else {
      let allMatch = true;
      for (let bi = 0; bi < m.beltItems.length; bi++) {
        if (m.beltItems[bi].item !== itemId) {
          allMatch = false;
          break;
        }
      }
      if (!allMatch) continue;
    }

    const dir = m.dir;
    const dx = CAPYTORIO_DIR_DX[dir];
    const dz = CAPYTORIO_DIR_DZ[dir];
    const prev = engine.getMachineAt(m.gx - dx, m.gz - dz);
    const next = engine.getMachineAt(m.gx + dx, m.gz + dz);
    if (!prev || prev.type !== 'belt' || prev.dir !== dir) continue;
    if (!next || next.type !== 'belt' || next.dir !== dir) continue;
    if (reserved.has(beltKey)) continue;

    // Avoid belts sitting immediately beside an inserter (e.g. inside the Starter Mall)
    let nearInserter = false;
    for (let nd = 0; nd < 4; nd++) {
      const nb = engine.getMachineAt(m.gx + CAPYTORIO_DIR_DX[nd], m.gz + CAPYTORIO_DIR_DZ[nd]);
      if (nb && nb.type === 'inserter') {
        nearInserter = true;
        break;
      }
    }
    if (nearInserter) continue;

    const prevKey = tileKey(m.gx - dx, m.gz - dz);
    const nextKey = tileKey(m.gx + dx, m.gz + dz);
    if (tappedSources?.has(beltKey) || tappedSources?.has(prevKey) || tappedSources?.has(nextKey)) continue;

    const isVert = dir === 0 || dir === 2;
    const offsets: Array<{ sGx: number; sGz: number; adjGx: number; adjGz: number }> = isVert
      ? [
          { sGx: m.gx, sGz: m.gz, adjGx: m.gx + 1, adjGz: m.gz },
          { sGx: m.gx - 1, sGz: m.gz, adjGx: m.gx - 1, adjGz: m.gz },
        ]
      : [
          { sGx: m.gx, sGz: m.gz, adjGx: m.gx, adjGz: m.gz + 1 },
          { sGx: m.gx, sGz: m.gz - 1, adjGx: m.gx, adjGz: m.gz - 1 },
        ];

    for (let oi = 0; oi < offsets.length; oi++) {
      const o = offsets[oi];
      if (isSolidOreTile(m.gx, m.gz) || isSolidOreTile(o.adjGx, o.adjGz)) continue;
      if (!isTileAvailable(engine, reserved, o.adjGx, o.adjGz)) continue;
      const exitGx = o.adjGx + dx;
      const exitGz = o.adjGz + dz;
      if (isSolidOreTile(exitGx, exitGz)) continue;
      if (!isTileAvailable(engine, reserved, exitGx, exitGz)) continue;
      const rearAdj = engine.getMachineAt(o.adjGx - dx, o.adjGz - dz);
      if (rearAdj && (rearAdj.type === 'belt' || rearAdj.type === 'splitter' || rearAdj.type === 'tunnel')) {
        continue;
      }
      // Guard against foreign belts/splitters/tunnels/inserters pointing directly into branchExit
      // (which would side-load foreign items onto the newly tapped branch and contaminate downstream machines).
      let sideFedIntoExit = false;
      for (let nd = 0; nd < 4; nd++) {
        const nx = exitGx - CAPYTORIO_DIR_DX[nd];
        const nz = exitGz - CAPYTORIO_DIR_DZ[nd];
        if (nx === o.adjGx && nz === o.adjGz) continue;
        const nm = engine.getMachineAt(nx, nz);
        if (!nm) continue;
        if (
          ((nm.type === 'belt' || nm.type === 'splitter' || nm.type === 'tunnel' || nm.type === 'inserter') &&
            nm.dir === nd)
        ) {
          sideFedIntoExit = true;
          break;
        }
      }
      if (sideFedIntoExit) continue;
      // Strongly prefer full/saturated main bus belts over starved downstream sub-branches (prevents cascaded 1/16 splitter starvation)
      const saturationBonus = Math.min(8, m.beltItems.length) * 4;
      const dist = manhattan({ gx: exitGx, gz: exitGz }, destPort) - (isPreferred ? 12 : 0) - saturationBonus;
      cands.push({
        splitterGx: o.sGx,
        splitterGz: o.sGz,
        dir,
        sourceBeltKey: beltKey,
        adjGx: o.adjGx,
        adjGz: o.adjGz,
        branchExitGx: exitGx,
        branchExitGz: exitGz,
        score: dist,
      });
    }
  }

  cands.sort((a, b) => a.score - b.score);
  const limit = Math.min(12, cands.length);
  for (let i = 0; i < limit; i++) {
    const c = cands[i];
    const cdx = CAPYTORIO_DIR_DX[c.dir];
    const cdz = CAPYTORIO_DIR_DZ[c.dir];
    const srcParts = c.sourceBeltKey.split(',');
    const srcGx = Number(srcParts[0]);
    const srcGz = Number(srcParts[1]);
    const tryReserved = new Set(reserved);
    tryReserved.add(c.sourceBeltKey);
    tryReserved.add(tileKey(srcGx - cdx, srcGz - cdz));
    tryReserved.add(tileKey(srcGx + cdx, srcGz + cdz));
    tryReserved.add(tileKey(c.adjGx, c.adjGz));
    tryReserved.add(tileKey(c.branchExitGx, c.branchExitGz));

    const drag = buildBeltDragAction(
      engine,
      { gx: c.branchExitGx, gz: c.branchExitGz },
      { gx: destPort.gx, gz: destPort.gz },
      destPort.dir,
      tryReserved,
      `Route ${itemDisplayName} Bus to Science`,
      `Splitting ${itemDisplayName} evenly 50/50 off the supply belt delivers clean throughput to our dedicated Science line.`,
      true,
      softAvoidRunways,
      allowReleaseInlineApproach,
      longitudinalAvoidDir,
      behindModuleStrips
    );
    if (!drag) continue;

    reserved.clear();
    for (const k of tryReserved) reserved.add(k);
    tappedSources?.add(c.sourceBeltKey);
    tappedSources?.add(tileKey(c.adjGx, c.adjGz));

    return {
      ok: true,
      actions: [
        {
          kind: 'place_machine',
          label: `Split ${itemDisplayName} Bus for Science`,
          machineType: 'splitter',
          toolId: 'splitter',
          gx: c.splitterGx,
          gz: c.splitterGz,
          dir: c.dir,
          thought: `Placing an even 50/50 Splitter straight onto the ${itemDisplayName} trunk peels off a clean feed without starving upstream consumers.`,
        },
        drag,
      ],
    };
  }

  // Fallback to non-chest producer tap if no open straight belt splitter site exists
  const tapCands = findTapCandidatesOnExistingProducer(
    engine,
    itemId,
    destPort,
    reserved,
    false,
    16,
    tappedSources
  );
  for (let tIdx = 0; tIdx < tapCands.length; tIdx++) {
    const tap = tapCands[tIdx];
    const tryReserved = new Set(reserved);
    const tryPower = [...powerNodes];
    const tryBudget = poleBudget ? { ...poleBudget } : undefined;
    tryReserved.add(tileKey(tap.inserterGx, tap.inserterGz));
    tryReserved.add(tileKey(tap.beltStartGx, tap.beltStartGz));
    const insPow = ensureTilePowered(
      engine,
      tryPower,
      tap.inserterGx,
      tap.inserterGz,
      tryReserved,
      `${itemDisplayName} Tap Pole`,
      tryBudget
    );
    const drag = buildBeltDragAction(
      engine,
      { gx: tap.beltStartGx, gz: tap.beltStartGz },
      { gx: destPort.gx, gz: destPort.gz },
      destPort.dir,
      tryReserved,
      `Route ${itemDisplayName} Belt`,
      `Belting ${itemDisplayName} into our dedicated Science production line.`,
      true,
      softAvoidRunways,
      allowReleaseInlineApproach,
      longitudinalAvoidDir,
      behindModuleStrips
    );
    if (!drag) continue;
    reserved.clear();
    for (const k of tryReserved) reserved.add(k);
    powerNodes.length = 0;
    for (let p = 0; p < tryPower.length; p++) powerNodes.push(tryPower[p]);
    if (poleBudget && tryBudget) Object.assign(poleBudget, tryBudget);
    tappedSources?.add(tileKey(tap.sourceMachine.gx, tap.sourceMachine.gz));
    return {
      ok: true,
      actions: [
        {
          kind: 'place_machine',
          label: `Tap ${itemDisplayName} Inserter`,
          machineType: 'inserter',
          toolId: tap.inserterToolId,
          gx: tap.inserterGx,
          gz: tap.inserterGz,
          dir: tap.inserterDir,
          thought: `Pulling ${itemDisplayName} from the smelting line into our dedicated Science production line.`,
        },
        ...insPow,
        drag,
      ],
    };
  }

  return { actions: [], ok: false };
}

export function stampBeltMachinesFirstThenBuildings(
  inst: InstantiatedTutorialStamp
): PlannedMachineBuild[] {
  const buildings: PlannedMachineBuild[] = [];
  const poles: PlannedMachineBuild[] = [];
  const inserters: PlannedMachineBuild[] = [];
  const belts: PlannedMachineBuild[] = [];
  for (let i = 0; i < inst.machines.length; i++) {
    const m = inst.machines[i];
    if (m.machineType === 'belt') belts.push(m);
    else if (isCapytorioElectricPoleVariant(m.toolId)) poles.push(m);
    else if (m.machineType === 'inserter') inserters.push(m);
    else buildings.push(m);
  }
  return [...buildings, ...belts, ...inserters, ...poles];
}

function orderWingSliceMachines(machines: readonly PlannedMachineBuild[]): PlannedMachineBuild[] {
  const buildings: PlannedMachineBuild[] = [];
  const poles: PlannedMachineBuild[] = [];
  const inserters: PlannedMachineBuild[] = [];
  const belts: PlannedMachineBuild[] = [];
  for (let i = 0; i < machines.length; i++) {
    const m = machines[i];
    if (m.machineType === 'belt') belts.push(m);
    else if (isCapytorioElectricPoleVariant(m.toolId)) poles.push(m);
    else if (m.machineType === 'inserter') inserters.push(m);
    else buildings.push(m);
  }
  return [...buildings, ...belts, ...inserters, ...poles];
}

/**
 * Emits a 4-assembler power-tiled science wing using real Copy (Ctrl+C) & Paste (Ctrl+V) commands:
 * builds the West head (`lx = 0..2`) + first 4-assembler module (`lx = 3..8`, including Small electric poles),
 * then stamps subsequent 6-tile blocks (`4 -> 8 -> 12`) in rapid succession plus any final pair.
 */
function emitScienceWingWithCopyPaste(
  inst: InstantiatedTutorialStamp,
  spec: TutorialStampSpec,
  wingLabel: string,
  fullBlockCount: number
): ScienceTutorialAction[] {
  if (fullBlockCount < 2 || inst.machines.length !== spec.entries.length) {
    return stampBeltMachinesFirstThenBuildings(inst);
  }
  const initialMachines: PlannedMachineBuild[] = [];
  const stampBuckets: PlannedMachineBuild[][] = [];
  for (let b = 1; b < fullBlockCount; b++) stampBuckets.push([]);
  const trailingMachines: PlannedMachineBuild[] = [];

  const copyEndLx = 3 + fullBlockCount * 6;
  for (let i = 0; i < spec.entries.length; i++) {
    const lx = spec.entries[i].lx;
    const m = inst.machines[i];
    if (lx <= 8) {
      initialMachines.push(m);
    } else if (lx < copyEndLx) {
      const bucketIdx = Math.floor((lx - 3) / 6) - 1;
      if (bucketIdx >= 0 && bucketIdx < stampBuckets.length) {
        stampBuckets[bucketIdx].push(m);
      } else {
        trailingMachines.push(m);
      }
    } else {
      trailingMachines.push(m);
    }
  }

  const cornerA = transformHubPoint(inst.transform, 3, 0);
  const cornerB = transformHubPoint(inst.transform, 8, spec.height - 1);
  const sourceRect = {
    minGx: Math.min(cornerA.gx, cornerB.gx),
    maxGx: Math.max(cornerA.gx, cornerB.gx),
    minGz: Math.min(cornerA.gz, cornerB.gz),
    maxGz: Math.max(cornerA.gz, cornerB.gz),
  };
  const baseOrigin = transformHubPoint(inst.transform, 3, 0);
  const stamps: PlannedCopyPasteStampTarget[] = [];
  for (let b = 1; b < fullBlockCount; b++) {
    const shifted = transformHubPoint(inst.transform, 3 + b * 6, 0);
    const prevCount = b * 4;
    const nextCount = (b + 1) * 4;
    stamps.push({
      label: `Paste (Ctrl+V): Stamping ${wingLabel} assemblers ${prevCount} -> ${nextCount}`,
      thought:
        b === 1
          ? `One Paste (Ctrl+V) click doubles our ${wingLabel} wing from 4 to 8 assemblers—belts, inserters, recipes, and power poles all stamped together!`
          : `Another quick Paste (Ctrl+V) scales ${wingLabel} from ${prevCount} to ${nextCount} assemblers in seconds!`,
      offsetGx: shifted.gx - baseOrigin.gx,
      offsetGz: shifted.gz - baseOrigin.gz,
      totalBuildingCount: nextCount,
      machines: stampBuckets[b - 1],
    });
  }
  const targetSeries = stamps.map((s) => s.totalBuildingCount).join(' -> ');
  const copyPasteAction: PlannedCopyPasteModule = {
    kind: 'copy_paste_module',
    label: `Copy (Ctrl+C) & Paste (Ctrl+V): Extending ${wingLabel} wing (4 -> ${targetSeries})`,
    thought: `Pro Tip: Build one power-tiled 4-assembler ${wingLabel} module first, press Ctrl+C (Copy) to select it, then press Ctrl+V (Paste) to rapidly expand 4 -> ${targetSeries}!`,
    sourceRect,
    stamps,
  };

  return [
    ...orderWingSliceMachines(initialMachines),
    copyPasteAction,
    ...orderWingSliceMachines(trailingMachines),
  ];
}

export function computeScienceTargetRates(): {
  red: number;
  green: number;
  military: number;
  blue: number;
} {
  const redDag = solveProductionDag(
    [{ itemId: 'automation_science_pack', ratePerSec: 1.8 }],
    { assemblerVariant: 'assembling_machine_1' }
  );
  const greenDag = solveProductionDag(
    [{ itemId: 'logistic_science_pack', ratePerSec: 1.8 }],
    { assemblerVariant: 'assembling_machine_1' }
  );
  const milDag = solveProductionDag(
    [{ itemId: 'military_science_pack', ratePerSec: 0.2 }],
    { assemblerVariant: 'assembling_machine_1' }
  );
  const blueDag = solveProductionDag(
    [{ itemId: 'chemical_science_pack', ratePerSec: 0.083 }],
    { assemblerVariant: 'assembling_machine_1' }
  );
  return {
    red: Math.round((redDag.targets[0]?.ratePerSec ?? 1.8) * 60),
    green: Math.round((greenDag.targets[0]?.ratePerSec ?? 1.8) * 60),
    military: Math.round((milDag.targets[0]?.ratePerSec ?? 0.2) * 60),
    blue: Math.round((blueDag.targets[0]?.ratePerSec ?? 0.083) * 60),
  };
}

/**
 * Evaluates live main-grid electric capacity against `projectedAddedMw` so Science can lazily
 * invoke Coal Power bootstrap or in-place Boiler doubling whenever power headroom is tight.
 */
export function evaluateSciencePowerHeadroom(
  engine: CapytorioFactoryEngine,
  projectedAddedMw: number = 1.6
): SciencePowerHeadroomAudit {
  const net = engine.getElectricNetworkSnapshot(1);
  if (!net) {
    return {
      needsPowerExpansion: true,
      satisfaction01: 0,
      maxCapacityMw: 0,
      totalDemandMw: 0,
      headroomMw: 0,
      utilization01: 1,
      reason: 'No active main electric network detected; bootstrapping Coal Power first.',
    };
  }
  const headroomMw = Math.max(0, net.maxCapacityMw - net.totalDemandMw);
  const utilization01 = net.maxCapacityMw > 1e-4 ? net.totalDemandMw / net.maxCapacityMw : 1;
  const requiredHeadroomMw = projectedAddedMw * 1.35;
  const needsPowerExpansion =
    net.satisfaction01 < 0.95 ||
    headroomMw < requiredHeadroomMw ||
    utilization01 > 0.78;
  const reason = !needsPowerExpansion
    ? `Electric grid healthy (${headroomMw.toFixed(1)} MW headroom at ${Math.round(utilization01 * 100)}% load).`
    : net.satisfaction01 < 0.95
      ? `Electric satisfaction dropped to ${Math.round(net.satisfaction01 * 100)}% — expanding Coal Power before continuing Science.`
      : `Electric headroom (${headroomMw.toFixed(1)} MW) is below ${requiredHeadroomMw.toFixed(1)} MW needed for the next Science stage — expanding Coal Power first.`;
  return {
    needsPowerExpansion,
    satisfaction01: net.satisfaction01,
    maxCapacityMw: net.maxCapacityMw,
    totalDemandMw: net.totalDemandMw,
    headroomMw,
    utilization01,
    reason,
  };
}

/**
 * Plans Stage 1 of the Science & Labs Tutorial:
 * - Adopts existing Starter Factory Iron & Copper smelting buses (keeping Starter Mall 100% separate!)
 * - Places the 4-Lab Combined Red+Green Single-Belt Research Array (built-in T-junction merger)
 * - Places a dedicated extendable Science Gear line + extendable 10-assembler Red Science line -> Red half-belt
 * - Places a dedicated extendable 3:2 Circuit line + Logistics Feeder + extendable 12-assembler Green Science line -> Green half-belt
 * - Combines Red (Lane 0) + Green (Lane 1) into 1 belt feeding all Labs without forcing active research
 * - Adds the Military Tech Unlock Gate before Stage 2 (`planMilitaryScienceWingForEngine`)
 */
export function planRedGreenScienceForEngine(
  engine: CapytorioFactoryEngine
): ScienceTutorialPlanResult {
  const readiness = inspectScienceFactoryReadiness(engine);
  const zoneMap: FactoryZoneMap = detectLiveFactoryZones(engine);
  const reserved = new Set<string>(zoneMap.hardReservedRunways);
  const powerNodes = collectExistingPowerNodes(engine);
  const poleBudget = createTutorialPoleBudget(engine);
  const tappedSources = new Set<string>();
  const phases: ScienceTutorialPhase[] = [];

  // Phase 1: Adopt Starter Factory Plate Buses (keep Starter Mall strictly for base-expansion buildings!)
  phases.push({
    id: 'science_adopt_starter',
    title: 'Survey Starter Plate Buses (Keep Mall Separate)',
    summary:
      'Tap straight into your Starter Iron and Copper plate smelting buses while leaving the Starter Mall untouched for base-expansion buildings.',
    actions: [
      {
        kind: 'adopt_existing',
        label: 'Adopted Starter Iron & Copper plate buses for dedicated Science lines',
        targetTile: { gx: readiness.factoryCenter.gx, gz: readiness.factoryCenter.gz },
        thought:
          'Keeping our Starter Mall dedicated to base-expansion buildings and splitting raw Iron & Copper plates into separate extendable Science lines lets both scale independently!',
      },
    ],
  });

  // Search anchor biased near the factory center + landing pad
  const searchCenter: GridCoord = {
    gx: Math.round((readiness.factoryCenter.gx + CAPYTORIO_LANDING_PAD_GX) * 0.5),
    gz: Math.round((readiness.factoryCenter.gz + CAPYTORIO_LANDING_PAD_GZ) * 0.5),
  };

  // Phase 2: Adopt existing >= 4 live Labs if already built, otherwise place the 4-Lab Combined Red+Green Research Array
  const existingLabs: GridCoord[] = [];
  for (const m of engine.machines.values()) {
    if (m.type === 'lab') existingLabs.push({ gx: m.gx, gz: m.gz });
  }
  const existingLabPorts =
    existingLabs.length >= SCIENCE_LAB_TARGET_COUNT
      ? detectLabArrayPortsFromEngine(engine, existingLabs)
      : null;

  let labInst: InstantiatedTutorialStamp | null = null;
  let labRedPort: ResolvedStampPort;
  let labGreenPort: ResolvedStampPort;
  let labMilitaryPort: ResolvedStampPort | null;
  let labBluePort: ResolvedStampPort | null;
  let labCoords: GridCoord[];

  if (existingLabPorts && existingLabPorts.redPort && existingLabPorts.greenPort) {
    labCoords = existingLabs;
    labRedPort = existingLabPorts.redPort;
    labGreenPort = existingLabPorts.greenPort;
    labMilitaryPort = existingLabPorts.militaryPort;
    labBluePort = existingLabPorts.bluePort;
  } else {
    const labAnchorsInput: StampAnchorTarget[] = [
      { target: readiness.factoryCenter, weight: 1.4 },
      { target: { gx: CAPYTORIO_LANDING_PAD_GX, gz: CAPYTORIO_LANDING_PAD_GZ }, weight: 0.6 },
    ];
    const labSearch = searchSpacedStampPlacements(
      engine,
      SCIENCE_LAB_ARRAY_STAMP,
      searchCenter,
      64,
      reserved,
      zoneMap,
      {
        stride: 2,
        anchors: labAnchorsInput,
        maxResults: 24,
        preferredClearance: DEFAULT_MODULE_CLEARANCE_TILES,
      }
    );
    const labCands = labSearch.candidates;
    if (labCands.length === 0) {
      return {
        ok: false,
        plan: null,
        blockedReason:
          'Could not find open dry ground near the Starter Factory for the 4-Lab research array.',
      };
    }
    const chosenLabCand =
      labCands.find((c) => areStampBeltPortApronsOpen(engine, c.instance, reserved)) ?? labCands[0];
    labInst = chosenLabCand.instance;
    registerStampZone(zoneMap, labInst, 'science_labs', reserved, {
      id: 'science_labs_planned',
      preferredBufferTiles: INTRA_SCIENCE_WING_BUFFER_TILES,
      reserveRunwayInHardSet: true,
    });
    reserveStampPortAprons(reserved, labInst);
    labRedPort = getPort(labInst, 'red_in');
    labGreenPort = getPort(labInst, 'green_in');
    labMilitaryPort = getPort(labInst, 'military_in');
    labBluePort = getPort(labInst, 'blue_in');
    const labPowerPort = getPort(labInst, 'power_in');
    const labPowerBridge = planPowerLink(
      engine,
      powerNodes,
      { gx: labPowerPort.gx, gz: labPowerPort.gz },
      reserved,
      'Lab Array Grid Pole',
      poleBudget
    );
    appendStampPowerNodes(powerNodes, labInst);
    labCoords = labInst.machines
      .filter((m) => m.machineType === 'lab')
      .map((m) => ({ gx: m.gx, gz: m.gz }));
    phases.push({
      id: 'science_lab_array',
      title: 'Build 4-Lab Combined-Belt Research Array',
      summary:
        'Place 4 powered Labs with a built-in Red + Green half-belt T-merger combining both packs onto 1 shared Lab belt, plus south belts ready for Military & Blue Science.',
      actions: [...stampBeltMachinesFirstThenBuildings(labInst), ...labPowerBridge],
    });
  }

  const labGreenCorridor = reservePortCorridor(reserved, labGreenPort, 5);
  if (labMilitaryPort) reservePortCorridor(reserved, labMilitaryPort, 5);
  if (labBluePort) reservePortCorridor(reserved, labBluePort, 5);

  const routePortToPort = (
    outPort: ResolvedStampPort,
    inPort: ResolvedStampPort,
    tryRes: Set<string>,
    label: string,
    thought: string
  ): { ok: boolean; action: PlannedBeltDrag | null } => {
    const startTile: GridCoord = {
      gx: outPort.gx + CAPYTORIO_DIR_DX[outPort.dir],
      gz: outPort.gz + CAPYTORIO_DIR_DZ[outPort.dir],
    };
    if (startTile.gx === inPort.gx && startTile.gz === inPort.gz) {
      return { ok: true, action: null };
    }
    const drag = buildBeltDragAction(
      engine,
      startTile,
      { gx: inPort.gx, gz: inPort.gz },
      inPort.dir,
      tryRes,
      label,
      thought,
      true,
      zoneMap.runwayLogisticsAvoid
    );
    return { ok: Boolean(drag), action: drag };
  };

  // Phase 3: Dedicated Extendable Red Science Production Line (Dedicated Gear Line + 10x Red Science AM1s -> Red Half-Belt)
  const redSearch = searchSpacedStampPlacements(
    engine,
    RED_SCIENCE_WING_STAMP,
    { gx: labRedPort.gx, gz: labRedPort.gz },
    64,
    reserved,
    zoneMap,
    {
      stride: 3,
      anchors: [
        { portId: 'red_out', target: labRedPort, weight: 1.8 },
        { target: readiness.factoryCenter, weight: 1.0 },
      ],
      maxResults: 6,
      preferredClearance: DEFAULT_MODULE_CLEARANCE_TILES,
    }
  );
  if (redSearch.candidates.length === 0) {
    return {
      ok: false,
      plan: null,
      blockedReason:
        'Could not find open dry ground for the extendable 10-assembler Red Science production line.',
    };
  }

  let redWingActions: ScienceTutorialAction[] | null = null;
  let redWingInstChosen: InstantiatedTutorialStamp | null = null;
  let redGearInstChosen: InstantiatedTutorialStamp | null = null;
  let redFailDetail = '';

  for (let ci = 0; ci < redSearch.candidates.length; ci++) {
    const redInst = redSearch.candidates[ci].instance;
    if (!areStampBeltPortApronsOpen(engine, redInst, reserved)) continue;
    const tryRes = new Set(reserved);
    const tryPow = [...powerNodes];
    const tryBudget = { ...poleBudget };
    const tryTapped = new Set(tappedSources);
    const tryZones: FactoryZoneMap = {
      zones: [...zoneMap.zones],
      hardReservedRunways: new Set(zoneMap.hardReservedRunways),
      runwayLogisticsAvoid: new Set(zoneMap.runwayLogisticsAvoid),
      behindModuleStrips: [...zoneMap.behindModuleStrips],
    };
    registerStampZone(tryZones, redInst, 'science_wing', tryRes, {
      id: 'science_red_wing_try',
      preferredBufferTiles: INTRA_SCIENCE_WING_BUFFER_TILES,
      reserveRunwayInHardSet: true,
    });
    reserveStampPortAprons(tryRes, redInst);

    const redCopperPort = getPort(redInst, 'copper_in');
    const redGearPort = getPort(redInst, 'gear_in');
    const redOutPort = getPort(redInst, 'red_out');
    const redPowerPort = getPort(redInst, 'power_in');
    const redGearCorridor = reservePortCorridor(tryRes, redGearPort, 3);
    const redCopperCorridor = reservePortCorridor(tryRes, redCopperPort, 3);

    const redPowerBridge = planPowerLink(
      engine,
      tryPow,
      { gx: redPowerPort.gx, gz: redPowerPort.gz },
      tryRes,
      'Red Science Pole',
      tryBudget
    );
    appendStampPowerNodes(tryPow, redInst);

    // Route Red -> Labs and Copper -> Red FIRST (fast!) before searching for dedicated Gear line
    const redToLabs = routePortToPort(
      redOutPort,
      labRedPort,
      tryRes,
      'Belt Red Science Half-Belt to Lab Merger',
      'Routing Red Science into the north side of the Lab T-junction merger so Red fills Lane 0 of our combined 1-belt Lab feed.'
    );
    if (!redToLabs.ok) {
      redFailDetail = 'toLabs=false';
      continue;
    }

    releasePortCorridor(tryRes, redCopperCorridor);
    const redCopperTap = buildPlateSplitterTapAndBeltActions(
      engine,
      'copper_plate',
      'Copper Plate',
      redCopperPort,
      tryRes,
      tryPow,
      tryTapped,
      tryZones.runwayLogisticsAvoid,
      tryBudget
    );
    if (!redCopperTap.ok) {
      redFailDetail = 'copper=false';
      continue;
    }

    releasePortCorridor(tryRes, redGearCorridor);
    // Place dedicated extendable Science Iron Gear line beside Red Science Wing
    const gearSearch = searchSpacedStampPlacements(
      engine,
      SCIENCE_GEAR_LINE_STAMP,
      { gx: redGearPort.gx, gz: redGearPort.gz },
      54,
      tryRes,
      tryZones,
      {
        stride: 3,
        anchors: [
          { portId: 'gear_out', target: redGearPort, weight: 2.0 },
          { target: readiness.factoryCenter, weight: 0.9 },
        ],
        maxResults: 4,
        preferredClearance: DEFAULT_MODULE_CLEARANCE_TILES,
      }
    );

    let gearBuiltActions: ScienceTutorialAction[] | null = null;
    let gearInstPick: InstantiatedTutorialStamp | null = null;
    for (let gi = 0; gi < gearSearch.candidates.length; gi++) {
      const gInst = gearSearch.candidates[gi].instance;
      if (!areStampBeltPortApronsOpen(engine, gInst, tryRes)) continue;
      const gRes = new Set(tryRes);
      const gPow = [...tryPow];
      const gBudget = { ...tryBudget };
      const gTapped = new Set(tryTapped);
      reserveInstantiatedStamp(gRes, gInst, true);
      reserveStampPortAprons(gRes, gInst);
      const gIronPort = getPort(gInst, 'iron_in');
      const gOutPort = getPort(gInst, 'gear_out');
      const gPowerPort = getPort(gInst, 'power_in');
      const gOutCorr = reservePortCorridor(gRes, gOutPort, 3);
      const gPowBridge = planPowerLink(
        engine,
        gPow,
        { gx: gPowerPort.gx, gz: gPowerPort.gz },
        gRes,
        'Science Gear Pole',
        gBudget
      );
      appendStampPowerNodes(gPow, gInst);

      const gIronTap = buildPlateSplitterTapAndBeltActions(
        engine,
        'iron_plate',
        'Iron Plate',
        gIronPort,
        gRes,
        gPow,
        gTapped,
        tryZones.runwayLogisticsAvoid,
        gBudget
      );
      if (!gIronTap.ok) continue;

      releasePortCorridor(gRes, gOutCorr);
      const gToRed = routePortToPort(
        gOutPort,
        redGearPort,
        gRes,
        'Belt Science Gears to Red Science Line',
        'Delivering dedicated Science Iron Gears into Lane 1 of the Red Science mixed belt.'
      );
      if (gToRed.ok) {
        tryRes.clear();
        for (const k of gRes) tryRes.add(k);
        tryPow.length = 0;
        for (let p = 0; p < gPow.length; p++) tryPow.push(gPow[p]);
        Object.assign(tryBudget, gBudget);
        tryTapped.clear();
        for (const k of gTapped) tryTapped.add(k);
        gearInstPick = gInst;
        gearBuiltActions = [
          ...stampBeltMachinesFirstThenBuildings(gInst),
          ...gPowBridge,
          ...gIronTap.actions,
          ...(gToRed.action ? [gToRed.action] : []),
        ];
        break;
      }
    }
    if (!gearBuiltActions || !gearInstPick) {
      redFailDetail = 'dedicatedGearLine=false';
      continue;
    }

    reserved.clear();
    for (const k of tryRes) reserved.add(k);
    powerNodes.length = 0;
    for (let p = 0; p < tryPow.length; p++) powerNodes.push(tryPow[p]);
    Object.assign(poleBudget, tryBudget);
    tappedSources.clear();
    for (const k of tryTapped) tappedSources.add(k);
    redWingInstChosen = redInst;
    redGearInstChosen = gearInstPick;
    redWingActions = [
      ...gearBuiltActions,
      ...emitScienceWingWithCopyPaste(redInst, RED_SCIENCE_WING_STAMP, 'Red Science', 2),
      ...redPowerBridge,
      ...redCopperTap.actions,
      ...(redToLabs.action ? [redToLabs.action] : []),
    ];
    break;
  }

  if (!redWingActions || !redWingInstChosen || !redGearInstChosen) {
    return {
      ok: false,
      plan: null,
      blockedReason: `Could not route dedicated Iron Gears, Copper Plates, and Red Science line to the Labs (${redFailDetail}).`,
    };
  }
  registerStampZone(zoneMap, redGearInstChosen, 'science_wing', undefined, {
    id: 'science_red_gear_planned',
    preferredBufferTiles: INTRA_SCIENCE_WING_BUFFER_TILES,
  });
  registerStampZone(zoneMap, redWingInstChosen, 'science_wing', undefined, {
    id: 'science_red_wing_planned',
    preferredBufferTiles: INTRA_SCIENCE_WING_BUFFER_TILES,
  });

  phases.push({
    id: 'science_red_wing',
    title: 'Automate Red Science',
    summary:
      'Build Iron Gears and Red Science assemblers fed from your Iron and Copper belts, then belt the packs to your Labs.',
    actions: redWingActions,
  });

  // Release Green Lab belt's dedicated 5-tile intake corridor now that Red Science is placed
  releasePortCorridor(reserved, labGreenCorridor);

  // Phase 4: Dedicated Extendable Green Science Line (3:2 Circuits + Logistics Feeder + 12x Green Science AM1s -> Green Half-Belt)
  const greenSearch = searchSpacedStampPlacements(
    engine,
    GREEN_SCIENCE_WING_STAMP,
    { gx: labGreenPort.gx, gz: labGreenPort.gz },
    68,
    reserved,
    zoneMap,
    {
      stride: 3,
      anchors: [
        { portId: 'green_out', target: labGreenPort, weight: 1.8 },
        { target: readiness.factoryCenter, weight: 1.0 },
      ],
      maxResults: 6,
      preferredClearance: DEFAULT_MODULE_CLEARANCE_TILES,
    }
  );
  if (greenSearch.candidates.length === 0) {
    return {
      ok: false,
      plan: null,
      blockedReason:
        'Could not find open dry ground for the extendable 12-assembler Green Science production line.',
    };
  }

  let greenWingActions: ScienceTutorialAction[] | null = null;
  let greenWingInstChosen: InstantiatedTutorialStamp | null = null;
  let greenFeederInstChosen: InstantiatedTutorialStamp | null = null;
  let greenCircuitInstChosen: InstantiatedTutorialStamp | null = null;
  let greenFailDetail = '';

  for (let ci = 0; ci < greenSearch.candidates.length; ci++) {
    const greenInst = greenSearch.candidates[ci].instance;
    if (!areStampBeltPortApronsOpen(engine, greenInst, reserved)) continue;
    const tryRes = new Set(reserved);
    const tryPow = [...powerNodes];
    const tryBudget = { ...poleBudget };
    const tryTapped = new Set(tappedSources);
    const tryZones: FactoryZoneMap = {
      zones: [...zoneMap.zones],
      hardReservedRunways: new Set(zoneMap.hardReservedRunways),
      runwayLogisticsAvoid: new Set(zoneMap.runwayLogisticsAvoid),
      behindModuleStrips: [...zoneMap.behindModuleStrips],
    };
    registerStampZone(tryZones, greenInst, 'science_wing', tryRes, {
      id: 'science_green_wing_try',
      preferredBufferTiles: INTRA_SCIENCE_WING_BUFFER_TILES,
      reserveRunwayInHardSet: true,
    });
    reserveStampPortAprons(tryRes, greenInst);

    const greenBeltPort = getPort(greenInst, 'belt_in');
    const greenInsPort = getPort(greenInst, 'inserter_in');
    const greenOutPort = getPort(greenInst, 'green_out');
    const greenPowerPort = getPort(greenInst, 'power_in');
    const greenBeltCorr = reservePortCorridor(tryRes, greenBeltPort, 3);
    const greenInsCorr = reservePortCorridor(tryRes, greenInsPort, 3);

    const greenPowerBridge = planPowerLink(
      engine,
      tryPow,
      { gx: greenPowerPort.gx, gz: greenPowerPort.gz },
      tryRes,
      'Green Science Pole',
      tryBudget
    );
    appendStampPowerNodes(tryPow, greenInst);

    const greenToLabs = routePortToPort(
      greenOutPort,
      labGreenPort,
      tryRes,
      'Belt Green Science Half-Belt to Lab Merger',
      'Merging Green Science onto Lane 1 opposite Red Science so 1 combined belt feeds both packs into all Labs!'
    );
    if (!greenToLabs.ok) {
      greenFailDetail = 'toLabs=false';
      continue;
    }

    releasePortCorridor(tryRes, greenBeltCorr);
    releasePortCorridor(tryRes, greenInsCorr);

    const feederSearch = searchSpacedStampPlacements(
      engine,
      SCIENCE_LOGISTICS_FEEDER_STAMP,
      { gx: greenBeltPort.gx, gz: greenBeltPort.gz },
      56,
      tryRes,
      tryZones,
      {
        stride: 3,
        anchors: [
          { portId: 'belt_out', target: greenBeltPort, weight: 1.6 },
          { portId: 'inserter_out', target: greenInsPort, weight: 1.6 },
          { target: readiness.factoryCenter, weight: 0.7 },
        ],
        maxResults: 4,
        preferredClearance: DEFAULT_MODULE_CLEARANCE_TILES,
      }
    );

    let feederActions: ScienceTutorialAction[] | null = null;
    let feederInstPick: InstantiatedTutorialStamp | null = null;
    let greenGearActions: ScienceTutorialAction[] | null = null;
    let greenGearInstPick: InstantiatedTutorialStamp | null = null;
    let circuitActions: ScienceTutorialAction[] | null = null;
    let circuitInstPick: InstantiatedTutorialStamp | null = null;

    for (let fi = 0; fi < feederSearch.candidates.length; fi++) {
      const fInst = feederSearch.candidates[fi].instance;
      if (!areStampBeltPortApronsOpen(engine, fInst, tryRes)) continue;
      const fRes = new Set(tryRes);
      const fPow = [...tryPow];
      const fBudget = { ...tryBudget };
      const fTapped = new Set(tryTapped);
      const fZones: FactoryZoneMap = {
        zones: [...tryZones.zones],
        hardReservedRunways: new Set(tryZones.hardReservedRunways),
        runwayLogisticsAvoid: new Set(tryZones.runwayLogisticsAvoid),
        behindModuleStrips: [...tryZones.behindModuleStrips],
      };
      registerStampZone(fZones, fInst, 'science_wing', fRes, {
        id: 'science_green_feeder_try',
        preferredBufferTiles: INTRA_SCIENCE_WING_BUFFER_TILES,
        reserveRunwayInHardSet: true,
      });
      reserveStampPortAprons(fRes, fInst);

      const fBeltOut = getPort(fInst, 'belt_out');
      const fInsOut = getPort(fInst, 'inserter_out');
      const fIronIn = getPort(fInst, 'iron_in');
      const fGearIn = getPort(fInst, 'gear_in');
      const fCircIn = getPort(fInst, 'circuit_in');
      const fPowerPort = getPort(fInst, 'power_in');
      const fCircCorr = reservePortCorridor(fRes, fCircIn, 3);
      const fGearCorr = reservePortCorridor(fRes, fGearIn, 3);
      const fIronCorr = reservePortCorridor(fRes, fIronIn, 3);

      const fPowBridge = planPowerLink(
        engine,
        fPow,
        { gx: fPowerPort.gx, gz: fPowerPort.gz },
        fRes,
        'Science Feeder Pole',
        fBudget
      );
      appendStampPowerNodes(fPow, fInst);

      const beltRoute = routePortToPort(
        fBeltOut,
        greenBeltPort,
        fRes,
        'Belt Science Transport Belts to Green Line',
        'Delivering dedicated Transport Belts into Lane 0 of the Green Science mixed input belt.'
      );
      if (!beltRoute.ok) continue;

      const insRoute = routePortToPort(
        fInsOut,
        greenInsPort,
        fRes,
        'Belt Science Inserters to Green Line',
        'Delivering dedicated Inserters into Lane 1 of the Green Science mixed input belt.'
      );
      if (!insRoute.ok) continue;

      // Dedicated extendable Iron Gear line with built-in 50/50 Iron pass-through splitter:
      // takes ONE Main Bus Iron tap and feeds both Iron Plates (iron_pass_out -> fIronIn) and Gears (gear_out -> fGearIn)
      let gearSearch = searchSpacedStampPlacements(
        engine,
        SCIENCE_GREEN_GEAR_LINE_STAMP,
        { gx: fGearIn.gx, gz: fGearIn.gz },
        40,
        fRes,
        fZones,
        {
          stride: 4,
          anchors: [
            { portId: 'gear_out', target: fGearIn, weight: 2.0 },
            { portId: 'iron_pass_out', target: fIronIn, weight: 1.5 },
            { target: readiness.factoryCenter, weight: 0.9 },
          ],
          maxResults: 3,
          preferredClearance: INTRA_SCIENCE_WING_BUFFER_TILES,
        }
      );
      if (gearSearch.candidates.length === 0) {
        gearSearch = searchSpacedStampPlacements(
          engine,
          SCIENCE_GREEN_GEAR_LINE_STAMP,
          { gx: fGearIn.gx, gz: fGearIn.gz },
          56,
          fRes,
          fZones,
          {
            stride: 4,
            anchors: [
              { portId: 'gear_out', target: fGearIn, weight: 2.0 },
              { portId: 'iron_pass_out', target: fIronIn, weight: 1.5 },
              { target: readiness.factoryCenter, weight: 0.9 },
            ],
            maxResults: 3,
            preferredClearance: INTRA_SCIENCE_WING_BUFFER_TILES,
          }
        );
      }

      let chosenGearState: {
        res: Set<string>;
        pow: PlannedPowerNode[];
        budget: TutorialPoleBudget;
        tapped: Set<string>;
        zones: FactoryZoneMap;
        inst: InstantiatedTutorialStamp;
        actions: ScienceTutorialAction[];
      } | null = null;

      for (let gi = 0; gi < gearSearch.candidates.length; gi++) {
        const gInst = gearSearch.candidates[gi].instance;
        if (!areStampBeltPortApronsOpen(engine, gInst, fRes)) continue;
        const gRes = new Set(fRes);
        const gPow = [...fPow];
        const gBudget = { ...fBudget };
        const gTapped = new Set(fTapped);
        const gZones: FactoryZoneMap = {
          zones: [...fZones.zones],
          hardReservedRunways: new Set(fZones.hardReservedRunways),
          runwayLogisticsAvoid: new Set(fZones.runwayLogisticsAvoid),
          behindModuleStrips: [...fZones.behindModuleStrips],
        };
        registerStampZone(gZones, gInst, 'science_wing', gRes, {
          id: 'science_green_gear_try',
          preferredBufferTiles: INTRA_SCIENCE_WING_BUFFER_TILES,
          reserveRunwayInHardSet: true,
        });
        reserveStampPortAprons(gRes, gInst);

        const gIronIn = getPort(gInst, 'iron_in');
        const gIronPassOut = getPort(gInst, 'iron_pass_out');
        const gOut = getPort(gInst, 'gear_out');
        const gPowerPort = getPort(gInst, 'power_in');
        const gIronPassCorr = reservePortCorridor(gRes, gIronPassOut, 3);
        const gOutCorr = reservePortCorridor(gRes, gOut, 3);

        const gPowBridge = planPowerLink(
          engine,
          gPow,
          { gx: gPowerPort.gx, gz: gPowerPort.gz },
          gRes,
          'Green Gear Pole',
          gBudget
        );
        appendStampPowerNodes(gPow, gInst);

        const gIronTap = buildPlateSplitterTapAndBeltActions(
          engine,
          'iron_plate',
          'Iron Plate',
          gIronIn,
          gRes,
          gPow,
          gTapped,
          gZones.runwayLogisticsAvoid,
          gBudget
        );
        if (!gIronTap.ok) continue;

        releasePortCorridor(gRes, gIronPassCorr);
        releasePortCorridor(gRes, fIronCorr);
        const gIronToFeeder = routePortToPort(
          gIronPassOut,
          fIronIn,
          gRes,
          'Belt Science Iron to Belt & Inserter Line',
          'Passing 50% of our dedicated Green Logistics Iron straight into the Belt and Inserter central bus.'
        );
        if (!gIronToFeeder.ok) continue;

        releasePortCorridor(gRes, gOutCorr);
        releasePortCorridor(gRes, fGearCorr);
        const gToFeeder = routePortToPort(
          gOut,
          fGearIn,
          gRes,
          'Belt Science Gears to Belt & Inserter Line',
          'Feeding dedicated Iron Gear Wheels from our extendable Gear line straight into the Belt and Inserter bus.'
        );
        if (!gToFeeder.ok) continue;

        chosenGearState = {
          res: gRes,
          pow: gPow,
          budget: gBudget,
          tapped: gTapped,
          zones: gZones,
          inst: gInst,
          actions: [
            ...stampBeltMachinesFirstThenBuildings(gInst),
            ...gPowBridge,
            ...gIronTap.actions,
            ...(gIronToFeeder.action ? [gIronToFeeder.action] : []),
            ...(gToFeeder.action ? [gToFeeder.action] : []),
          ],
        };
        break;
      }
      if (!chosenGearState) continue;

      const postGearRes = chosenGearState.res;
      const postGearPow = chosenGearState.pow;
      const postGearBudget = chosenGearState.budget;
      const postGearTapped = chosenGearState.tapped;
      const postGearZones = chosenGearState.zones;

      releasePortCorridor(postGearRes, fCircCorr);

      const circSearch = searchSpacedStampPlacements(
        engine,
        SCIENCE_CIRCUIT_LINE_STAMP,
        { gx: fCircIn.gx, gz: fCircIn.gz },
        56,
        postGearRes,
        postGearZones,
        {
          stride: 3,
          anchors: [
            { portId: 'circuit_out', target: fCircIn, weight: 2.0 },
            { target: readiness.factoryCenter, weight: 0.9 },
          ],
          maxResults: 4,
          preferredClearance: DEFAULT_MODULE_CLEARANCE_TILES,
        }
      );

      for (let ki = 0; ki < circSearch.candidates.length; ki++) {
        const cInst = circSearch.candidates[ki].instance;
        if (!areStampBeltPortApronsOpen(engine, cInst, postGearRes)) continue;
        const cRes = new Set(postGearRes);
        const cPow = [...postGearPow];
        const cBudget = { ...postGearBudget };
        const cTapped = new Set(postGearTapped);
        reserveInstantiatedStamp(cRes, cInst, true);
        reserveStampPortAprons(cRes, cInst);

        const cCopperIn = getPort(cInst, 'copper_in');
        const cIronIn = getPort(cInst, 'iron_in');
        const cOut = getPort(cInst, 'circuit_out');
        const cPowerPort = getPort(cInst, 'power_in');
        const cIronCorr = reservePortCorridor(cRes, cIronIn, 3);
        const cOutCorr = reservePortCorridor(cRes, cOut, 3);

        const cPowBridge = planPowerLink(
          engine,
          cPow,
          { gx: cPowerPort.gx, gz: cPowerPort.gz },
          cRes,
          'Science Circuit Pole',
          cBudget
        );
        appendStampPowerNodes(cPow, cInst);

        const cCopperTap = buildPlateSplitterTapAndBeltActions(
          engine,
          'copper_plate',
          'Copper Plate',
          cCopperIn,
          cRes,
          cPow,
          cTapped,
          postGearZones.runwayLogisticsAvoid,
          cBudget
        );
        if (!cCopperTap.ok) continue;

        releasePortCorridor(cRes, cIronCorr);
        const cIronTap = buildPlateSplitterTapAndBeltActions(
          engine,
          'iron_plate',
          'Iron Plate',
          cIronIn,
          cRes,
          cPow,
          cTapped,
          postGearZones.runwayLogisticsAvoid,
          cBudget
        );
        if (!cIronTap.ok) continue;

        releasePortCorridor(cRes, cOutCorr);
        const cToFeeder = routePortToPort(
          cOut,
          fCircIn,
          cRes,
          'Belt Science Circuits to Logistics Feeder',
          'Routing dedicated Electronic Circuits straight into our Green Science Inserter assemblers.'
        );
        if (!cToFeeder.ok) continue;

        tryRes.clear();
        for (const k of cRes) tryRes.add(k);
        tryPow.length = 0;
        for (let p = 0; p < cPow.length; p++) tryPow.push(cPow[p]);
        Object.assign(tryBudget, cBudget);
        tryTapped.clear();
        for (const k of cTapped) tryTapped.add(k);
        feederInstPick = fInst;
        greenGearInstPick = chosenGearState.inst;
        greenGearActions = chosenGearState.actions;
        circuitInstPick = cInst;
        circuitActions = [
          ...stampBeltMachinesFirstThenBuildings(cInst),
          ...cPowBridge,
          ...cCopperTap.actions,
          ...cIronTap.actions,
          ...(cToFeeder.action ? [cToFeeder.action] : []),
        ];
        feederActions = [
          ...stampBeltMachinesFirstThenBuildings(fInst),
          ...fPowBridge,
          ...(beltRoute.action ? [beltRoute.action] : []),
          ...(insRoute.action ? [insRoute.action] : []),
        ];
        break;
      }
      if (feederActions && greenGearActions && circuitActions) break;
    }

    if (feederActions && greenGearActions && circuitActions && feederInstPick && greenGearInstPick && circuitInstPick) {
      reserved.clear();
      for (const k of tryRes) reserved.add(k);
      powerNodes.length = 0;
      for (let p = 0; p < tryPow.length; p++) powerNodes.push(tryPow[p]);
      Object.assign(poleBudget, tryBudget);
      tappedSources.clear();
      for (const k of tryTapped) tappedSources.add(k);
      greenWingInstChosen = greenInst;
      greenFeederInstChosen = feederInstPick;
      greenCircuitInstChosen = circuitInstPick;
      registerStampZone(zoneMap, greenGearInstPick, 'science_wing', undefined, {
        id: 'science_green_gear_line_planned',
        preferredBufferTiles: INTRA_SCIENCE_WING_BUFFER_TILES,
      });
      greenWingActions = [
        ...greenGearActions,
        ...circuitActions,
        ...feederActions,
        ...emitScienceWingWithCopyPaste(greenInst, GREEN_SCIENCE_WING_STAMP, 'Green Science', 3),
        ...greenPowerBridge,
        ...(greenToLabs.action ? [greenToLabs.action] : []),
      ];
      break;
    }
    greenFailDetail = `feeder=${Boolean(feederActions)}, gear=${Boolean(greenGearActions)}, circuit=${Boolean(circuitActions)}`;
  }

  if (!greenWingActions || !greenWingInstChosen || !greenFeederInstChosen || !greenCircuitInstChosen) {
    return {
      ok: false,
      plan: null,
      blockedReason: `Could not build dedicated Circuit, Belt/Inserter, and Green Science lines to the Labs (${greenFailDetail}).`,
    };
  }
  registerStampZone(zoneMap, greenCircuitInstChosen, 'science_wing', undefined, {
    id: 'science_circuit_line_planned',
    preferredBufferTiles: INTRA_SCIENCE_WING_BUFFER_TILES,
  });
  registerStampZone(zoneMap, greenFeederInstChosen, 'science_wing', undefined, {
    id: 'science_green_feeder_planned',
    preferredBufferTiles: INTRA_SCIENCE_WING_BUFFER_TILES,
  });
  registerStampZone(zoneMap, greenWingInstChosen, 'science_wing', undefined, {
    id: 'science_green_wing_planned',
    preferredBufferTiles: INTRA_SCIENCE_WING_BUFFER_TILES,
  });

  phases.push({
    id: 'science_green_wing',
    title: 'Automate Green Science',
    summary:
      'Build Electronic Circuits, Transport Belts, Inserters, and Green Science assemblers and belt the packs to your Labs.',
    actions: [
      ...greenWingActions,
      {
        kind: 'verify_science_labs',
        label: 'Verify Red & Green Science buffered in Labs',
        stage: 'red_green',
        requiredPacks: ['automation_science_pack', 'logistic_science_pack'],
        labAnchors: labCoords,
        thought:
          'Both Red and Green Science are now flowing on opposite lanes of 1 combined belt into your powered Labs — while your Starter Mall stays 100% separate for base expansion!',
      },
    ],
  });

  return {
    ok: true,
    plan: {
      stage: 'red_green_labs',
      phases,
      labAnchors: labCoords,
      labStampBounds: labInst ? labInst.bounds : null,
      labMilitaryPort,
      labBluePort,
      powerNodes,
      targetRatesPerMin: computeScienceTargetRates(),
    },
    blockedReason: null,
  };
}

export interface DetectedLabArrayPorts {
  redPort: ResolvedStampPort | null;
  greenPort: ResolvedStampPort | null;
  militaryPort: ResolvedStampPort | null;
  bluePort: ResolvedStampPort | null;
  purpleYellowPort: ResolvedStampPort | null;
  flowDir: CapytorioDirection;
  southOutwardDir: CapytorioDirection | null;
}

/**
 * Orientation-agnostic detector for all 4 belt inputs (`red_in`, `green_in`, `military_in`, `blue_in`,
 * plus North Outer `purple_yellow_in` on 8-pack Lab arrays) across all 8 rotations/mirrors.
 */
export function detectLabArrayPortsFromEngine(
  engine: CapytorioFactoryEngine,
  labAnchors: readonly GridCoord[]
): DetectedLabArrayPorts {
  const empty: DetectedLabArrayPorts = {
    redPort: null,
    greenPort: null,
    militaryPort: null,
    bluePort: null,
    purpleYellowPort: null,
    flowDir: 1,
    southOutwardDir: null,
  };
  if (labAnchors.length === 0) return empty;

  const isLabTile = (gx: number, gz: number): boolean => {
    const m = engine.getMachineAt(gx, gz);
    return Boolean(m && m.type === 'lab');
  };

  const traceHead = (startBelt: CapytorioMachine): CapytorioMachine => {
    let head = startBelt;
    for (let step = 0; step < 32; step++) {
      const prevGx = head.gx - CAPYTORIO_DIR_DX[head.dir];
      const prevGz = head.gz - CAPYTORIO_DIR_DZ[head.dir];
      const prev = engine.getMachineAt(prevGx, prevGz);
      if (prev && prev.type === 'belt' && prev.dir === head.dir) {
        head = prev;
      } else {
        break;
      }
    }
    return head;
  };

  const hasExternalFeederAtHead = (head: CapytorioMachine): boolean => {
    for (let d = 0 as CapytorioDirection; d < 4; d = (d + 1) as CapytorioDirection) {
      const nx = head.gx - CAPYTORIO_DIR_DX[d];
      const nz = head.gz - CAPYTORIO_DIR_DZ[d];
      const nb = engine.getMachineAt(nx, nz);
      if (!nb) continue;
      if ((nb.type === 'belt' || nb.type === 'tunnel' || nb.type === 'splitter') && nb.dir === d) {
        return true;
      }
      if (nb.type === 'inserter' && nb.dir === d) {
        return true;
      }
    }
    return false;
  };

  const scanBeltPackFlags = (
    belt: CapytorioMachine
  ): { hasRed: boolean; hasGreen: boolean; hasMil: boolean; hasBlue: boolean } => {
    let hasRed = false;
    let hasGreen = false;
    let hasMil = false;
    let hasBlue = false;
    const visit = (b: CapytorioMachine): void => {
      for (let i = 0; i < b.beltItems.length; i++) {
        const it = b.beltItems[i]?.item;
        if (it === 'automation_science_pack') hasRed = true;
        else if (it === 'logistic_science_pack') hasGreen = true;
        else if (it === 'military_science_pack') hasMil = true;
        else if (it === 'chemical_science_pack') hasBlue = true;
      }
    };
    visit(belt);
    for (let step = -12; step <= 12; step++) {
      if (step === 0) continue;
      const probe = engine.getMachineAt(
        belt.gx + CAPYTORIO_DIR_DX[belt.dir] * step,
        belt.gz + CAPYTORIO_DIR_DZ[belt.dir] * step
      );
      if (probe && probe.type === 'belt' && probe.dir === belt.dir) {
        visit(probe);
      }
    }
    return { hasRed, hasGreen, hasMil, hasBlue };
  };

  // Group standard-inserter inner belts by their inserter facing direction (2 opposite sides of the Lab row)
  interface CorridorSide {
    inserterDir: CapytorioDirection; // points FROM belt INTO lab
    innerHead: CapytorioMachine;
    outerHead: CapytorioMachine | null;
    innerHasRedOrGreen: boolean;
    outerHasRedOrGreen: boolean;
    innerHasMilOrBlue: boolean;
    outerHasMilOrBlue: boolean;
    innerFedExternally: boolean;
    outerFedExternally: boolean;
    hasOuterLongInserter: boolean;
  }

  const sidesByDir = new Map<CapytorioDirection, CorridorSide>();

  for (const m of engine.machines.values()) {
    if (m.type !== 'inserter' || m.variantItemId === 'long_handed_inserter') continue;
    const dropGx = m.gx + CAPYTORIO_DIR_DX[m.dir];
    const dropGz = m.gz + CAPYTORIO_DIR_DZ[m.dir];
    if (!isLabTile(dropGx, dropGz)) continue;

    const pickGx = m.gx - CAPYTORIO_DIR_DX[m.dir];
    const pickGz = m.gz - CAPYTORIO_DIR_DZ[m.dir];
    const innerBelt = engine.getMachineAt(pickGx, pickGz);
    if (!innerBelt || innerBelt.type !== 'belt') continue;
    if (sidesByDir.has(m.dir)) continue;

    const innerHead = traceHead(innerBelt);
    const outerBeltGx = pickGx - CAPYTORIO_DIR_DX[m.dir];
    const outerBeltGz = pickGz - CAPYTORIO_DIR_DZ[m.dir];
    const outerProbe = engine.getMachineAt(outerBeltGx, outerBeltGz);
    const outerHead =
      outerProbe && outerProbe.type === 'belt' && outerProbe.dir === innerBelt.dir
        ? traceHead(outerProbe)
        : null;

    const leftDir = ((m.dir + 3) & 3) as CapytorioDirection;
    const rightDir = ((m.dir + 1) & 3) as CapytorioDirection;
    const nL = engine.getMachineAt(
      m.gx + CAPYTORIO_DIR_DX[leftDir],
      m.gz + CAPYTORIO_DIR_DZ[leftDir]
    );
    const nR = engine.getMachineAt(
      m.gx + CAPYTORIO_DIR_DX[rightDir],
      m.gz + CAPYTORIO_DIR_DZ[rightDir]
    );
    const hasOuterLongInserter = Boolean(
      (nL && nL.type === 'inserter' && nL.variantItemId === 'long_handed_inserter' && nL.dir === m.dir) ||
        (nR && nR.type === 'inserter' && nR.variantItemId === 'long_handed_inserter' && nR.dir === m.dir)
    );

    const innerFlags = scanBeltPackFlags(innerBelt);
    const outerFlags = outerHead
      ? scanBeltPackFlags(outerHead)
      : { hasRed: false, hasGreen: false, hasMil: false, hasBlue: false };

    sidesByDir.set(m.dir, {
      inserterDir: m.dir,
      innerHead,
      outerHead,
      innerHasRedOrGreen: innerFlags.hasRed || innerFlags.hasGreen,
      outerHasRedOrGreen: outerFlags.hasRed || outerFlags.hasGreen,
      innerHasMilOrBlue: innerFlags.hasMil || innerFlags.hasBlue,
      outerHasMilOrBlue: outerFlags.hasMil || outerFlags.hasBlue,
      innerFedExternally: hasExternalFeederAtHead(innerHead),
      outerFedExternally: outerHead ? hasExternalFeederAtHead(outerHead) : false,
      hasOuterLongInserter,
    });
  }

  const sides = Array.from(sidesByDir.values());
  if (sides.length === 0) {
    // Fallback for custom player Lab layouts without standard inserters
    const firstLab = labAnchors[0];
    const beltsNearLab = Array.from(engine.machines.values()).filter(
      (m) =>
        m.type === 'belt' &&
        Math.abs(m.gx - firstLab.gx) <= 6 &&
        Math.abs(m.gz - firstLab.gz) <= 6
    );
    if (beltsNearLab.length > 0) {
      beltsNearLab.sort((a, b) => b.gz - a.gz);
      const head = traceHead(beltsNearLab[0]);
      return {
        ...empty,
        militaryPort: {
          id: 'military_in',
          kind: 'belt',
          flow: 'input',
          gx: head.gx,
          gz: head.gz,
          dir: head.dir,
          resourceTag: 'military_science_pack',
        },
        flowDir: head.dir,
      };
    }
    return empty;
  }

  // Score each side: lowest score = Military/Blue ("south") side, highest score = Red/Green ("north") side
  const northLikelihood = (s: CorridorSide): number => {
    let score = 0;
    if (s.innerHasRedOrGreen) score += 200;
    if (s.outerHasRedOrGreen) score += 200;
    if (s.innerHasMilOrBlue) score -= 200;
    if (s.outerHasMilOrBlue) score -= 200;
    if (s.innerFedExternally && s.outerFedExternally) score += 80;
    else if (s.innerFedExternally) score += 30;
    else if (s.outerFedExternally) score += 30;
    // Current 14x9 Lab array has 1 combined Red+Green belt on North and 2 belts (Military + Blue) on South
    if (!s.outerHead && !s.hasOuterLongInserter) score += 40;
    else if (s.outerHead && s.hasOuterLongInserter) score -= 20;
    // Canonical tie-breaker when neither side has items or feeders yet: dir 2 (South-facing inserter = North side)
    if (s.inserterDir === 2) score += 2;
    else if (s.inserterDir === 0) score -= 2;
    return score;
  };

  sides.sort((a, b) => northLikelihood(a) - northLikelihood(b));
  const southSide = sides[0];
  const northSide = sides.length >= 2 ? sides[sides.length - 1] : null;

  const makePort = (
    id: string,
    head: CapytorioMachine | null,
    resourceTag: CapytorioItemId
  ): ResolvedStampPort | null =>
    head
      ? {
          id,
          kind: 'belt',
          flow: 'input',
          gx: head.gx,
          gz: head.gz,
          dir: head.dir,
          resourceTag,
        }
      : null;

  const northRedHead =
    northSide && (northSide.innerHasRedOrGreen || northSide.innerFedExternally)
      ? northSide.innerHead
      : northSide?.outerHead ?? northSide?.innerHead ?? null;
  return {
    redPort: makePort('red_in', northRedHead, 'automation_science_pack'),
    greenPort: northSide ? makePort('green_in', northSide.innerHead, 'logistic_science_pack') : null,
    militaryPort: makePort('military_in', southSide.innerHead, 'military_science_pack'),
    bluePort: makePort('blue_in', southSide.outerHead, 'chemical_science_pack'),
    purpleYellowPort: northSide
      ? makePort('purple_yellow_in', northSide.outerHead, 'production_science_pack')
      : null,
    flowDir: southSide.innerHead.dir,
    southOutwardDir: (((southSide.inserterDir + 2) & 3) as CapytorioDirection),
  };
}

/**
 * Orientation-agnostic detector for the Lab array's dedicated Military Science input belt.
 */
export function detectLabMilitaryPortFromEngine(
  engine: CapytorioFactoryEngine,
  labAnchors: readonly GridCoord[]
): ResolvedStampPort | null {
  return detectLabArrayPortsFromEngine(engine, labAnchors).militaryPort;
}

/**
 * Orientation-agnostic detector for the Lab array's dedicated Chemical (Blue) Science input belt.
 */
export function detectLabBluePortFromEngine(
  engine: CapytorioFactoryEngine,
  labAnchors: readonly GridCoord[]
): ResolvedStampPort | null {
  return detectLabArrayPortsFromEngine(engine, labAnchors).bluePort;
}

export function buildSynthesizedBayFromStamp(
  id: string,
  name: string,
  stamp: TutorialStampSpec,
  recipes: SynthesizedBayPlan['recipes'],
  outputItems: SynthesizedBayPlan['outputItems']
): SynthesizedBayPlan {
  const inputs: SynthesizedBayPlan['inputs'] = [];
  const outputs: SynthesizedBayPlan['outputs'] = [];
  for (let i = 0; i < stamp.ports.length; i++) {
    const p = stamp.ports[i];
    if (p.kind !== 'belt' || !p.resourceTag) continue;
    if (p.flow === 'input') {
      inputs.push({
        portId: p.id,
        items: [p.resourceTag],
        ratesPerSec: [1.0],
        isFluid: false,
        requiresHalfBeltMerge: false,
      });
    } else if (p.flow === 'output') {
      outputs.push({
        portId: p.id,
        itemId: p.resourceTag,
        ratePerSec: 1.0,
        isFluid: false,
      });
    }
  }
  return {
    id,
    name,
    archetype: 'single_row_multi_input',
    recipes,
    outputItems,
    baseStamp: stamp,
    extensionStamp: null,
    inputs,
    outputs,
    machineCount: stamp.entries.filter((e) => e.machineType === 'assembler' || e.machineType === 'furnace').length,
    expansionRunwayWidth: stamp.expansionRunway?.width ?? 8,
  };
}

function tryPlanSpineMilitaryScienceWingForEngine(
  engine: CapytorioFactoryEngine,
  labMilitaryPort: ResolvedStampPort,
  labBluePortForReserve: ResolvedStampPort | null,
  labAnchors: readonly GridCoord[]
): ScienceTutorialPlanResult | null {
  const liveSpine = inferLiveSpineFromEngine(engine);
  if (!liveSpine.rootSegment || liveSpine.rootSegment.corridorWidth < 12) {
    return null;
  }

  const libCtx = createFactoryLibraryContext(engine, {
    corridorWidth: DEFAULT_SPINE_CORRIDOR_WIDTH,
  });
  const rootSegment: SpineSegment | null = libCtx.rootSegment;
  if (!rootSegment || rootSegment.corridorWidth < 12) {
    return null;
  }

  const zoneMap = libCtx.supply.zoneMap;
  const reserved = new Set<string>(libCtx.reservedTiles);
  const powerNodes = collectExistingPowerNodes(engine);
  const poleBudget = createTutorialPoleBudget(engine);
  const tappedSources = new Set<string>();
  const usedBusSplitterKeys = new Set<string>();

  if (labBluePortForReserve) {
    reservePortCorridor(reserved, labBluePortForReserve, 5);
  }

  const milPackBay = buildSynthesizedBayFromStamp(
    'spine_military_pack',
    'Military Science Wing',
    MILITARY_SCIENCE_PACK_STAMP,
    ['military_science_pack'],
    ['military_science_pack']
  );
  const gwBay = buildSynthesizedBayFromStamp(
    'spine_military_grenade_wall',
    'Spine Grenade & Stone Wall Bay',
    SPINE_MILITARY_GRENADE_WALL_STAMP,
    ['grenade', 'stone_wall'],
    ['grenade', 'stone_wall']
  );
  const ammoBay = buildSynthesizedBayFromStamp(
    'spine_military_steel_ammo',
    'Spine Steel & Piercing Rounds Bay',
    SPINE_MILITARY_STEEL_AMMO_STAMP,
    ['firearm_magazine', 'piercing_rounds_magazine'],
    ['piercing_rounds_magazine', 'steel_plate']
  );

  const spinePlan = planDualSidedSpineLayout(
    engine,
    [milPackBay, gwBay, ammoBay],
    [],
    rootSegment,
    zoneMap,
    reserved,
    {
      intraSpineBayGap: DEFAULT_INTRA_SPINE_BAY_GAP,
      foreignZoneBufferTiles: 6,
    }
  );
  if (spinePlan.bays.length < 3) {
    return null;
  }

  const milPlaced = spinePlan.bays.find((b) => b.bay.id === 'spine_military_pack') ?? null;
  const gwPlaced = spinePlan.bays.find((b) => b.bay.id === 'spine_military_grenade_wall') ?? null;
  const ammoPlaced = spinePlan.bays.find((b) => b.bay.id === 'spine_military_steel_ammo') ?? null;
  if (!milPlaced || !gwPlaced || !ammoPlaced) {
    return null;
  }

  const virtualDryTiles = new Set<string>();
  const landfillTiles = [...(libCtx.landfillTiles ?? []), ...(spinePlan.landfillTiles ?? [])];
  for (let i = 0; i < landfillTiles.length; i++) {
    virtualDryTiles.add(tileKey(landfillTiles[i].gx, landfillTiles[i].gz));
  }

  for (let i = 0; i < spinePlan.bays.length; i++) {
    const pb = spinePlan.bays[i];
    registerStampZone(zoneMap, pb.instance, 'science_wing', reserved, {
      id: `spine_${pb.bay.id}`,
      preferredBufferTiles: 3,
      reserveRunwayInHardSet: true,
    });
    reserveInstantiatedStamp(reserved, pb.instance, false);
    reserveStampPortAprons(reserved, pb.instance);
  }

  let maxBayS = Math.max(rootSegment.nextSA, rootSegment.nextSB, 16);
  for (let i = 0; i < spinePlan.bays.length; i++) {
    const bayEndS = spinePlan.bays[i].startS + spinePlan.bays[i].spanS;
    if (bayEndS > maxBayS) maxBayS = bayEndS;
  }
  const busMaxS = maxBayS + 4;
  // Keep Fluid Chase lanes (t=9..12) in soft-avoid so longitudinal belts stay out while
  // perpendicular crossings run cleanly on surface without unnecessary underground belts over empty grass.
  const fluidChaseBlocked = new Set<string>();
  const corridorAvoidTiles = new Set<string>(zoneMap.runwayLogisticsAvoid);
  const spineLayout = getSpineCorridorLayout(rootSegment.corridorWidth);
  reserveCorridorFluidChase(rootSegment, -16, busMaxS + 48, corridorAvoidTiles);
  reserveCorridorExpansionAndSetbackLanes(rootSegment, -4, busMaxS + 6, corridorAvoidTiles);
  attachSpineBehindModuleRunways(
    engine,
    zoneMap,
    spinePlan.bays.map((pb) => ({
      bounds: pb.instance.bounds,
      outwardDir: pb.side === 'A' ? rootSegment.sideADir : rootSegment.sideBDir,
    }))
  );

  // Extend existing live Main Bus trunks (iron_plate t=1, copper_plate t=2) down to cover Military bays
  const mainBusActions: ScienceTutorialAction[] = [];
  const activeBusRanges = new Map<CapytorioItemId, { minS: number; maxS: number }>();

  for (const itemId of ['iron_plate', 'copper_plate'] as const) {
    const live = liveSpine.activeBusLanes.get(itemId);
    if (!live) continue;
    let curMaxS = live.maxS;
    if (busMaxS > live.maxS) {
      for (let tryMaxS = busMaxS; tryMaxS > live.maxS; tryMaxS -= 8) {
        const tryRes = new Set<string>(reserved);
        const ext = planCorridorMainBusTrunk(
          engine,
          rootSegment,
          itemId,
          live.maxS,
          tryMaxS,
          tryRes,
          virtualDryTiles.size > 0 ? virtualDryTiles : undefined
        );
        if (ext.ok) {
          reserved.clear();
          for (const k of tryRes) reserved.add(k);
          for (const tk of ext.tunnelTileKeys ?? []) usedBusSplitterKeys.add(`tunnel:${tk}`);
          mainBusActions.push(...ext.drags);
          curMaxS = tryMaxS;
          break;
        }
      }
    }
    activeBusRanges.set(itemId, { minS: live.minS, maxS: curMaxS });
  }

  const tapMainBusOrLive = (
    itemId: 'iron_plate' | 'copper_plate' | 'coal' | 'stone_brick',
    displayName: string,
    destPort: ResolvedStampPort,
    label: string
  ): { ok: boolean; actions: ScienceTutorialAction[] } => {
    const range = activeBusRanges.get(itemId);
    if (range && (itemId === 'iron_plate' || itemId === 'copper_plate')) {
      const tap = planCorridorBusTapOff(
        engine,
        rootSegment,
        itemId,
        range.minS,
        range.maxS,
        destPort,
        reserved,
        corridorAvoidTiles,
        fluidChaseBlocked,
        usedBusSplitterKeys,
        label,
        virtualDryTiles.size > 0 ? virtualDryTiles : undefined
      );
      if (tap.ok) {
        return { ok: true, actions: tap.actions };
      }
    }
    const guardRes = new Set<string>(reserved);
    for (const fk of fluidChaseBlocked) guardRes.add(fk);
    const fallback =
      itemId === 'coal' || itemId === 'iron_plate' || itemId === 'copper_plate'
        ? buildPlateSplitterTapAndBeltActions(
            engine,
            itemId,
            displayName,
            destPort,
            guardRes,
            powerNodes,
            tappedSources,
            corridorAvoidTiles,
            poleBudget,
            undefined,
            true,
            rootSegment.spineDir,
            zoneMap.behindModuleStrips
          )
        : buildTapAndBeltActions(
            engine,
            itemId,
            displayName,
            destPort,
            guardRes,
            powerNodes,
            tappedSources,
            corridorAvoidTiles,
            poleBudget,
            true,
            zoneMap.behindModuleStrips
          );
    if (fallback.ok) {
      for (const k of guardRes) {
        if (!fluidChaseBlocked.has(k)) reserved.add(k);
      }
      return fallback;
    }
    return { ok: false, actions: [] };
  };

  const makeStream = (
    id: string,
    itemId: CapytorioItemId,
    prod: PlacedSpineBay,
    outPortId: string,
    destPort: ResolvedStampPort,
    destSide: 'A' | 'B'
  ): CorridorStreamRequest | null => {
    if (prod.segmentId !== rootSegment.id) return null;
    const outPort = getPort(prod.instance, outPortId);
    const exitTile: GridCoord = {
      gx: outPort.gx + CAPYTORIO_DIR_DX[outPort.dir],
      gz: outPort.gz + CAPYTORIO_DIR_DZ[outPort.dir],
    };
    const appTile: GridCoord = {
      gx: destPort.gx - CAPYTORIO_DIR_DX[destPort.dir],
      gz: destPort.gz - CAPYTORIO_DIR_DZ[destPort.dir],
    };
    const lExit = worldToSpineLocal(rootSegment, exitTile.gx, exitTile.gz);
    const lApp = worldToSpineLocal(rootSegment, appTile.gx, appTile.gz);
    return {
      id,
      itemId,
      source: {
        coord: exitTile,
        side: prod.side,
        s: lExit.s,
        t: lExit.t,
        dir: outPort.dir,
      },
      targets: [
        {
          coord: appTile,
          side: destSide,
          s: lApp.s,
          t: lApp.t,
          dir: destPort.dir,
          targetTileOccupied: false,
        },
      ],
    };
  };

  const routeBayToBay = (
    prod: PlacedSpineBay,
    outPortId: string,
    destPort: ResolvedStampPort,
    destSide: 'A' | 'B',
    itemId: CapytorioItemId,
    label: string,
    thought: string
  ): ScienceTutorialAction[] | null => {
    const stream = makeStream(`mil_${label}`, itemId, prod, outPortId, destPort, destSide);
    if (stream && rootSegment.corridorWidth >= 14) {
      const res = routeSlimCorridorStreams(engine, rootSegment, [stream], [], reserved, {
        allowedTracks: spineLayout.scienceReturnTracks,
        fluidChaseBlocked,
        virtualDryTiles: virtualDryTiles.size > 0 ? virtualDryTiles : undefined,
      });
      const drags = res.dragsByStreamId.get(stream.id);
      if (res.overflowStreams.length === 0 && drags && drags.length > 0) {
        return drags;
      }
    }
    const outPort = getPort(prod.instance, outPortId);
    const start: GridCoord = {
      gx: outPort.gx + CAPYTORIO_DIR_DX[outPort.dir],
      gz: outPort.gz + CAPYTORIO_DIR_DZ[outPort.dir],
    };
    const guardRes = new Set<string>(reserved);
    for (const fk of fluidChaseBlocked) guardRes.add(fk);
    const belt = buildBeltDragAction(
      engine,
      start,
      { gx: destPort.gx, gz: destPort.gz },
      destPort.dir,
      guardRes,
      label,
      thought,
      true,
      corridorAvoidTiles,
      true,
      rootSegment.spineDir
    );
    if (!belt) return null;
    for (const k of guardRes) {
      if (!fluidChaseBlocked.has(k)) reserved.add(k);
    }
    return [belt];
  };

  // Guard every Military bay belt port's 2-tile entry/exit funnel so earlier taps or return belts
  // never step sideways across an adjacent port (e.g. iron_in at lz=0 walling off coal_in at lz=1).
  const portCorridors = new Map<string, GridCoord[]>();
  const guardPort = (tag: string, port: ResolvedStampPort): ResolvedStampPort => {
    portCorridors.set(tag, reservePortCorridor(reserved, port, 2));
    return port;
  };
  const releaseGuardedPort = (tag: string): void => {
    const corr = portCorridors.get(tag);
    if (corr) {
      releasePortCorridor(reserved, corr);
      portCorridors.delete(tag);
    }
  };

  const ammoIronPort = guardPort('ammo_iron', getPort(ammoPlaced.instance, 'iron_in'));
  const ammoCopperPort = guardPort('ammo_copper', getPort(ammoPlaced.instance, 'copper_in'));
  const ammoCoalPort = guardPort('ammo_coal', getPort(ammoPlaced.instance, 'coal_in'));
  const ammoSteelOutPort = guardPort('ammo_steel', getPort(ammoPlaced.instance, 'steel_out'));
  const ammoPiercingOutPort = guardPort('ammo_piercing', getPort(ammoPlaced.instance, 'piercing_out'));
  const gwIronPort = guardPort('gw_iron', getPort(gwPlaced.instance, 'iron_in'));
  const gwBrickPort = guardPort('gw_brick', getPort(gwPlaced.instance, 'brick_in'));
  const gwCoalPort = guardPort('gw_coal', getPort(gwPlaced.instance, 'coal_in'));
  const gwGrenadeOutPort = guardPort('gw_grenade', getPort(gwPlaced.instance, 'grenade_out'));
  const gwWallOutPort = guardPort('gw_wall', getPort(gwPlaced.instance, 'wall_out'));
  const milOutPort = guardPort('mil_out', getPort(milPlaced.instance, 'military_out'));
  const milPiercingPort = guardPort('mil_piercing', getPort(milPlaced.instance, 'piercing_in'));
  const milGrenadePort = guardPort('mil_grenade', getPort(milPlaced.instance, 'grenade_in'));
  const milWallPort = guardPort('mil_wall', getPort(milPlaced.instance, 'wall_in'));
  void ammoPiercingOutPort;
  void gwGrenadeOutPort;
  void gwWallOutPort;

  // 1) Tap Main Bus Iron & Copper FIRST while return lanes are open
  releaseGuardedPort('ammo_iron');
  const ammoIronTap = tapMainBusOrLive(
    'iron_plate',
    'Iron plate',
    ammoIronPort,
    'Iron Plates -> Steel & Ammo Bay'
  );
  if (!ammoIronTap.ok) return null;

  releaseGuardedPort('ammo_copper');
  const ammoCopperTap = tapMainBusOrLive(
    'copper_plate',
    'Copper plate',
    ammoCopperPort,
    'Copper Plates -> Steel & Ammo Bay'
  );
  if (!ammoCopperTap.ok) return null;

  releaseGuardedPort('gw_iron');
  const gwIronTap = tapMainBusOrLive(
    'iron_plate',
    'Iron plate',
    gwIronPort,
    'Iron Plates -> Grenade & Wall Bay'
  );
  if (!gwIronTap.ok) return null;

  // 2) Route Military Science output -> Labs & bay-to-bay intermediates
  releaseGuardedPort('mil_out');
  const labMilitaryTargets: ResolvedStampPort[] = [labMilitaryPort];
  for (let step = 1; step <= 9; step++) {
    const nx = labMilitaryPort.gx + CAPYTORIO_DIR_DX[labMilitaryPort.dir] * step;
    const nz = labMilitaryPort.gz + CAPYTORIO_DIR_DZ[labMilitaryPort.dir] * step;
    const m = engine.getMachineAt(nx, nz);
    if (m && m.type === 'belt') {
      labMilitaryTargets.push({ ...labMilitaryPort, gx: nx, gz: nz, dir: m.dir });
    }
  }
  let milToLabsActions: ScienceTutorialAction[] | null = null;
  const milReturnStream = makeStream(
    'stream_military_to_labs',
    'military_science_pack',
    milPlaced,
    'military_out',
    labMilitaryPort,
    'A'
  );
  if (milReturnStream && rootSegment.corridorWidth >= 14) {
    const res = routeSlimCorridorStreams(engine, rootSegment, [milReturnStream], [], reserved, {
      allowedTracks: [...spineLayout.scienceReturnTracks].reverse(),
      fluidChaseBlocked,
      virtualDryTiles: virtualDryTiles.size > 0 ? virtualDryTiles : undefined,
    });
    const drags = res.dragsByStreamId.get(milReturnStream.id);
    if (res.overflowStreams.length === 0 && drags && drags.length > 0) {
      milToLabsActions = drags;
    }
  }
  if (!milToLabsActions) {
    const milStart: GridCoord = {
      gx: milOutPort.gx + CAPYTORIO_DIR_DX[milOutPort.dir],
      gz: milOutPort.gz + CAPYTORIO_DIR_DZ[milOutPort.dir],
    };
    for (let ti = 0; ti < labMilitaryTargets.length && !milToLabsActions; ti++) {
      const targetPort = labMilitaryTargets[ti];
      if (milStart.gx === targetPort.gx && milStart.gz === targetPort.gz) {
        milToLabsActions = [];
        break;
      }
      const guardRes = new Set<string>(reserved);
      for (const fk of fluidChaseBlocked) guardRes.add(fk);
      const belt = buildBeltDragAction(
        engine,
        milStart,
        { gx: targetPort.gx, gz: targetPort.gz },
        targetPort.dir,
        guardRes,
        'Belt Military Science to Labs',
        'Deliver Military Science packs directly into the Research Labs.',
        true,
        corridorAvoidTiles,
        true,
        rootSegment.spineDir
      );
      if (belt) {
        for (const k of guardRes) {
          if (!fluidChaseBlocked.has(k)) reserved.add(k);
        }
        milToLabsActions = [belt];
      }
    }
  }
  if (!milToLabsActions) return null;

  releaseGuardedPort('ammo_piercing');
  releaseGuardedPort('mil_piercing');
  const piercingToMil = routeBayToBay(
    ammoPlaced,
    'piercing_out',
    milPiercingPort,
    milPlaced.side,
    'piercing_rounds_magazine',
    'Piercing Rounds -> Military Science',
    'Send Piercing Rounds straight into the Military Science assemblers.'
  );
  if (!piercingToMil) return null;

  releaseGuardedPort('gw_grenade');
  releaseGuardedPort('mil_grenade');
  const grenadeToMil = routeBayToBay(
    gwPlaced,
    'grenade_out',
    milGrenadePort,
    milPlaced.side,
    'grenade',
    'Grenades -> Military Science',
    'Send Grenades into the Military Science assemblers.'
  );
  if (!grenadeToMil) return null;

  releaseGuardedPort('gw_wall');
  releaseGuardedPort('mil_wall');
  const wallToMil = routeBayToBay(
    gwPlaced,
    'wall_out',
    milWallPort,
    milPlaced.side,
    'stone_wall',
    'Stone Walls -> Military Science',
    'Send Stone Walls into the Military Science assemblers.'
  );
  if (!wallToMil) return null;

  // 2.5) Claim Main Bus Steel trunk BEFORE off-bus Stone Brick/Coal belts
  releaseGuardedPort('ammo_steel');
  const steelBusActions: ScienceTutorialAction[] = [];
  if (!liveSpine.activeBusLanes.has('steel_plate') && rootSegment.corridorWidth >= 12) {
    const steelOutPort = ammoSteelOutPort;
    const steelExit: GridCoord = {
      gx: steelOutPort.gx + CAPYTORIO_DIR_DX[steelOutPort.dir],
      gz: steelOutPort.gz + CAPYTORIO_DIR_DZ[steelOutPort.dir],
    };
    const steelLocal = worldToSpineLocal(rootSegment, steelExit.gx, steelExit.gz);
    for (const sOff of [0, 1, 2, -1, 3, -2, 4, 5, -3, 6]) {
      const steelFromS = Math.max(0, steelLocal.s + sOff);
      const steelToS = Math.max(steelFromS + 6, busMaxS);
      const tryRes = new Set<string>(reserved);
      const steelTrunk = planCorridorMainBusTrunk(
        engine,
        rootSegment,
        'steel_plate',
        steelFromS,
        steelToS,
        tryRes,
        virtualDryTiles.size > 0 ? virtualDryTiles : undefined
      );
      if (!steelTrunk.ok) continue;
      const feedRes = new Set<string>(tryRes);
      for (const fk of fluidChaseBlocked) feedRes.add(fk);
      const steelFeed = buildBeltDragAction(
        engine,
        steelExit,
        steelTrunk.headEntryTile,
        steelTrunk.headEntryDir,
        feedRes,
        'Feed Surplus Steel onto Main Bus',
        'Send surplus Steel Plates onto the Main Bus so later science stages can tap Steel easily.',
        true,
        corridorAvoidTiles,
        false,
        rootSegment.spineDir
      );
      if (steelFeed) {
        reserved.clear();
        for (const k of feedRes) {
          if (!fluidChaseBlocked.has(k)) reserved.add(k);
        }
        for (const tk of steelTrunk.tunnelTileKeys ?? []) usedBusSplitterKeys.add(`tunnel:${tk}`);
        steelBusActions.push(steelFeed, ...steelTrunk.drags);
        break;
      }
    }
  }

  // 3) Feed off-bus Coal & Stone Brick into Ammo and Grenade/Wall bays (Coal never goes on the Main Bus)
  const sharedCoalTrunk: PlannedCoalTrunkState = { beltTiles: [], tappedKeys: new Set() };
  releaseGuardedPort('ammo_coal');
  let ammoCoalTap = tapMainBusOrLive(
    'coal',
    'Coal',
    ammoCoalPort,
    'Off-Bus Coal -> Spine Steel & Ammo Bay'
  );
  if (!ammoCoalTap.ok) {
    const guardRes = new Set<string>(reserved);
    for (const fk of fluidChaseBlocked) guardRes.add(fk);
    const fb = planFallbackCoalDrillAndBelt(
      engine,
      ammoCoalPort,
      guardRes,
      powerNodes,
      'Spine Steel Coal Drill Pole',
      'Belt Off-Bus Coal to Steel Furnaces',
      'Mining Coal with our full-belt array and belting it cleanly into the Steel Furnaces.',
      poleBudget,
      corridorAvoidTiles,
      zoneMap.behindModuleStrips,
      sharedCoalTrunk
    );
    if (!fb.ok) return null;
    for (const k of guardRes) {
      if (!fluidChaseBlocked.has(k)) reserved.add(k);
    }
    ammoCoalTap = { ok: true, actions: fb.actions };
  }

  releaseGuardedPort('gw_brick');
  const gwBrickTap = tapMainBusOrLive(
    'stone_brick',
    'Stone brick',
    gwBrickPort,
    'Stone Brick -> Spine Grenade & Wall Bay'
  );
  if (!gwBrickTap.ok) return null;

  releaseGuardedPort('gw_coal');
  let gwCoalTap = tapMainBusOrLive(
    'coal',
    'Coal',
    gwCoalPort,
    'Off-Bus Coal -> Spine Grenade & Wall Bay'
  );
  if (!gwCoalTap.ok) {
    const guardRes = new Set<string>(reserved);
    for (const fk of fluidChaseBlocked) guardRes.add(fk);
    const fb = planFallbackCoalDrillAndBelt(
      engine,
      gwCoalPort,
      guardRes,
      powerNodes,
      'Spine Grenade Coal Drill Pole',
      'Belt Off-Bus Coal to Grenade Bay',
      'Splitting our unified Coal trunk 50/50 straight into the Grenade assembler.',
      poleBudget,
      corridorAvoidTiles,
      zoneMap.behindModuleStrips,
      sharedCoalTrunk
    );
    if (!fb.ok) return null;
    for (const k of guardRes) {
      if (!fluidChaseBlocked.has(k)) reserved.add(k);
    }
    gwCoalTap = { ok: true, actions: fb.actions };
  }

  // 5) Power links for all 3 spine bays (after belts so poles never block belt funnels)
  const ammoPower = planPowerLink(
    engine,
    powerNodes,
    getPort(ammoPlaced.instance, 'power_in'),
    reserved,
    'Spine Steel & Ammo Pole',
    poleBudget
  );
  appendStampPowerNodes(powerNodes, ammoPlaced.instance);
  const gwPower = planPowerLink(
    engine,
    powerNodes,
    getPort(gwPlaced.instance, 'power_in'),
    reserved,
    'Spine Grenade & Wall Pole',
    poleBudget
  );
  appendStampPowerNodes(powerNodes, gwPlaced.instance);
  const milPower = planPowerLink(
    engine,
    powerNodes,
    getPort(milPlaced.instance, 'power_in'),
    reserved,
    'Spine Military Wing Pole',
    poleBudget
  );
  appendStampPowerNodes(powerNodes, milPlaced.instance);

  const phases: ScienceTutorialPhase[] = [];
  if (landfillTiles.length > 0) {
    phases.push({
      id: 'science_military_spine_landfill',
      title: 'Fill Shallow Water for Military Science',
      summary: 'Place landfill over small water pockets so the Military Science buildings fit cleanly.',
      actions: [
        {
          kind: 'pave_tiles',
          tileId: 'landfill',
          tiles: landfillTiles,
          label: `Fill ${landfillTiles.length} water tiles with Landfill`,
          thought: 'Filling small shallow water pockets while leaving pump shorelines open.',
        },
      ],
    });
  }

  phases.push({
    id: 'science_military_steel_ammo',
    title: 'Build Steel & Piercing Rounds',
    summary: 'Smelt Steel and craft Piercing Rounds from Iron, Copper, and Coal for Military Science.',
    actions: [
      ...stampBeltMachinesFirstThenBuildings(ammoPlaced.instance),
      ...ammoPower,
      ...mainBusActions,
      ...ammoIronTap.actions,
      ...ammoCopperTap.actions,
      ...ammoCoalTap.actions,
      ...steelBusActions,
    ],
  });

  phases.push({
    id: 'science_military_grenade_wall',
    title: 'Build Grenades & Stone Walls',
    summary: 'Craft Grenades and Stone Walls from Iron, Coal, and Stone Bricks for Military Science.',
    actions: [
      ...stampBeltMachinesFirstThenBuildings(gwPlaced.instance),
      ...gwPower,
      ...gwIronTap.actions,
      ...gwBrickTap.actions,
      ...gwCoalTap.actions,
    ],
  });

  phases.push({
    id: 'science_military_pack_wing',
    title: 'Automate Military Science & Link Labs',
    summary: 'Assemble Military Science packs from Piercing Rounds, Grenades, and Walls and belt them to your Labs.',
    actions: [
      ...stampBeltMachinesFirstThenBuildings(milPlaced.instance),
      ...milPower,
      ...piercingToMil,
      ...grenadeToMil,
      ...wallToMil,
      ...milToLabsActions,
      {
        kind: 'verify_science_labs',
        label: 'Verify Red, Green & Military Science in Labs',
        stage: 'all_three',
        requiredPacks: [
          'automation_science_pack',
          'logistic_science_pack',
          'military_science_pack',
        ],
        labAnchors: [...labAnchors],
        thought:
          'Red, Green, and Military Science are wired up to your Labs, with spare Steel ready for later upgrades.',
      },
    ],
  });

  return {
    ok: true,
    plan: {
      stage: 'military_wing',
      phases,
      labAnchors: [...labAnchors],
      labStampBounds: null,
      labMilitaryPort,
      labBluePort: detectLabBluePortFromEngine(engine, labAnchors),
      powerNodes,
      targetRatesPerMin: computeScienceTargetRates(),
    },
    blockedReason: null,
  };
}

export function planMilitaryScienceWingForEngine(
  engine: CapytorioFactoryEngine,
  labMilitaryPortOverride: ResolvedStampPort | null = null,
  labAnchorsOverride: GridCoord[] | null = null
): ScienceTutorialPlanResult {
  const readiness = inspectScienceFactoryReadiness(engine);
  const supply = inspectLiveFactorySupply(engine);
  const zoneMap: FactoryZoneMap = supply.zoneMap;
  const reserved = new Set<string>(zoneMap.hardReservedRunways);
  const powerNodes = collectExistingPowerNodes(engine);
  const poleBudget = createTutorialPoleBudget(engine);

  // Locate Lab Military input port (either passed from Stage 1 or detected orientation-agnostically from live Labs)
  let labMilitaryPort = labMilitaryPortOverride;
  let labAnchors: GridCoord[] = labAnchorsOverride ? [...labAnchorsOverride] : [];
  if (labAnchors.length === 0) {
    for (const m of engine.machines.values()) {
      if (m.type === 'lab' && (m.variantItemId ?? 'lab') === 'lab') {
        labAnchors.push({ gx: m.gx, gz: m.gz });
      }
    }
  }
  if (!labMilitaryPort && labAnchors.length > 0) {
    labMilitaryPort = detectLabMilitaryPortFromEngine(engine, labAnchors);
  }
  if (!labMilitaryPort) {
    return {
      ok: false,
      plan: null,
      blockedReason: 'Could not locate the Lab array Military Science input belt.',
    };
  }
  const labBluePortForReserve = labAnchors.length > 0 ? detectLabBluePortFromEngine(engine, labAnchors) : null;

  // Zero-duplication guard: if live belt-fed Military Science assemblers already exist, adopt & verify!
  const existingMilBusCount = supply.items.get('military_science_pack')?.busProducerMachineCount ?? 0;
  if (existingMilBusCount >= 2 && labAnchors.length > 0) {
    return {
      ok: true,
      plan: {
        stage: 'military_wing',
        phases: [
          {
            id: 'military_adopt_existing',
            title: 'Adopt Existing Military Science Wing',
            summary: `Reusing ${existingMilBusCount} live Military Science assemblers without duplicating production.`,
            actions: [
              {
                kind: 'adopt_existing',
                label: `Adopt ${existingMilBusCount} Military Science assemblers`,
                targetTile: labAnchors[0],
                thought:
                  'Your factory already has a live Military Science production wing — reusing it cleanly without building duplicate lines!',
              },
              {
                kind: 'verify_science_labs',
                label: 'Verify Military Science in Labs',
                stage: 'all_three',
                requiredPacks: ['military_science_pack'],
                labAnchors,
                thought: 'Confirming Military Science packs continue flowing into the Research Labs.',
              },
            ],
          },
        ],
        labAnchors,
        labStampBounds: null,
        labMilitaryPort,
        labBluePort: labBluePortForReserve,
        powerNodes,
        targetRatesPerMin: computeScienceTargetRates(),
      },
      blockedReason: null,
    };
  }

  // Primary path: align all 3 Military bays flush along the live 16-tile central spine
  const spineMilitaryPlan = tryPlanSpineMilitaryScienceWingForEngine(
    engine,
    labMilitaryPort,
    labBluePortForReserve,
    labAnchors
  );
  if (spineMilitaryPlan && spineMilitaryPlan.ok) {
    return spineMilitaryPlan;
  }

  // Protect the Labs' Blue Science intake funnel throughout Stage 2 so Military belts/poles never seal it off
  if (labBluePortForReserve) {
    reservePortCorridor(reserved, labBluePortForReserve, 5);
  }

  const phases: ScienceTutorialPhase[] = [];
  const tappedSources = new Set<string>();
  const sharedCoalTrunk: PlannedCoalTrunkState = { beltTiles: [], tappedKeys: new Set() };
  const fallbackLiveSpine = inferLiveSpineFromEngine(engine);
  if (fallbackLiveSpine.rootSegment) {
    const seg = fallbackLiveSpine.rootSegment;
    attachSpineBehindModuleRunways(
      engine,
      zoneMap,
      fallbackLiveSpine.bays
        .map((b) => {
          const c0 = worldToSpineLocal(seg, b.bounds.gx, b.bounds.gz);
          const c1 = worldToSpineLocal(
            seg,
            b.bounds.gx + b.bounds.width - 1,
            b.bounds.gz + b.bounds.height - 1
          );
          const tMin = Math.min(c0.t, c1.t);
          const tMax = Math.max(c0.t, c1.t);
          if (tMin >= seg.corridorWidth - 2) {
            return { bounds: b.bounds, outwardDir: seg.sideADir };
          }
          if (tMax <= 1) {
            return { bounds: b.bounds, outwardDir: seg.sideBDir };
          }
          return null;
        })
        .filter(
          (
            x
          ): x is {
            bounds: { gx: number; gz: number; width: number; height: number };
            outwardDir: CapytorioDirection;
          } => x !== null
        )
    );
  }

  // 1) Place Military Science Pack Wing spaced >= 12 tiles from existing districts (transactional belt check)
  const milPackSearch = searchSpacedStampPlacements(
    engine,
    MILITARY_SCIENCE_PACK_STAMP,
    { gx: labMilitaryPort.gx, gz: labMilitaryPort.gz },
    60,
    reserved,
    zoneMap,
    {
      stride: 2,
      anchors: [
        { portId: 'military_out', target: labMilitaryPort, weight: 2.0 },
        { target: readiness.factoryCenter, weight: 0.8 },
      ],
      maxResults: 24,
      preferredClearance: DEFAULT_MODULE_CLEARANCE_TILES,
    }
  );
  const milPackCands = milPackSearch.candidates;
  if (milPackCands.length === 0) {
    return {
      ok: false,
      plan: null,
      blockedReason: 'Could not find open dry ground for the Military Science assembly wing.',
    };
  }

  let chosenMilPack: {
    inst: InstantiatedTutorialStamp;
    powerBridge: PlannedMachineBuild[];
    toLabsBelt: PlannedBeltDrag | null;
    piercingPort: ResolvedStampPort;
    grenadePort: ResolvedStampPort;
    wallPort: ResolvedStampPort;
    piercingCorridor: GridCoord[];
    grenadeCorridor: GridCoord[];
    wallCorridor: GridCoord[];
  } | null = null;

  const labMilitaryTargets: ResolvedStampPort[] = [labMilitaryPort];
  // Also allow side-loading into downstream belt tiles along the Lab Military belt if the intake end is tight
  for (let step = 1; step <= 9; step++) {
    const nx = labMilitaryPort.gx + CAPYTORIO_DIR_DX[labMilitaryPort.dir] * step;
    const nz = labMilitaryPort.gz + CAPYTORIO_DIR_DZ[labMilitaryPort.dir] * step;
    const m = engine.getMachineAt(nx, nz);
    if (m && m.type === 'belt') {
      labMilitaryTargets.push({ ...labMilitaryPort, gx: nx, gz: nz, dir: m.dir });
    }
  }

  for (let pass = 0; pass < 2 && !chosenMilPack; pass++) {
    const outputOnlyCheck = pass === 1;
    for (let ci = 0; ci < milPackCands.length; ci++) {
      const candInst = milPackCands[ci].instance;
      if (!areStampBeltPortApronsOpen(engine, candInst, reserved, 6, outputOnlyCheck)) continue;
      const tryRes = new Set(reserved);
      const tryPow = [...powerNodes];
      const tryBudget = { ...poleBudget };
      reserveInstantiatedStamp(tryRes, candInst, false);
      reserveStampPortAprons(tryRes, candInst);
      const milPiercingPort = getPort(candInst, 'piercing_in');
      const milGrenadePort = getPort(candInst, 'grenade_in');
      const milWallPort = getPort(candInst, 'wall_in');
      const milOutPort = getPort(candInst, 'military_out');
      const milPowerPort = getPort(candInst, 'power_in');
      const piercingCorridor = reservePortCorridor(tryRes, milPiercingPort, 4);
      const grenadeCorridor = reservePortCorridor(tryRes, milGrenadePort, 4);
      const wallCorridor = reservePortCorridor(tryRes, milWallPort, 4);

      // Route output belt to the Labs BEFORE placing power relay poles so poles never block the Lab approach!
      const milStart: GridCoord = {
        gx: milOutPort.gx + CAPYTORIO_DIR_DX[milOutPort.dir],
        gz: milOutPort.gz + CAPYTORIO_DIR_DZ[milOutPort.dir],
      };
      let adjacentAlready = false;
      let milToLabsBelt: PlannedBeltDrag | null = null;
      for (let ti = 0; ti < labMilitaryTargets.length; ti++) {
        const targetPort = labMilitaryTargets[ti];
        if (milStart.gx === targetPort.gx && milStart.gz === targetPort.gz) {
          adjacentAlready = true;
          break;
        }
        const belt = buildBeltDragAction(
          engine,
          milStart,
          { gx: targetPort.gx, gz: targetPort.gz },
          targetPort.dir,
          tryRes,
          'Belt Military Science to Labs',
          'Delivering Military Science Packs along the Labs’ south belt so Red, Green, and Military all research in parallel.',
          true,
          zoneMap.runwayLogisticsAvoid
        );
        if (belt) {
          milToLabsBelt = belt;
          break;
        }
      }
      if (!adjacentAlready && !milToLabsBelt) continue;

      const milPackPowerBridge = planPowerLink(
        engine,
        tryPow,
        { gx: milPowerPort.gx, gz: milPowerPort.gz },
        tryRes,
        'Military Wing Pole',
        tryBudget
      );
      appendStampPowerNodes(tryPow, candInst);

      reserved.clear();
      for (const k of tryRes) reserved.add(k);
      powerNodes.length = 0;
      for (let p = 0; p < tryPow.length; p++) powerNodes.push(tryPow[p]);
      Object.assign(poleBudget, tryBudget);
      chosenMilPack = {
        inst: candInst,
        powerBridge: milPackPowerBridge,
        toLabsBelt: milToLabsBelt,
        piercingPort: milPiercingPort,
        grenadePort: milGrenadePort,
        wallPort: milWallPort,
        piercingCorridor,
        grenadeCorridor,
        wallCorridor,
      };
      break;
    }
  }
  if (!chosenMilPack) {
    return {
      ok: false,
      plan: null,
      blockedReason: 'Could not route Military Science output belt to the Labs.',
    };
  }
  registerStampZone(zoneMap, chosenMilPack.inst, 'science_wing', undefined, {
    id: 'science_military_pack_planned',
    preferredBufferTiles: INTRA_SCIENCE_WING_BUFFER_TILES,
  });

  // 2) Place Grenade & Wall Cell FIRST so inner `grenade_in` routes before outer `piercing_in`!
  const gwSearch = searchSpacedStampPlacements(
    engine,
    MILITARY_GRENADE_WALL_STAMP,
    { gx: chosenMilPack.grenadePort.gx, gz: chosenMilPack.grenadePort.gz },
    64,
    reserved,
    zoneMap,
    {
      stride: 2,
      anchors: [
        { portId: 'grenade_out', target: chosenMilPack.grenadePort, weight: 1.4 },
        { portId: 'wall_out', target: chosenMilPack.wallPort, weight: 1.4 },
        { target: readiness.factoryCenter, weight: 0.9 },
      ],
      maxResults: 24,
      preferredClearance: DEFAULT_MODULE_CLEARANCE_TILES,
    }
  );
  const gwCands = gwSearch.candidates;
  if (gwCands.length === 0) {
    return {
      ok: false,
      plan: null,
      blockedReason: 'Could not find open dry ground for the Grenade & Stone Wall cell.',
    };
  }

  let chosenGwInst: InstantiatedTutorialStamp | null = null;
  let chosenGw: {
    actions: ScienceTutorialAction[];
    grenadeBelt: PlannedBeltDrag | null;
    wallBelt: PlannedBeltDrag | null;
  } | null = null;
  let gwFailReason = 'Could not route Grenade & Stone Wall cell inputs and outputs.';

  for (let pass = 0; pass < 2 && !chosenGw; pass++) {
    const outputOnlyCheck = pass === 1;
    for (let ci = 0; ci < gwCands.length; ci++) {
      const candInst = gwCands[ci].instance;
      if (!areStampBeltPortApronsOpen(engine, candInst, reserved, 6, outputOnlyCheck)) continue;
      const tryRes = new Set(reserved);
      const tryPow = [...powerNodes];
      const tryTapped = new Set(tappedSources);
      const tryBudget = { ...poleBudget };
      reserveInstantiatedStamp(tryRes, candInst, false);
      reserveStampPortAprons(tryRes, candInst);
      const gwCoalPort = getPort(candInst, 'coal_in');
      const gwIronPort = getPort(candInst, 'iron_in');
      const gwBrickPort = getPort(candInst, 'brick_in');
      const gwGrenadeOutPort = getPort(candInst, 'grenade_out');
      const gwWallOutPort = getPort(candInst, 'wall_out');
      const gwPowerPort = getPort(candInst, 'power_in');
      const gwIronCorridor = reservePortCorridor(tryRes, gwIronPort, 3);
      const gwBrickCorridor = reservePortCorridor(tryRes, gwBrickPort, 3);
      const gwGrenadeOutCorridor = reservePortCorridor(tryRes, gwGrenadeOutPort, 3);
      const gwWallOutCorridor = reservePortCorridor(tryRes, gwWallOutPort, 3);

      // Route Coal FIRST (rarest/longest belt) before Iron so adjacent (0,0)/(0,1) ports never pinch Coal!
      const tryCoalTrunk: PlannedCoalTrunkState = {
        beltTiles: [...sharedCoalTrunk.beltTiles],
        tappedKeys: new Set(sharedCoalTrunk.tappedKeys),
      };
      let gwCoalActions: ScienceTutorialAction[] = [];
      const gwCoalTap = buildPlateSplitterTapAndBeltActions(
        engine,
        'coal',
        'Coal (Grenade)',
        gwCoalPort,
        tryRes,
        tryPow,
        tryTapped,
        zoneMap.runwayLogisticsAvoid,
        tryBudget,
        undefined,
        true,
        undefined,
        zoneMap.behindModuleStrips
      );
      if (gwCoalTap.ok) {
        gwCoalActions = gwCoalTap.actions;
      } else {
        const drillRes = planFallbackCoalDrillAndBelt(
          engine,
          gwCoalPort,
          tryRes,
          tryPow,
          'Grenade Coal Pole',
          'Belt Coal to Grenade Assembler',
          'Supplying Coal straight into the Grenade assembler for Military Science.',
          tryBudget,
          zoneMap.runwayLogisticsAvoid,
          zoneMap.behindModuleStrips,
          tryCoalTrunk
        );
        if (!drillRes.ok) {
          gwFailReason = drillRes.reason;
          continue;
        }
        gwCoalActions = drillRes.actions;
      }
      releasePortCorridor(tryRes, gwIronCorridor);
      const gwIronTap = buildTapAndBeltActions(
        engine,
        'iron_plate',
        'Iron Plate (Grenade)',
        gwIronPort,
        tryRes,
        tryPow,
        tryTapped,
        zoneMap.runwayLogisticsAvoid,
        tryBudget
      );
      if (!gwIronTap.ok) {
        gwFailReason = 'Could not tap Iron Plates for Grenades.';
        continue;
      }
      releasePortCorridor(tryRes, gwBrickCorridor);
      const gwBrickTap = buildTapAndBeltActions(
        engine,
        'stone_brick',
        'Stone Brick (Wall)',
        gwBrickPort,
        tryRes,
        tryPow,
        tryTapped,
        zoneMap.runwayLogisticsAvoid,
        tryBudget
      );
      if (!gwBrickTap.ok) {
        gwFailReason = 'Could not tap Stone Bricks for Stone Walls.';
        continue;
      }

      releasePortCorridor(tryRes, gwGrenadeOutCorridor);
      releasePortCorridor(tryRes, chosenMilPack.grenadeCorridor);
      const grenadeStart: GridCoord = {
        gx: gwGrenadeOutPort.gx + CAPYTORIO_DIR_DX[gwGrenadeOutPort.dir],
        gz: gwGrenadeOutPort.gz + CAPYTORIO_DIR_DZ[gwGrenadeOutPort.dir],
      };
      const grenadeAdjacent =
        grenadeStart.gx === chosenMilPack.grenadePort.gx &&
        grenadeStart.gz === chosenMilPack.grenadePort.gz;
      const grenadeBelt = grenadeAdjacent
        ? null
        : buildBeltDragAction(
            engine,
            grenadeStart,
            { gx: chosenMilPack.grenadePort.gx, gz: chosenMilPack.grenadePort.gz },
            chosenMilPack.grenadePort.dir,
            tryRes,
            'Belt Grenades to Military Science',
            'Feeding Grenades onto Military Science’s inner north input belt.',
            true,
            zoneMap.runwayLogisticsAvoid
          );
      if (!grenadeAdjacent && !grenadeBelt) {
        gwFailReason = 'Could not route Grenade belt to Military Science.';
        continue;
      }

      releasePortCorridor(tryRes, gwWallOutCorridor);
      releasePortCorridor(tryRes, chosenMilPack.wallCorridor);
      const wallStart: GridCoord = {
        gx: gwWallOutPort.gx + CAPYTORIO_DIR_DX[gwWallOutPort.dir],
        gz: gwWallOutPort.gz + CAPYTORIO_DIR_DZ[gwWallOutPort.dir],
      };
      const wallAdjacent =
        wallStart.gx === chosenMilPack.wallPort.gx &&
        wallStart.gz === chosenMilPack.wallPort.gz;
      const wallBelt = wallAdjacent
        ? null
        : buildBeltDragAction(
            engine,
            wallStart,
            { gx: chosenMilPack.wallPort.gx, gz: chosenMilPack.wallPort.gz },
            chosenMilPack.wallPort.dir,
            tryRes,
            'Belt Stone Walls to Military Science',
            'Feeding Stone Walls onto Military Science’s outer south input belt.',
            true,
            zoneMap.runwayLogisticsAvoid
          );
      if (!wallAdjacent && !wallBelt) {
        gwFailReason = 'Could not route Stone Wall belt to Military Science.';
        continue;
      }

      const gwPowerBridge = planPowerLink(
        engine,
        tryPow,
        { gx: gwPowerPort.gx, gz: gwPowerPort.gz },
        tryRes,
        'Grenade & Wall Pole',
        tryBudget
      );
      appendStampPowerNodes(tryPow, candInst);

      reserved.clear();
      for (const k of tryRes) reserved.add(k);
      powerNodes.length = 0;
      for (let p = 0; p < tryPow.length; p++) powerNodes.push(tryPow[p]);
      tappedSources.clear();
      for (const k of tryTapped) tappedSources.add(k);
      Object.assign(poleBudget, tryBudget);
      sharedCoalTrunk.beltTiles = tryCoalTrunk.beltTiles;
      sharedCoalTrunk.tappedKeys = tryCoalTrunk.tappedKeys;
      chosenGwInst = candInst;
      chosenGw = {
        actions: [
          ...stampBeltMachinesFirstThenBuildings(candInst),
          ...gwPowerBridge,
          ...gwIronTap.actions,
          ...gwBrickTap.actions,
          ...gwCoalActions,
        ],
        grenadeBelt,
        wallBelt,
      };
      break;
    }
  }
  if (!chosenGw || !chosenGwInst) {
    return {
      ok: false,
      plan: null,
      blockedReason: gwFailReason,
    };
  }
  registerStampZone(zoneMap, chosenGwInst, 'science_wing', undefined, {
    id: 'science_military_gw_planned',
    preferredBufferTiles: INTRA_SCIENCE_WING_BUFFER_TILES,
  });

  // 3) Place Steel & Piercing Rounds Cell spaced >= 12 tiles from other modules (exposed outer `piercing_in`)
  const ammoSearch = searchSpacedStampPlacements(
    engine,
    MILITARY_STEEL_AMMO_STAMP,
    { gx: chosenMilPack.piercingPort.gx, gz: chosenMilPack.piercingPort.gz },
    64,
    reserved,
    zoneMap,
    {
      stride: 2,
      anchors: [
        { portId: 'piercing_out', target: chosenMilPack.piercingPort, weight: 1.6 },
        { target: readiness.factoryCenter, weight: 1.0 },
      ],
      maxResults: 24,
      preferredClearance: DEFAULT_MODULE_CLEARANCE_TILES,
    }
  );
  const ammoCands = ammoSearch.candidates;
  if (ammoCands.length === 0) {
    return {
      ok: false,
      plan: null,
      blockedReason: 'Could not find open dry ground for the Steel & Piercing Rounds cell.',
    };
  }

  let chosenAmmoInst: InstantiatedTutorialStamp | null = null;
  let chosenAmmo: {
    actions: ScienceTutorialAction[];
    piercingBelt: PlannedBeltDrag | null;
  } | null = null;
  let ammoFailReason = 'Could not route Steel & Piercing Rounds cell inputs and output.';

  for (let pass = 0; pass < 2 && !chosenAmmo; pass++) {
    const outputOnlyCheck = pass === 1;
    for (let ci = 0; ci < ammoCands.length; ci++) {
      const candInst = ammoCands[ci].instance;
      if (!areStampBeltPortApronsOpen(engine, candInst, reserved, 6, outputOnlyCheck)) continue;
      const tryRes = new Set(reserved);
      const tryPow = [...powerNodes];
      const tryTapped = new Set(tappedSources);
      const tryBudget = { ...poleBudget };
      reserveInstantiatedStamp(tryRes, candInst, false);
      reserveStampPortAprons(tryRes, candInst);
      const ammoIronPort = getPort(candInst, 'iron_in');
      const ammoCoalPort = getPort(candInst, 'coal_in');
      const ammoCopperPort = getPort(candInst, 'copper_in');
      const ammoOutPort = getPort(candInst, 'piercing_out');
      const ammoPowerPort = getPort(candInst, 'power_in');
      const ammoCopperCorridor = reservePortCorridor(tryRes, ammoCopperPort, 3);
      const ammoCoalCorridor = reservePortCorridor(tryRes, ammoCoalPort, 3);
      const ammoOutCorridor = reservePortCorridor(tryRes, ammoOutPort, 3);

      const ammoIronTap = buildTapAndBeltActions(
        engine,
        'iron_plate',
        'Iron Plate (Ammo)',
        ammoIronPort,
        tryRes,
        tryPow,
        tryTapped,
        zoneMap.runwayLogisticsAvoid,
        tryBudget
      );
      if (!ammoIronTap.ok) {
        ammoFailReason = 'Could not tap Iron Plates for the Steel & Piercing Rounds cell.';
        continue;
      }
      releasePortCorridor(tryRes, ammoCopperCorridor);
      const ammoCopperTap = buildTapAndBeltActions(
        engine,
        'copper_plate',
        'Copper Plate (Ammo)',
        ammoCopperPort,
        tryRes,
        tryPow,
        tryTapped,
        zoneMap.runwayLogisticsAvoid,
        tryBudget
      );
      if (!ammoCopperTap.ok) {
        ammoFailReason = 'Could not tap Copper Plates for the Steel & Piercing Rounds cell.';
        continue;
      }
      releasePortCorridor(tryRes, ammoCoalCorridor);
      let ammoCoalActions: ScienceTutorialAction[] = [];
      const ammoCoalTap = buildPlateSplitterTapAndBeltActions(
        engine,
        'coal',
        'Coal (Steel Furnace)',
        ammoCoalPort,
        tryRes,
        tryPow,
        tryTapped,
        zoneMap.runwayLogisticsAvoid,
        tryBudget,
        undefined,
        true,
        undefined,
        zoneMap.behindModuleStrips
      );
      if (ammoCoalTap.ok) {
        ammoCoalActions = ammoCoalTap.actions;
      } else {
        const tryCoalTrunk: PlannedCoalTrunkState = {
          beltTiles: [...sharedCoalTrunk.beltTiles],
          tappedKeys: new Set(sharedCoalTrunk.tappedKeys),
        };
        const drillRes = planFallbackCoalDrillAndBelt(
          engine,
          ammoCoalPort,
          tryRes,
          tryPow,
          'Coal Drill Grid Pole',
          'Belt Coal to Steel Furnace',
          'Splitting our unified Coal trunk 50/50 into the Steel Furnace.',
          tryBudget,
          zoneMap.runwayLogisticsAvoid,
          zoneMap.behindModuleStrips,
          tryCoalTrunk
        );
        if (!drillRes.ok) {
          ammoFailReason = drillRes.reason;
          continue;
        }
        ammoCoalActions = drillRes.actions;
      }

      releasePortCorridor(tryRes, ammoOutCorridor);
      releasePortCorridor(tryRes, chosenMilPack.piercingCorridor);
      const piercingStart: GridCoord = {
        gx: ammoOutPort.gx + CAPYTORIO_DIR_DX[ammoOutPort.dir],
        gz: ammoOutPort.gz + CAPYTORIO_DIR_DZ[ammoOutPort.dir],
      };
      const piercingAdjacent =
        piercingStart.gx === chosenMilPack.piercingPort.gx &&
        piercingStart.gz === chosenMilPack.piercingPort.gz;
      const piercingBelt = piercingAdjacent
        ? null
        : buildBeltDragAction(
            engine,
            piercingStart,
            { gx: chosenMilPack.piercingPort.gx, gz: chosenMilPack.piercingPort.gz },
            chosenMilPack.piercingPort.dir,
            tryRes,
            'Belt Piercing Rounds to Military Science',
            'Feeding Piercing Rounds Magazines onto Military Science’s top input belt.',
            true,
            zoneMap.runwayLogisticsAvoid
          );
      if (!piercingAdjacent && !piercingBelt) {
        ammoFailReason = 'Could not route Piercing Rounds belt to Military Science.';
        continue;
      }

      const ammoPowerBridge = planPowerLink(
        engine,
        tryPow,
        { gx: ammoPowerPort.gx, gz: ammoPowerPort.gz },
        tryRes,
        'Ammo Cell Pole',
        tryBudget
      );
      appendStampPowerNodes(tryPow, candInst);

      reserved.clear();
      for (const k of tryRes) reserved.add(k);
      powerNodes.length = 0;
      for (let p = 0; p < tryPow.length; p++) powerNodes.push(tryPow[p]);
      tappedSources.clear();
      for (const k of tryTapped) tappedSources.add(k);
      Object.assign(poleBudget, tryBudget);
      chosenAmmoInst = candInst;
      chosenAmmo = {
        actions: [
          ...stampBeltMachinesFirstThenBuildings(candInst),
          ...ammoPowerBridge,
          ...ammoIronTap.actions,
          ...ammoCopperTap.actions,
          ...ammoCoalActions,
        ],
        piercingBelt,
      };
      break;
    }
  }
  if (!chosenAmmo || !chosenAmmoInst) {
    return {
      ok: false,
      plan: null,
      blockedReason: ammoFailReason,
    };
  }
  registerStampZone(zoneMap, chosenAmmoInst, 'science_wing', undefined, {
    id: 'science_military_ammo_planned',
    preferredBufferTiles: INTRA_SCIENCE_WING_BUFFER_TILES,
  });

  phases.push({
    id: 'science_military_ammo',
    title: 'Build Steel & Piercing Rounds Cell',
    summary: 'Smelt Steel Plates and assemble Firearm -> Piercing Rounds Magazines with direct insertion.',
    actions: chosenAmmo.actions,
  });

  phases.push({
    id: 'science_military_grenade_wall',
    title: 'Build Grenade & Stone Wall Cell',
    summary: 'Combine Coal + Iron Plates into Grenades and Starter Stone Bricks into Stone Walls.',
    actions: chosenGw.actions,
  });

  phases.push({
    id: 'science_military_pack_wing',
    title: 'Automate Military Science & Link Labs',
    summary: 'Assemble Military Science Packs from Piercing Rounds, Grenades, and Walls and feed all 4 Labs.',
    actions: [
      ...stampBeltMachinesFirstThenBuildings(chosenMilPack.inst),
      ...chosenMilPack.powerBridge,
      ...(chosenAmmo.piercingBelt ? [chosenAmmo.piercingBelt] : []),
      ...(chosenGw.grenadeBelt ? [chosenGw.grenadeBelt] : []),
      ...(chosenGw.wallBelt ? [chosenGw.wallBelt] : []),
      ...(chosenMilPack.toLabsBelt ? [chosenMilPack.toLabsBelt] : []),
      {
        kind: 'verify_science_labs',
        label: 'Verify Red, Green & Military Science in Labs',
        stage: 'all_three',
        requiredPacks: [
          'automation_science_pack',
          'logistic_science_pack',
          'military_science_pack',
        ],
        labAnchors,
        thought: 'Red, Green, and Military Science are all buffered in your powered Labs — choose any research you like in the Tech Drawer (T)!',
      },
    ],
  });

  return {
    ok: true,
    plan: {
      stage: 'military_wing',
      phases,
      labAnchors,
      labStampBounds: null,
      labMilitaryPort,
      labBluePort: detectLabBluePortFromEngine(engine, labAnchors),
      powerNodes,
      targetRatesPerMin: computeScienceTargetRates(),
    },
    blockedReason: null,
  };
}

export function resolveScienceToolId(
  machineType: CapytorioMachineType,
  explicitToolId?: CapytorioItemId
): CapytorioItemId {
  return explicitToolId ?? CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[machineType];
}

export function getScienceMachineFootprint(
  machineType: CapytorioMachineType,
  dir: CapytorioDirection,
  toolId?: CapytorioItemId
): { w: number; h: number } {
  return computeMachineSizeForDir(machineType, dir, toolId);
}
