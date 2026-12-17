// Pure Deterministic Stage 3 (Oil Processing & Chemical/Blue Science) & In-Place Scaling Planner
// Bundled automatically into `feature-capytorio-tutorial-science` (zero Three.js dependencies,
// zero static imports from Starter or Coal Power chunks).

import {
  CAPYTORIO_ELECTRIC_POLE_SPECS,
  CAPYTORIO_UNDERGROUND_PIPE_MAX_SPAN,
  type CapytorioDirection,
  type CapytorioFluidId,
  type CapytorioItemId,
  type CapytorioRecipeId,
} from '../core/CapytorioData';
import type { CapytorioFactoryEngine, CapytorioMachine } from '../sim/CapytorioFactoryEngine';
import { getMachineFluidBoxTemplates } from '../networks/CapytorioFluidNetwork';
import { CAPYTORIO_DIR_DX, CAPYTORIO_DIR_DZ } from '../core/CapytorioLogisticsMath';
import {
  findNearestCapytorioResourceTiles,
  isCapytorioWaterTerrain,
  sampleCapytorioCliffAt,
  sampleCapytorioTerrain,
} from '../mapgen/CapytorioTerrainGen';
import { auditFactoryBottlenecks } from './CapytorioRecipeDagSolver';
import {
  resolveBayGenerationPolicy,
  synthesizeLabArrayBay,
} from './CapytorioTutorialBayGenerator';
import {
  createPlannedPowerNode,
  createTutorialPoleBudget,
  planMultiTierPoleBridge,
  reservePoleFootprint,
  type PlannedPowerNode,
  type TutorialPoleBudget,
} from './CapytorioTutorialPowerRouter';
import {
  findExistingWaterPipeTaps,
  findShorelineOffshorePumpSites,
  reservePipeTunnelSpans,
  routePipeWithUndergrounds,
} from './CapytorioTutorialRouters';
import {
  canUseTutorialLandfill,
  isRectAvailable,
  isSolidOreTile,
  isTileAvailable,
  manhattan,
  reserveRect,
  tileKey,
  type GridCoord,
  type PlannedBeltDrag,
  type PlannedMachineBuild,
  type PlannedPipeDrag,
  type WorldRect,
} from './CapytorioTutorialSpatialCore';
import {
  instantiateTutorialStamp,
  reserveInstantiatedStamp,
  type InstantiatedTutorialStamp,
  type ResolvedStampPort,
  type TutorialStampMachineEntry,
  type TutorialStampSpec,
} from './CapytorioTutorialStampEngine';
import {
  attachSpineBehindModuleRunways,
  DEFAULT_MODULE_CLEARANCE_TILES,
  detectLiveFactoryZones,
  registerStampZone,
  searchSpacedStampPlacements,
  type FactoryZoneMap,
} from './CapytorioTutorialZonePlanner';
import { inspectLiveFactorySupply } from './CapytorioFactorySupplyRegistry';
import { createFactoryLibraryContext } from './CapytorioFactoryLibrary';
import {
  DEFAULT_INTRA_SPINE_BAY_GAP,
  DEFAULT_SPINE_CORRIDOR_WIDTH,
  getMainBusLaneTForItem,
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
  type CorridorStreamRequest,
} from './CapytorioTutorialCorridorRouter';
import {
  GREEN_SCIENCE_WING_EXTENSION_STAMP,
  MILITARY_SCIENCE_PACK_EXTENSION_STAMP,
  RED_SCIENCE_WING_EXTENSION_STAMP,
  SCIENCE_LAB_EXTENSION_STAMP,
  appendStampPowerNodes,
  areStampBeltPortApronsOpen,
  buildBeltDragAction,
  buildPlateSplitterTapAndBeltActions,
  buildSynthesizedBayFromStamp,
  buildTapAndBeltActions,
  collectExistingPowerNodes,
  computeScienceTargetRates,
  detectLabArrayPortsFromEngine,
  detectLabBluePortFromEngine,
  getPort,
  inspectScienceFactoryReadiness,
  isTilePoweredByNodes,
  planFallbackCoalDrillAndBelt,
  planPowerLink,
  releasePortCorridor,
  reservePortCorridor,
  reserveStampPortAprons,
  stampBeltMachinesFirstThenBuildings,
  type PlannedCoalTrunkState,
  type ScienceTutorialAction,
  type ScienceTutorialPhase,
  type ScienceTutorialPlanResult,
} from './CapytorioTutorialSciencePlanner';

function buildStage3BeltRow(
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

// ============================================================================
// Stage 3 Declarative Parametric Stamps (verified tile-by-tile, zero mixing)
// ============================================================================

/**
 * 12x12 Basic Oil Processing + Sulfur + Plastic Chemical Plant Block (`allowMirror: false` so
 * `chemical_plant` asymmetric `in0=water` / `in1=petroleum_gas` ports stay 100% aligned in all 4 rotations):
 * - Rows 6..10, lx 3..7: Oil Refinery (`5x5`, `basic_oil_processing`: 100 crude_oil -> 45 petroleum_gas)
 * - Row 11, lx 4: Crude Oil intake pipe (`crude_oil_in` at (4,11,dir=0))
 * - Row 5: Water pipe `(0,5)-(1,5)` (`water_in` at (0,5,dir=1)), gap at `(2,5)`, PetGas manifold `(3..7,5)`
 * - Rows 2..4, lx 1..3: Sulfur Chemical Plant (`water` at (1,4), `petroleum_gas` at (3,4)) -> `(2,1)` -> Row 0 West `(0..4,0)`
 * - Rows 2..4, lx 7..9: Plastic Chemical Plant (`petroleum_gas` at (7,4), `coal` via `(10,3)` from `(11,3..6)`) -> `(8,1)` -> Row 0 East `(7..11,0)`
 * - Poles at `(4,2)`, `(10,2)`, `(8,7)`: 100% power coverage and wire links <= 6.4 tiles.
 */
export const BLUE_OIL_REFINERY_CHEM_STAMP: TutorialStampSpec = {
  id: 'science_blue_oil_refinery_chem',
  name: 'Oil Refinery, Sulfur & Plastic Complex',
  width: 12,
  height: 12,
  allowMirror: false,
  entries: [
    // Buildings placed first so fluid box filters register before pipes connect
    {
      machineType: 'assembler',
      toolId: 'oil_refinery',
      lx: 3,
      lz: 6,
      dir: 0,
      label: 'Basic Oil Refinery',
      recipeId: 'basic_oil_processing',
      thought:
        'Basic Oil Processing turns Crude Oil directly into Petroleum Gas with zero heavy/light byproduct deadlocks.',
    },
    {
      machineType: 'assembler',
      toolId: 'chemical_plant',
      lx: 1,
      lz: 2,
      dir: 0,
      label: 'Sulfur Chemical Plant',
      recipeId: 'sulfur',
      thought:
        'Sulfur mixes Water (west port) and Petroleum Gas (east port) with a 1-tile pipe gap so fluids can never mix.',
    },
    {
      machineType: 'assembler',
      toolId: 'chemical_plant',
      lx: 7,
      lz: 2,
      dir: 0,
      label: 'Plastic Chemical Plant',
      recipeId: 'plastic_bar',
      thought:
        'Plastic Bars combine Petroleum Gas and Coal to unlock Advanced (Red) Circuits for Chemical Science.',
    },
    // Internal fluid pipes (Water, Petroleum Gas manifold, Crude Oil intake)
    { machineType: 'chest', toolId: 'pipe', lx: 0, lz: 5, dir: 0, label: 'Sulfur Water Pipe W' },
    { machineType: 'chest', toolId: 'pipe', lx: 1, lz: 5, dir: 0, label: 'Sulfur Water Pipe In' },
    { machineType: 'chest', toolId: 'pipe', lx: 3, lz: 5, dir: 0, label: 'Petroleum Gas Manifold #1' },
    { machineType: 'chest', toolId: 'pipe', lx: 4, lz: 5, dir: 0, label: 'Petroleum Gas Manifold #2' },
    { machineType: 'chest', toolId: 'pipe', lx: 5, lz: 5, dir: 0, label: 'Petroleum Gas Manifold #3' },
    { machineType: 'chest', toolId: 'pipe', lx: 6, lz: 5, dir: 0, label: 'Petroleum Gas Manifold #4' },
    { machineType: 'chest', toolId: 'pipe', lx: 7, lz: 5, dir: 0, label: 'Petroleum Gas Manifold #5' },
    { machineType: 'chest', toolId: 'pipe', lx: 4, lz: 11, dir: 0, label: 'Crude Oil Intake Pipe' },
    // Solid output & coal input belts
    ...buildStage3BeltRow(0, 4, 0, 3, 'Sulfur Output Belt'),
    ...buildStage3BeltRow(7, 11, 0, 1, 'Plastic Output Belt'),
    { machineType: 'belt', toolId: 'transport_belt', lx: 11, lz: 6, dir: 0, label: 'Plastic Coal Input Belt #1' },
    { machineType: 'belt', toolId: 'transport_belt', lx: 11, lz: 5, dir: 0, label: 'Plastic Coal Input Belt #2' },
    { machineType: 'belt', toolId: 'transport_belt', lx: 11, lz: 4, dir: 0, label: 'Plastic Coal Input Belt #3' },
    { machineType: 'belt', toolId: 'transport_belt', lx: 11, lz: 3, dir: 0, label: 'Plastic Coal Input Belt #4' },
    // Inserters
    { machineType: 'inserter', toolId: 'inserter', lx: 2, lz: 1, dir: 0, label: 'Sulfur Output Inserter' },
    { machineType: 'inserter', toolId: 'inserter', lx: 8, lz: 1, dir: 0, label: 'Plastic Output Inserter' },
    { machineType: 'inserter', toolId: 'inserter', lx: 10, lz: 3, dir: 3, label: 'Plastic Coal Inserter' },
    // Poles (wire links 6.0 and 5.39 <= 7.5; 100% power coverage)
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 4, lz: 2, dir: 0, label: 'Refinery Pole NW' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 10, lz: 2, dir: 0, label: 'Refinery Pole NE' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 8, lz: 7, dir: 0, label: 'Refinery Pole S' },
  ],
  ports: [
    { id: 'crude_oil_in', kind: 'pipe', flow: 'input', lx: 4, lz: 11, dir: 0 },
    { id: 'water_in', kind: 'pipe', flow: 'input', lx: 0, lz: 5, dir: 1 },
    { id: 'coal_in', kind: 'belt', flow: 'input', lx: 11, lz: 6, dir: 0, resourceTag: 'coal' },
    { id: 'sulfur_out', kind: 'belt', flow: 'output', lx: 0, lz: 0, dir: 3, resourceTag: 'sulfur' },
    { id: 'plastic_out', kind: 'belt', flow: 'output', lx: 11, lz: 0, dir: 1, resourceTag: 'plastic_bar' },
    { id: 'power_in', kind: 'power', flow: 'bidirectional', lx: 4, lz: 2, dir: 0 },
  ],
};

/**
 * 11x9 Self-Contained Direct-Insertion Advanced (Red) Circuit Cell:
 * - Row 0 (lx 0..10 East): Copper Plate Belt -> Cable Assembler (4,3)
 * - Row 1 (lx 0..2 East): Iron Plate Belt -> Electronic Circuit Assembler (0,3)
 * - Row 1 (lx 7..10 West): Plastic Bar Belt -> Advanced Circuit Assembler (8,3)
 * - Center Copper Cable Assembler (4,3) direct-inserts West to Green Circuit (0,3) & East to Red Circuit (8,3)
 * - Row 7 (lx 1..8 East): Internal Green Circuit bridge belt from (1,6) to (8,6)
 * - Row 8 (lx 8..10 East): Advanced Circuit Output Belt (exits East at (10,8))
 */
export const BLUE_RED_CIRCUIT_STAMP: TutorialStampSpec = {
  id: 'science_blue_red_circuit_cell',
  name: 'Advanced (Red) Circuit Cell',
  width: 11,
  height: 9,
  allowMirror: true,
  entries: [
    ...buildStage3BeltRow(0, 10, 0, 1, 'Red Circuit Copper Belt'),
    ...buildStage3BeltRow(0, 2, 1, 1, 'Red Circuit Iron Belt'),
    ...buildStage3BeltRow(7, 10, 1, 3, 'Red Circuit Plastic Belt'),
    {
      machineType: 'assembler',
      toolId: 'assembling_machine_1',
      lx: 0,
      lz: 3,
      dir: 0,
      label: 'Green Circuit Assembler',
      recipeId: 'electronic_circuit',
    },
    {
      machineType: 'assembler',
      toolId: 'assembling_machine_1',
      lx: 4,
      lz: 3,
      dir: 0,
      label: 'Copper Cable Assembler',
      recipeId: 'copper_cable',
    },
    {
      machineType: 'assembler',
      toolId: 'assembling_machine_1',
      lx: 8,
      lz: 3,
      dir: 0,
      label: 'Advanced (Red) Circuit Assembler',
      recipeId: 'advanced_circuit',
      thought:
        'Direct-inserting Copper Cable from the center feeds both Electronic Circuits and Advanced (Red) Circuits with zero cable belt bottleneck.',
    },
    // North inserters & poles
    { machineType: 'inserter', toolId: 'inserter', lx: 1, lz: 2, dir: 2, label: 'Green Circuit Iron Inserter' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 2, lz: 2, dir: 0, label: 'Red Circuit Pole NW' },
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 4, lz: 2, dir: 2, label: 'Cable Copper Inserter' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 7, lz: 2, dir: 0, label: 'Red Circuit Pole NE' },
    { machineType: 'inserter', toolId: 'inserter', lx: 9, lz: 2, dir: 2, label: 'Red Circuit Plastic Inserter' },
    // Direct cable inserters
    { machineType: 'inserter', toolId: 'inserter', lx: 3, lz: 3, dir: 3, label: 'Cable -> Green Direct Inserter' },
    { machineType: 'inserter', toolId: 'inserter', lx: 7, lz: 3, dir: 1, label: 'Cable -> Red Direct Inserter #1' },
    { machineType: 'inserter', toolId: 'inserter', lx: 7, lz: 4, dir: 1, label: 'Cable -> Red Direct Inserter #2' },
    // South inserters & poles
    { machineType: 'inserter', toolId: 'inserter', lx: 1, lz: 6, dir: 2, label: 'Green Circuit Bridge Out' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 2, lz: 6, dir: 0, label: 'Red Circuit Pole SW' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 7, lz: 6, dir: 0, label: 'Red Circuit Pole SE' },
    { machineType: 'inserter', toolId: 'inserter', lx: 8, lz: 6, dir: 0, label: 'Green -> Red Circuit Inserter' },
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 9, lz: 6, dir: 2, label: 'Red Circuit Output Inserter' },
    // Internal Green Circuit bridge belt + Red Circuit output belt
    ...buildStage3BeltRow(1, 8, 7, 1, 'Internal Green Circuit Bridge Belt'),
    ...buildStage3BeltRow(8, 10, 8, 1, 'Advanced Circuit Output Belt'),
  ],
  ports: [
    { id: 'copper_in', kind: 'belt', flow: 'input', lx: 0, lz: 0, dir: 1, resourceTag: 'copper_plate' },
    { id: 'iron_in', kind: 'belt', flow: 'input', lx: 0, lz: 1, dir: 1, resourceTag: 'iron_plate' },
    { id: 'plastic_in', kind: 'belt', flow: 'input', lx: 10, lz: 1, dir: 3, resourceTag: 'plastic_bar' },
    { id: 'red_circuit_out', kind: 'belt', flow: 'output', lx: 10, lz: 8, dir: 1, resourceTag: 'advanced_circuit' },
    { id: 'power_in', kind: 'power', flow: 'bidirectional', lx: 2, lz: 2, dir: 0 },
  ],
};

/**
 * 8x13 Splitter-Balanced Self-Contained Engine Unit Cell (`pipe` + `iron_gear_wheel` + `steel_plate` -> `engine_unit`):
 * - Row 0..4: 2-splitter cascade splits incoming Iron Plates (`iron_in` at (4,0) South) into the exact 50% / 25% / 25%
 *   Engine Unit iron ratio (5 Steel : 2 Gear : 2 Pipe), so Pipe can NEVER starve Gear or Steel even under trickle flow!
 * - Coal enters East at (7,4) West -> fuels Steel Furnace (6..7, 6..7)
 * - Rows 6..8: Pipe Assembler (0..2), Iron Gear Assembler (3..5), Steel Stone Furnace (6..7, 6..7)
 * - Row 9..12: Direct inserters from Pipe (2,9) & Gear (4,9) + Steel chute -> Engine Unit (2..4, 10..12) -> `engine_out` (0,11) West
 */
export const BLUE_ENGINE_UNIT_STAMP: TutorialStampSpec = {
  id: 'science_blue_engine_unit_cell',
  name: 'Steel, Pipe, Gear & Engine Unit Cell',
  width: 8,
  height: 13,
  allowMirror: true,
  entries: [
    // 50/25/25 Iron Plate splitter cascade
    { machineType: 'belt', toolId: 'transport_belt', lx: 4, lz: 0, dir: 2, label: 'Engine Iron Intake Belt' },
    { machineType: 'splitter', toolId: 'splitter', lx: 4, lz: 1, dir: 2, label: 'Engine Iron 50/50 Splitter' },
    // Right 50% branch -> Steel Furnace (lx=7, lz=3)
    { machineType: 'belt', toolId: 'transport_belt', lx: 5, lz: 2, dir: 1, label: 'Engine Steel Iron Branch 1' },
    { machineType: 'belt', toolId: 'transport_belt', lx: 6, lz: 2, dir: 1, label: 'Engine Steel Iron Branch 2' },
    { machineType: 'belt', toolId: 'transport_belt', lx: 7, lz: 2, dir: 2, label: 'Engine Steel Iron Turn' },
    // Face West (dir: 3) toward empty internal tile (6,3) so Iron Plates never side-load into Coal Intake at (7,4)!
    { machineType: 'belt', toolId: 'transport_belt', lx: 7, lz: 3, dir: 3, label: 'Engine Steel Iron Feed' },
    // Left 50% branch -> Splitter 2 (25% Pipe / 25% Gear)
    { machineType: 'belt', toolId: 'transport_belt', lx: 4, lz: 2, dir: 3, label: 'Engine Pipe/Gear Branch 1' },
    { machineType: 'belt', toolId: 'transport_belt', lx: 3, lz: 2, dir: 3, label: 'Engine Pipe/Gear Branch 2' },
    { machineType: 'belt', toolId: 'transport_belt', lx: 2, lz: 2, dir: 2, label: 'Engine Pipe/Gear Turn' },
    { machineType: 'splitter', toolId: 'splitter', lx: 2, lz: 3, dir: 2, label: 'Engine Pipe/Gear 25/25 Splitter' },
    // 25% Pipe Iron branch (lx=0..2, lz=4)
    { machineType: 'belt', toolId: 'transport_belt', lx: 2, lz: 4, dir: 3, label: 'Engine Pipe Iron Belt E' },
    { machineType: 'belt', toolId: 'transport_belt', lx: 1, lz: 4, dir: 3, label: 'Engine Pipe Iron Belt M' },
    { machineType: 'belt', toolId: 'transport_belt', lx: 0, lz: 4, dir: 3, label: 'Engine Pipe Iron Belt W' },
    // 25% Gear Iron branch (lx=3..4, lz=4)
    { machineType: 'belt', toolId: 'transport_belt', lx: 3, lz: 4, dir: 1, label: 'Engine Gear Iron Belt W' },
    { machineType: 'belt', toolId: 'transport_belt', lx: 4, lz: 4, dir: 1, label: 'Engine Gear Iron Belt E' },
    // Coal intake for Steel Furnace (lx=6..7, lz=4)
    { machineType: 'belt', toolId: 'transport_belt', lx: 7, lz: 4, dir: 3, label: 'Engine Steel Coal Intake' },
    { machineType: 'belt', toolId: 'transport_belt', lx: 6, lz: 4, dir: 3, label: 'Engine Steel Coal Feed' },
    // Row 5: Input inserters + northern poles
    { machineType: 'inserter', toolId: 'inserter', lx: 0, lz: 5, dir: 2, label: 'Pipe Iron Inserter' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 1, lz: 5, dir: 0, label: 'Engine Cell Pole NW' },
    { machineType: 'inserter', toolId: 'inserter', lx: 3, lz: 5, dir: 2, label: 'Gear Iron Inserter' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 5, lz: 5, dir: 0, label: 'Engine Cell Pole NE' },
    { machineType: 'inserter', toolId: 'inserter', lx: 6, lz: 5, dir: 2, label: 'Engine Steel Coal Inserter' },
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 7, lz: 5, dir: 2, label: 'Engine Steel Iron Inserter' },
    // Rows 6..8: Pipe, Gear, Steel Furnace
    {
      machineType: 'assembler',
      toolId: 'assembling_machine_1',
      lx: 0,
      lz: 6,
      dir: 0,
      label: 'Engine Pipe Assembler',
      recipeId: 'pipe',
    },
    {
      machineType: 'assembler',
      toolId: 'assembling_machine_1',
      lx: 3,
      lz: 6,
      dir: 0,
      label: 'Engine Gear Assembler',
      recipeId: 'iron_gear_wheel',
      thought: 'Splitting Iron 50/25/25 into Steel, Gears, and Pipes feeds Engine Units at their exact recipe ratio.',
    },
    {
      machineType: 'furnace',
      toolId: 'stone_furnace',
      lx: 6,
      lz: 6,
      dir: 0,
      label: 'Engine Steel Smelting Furnace',
    },
    { machineType: 'inserter', toolId: 'inserter', lx: 6, lz: 8, dir: 2, label: 'Engine Steel Output Inserter' },
    // Row 9: Bridge inserters + southern poles + Steel chute
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 1, lz: 9, dir: 0, label: 'Engine Cell Pole SW' },
    { machineType: 'inserter', toolId: 'inserter', lx: 2, lz: 9, dir: 2, label: 'Pipe -> Engine Direct Inserter' },
    { machineType: 'inserter', toolId: 'inserter', lx: 4, lz: 9, dir: 2, label: 'Gear -> Engine Direct Inserter' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 5, lz: 9, dir: 0, label: 'Engine Cell Pole SE' },
    { machineType: 'belt', toolId: 'transport_belt', lx: 6, lz: 9, dir: 2, label: 'Engine Steel Chute N' },
    // Rows 10..12: Engine Unit Assembler + Steel feed + output belt
    { machineType: 'belt', toolId: 'transport_belt', lx: 6, lz: 10, dir: 3, label: 'Engine Steel Chute S' },
    { machineType: 'inserter', toolId: 'inserter', lx: 5, lz: 10, dir: 3, label: 'Steel -> Engine Inserter' },
    {
      machineType: 'assembler',
      toolId: 'assembling_machine_1',
      lx: 2,
      lz: 10,
      dir: 0,
      label: 'Engine Unit Assembler',
      recipeId: 'engine_unit',
      thought:
        'Engine Units cannot be hand-crafted — direct-inserting Pipes, dedicated Gears, and freshly smelted Steel keeps Blue Science running cleanly.',
    },
    { machineType: 'inserter', toolId: 'inserter', lx: 1, lz: 11, dir: 3, label: 'Engine Output Inserter' },
    { machineType: 'belt', toolId: 'transport_belt', lx: 0, lz: 11, dir: 3, label: 'Engine Unit Output Belt' },
  ],
  ports: [
    { id: 'iron_in', kind: 'belt', flow: 'input', lx: 4, lz: 0, dir: 2, resourceTag: 'iron_plate' },
    { id: 'coal_in', kind: 'belt', flow: 'input', lx: 7, lz: 4, dir: 3, resourceTag: 'coal' },
    { id: 'engine_out', kind: 'belt', flow: 'output', lx: 0, lz: 11, dir: 3, resourceTag: 'engine_unit' },
    { id: 'power_in', kind: 'power', flow: 'bidirectional', lx: 1, lz: 5, dir: 0 },
  ],
};

/**
 * 6x9 Head-Fed / Head-Drained Two-Assembler Chemical (Blue) Science Wing:
 * - Row 0 (East): Engine Unit Belt (enters (0,0)) -> long-handed inserters Row 2
 * - Row 1 (East): Advanced Circuit Belt (enters (0,1)) -> standard inserters Row 2
 * - Rows 3..5: 2 Assemblers crafting `chemical_science_pack` (2 packs / 24s each)
 * - Row 6: long-handed inserters (North: Row 8 Sulfur Belt -> Row 4) + output inserters (South -> Row 7)
 * - Row 7 (West): Chemical Science Output Belt (exits head at (0,7))
 * - Row 8 (East): Sulfur Input Belt (enters (0,8))
 * - Entire East tail (lx=6..17) stays 100% open for infinite 2-assembler expansion slices!
 */
export const BLUE_SCIENCE_PACK_STAMP: TutorialStampSpec = {
  id: 'science_blue_pack_wing',
  name: 'Chemical (Blue) Science Wing',
  width: 6,
  height: 9,
  allowMirror: true,
  entries: [
    ...buildStage3BeltRow(0, 5, 0, 1, 'Blue Engine Input Belt'),
    ...buildStage3BeltRow(0, 5, 1, 1, 'Blue Red Circuit Input Belt'),
    {
      machineType: 'assembler',
      toolId: 'assembling_machine_1',
      lx: 0,
      lz: 3,
      dir: 0,
      label: 'Chemical Science Assembler #1',
      recipeId: 'chemical_science_pack',
      thought:
        'Combining Engine Units, Advanced Circuits, and Sulfur produces Chemical (Blue) Science — routed cleanly onto the Labs’ outer south belt.',
    },
    {
      machineType: 'assembler',
      toolId: 'assembling_machine_1',
      lx: 3,
      lz: 3,
      dir: 0,
      label: 'Chemical Science Assembler #2',
      recipeId: 'chemical_science_pack',
    },
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 0, lz: 2, dir: 2, label: 'Blue #1 Engine Inserter' },
    { machineType: 'inserter', toolId: 'inserter', lx: 1, lz: 2, dir: 2, label: 'Blue #1 Red Circuit Inserter' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 2, lz: 2, dir: 0, label: 'Blue Wing Pole N' },
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 3, lz: 2, dir: 2, label: 'Blue #2 Engine Inserter' },
    { machineType: 'inserter', toolId: 'inserter', lx: 4, lz: 2, dir: 2, label: 'Blue #2 Red Circuit Inserter' },
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 0, lz: 6, dir: 0, label: 'Blue #1 Sulfur Inserter' },
    { machineType: 'inserter', toolId: 'inserter', lx: 1, lz: 6, dir: 2, label: 'Blue #1 Output Inserter' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 2, lz: 6, dir: 0, label: 'Blue Wing Pole S' },
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 3, lz: 6, dir: 0, label: 'Blue #2 Sulfur Inserter' },
    { machineType: 'inserter', toolId: 'inserter', lx: 4, lz: 6, dir: 2, label: 'Blue #2 Output Inserter' },
    ...buildStage3BeltRow(0, 5, 7, 3, 'Chemical Science Output Belt'),
    ...buildStage3BeltRow(0, 5, 8, 1, 'Blue Sulfur Input Belt'),
  ],
  ports: [
    { id: 'engine_in', kind: 'belt', flow: 'input', lx: 0, lz: 0, dir: 1, resourceTag: 'engine_unit' },
    { id: 'red_circuit_in', kind: 'belt', flow: 'input', lx: 0, lz: 1, dir: 1, resourceTag: 'advanced_circuit' },
    { id: 'sulfur_in', kind: 'belt', flow: 'input', lx: 0, lz: 8, dir: 1, resourceTag: 'sulfur' },
    { id: 'blue_out', kind: 'belt', flow: 'output', lx: 0, lz: 7, dir: 3, resourceTag: 'chemical_science_pack' },
    { id: 'power_in', kind: 'power', flow: 'bidirectional', lx: 2, lz: 2, dir: 0 },
  ],
  expansionRunway: { lx: 6, lz: 0, width: 12, height: 9, required: false },
};

export const BLUE_SCIENCE_PACK_EXTENSION_STAMP: TutorialStampSpec = {
  ...BLUE_SCIENCE_PACK_STAMP,
  id: 'science_blue_pack_wing_ext',
  name: 'Chemical (Blue) Science Wing Extension',
};

/**
 * 7x9 Corridor-Head (`lx = 0`) Spine-Native Advanced (Red) Circuit Bay:
 * - Taps Electronic Circuits from Main Bus `t = 6`, Copper Plates from Main Bus `t = 2`,
 *   and Plastic Bars from the off-spine Oil/Plastic satellite umbilical — all flush on `lx = 0`.
 * - Outward `+lx` tail stays 100% open for future Electromagnetic Plant upgrades!
 */
export const SPINE_BLUE_RED_CIRCUIT_STAMP: TutorialStampSpec = {
  id: 'science_spine_blue_red_circuit',
  name: 'Spine Advanced (Red) Circuit Bay',
  width: 7,
  height: 9,
  allowMirror: true,
  entries: [
    ...buildStage3BeltRow(0, 6, 0, 1, 'Spine Red Circuit Green Circuit Belt'),
    ...buildStage3BeltRow(0, 6, 1, 1, 'Spine Red Circuit Plastic Belt'),
    {
      machineType: 'assembler',
      toolId: 'assembling_machine_1',
      lx: 0,
      lz: 3,
      dir: 0,
      label: 'Copper Cable Assembler (Red Circuit)',
      recipeId: 'copper_cable',
    },
    {
      machineType: 'assembler',
      toolId: 'assembling_machine_1',
      lx: 4,
      lz: 3,
      dir: 0,
      label: 'Advanced (Red) Circuit Assembler',
      recipeId: 'advanced_circuit',
      thought: 'Combine Electronic Circuits, Copper, and Plastic to craft Advanced Circuits.',
    },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 2, lz: 2, dir: 0, label: 'Spine Red Circuit Pole NW' },
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 4, lz: 2, dir: 2, label: 'Red Circuit Green Circuit Inserter' },
    { machineType: 'inserter', toolId: 'inserter', lx: 5, lz: 2, dir: 2, label: 'Red Circuit Plastic Inserter' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 6, lz: 2, dir: 0, label: 'Spine Red Circuit Pole NE' },
    { machineType: 'inserter', toolId: 'inserter', lx: 3, lz: 3, dir: 1, label: 'Cable -> Red Circuit Direct Inserter' },
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 0, lz: 6, dir: 0, label: 'Cable Copper Inserter' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 2, lz: 6, dir: 0, label: 'Spine Red Circuit Pole SW' },
    { machineType: 'inserter', toolId: 'inserter', lx: 5, lz: 6, dir: 2, label: 'Red Circuit Output Inserter' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 6, lz: 6, dir: 0, label: 'Spine Red Circuit Pole SE' },
    ...buildStage3BeltRow(0, 5, 7, 3, 'Spine Red Circuit Output Belt'),
    ...buildStage3BeltRow(0, 2, 8, 1, 'Spine Red Circuit Copper Belt'),
  ],
  ports: [
    { id: 'circuit_in', kind: 'belt', flow: 'input', lx: 0, lz: 0, dir: 1, resourceTag: 'electronic_circuit' },
    { id: 'plastic_in', kind: 'belt', flow: 'input', lx: 0, lz: 1, dir: 1, resourceTag: 'plastic_bar' },
    { id: 'red_circuit_out', kind: 'belt', flow: 'output', lx: 0, lz: 7, dir: 3, resourceTag: 'advanced_circuit' },
    { id: 'copper_in', kind: 'belt', flow: 'input', lx: 0, lz: 8, dir: 1, resourceTag: 'copper_plate' },
    { id: 'power_in', kind: 'power', flow: 'bidirectional', lx: 2, lz: 2, dir: 0 },
  ],
  expansionRunway: { lx: 7, lz: 0, width: 10, height: 9, required: false },
};

/**
 * 11x10 Corridor-Head (`lx = 0`) Splitter-Balanced Spine-Native Engine Unit Bay:
 * - Taps Iron Plates from Main Bus `t = 1` and Steel Plates from Main Bus `t = 5` (zero Coal needed!).
 * - Splits Iron Plates evenly 50/50 via a splitter at (1,0..1) into dedicated Pipe (bottom branch) and
 *   Gear (top branch) feeds so neither assembler ever sits behind the other on a serial belt!
 * - Direct-inserts Pipes and Iron Gears into the Engine Unit assembler with all ports flush on `lx = 0`.
 */
export const SPINE_BLUE_ENGINE_UNIT_STAMP: TutorialStampSpec = {
  id: 'science_spine_blue_engine_unit',
  name: 'Spine Engine Unit Bay',
  width: 11,
  height: 10,
  allowMirror: true,
  entries: [
    { machineType: 'belt', toolId: 'transport_belt', lx: 0, lz: 0, dir: 1, label: 'Spine Engine Iron Intake' },
    { machineType: 'splitter', toolId: 'splitter', lx: 1, lz: 0, dir: 1, label: 'Spine Engine Iron 50/50 Splitter' },
    // Top 50% branch -> Engine Gear Assembler
    ...buildStage3BeltRow(2, 7, 0, 1, 'Spine Engine Gear Iron Branch'),
    { machineType: 'belt', toolId: 'transport_belt', lx: 8, lz: 0, dir: 2, label: 'Spine Engine Gear Iron Corner' },
    { machineType: 'belt', toolId: 'transport_belt', lx: 8, lz: 1, dir: 2, label: 'Spine Engine Gear Iron Turn' },
    { machineType: 'belt', toolId: 'transport_belt', lx: 8, lz: 2, dir: 2, label: 'Spine Engine Gear Iron Feed' },
    // Bottom 50% branch -> Engine Pipe Assembler
    { machineType: 'belt', toolId: 'transport_belt', lx: 2, lz: 1, dir: 2, label: 'Spine Engine Pipe Iron Turn' },
    ...buildStage3BeltRow(0, 2, 2, 3, 'Spine Engine Pipe Iron Feed'),
    // Dedicated Steel Plate belt
    ...buildStage3BeltRow(0, 5, 3, 1, 'Spine Engine Steel Plate Belt'),
    {
      machineType: 'assembler',
      toolId: 'assembling_machine_1',
      lx: 0,
      lz: 5,
      dir: 0,
      label: 'Engine Pipe Assembler',
      recipeId: 'pipe',
    },
    {
      machineType: 'assembler',
      toolId: 'assembling_machine_1',
      lx: 4,
      lz: 5,
      dir: 0,
      label: 'Engine Unit Assembler',
      recipeId: 'engine_unit',
      thought: 'Combine Steel Plates, Iron Gears, and Pipes to craft Engine Units for Blue Science.',
    },
    {
      machineType: 'assembler',
      toolId: 'assembling_machine_1',
      lx: 8,
      lz: 5,
      dir: 0,
      label: 'Engine Gear Assembler',
      recipeId: 'iron_gear_wheel',
    },
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 0, lz: 4, dir: 2, label: 'Pipe Iron Inserter' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 2, lz: 4, dir: 0, label: 'Spine Engine Pole NW' },
    { machineType: 'inserter', toolId: 'inserter', lx: 5, lz: 4, dir: 2, label: 'Engine Steel Inserter' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 7, lz: 4, dir: 0, label: 'Spine Engine Pole NE' },
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 8, lz: 4, dir: 2, label: 'Gear Iron Inserter' },
    { machineType: 'inserter', toolId: 'inserter', lx: 3, lz: 5, dir: 1, label: 'Pipe -> Engine Direct Inserter' },
    { machineType: 'inserter', toolId: 'inserter', lx: 7, lz: 5, dir: 3, label: 'Gear -> Engine Direct Inserter' },
    { machineType: 'inserter', toolId: 'inserter', lx: 5, lz: 8, dir: 2, label: 'Engine Output Inserter' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 6, lz: 8, dir: 0, label: 'Spine Engine Pole S' },
    ...buildStage3BeltRow(0, 5, 9, 3, 'Spine Engine Output Belt'),
  ],
  ports: [
    { id: 'iron_in', kind: 'belt', flow: 'input', lx: 0, lz: 0, dir: 1, resourceTag: 'iron_plate' },
    { id: 'steel_in', kind: 'belt', flow: 'input', lx: 0, lz: 3, dir: 1, resourceTag: 'steel_plate' },
    { id: 'engine_out', kind: 'belt', flow: 'output', lx: 0, lz: 9, dir: 3, resourceTag: 'engine_unit' },
    { id: 'power_in', kind: 'power', flow: 'bidirectional', lx: 2, lz: 4, dir: 0 },
  ],
  expansionRunway: { lx: 11, lz: 0, width: 8, height: 10, required: false },
};

// ============================================================================
// Stage 3A: Oil Gathering Pumpjack (triggers Factorio 2.1 `oil_processing`)
// ============================================================================

function computePumpjackPipeStartTile(
  gx: number,
  gz: number,
  dir: CapytorioDirection,
  flipped: boolean = false
): GridCoord | null {
  const boxes = getMachineFluidBoxTemplates(
    'drill',
    'pumpjack',
    gx,
    gz,
    dir,
    undefined,
    undefined,
    true,
    flipped
  );
  const outPort = boxes[0]?.ports[0];
  if (!outPort) return null;
  return {
    gx: outPort.gx + CAPYTORIO_DIR_DX[outPort.outDir],
    gz: outPort.gz + CAPYTORIO_DIR_DZ[outPort.outDir],
  };
}

function findExistingPumpjack(engine: CapytorioFactoryEngine): CapytorioMachine | null {
  for (const m of engine.machines.values()) {
    if (m.type === 'drill' && m.variantItemId === 'pumpjack') {
      return m;
    }
  }
  return null;
}

const CRUDE_OIL_SEARCH_RING_CAPS: readonly number[] = [220, 380, 560, 860, 1280, 1760, 2400];

export interface PlannedPumpjackSite {
  gx: number;
  gz: number;
  dir: CapytorioDirection;
  pipeOutTile: GridCoord;
  poleTile: GridCoord;
}

function hasMainlandDryAccess(startGx: number, startGz: number, minCells: number = 64): boolean {
  // Fast stride-2 BFS over dry non-cliff terrain: a tiny ~20x15 lake island fails immediately
  // (< 64 stride-2 cells = ~256 tiles), while mainland oilfields expand past 64 cells in <0.1 ms.
  const startX = startGx & ~1;
  const startZ = startGz & ~1;
  const visited = new Set<number>();
  const queueX: number[] = [startX];
  const queueZ: number[] = [startZ];
  const encode = (x: number, z: number): number => (x + 131072) * 262144 + (z + 131072);
  visited.add(encode(startX, startZ));

  for (let head = 0; head < queueX.length && visited.size < minCells; head++) {
    const cx = queueX[head];
    const cz = queueZ[head];
    for (let d = 0; d < 4; d++) {
      const nx = cx + CAPYTORIO_DIR_DX[d] * 2;
      const nz = cz + CAPYTORIO_DIR_DZ[d] * 2;
      const key = encode(nx, nz);
      if (visited.has(key)) continue;
      if (isCapytorioWaterTerrain(sampleCapytorioTerrain(nx, nz))) continue;
      if (sampleCapytorioCliffAt(nx, nz) > 0) continue;
      visited.add(key);
      queueX.push(nx);
      queueZ.push(nz);
    }
  }
  return visited.size >= minCells;
}

function tryBuildPumpjackSiteForSpot(
  engine: CapytorioFactoryEngine,
  center: GridCoord,
  reserved: ReadonlySet<string>,
  spot: { gx: number; gz: number },
  requireMainland: boolean = true
): PlannedPumpjackSite | null {
  if (requireMainland && !hasMainlandDryAccess(spot.gx, spot.gz)) {
    return null;
  }
  // Try centered placement first (ox - 1, oz - 1), then remaining 3x3 offsets covering the well
  const offsets: Array<[number, number]> = [
    [-1, -1],
    [-1, 0],
    [0, -1],
    [0, 0],
    [-2, -1],
    [-1, -2],
    [-2, 0],
    [0, -2],
    [-2, -2],
  ];
  for (let oi = 0; oi < offsets.length; oi++) {
    const gx = spot.gx + offsets[oi][0];
    const gz = spot.gz + offsets[oi][1];
    if (!isRectAvailable(engine, reserved, gx, gz, 3, 3)) continue;

    // Prefer dir whose pipe outlet points toward factoryCenter
    const dirOrder: CapytorioDirection[] = ([0, 1, 2, 3] as CapytorioDirection[]).sort((a, b) => {
      const pa = computePumpjackPipeStartTile(gx, gz, a);
      const pb = computePumpjackPipeStartTile(gx, gz, b);
      const da = pa ? manhattan(pa, center) : Infinity;
      const db = pb ? manhattan(pb, center) : Infinity;
      return da - db;
    });

    for (let di = 0; di < dirOrder.length; di++) {
      const dir = dirOrder[di];
      const pipeOut = computePumpjackPipeStartTile(gx, gz, dir);
      if (!pipeOut || !isTileAvailable(engine, reserved, pipeOut.gx, pipeOut.gz)) continue;

      // Find an open small_electric_pole tile adjacent to the 3x3 pumpjack (not blocking pipeOut)
      let poleTile: GridCoord | null = null;
      for (let pz = gz - 1; pz <= gz + 3 && !poleTile; pz++) {
        for (let px = gx - 1; px <= gx + 3; px++) {
          if (px >= gx && px < gx + 3 && pz >= gz && pz < gz + 3) continue;
          if (px === pipeOut.gx && pz === pipeOut.gz) continue;
          if (!isTileAvailable(engine, reserved, px, pz)) continue;
          poleTile = { gx: px, gz: pz };
          break;
        }
      }
      if (!poleTile) continue;

      return { gx, gz, dir, pipeOutTile: pipeOut, poleTile };
    }
  }
  return null;
}

function findPumpjackSitesInRing(
  engine: CapytorioFactoryEngine,
  center: GridCoord,
  reserved: ReadonlySet<string>,
  minRadius: number,
  maxRadius: number,
  existingSites: readonly PlannedPumpjackSite[],
  maxNewSites: number,
  maxRawSpots: number = 3
): PlannedPumpjackSite[] {
  const spots = findNearestCapytorioResourceTiles(
    'crude_oil',
    center.gx,
    center.gz,
    maxRadius,
    maxRawSpots,
    minRadius,
    (gx, gz) => hasMainlandDryAccess(gx, gz)
  );
  const added: PlannedPumpjackSite[] = [];
  for (let i = 0; i < spots.length; i++) {
    const site = tryBuildPumpjackSiteForSpot(engine, center, reserved, spots[i], false);
    if (!site) continue;
    const tooClose =
      existingSites.some(
        (existing) => Math.abs(existing.gx - site.gx) + Math.abs(existing.gz - site.gz) < 48
      ) ||
      added.some(
        (existing) => Math.abs(existing.gx - site.gx) + Math.abs(existing.gz - site.gz) < 48
      );
    if (tooClose) continue;
    added.push(site);
    if (added.length >= maxNewSites) break;
  }
  return added;
}

/**
 * Progressively scans expanding rings around `center` for open mainland Crude Oil pumpjack sites.
 * Stops as soon as an inner ring yields at least one valid mainland oilfield (or `maxSites` are found),
 * avoiding thousands of unnecessary far-ring chunk generations on near/default seeds.
 */
function findPumpjackPlacementCandidates(
  engine: CapytorioFactoryEngine,
  center: GridCoord,
  reserved: ReadonlySet<string>,
  maxRadius: number = 2400,
  maxSites: number = 4
): PlannedPumpjackSite[] {
  const sites: PlannedPumpjackSite[] = [];
  let prevMaxR = 0;
  for (let ri = 0; ri < CRUDE_OIL_SEARCH_RING_CAPS.length; ri++) {
    const ringMax = Math.min(maxRadius, CRUDE_OIL_SEARCH_RING_CAPS[ri]);
    if (ringMax <= prevMaxR) break;
    const rawLimit = maxSites === 1 ? 2 : 6;
    const added = findPumpjackSitesInRing(
      engine,
      center,
      reserved,
      prevMaxR,
      ringMax,
      sites,
      maxSites - sites.length,
      rawLimit
    );
    for (let i = 0; i < added.length; i++) sites.push(added[i]);
    if (sites.length > 0) return sites;
    prevMaxR = ringMax;
    if (ringMax >= maxRadius) break;
  }
  return sites;
}

export function findBestPumpjackPlacement(
  engine: CapytorioFactoryEngine,
  center: GridCoord,
  reserved: ReadonlySet<string>,
  maxRadius: number = 2400
): PlannedPumpjackSite | null {
  const sites = findPumpjackPlacementCandidates(engine, center, reserved, maxRadius, 1);
  return sites.length > 0 ? sites[0] : null;
}

/**
 * Plans Stage 3A: locates the nearest Crude Oil well, places & powers a `pumpjack` (`3x3`),
 * and verifies that extracting Crude Oil triggers Factorio 2.1's `oil_processing` technology!
 */
export function planOilGatheringPumpjackForEngine(
  engine: CapytorioFactoryEngine,
  labAnchorsOverride: GridCoord[] | null = null
): ScienceTutorialPlanResult {
  const readiness = inspectScienceFactoryReadiness(engine);
  const zoneMap: FactoryZoneMap = detectLiveFactoryZones(engine);
  const reserved = new Set<string>(zoneMap.hardReservedRunways);
  const powerNodes = collectExistingPowerNodes(engine);
  const poleBudget = createTutorialPoleBudget(engine);

  const labAnchors: GridCoord[] = labAnchorsOverride ? [...labAnchorsOverride] : [];
  if (labAnchors.length === 0) {
    for (const m of engine.machines.values()) {
      if (m.type === 'lab') labAnchors.push({ gx: m.gx, gz: m.gz });
    }
  }

  const actions: ScienceTutorialAction[] = [];
  let pumpjackTile: GridCoord;

  const existingPj = findExistingPumpjack(engine);
  if (existingPj) {
    pumpjackTile = { gx: existingPj.gx, gz: existingPj.gz };
    actions.push({
      kind: 'adopt_existing',
      label: 'Adopt existing Crude Oil Pumpjack',
      targetTile: pumpjackTile,
      thought:
        'An existing Pumpjack is already positioned on Crude Oil — linking power ensures Oil Processing unlocks automatically.',
    });
    // Ensure powered
    const link = planPowerLink(
      engine,
      powerNodes,
      { gx: existingPj.gx + 1, gz: existingPj.gz + 1 },
      reserved,
      'Pumpjack Power Relay',
      poleBudget
    );
    actions.push(...link);
  } else {
    const smallReach = CAPYTORIO_ELECTRIC_POLE_SPECS.small_electric_pole.maxWireDistance;
    let site: PlannedPumpjackSite | null = null;
    const seenSites: PlannedPumpjackSite[] = [];
    let prevMaxR = 0;
    for (let ri = 0; ri < CRUDE_OIL_SEARCH_RING_CAPS.length && !site; ri++) {
      const ringMax = CRUDE_OIL_SEARCH_RING_CAPS[ri];
      const ringSites = findPumpjackSitesInRing(
        engine,
        readiness.factoryCenter,
        reserved,
        prevMaxR,
        ringMax,
        seenSites,
        3,
        6
      );
      for (let ci = 0; ci < ringSites.length; ci++) {
        const cand = ringSites[ci];
        seenSites.push(cand);
        const testRes = new Set(reserved);
        reserveRect(testRes, cand.gx, cand.gz, 3, 3);
        reservePoleFootprint(testRes, cand.poleTile.gx, cand.poleTile.gz, 'small_electric_pole');
        const reachable = planMultiTierPoleBridge(
          engine,
          powerNodes,
          cand.poleTile.gx,
          cand.poleTile.gz,
          smallReach,
          testRes,
          { ...poleBudget },
          false
        );
        if (reachable !== null) {
          site = cand;
          break;
        }
      }
      prevMaxR = ringMax;
    }
    if (!site && seenSites.length > 0) {
      site = seenSites[0];
    }
    if (!site) {
      return {
        ok: false,
        plan: null,
        blockedReason:
          'Could not find an accessible Crude Oil spot within 2,400 tiles of the factory on this map.',
      };
    }
    pumpjackTile = { gx: site.gx, gz: site.gz };
    reserveRect(reserved, site.gx, site.gz, 3, 3);
    reserved.add(tileKey(site.pipeOutTile.gx, site.pipeOutTile.gz));
    reservePoleFootprint(reserved, site.poleTile.gx, site.poleTile.gz, 'small_electric_pole');

    const powerBridge = planPowerLink(
      engine,
      powerNodes,
      site.poleTile,
      reserved,
      'Oilfield Power Pole',
      poleBudget
    );
    powerNodes.push(createPlannedPowerNode(site.poleTile.gx, site.poleTile.gz, 'small_electric_pole'));

    actions.push(
      {
        kind: 'place_machine',
        label: 'Place Crude Oil Pumpjack',
        machineType: 'drill',
        toolId: 'pumpjack',
        gx: site.gx,
        gz: site.gz,
        dir: site.dir,
        thought:
          'In Factorio 2.1, pumping your first barrel of Crude Oil automatically triggers the Oil Processing technology!',
      },
      {
        kind: 'place_machine',
        label: 'Place Pumpjack Electric Pole',
        machineType: 'chest',
        toolId: 'small_electric_pole',
        gx: site.poleTile.gx,
        gz: site.poleTile.gz,
        dir: 0,
      },
      ...powerBridge
    );
  }

  actions.push({
    kind: 'verify_oil_trigger',
    label: 'Pump Crude Oil to unlock Oil Processing',
    pumpjackTile,
    thought:
      'Powering the Pumpjack extracts Crude Oil and automatically unlocks Oil Processing (Refinery & Chemical Plants).',
  });

  const labPorts = detectLabArrayPortsFromEngine(engine, labAnchors);

  return {
    ok: true,
    plan: {
      stage: 'oil_gathering_pumpjack',
      phases: [
        {
          id: 'science_oil_pumpjack',
          title: 'Tap Crude Oil & Trigger Oil Processing',
          summary:
            'Locate the nearest Crude Oil well, place and power a Pumpjack, and trigger the Oil Processing technology automatically.',
          actions,
        },
      ],
      labAnchors,
      labStampBounds: null,
      labMilitaryPort: labPorts.militaryPort,
      labBluePort: labPorts.bluePort,
      powerNodes,
      targetRatesPerMin: computeScienceTargetRates(),
    },
    blockedReason: null,
  };
}

// ============================================================================
// Stage 3B: Oil Refinery, Sulfur/Plastic, Red Circuits, Engines & Blue Science
// ============================================================================

function buildPipeDragAction(
  engine: CapytorioFactoryEngine,
  start: GridCoord,
  goal: GridCoord,
  reserved: Set<string>,
  label: string,
  thought: string,
  softAvoidRunways?: ReadonlySet<string>,
  expectedFluidId?: CapytorioFluidId | null
): PlannedPipeDrag | null {
  const dist = manhattan(start, goal);
  const preferUnderground = true;
  const maxSteps = dist > 180 ? 140000 : dist > 100 ? 96000 : dist > 50 ? 56000 : 24000;
  const blocked = new Set(reserved);
  blocked.delete(tileKey(start.gx, start.gz));
  blocked.delete(tileKey(goal.gx, goal.gz));

  const routed = routePipeWithUndergrounds(
    engine,
    start,
    goal,
    blocked,
    maxSteps,
    CAPYTORIO_UNDERGROUND_PIPE_MAX_SPAN,
    softAvoidRunways,
    14,
    preferUnderground,
    expectedFluidId
  );
  if (!routed) return null;

  for (let i = 0; i < routed.path.length; i++) {
    reserved.add(tileKey(routed.path[i].gx, routed.path[i].gz));
  }
  for (let i = 0; i < routed.tunnels.length; i++) {
    const t = routed.tunnels[i];
    reserved.add(tileKey(t.entry.gx, t.entry.gz));
    reserved.add(tileKey(t.exit.gx, t.exit.gz));
  }
  reservePipeTunnelSpans(reserved, routed.tunnels);

  return {
    kind: 'drag_pipe_line',
    label,
    path: routed.path,
    tunnels: routed.tunnels,
    thought,
  };
}

const MAX_SAFE_SINGLE_SEGMENT_PIPE_AXIS = 220;

function computeInlinePumpPorts(
  gx: number,
  gz: number,
  dir: CapytorioDirection
): { width: number; height: number; inPipe: GridCoord; outPipe: GridCoord } {
  if (dir === 0) {
    return { width: 1, height: 2, inPipe: { gx, gz: gz + 2 }, outPipe: { gx, gz: gz - 1 } };
  }
  if (dir === 1) {
    return { width: 2, height: 1, inPipe: { gx: gx - 1, gz }, outPipe: { gx: gx + 2, gz } };
  }
  if (dir === 2) {
    return { width: 1, height: 2, inPipe: { gx, gz: gz - 1 }, outPipe: { gx, gz: gz + 2 } };
  }
  return { width: 2, height: 1, inPipe: { gx: gx + 2, gz }, outPipe: { gx: gx - 1, gz } };
}

/**
 * Routes a compacted underground pipeline from `start` to `goal` of arbitrary distance:
 * - Within `<= 245` tiles per axis: emits a single compact underground pipe drag.
 * - Beyond `245` tiles per axis: automatically inserts powered `1x2` inline booster `pump`
 *   relays every `<= 220` tiles so every fluid segment stays strictly within the `320x320`
 *   extent cap (`overExtent === false`) while keeping the Oil Refinery factory-adjacent!
 */
export function buildPumpedPipeActions(
  engine: CapytorioFactoryEngine,
  start: GridCoord,
  goal: GridCoord,
  reserved: Set<string>,
  powerNodes: PlannedPowerNode[],
  poleBudget: TutorialPoleBudget | undefined,
  label: string,
  thought: string,
  softAvoidRunways?: ReadonlySet<string>,
  expectedFluidId?: CapytorioFluidId | null
): ScienceTutorialAction[] | null {
  const totalDx = goal.gx - start.gx;
  const totalDz = goal.gz - start.gz;
  const maxAxis = Math.max(Math.abs(totalDx), Math.abs(totalDz));

  if (maxAxis <= 245) {
    const single = buildPipeDragAction(
      engine,
      start,
      goal,
      reserved,
      label,
      thought,
      softAvoidRunways,
      expectedFluidId
    );
    return single ? [single] : null;
  }

  const segCount = Math.max(2, Math.ceil(maxAxis / MAX_SAFE_SINGLE_SEGMENT_PIPE_AXIS));
  const tryRes = new Set<string>(reserved);
  const tryPow = [...powerNodes];
  const tryBudget = poleBudget ? { ...poleBudget } : undefined;
  const actions: ScienceTutorialAction[] = [];
  let curStart: GridCoord = start;

  for (let segIdx = 1; segIdx < segCount; segIdx++) {
    const t = segIdx / segCount;
    const idealX = Math.round(start.gx + totalDx * t);
    const idealZ = Math.round(start.gz + totalDz * t);
    const remDx = goal.gx - curStart.gx;
    const remDz = goal.gz - curStart.gz;
    const primaryDir: CapytorioDirection =
      Math.abs(remDz) >= Math.abs(remDx) ? (remDz >= 0 ? 2 : 0) : remDx >= 0 ? 1 : 3;
    const secondaryDir: CapytorioDirection =
      Math.abs(remDz) >= Math.abs(remDx) ? (remDx >= 0 ? 1 : 3) : remDz >= 0 ? 2 : 0;
    const candidateDirs: CapytorioDirection[] = [primaryDir, secondaryDir];

    let relayPlaced = false;
    for (let r = 0; r <= 30 && !relayPlaced; r += 2) {
      for (let dz = -r; dz <= r && !relayPlaced; dz += 2) {
        for (let dx = -r; dx <= r && !relayPlaced; dx += 2) {
          if (r > 0 && Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
          const px = idealX + dx;
          const pz = idealZ + dz;
          for (let di = 0; di < candidateDirs.length && !relayPlaced; di++) {
            const pDir = candidateDirs[di];
            const geom = computeInlinePumpPorts(px, pz, pDir);

            // Enforce safe segment extent from `curStart` -> pump inlet
            if (
              Math.abs(geom.inPipe.gx - curStart.gx) > 265 ||
              Math.abs(geom.inPipe.gz - curStart.gz) > 265
            ) {
              continue;
            }

            // Ensure dry, non-ore, unreserved pump footprint & both inlet/outlet pipe tiles
            if (!isRectAvailable(engine, tryRes, px, pz, geom.width, geom.height)) continue;
            let onOre = false;
            for (let oy = 0; oy < geom.height && !onOre; oy++) {
              for (let ox = 0; ox < geom.width && !onOre; ox++) {
                if (isSolidOreTile(px + ox, pz + oy)) onOre = true;
              }
            }
            if (onOre) continue;
            if (
              isSolidOreTile(geom.inPipe.gx, geom.inPipe.gz) ||
              isSolidOreTile(geom.outPipe.gx, geom.outPipe.gz) ||
              !isTileAvailable(engine, tryRes, geom.inPipe.gx, geom.inPipe.gz) ||
              !isTileAvailable(engine, tryRes, geom.outPipe.gx, geom.outPipe.gz)
            ) {
              continue;
            }

            const segRes = new Set<string>(tryRes);
            reserveRect(segRes, px, pz, geom.width, geom.height);
            segRes.add(tileKey(geom.outPipe.gx, geom.outPipe.gz));

            // Find an open pole tile beside the pump if not already covered by existing power grid
            let alreadyPowered = false;
            for (let oy = 0; oy < geom.height && !alreadyPowered; oy++) {
              for (let ox = 0; ox < geom.width && !alreadyPowered; ox++) {
                if (isTilePoweredByNodes(tryPow, px + ox, pz + oy)) alreadyPowered = true;
              }
            }
            let poleSpot: GridCoord | null = null;
            if (!alreadyPowered) {
              const poleCands: GridCoord[] = [
                { gx: px - 1, gz: pz },
                { gx: px + geom.width, gz: pz },
                { gx: px, gz: pz - 1 },
                { gx: px, gz: pz + geom.height },
                { gx: px - 1, gz: pz + geom.height - 1 },
                { gx: px + geom.width, gz: pz + geom.height - 1 },
              ];
              for (let pi = 0; pi < poleCands.length; pi++) {
                const pc = poleCands[pi];
                if (
                  (pc.gx === geom.inPipe.gx && pc.gz === geom.inPipe.gz) ||
                  (pc.gx === geom.outPipe.gx && pc.gz === geom.outPipe.gz)
                ) {
                  continue;
                }
                if (!isSolidOreTile(pc.gx, pc.gz) && isTileAvailable(engine, segRes, pc.gx, pc.gz)) {
                  poleSpot = pc;
                  break;
                }
              }
              if (!poleSpot) continue;
              segRes.add(tileKey(poleSpot.gx, poleSpot.gz));
            }

            const segDrag = buildPipeDragAction(
              engine,
              curStart,
              geom.inPipe,
              segRes,
              `${label} (Segment ${segIdx}/${segCount})`,
              thought,
              softAvoidRunways,
              expectedFluidId
            );
            if (!segDrag) continue;

            const segPow = [...tryPow];
            const segBudget = tryBudget ? { ...tryBudget } : undefined;
            const pumpPowActions: ScienceTutorialAction[] = [];
            if (poleSpot) {
              const link = planPowerLink(
                engine,
                segPow,
                poleSpot,
                segRes,
                'Crude Oil Booster Pump Pole',
                segBudget
              );
              segPow.push(createPlannedPowerNode(poleSpot.gx, poleSpot.gz, 'small_electric_pole'));
              pumpPowActions.push(
                {
                  kind: 'place_machine',
                  label: 'Place Booster Pump Pole',
                  machineType: 'chest',
                  toolId: 'small_electric_pole',
                  gx: poleSpot.gx,
                  gz: poleSpot.gz,
                  dir: 0,
                },
                ...link
              );
            }

            // Commit this relay segment
            tryRes.clear();
            for (const k of segRes) tryRes.add(k);
            tryPow.length = 0;
            for (let i = 0; i < segPow.length; i++) tryPow.push(segPow[i]);
            if (tryBudget && segBudget) Object.assign(tryBudget, segBudget);

            actions.push(
              segDrag,
              {
                kind: 'place_machine',
                label: `Place Inline Booster Pump ${segIdx}`,
                machineType: 'chest',
                toolId: 'pump',
                gx: px,
                gz: pz,
                dir: pDir,
                thought:
                  'Boosting pipeline pressure so Crude Oil flows smoothly all the way to the factory-adjacent Oil Refinery.',
              },
              ...pumpPowActions
            );
            curStart = geom.outPipe;
            relayPlaced = true;
          }
        }
      }
    }
    if (!relayPlaced) return null;
  }

  // Final segment: last booster pump outlet -> refinery crude_oil_in approach
  if (Math.abs(goal.gx - curStart.gx) > 275 || Math.abs(goal.gz - curStart.gz) > 275) {
    return null;
  }
  const finalDrag = buildPipeDragAction(
    engine,
    curStart,
    goal,
    tryRes,
    `${label} (Segment ${segCount}/${segCount})`,
    thought,
    softAvoidRunways,
    expectedFluidId
  );
  if (!finalDrag) return null;
  actions.push(finalDrag);

  reserved.clear();
  for (const k of tryRes) reserved.add(k);
  powerNodes.length = 0;
  for (let i = 0; i < tryPow.length; i++) powerNodes.push(tryPow[i]);
  if (poleBudget && tryBudget) Object.assign(poleBudget, tryBudget);
  return actions;
}

function getPipePortApproachTile(port: ResolvedStampPort): GridCoord {
  // For pipe input port with dir pointing INTO the machine/stamp, the approach tile is `port - dir`
  return {
    gx: port.gx - CAPYTORIO_DIR_DX[port.dir],
    gz: port.gz - CAPYTORIO_DIR_DZ[port.dir],
  };
}

/**
 * Plans Stage 3B (invoked once `chemical_science_pack` and its oil/plastic/sulfur/circuit prereqs unlock):
 * - Builds `BLUE_OIL_REFINERY_CHEM_STAMP` piped to Pumpjack Crude Oil + Water shoreline/network & belted Coal
 * - Builds `BLUE_RED_CIRCUIT_STAMP` (Copper + Iron + Plastic -> Advanced Circuits)
 * - Builds `BLUE_ENGINE_UNIT_STAMP` (Iron + Coal + Gears -> Steel + Pipe -> Engine Units)
 * - Builds `BLUE_SCIENCE_PACK_STAMP` (Engine Units + Red Circuits + Sulfur -> Chemical Science -> Labs `blue_in`)
 * - All distinct modules spaced >= 12 tiles apart with runways preserved!
 */
function tryPlanSpineChemicalScienceWingForEngine(
  engine: CapytorioFactoryEngine,
  labBluePort: ResolvedStampPort,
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

  const supply = libCtx.supply;
  // Require a dedicated surplus Steel source (Main Bus lane, belted Steel stream, or >= 2 Steel
  // furnaces) — never steal from a single direct-insert Military Piercing Rounds furnace!
  const hasSteelSupply =
    liveSpine.activeBusLanes.has('steel_plate') ||
    (supply.items.get('steel_plate')?.busProducerMachineCount ?? 0) >= 2 ||
    (supply.items.get('steel_plate')?.beltTapTiles.length ?? 0) > 0;
  const hasCircuitSupply =
    liveSpine.activeBusLanes.has('electronic_circuit') ||
    (supply.items.get('electronic_circuit')?.busProducerMachineCount ?? 0) > 0 ||
    (supply.items.get('electronic_circuit')?.beltTapTiles.length ?? 0) > 0;
  if (!hasSteelSupply || !hasCircuitSupply) {
    return null;
  }

  const readiness = inspectScienceFactoryReadiness(engine);
  const zoneMap = supply.zoneMap;
  const reserved = new Set<string>(libCtx.reservedTiles);
  const powerNodes = collectExistingPowerNodes(engine);
  const poleBudget = createTutorialPoleBudget(engine);
  const tappedSources = new Set<string>();
  const usedBusSplitterKeys = new Set<string>();

  const existingPj = findExistingPumpjack(engine);
  let existingCrudePipeStart: GridCoord | null = null;
  if (existingPj) {
    existingCrudePipeStart = computePumpjackPipeStartTile(
      existingPj.gx,
      existingPj.gz,
      existingPj.dir,
      Boolean(existingPj.flipped)
    );
    if (!existingCrudePipeStart) return null;
  }

  const bluePackBay = buildSynthesizedBayFromStamp(
    'spine_blue_pack',
    'Chemical (Blue) Science Wing',
    BLUE_SCIENCE_PACK_STAMP,
    ['chemical_science_pack'],
    ['chemical_science_pack']
  );
  const redCircuitBay = buildSynthesizedBayFromStamp(
    'spine_blue_red_circuit',
    'Spine Advanced (Red) Circuit Bay',
    SPINE_BLUE_RED_CIRCUIT_STAMP,
    ['copper_cable', 'advanced_circuit'],
    ['advanced_circuit']
  );
  const engineBay = buildSynthesizedBayFromStamp(
    'spine_blue_engine_unit',
    'Spine Engine Unit Bay',
    SPINE_BLUE_ENGINE_UNIT_STAMP,
    ['pipe', 'iron_gear_wheel', 'engine_unit'],
    ['engine_unit']
  );

  const spinePlan = planDualSidedSpineLayout(
    engine,
    [bluePackBay, redCircuitBay, engineBay],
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

  const bluePlaced = spinePlan.bays.find((b) => b.bay.id === 'spine_blue_pack') ?? null;
  const redPlaced = spinePlan.bays.find((b) => b.bay.id === 'spine_blue_red_circuit') ?? null;
  const engPlaced = spinePlan.bays.find((b) => b.bay.id === 'spine_blue_engine_unit') ?? null;
  if (!bluePlaced || !redPlaced || !engPlaced) {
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

  let maxBayS = Math.max(rootSegment.nextSA, rootSegment.nextSB, 20);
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

  // Extend existing Main Bus trunks (t=1 Iron, t=2 Copper, t=5 Steel) and initialize/extend t=6 Circuits!
  // Pre-reserve non-live Steel/Circuit trunk + head aprons so an earlier feeder never walks across a sibling head tile.
  const mainBusActions: ScienceTutorialAction[] = [];
  const activeBusRanges = new Map<CapytorioItemId, { minS: number; maxS: number }>();
  const stage3BaseFromS = Math.max(0, Math.min(redPlaced.startS, engPlaced.startS) - 2);
  const stage3PreReservedByItem = new Map<CapytorioItemId, string[]>();
  if (rootSegment.corridorWidth >= 12) {
    for (const itemId of ['steel_plate', 'electronic_circuit'] as const) {
      if (liveSpine.activeBusLanes.has(itemId)) continue;
      const laneT = getMainBusLaneTForItem(rootSegment, itemId);
      if (laneT === null) continue;
      const added: string[] = [];
      for (let s = Math.max(-1, stage3BaseFromS - 1); s <= busMaxS; s++) {
        const w = spineLocalToWorld(rootSegment, s, laneT);
        const k = tileKey(w.gx, w.gz);
        if (!reserved.has(k)) {
          reserved.add(k);
          added.push(k);
        }
      }
      stage3PreReservedByItem.set(itemId, added);
    }
  }
  const releaseStage3PreReserved = (itemId: CapytorioItemId): void => {
    const keys = stage3PreReservedByItem.get(itemId);
    if (!keys) return;
    for (let i = 0; i < keys.length; i++) reserved.delete(keys[i]);
    stage3PreReservedByItem.delete(itemId);
  };

  for (const itemId of ['iron_plate', 'copper_plate', 'steel_plate', 'electronic_circuit'] as const) {
    releaseStage3PreReserved(itemId);
    const live = liveSpine.activeBusLanes.get(itemId);
    if (live) {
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
    } else if (itemId === 'electronic_circuit' || itemId === 'steel_plate') {
      // Feed-once initialization of Main Bus t=6 (Electronic Circuits) or t=5 (Steel) from live producer belts
      const baseFromS = stage3BaseFromS;
      for (const sOff of [0, 1, -1, 2, -2, 3, -3]) {
        const busFromS = Math.max(0, baseFromS + sOff);
        if (busMaxS - busFromS < 5) continue;
        const tryRes = new Set<string>(reserved);
        const tryPow = [...powerNodes];
        const tryBudget = { ...poleBudget };
        const tryTapped = new Set<string>(tappedSources);
        const trunk = planCorridorMainBusTrunk(
          engine,
          rootSegment,
          itemId,
          busFromS,
          busMaxS,
          tryRes,
          virtualDryTiles.size > 0 ? virtualDryTiles : undefined
        );
        if (!trunk.ok) continue;
        const headPort: ResolvedStampPort = {
          id: `main_bus_head_${itemId}`,
          kind: 'belt',
          flow: 'input',
          gx: trunk.headEntryTile.gx,
          gz: trunk.headEntryTile.gz,
          dir: trunk.headEntryDir,
          resourceTag: itemId,
        };
        const guardRes = new Set<string>(tryRes);
        for (const fk of fluidChaseBlocked) guardRes.add(fk);
        const feed = buildTapAndBeltActions(
          engine,
          itemId,
          itemId === 'electronic_circuit' ? 'Electronic circuit' : 'Steel plate',
          headPort,
          guardRes,
          tryPow,
          tryTapped,
          corridorAvoidTiles,
          tryBudget,
          false
        );
        if (feed.ok) {
          reserved.clear();
          for (const k of guardRes) {
            if (!fluidChaseBlocked.has(k)) reserved.add(k);
          }
          powerNodes.length = 0;
          for (let i = 0; i < tryPow.length; i++) powerNodes.push(tryPow[i]);
          Object.assign(poleBudget, tryBudget);
          tappedSources.clear();
          for (const tk of tryTapped) tappedSources.add(tk);
          for (const tk of trunk.tunnelTileKeys ?? []) usedBusSplitterKeys.add(`tunnel:${tk}`);
          mainBusActions.push(...feed.actions, ...trunk.drags);
          activeBusRanges.set(itemId, { minS: busFromS, maxS: busMaxS });
          break;
        }
      }
    }
  }

  const tapMainBusOrLive = (
    itemId: 'iron_plate' | 'copper_plate' | 'steel_plate' | 'electronic_circuit',
    displayName: string,
    destPort: ResolvedStampPort,
    label: string
  ): { ok: boolean; actions: ScienceTutorialAction[] } => {
    const range = activeBusRanges.get(itemId);
    if (range) {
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
    const fallback = buildTapAndBeltActions(
      engine,
      itemId,
      displayName,
      destPort,
      guardRes,
      powerNodes,
      tappedSources,
      corridorAvoidTiles,
      poleBudget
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
    const stream = makeStream(`blue_${label}`, itemId, prod, outPortId, destPort, destSide);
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

  // Guard every Blue bay belt port's entry/exit funnel so earlier Main Bus taps and return belts
  // never wall off an adjacent port (e.g. circuit_in at lz=0 + return tracks t=13..14 entombing plastic_in at lz=1).
  const portCorridors = new Map<string, GridCoord[]>();
  const guardPort = (tag: string, port: ResolvedStampPort, depth: number = 2): ResolvedStampPort => {
    portCorridors.set(tag, reservePortCorridor(reserved, port, depth));
    return port;
  };
  const releaseGuardedPort = (tag: string, targetReserved: Set<string> = reserved): void => {
    const corr = portCorridors.get(tag);
    if (corr) {
      releasePortCorridor(targetReserved, corr);
      if (targetReserved === reserved) {
        portCorridors.delete(tag);
      }
    }
  };

  const engIronPort = guardPort('eng_iron', getPort(engPlaced.instance, 'iron_in'));
  const engSteelPort = guardPort('eng_steel', getPort(engPlaced.instance, 'steel_in'));
  const engOutPort = guardPort('eng_out', getPort(engPlaced.instance, 'engine_out'));
  const redCircuitPort = guardPort('red_circuit', getPort(redPlaced.instance, 'circuit_in'));
  const redPlasticPort = guardPort('red_plastic', getPort(redPlaced.instance, 'plastic_in'), 4);
  const redCopperPort = guardPort('red_copper', getPort(redPlaced.instance, 'copper_in'));
  const redOutPort = guardPort('red_out', getPort(redPlaced.instance, 'red_circuit_out'));
  const blueOutPort = guardPort('blue_out', getPort(bluePlaced.instance, 'blue_out'));
  const blueEnginePort = guardPort('blue_engine', getPort(bluePlaced.instance, 'engine_in'));
  const blueRedCircuitPort = guardPort('blue_red', getPort(bluePlaced.instance, 'red_circuit_in'));
  const blueSulfurPort = guardPort('blue_sulfur', getPort(bluePlaced.instance, 'sulfur_in'), 3);
  void engOutPort;
  void redOutPort;

  // 1) Tap Main Bus lanes (t=1 Iron, t=2 Copper, t=5 Steel, t=6 Green Circuits) FIRST while t=13..14
  //    are open so t=8 -> t=13 Fluid Chase underground hops never collide with longitudinal return belts!
  releaseGuardedPort('eng_iron');
  const engIronTap = tapMainBusOrLive(
    'iron_plate',
    'Iron plate',
    engIronPort,
    'Main Bus Iron -> Spine Engine Unit Bay'
  );
  if (!engIronTap.ok) return null;

  releaseGuardedPort('eng_steel');
  const engSteelTap = tapMainBusOrLive(
    'steel_plate',
    'Steel plate',
    engSteelPort,
    'Steel Plates -> Engine Units'
  );
  if (!engSteelTap.ok) return null;

  releaseGuardedPort('red_circuit');
  const redCircuitTap = tapMainBusOrLive(
    'electronic_circuit',
    'Electronic circuit',
    redCircuitPort,
    'Electronic Circuits -> Advanced Circuits'
  );
  if (!redCircuitTap.ok) return null;

  releaseGuardedPort('red_copper');
  const redCopperTap = tapMainBusOrLive(
    'copper_plate',
    'Copper plate',
    redCopperPort,
    'Copper Plates -> Advanced Circuits'
  );
  if (!redCopperTap.ok) return null;

  // 2) Route Blue Science output -> Labs & bay-to-bay intermediates along tracks t=14, 13
  releaseGuardedPort('blue_out');
  const labBlueTargets: ResolvedStampPort[] = [labBluePort];
  for (let step = 1; step <= 9; step++) {
    const nx = labBluePort.gx + CAPYTORIO_DIR_DX[labBluePort.dir] * step;
    const nz = labBluePort.gz + CAPYTORIO_DIR_DZ[labBluePort.dir] * step;
    const m = engine.getMachineAt(nx, nz);
    if (m && m.type === 'belt') {
      labBlueTargets.push({ ...labBluePort, gx: nx, gz: nz, dir: m.dir });
    }
  }
  let blueToLabsActions: ScienceTutorialAction[] | null = null;
  const blueReturnStream = makeStream(
    'stream_blue_to_labs',
    'chemical_science_pack',
    bluePlaced,
    'blue_out',
    labBluePort,
    'A'
  );
  if (blueReturnStream && rootSegment.corridorWidth >= 14) {
    const res = routeSlimCorridorStreams(engine, rootSegment, [blueReturnStream], [], reserved, {
      allowedTracks: [...spineLayout.scienceReturnTracks].reverse(),
      fluidChaseBlocked,
      virtualDryTiles: virtualDryTiles.size > 0 ? virtualDryTiles : undefined,
    });
    const drags = res.dragsByStreamId.get(blueReturnStream.id);
    if (res.overflowStreams.length === 0 && drags && drags.length > 0) {
      blueToLabsActions = drags;
    }
  }
  if (!blueToLabsActions) {
    const blueStart: GridCoord = {
      gx: blueOutPort.gx + CAPYTORIO_DIR_DX[blueOutPort.dir],
      gz: blueOutPort.gz + CAPYTORIO_DIR_DZ[blueOutPort.dir],
    };
    for (let ti = 0; ti < labBlueTargets.length && !blueToLabsActions; ti++) {
      const targetPort = labBlueTargets[ti];
      if (blueStart.gx === targetPort.gx && blueStart.gz === targetPort.gz) {
        blueToLabsActions = [];
        break;
      }
      const guardRes = new Set<string>(reserved);
      for (const fk of fluidChaseBlocked) guardRes.add(fk);
      const belt = buildBeltDragAction(
        engine,
        blueStart,
        { gx: targetPort.gx, gz: targetPort.gz },
        targetPort.dir,
        guardRes,
        'Belt Chemical (Blue) Science to Labs',
        'Deliver Chemical (Blue) Science packs directly into your Research Labs.',
        true,
        corridorAvoidTiles,
        true,
        rootSegment.spineDir
      );
      if (belt) {
        for (const k of guardRes) {
          if (!fluidChaseBlocked.has(k)) reserved.add(k);
        }
        blueToLabsActions = [belt];
      }
    }
  }
  if (!blueToLabsActions) return null;

  releaseGuardedPort('red_out');
  releaseGuardedPort('blue_red');
  const redToBlue = routeBayToBay(
    redPlaced,
    'red_circuit_out',
    blueRedCircuitPort,
    bluePlaced.side,
    'advanced_circuit',
    'Advanced Circuits -> Blue Science',
    'Deliver Advanced Circuits into the Blue Science assemblers.'
  );
  if (!redToBlue) return null;

  releaseGuardedPort('eng_out');
  releaseGuardedPort('blue_engine');
  const engToBlue = routeBayToBay(
    engPlaced,
    'engine_out',
    blueEnginePort,
    bluePlaced.side,
    'engine_unit',
    'Engine Units -> Blue Science',
    'Deliver Engine Units into the Blue Science assemblers.'
  );
  if (!engToBlue) return null;

  // Keep blue_sulfur and red_plastic funnels guarded until each umbilical routes inside the Oil satellite loop.

  // 3) Place Expandable Off-Spine Oil + Sulfur + Plastic Satellite near Pumpjack & Water Shoreline,
  //    with local off-bus Coal and ONE tidy parallel Sulfur + Plastic umbilical back to the spine!
  type PumpjackCandidateEntry =
    | { kind: 'existing'; pipeStart: GridCoord; center: GridCoord }
    | { kind: 'planned'; site: PlannedPumpjackSite; pipeStart: GridCoord; center: GridCoord };

  const pumpjackRingBatches: Array<() => PumpjackCandidateEntry[]> = [];
  const seenPlannedSites: PlannedPumpjackSite[] = [];
  if (existingPj && existingCrudePipeStart) {
    pumpjackRingBatches.push(() => [
      {
        kind: 'existing',
        pipeStart: existingCrudePipeStart!,
        center: { gx: existingPj.gx + 1, gz: existingPj.gz + 1 },
      },
    ]);
  } else {
    let prevR = 0;
    for (let ri = 0; ri < CRUDE_OIL_SEARCH_RING_CAPS.length; ri++) {
      const ringMin = prevR;
      const ringMax = CRUDE_OIL_SEARCH_RING_CAPS[ri];
      const rawLimit = ri <= 1 ? 6 : 16;
      pumpjackRingBatches.push(() => {
        const added = findPumpjackSitesInRing(
          engine,
          readiness.factoryCenter,
          reserved,
          ringMin,
          ringMax,
          seenPlannedSites,
          2,
          rawLimit
        );
        const batch: PumpjackCandidateEntry[] = [];
        for (let i = 0; i < added.length; i++) {
          const s = added[i];
          seenPlannedSites.push(s);
          batch.push({
            kind: 'planned',
            site: s,
            pipeStart: s.pipeOutTile,
            center: { gx: s.gx + 1, gz: s.gz + 1 },
          });
        }
        return batch;
      });
      prevR = ringMax;
    }
  }

  const smallWireReach = CAPYTORIO_ELECTRIC_POLE_SPECS.small_electric_pole.maxWireDistance;

  let chosenSatellite: {
    inst: InstantiatedTutorialStamp;
    actions: ScienceTutorialAction[];
    sulfurBelt: PlannedBeltDrag | null;
    plasticBelt: PlannedBeltDrag | null;
  } | null = null;

  let totalRefEvaluations = 0;
  const MAX_SPINE_REF_EVALUATIONS = 6;

  for (let bi = 0; bi < pumpjackRingBatches.length && !chosenSatellite && totalRefEvaluations < MAX_SPINE_REF_EVALUATIONS; bi++) {
    const pumpjackCandidates = pumpjackRingBatches[bi]();
    for (let pji = 0; pji < pumpjackCandidates.length && !chosenSatellite && totalRefEvaluations < MAX_SPINE_REF_EVALUATIONS; pji++) {
      const pjCand = pumpjackCandidates[pji];
      const crudePipeStart = pjCand.pipeStart;
      const pumpjackCenter = pjCand.center;

      const siteReserved = new Set<string>(reserved);
      for (const fk of fluidChaseBlocked) siteReserved.add(fk);
      const sitePowerNodes = [...powerNodes];
      const siteBudget = { ...poleBudget };
      const inlinePumpjackActions: ScienceTutorialAction[] = [];

      if (pjCand.kind === 'planned') {
        const site = pjCand.site;
        reserveRect(siteReserved, site.gx, site.gz, 3, 3);
        reservePoleFootprint(siteReserved, site.poleTile.gx, site.poleTile.gz, 'small_electric_pole');
        const bridgeCheck = planMultiTierPoleBridge(
          engine,
          sitePowerNodes,
          site.poleTile.gx,
          site.poleTile.gz,
          smallWireReach,
          siteReserved,
          { ...siteBudget },
          false
        );
        if (bridgeCheck === null) continue;
        const pjPow = planPowerLink(
          engine,
          sitePowerNodes,
          site.poleTile,
          siteReserved,
          'Oilfield Power Pole',
          siteBudget
        );
        sitePowerNodes.push(createPlannedPowerNode(site.poleTile.gx, site.poleTile.gz, 'small_electric_pole'));
        inlinePumpjackActions.push(
          {
            kind: 'place_machine',
            label: 'Place Crude Oil Pumpjack',
            machineType: 'drill',
            toolId: 'pumpjack',
            gx: site.gx,
            gz: site.gz,
            dir: site.dir,
          },
          {
            kind: 'place_machine',
            label: 'Place Pumpjack Pole',
            machineType: 'chest',
            toolId: 'small_electric_pole',
            gx: site.poleTile.gx,
            gz: site.poleTile.gz,
            dir: 0,
          },
          ...pjPow
        );
      }

      const blueMidpoint: GridCoord = {
        gx: Math.round((blueSulfurPort.gx + redPlasticPort.gx) * 0.5),
        gz: Math.round((blueSulfurPort.gz + redPlasticPort.gz) * 0.5),
      };
      const nearbyExistingWater = findExistingWaterPipeTaps(engine, blueMidpoint, siteReserved, 110);
      const nearbyShoreWater =
        nearbyExistingWater.length === 0
          ? findShorelineOffshorePumpSites(engine, blueMidpoint, siteReserved, 110, 1)
          : [];
      const nearbyWaterTarget: GridCoord | null =
        nearbyExistingWater[0] ?? (nearbyShoreWater[0] ? nearbyShoreWater[0].outTile : null);
      const factoryBiasedTarget: GridCoord = nearbyWaterTarget
        ? {
            gx: Math.round(blueMidpoint.gx * 0.8 + nearbyWaterTarget.gx * 0.2),
            gz: Math.round(blueMidpoint.gz * 0.8 + nearbyWaterTarget.gz * 0.2),
          }
        : blueMidpoint;
      // Always keep the Oil Refinery right beside the main factory & nearby water;
      // `buildPumpedPipeActions` automatically inserts powered inline booster pumps for >245-tile oil runs!
      const refineryAnchor: GridCoord = factoryBiasedTarget;

      const refSearch = searchSpacedStampPlacements(
        engine,
        BLUE_OIL_REFINERY_CHEM_STAMP,
        refineryAnchor,
        96,
        siteReserved,
        zoneMap,
        {
          stride: 3,
          rotations: [0, 1, 2, 3],
          anchors: [
            { portId: 'sulfur_out', target: blueSulfurPort, weight: 2.2 },
            { portId: 'plastic_out', target: redPlasticPort, weight: 2.2 },
            { target: refineryAnchor, weight: 1.6 },
            ...(nearbyWaterTarget
              ? [{ portId: 'water_in', target: nearbyWaterTarget, weight: 1.2 }]
              : []),
            { portId: 'crude_oil_in', target: pumpjackCenter, weight: 0.15 },
          ],
          maxResults: 6,
          preferredClearance: DEFAULT_MODULE_CLEARANCE_TILES,
        }
      );
      const pjToSpine = manhattan(pumpjackCenter, blueMidpoint);
      const refFallbackAnchor: GridCoord = {
        gx: Math.round(blueMidpoint.gx * 0.7 + pumpjackCenter.gx * 0.3),
        gz: Math.round(blueMidpoint.gz * 0.7 + pumpjackCenter.gz * 0.3),
      };
      const refFallbackSearch =
        refSearch.candidates.length < 2 && pjToSpine > 90
          ? searchSpacedStampPlacements(
              engine,
              BLUE_OIL_REFINERY_CHEM_STAMP,
              refFallbackAnchor,
              78,
              siteReserved,
              zoneMap,
              {
                stride: 3,
                rotations: [0, 1, 2, 3],
                anchors: [
                  { portId: 'sulfur_out', target: blueSulfurPort, weight: 1.8 },
                  { portId: 'plastic_out', target: redPlasticPort, weight: 1.8 },
                  { portId: 'crude_oil_in', target: pumpjackCenter, weight: 0.5 },
                ],
                maxResults: 3,
                preferredClearance: DEFAULT_MODULE_CLEARANCE_TILES,
              }
            )
          : null;
      const spineRefCandidates = [
        ...refSearch.candidates,
        ...(refFallbackSearch ? refFallbackSearch.candidates : []),
      ];

      for (let ri = 0; ri < spineRefCandidates.length && totalRefEvaluations < MAX_SPINE_REF_EVALUATIONS; ri++) {
        totalRefEvaluations++;
        const candInst = spineRefCandidates[ri].instance;
        if (!areStampBeltPortApronsOpen(engine, candInst, siteReserved, 5, false)) continue;
        const crudePort = getPort(candInst, 'crude_oil_in');
        const waterPort = getPort(candInst, 'water_in');
        const coalPort = getPort(candInst, 'coal_in');
        const sulfurOutPort = getPort(candInst, 'sulfur_out');
        const plasticOutPort = getPort(candInst, 'plastic_out');
        const refPowerPort = getPort(candInst, 'power_in');

        const crudeApproach: GridCoord = {
          gx: crudePort.gx - CAPYTORIO_DIR_DX[crudePort.dir],
          gz: crudePort.gz - CAPYTORIO_DIR_DZ[crudePort.dir],
        };
        const waterApproach: GridCoord = {
          gx: waterPort.gx - CAPYTORIO_DIR_DX[waterPort.dir],
          gz: waterPort.gz - CAPYTORIO_DIR_DZ[waterPort.dir],
        };
        if (
          !isTileAvailable(engine, siteReserved, crudeApproach.gx, crudeApproach.gz) ||
          !isTileAvailable(engine, siteReserved, waterApproach.gx, waterApproach.gz)
        ) {
          continue;
        }

        const tryRes = new Set<string>(siteReserved);
        const tryPow = [...sitePowerNodes];
        const tryBudget = { ...siteBudget };
        const tryTapped = new Set<string>(tappedSources);
        reserveInstantiatedStamp(tryRes, candInst, false);
        reserveStampPortAprons(tryRes, candInst);

        const crudePipeActions = buildPumpedPipeActions(
          engine,
          crudePipeStart,
          crudeApproach,
          tryRes,
          tryPow,
          tryBudget,
          'Pipe Crude Oil to Factory-Adjacent Refinery',
          'Underground pipes with inline booster pumps bring Crude Oil straight into the factory-adjacent Oil/Sulfur/Plastic complex.',
          corridorAvoidTiles,
          'crude_oil'
        );
        if (!crudePipeActions) continue;

        let waterActions: ScienceTutorialAction[] = [];
        const existingWaterTaps = findExistingWaterPipeTaps(engine, waterApproach, tryRes, 260);
        for (let wi = 0; wi < existingWaterTaps.length && waterActions.length === 0; wi++) {
          const waterDrag = buildPipeDragAction(
            engine,
            existingWaterTaps[wi],
            waterApproach,
            tryRes,
            'Pipe Water to Sulfur Plant',
            'Tapping existing shoreline Water feeds Sulfur synthesis via clean underground pipes.',
            corridorAvoidTiles,
            'water'
          );
          if (waterDrag) waterActions = [waterDrag];
        }
        if (waterActions.length === 0) {
          const shores = findShorelineOffshorePumpSites(engine, waterApproach, tryRes, 275, 20);
          for (let si = 0; si < shores.length && waterActions.length === 0; si++) {
            const s = shores[si];
            const trialW = new Set<string>(tryRes);
            trialW.add(tileKey(s.gx, s.gz));
            const waterDrag = buildPipeDragAction(
              engine,
              s.outTile,
              waterApproach,
              trialW,
              'Pipe Shoreline Water to Sulfur Plant',
              'Dedicated shoreline Water feeds Sulfur synthesis locally at the factory-adjacent Oil Refinery.',
              corridorAvoidTiles,
              'water'
            );
            if (waterDrag) {
              tryRes.clear();
              for (const k of trialW) tryRes.add(k);
              waterActions = [
                {
                  kind: 'place_machine',
                  label: 'Place Refinery Offshore Pump',
                  machineType: 'drill',
                  toolId: 'offshore_pump',
                  gx: s.gx,
                  gz: s.gz,
                  dir: s.dir,
                  thought: 'Supplying local shoreline Water to the factory-adjacent Oil & Sulfur complex.',
                },
                waterDrag,
              ];
            }
          }
        }
        if (waterActions.length === 0) continue;

        // Local off-bus Coal for Plastic Chemical Plant (50/50 splitter off unified Coal trunk; never inserter-steal!)
        let coalActions: ScienceTutorialAction[] = [];
        const coalTap = buildPlateSplitterTapAndBeltActions(
          engine,
          'coal',
          'Off-Bus Coal (Plastic)',
          coalPort,
          tryRes,
          tryPow,
          tryTapped,
          corridorAvoidTiles,
          tryBudget,
          undefined,
          true,
          rootSegment.spineDir,
          zoneMap.behindModuleStrips
        );
        if (coalTap.ok) {
          coalActions = coalTap.actions;
        } else {
          const drillRes = planFallbackCoalDrillAndBelt(
            engine,
            coalPort,
            tryRes,
            tryPow,
            'Plastic Coal Drill Pole',
            'Belt Local Coal to Plastic Plant',
            'Mining Coal with our unified array and belting it cleanly into the Plastic plant.',
            tryBudget,
            corridorAvoidTiles,
            zoneMap.behindModuleStrips
          );
          if (!drillRes.ok) continue;
          coalActions = drillRes.actions;
        }

        // Single tidy parallel umbilical: release each port funnel only right before its own belt routes
        // so Sulfur never walls off Plastic's entry lane.
        releaseGuardedPort('blue_sulfur', tryRes);
        const sulfurStart: GridCoord = {
          gx: sulfurOutPort.gx + CAPYTORIO_DIR_DX[sulfurOutPort.dir],
          gz: sulfurOutPort.gz + CAPYTORIO_DIR_DZ[sulfurOutPort.dir],
        };
        const sulfurAdj = sulfurStart.gx === blueSulfurPort.gx && sulfurStart.gz === blueSulfurPort.gz;
        const sulfurBelt = sulfurAdj
          ? null
          : buildBeltDragAction(
              engine,
              sulfurStart,
              { gx: blueSulfurPort.gx, gz: blueSulfurPort.gz },
              blueSulfurPort.dir,
              tryRes,
              'Sulfur -> Blue Science',
              'Send Sulfur from the refinery to the Blue Science assemblers.',
              true,
              corridorAvoidTiles,
              true,
              rootSegment.spineDir,
              zoneMap.behindModuleStrips
            );
        if (!sulfurAdj && !sulfurBelt) continue;

        releaseGuardedPort('red_plastic', tryRes);
        const plasticAvoid = new Set<string>(corridorAvoidTiles);
        if (sulfurBelt) {
          for (let pi = 0; pi < sulfurBelt.path.length; pi++) {
            const pt = sulfurBelt.path[pi];
            // Encourage Plastic to hug Sulfur's 1-2 tile parallel flank (except inside fluidChaseBlocked)
            for (let d = 0; d < 4; d++) {
              const fk = tileKey(pt.gx + CAPYTORIO_DIR_DX[d], pt.gz + CAPYTORIO_DIR_DZ[d]);
              if (!fluidChaseBlocked.has(fk)) plasticAvoid.delete(fk);
            }
          }
        }
        const plasticStart: GridCoord = {
          gx: plasticOutPort.gx + CAPYTORIO_DIR_DX[plasticOutPort.dir],
          gz: plasticOutPort.gz + CAPYTORIO_DIR_DZ[plasticOutPort.dir],
        };
        const plasticAdj = plasticStart.gx === redPlasticPort.gx && plasticStart.gz === redPlasticPort.gz;
        const plasticBelt = plasticAdj
          ? null
          : buildBeltDragAction(
              engine,
              plasticStart,
              { gx: redPlasticPort.gx, gz: redPlasticPort.gz },
              redPlasticPort.dir,
              tryRes,
              'Plastic -> Red Circuits',
              'Send Plastic from the refinery to the Red Circuit assemblers.',
              true,
              plasticAvoid,
              true,
              rootSegment.spineDir,
              zoneMap.behindModuleStrips
            );
        if (!plasticAdj && !plasticBelt) continue;

        const refPowerBridge = planPowerLink(
          engine,
          tryPow,
          { gx: refPowerPort.gx, gz: refPowerPort.gz },
          tryRes,
          'Oil Refinery Power Pole',
          tryBudget
        );
        appendStampPowerNodes(tryPow, candInst);

        reserved.clear();
        for (const k of tryRes) {
          if (!fluidChaseBlocked.has(k)) reserved.add(k);
        }
        powerNodes.length = 0;
        for (let i = 0; i < tryPow.length; i++) powerNodes.push(tryPow[i]);
        Object.assign(poleBudget, tryBudget);
        tappedSources.clear();
        for (const tk of tryTapped) tappedSources.add(tk);
        registerStampZone(zoneMap, candInst, 'oil_refinery', reserved, {
          id: 'science_oil_chem_satellite',
          preferredBufferTiles: DEFAULT_MODULE_CLEARANCE_TILES,
        });

        chosenSatellite = {
          inst: candInst,
          actions: [
            ...inlinePumpjackActions,
            ...stampBeltMachinesFirstThenBuildings(candInst),
            ...refPowerBridge,
            ...crudePipeActions,
            ...waterActions,
            ...coalActions,
          ],
          sulfurBelt,
          plasticBelt,
        };
        break;
      }
    }
  }
  if (!chosenSatellite) return null;

  // 5) Power links for all 3 spine bays (after belts so poles never block funnels)
  const engPower = planPowerLink(
    engine,
    powerNodes,
    getPort(engPlaced.instance, 'power_in'),
    reserved,
    'Spine Engine Unit Pole',
    poleBudget
  );
  appendStampPowerNodes(powerNodes, engPlaced.instance);
  const redPower = planPowerLink(
    engine,
    powerNodes,
    getPort(redPlaced.instance, 'power_in'),
    reserved,
    'Spine Red Circuit Pole',
    poleBudget
  );
  appendStampPowerNodes(powerNodes, redPlaced.instance);
  const bluePower = planPowerLink(
    engine,
    powerNodes,
    getPort(bluePlaced.instance, 'power_in'),
    reserved,
    'Spine Blue Science Pole',
    poleBudget
  );
  appendStampPowerNodes(powerNodes, bluePlaced.instance);

  const phases: ScienceTutorialPhase[] = [];
  if (landfillTiles.length > 0) {
    phases.push({
      id: 'chemical_spine_landfill',
      title: 'Fill Shallow Water for Chemical Science',
      summary: 'Place landfill over small water pockets so the Chemical Science buildings fit cleanly.',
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
    id: 'chemical_oil_refinery_chem',
    title: 'Build Oil Refinery, Sulfur & Plastic',
    summary:
      'Build the Oil Refinery, Sulfur, and Plastic plants close to the main factory and water, pumping Crude Oil in from the oil field.',
    actions: chosenSatellite.actions,
  });

  phases.push({
    id: 'chemical_red_circuits',
    title: 'Build Advanced (Red) Circuits',
    summary:
      'Combine Electronic Circuits, Copper, and Plastic to craft Advanced Circuits for Blue Science.',
    actions: [
      ...stampBeltMachinesFirstThenBuildings(redPlaced.instance),
      ...redPower,
      ...mainBusActions,
      ...redCircuitTap.actions,
      ...redCopperTap.actions,
      ...(chosenSatellite.plasticBelt ? [chosenSatellite.plasticBelt] : []),
    ],
  });

  phases.push({
    id: 'chemical_engine_units',
    title: 'Build Engine Units',
    summary: 'Combine Iron, Steel, and Pipes to craft Engine Units for Blue Science.',
    actions: [
      ...stampBeltMachinesFirstThenBuildings(engPlaced.instance),
      ...engPower,
      ...engIronTap.actions,
      ...engSteelTap.actions,
    ],
  });

  phases.push({
    id: 'chemical_blue_science_wing',
    title: 'Automate Chemical (Blue) Science & Feed Labs',
    summary:
      'Assemble Blue Science packs from Engine Units, Advanced Circuits, and Sulfur and belt them to your Labs.',
    actions: [
      ...stampBeltMachinesFirstThenBuildings(bluePlaced.instance),
      ...bluePower,
      ...engToBlue,
      ...redToBlue,
      ...(chosenSatellite.sulfurBelt ? [chosenSatellite.sulfurBelt] : []),
      ...blueToLabsActions,
      {
        kind: 'verify_science_labs',
        label: 'Verify All 4 Science Packs in Labs',
        stage: 'all_four',
        requiredPacks: ['chemical_science_pack'],
        labAnchors: [...labAnchors],
        thought: 'Chemical (Blue) Science is wired up and ready to feed your Research Labs.',
      },
    ],
  });

  return {
    ok: true,
    plan: {
      stage: 'blue_science_wing',
      phases,
      labAnchors: [...labAnchors],
      labStampBounds: null,
      labMilitaryPort: null,
      labBluePort,
      powerNodes,
      targetRatesPerMin: computeScienceTargetRates(),
    },
    blockedReason: null,
  };
}

export function planChemicalScienceWingForEngine(
  engine: CapytorioFactoryEngine,
  labBluePortOverride: ResolvedStampPort | null = null,
  labAnchorsOverride: GridCoord[] | null = null
): ScienceTutorialPlanResult {
  const readiness = inspectScienceFactoryReadiness(engine);
  const supply = inspectLiveFactorySupply(engine);
  const zoneMap: FactoryZoneMap = supply.zoneMap;
  const reserved = new Set<string>(zoneMap.hardReservedRunways);
  const powerNodes = collectExistingPowerNodes(engine);
  const poleBudget = createTutorialPoleBudget(engine);
  const tappedSources = new Set<string>();

  const labAnchors: GridCoord[] = labAnchorsOverride ? [...labAnchorsOverride] : [];
  if (labAnchors.length === 0) {
    for (const m of engine.machines.values()) {
      if (m.type === 'lab') labAnchors.push({ gx: m.gx, gz: m.gz });
    }
  }
  if (labAnchors.length === 0) {
    return {
      ok: false,
      plan: null,
      blockedReason: 'Could not find Research Labs to connect Chemical (Blue) Science.',
    };
  }

  const labBluePort = labBluePortOverride ?? detectLabBluePortFromEngine(engine, labAnchors);
  if (!labBluePort) {
    return {
      ok: false,
      plan: null,
      blockedReason:
        'Could not locate the Lab array’s Chemical (Blue) Science input belt — ensure your Labs have a 4-color south belt.',
    };
  }

  // Zero-duplication guard: if live belt-fed Chemical (Blue) Science assemblers already exist, adopt & verify!
  const existingBlueBusCount = supply.items.get('chemical_science_pack')?.busProducerMachineCount ?? 0;
  if (existingBlueBusCount >= 2) {
    return {
      ok: true,
      plan: {
        stage: 'blue_science_wing',
        phases: [
          {
            id: 'chemical_adopt_existing',
            title: 'Adopt Existing Chemical (Blue) Science Wing',
            summary: `Reusing ${existingBlueBusCount} live Chemical Science assemblers without duplicating oil/chemical stamps.`,
            actions: [
              {
                kind: 'adopt_existing',
                label: `Adopt ${existingBlueBusCount} Chemical Science assemblers`,
                targetTile: labAnchors[0],
                thought:
                  'Your factory already has a live Chemical (Blue) Science production wing — reusing it cleanly with zero duplication!',
              },
              {
                kind: 'verify_science_labs',
                label: 'Verify Chemical (Blue) Science in Labs',
                stage: 'all_four',
                requiredPacks: ['chemical_science_pack'],
                labAnchors,
                thought: 'Confirming Chemical (Blue) Science packs continue flowing into the Research Labs.',
              },
            ],
          },
        ],
        labAnchors,
        labStampBounds: null,
        labMilitaryPort: null,
        labBluePort,
        powerNodes,
        targetRatesPerMin: computeScienceTargetRates(),
      },
      blockedReason: null,
    };
  }

  // Primary path: 16-tile spine-aligned Blue Science district + expandable off-spine Oil/Sulfur/Plastic satellite
  const spineBluePlan = tryPlanSpineChemicalScienceWingForEngine(engine, labBluePort, labAnchors);
  if (spineBluePlan && spineBluePlan.ok) {
    return spineBluePlan;
  }

  const phases: ScienceTutorialPhase[] = [];
  const existingPj = findExistingPumpjack(engine);
  let existingCrudePipeStart: GridCoord | null = null;
  if (existingPj) {
    existingCrudePipeStart = computePumpjackPipeStartTile(
      existingPj.gx,
      existingPj.gz,
      existingPj.dir,
      Boolean(existingPj.flipped)
    );
    if (!existingCrudePipeStart) {
      return {
        ok: false,
        plan: null,
        blockedReason: 'Existing Pumpjack has no accessible fluid output port.',
      };
    }
  }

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
        .filter((x): x is { bounds: WorldRect; outwardDir: CapytorioDirection } => x !== null)
    );
  }

  // 1. Place Blue Science Pack Wing (head-fed, spaced >= 12 tiles, runway reserved) and link -> Lab `blue_in`
  const bluePackSearch = searchSpacedStampPlacements(
    engine,
    BLUE_SCIENCE_PACK_STAMP,
    { gx: labBluePort.gx, gz: labBluePort.gz },
    64,
    reserved,
    zoneMap,
    {
      stride: 2,
      anchors: [
        { portId: 'blue_out', target: labBluePort, weight: 2.0 },
        { target: readiness.factoryCenter, weight: 0.9 },
      ],
      maxResults: 14,
      preferredClearance: DEFAULT_MODULE_CLEARANCE_TILES,
    }
  );
  if (bluePackSearch.candidates.length === 0) {
    return {
      ok: false,
      plan: null,
      blockedReason: 'Could not find open dry ground for the Chemical (Blue) Science wing.',
    };
  }

  let chosenBluePack: {
    inst: InstantiatedTutorialStamp;
    enginePort: ResolvedStampPort;
    redCircuitPort: ResolvedStampPort;
    sulfurPort: ResolvedStampPort;
    engineCorridor: GridCoord[];
    redCircuitCorridor: GridCoord[];
    sulfurCorridor: GridCoord[];
    toLabsBelt: PlannedBeltDrag | null;
    powerBridge: PlannedMachineBuild[];
  } | null = null;

  const labBlueTargets: ResolvedStampPort[] = [labBluePort];
  for (let step = 1; step <= 9; step++) {
    const nx = labBluePort.gx + CAPYTORIO_DIR_DX[labBluePort.dir] * step;
    const nz = labBluePort.gz + CAPYTORIO_DIR_DZ[labBluePort.dir] * step;
    const m = engine.getMachineAt(nx, nz);
    if (m && m.type === 'belt') {
      labBlueTargets.push({ ...labBluePort, gx: nx, gz: nz, dir: m.dir });
    }
  }

  for (let pass = 0; pass < 2 && !chosenBluePack; pass++) {
    const outputOnlyCheck = pass === 1;
    for (let ci = 0; ci < bluePackSearch.candidates.length; ci++) {
      const candInst = bluePackSearch.candidates[ci].instance;
      if (!areStampBeltPortApronsOpen(engine, candInst, reserved, 5, outputOnlyCheck)) continue;
      const tryRes = new Set(reserved);
      const tryPow = [...powerNodes];
      const tryBudget = { ...poleBudget };
      reserveInstantiatedStamp(tryRes, candInst, false);
      reserveStampPortAprons(tryRes, candInst);

      const enginePort = getPort(candInst, 'engine_in');
      const redCircuitPort = getPort(candInst, 'red_circuit_in');
      const sulfurPort = getPort(candInst, 'sulfur_in');
      const engineCorridor = reservePortCorridor(tryRes, enginePort, 4);
      const redCircuitCorridor = reservePortCorridor(tryRes, redCircuitPort, 4);
      const sulfurCorridor = reservePortCorridor(tryRes, sulfurPort, 4);

      const outPort = getPort(candInst, 'blue_out');
      const outStart: GridCoord = {
        gx: outPort.gx + CAPYTORIO_DIR_DX[outPort.dir],
        gz: outPort.gz + CAPYTORIO_DIR_DZ[outPort.dir],
      };
      let adjacent = false;
      let toLabsBelt: PlannedBeltDrag | null = null;
      for (let ti = 0; ti < labBlueTargets.length; ti++) {
        const targetPort = labBlueTargets[ti];
        if (outStart.gx === targetPort.gx && outStart.gz === targetPort.gz) {
          adjacent = true;
          break;
        }
        const belt = buildBeltDragAction(
          engine,
          outStart,
          { gx: targetPort.gx, gz: targetPort.gz },
          targetPort.dir,
          tryRes,
          'Belt Chemical (Blue) Science to Labs',
          'Connecting Chemical Science onto the Labs’ dedicated outer south belt so all 4 pack colors flow simultaneously.',
          true,
          zoneMap.runwayLogisticsAvoid
        );
        if (belt) {
          toLabsBelt = belt;
          break;
        }
      }
      if (!adjacent && !toLabsBelt) continue;

      const powerPort = getPort(candInst, 'power_in');
      const powerBridge = planPowerLink(
        engine,
        tryPow,
        { gx: powerPort.gx, gz: powerPort.gz },
        tryRes,
        'Blue Science Wing Pole',
        tryBudget
      );
      appendStampPowerNodes(tryPow, candInst);

      reserved.clear();
      for (const k of tryRes) reserved.add(k);
      powerNodes.length = 0;
      for (let p = 0; p < tryPow.length; p++) powerNodes.push(tryPow[p]);
      Object.assign(poleBudget, tryBudget);
      registerStampZone(zoneMap, candInst, 'science_wing', reserved, {
        id: 'science_blue_pack_planned',
        preferredBufferTiles: 6,
        reserveRunwayInHardSet: true,
      });
      chosenBluePack = {
        inst: candInst,
        enginePort,
        redCircuitPort,
        sulfurPort,
        engineCorridor,
        redCircuitCorridor,
        sulfurCorridor,
        toLabsBelt,
        powerBridge,
      };
      break;
    }
  }

  if (!chosenBluePack) {
    return {
      ok: false,
      plan: null,
      blockedReason: 'Could not route Chemical (Blue) Science output belt to the Labs.',
    };
  }

  // 2. Locate Pumpjack lazily ring-by-ring (existing or mainland Crude Oil clusters up to 2,400 tiles)
  //    and place Oil Refinery & Chemical Complex. Only scans outer rings if inner rings fail!
  type PumpjackCandidateEntry =
    | { kind: 'existing'; pipeStart: GridCoord; center: GridCoord }
    | { kind: 'planned'; site: PlannedPumpjackSite; pipeStart: GridCoord; center: GridCoord };

  const pumpjackRingBatches: Array<() => PumpjackCandidateEntry[]> = [];
  const seenPlannedSites: PlannedPumpjackSite[] = [];
  if (existingPj && existingCrudePipeStart) {
    pumpjackRingBatches.push(() => [
      {
        kind: 'existing',
        pipeStart: existingCrudePipeStart!,
        center: { gx: existingPj.gx + 1, gz: existingPj.gz + 1 },
      },
    ]);
  } else {
    let prevR = 0;
    for (let ri = 0; ri < CRUDE_OIL_SEARCH_RING_CAPS.length; ri++) {
      const ringMin = prevR;
      const ringMax = CRUDE_OIL_SEARCH_RING_CAPS[ri];
      const rawLimit = ri <= 1 ? 6 : 16;
      pumpjackRingBatches.push(() => {
        const added = findPumpjackSitesInRing(
          engine,
          readiness.factoryCenter,
          reserved,
          ringMin,
          ringMax,
          seenPlannedSites,
          3,
          rawLimit
        );
        const batch: PumpjackCandidateEntry[] = [];
        for (let i = 0; i < added.length; i++) {
          const s = added[i];
          seenPlannedSites.push(s);
          batch.push({
            kind: 'planned',
            site: s,
            pipeStart: s.pipeOutTile,
            center: { gx: s.gx + 1, gz: s.gz + 1 },
          });
        }
        return batch;
      });
      prevR = ringMax;
    }
  }

  let chosenRefinery: {
    inst: InstantiatedTutorialStamp;
    actions: ScienceTutorialAction[];
    sulfurOutPort: ResolvedStampPort;
    plasticOutPort: ResolvedStampPort;
    sulfurBelt: PlannedBeltDrag | null;
  } | null = null;
  let refFailReason = 'Could not find an open Crude Oil well for Chemical Science.';
  let testedAnyPumpjackSite = false;
  const smallWireReach = CAPYTORIO_ELECTRIC_POLE_SPECS.small_electric_pole.maxWireDistance;

  for (let bi = 0; bi < pumpjackRingBatches.length && !chosenRefinery; bi++) {
    const pumpjackCandidates = pumpjackRingBatches[bi]();
    for (let pji = 0; pji < pumpjackCandidates.length && !chosenRefinery; pji++) {
      testedAnyPumpjackSite = true;
      const pjCand = pumpjackCandidates[pji];
    const crudePipeStart = pjCand.pipeStart;
    const pumpjackCenter = pjCand.center;

    const siteReserved = new Set(reserved);
    const sitePowerNodes = [...powerNodes];
    const siteBudget = { ...poleBudget };
    const inlinePumpjackActions: ScienceTutorialAction[] = [];

    if (pjCand.kind === 'planned') {
      const site = pjCand.site;
      reserveRect(siteReserved, site.gx, site.gz, 3, 3);
      reservePoleFootprint(siteReserved, site.poleTile.gx, site.poleTile.gz, 'small_electric_pole');
      const bridgeCheck = planMultiTierPoleBridge(
        engine,
        sitePowerNodes,
        site.poleTile.gx,
        site.poleTile.gz,
        smallWireReach,
        siteReserved,
        { ...siteBudget },
        false
      );
      if (bridgeCheck === null) {
        refFailReason = 'Could not bridge electric power to Crude Oil well.';
        continue;
      }
      const pjPow = planPowerLink(
        engine,
        sitePowerNodes,
        site.poleTile,
        siteReserved,
        'Oilfield Power Pole',
        siteBudget
      );
      sitePowerNodes.push(createPlannedPowerNode(site.poleTile.gx, site.poleTile.gz, 'small_electric_pole'));
      inlinePumpjackActions.push(
        {
          kind: 'place_machine',
          label: 'Place Crude Oil Pumpjack',
          machineType: 'drill',
          toolId: 'pumpjack',
          gx: site.gx,
          gz: site.gz,
          dir: site.dir,
        },
        {
          kind: 'place_machine',
          label: 'Place Pumpjack Pole',
          machineType: 'chest',
          toolId: 'small_electric_pole',
          gx: site.poleTile.gx,
          gz: site.poleTile.gz,
          dir: 0,
        },
        ...pjPow
      );
    }

    const pjToFactory = manhattan(pumpjackCenter, readiness.factoryCenter);
    const factoryFocus: GridCoord = {
      gx: Math.round((readiness.factoryCenter.gx + chosenBluePack.sulfurPort.gx) * 0.5),
      gz: Math.round((readiness.factoryCenter.gz + chosenBluePack.sulfurPort.gz) * 0.5),
    };
    const nearbyExistingWater = findExistingWaterPipeTaps(engine, factoryFocus, siteReserved, 110);
    const nearbyShoreWater =
      nearbyExistingWater.length === 0
        ? findShorelineOffshorePumpSites(engine, factoryFocus, siteReserved, 110, 1)
        : [];
    const nearbyWaterTarget: GridCoord | null =
      nearbyExistingWater[0] ?? (nearbyShoreWater[0] ? nearbyShoreWater[0].outTile : null);
    const factoryBiasedTarget: GridCoord = nearbyWaterTarget
      ? {
          gx: Math.round(factoryFocus.gx * 0.8 + nearbyWaterTarget.gx * 0.2),
          gz: Math.round(factoryFocus.gz * 0.8 + nearbyWaterTarget.gz * 0.2),
        }
      : factoryFocus;
    // Always keep the Oil Refinery right beside the main factory & nearby water;
    // `buildPumpedPipeActions` inserts powered inline booster pumps automatically for >245-tile Crude Oil runs!
    const refineryAnchor: GridCoord = factoryBiasedTarget;

    const refSearch = searchSpacedStampPlacements(
      engine,
      BLUE_OIL_REFINERY_CHEM_STAMP,
      refineryAnchor,
      96,
      siteReserved,
      zoneMap,
      {
        stride: 3,
        rotations: [0, 1, 2, 3],
        anchors: [
          { portId: 'sulfur_out', target: chosenBluePack.sulfurPort, weight: 2.2 },
          { target: refineryAnchor, weight: 1.6 },
          ...(nearbyWaterTarget
            ? [{ portId: 'water_in', target: nearbyWaterTarget, weight: 1.2 }]
            : []),
          { portId: 'crude_oil_in', target: pumpjackCenter, weight: 0.15 },
        ],
        maxResults: 10,
        preferredClearance: DEFAULT_MODULE_CLEARANCE_TILES,
      }
    );
    // Secondary factory-side fallback only if primary search finds < 2 sites
    const refFallbackSearch =
      refSearch.candidates.length < 2 && pjToFactory > 80
        ? searchSpacedStampPlacements(
            engine,
            BLUE_OIL_REFINERY_CHEM_STAMP,
            {
              gx: Math.round(factoryBiasedTarget.gx * 0.7 + pumpjackCenter.gx * 0.3),
              gz: Math.round(factoryBiasedTarget.gz * 0.7 + pumpjackCenter.gz * 0.3),
            },
            96,
            siteReserved,
            zoneMap,
            {
              stride: 3,
              rotations: [0, 1, 2, 3],
              anchors: [
                { portId: 'sulfur_out', target: chosenBluePack.sulfurPort, weight: 1.8 },
                { portId: 'crude_oil_in', target: pumpjackCenter, weight: 0.5 },
              ],
              maxResults: 6,
              preferredClearance: DEFAULT_MODULE_CLEARANCE_TILES,
            }
          )
        : null;
    const refCandidates = [
      ...refSearch.candidates,
      ...(refFallbackSearch ? refFallbackSearch.candidates : []),
    ];
    if (refCandidates.length === 0) {
      refFailReason = 'Could not find open dry ground for the Oil Refinery & Chemical Plants.';
      continue;
    }

    for (let ci = 0; ci < refCandidates.length; ci++) {
      const candInst = refCandidates[ci].instance;
      if (!areStampBeltPortApronsOpen(engine, candInst, siteReserved, 5)) continue;
      const crudePort = getPort(candInst, 'crude_oil_in');
      const crudeApproach = getPipePortApproachTile(crudePort);

      const tryRes = new Set(siteReserved);
      const tryPow = [...sitePowerNodes];
      const tryTapped = new Set(tappedSources);
      const tryBudget = { ...siteBudget };
      const tryCoalTrunk: PlannedCoalTrunkState = {
        beltTiles: [...sharedCoalTrunk.beltTiles],
        tappedKeys: new Set(sharedCoalTrunk.tappedKeys),
      };
      reserveInstantiatedStamp(tryRes, candInst, false);
      reserveStampPortAprons(tryRes, candInst);

      const waterPort = getPort(candInst, 'water_in');
      const waterApproach = getPipePortApproachTile(waterPort);
      const coalPort = getPort(candInst, 'coal_in');
      const sulfurOutPort = getPort(candInst, 'sulfur_out');
      const plasticOutPort = getPort(candInst, 'plastic_out');
      const refPowerPort = getPort(candInst, 'power_in');

    if (
      !isTileAvailable(engine, tryRes, crudeApproach.gx, crudeApproach.gz) ||
      !isTileAvailable(engine, tryRes, waterApproach.gx, waterApproach.gz)
    ) {
      continue;
    }

    // Route Crude Oil pipe FIRST (with automatic powered inline booster pumps beyond 245 tiles!)
    const crudePipeActions = buildPumpedPipeActions(
      engine,
      crudePipeStart,
      crudeApproach,
      tryRes,
      tryPow,
      tryBudget,
      'Pipe Crude Oil to Refinery',
      'Underground pipes with inline booster pumps bring Crude Oil straight to our factory-adjacent Oil Refinery.',
      zoneMap.runwayLogisticsAvoid,
      'crude_oil'
    );
    if (!crudePipeActions) {
      refFailReason = 'Could not route Crude Oil pipeline from Pumpjack to Oil Refinery.';
      continue;
    }

    // Route Water pipe (prefer tapping an existing offshore_pump water line, else place a shoreline offshore_pump)
    let waterActions: ScienceTutorialAction[] = [];
    const existingWaterTaps = findExistingWaterPipeTaps(engine, waterApproach, tryRes, 260);
    for (let wi = 0; wi < existingWaterTaps.length && waterActions.length === 0; wi++) {
      const tapTile = existingWaterTaps[wi];
      const waterDrag = buildPipeDragAction(
        engine,
        tapTile,
        waterApproach,
        tryRes,
        'Pipe Water to Sulfur Plant',
        'Tapping our existing Water network feeds Sulfur synthesis with zero extra offshore pumps.',
        zoneMap.runwayLogisticsAvoid,
        'water'
      );
      if (waterDrag) {
        waterActions = [waterDrag];
      }
    }
    if (waterActions.length === 0) {
      const shores = findShorelineOffshorePumpSites(engine, waterApproach, tryRes, 275, 20);
      for (let si = 0; si < shores.length && waterActions.length === 0; si++) {
        const s = shores[si];
        const trialW = new Set(tryRes);
        trialW.add(tileKey(s.gx, s.gz));
        const waterDrag = buildPipeDragAction(
          engine,
          s.outTile,
          waterApproach,
          trialW,
          'Pipe Shoreline Water to Sulfur Plant',
          'Offshore pumps pull Water for free with zero power to feed Sulfur synthesis.',
          zoneMap.runwayLogisticsAvoid,
          'water'
        );
        if (waterDrag) {
          tryRes.clear();
          for (const k of trialW) tryRes.add(k);
          waterActions = [
            {
              kind: 'place_machine',
              label: 'Place Refinery Offshore Pump',
              machineType: 'drill',
              toolId: 'offshore_pump',
              gx: s.gx,
              gz: s.gz,
              dir: s.dir,
              thought: 'Supplying shoreline Water directly into the Sulfur Chemical Plant.',
            },
            waterDrag,
          ];
        }
      }
    }
    if (waterActions.length === 0) {
      refFailReason = 'Could not route Water pipeline to the Sulfur Chemical Plant.';
      continue;
    }

    // Tap Coal for Plastic Chemical Plant via even 50/50 splitter (never inserter-stealing!)
    let coalActions: ScienceTutorialAction[] = [];
    const coalTap = buildPlateSplitterTapAndBeltActions(
      engine,
      'coal',
      'Coal (Plastic)',
      coalPort,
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
    if (coalTap.ok) {
      coalActions = coalTap.actions;
    } else {
      const drillRes = planFallbackCoalDrillAndBelt(
        engine,
        coalPort,
        tryRes,
        tryPow,
        'Plastic Coal Drill Pole',
        'Belt Coal to Plastic Plant',
        'Supplying Coal cleanly to the Plastic Chemical Plant.',
        tryBudget,
        zoneMap.runwayLogisticsAvoid,
        zoneMap.behindModuleStrips,
        tryCoalTrunk
      );
      if (!drillRes.ok) {
        refFailReason = drillRes.reason;
        continue;
      }
      coalActions = drillRes.actions;
    }

    // Route Sulfur output belt -> Blue Science Pack Wing `sulfur_in`
    releasePortCorridor(tryRes, chosenBluePack.sulfurCorridor);
    const sulfurStart: GridCoord = {
      gx: sulfurOutPort.gx + CAPYTORIO_DIR_DX[sulfurOutPort.dir],
      gz: sulfurOutPort.gz + CAPYTORIO_DIR_DZ[sulfurOutPort.dir],
    };
    const sulfurAdj =
      sulfurStart.gx === chosenBluePack.sulfurPort.gx &&
      sulfurStart.gz === chosenBluePack.sulfurPort.gz;
    const sulfurBelt = sulfurAdj
      ? null
      : buildBeltDragAction(
          engine,
          sulfurStart,
          { gx: chosenBluePack.sulfurPort.gx, gz: chosenBluePack.sulfurPort.gz },
          chosenBluePack.sulfurPort.dir,
          tryRes,
          'Belt Sulfur to Chemical Science',
          'Feeding Sulfur onto Chemical Science’s outer south input belt.',
          true,
          zoneMap.runwayLogisticsAvoid,
          true,
          undefined,
          zoneMap.behindModuleStrips
        );
    if (!sulfurAdj && !sulfurBelt) {
      refFailReason = 'Could not route Sulfur output belt to Chemical Science wing.';
      continue;
    }

    const refPowerBridge = planPowerLink(
      engine,
      tryPow,
      { gx: refPowerPort.gx, gz: refPowerPort.gz },
      tryRes,
      'Oil Refinery Power Pole',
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
    registerStampZone(zoneMap, candInst, 'oil_refinery', reserved, {
      id: 'science_blue_oil_refinery_planned',
      preferredBufferTiles: 6,
      reserveRunwayInHardSet: false,
    });
    chosenRefinery = {
      inst: candInst,
      actions: [
        ...inlinePumpjackActions,
        ...stampBeltMachinesFirstThenBuildings(candInst),
        ...refPowerBridge,
        ...crudePipeActions,
        ...waterActions,
        ...coalActions,
      ],
      sulfurOutPort,
      plasticOutPort,
      sulfurBelt,
    };
    break;
    }
    }
  }

  if (!chosenRefinery) {
    return {
      ok: false,
      plan: null,
      blockedReason: testedAnyPumpjackSite
        ? refFailReason
        : 'Could not find an open Crude Oil well for Chemical Science.',
    };
  }

  phases.push({
    id: 'science_blue_oil_refinery',
    title: 'Build Oil Refinery, Sulfur & Plastic',
    summary:
      'Pipe Crude Oil and Water into Basic Oil Processing, Sulfur, and Plastic chemical plants with zero fluid mixing.',
    actions: chosenRefinery.actions,
  });

  // 3. Place Advanced (Red) Circuit Cell (spaced >= 12 tiles) -> links Plastic, Copper, Iron -> Blue Pack `red_circuit_in`
  const plasticToBlueDist = manhattan(chosenRefinery.plasticOutPort, chosenBluePack.redCircuitPort);
  const redCircuitSearchCenter: GridCoord =
    plasticToBlueDist > 160
      ? {
          gx: Math.round(readiness.factoryCenter.gx * 0.55 + chosenBluePack.redCircuitPort.gx * 0.45),
          gz: Math.round(readiness.factoryCenter.gz * 0.55 + chosenBluePack.redCircuitPort.gz * 0.45),
        }
      : {
          gx: Math.round((chosenRefinery.plasticOutPort.gx + chosenBluePack.redCircuitPort.gx) * 0.5),
          gz: Math.round((chosenRefinery.plasticOutPort.gz + chosenBluePack.redCircuitPort.gz) * 0.5),
        };
  const redCircuitSearch = searchSpacedStampPlacements(
    engine,
    BLUE_RED_CIRCUIT_STAMP,
    redCircuitSearchCenter,
    72,
    reserved,
    zoneMap,
    {
      stride: 2,
      anchors: [
        { portId: 'plastic_in', target: chosenRefinery.plasticOutPort, weight: plasticToBlueDist > 160 ? 0.5 : 1.4 },
        { portId: 'red_circuit_out', target: chosenBluePack.redCircuitPort, weight: 1.5 },
        { target: readiness.factoryCenter, weight: 1.1 },
      ],
      maxResults: 14,
      preferredClearance: DEFAULT_MODULE_CLEARANCE_TILES,
    }
  );
  if (redCircuitSearch.candidates.length === 0) {
    return {
      ok: false,
      plan: null,
      blockedReason: 'Could not find open dry ground for the Advanced (Red) Circuit cell.',
    };
  }

  let chosenRedCircuit: {
    actions: ScienceTutorialAction[];
    toBlueBelt: PlannedBeltDrag | null;
  } | null = null;
  let rcFailReason = 'Could not route Advanced (Red) Circuit cell belts.';

  for (let pass = 0; pass < 2 && !chosenRedCircuit; pass++) {
    const outputOnlyCheck = pass === 1;
    for (let ci = 0; ci < redCircuitSearch.candidates.length; ci++) {
      const candInst = redCircuitSearch.candidates[ci].instance;
      if (!areStampBeltPortApronsOpen(engine, candInst, reserved, 5, outputOnlyCheck)) continue;
      const tryRes = new Set(reserved);
      const tryPow = [...powerNodes];
      const tryTapped = new Set(tappedSources);
      const tryBudget = { ...poleBudget };
      reserveInstantiatedStamp(tryRes, candInst, false);
      reserveStampPortAprons(tryRes, candInst);

      const copperPort = getPort(candInst, 'copper_in');
      const ironPort = getPort(candInst, 'iron_in');
      const plasticPort = getPort(candInst, 'plastic_in');
      const outPort = getPort(candInst, 'red_circuit_out');
      const powPort = getPort(candInst, 'power_in');

      // Route Plastic belt from Refinery -> Red Circuit cell FIRST
      const plasticStart: GridCoord = {
        gx: chosenRefinery.plasticOutPort.gx + CAPYTORIO_DIR_DX[chosenRefinery.plasticOutPort.dir],
        gz: chosenRefinery.plasticOutPort.gz + CAPYTORIO_DIR_DZ[chosenRefinery.plasticOutPort.dir],
      };
      const plasticAdj = plasticStart.gx === plasticPort.gx && plasticStart.gz === plasticPort.gz;
      const plasticBelt = plasticAdj
        ? null
        : buildBeltDragAction(
            engine,
            plasticStart,
            { gx: plasticPort.gx, gz: plasticPort.gz },
            plasticPort.dir,
            tryRes,
            'Belt Plastic Bars to Red Circuits',
            'Routing Plastic Bars from the Oil complex directly into Advanced Circuit assembly.',
            true,
            zoneMap.runwayLogisticsAvoid
          );
      if (!plasticAdj && !plasticBelt) {
        rcFailReason = 'Could not route Plastic belt to Advanced Circuit cell.';
        continue;
      }

      const copperTap = buildTapAndBeltActions(
        engine,
        'copper_plate',
        'Copper Plate (Red Circuits)',
        copperPort,
        tryRes,
        tryPow,
        tryTapped,
        zoneMap.runwayLogisticsAvoid,
        tryBudget
      );
      if (!copperTap.ok) {
        rcFailReason = 'Could not tap Copper Plates for Advanced Circuits.';
        continue;
      }

      const ironTap = buildTapAndBeltActions(
        engine,
        'iron_plate',
        'Iron Plate (Red Circuits)',
        ironPort,
        tryRes,
        tryPow,
        tryTapped,
        zoneMap.runwayLogisticsAvoid,
        tryBudget
      );
      if (!ironTap.ok) {
        rcFailReason = 'Could not tap Iron Plates for Advanced Circuits.';
        continue;
      }

      releasePortCorridor(tryRes, chosenBluePack.redCircuitCorridor);
      const outStart: GridCoord = {
        gx: outPort.gx + CAPYTORIO_DIR_DX[outPort.dir],
        gz: outPort.gz + CAPYTORIO_DIR_DZ[outPort.dir],
      };
      const outAdj =
        outStart.gx === chosenBluePack.redCircuitPort.gx &&
        outStart.gz === chosenBluePack.redCircuitPort.gz;
      const toBlueBelt = outAdj
        ? null
        : buildBeltDragAction(
            engine,
            outStart,
            { gx: chosenBluePack.redCircuitPort.gx, gz: chosenBluePack.redCircuitPort.gz },
            chosenBluePack.redCircuitPort.dir,
            tryRes,
            'Belt Red Circuits to Chemical Science',
            'Delivering Advanced (Red) Circuits onto Chemical Science’s inner north belt.',
            true,
            zoneMap.runwayLogisticsAvoid
          );
      if (!outAdj && !toBlueBelt) {
        rcFailReason = 'Could not route Advanced Circuit belt to Chemical Science wing.';
        continue;
      }

      const powBridge = planPowerLink(
        engine,
        tryPow,
        { gx: powPort.gx, gz: powPort.gz },
        tryRes,
        'Red Circuit Cell Pole',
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
      registerStampZone(zoneMap, candInst, 'science_wing', reserved, {
        id: 'science_blue_red_circuit_planned',
        preferredBufferTiles: 6,
        reserveRunwayInHardSet: false,
      });
      chosenRedCircuit = {
        actions: [
          ...stampBeltMachinesFirstThenBuildings(candInst),
          ...powBridge,
          ...(plasticBelt ? [plasticBelt] : []),
          ...copperTap.actions,
          ...ironTap.actions,
        ],
        toBlueBelt,
      };
      break;
    }
  }
  if (!chosenRedCircuit) {
    return {
      ok: false,
      plan: null,
      blockedReason: rcFailReason,
    };
  }

  phases.push({
    id: 'science_blue_red_circuits',
    title: 'Build Advanced (Red) Circuit Cell',
    summary:
      'Combine Copper Plates, Iron Plates, and Plastic Bars via direct-inserted Copper Cable into Advanced Circuits.',
    actions: chosenRedCircuit.actions,
  });

  // 4. Place Engine Unit Cell (spaced >= 12 tiles) -> taps Iron, Coal, Gears -> Blue Pack `engine_in`
  const engineSearch = searchSpacedStampPlacements(
    engine,
    BLUE_ENGINE_UNIT_STAMP,
    readiness.factoryCenter,
    68,
    reserved,
    zoneMap,
    {
      stride: 2,
      anchors: [
        { portId: 'engine_out', target: chosenBluePack.enginePort, weight: 1.5 },
        { target: readiness.factoryCenter, weight: 1.4 },
      ],
      maxResults: 14,
      preferredClearance: DEFAULT_MODULE_CLEARANCE_TILES,
    }
  );
  if (engineSearch.candidates.length === 0) {
    return {
      ok: false,
      plan: null,
      blockedReason: 'Could not find open dry ground for the Engine Unit cell.',
    };
  }

  let chosenEngine: {
    actions: ScienceTutorialAction[];
    toBlueBelt: PlannedBeltDrag | null;
  } | null = null;
  let engFailReason = 'Could not route Engine Unit cell inputs and outputs.';

  for (let pass = 0; pass < 2 && !chosenEngine; pass++) {
    const outputOnlyCheck = pass === 1;
    for (let ci = 0; ci < engineSearch.candidates.length; ci++) {
      const candInst = engineSearch.candidates[ci].instance;
      if (!areStampBeltPortApronsOpen(engine, candInst, reserved, 5, outputOnlyCheck)) continue;
      const tryRes = new Set(reserved);
      const tryPow = [...powerNodes];
      const tryTapped = new Set(tappedSources);
      const tryBudget = { ...poleBudget };
      reserveInstantiatedStamp(tryRes, candInst, false);
      reserveStampPortAprons(tryRes, candInst);

      const ironPort = getPort(candInst, 'iron_in');
      const coalPort = getPort(candInst, 'coal_in');
      const outPort = getPort(candInst, 'engine_out');
      const powPort = getPort(candInst, 'power_in');

      // Route Coal first (rarest), then Iron Plates (which feed local Pipe, Gear, and Steel)
      const tryEngineCoalTrunk: PlannedCoalTrunkState = {
        beltTiles: [...sharedCoalTrunk.beltTiles],
        tappedKeys: new Set(sharedCoalTrunk.tappedKeys),
      };
      let coalActions: ScienceTutorialAction[] = [];
      const coalTap = buildPlateSplitterTapAndBeltActions(
        engine,
        'coal',
        'Coal (Engine Steel)',
        coalPort,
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
      if (coalTap.ok) {
        coalActions = coalTap.actions;
      } else {
        const drillRes = planFallbackCoalDrillAndBelt(
          engine,
          coalPort,
          tryRes,
          tryPow,
          'Engine Steel Coal Pole',
          'Belt Coal to Engine Steel Furnace',
          'Fueling dedicated Steel smelting for Engine Units.',
          tryBudget,
          zoneMap.runwayLogisticsAvoid,
          zoneMap.behindModuleStrips,
          tryEngineCoalTrunk
        );
        if (!drillRes.ok) {
          engFailReason = drillRes.reason;
          continue;
        }
        coalActions = drillRes.actions;
      }

      const ironTap = buildPlateSplitterTapAndBeltActions(
        engine,
        'iron_plate',
        'Iron Plate (Engines)',
        ironPort,
        tryRes,
        tryPow,
        tryTapped,
        zoneMap.runwayLogisticsAvoid,
        tryBudget,
        supply.items.get('iron_plate')?.beltTapTiles
      );
      if (!ironTap.ok) {
        engFailReason = 'Could not tap Iron Plates for Engine Units.';
        continue;
      }

      releasePortCorridor(tryRes, chosenBluePack.engineCorridor);
      const outStart: GridCoord = {
        gx: outPort.gx + CAPYTORIO_DIR_DX[outPort.dir],
        gz: outPort.gz + CAPYTORIO_DIR_DZ[outPort.dir],
      };
      const outAdj =
        outStart.gx === chosenBluePack.enginePort.gx &&
        outStart.gz === chosenBluePack.enginePort.gz;
      const toBlueBelt = outAdj
        ? null
        : buildBeltDragAction(
            engine,
            outStart,
            { gx: chosenBluePack.enginePort.gx, gz: chosenBluePack.enginePort.gz },
            chosenBluePack.enginePort.dir,
            tryRes,
            'Belt Engine Units to Chemical Science',
            'Delivering Engine Units onto Chemical Science’s outer north belt.',
            true,
            zoneMap.runwayLogisticsAvoid
          );
      if (!outAdj && !toBlueBelt) {
        engFailReason = 'Could not route Engine Unit belt to Chemical Science wing.';
        continue;
      }

      const powBridge = planPowerLink(
        engine,
        tryPow,
        { gx: powPort.gx, gz: powPort.gz },
        tryRes,
        'Engine Cell Pole',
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
      registerStampZone(zoneMap, candInst, 'science_wing', reserved, {
        id: 'science_blue_engine_planned',
        preferredBufferTiles: 6,
        reserveRunwayInHardSet: false,
      });
      chosenEngine = {
        actions: [
          ...stampBeltMachinesFirstThenBuildings(candInst),
          ...powBridge,
          ...ironTap.actions,
          ...coalActions,
        ],
        toBlueBelt,
      };
      break;
    }
  }
  if (!chosenEngine) {
    return {
      ok: false,
      plan: null,
      blockedReason: engFailReason,
    };
  }

  phases.push({
    id: 'science_blue_engine_units',
    title: 'Build Steel, Pipe & Engine Unit Cell',
    summary:
      'Smelt Steel and craft Pipes with direct insertion into Engine Units fed by Starter Iron Gears.',
    actions: chosenEngine.actions,
  });

  phases.push({
    id: 'science_blue_pack_wing',
    title: 'Automate Chemical (Blue) Science & Link Labs',
    summary:
      'Combine Engine Units, Advanced Circuits, and Sulfur into Chemical Science Packs and deliver all 4 colors to your Labs.',
    actions: [
      ...stampBeltMachinesFirstThenBuildings(chosenBluePack.inst),
      ...chosenBluePack.powerBridge,
      ...(chosenEngine.toBlueBelt ? [chosenEngine.toBlueBelt] : []),
      ...(chosenRedCircuit.toBlueBelt ? [chosenRedCircuit.toBlueBelt] : []),
      ...(chosenRefinery.sulfurBelt ? [chosenRefinery.sulfurBelt] : []),
      ...(chosenBluePack.toLabsBelt ? [chosenBluePack.toLabsBelt] : []),
      {
        kind: 'verify_science_labs',
        label: 'Verify Red, Green, Military & Chemical (Blue) Science in Labs',
        stage: 'all_four',
        requiredPacks: [
          'automation_science_pack',
          'logistic_science_pack',
          'military_science_pack',
          'chemical_science_pack',
        ],
        labAnchors,
        thought:
          'All four Science Packs (Red, Green, Military & Chemical Blue) are now buffered in your powered Labs — re-run Science anytime to scale Labs and bottlenecked wings in-place!',
      },
    ],
  });

  const labPorts = detectLabArrayPortsFromEngine(engine, labAnchors);

  return {
    ok: true,
    plan: {
      stage: 'blue_science_wing',
      phases,
      labAnchors,
      labStampBounds: null,
      labMilitaryPort: labPorts.militaryPort,
      labBluePort,
      powerNodes,
      targetRatesPerMin: computeScienceTargetRates(),
    },
    blockedReason: null,
  };
}

// ============================================================================
// In-Place Infinite Scaling Planner (Labs + Bottlenecked Science Wings)
// ============================================================================

function traceBeltTail(engine: CapytorioFactoryEngine, startTile: GridCoord, dir: CapytorioDirection): GridCoord {
  let cur: GridCoord = { gx: startTile.gx, gz: startTile.gz };
  for (let step = 0; step < 64; step++) {
    const nx = cur.gx + CAPYTORIO_DIR_DX[dir];
    const nz = cur.gz + CAPYTORIO_DIR_DZ[dir];
    const nb = engine.getMachineAt(nx, nz);
    if (nb && nb.type === 'belt' && nb.dir === dir) {
      cur = { gx: nx, gz: nz };
    } else {
      break;
    }
  }
  return cur;
}

/**
 * Finds the exact `HubSymmetryTransform` that aligns `stamp` so its four (or two/three) belt ports
 * match the exact world positions & directions right past an existing row's downstream belt tails.
 */
function findExactSpliceTransform(
  engine: CapytorioFactoryEngine,
  stamp: TutorialStampSpec,
  anchorPortId: string,
  expectedPortTile: GridCoord,
  expectedPortDir: CapytorioDirection,
  verifyPortChecks: ReadonlyArray<{ portId: string; expectedTile: GridCoord; expectedDir: CapytorioDirection }>,
  reserved: ReadonlySet<string>
): InstantiatedTutorialStamp | null {
  const mirrors = stamp.allowMirror ? [false, true] : [false];
  for (let mi = 0; mi < mirrors.length; mi++) {
    const mirrorX = mirrors[mi];
    for (let rot = 0 as CapytorioDirection; rot < 4; rot = (rot + 1) as CapytorioDirection) {
      // Probe at origin (0,0) to measure the offset of anchorPortId, then shift origin directly onto expectedPortTile!
      const probeInst = instantiateTutorialStamp(stamp, 0, 0, rot, mirrorX);
      const probePort = probeInst.ports.find((p) => p.id === anchorPortId);
      if (!probePort || probePort.dir !== expectedPortDir) continue;

      const inst = instantiateTutorialStamp(
        stamp,
        expectedPortTile.gx - probePort.gx,
        expectedPortTile.gz - probePort.gz,
        rot,
        mirrorX
      );
      let allPortsMatch = true;
      for (let vi = 0; vi < verifyPortChecks.length; vi++) {
        const chk = verifyPortChecks[vi];
        const p = inst.ports.find((pp) => pp.id === chk.portId);
        if (
          !p ||
          p.gx !== chk.expectedTile.gx ||
          p.gz !== chk.expectedTile.gz ||
          p.dir !== chk.expectedDir
        ) {
          allPortsMatch = false;
          break;
        }
      }
      if (!allPortsMatch) continue;
      if (
        !isRectAvailable(
          engine,
          reserved,
          inst.bounds.gx,
          inst.bounds.gz,
          inst.bounds.width,
          inst.bounds.height
        )
      ) {
        continue;
      }
      return inst;
    }
  }
  return null;
}

function tryPlanScienceWingExtension(
  engine: CapytorioFactoryEngine,
  recipeId: CapytorioRecipeId,
  extStamp: TutorialStampSpec,
  inPortIdA: string,
  inPortIdB: string,
  outPortId: string,
  reserved: Set<string>,
  powerNodes: PlannedPowerNode[],
  poleBudget: TutorialPoleBudget,
  wingLabel: string
): { actions: ScienceTutorialAction[]; extended: boolean } {
  const assemblers: CapytorioMachine[] = [];
  for (const m of engine.machines.values()) {
    if (m.type === 'assembler' && m.recipeId === recipeId) {
      assemblers.push(m);
    }
  }
  if (assemblers.length === 0) return { actions: [], extended: false };

  // Find an input belt & output belt adjacent to one of these assemblers (standard inserter reach 1)
  let inBeltInner: CapytorioMachine | null = null;
  let inBeltOuter: CapytorioMachine | null = null;
  let outBelt: CapytorioMachine | null = null;

  for (let i = 0; i < assemblers.length && (!inBeltInner || !outBelt); i++) {
    const a = assemblers[i];
    for (let dx = -1; dx <= 3; dx++) {
      for (let dz = -1; dz <= 3; dz++) {
        if (dx >= 0 && dx < 3 && dz >= 0 && dz < 3) continue;
        const ins = engine.getMachineAt(a.gx + dx, a.gz + dz);
        if (!ins || ins.type !== 'inserter') continue;
        const isLong = ins.variantItemId === 'long_handed_inserter';
        const reach = isLong ? 2 : 1;
        const pickX = ins.gx - CAPYTORIO_DIR_DX[ins.dir] * reach;
        const pickZ = ins.gz - CAPYTORIO_DIR_DZ[ins.dir] * reach;
        const dropX = ins.gx + CAPYTORIO_DIR_DX[ins.dir] * reach;
        const dropZ = ins.gz + CAPYTORIO_DIR_DZ[ins.dir] * reach;

        const dropsIntoA = dropX >= a.gx && dropX < a.gx + 3 && dropZ >= a.gz && dropZ < a.gz + 3;
        const picksFromA = pickX >= a.gx && pickX < a.gx + 3 && pickZ >= a.gz && pickZ < a.gz + 3;

        if (dropsIntoA && !isLong && !inBeltInner) {
          const b = engine.getMachineAt(pickX, pickZ);
          if (b && b.type === 'belt') {
            inBeltInner = b;
            const ob = engine.getMachineAt(
              pickX - CAPYTORIO_DIR_DX[ins.dir],
              pickZ - CAPYTORIO_DIR_DZ[ins.dir]
            );
            if (ob && ob.type === 'belt' && ob.dir === b.dir) {
              inBeltOuter = ob;
            }
          }
        } else if (picksFromA && !isLong && !outBelt) {
          const b = engine.getMachineAt(dropX, dropZ);
          if (b && b.type === 'belt') {
            outBelt = b;
          }
        }
      }
    }
  }

  const isSingleMixedInput = inPortIdA === inPortIdB;
  if (!inBeltInner || (!isSingleMixedInput && !inBeltOuter) || !outBelt) {
    return { actions: [], extended: false };
  }

  const flowDir = inBeltInner.dir;
  const tailInner = traceBeltTail(engine, { gx: inBeltInner.gx, gz: inBeltInner.gz }, flowDir);
  const tailOuter =
    !isSingleMixedInput && inBeltOuter
      ? traceBeltTail(engine, { gx: inBeltOuter.gx, gz: inBeltOuter.gz }, flowDir)
      : null;

  const nextInner: GridCoord = {
    gx: tailInner.gx + CAPYTORIO_DIR_DX[flowDir],
    gz: tailInner.gz + CAPYTORIO_DIR_DZ[flowDir],
  };
  const nextOuter: GridCoord | null = tailOuter
    ? {
        gx: tailOuter.gx + CAPYTORIO_DIR_DX[flowDir],
        gz: tailOuter.gz + CAPYTORIO_DIR_DZ[flowDir],
      }
    : null;

  // For head-drained wings, output belt flows OPPOSITE flowDir, so its tail (upstream start) aligns with tailInner!
  const outExpectedDir = (((flowDir + 2) & 3) as CapytorioDirection);
  const outTailOffsetX = outBelt.gx - inBeltInner.gx;
  const outTailOffsetZ = outBelt.gz - inBeltInner.gz;
  // Project along perpendicular axis to find the output belt tile at the exact splice column
  const perpX = flowDir === 1 || flowDir === 3 ? 0 : outTailOffsetX;
  const perpZ = flowDir === 0 || flowDir === 2 ? 0 : outTailOffsetZ;
  const nextOut: GridCoord = {
    gx: nextInner.gx + perpX,
    gz: nextInner.gz + perpZ,
  };

  const extraChecks: Array<{ portId: string; expectedTile: GridCoord; expectedDir: CapytorioDirection }> = [];
  if (!isSingleMixedInput && nextOuter) {
    extraChecks.push({ portId: inPortIdA, expectedTile: nextOuter, expectedDir: flowDir });
  }
  extraChecks.push({ portId: outPortId, expectedTile: nextOut, expectedDir: outExpectedDir });

  const inst = findExactSpliceTransform(
    engine,
    extStamp,
    inPortIdB,
    nextInner,
    flowDir,
    extraChecks,
    reserved
  );
  if (!inst) return { actions: [], extended: false };

  reserveInstantiatedStamp(reserved, inst, false);
  const powPort = getPort(inst, 'power_in');
  const powBridge = planPowerLink(
    engine,
    powerNodes,
    { gx: powPort.gx, gz: powPort.gz },
    reserved,
    `${wingLabel} Ext Pole`,
    poleBudget
  );
  appendStampPowerNodes(powerNodes, inst);
  return {
    extended: true,
    actions: [...stampBeltMachinesFirstThenBuildings(inst), ...powBridge],
  };
}

/**
 * Plans in-place infinite expansion when the player re-runs Science & Labs after Red, Green,
 * Military, and Chemical (Blue) Science are already online:
 * 1. Audits live production ratios via `auditFactoryBottlenecks` targeting `+2` Labs.
 * 2. Splices `SCIENCE_LAB_EXTENSION_STAMP` (+2 Labs + combined Red+Green, Military, and Blue belt continuations + poles)
 *    directly onto the existing Lab Array's protected expansion runway (`4 -> 6 -> 8 -> 10...` Labs!).
 * 3. Splices repeatable extension slices onto any bottlenecked head-fed Science Wing(s)
 *    along their protected tail runways!
 */
export function planScienceInPlaceExpansionForEngine(
  engine: CapytorioFactoryEngine
): ScienceTutorialPlanResult {
  const readiness = inspectScienceFactoryReadiness(engine);
  const zoneMap: FactoryZoneMap = detectLiveFactoryZones(engine);
  // Start with empty reserved set (we want to build INTO our own reserved runways, not block ourselves!)
  const reserved = new Set<string>();
  const powerNodes = collectExistingPowerNodes(engine);
  const poleBudget = createTutorialPoleBudget(engine);

  // Reserve ONLY foreign district runways (e.g., Coal Power & Starter Smelters) so Science scaling never invades them!
  for (let i = 0; i < zoneMap.zones.length; i++) {
    const z = zoneMap.zones[i];
    if (z.kind !== 'science_labs' && z.kind !== 'science_wing' && z.expansionRunway) {
      reserveRect(
        reserved,
        z.expansionRunway.gx,
        z.expansionRunway.gz,
        z.expansionRunway.width,
        z.expansionRunway.height
      );
    }
  }

  const existingLabAnchors: GridCoord[] = [];
  for (const m of engine.machines.values()) {
    if (m.type === 'lab') existingLabAnchors.push({ gx: m.gx, gz: m.gz });
  }
  const labPorts = detectLabArrayPortsFromEngine(engine, existingLabAnchors);

  // Run DAG bottleneck audit targeting the next +2 Lab tier
  const targetLabs = Math.max(6, readiness.existingLabCount + 2);
  const targetRatePerSec = (targetLabs / 4) * 0.12;
  const audit = auditFactoryBottlenecks(
    engine,
    [
      { itemId: 'automation_science_pack', ratePerSec: targetRatePerSec },
      { itemId: 'logistic_science_pack', ratePerSec: targetRatePerSec },
      { itemId: 'military_science_pack', ratePerSec: targetRatePerSec },
      { itemId: 'chemical_science_pack', ratePerSec: targetRatePerSec },
    ],
    { assemblerVariant: 'assembling_machine_1' }
  );

  const phases: ScienceTutorialPhase[] = [];
  const allLabAnchors: GridCoord[] = [...existingLabAnchors];

  // 1. Splice +2 Labs onto the downstream end of the existing Lab Array along its protected runway
  if (labPorts.greenPort && labPorts.militaryPort && labPorts.bluePort) {
    const flowDir = labPorts.flowDir;
    const greenTail = traceBeltTail(engine, labPorts.greenPort, flowDir);
    const milTail = traceBeltTail(engine, labPorts.militaryPort, flowDir);
    const blueTail = traceBeltTail(engine, labPorts.bluePort, flowDir);

    const nextGreen = { gx: greenTail.gx + CAPYTORIO_DIR_DX[flowDir], gz: greenTail.gz + CAPYTORIO_DIR_DZ[flowDir] };
    const nextMil = { gx: milTail.gx + CAPYTORIO_DIR_DX[flowDir], gz: milTail.gz + CAPYTORIO_DIR_DZ[flowDir] };
    const nextBlue = { gx: blueTail.gx + CAPYTORIO_DIR_DX[flowDir], gz: blueTail.gz + CAPYTORIO_DIR_DZ[flowDir] };

    const eightPackExt = labPorts.purpleYellowPort
      ? synthesizeLabArrayBay(4, resolveBayGenerationPolicy(engine)).extensionStamp
      : null;
    const labExtInst =
      (eightPackExt
        ? findExactSpliceTransform(
            engine,
            eightPackExt,
            'red_green_in',
            nextGreen,
            flowDir,
            [
              { portId: 'military_in', expectedTile: nextMil, expectedDir: flowDir },
              { portId: 'blue_in', expectedTile: nextBlue, expectedDir: flowDir },
            ],
            reserved
          )
        : null) ??
      findExactSpliceTransform(
        engine,
        SCIENCE_LAB_EXTENSION_STAMP,
        'green_in',
        nextGreen,
        flowDir,
        [
          { portId: 'military_in', expectedTile: nextMil, expectedDir: flowDir },
          { portId: 'blue_in', expectedTile: nextBlue, expectedDir: flowDir },
        ],
        reserved
      );

    if (labExtInst) {
      reserveInstantiatedStamp(reserved, labExtInst, false);
      const powPort = getPort(labExtInst, 'power_in');
      const powBridge = planPowerLink(
        engine,
        powerNodes,
        { gx: powPort.gx, gz: powPort.gz },
        reserved,
        'Expanded Lab Pole',
        poleBudget
      );
      appendStampPowerNodes(powerNodes, labExtInst);
      for (const m of labExtInst.machines) {
        if (m.machineType === 'lab') {
          allLabAnchors.push({ gx: m.gx, gz: m.gz });
        }
      }
      phases.push({
        id: 'science_expand_labs',
        title: `Expand Research Labs (${readiness.existingLabCount} -> ${allLabAnchors.length})`,
        summary:
          'Splice 2 additional powered Labs directly onto the protected Lab runway — combined Red+Green, Military, and Blue science belts extend seamlessly.',
        actions: [...stampBeltMachinesFirstThenBuildings(labExtInst), ...powBridge],
      });
    }
  }

  // 2. Extend bottlenecked head-fed Science Wing(s) in-place along their open tail runways
  const underProvisionedRecipes = new Set<CapytorioRecipeId>();
  for (let i = 0; i < audit.findings.length; i++) {
    const f = audit.findings[i];
    if (f.recipeId && (f.kind === 'under_provisioned_stage' || f.kind === 'missing_producer')) {
      underProvisionedRecipes.add(f.recipeId);
    }
  }

  const wingSpecs: Array<{
    recipeId: CapytorioRecipeId;
    stamp: TutorialStampSpec;
    inA: string;
    inB: string;
    outId: string;
    label: string;
    existingCount: number;
  }> = [
    {
      recipeId: 'chemical_science_pack',
      stamp: BLUE_SCIENCE_PACK_EXTENSION_STAMP,
      inA: 'engine_in',
      inB: 'red_circuit_in',
      outId: 'blue_out',
      label: 'Chemical (Blue) Science',
      existingCount: readiness.existingBlueAssemblerCount,
    },
    {
      recipeId: 'logistic_science_pack',
      stamp: GREEN_SCIENCE_WING_EXTENSION_STAMP,
      inA: 'mixed_in',
      inB: 'mixed_in',
      outId: 'green_out',
      label: 'Green Science',
      existingCount: readiness.existingGreenAssemblerCount,
    },
    {
      recipeId: 'automation_science_pack',
      stamp: RED_SCIENCE_WING_EXTENSION_STAMP,
      inA: 'mixed_in',
      inB: 'mixed_in',
      outId: 'red_out',
      label: 'Red Science',
      existingCount: readiness.existingRedAssemblerCount,
    },
    {
      recipeId: 'military_science_pack',
      stamp: MILITARY_SCIENCE_PACK_EXTENSION_STAMP,
      inA: 'piercing_in',
      inB: 'grenade_in',
      outId: 'military_out',
      label: 'Military Science',
      existingCount: readiness.existingMilitaryAssemblerCount,
    },
  ];

  // Prioritize bottlenecked wings (or lowest assembler count if none flagged)
  wingSpecs.sort((a, b) => {
    const aBot = underProvisionedRecipes.has(a.recipeId) ? 0 : 1;
    const bBot = underProvisionedRecipes.has(b.recipeId) ? 0 : 1;
    return aBot - bBot || a.existingCount - b.existingCount;
  });

  let wingsExtended = 0;
  for (let i = 0; i < wingSpecs.length && wingsExtended < 2; i++) {
    const w = wingSpecs[i];
    if (wingsExtended > 0 && !underProvisionedRecipes.has(w.recipeId)) break;
    const ext = tryPlanScienceWingExtension(
      engine,
      w.recipeId,
      w.stamp,
      w.inA,
      w.inB,
      w.outId,
      reserved,
      powerNodes,
      poleBudget,
      w.label
    );
    if (ext.extended) {
      wingsExtended++;
      phases.push({
        id: `science_expand_${w.recipeId}`,
        title: `Double ${w.label} Wing In-Place`,
        summary: `Splice 2 additional ${w.label} assemblers directly onto the wing’s protected runway to relieve bottlenecked throughput.`,
        actions: ext.actions,
      });
    }
  }

  if (phases.length === 0) {
    return {
      ok: false,
      plan: null,
      blockedReason:
        'Science Lab and Wing runways are currently blocked or at maximum local extension; clear space past the Lab tail to expand further.',
    };
  }

  phases[phases.length - 1].actions.push({
    kind: 'verify_science_labs',
    label: `Verify all 4 Science Packs feeding ${allLabAnchors.length} Labs`,
    stage: 'all_four',
    requiredPacks: [
      'automation_science_pack',
      'logistic_science_pack',
      'military_science_pack',
      'chemical_science_pack',
    ],
    labAnchors: allLabAnchors,
    thought:
      'In-place Science expansion online — Labs and bottlenecked wings scaled cleanly without laying a single redundant trunk belt!',
  });

  return {
    ok: true,
    plan: {
      stage: 'expand_in_place',
      phases,
      labAnchors: allLabAnchors,
      labStampBounds: null,
      labMilitaryPort: labPorts.militaryPort,
      labBluePort: labPorts.bluePort,
      powerNodes,
      targetRatesPerMin: computeScienceTargetRates(),
    },
    blockedReason: null,
  };
}
