// Pure Deterministic Spatial Planner for the Capytorio Science & Labs Autopilot Tutorial
// Expands an existing Starter Factory (or runs after Starter auto-bootstrap) to automate
// Red (Automation), Green (Logistic), and Military science packs feeding a powered 4-Lab array.
// Zero Three.js dependencies — 100% unit-testable via node:test across any Nauvis map seed.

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
} from '../CapytorioData';
import type { CapytorioFactoryEngine, CapytorioMachine } from '../CapytorioFactoryEngine';
import { doesFootprintOverlapSupplyBounds } from './CapytorioElectricNetwork';
import {
  CAPYTORIO_DIR_DX,
  CAPYTORIO_DIR_DZ,
  computeMachineFrontEjectTile,
} from './CapytorioLogisticsMath';
import { sampleCapytorioBaseResource } from './CapytorioTerrainGen';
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
  computeMachineSizeForDir,
  isRectAvailable,
  isTileAvailable,
  manhattan,
  reserveRect,
  tileKey,
  type GridCoord,
  type PlannedAdoptExisting,
  type PlannedBeltDrag,
  type PlannedMachineBuild,
  type PlannedVerifyOutput,
} from './CapytorioTutorialSpatialCore';
import {
  getMainGridNodes,
  reserveBeltTunnelSpans,
  routeBeltWithTunnels,
} from './CapytorioTutorialRouters';
import {
  reserveInstantiatedStamp,
  type InstantiatedTutorialStamp,
  type ResolvedStampPort,
  type StampAnchorTarget,
  type TutorialStampMachineEntry,
  type TutorialStampSpec,
} from './CapytorioTutorialStampEngine';
import {
  DEFAULT_MODULE_CLEARANCE_TILES,
  detectLiveFactoryZones,
  registerStampZone,
  searchSpacedStampPlacements,
  type FactoryZoneMap,
} from './CapytorioTutorialZonePlanner';
import { solveProductionDag } from './CapytorioRecipeDagSolver';

export const MILITARY_SCIENCE_PREREQ_TECHS: readonly CapytorioTechId[] = [
  'stone_wall',
  'military',
  'steel_processing',
  'military_2',
  'military_science_pack',
] as const;

export const SCIENCE_LAB_TARGET_COUNT = 4;

export interface ScienceMilitaryTechGateAction {
  kind: 'await_military_tech';
  label: string;
  requiredTechs: readonly CapytorioTechId[];
  thought: string;
}

export interface ScienceVerifyLabsAction {
  kind: 'verify_science_labs';
  label: string;
  stage: 'red_green' | 'all_three';
  requiredPacks: readonly CapytorioItemId[];
  labAnchors: GridCoord[];
  thought: string;
}

export type ScienceTutorialAction =
  | PlannedAdoptExisting
  | PlannedMachineBuild
  | PlannedBeltDrag
  | PlannedVerifyOutput
  | ScienceMilitaryTechGateAction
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
  missingMilitaryTechs: CapytorioTechId[];
  militaryTechReady: boolean;
  factoryCenter: GridCoord;
}

export interface ScienceTutorialPlan {
  stage: 'red_green_labs' | 'military_wing';
  phases: ScienceTutorialPhase[];
  labAnchors: GridCoord[];
  labStampBounds: { gx: number; gz: number; width: number; height: number } | null;
  labMilitaryPort: ResolvedStampPort | null;
  powerNodes: PlannedPowerNode[];
  targetRatesPerMin: {
    red: number;
    green: number;
    military: number;
  };
}

export interface ScienceTutorialPlanResult {
  ok: boolean;
  plan: ScienceTutorialPlan | null;
  blockedReason: string | null;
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
 * 12x8 double-sided 4-Lab Research Array:
 * - Row 0: Red Science Belt (East) -> long-handed inserters at Row 2 (reach 2 -> Lab Row 4)
 * - Row 1: Green Science Belt (East) -> standard inserters at Row 2 (reach 1 -> Lab Row 3)
 * - Rows 3..5: 4 Labs (3x3 each at lx=0,3,6,9)
 * - Row 6: North-facing standard inserters (reach 1: Row 7 Military Belt -> Lab Row 5)
 * - Row 7: Military Science Belt (East)
 * - Poles at (2,2), (8,2), (2,6), (8,6) guarantee 100% power coverage and wire links <= 6 tiles.
 */
export const SCIENCE_LAB_ARRAY_STAMP: TutorialStampSpec = {
  id: 'science_lab_array_4',
  name: '4-Lab Dual-Corridor Research Array',
  width: 12,
  height: 8,
  allowMirror: true,
  entries: [
    ...buildBeltRowEntries(0, 11, 0, 1, 'Red Science Lab Belt'),
    ...buildBeltRowEntries(0, 11, 1, 1, 'Green Science Lab Belt'),
    {
      machineType: 'lab',
      toolId: 'lab',
      lx: 0,
      lz: 3,
      dir: 0,
      label: 'Research Lab #1',
      thought: 'Labs consume Red, Green, and Military science packs from separate belts so researching any tech never stalls other colors.',
    },
    { machineType: 'lab', toolId: 'lab', lx: 3, lz: 3, dir: 0, label: 'Research Lab #2' },
    { machineType: 'lab', toolId: 'lab', lx: 6, lz: 3, dir: 0, label: 'Research Lab #3' },
    { machineType: 'lab', toolId: 'lab', lx: 9, lz: 3, dir: 0, label: 'Research Lab #4' },
    // North Red (long-handed reach 2: z=0 -> z=4) & Green (reach 1: z=1 -> z=3) inserters
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 0, lz: 2, dir: 2, label: 'Lab #1 Red Inserter' },
    { machineType: 'inserter', toolId: 'inserter', lx: 1, lz: 2, dir: 2, label: 'Lab #1 Green Inserter' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 2, lz: 2, dir: 0, label: 'Lab Array North Pole W' },
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 3, lz: 2, dir: 2, label: 'Lab #2 Red Inserter' },
    { machineType: 'inserter', toolId: 'inserter', lx: 4, lz: 2, dir: 2, label: 'Lab #2 Green Inserter' },
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 6, lz: 2, dir: 2, label: 'Lab #3 Red Inserter' },
    { machineType: 'inserter', toolId: 'inserter', lx: 7, lz: 2, dir: 2, label: 'Lab #3 Green Inserter' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 8, lz: 2, dir: 0, label: 'Lab Array North Pole E' },
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 9, lz: 2, dir: 2, label: 'Lab #4 Red Inserter' },
    { machineType: 'inserter', toolId: 'inserter', lx: 10, lz: 2, dir: 2, label: 'Lab #4 Green Inserter' },
    // South Military inserters (reach 1: z=7 -> z=5) & poles
    ...buildBeltRowEntries(0, 11, 7, 1, 'Military Science Lab Belt'),
    { machineType: 'inserter', toolId: 'inserter', lx: 1, lz: 6, dir: 0, label: 'Lab #1 Military Inserter' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 2, lz: 6, dir: 0, label: 'Lab Array South Pole W' },
    { machineType: 'inserter', toolId: 'inserter', lx: 4, lz: 6, dir: 0, label: 'Lab #2 Military Inserter' },
    { machineType: 'inserter', toolId: 'inserter', lx: 7, lz: 6, dir: 0, label: 'Lab #3 Military Inserter' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 8, lz: 6, dir: 0, label: 'Lab Array South Pole E' },
    { machineType: 'inserter', toolId: 'inserter', lx: 10, lz: 6, dir: 0, label: 'Lab #4 Military Inserter' },
  ],
  ports: [
    { id: 'red_in', kind: 'belt', flow: 'input', lx: 0, lz: 0, dir: 1, resourceTag: 'automation_science_pack' },
    { id: 'green_in', kind: 'belt', flow: 'input', lx: 0, lz: 1, dir: 1, resourceTag: 'logistic_science_pack' },
    { id: 'military_in', kind: 'belt', flow: 'input', lx: 0, lz: 7, dir: 1, resourceTag: 'military_science_pack' },
    { id: 'power_in', kind: 'power', flow: 'bidirectional', lx: 2, lz: 2, dir: 0 },
  ],
  expansionRunway: { lx: 12, lz: 0, width: 12, height: 8, required: false },
};

/**
 * 6x8 Two-Assembler Red Science (Automation science pack) Wing:
 * - Row 0: Copper Plate Belt -> long-handed inserters at Row 2
 * - Row 1: Iron Gear Belt -> standard inserters at Row 2
 * - Rows 3..5: 2 Assemblers crafting `automation_science_pack`
 * - Row 6: Output inserters -> Row 7 Red Science Output Belt (exits East at (5,7))
 */
export const RED_SCIENCE_WING_STAMP: TutorialStampSpec = {
  id: 'science_red_wing',
  name: 'Automation (Red) Science Wing',
  width: 6,
  height: 8,
  allowMirror: true,
  entries: [
    ...buildBeltRowEntries(0, 5, 0, 1, 'Red Science Copper Belt'),
    ...buildBeltRowEntries(0, 5, 1, 1, 'Red Science Gear Belt'),
    {
      machineType: 'assembler',
      toolId: 'assembling_machine_1',
      lx: 0,
      lz: 3,
      dir: 0,
      label: 'Red Science Assembler #1',
      recipeId: 'automation_science_pack',
      thought: 'Two Automation Science assemblers turn Copper Plates and Iron Gears into steady Red Science packs.',
    },
    {
      machineType: 'assembler',
      toolId: 'assembling_machine_1',
      lx: 3,
      lz: 3,
      dir: 0,
      label: 'Red Science Assembler #2',
      recipeId: 'automation_science_pack',
    },
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 0, lz: 2, dir: 2, label: 'Red #1 Copper Inserter' },
    { machineType: 'inserter', toolId: 'inserter', lx: 1, lz: 2, dir: 2, label: 'Red #1 Gear Inserter' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 2, lz: 2, dir: 0, label: 'Red Wing North Pole' },
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 3, lz: 2, dir: 2, label: 'Red #2 Copper Inserter' },
    { machineType: 'inserter', toolId: 'inserter', lx: 4, lz: 2, dir: 2, label: 'Red #2 Gear Inserter' },
    { machineType: 'inserter', toolId: 'inserter', lx: 1, lz: 6, dir: 2, label: 'Red #1 Output Inserter' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 2, lz: 6, dir: 0, label: 'Red Wing South Pole' },
    { machineType: 'inserter', toolId: 'inserter', lx: 4, lz: 6, dir: 2, label: 'Red #2 Output Inserter' },
    ...buildBeltRowEntries(0, 5, 7, 1, 'Red Science Output Belt'),
  ],
  ports: [
    { id: 'copper_in', kind: 'belt', flow: 'input', lx: 0, lz: 0, dir: 1, resourceTag: 'copper_plate' },
    { id: 'gear_in', kind: 'belt', flow: 'input', lx: 0, lz: 1, dir: 1, resourceTag: 'iron_gear_wheel' },
    { id: 'red_out', kind: 'belt', flow: 'output', lx: 5, lz: 7, dir: 1, resourceTag: 'automation_science_pack' },
    { id: 'power_in', kind: 'power', flow: 'bidirectional', lx: 2, lz: 2, dir: 0 },
  ],
  expansionRunway: { lx: 6, lz: 0, width: 6, height: 8, required: false },
};

/**
 * 6x8 Two-Assembler Green Science (Logistic science pack) Wing:
 * - Row 0: Transport Belt Input Belt -> long-handed inserters at Row 2
 * - Row 1: Inserter Input Belt -> standard inserters at Row 2
 * - Rows 3..5: 2 Assemblers crafting `logistic_science_pack`
 * - Row 6: Output inserters -> Row 7 Green Science Output Belt (exits East at (5,7))
 */
export const GREEN_SCIENCE_WING_STAMP: TutorialStampSpec = {
  id: 'science_green_wing',
  name: 'Logistic (Green) Science Wing',
  width: 6,
  height: 8,
  allowMirror: true,
  entries: [
    ...buildBeltRowEntries(0, 5, 0, 1, 'Green Science Belt Input'),
    ...buildBeltRowEntries(0, 5, 1, 1, 'Green Science Inserter Input'),
    {
      machineType: 'assembler',
      toolId: 'assembling_machine_1',
      lx: 0,
      lz: 3,
      dir: 0,
      label: 'Green Science Assembler #1',
      recipeId: 'logistic_science_pack',
      thought: 'Tapping Transport Belts and Inserters directly from our Starter Mall automates Green Science with zero wasted work.',
    },
    {
      machineType: 'assembler',
      toolId: 'assembling_machine_1',
      lx: 3,
      lz: 3,
      dir: 0,
      label: 'Green Science Assembler #2',
      recipeId: 'logistic_science_pack',
    },
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 0, lz: 2, dir: 2, label: 'Green #1 Belt Inserter' },
    { machineType: 'inserter', toolId: 'inserter', lx: 1, lz: 2, dir: 2, label: 'Green #1 Ins Input' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 2, lz: 2, dir: 0, label: 'Green Wing North Pole' },
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 3, lz: 2, dir: 2, label: 'Green #2 Belt Inserter' },
    { machineType: 'inserter', toolId: 'inserter', lx: 4, lz: 2, dir: 2, label: 'Green #2 Ins Input' },
    { machineType: 'inserter', toolId: 'inserter', lx: 1, lz: 6, dir: 2, label: 'Green #1 Output Inserter' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 2, lz: 6, dir: 0, label: 'Green Wing South Pole' },
    { machineType: 'inserter', toolId: 'inserter', lx: 4, lz: 6, dir: 2, label: 'Green #2 Output Inserter' },
    ...buildBeltRowEntries(0, 5, 7, 1, 'Green Science Output Belt'),
  ],
  ports: [
    { id: 'belt_in', kind: 'belt', flow: 'input', lx: 0, lz: 0, dir: 1, resourceTag: 'transport_belt' },
    { id: 'inserter_in', kind: 'belt', flow: 'input', lx: 0, lz: 1, dir: 1, resourceTag: 'inserter' },
    { id: 'green_out', kind: 'belt', flow: 'output', lx: 5, lz: 7, dir: 1, resourceTag: 'logistic_science_pack' },
    { id: 'power_in', kind: 'power', flow: 'bidirectional', lx: 2, lz: 2, dir: 0 },
  ],
  expansionRunway: { lx: 6, lz: 0, width: 6, height: 8, required: false },
};

/**
 * 10x9 Direct-Insertion Steel + Firearm -> Piercing Rounds Cell:
 * - Row 0 (lx 0..9, dir=3 West): Iron Plate Belt enters East (9,0) -> feeds slow Steel Furnace (8,3) FIRST,
 *   then flows West to Firearm Assembler (0,3) so Firearm Magazine can never starve Steel smelting!
 * - Row 1 (lx 0..9, dir=1 East): Coal Belt enters West (0,1) on the opposite end -> fuels Steel Furnace (8,3)
 * - Steel Furnace (8,3) -> direct inserter (7,3) -> Piercing Assembler (4,3)
 * - Firearm Assembler (0,3) -> direct inserter (3,3) -> Piercing Assembler (4,3)
 * - Row 8 (lx 0..6, dir=1 East): Copper Plate Belt -> long-handed inserter (4,6) -> Piercing Assembler (4,3)
 * - Row 7 (lx 5..9, dir=1 East): Piercing Rounds Output Belt (exits East at (9,7))
 */
export const MILITARY_STEEL_AMMO_STAMP: TutorialStampSpec = {
  id: 'science_military_steel_ammo',
  name: 'Steel & Piercing Rounds Cell',
  width: 10,
  height: 9,
  allowMirror: true,
  entries: [
    ...buildBeltRowEntries(0, 9, 0, 3, 'Ammo Iron Plate Belt'),
    ...buildBeltRowEntries(0, 9, 1, 1, 'Steel Furnace Coal Belt'),
    {
      machineType: 'assembler',
      toolId: 'assembling_machine_1',
      lx: 0,
      lz: 3,
      dir: 0,
      label: 'Firearm Magazine Assembler',
      recipeId: 'firearm_magazine',
    },
    {
      machineType: 'assembler',
      toolId: 'assembling_machine_1',
      lx: 4,
      lz: 3,
      dir: 0,
      label: 'Piercing Rounds Assembler',
      recipeId: 'piercing_rounds_magazine',
    },
    {
      machineType: 'furnace',
      toolId: 'stone_furnace',
      lx: 8,
      lz: 3,
      dir: 0,
      label: 'Steel Smelting Furnace',
      thought: 'Smelting Iron Plates a second time produces Steel Plates — direct-inserting them straight into Piercing Rounds saves belt clutter.',
    },
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 1, lz: 2, dir: 2, label: 'Firearm Iron Inserter' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 2, lz: 2, dir: 0, label: 'Ammo Cell Pole W' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 7, lz: 2, dir: 0, label: 'Ammo Cell Pole E' },
    { machineType: 'inserter', toolId: 'inserter', lx: 8, lz: 2, dir: 2, label: 'Steel Furnace Coal Inserter' },
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 9, lz: 2, dir: 2, label: 'Steel Furnace Iron Inserter' },
    { machineType: 'inserter', toolId: 'inserter', lx: 3, lz: 3, dir: 1, label: 'Firearm -> Piercing Direct Inserter' },
    { machineType: 'inserter', toolId: 'inserter', lx: 7, lz: 3, dir: 3, label: 'Steel -> Piercing Direct Inserter' },
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 4, lz: 6, dir: 0, label: 'Piercing Copper Inserter' },
    { machineType: 'inserter', toolId: 'inserter', lx: 5, lz: 6, dir: 2, label: 'Piercing Output Inserter' },
    { machineType: 'chest', toolId: 'small_electric_pole', lx: 6, lz: 6, dir: 0, label: 'Ammo Cell Pole S' },
    ...buildBeltRowEntries(5, 9, 7, 1, 'Piercing Rounds Output Belt'),
    ...buildBeltRowEntries(0, 6, 8, 1, 'Piercing Copper Input Belt'),
  ],
  ports: [
    { id: 'iron_in', kind: 'belt', flow: 'input', lx: 9, lz: 0, dir: 3, resourceTag: 'iron_plate' },
    { id: 'coal_in', kind: 'belt', flow: 'input', lx: 0, lz: 1, dir: 1, resourceTag: 'coal' },
    { id: 'copper_in', kind: 'belt', flow: 'input', lx: 0, lz: 8, dir: 1, resourceTag: 'copper_plate' },
    { id: 'piercing_out', kind: 'belt', flow: 'output', lx: 9, lz: 7, dir: 1, resourceTag: 'piercing_rounds_magazine' },
    { id: 'power_in', kind: 'power', flow: 'bidirectional', lx: 2, lz: 2, dir: 0 },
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
 * 6x9 Two-Assembler Military Science Wing (3 un-mixed ingredient belts + 1 output belt):
 * - Row 0: Piercing Rounds Belt -> long-handed inserters at Row 2
 * - Row 1: Grenade Belt -> standard inserters at Row 2
 * - Rows 3..5: 2 Assemblers crafting `military_science_pack` (2 packs / 10s each)
 * - Row 6: long-handed inserters (North: Row 8 Wall Belt -> Row 4) + standard output inserters (South -> Row 7)
 * - Row 7: Military Science Output Belt (exits East at (5,7))
 * - Row 8: Stone Wall Belt (enters East at (0,8))
 */
export const MILITARY_SCIENCE_PACK_STAMP: TutorialStampSpec = {
  id: 'science_military_pack_wing',
  name: 'Military Science Wing',
  width: 6,
  height: 9,
  allowMirror: true,
  entries: [
    ...buildBeltRowEntries(0, 5, 0, 3, 'Military Piercing Input Belt'),
    ...buildBeltRowEntries(0, 5, 1, 1, 'Military Grenade Input Belt'),
    {
      machineType: 'assembler',
      toolId: 'assembling_machine_1',
      lx: 0,
      lz: 3,
      dir: 0,
      label: 'Military Science Assembler #1',
      recipeId: 'military_science_pack',
      thought: 'Each Military Science craft yields 2 packs from Piercing Rounds, Grenades, and Walls — routed onto the Labs’ dedicated south belt.',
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
    ...buildBeltRowEntries(0, 5, 7, 1, 'Military Science Output Belt'),
    ...buildBeltRowEntries(0, 5, 8, 1, 'Military Wall Input Belt'),
  ],
  ports: [
    { id: 'piercing_in', kind: 'belt', flow: 'input', lx: 5, lz: 0, dir: 3, resourceTag: 'piercing_rounds_magazine' },
    { id: 'grenade_in', kind: 'belt', flow: 'input', lx: 0, lz: 1, dir: 1, resourceTag: 'grenade' },
    { id: 'wall_in', kind: 'belt', flow: 'input', lx: 0, lz: 8, dir: 1, resourceTag: 'stone_wall' },
    { id: 'military_out', kind: 'belt', flow: 'output', lx: 5, lz: 7, dir: 1, resourceTag: 'military_science_pack' },
    { id: 'power_in', kind: 'power', flow: 'bidirectional', lx: 2, lz: 2, dir: 0 },
  ],
  expansionRunway: { lx: 6, lz: 0, width: 6, height: 9, required: false },
};

// ============================================================================
// Live Factory Inspection & Producer Tapping
// ============================================================================

function getPort(inst: InstantiatedTutorialStamp, portId: string): ResolvedStampPort {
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
    for (const k in m.inputBuffer) {
      const spec = getCapytorioSmeltSpec(k as CapytorioItemId);
      if (spec && spec.result === itemId) return true;
    }
    // Also detect furnace fed by an inserter picking ore/plates that smelt to itemId
    const fp = getMachineFootprintRect(m);
    for (let dx = -1; dx <= fp.w; dx++) {
      for (let dz = -1; dz <= fp.h; dz++) {
        if (dx >= 0 && dx < fp.w && dz >= 0 && dz < fp.h) continue;
        const nb = engine.getMachineAt(fp.gx + dx, fp.gz + dz);
        if (!nb || nb.type !== 'inserter') continue;
        const srcGx = nb.gx - CAPYTORIO_DIR_DX[nb.dir];
        const srcGz = nb.gz - CAPYTORIO_DIR_DZ[nb.dir];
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
        for (const k in srcM.inputBuffer) {
          const spec = getCapytorioSmeltSpec(k as CapytorioItemId);
          if (spec && spec.result === itemId) return true;
        }
      }
      if (srcM.type === 'belt' || srcM.type === 'splitter' || srcM.type === 'tunnel') {
        for (let bi = 0; bi < srcM.beltItems.length; bi++) {
          if (srcM.beltItems[bi].item === itemId) return true;
        }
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

  let sumX = 0;
  let sumZ = 0;
  let countCenter = 0;

  for (let i = 0; i < machines.length; i++) {
    const m = machines[i];
    if (m.type === 'lab' && (m.variantItemId ?? 'lab') === 'lab') {
      existingLabCount++;
    }
    if (m.type === 'assembler') {
      if (m.recipeId === 'automation_science_pack') existingRedAssemblerCount++;
      if (m.recipeId === 'logistic_science_pack') existingGreenAssemblerCount++;
      if (m.recipeId === 'military_science_pack') existingMilitaryAssemblerCount++;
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
    if (m.type === 'drill' && doesMachineProduceItem(engine, m, 'coal')) {
      hasCoalSupply = true;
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
    missingMilitaryTechs,
    militaryTechReady,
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
  const candidates: ProducerTapCandidate[] = [];

  for (let i = 0; i < machines.length; i++) {
    const m = machines[i];
    const isChest = isCapytorioStorageChest(m);
    const isBelt = m.type === 'belt';
    const isProducer =
      isChest || m.type === 'assembler' || m.type === 'furnace' || m.type === 'drill' || isBelt;
    if (!isProducer) continue;
    if (isBelt) {
      if (m.beltItems.length === 0) continue;
      let allMatch = true;
      for (let bi = 0; bi < m.beltItems.length; bi++) {
        if (m.beltItems[bi].item !== itemId) {
          allMatch = false;
          break;
        }
      }
      if (!allMatch) continue;
      // Also check immediate upstream belt tile so we never tap a sushi/mixed belt that momentarily holds one itemId
      const prevM = engine.getMachineAt(
        m.gx - CAPYTORIO_DIR_DX[m.dir],
        m.gz - CAPYTORIO_DIR_DZ[m.dir]
      );
      if (prevM && prevM.type === 'belt' && prevM.beltItems.length > 0) {
        let prevPure = true;
        for (let bi = 0; bi < prevM.beltItems.length; bi++) {
          if (prevM.beltItems[bi].item !== itemId) {
            prevPure = false;
            break;
          }
        }
        if (!prevPure) continue;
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
    const furnaceHasActivity =
      m.type === 'furnace' &&
      ((m.outputBuffer[itemId] ?? 0) > 0 || Object.keys(m.inputBuffer).length > 0);
    const basePriority =
      (isChest
        ? preferChestsFirst
          ? -100
          : -40
        : isBelt
          ? -60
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

      for (let f = 0; f < faceTiles.length; f++) {
        const ins = faceTiles[f];
        // 1. Standard reach-1 inserter right on the face
        const bStartGx = ins.gx + dx;
        const bStartGz = ins.gz + dz;
        if (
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
            score: basePriority + dist,
          });
        }

        // 2. Reach-2 long_handed_inserter on the face (for 2x2+ / 3x3+ buildings) jumping over a 1-tile perimeter belt
        if (depthAlongDir >= 2) {
          const longDropGx = ins.gx + dx * 2;
          const longDropGz = ins.gz + dz * 2;
          if (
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
              score: basePriority + 8 + dist,
            });
          }
        }

        // 3. Reach-2 long_handed_inserter standing 2 tiles out from the face (works even on 1x1 chests!)
        const farInsGx = ins.gx + dx;
        const farInsGz = ins.gz + dz;
        const farDropGx = farInsGx + dx * 2;
        const farDropGz = farInsGz + dz * 2;
        if (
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
            score: basePriority + 12 + longChestPenalty + dist,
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

/**
 * Fallback coal extractor if no existing Coal mine/chest tap is found on the map:
 * ranks open Electric Mining Drill placements on Coal patches near `nearTarget` and returns
 * the first candidate whose Coal belt actually routes cleanly to `targetPort`.
 */
function planFallbackCoalDrillAndBelt(
  engine: CapytorioFactoryEngine,
  targetPort: ResolvedStampPort,
  reserved: Set<string>,
  powerNodes: PlannedPowerNode[],
  poleLabelPrefix: string,
  beltLabel: string,
  beltThought: string,
  poleBudget?: TutorialPoleBudget
): { ok: true; actions: ScienceTutorialAction[] } | { ok: false; reason: string } {
  const candidates: CoalDrillCandidate[] = [];
  const nearTarget: GridCoord = { gx: targetPort.gx, gz: targetPort.gz };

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

  // Search around nearTarget first (coarse stride up to 110 tiles)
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

  // Try up to 24 spatially diverse candidates until belt routing succeeds cleanly
  const triedEjects = new Set<string>();
  const triedDrillCenters: GridCoord[] = [];
  let attempts = 0;
  for (let i = 0; i < candidates.length && attempts < 24; i++) {
    const c = candidates[i];
    const ejKey = tileKey(c.ejectGx, c.ejectGz);
    if (triedEjects.has(ejKey)) continue;
    // After first 6 closest attempts, require >= 4 tiles spacing from previously failed drill positions so we explore opposite sides of the patch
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
      beltThought
    );
    if (!drillBelt) continue;

    // Commit winning drill + pole + power link + belt to the real reserved & powerNodes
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
    const actions: ScienceTutorialAction[] = [
      {
        kind: 'place_machine',
        label: 'Military Coal Mining Drill',
        machineType: 'drill',
        toolId: 'electric_mining_drill',
        gx: c.gx,
        gz: c.gz,
        dir: c.dir,
        thought: 'A dedicated Electric Mining Drill on Coal supplies Grenade assembly and our Steel smelting furnace.',
      },
      {
        kind: 'place_machine',
        label: 'Military Coal Drill Pole',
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

function collectExistingPowerNodes(engine: CapytorioFactoryEngine): PlannedPowerNode[] {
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

function appendStampPowerNodes(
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

function planPowerLink(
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

function reserveStampPortAprons(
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
 * Verifies that belt ports on `inst` open into clear, non-dead-end dry tiles
 * (never into an existing machine/pole, already-reserved tile, or 1-tile walled pocket).
 */
function areStampBeltPortApronsOpen(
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
      const gx = p.gx + CAPYTORIO_DIR_DX[p.dir];
      const gz = p.gz + CAPYTORIO_DIR_DZ[p.dir];
      if (!hasOpenCorridor(gx, gz)) return false;
    } else if (!outputOnly && p.flow === 'input') {
      const inlineGx = p.gx - CAPYTORIO_DIR_DX[p.dir];
      const inlineGz = p.gz - CAPYTORIO_DIR_DZ[p.dir];
      if (!hasOpenCorridor(inlineGx, inlineGz)) return false;
    }
  }
  return true;
}

function isTilePoweredByNodes(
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

function ensureTilePowered(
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

function buildBeltDragAction(
  engine: CapytorioFactoryEngine,
  start: GridCoord,
  goal: GridCoord,
  goalEntryDir: CapytorioDirection,
  reserved: Set<string>,
  label: string,
  thought: string,
  allowGoalOccupied: boolean = true,
  softAvoidRunways?: ReadonlySet<string>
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
  if (!engine.canFootprintFit(start.gx, start.gz, 1, 1, undefined, false, false)) return null;
  const startKey = tileKey(start.gx, start.gz);

  for (let c = 0; c < approachCandidates.length; c++) {
    const cand = approachCandidates[c];
    if (!engine.canFootprintFit(cand.gx, cand.gz, 1, 1, undefined, false, false)) continue;
    const candKey = tileKey(cand.gx, cand.gz);
    // Side-loading approach tiles (c > 0) MUST NOT overwrite any already-reserved stamp tile or parallel port!
    if (c > 0 && reserved.has(candKey)) continue;
    // Temporarily release only `start` and the port's own inline apron (`c === 0`) from the blocked set
    const blocked = new Set(reserved);
    blocked.delete(startKey);
    if (c === 0) {
      blocked.delete(candKey);
    }
    const spanDist = manhattan(start, cand);
    const distBudget = spanDist > 60 ? 64000 : spanDist > 30 ? 48000 : 28000;
    const res = routeBeltWithTunnels(
      engine,
      start,
      cand,
      blocked,
      true,
      distBudget,
      4,
      softAvoidRunways
    );
    if (res) {
      routed = res;
      break;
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

function buildTapAndBeltActions(
  engine: CapytorioFactoryEngine,
  itemId: CapytorioItemId,
  itemDisplayName: string,
  destPort: ResolvedStampPort,
  reserved: Set<string>,
  powerNodes: PlannedPowerNode[],
  tappedSources?: Set<string>,
  softAvoidRunways?: ReadonlySet<string>,
  poleBudget?: TutorialPoleBudget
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
      softAvoidRunways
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

function stampBeltMachinesFirstThenBuildings(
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

function computeScienceTargetRates(): { red: number; green: number; military: number } {
  const redDag = solveProductionDag(
    [{ itemId: 'automation_science_pack', ratePerSec: 0.2 }],
    { assemblerVariant: 'assembling_machine_1' }
  );
  const greenDag = solveProductionDag(
    [{ itemId: 'logistic_science_pack', ratePerSec: 0.167 }],
    { assemblerVariant: 'assembling_machine_1' }
  );
  const milDag = solveProductionDag(
    [{ itemId: 'military_science_pack', ratePerSec: 0.2 }],
    { assemblerVariant: 'assembling_machine_1' }
  );
  return {
    red: Math.round((redDag.targets[0]?.ratePerSec ?? 0.2) * 60),
    green: Math.round((greenDag.targets[0]?.ratePerSec ?? 0.167) * 60),
    military: Math.round((milDag.targets[0]?.ratePerSec ?? 0.2) * 60),
  };
}

/**
 * Plans Stage 1 of the Science & Labs Tutorial:
 * - Adopts existing Starter Factory producers
 * - Places the 4-Lab Dual-Corridor Research Array (or adopts existing Labs)
 * - Places & belts Red Science (`automation_science_pack`) Wing -> Lab Red Belt
 * - Places & belts Green Science (`logistic_science_pack`) Wing -> Lab Green Belt
 * - Verifies Red & Green packs arrive in Labs without forcing active research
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
  const phases: ScienceTutorialPhase[] = [];

  // Phase 1: Adopt Starter Factory
  phases.push({
    id: 'science_adopt_starter',
    title: 'Survey & Adopt Starter Factory',
    summary: 'Inspect Starter smelting and mall outputs so Science taps directly into live plates, gears, belts, and inserters.',
    actions: [
      {
        kind: 'adopt_existing',
        label: 'Adopted Starter Factory producers for Science expansion',
        targetTile: { gx: readiness.factoryCenter.gx, gz: readiness.factoryCenter.gz },
        thought: 'Reusing your Starter Iron, Copper, Brick, Gear, Belt, and Inserter lines lets us expand cleanly into Science.',
      },
    ],
  });

  // Search anchor biased near the factory center + landing pad
  const searchCenter: GridCoord = {
    gx: Math.round((readiness.factoryCenter.gx + CAPYTORIO_LANDING_PAD_GX) * 0.5),
    gz: Math.round((readiness.factoryCenter.gz + CAPYTORIO_LANDING_PAD_GZ) * 0.5),
  };

  // Phase 2: 4-Lab Dual-Corridor Research Array (spaced >= 12 tiles from existing districts, runway reserved)
  const labAnchorsInput: StampAnchorTarget[] = [
    { target: readiness.factoryCenter, weight: 1.4 },
    { target: { gx: CAPYTORIO_LANDING_PAD_GX, gz: CAPYTORIO_LANDING_PAD_GZ }, weight: 0.6 },
  ];
  const labSearch = searchSpacedStampPlacements(
    engine,
    SCIENCE_LAB_ARRAY_STAMP,
    searchCenter,
    60,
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
  const labInst = chosenLabCand.instance;
  registerStampZone(zoneMap, labInst, 'science_labs', reserved, {
    id: 'science_labs_planned',
    preferredBufferTiles: DEFAULT_MODULE_CLEARANCE_TILES,
    reserveRunwayInHardSet: true,
  });
  reserveStampPortAprons(reserved, labInst);
  const labRedPort = getPort(labInst, 'red_in');
  const labGreenPort = getPort(labInst, 'green_in');
  const labMilitaryPort = getPort(labInst, 'military_in');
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

  const labCoords: GridCoord[] = labInst.machines
    .filter((m) => m.machineType === 'lab')
    .map((m) => ({ gx: m.gx, gz: m.gz }));

  phases.push({
    id: 'science_lab_array',
    title: 'Build 4-Lab Research Array',
    summary: 'Place 4 powered Labs with dedicated north belts for Red/Green and a south belt ready for Military Science.',
    actions: [...stampBeltMachinesFirstThenBuildings(labInst), ...labPowerBridge],
  });

  // Phase 3: Red Science Wing (Automation science pack)
  const redSearch = searchSpacedStampPlacements(
    engine,
    RED_SCIENCE_WING_STAMP,
    { gx: labRedPort.gx, gz: labRedPort.gz },
    56,
    reserved,
    zoneMap,
    {
      stride: 2,
      anchors: [
        { portId: 'red_out', target: labRedPort, weight: 1.8 },
        { target: readiness.factoryCenter, weight: 1.0 },
      ],
      maxResults: 12,
      preferredClearance: DEFAULT_MODULE_CLEARANCE_TILES,
    }
  );
  const redCands = redSearch.candidates;
  if (redCands.length === 0) {
    return {
      ok: false,
      plan: null,
      blockedReason:
        'Could not find open dry ground for the Automation (Red) Science assembly wing.',
    };
  }
  let redActions: ScienceTutorialAction[] | null = null;
  let redInstChosen: InstantiatedTutorialStamp | null = null;
  let redFailDetail = '';
  for (let ci = 0; ci < redCands.length; ci++) {
    const candInst = redCands[ci].instance;
    if (!areStampBeltPortApronsOpen(engine, candInst, reserved)) continue;
    const tryRes = new Set(reserved);
    const tryPow = [...powerNodes];
    const tryBudget = { ...poleBudget };
    reserveInstantiatedStamp(tryRes, candInst, true);
    reserveStampPortAprons(tryRes, candInst);
    const redCopperPort = getPort(candInst, 'copper_in');
    const redGearPort = getPort(candInst, 'gear_in');
    const redOutPort = getPort(candInst, 'red_out');
    const redPowerPort = getPort(candInst, 'power_in');

    const redPowerBridge = planPowerLink(
      engine,
      tryPow,
      { gx: redPowerPort.gx, gz: redPowerPort.gz },
      tryRes,
      'Red Science Pole',
      tryBudget
    );
    appendStampPowerNodes(tryPow, candInst);

    const redCopperTap = buildTapAndBeltActions(
      engine,
      'copper_plate',
      'Copper Plate',
      redCopperPort,
      tryRes,
      tryPow,
      undefined,
      zoneMap.runwayLogisticsAvoid,
      tryBudget
    );
    const redGearTap = buildTapAndBeltActions(
      engine,
      'iron_gear_wheel',
      'Iron Gear',
      redGearPort,
      tryRes,
      tryPow,
      undefined,
      zoneMap.runwayLogisticsAvoid,
      tryBudget
    );

    const redStartTile: GridCoord = {
      gx: redOutPort.gx + CAPYTORIO_DIR_DX[redOutPort.dir],
      gz: redOutPort.gz + CAPYTORIO_DIR_DZ[redOutPort.dir],
    };
    const redAdjacentAlready =
      redStartTile.gx === labRedPort.gx && redStartTile.gz === labRedPort.gz;
    const redToLabs = redAdjacentAlready
      ? null
      : buildBeltDragAction(
          engine,
          redStartTile,
          { gx: labRedPort.gx, gz: labRedPort.gz },
          labRedPort.dir,
          tryRes,
          'Belt Red Science to Labs',
          'Connecting Automation (Red) Science directly to the Labs’ dedicated outer north belt.',
          true,
          zoneMap.runwayLogisticsAvoid
        );
    if (redCopperTap.ok && redGearTap.ok && (redAdjacentAlready || redToLabs)) {
      reserved.clear();
      for (const k of tryRes) reserved.add(k);
      powerNodes.length = 0;
      for (let p = 0; p < tryPow.length; p++) powerNodes.push(tryPow[p]);
      Object.assign(poleBudget, tryBudget);
      redInstChosen = candInst;
      redActions = [
        ...stampBeltMachinesFirstThenBuildings(candInst),
        ...redPowerBridge,
        ...redCopperTap.actions,
        ...redGearTap.actions,
        ...(redToLabs ? [redToLabs] : []),
      ];
      break;
    }
    redFailDetail = `copper=${redCopperTap.ok}, gear=${redGearTap.ok}, toLabs=${redAdjacentAlready || Boolean(redToLabs)}`;
  }
  if (!redActions || !redInstChosen) {
    return {
      ok: false,
      plan: null,
      blockedReason: `Could not route Copper Plates, Iron Gears, and Red Science belts cleanly to the Labs (${redFailDetail}).`,
    };
  }
  registerStampZone(zoneMap, redInstChosen, 'science_wing', undefined, {
    id: 'science_red_wing_planned',
    preferredBufferTiles: DEFAULT_MODULE_CLEARANCE_TILES,
  });

  phases.push({
    id: 'science_red_wing',
    title: 'Automate Red Science',
    summary: 'Tap Copper Plates and Iron Gears into 2 Automation Science assemblers and belt packs straight into the Labs.',
    actions: redActions,
  });

  // Phase 4: Green Science Wing (Logistic science pack)
  const greenSearch = searchSpacedStampPlacements(
    engine,
    GREEN_SCIENCE_WING_STAMP,
    { gx: labGreenPort.gx, gz: labGreenPort.gz },
    56,
    reserved,
    zoneMap,
    {
      stride: 2,
      anchors: [
        { portId: 'green_out', target: labGreenPort, weight: 1.8 },
        { target: readiness.factoryCenter, weight: 1.0 },
      ],
      maxResults: 12,
      preferredClearance: DEFAULT_MODULE_CLEARANCE_TILES,
    }
  );
  const greenCands = greenSearch.candidates;
  if (greenCands.length === 0) {
    return {
      ok: false,
      plan: null,
      blockedReason:
        'Could not find open dry ground for the Logistic (Green) Science assembly wing.',
    };
  }
  let greenActions: ScienceTutorialAction[] | null = null;
  let greenInstChosen: InstantiatedTutorialStamp | null = null;
  let greenFailDetail = '';
  for (let ci = 0; ci < greenCands.length; ci++) {
    const candInst = greenCands[ci].instance;
    if (!areStampBeltPortApronsOpen(engine, candInst, reserved)) continue;
    const tryRes = new Set(reserved);
    const tryPow = [...powerNodes];
    const tryBudget = { ...poleBudget };
    reserveInstantiatedStamp(tryRes, candInst, true);
    reserveStampPortAprons(tryRes, candInst);
    const greenBeltPort = getPort(candInst, 'belt_in');
    const greenInsPort = getPort(candInst, 'inserter_in');
    const greenOutPort = getPort(candInst, 'green_out');
    const greenPowerPort = getPort(candInst, 'power_in');

    const greenPowerBridge = planPowerLink(
      engine,
      tryPow,
      { gx: greenPowerPort.gx, gz: greenPowerPort.gz },
      tryRes,
      'Green Science Pole',
      tryBudget
    );
    appendStampPowerNodes(tryPow, candInst);

    const greenBeltTap = buildTapAndBeltActions(
      engine,
      'transport_belt',
      'Transport Belt',
      greenBeltPort,
      tryRes,
      tryPow,
      undefined,
      zoneMap.runwayLogisticsAvoid,
      tryBudget
    );
    const greenInsTap = buildTapAndBeltActions(
      engine,
      'inserter',
      'Inserter',
      greenInsPort,
      tryRes,
      tryPow,
      undefined,
      zoneMap.runwayLogisticsAvoid,
      tryBudget
    );

    const greenStartTile: GridCoord = {
      gx: greenOutPort.gx + CAPYTORIO_DIR_DX[greenOutPort.dir],
      gz: greenOutPort.gz + CAPYTORIO_DIR_DZ[greenOutPort.dir],
    };
    const greenAdjacentAlready =
      greenStartTile.gx === labGreenPort.gx && greenStartTile.gz === labGreenPort.gz;
    const greenToLabs = greenAdjacentAlready
      ? null
      : buildBeltDragAction(
          engine,
          greenStartTile,
          { gx: labGreenPort.gx, gz: labGreenPort.gz },
          labGreenPort.dir,
          tryRes,
          'Belt Green Science to Labs',
          'Routing Logistic (Green) Science onto its own dedicated north belt so Red and Green never block each other.',
          true,
          zoneMap.runwayLogisticsAvoid
        );
    if (greenBeltTap.ok && greenInsTap.ok && (greenAdjacentAlready || greenToLabs)) {
      reserved.clear();
      for (const k of tryRes) reserved.add(k);
      powerNodes.length = 0;
      for (let p = 0; p < tryPow.length; p++) powerNodes.push(tryPow[p]);
      Object.assign(poleBudget, tryBudget);
      greenInstChosen = candInst;
      greenActions = [
        ...stampBeltMachinesFirstThenBuildings(candInst),
        ...greenPowerBridge,
        ...greenBeltTap.actions,
        ...greenInsTap.actions,
        ...(greenToLabs ? [greenToLabs] : []),
      ];
      break;
    }
    greenFailDetail = `belt=${greenBeltTap.ok}, inserter=${greenInsTap.ok}, toLabs=${greenAdjacentAlready || Boolean(greenToLabs)}`;
  }
  if (!greenActions || !greenInstChosen) {
    return {
      ok: false,
      plan: null,
      blockedReason: `Could not route Transport Belts, Inserters, and Green Science belts cleanly to the Labs (${greenFailDetail}).`,
    };
  }
  registerStampZone(zoneMap, greenInstChosen, 'science_wing', undefined, {
    id: 'science_green_wing_planned',
    preferredBufferTiles: DEFAULT_MODULE_CLEARANCE_TILES,
  });

  phases.push({
    id: 'science_green_wing',
    title: 'Automate Green Science',
    summary: 'Tap Transport Belts and Inserters from the Starter Mall into 2 Logistic Science assemblers feeding all 4 Labs.',
    actions: [
      ...greenActions,
      {
        kind: 'verify_science_labs',
        label: 'Verify Red & Green Science buffered in Labs',
        stage: 'red_green',
        requiredPacks: ['automation_science_pack', 'logistic_science_pack'],
        labAnchors: labCoords,
        thought: 'Both Red and Green Science are now flowing into your powered Labs — pick any technology you want in the Tech Drawer (T)!',
      },
    ],
  });

  // Phase 5: Respectful Military Science Tech Gate
  phases.push({
    id: 'science_military_gate',
    title: 'Unlock Military Science Techs',
    summary: 'Research Stone Wall, Military, Steel Processing, and Military 2 at your own pace (17 Red + 4 Green) before building the Military wing.',
    actions: [
      {
        kind: 'await_military_tech',
        label: 'Awaiting Military 2 unlock to build Military Science wing',
        requiredTechs: MILITARY_SCIENCE_PREREQ_TECHS,
        thought: 'Steel, Walls, Grenades, and Piercing Rounds require Military 2. Choose your own research in Tech (T), or click Queue Prereqs to auto-step through them.',
      },
    ],
  });

  return {
    ok: true,
    plan: {
      stage: 'red_green_labs',
      phases,
      labAnchors: labCoords,
      labStampBounds: labInst.bounds,
      labMilitaryPort,
      powerNodes,
      targetRatesPerMin: computeScienceTargetRates(),
    },
    blockedReason: null,
  };
}

/**
 * Plans Stage 2 of the Science & Labs Tutorial (invoked automatically once `military_2` is unlocked):
 * - Builds the Steel & Piercing Rounds Cell (direct-insertion Steel Furnace + Firearm -> Piercing)
 * - Builds the Grenade & Stone Wall Cell (Coal + Iron -> Grenades, Stone Bricks -> Walls)
 * - Builds the 2-Assembler Military Science Wing (3 un-mixed input belts -> Belt 2 into all 4 Labs)
 * - Verifies all 3 science packs (Red, Green, Military) are arriving in the powered Labs
 */
/**
 * Orientation-agnostic detector for the Lab array's dedicated Military Science input belt.
 * Works across all 8 rotations/mirrors of `SCIENCE_LAB_ARRAY_STAMP` by inspecting inserters
 * feeding the Labs, excluding belts carrying Red/Green packs or sitting next to a long-handed
 * inserter's outer Red/Green double-belt corridor, and tracing back to the intake head tile.
 */
export function detectLabMilitaryPortFromEngine(
  engine: CapytorioFactoryEngine,
  labAnchors: readonly GridCoord[]
): ResolvedStampPort | null {
  if (labAnchors.length === 0) return null;

  const isLabTile = (gx: number, gz: number): boolean => {
    const m = engine.getMachineAt(gx, gz);
    return Boolean(m && m.type === 'lab');
  };

  interface BeltCandidate {
    belt: CapytorioMachine;
    inserterDir: CapytorioDirection;
    hasRedOrGreenItem: boolean;
    hasParallelAdjacentBelt: boolean;
    hasLongInserterOnSameSide: boolean;
  }
  const candidates: BeltCandidate[] = [];
  const seenKeys = new Set<string>();

  for (const m of engine.machines.values()) {
    if (m.type !== 'inserter') continue;
    if (m.variantItemId === 'long_handed_inserter') continue;
    const dropGx = m.gx + CAPYTORIO_DIR_DX[m.dir];
    const dropGz = m.gz + CAPYTORIO_DIR_DZ[m.dir];
    if (!isLabTile(dropGx, dropGz)) continue;

    const pickGx = m.gx - CAPYTORIO_DIR_DX[m.dir];
    const pickGz = m.gz - CAPYTORIO_DIR_DZ[m.dir];
    const belt = engine.getMachineAt(pickGx, pickGz);
    if (!belt || belt.type !== 'belt') continue;
    const bk = tileKey(belt.gx, belt.gz);
    if (seenKeys.has(bk)) continue;
    seenKeys.add(bk);

    const outerGx = pickGx - CAPYTORIO_DIR_DX[m.dir];
    const outerGz = pickGz - CAPYTORIO_DIR_DZ[m.dir];
    const outerM = engine.getMachineAt(outerGx, outerGz);
    const hasParallelAdjacentBelt = Boolean(
      outerM && outerM.type === 'belt' && outerM.dir === belt.dir
    );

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
    const hasLongInserterOnSameSide = Boolean(
      (nL &&
        nL.type === 'inserter' &&
        nL.variantItemId === 'long_handed_inserter' &&
        nL.dir === m.dir) ||
        (nR &&
          nR.type === 'inserter' &&
          nR.variantItemId === 'long_handed_inserter' &&
          nR.dir === m.dir)
    );

    let hasRedOrGreenItem = false;
    const checkBeltItems = (b: CapytorioMachine): boolean => {
      for (let i = 0; i < b.beltItems.length; i++) {
        const item = b.beltItems[i]?.item;
        if (item === 'automation_science_pack' || item === 'logistic_science_pack') {
          return true;
        }
      }
      return false;
    };
    if (checkBeltItems(belt)) {
      hasRedOrGreenItem = true;
    } else {
      for (let step = -8; step <= 8 && !hasRedOrGreenItem; step++) {
        if (step === 0) continue;
        const probe = engine.getMachineAt(
          belt.gx + CAPYTORIO_DIR_DX[belt.dir] * step,
          belt.gz + CAPYTORIO_DIR_DZ[belt.dir] * step
        );
        if (probe && probe.type === 'belt' && probe.dir === belt.dir && checkBeltItems(probe)) {
          hasRedOrGreenItem = true;
        }
      }
    }

    candidates.push({
      belt,
      inserterDir: m.dir,
      hasRedOrGreenItem,
      hasParallelAdjacentBelt,
      hasLongInserterOnSameSide,
    });
  }

  let bestBelt: CapytorioMachine | null = null;
  if (candidates.length > 0) {
    candidates.sort((a, b) => {
      const score = (c: BeltCandidate): number =>
        (c.hasRedOrGreenItem ? 100 : 0) +
        (c.hasLongInserterOnSameSide ? 40 : 0) +
        (c.hasParallelAdjacentBelt ? 20 : 0);
      return score(a) - score(b);
    });
    bestBelt = candidates[0].belt;
  } else {
    const firstLab = labAnchors[0];
    const beltsNearLab = Array.from(engine.machines.values()).filter(
      (m) =>
        m.type === 'belt' &&
        Math.abs(m.gx - firstLab.gx) <= 6 &&
        Math.abs(m.gz - firstLab.gz) <= 6
    );
    if (beltsNearLab.length > 0) {
      beltsNearLab.sort((a, b) => b.gz - a.gz);
      bestBelt = beltsNearLab[0];
    }
  }

  if (!bestBelt) return null;

  let head = bestBelt;
  for (let step = 0; step < 24; step++) {
    const prevGx = head.gx - CAPYTORIO_DIR_DX[head.dir];
    const prevGz = head.gz - CAPYTORIO_DIR_DZ[head.dir];
    const prev = engine.getMachineAt(prevGx, prevGz);
    if (prev && prev.type === 'belt' && prev.dir === head.dir) {
      head = prev;
    } else {
      break;
    }
  }

  return {
    id: 'military_in',
    kind: 'belt',
    flow: 'input',
    gx: head.gx,
    gz: head.gz,
    dir: head.dir,
    resourceTag: 'military_science_pack',
  };
}

export function planMilitaryScienceWingForEngine(
  engine: CapytorioFactoryEngine,
  labMilitaryPortOverride: ResolvedStampPort | null = null,
  labAnchorsOverride: GridCoord[] | null = null
): ScienceTutorialPlanResult {
  const readiness = inspectScienceFactoryReadiness(engine);
  const zoneMap: FactoryZoneMap = detectLiveFactoryZones(engine);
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

  const phases: ScienceTutorialPhase[] = [];
  const tappedSources = new Set<string>();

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
    preferredBufferTiles: DEFAULT_MODULE_CLEARANCE_TILES,
  });

  // 2) Place Steel & Piercing Rounds Cell spaced >= 12 tiles from other modules (transactional taps + piercing belt)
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
      let ammoCoalActions: ScienceTutorialAction[] = [];
      const ammoCoalTap = buildTapAndBeltActions(
        engine,
        'coal',
        'Coal (Steel Furnace)',
        ammoCoalPort,
        tryRes,
        tryPow,
        tryTapped,
        zoneMap.runwayLogisticsAvoid,
        tryBudget
      );
      if (ammoCoalTap.ok) {
        ammoCoalActions = ammoCoalTap.actions;
      } else {
        const drillRes = planFallbackCoalDrillAndBelt(
          engine,
          ammoCoalPort,
          tryRes,
          tryPow,
          'Coal Drill Grid Pole',
          'Belt Coal to Steel Furnace',
          'Feeding Coal directly from a fresh Electric Mining Drill into our Steel Furnace.',
          tryBudget
        );
        if (!drillRes.ok) {
          ammoFailReason = drillRes.reason;
          continue;
        }
        ammoCoalActions = drillRes.actions;
      }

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
    preferredBufferTiles: DEFAULT_MODULE_CLEARANCE_TILES,
  });

  phases.push({
    id: 'science_military_ammo',
    title: 'Build Steel & Piercing Rounds Cell',
    summary: 'Smelt Steel Plates and assemble Firearm -> Piercing Rounds Magazines with direct insertion.',
    actions: chosenAmmo.actions,
  });

  // 3) Place Grenade & Wall Cell spaced >= 12 tiles from other modules (transactional taps + grenade & wall belts)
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

      // Route Coal FIRST (rarest/longest belt) before Iron so adjacent (0,0)/(0,1) ports never pinch Coal!
      let gwCoalActions: ScienceTutorialAction[] = [];
      const gwCoalTap = buildTapAndBeltActions(
        engine,
        'coal',
        'Coal (Grenade)',
        gwCoalPort,
        tryRes,
        tryPow,
        tryTapped,
        zoneMap.runwayLogisticsAvoid,
        tryBudget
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
          tryBudget
        );
        if (!drillRes.ok) {
          gwFailReason = drillRes.reason;
          continue;
        }
        gwCoalActions = drillRes.actions;
      }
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
  if (!chosenGw) {
    return {
      ok: false,
      plan: null,
      blockedReason: gwFailReason,
    };
  }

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
