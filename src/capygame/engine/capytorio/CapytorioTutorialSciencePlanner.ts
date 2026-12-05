// Pure Deterministic Spatial Planner for the Capytorio Science & Labs Autopilot Tutorial
// Expands an existing Starter Factory (or runs after Starter auto-bootstrap) to automate
// Red (Automation), Green (Logistic), and Military science packs feeding a powered 4-Lab array.
// Zero Three.js dependencies — 100% unit-testable via node:test across any Nauvis map seed.

import {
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
import {
  CAPYTORIO_DIR_DX,
  CAPYTORIO_DIR_DZ,
  computeMachineFrontEjectTile,
} from './CapytorioLogisticsMath';
import { sampleCapytorioBaseResource } from './CapytorioTerrainGen';
import {
  createTutorialPoleBudget,
  planMultiTierPoleBridge,
  reservePoleFootprint,
  type PlannedPowerNode,
} from './CapytorioTutorialPowerRouter';
import {
  computeMachineSizeForDir,
  isDryTile,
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
import { routeBeltWithTunnels } from './CapytorioTutorialRouters';
import {
  reserveInstantiatedStamp,
  searchBestStampPlacements,
  type InstantiatedTutorialStamp,
  type ResolvedStampPort,
  type StampAnchorTarget,
  type TutorialStampMachineEntry,
  type TutorialStampSpec,
} from './CapytorioTutorialStampEngine';
import { solveProductionDag } from './CapytorioRecipeDagSolver';

export const MILITARY_SCIENCE_PREREQ_TECHS: readonly CapytorioTechId[] = [
  'stone_wall',
  'military',
  'steel_processing',
  'military_2',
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
    { machineType: 'pole', toolId: 'small_electric_pole', lx: 2, lz: 2, dir: 0, label: 'Lab Array North Pole W' },
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 3, lz: 2, dir: 2, label: 'Lab #2 Red Inserter' },
    { machineType: 'inserter', toolId: 'inserter', lx: 4, lz: 2, dir: 2, label: 'Lab #2 Green Inserter' },
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 6, lz: 2, dir: 2, label: 'Lab #3 Red Inserter' },
    { machineType: 'inserter', toolId: 'inserter', lx: 7, lz: 2, dir: 2, label: 'Lab #3 Green Inserter' },
    { machineType: 'pole', toolId: 'small_electric_pole', lx: 8, lz: 2, dir: 0, label: 'Lab Array North Pole E' },
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 9, lz: 2, dir: 2, label: 'Lab #4 Red Inserter' },
    { machineType: 'inserter', toolId: 'inserter', lx: 10, lz: 2, dir: 2, label: 'Lab #4 Green Inserter' },
    // South Military inserters (reach 1: z=7 -> z=5) & poles
    ...buildBeltRowEntries(0, 11, 7, 1, 'Military Science Lab Belt'),
    { machineType: 'inserter', toolId: 'inserter', lx: 1, lz: 6, dir: 0, label: 'Lab #1 Military Inserter' },
    { machineType: 'pole', toolId: 'small_electric_pole', lx: 2, lz: 6, dir: 0, label: 'Lab Array South Pole W' },
    { machineType: 'inserter', toolId: 'inserter', lx: 4, lz: 6, dir: 0, label: 'Lab #2 Military Inserter' },
    { machineType: 'inserter', toolId: 'inserter', lx: 7, lz: 6, dir: 0, label: 'Lab #3 Military Inserter' },
    { machineType: 'pole', toolId: 'small_electric_pole', lx: 8, lz: 6, dir: 0, label: 'Lab Array South Pole E' },
    { machineType: 'inserter', toolId: 'inserter', lx: 10, lz: 6, dir: 0, label: 'Lab #4 Military Inserter' },
  ],
  ports: [
    { id: 'red_in', kind: 'belt', flow: 'input', lx: 0, lz: 0, dir: 1, resourceTag: 'automation_science_pack' },
    { id: 'green_in', kind: 'belt', flow: 'input', lx: 0, lz: 1, dir: 1, resourceTag: 'logistic_science_pack' },
    { id: 'military_in', kind: 'belt', flow: 'input', lx: 0, lz: 7, dir: 1, resourceTag: 'military_science_pack' },
    { id: 'power_in', kind: 'power', flow: 'bidirectional', lx: 2, lz: 2, dir: 0 },
  ],
  expansionRunway: { lx: 12, lz: 0, width: 6, height: 8, required: false },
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
    { machineType: 'pole', toolId: 'small_electric_pole', lx: 2, lz: 2, dir: 0, label: 'Red Wing North Pole' },
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 3, lz: 2, dir: 2, label: 'Red #2 Copper Inserter' },
    { machineType: 'inserter', toolId: 'inserter', lx: 4, lz: 2, dir: 2, label: 'Red #2 Gear Inserter' },
    { machineType: 'inserter', toolId: 'inserter', lx: 1, lz: 6, dir: 2, label: 'Red #1 Output Inserter' },
    { machineType: 'pole', toolId: 'small_electric_pole', lx: 2, lz: 6, dir: 0, label: 'Red Wing South Pole' },
    { machineType: 'inserter', toolId: 'inserter', lx: 4, lz: 6, dir: 2, label: 'Red #2 Output Inserter' },
    ...buildBeltRowEntries(0, 5, 7, 1, 'Red Science Output Belt'),
  ],
  ports: [
    { id: 'copper_in', kind: 'belt', flow: 'input', lx: 0, lz: 0, dir: 1, resourceTag: 'copper_plate' },
    { id: 'gear_in', kind: 'belt', flow: 'input', lx: 0, lz: 1, dir: 1, resourceTag: 'iron_gear_wheel' },
    { id: 'red_out', kind: 'belt', flow: 'output', lx: 5, lz: 7, dir: 1, resourceTag: 'automation_science_pack' },
    { id: 'power_in', kind: 'power', flow: 'bidirectional', lx: 2, lz: 2, dir: 0 },
  ],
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
    { machineType: 'pole', toolId: 'small_electric_pole', lx: 2, lz: 2, dir: 0, label: 'Green Wing North Pole' },
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 3, lz: 2, dir: 2, label: 'Green #2 Belt Inserter' },
    { machineType: 'inserter', toolId: 'inserter', lx: 4, lz: 2, dir: 2, label: 'Green #2 Ins Input' },
    { machineType: 'inserter', toolId: 'inserter', lx: 1, lz: 6, dir: 2, label: 'Green #1 Output Inserter' },
    { machineType: 'pole', toolId: 'small_electric_pole', lx: 2, lz: 6, dir: 0, label: 'Green Wing South Pole' },
    { machineType: 'inserter', toolId: 'inserter', lx: 4, lz: 6, dir: 2, label: 'Green #2 Output Inserter' },
    ...buildBeltRowEntries(0, 5, 7, 1, 'Green Science Output Belt'),
  ],
  ports: [
    { id: 'belt_in', kind: 'belt', flow: 'input', lx: 0, lz: 0, dir: 1, resourceTag: 'transport_belt' },
    { id: 'inserter_in', kind: 'belt', flow: 'input', lx: 0, lz: 1, dir: 1, resourceTag: 'inserter' },
    { id: 'green_out', kind: 'belt', flow: 'output', lx: 5, lz: 7, dir: 1, resourceTag: 'logistic_science_pack' },
    { id: 'power_in', kind: 'power', flow: 'bidirectional', lx: 2, lz: 2, dir: 0 },
  ],
};

/**
 * 10x9 Direct-Insertion Steel + Firearm -> Piercing Rounds Cell:
 * - Row 0 (lx 0..9): Iron Plate Belt -> Steel Furnace (0,3) + Firearm Assembler (7,3)
 * - Row 1 (lx 0..2): Coal Belt -> fuels Steel Furnace (0,3)
 * - Steel Furnace (0,3) -> direct inserter (2,3) -> Piercing Assembler (3,3)
 * - Firearm Assembler (7,3) -> direct inserter (6,3) -> Piercing Assembler (3,3)
 * - Row 8 (lx 0..5): Copper Plate Belt -> long-handed inserter (3,6) -> Piercing Assembler (3,3)
 * - Row 7 (lx 4..9): Piercing Rounds Output Belt (exits East at (9,7))
 */
export const MILITARY_STEEL_AMMO_STAMP: TutorialStampSpec = {
  id: 'science_military_steel_ammo',
  name: 'Steel & Piercing Rounds Cell',
  width: 10,
  height: 9,
  allowMirror: true,
  entries: [
    ...buildBeltRowEntries(0, 9, 0, 1, 'Ammo Iron Plate Belt'),
    ...buildBeltRowEntries(0, 2, 1, 1, 'Steel Furnace Coal Belt'),
    {
      machineType: 'furnace',
      toolId: 'stone_furnace',
      lx: 0,
      lz: 3,
      dir: 0,
      label: 'Steel Smelting Furnace',
      thought: 'Smelting Iron Plates a second time produces Steel Plates — direct-inserting them straight into Piercing Rounds saves belt clutter.',
    },
    {
      machineType: 'assembler',
      toolId: 'assembling_machine_1',
      lx: 3,
      lz: 3,
      dir: 0,
      label: 'Piercing Rounds Assembler',
      recipeId: 'piercing_rounds_magazine',
    },
    {
      machineType: 'assembler',
      toolId: 'assembling_machine_1',
      lx: 7,
      lz: 3,
      dir: 0,
      label: 'Firearm Magazine Assembler',
      recipeId: 'firearm_magazine',
    },
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 0, lz: 2, dir: 2, label: 'Steel Furnace Iron Inserter' },
    { machineType: 'inserter', toolId: 'inserter', lx: 1, lz: 2, dir: 2, label: 'Steel Furnace Coal Inserter' },
    { machineType: 'pole', toolId: 'small_electric_pole', lx: 2, lz: 2, dir: 0, label: 'Ammo Cell Pole W' },
    { machineType: 'pole', toolId: 'small_electric_pole', lx: 7, lz: 2, dir: 0, label: 'Ammo Cell Pole E' },
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 8, lz: 2, dir: 2, label: 'Firearm Iron Inserter' },
    { machineType: 'inserter', toolId: 'inserter', lx: 2, lz: 3, dir: 1, label: 'Steel -> Piercing Direct Inserter' },
    { machineType: 'inserter', toolId: 'inserter', lx: 6, lz: 3, dir: 3, label: 'Firearm -> Piercing Direct Inserter' },
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 3, lz: 6, dir: 0, label: 'Piercing Copper Inserter' },
    { machineType: 'inserter', toolId: 'inserter', lx: 4, lz: 6, dir: 2, label: 'Piercing Output Inserter' },
    { machineType: 'pole', toolId: 'small_electric_pole', lx: 5, lz: 6, dir: 0, label: 'Ammo Cell Pole S' },
    ...buildBeltRowEntries(4, 9, 7, 1, 'Piercing Rounds Output Belt'),
    ...buildBeltRowEntries(0, 5, 8, 1, 'Piercing Copper Input Belt'),
  ],
  ports: [
    { id: 'iron_in', kind: 'belt', flow: 'input', lx: 0, lz: 0, dir: 1, resourceTag: 'iron_plate' },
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
    { machineType: 'pole', toolId: 'small_electric_pole', lx: 2, lz: 2, dir: 0, label: 'Grenade Cell Pole N' },
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 5, lz: 2, dir: 2, label: 'Wall Brick Inserter' },
    { machineType: 'pole', toolId: 'small_electric_pole', lx: 6, lz: 2, dir: 0, label: 'Wall Cell Pole N' },
    { machineType: 'inserter', toolId: 'inserter', lx: 1, lz: 6, dir: 2, label: 'Grenade Output Inserter' },
    { machineType: 'pole', toolId: 'small_electric_pole', lx: 2, lz: 6, dir: 0, label: 'Grenade Cell Pole S' },
    { machineType: 'inserter', toolId: 'inserter', lx: 5, lz: 6, dir: 2, label: 'Wall Output Inserter' },
    { machineType: 'pole', toolId: 'small_electric_pole', lx: 6, lz: 6, dir: 0, label: 'Wall Cell Pole S' },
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
    { machineType: 'pole', toolId: 'small_electric_pole', lx: 2, lz: 2, dir: 0, label: 'Military Wing Pole N' },
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 3, lz: 2, dir: 2, label: 'Mil #2 Piercing Inserter' },
    { machineType: 'inserter', toolId: 'inserter', lx: 4, lz: 2, dir: 2, label: 'Mil #2 Grenade Inserter' },
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 0, lz: 6, dir: 0, label: 'Mil #1 Wall Inserter' },
    { machineType: 'inserter', toolId: 'inserter', lx: 1, lz: 6, dir: 2, label: 'Mil #1 Output Inserter' },
    { machineType: 'pole', toolId: 'small_electric_pole', lx: 2, lz: 6, dir: 0, label: 'Military Wing Pole S' },
    { machineType: 'inserter', toolId: 'long_handed_inserter', lx: 3, lz: 6, dir: 0, label: 'Mil #2 Wall Inserter' },
    { machineType: 'inserter', toolId: 'inserter', lx: 4, lz: 6, dir: 2, label: 'Mil #2 Output Inserter' },
    ...buildBeltRowEntries(0, 5, 7, 1, 'Military Science Output Belt'),
    ...buildBeltRowEntries(0, 5, 8, 1, 'Military Wall Input Belt'),
  ],
  ports: [
    { id: 'piercing_in', kind: 'belt', flow: 'input', lx: 0, lz: 0, dir: 1, resourceTag: 'piercing_rounds_magazine' },
    { id: 'grenade_in', kind: 'belt', flow: 'input', lx: 0, lz: 1, dir: 1, resourceTag: 'grenade' },
    { id: 'wall_in', kind: 'belt', flow: 'input', lx: 0, lz: 8, dir: 1, resourceTag: 'stone_wall' },
    { id: 'military_out', kind: 'belt', flow: 'output', lx: 5, lz: 7, dir: 1, resourceTag: 'military_science_pack' },
    { id: 'power_in', kind: 'power', flow: 'bidirectional', lx: 2, lz: 2, dir: 0 },
  ],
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
  const fp = getCapytorioFootprint(m.type, m.variantItemId);
  const swap = m.dir === 1 || m.dir === 3;
  return {
    gx: m.gx,
    gz: m.gz,
    w: swap ? fp.d : fp.w,
    h: swap ? fp.w : fp.d,
  };
}

function doesMachineProduceItem(engine: CapytorioFactoryEngine, m: CapytorioMachine, itemId: CapytorioItemId): boolean {
  if (m.type === 'assembler' && m.recipeId === itemId) return true;
  if (m.type === 'drill') {
    const fp = getMachineFootprintRect(m);
    for (let dx = 0; dx < fp.w; dx++) {
      for (let dz = 0; dz < fp.h; dz++) {
        const res = sampleCapytorioBaseResource(fp.gx + dx, fp.gz + dz);
        if (res === itemId) return true;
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
  if (isCapytorioStorageChest(m.type, m.variantItemId)) {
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
  const machines = engine.getMachines();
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
    if (isCapytorioStorageChest(m.type, m.variantItemId)) {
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

  const missingMilitaryTechs: CapytorioTechId[] = [];
  for (let i = 0; i < MILITARY_SCIENCE_PREREQ_TECHS.length; i++) {
    const tid = MILITARY_SCIENCE_PREREQ_TECHS[i];
    if (!engine.unlockedTechs.has(tid)) {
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
  beltStartGx: number;
  beltStartGz: number;
  score: number;
}

/**
 * Finds the cleanest open perimeter tap (1 Inserter pulling out onto 1 Belt start tile)
 * on an existing chest, assembler, or furnace producing `itemId`.
 */
function findTapOnExistingProducer(
  engine: CapytorioFactoryEngine,
  itemId: CapytorioItemId,
  targetPort: GridCoord,
  reserved: ReadonlySet<string>,
  preferChestsFirst: boolean = true
): ProducerTapCandidate | null {
  const machines = engine.getMachines();
  let best: ProducerTapCandidate | null = null;

  for (let i = 0; i < machines.length; i++) {
    const m = machines[i];
    const isChest = isCapytorioStorageChest(m.type, m.variantItemId);
    const isProducer =
      isChest || m.type === 'assembler' || m.type === 'furnace' || m.type === 'drill';
    if (!isProducer) continue;
    if (!doesMachineProduceItem(engine, m, itemId)) continue;

    const fp = getMachineFootprintRect(m);
    const basePriority = isChest
      ? preferChestsFirst
        ? -40
        : -10
      : m.type === 'assembler'
        ? -20
        : m.type === 'furnace'
          ? -15
          : -5;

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

      for (let f = 0; f < faceTiles.length; f++) {
        const ins = faceTiles[f];
        const bStartGx = ins.gx + dx;
        const bStartGz = ins.gz + dz;
        if (!isTileAvailable(engine, ins.gx, ins.gz, reserved)) continue;
        if (!isTileAvailable(engine, bStartGx, bStartGz, reserved)) continue;
        const dist = manhattan({ gx: bStartGx, gz: bStartGz }, targetPort);
        const sc = basePriority + dist;
        if (!best || sc < best.score) {
          best = {
            sourceMachine: m,
            inserterGx: ins.gx,
            inserterGz: ins.gz,
            inserterDir: dir,
            beltStartGx: bStartGx,
            beltStartGz: bStartGz,
            score: sc,
          };
        }
      }
    }
  }

  return best;
}

interface CoalOutpostPlan {
  machines: PlannedMachineBuild[];
  beltStart: GridCoord;
  beltStartDir: CapytorioDirection;
  powerAnchor: GridCoord;
}

/**
 * Fallback coal extractor if no existing Coal mine/chest tap is found on the map:
 * places 1 Electric Mining Drill on the nearest open Coal ore patch + 1 Small Electric Pole.
 */
function planFallbackCoalDrill(
  engine: CapytorioFactoryEngine,
  nearTarget: GridCoord,
  reserved: Set<string>
): CoalOutpostPlan | null {
  const searchRadius = 72;
  let bestDrill: {
    gx: number;
    gz: number;
    dir: CapytorioDirection;
    ejectGx: number;
    ejectGz: number;
    poleGx: number;
    poleGz: number;
    score: number;
  } | null = null;

  for (let dz = -searchRadius; dz <= searchRadius; dz += 2) {
    for (let dx = -searchRadius; dx <= searchRadius; dx += 2) {
      const gx = CAPYTORIO_LANDING_PAD_GX + dx;
      const gz = CAPYTORIO_LANDING_PAD_GZ + dz;
      if (sampleCapytorioBaseResource(gx + 1, gz + 1) !== 'coal') continue;
      if (!isRectAvailable(engine, gx, gz, 3, 3, reserved)) continue;
      let coalCount = 0;
      for (let ox = 0; ox < 3; ox++) {
        for (let oz = 0; oz < 3; oz++) {
          if (sampleCapytorioBaseResource(gx + ox, gz + oz) === 'coal') coalCount++;
        }
      }
      if (coalCount < 2) continue;

      for (let dir = 0 as CapytorioDirection; dir < 4; dir = (dir + 1) as CapytorioDirection) {
        const eject = computeMachineFrontEjectTile(gx, gz, 3, 3, dir);
        if (!isTileAvailable(engine, eject.targetGx, eject.targetGz, reserved)) continue;
        // Find an adjacent pole spot next to the drill
        let poleSpot: GridCoord | null = null;
        const candPoles: GridCoord[] = [
          { gx: gx - 1, gz: gz + 1 },
          { gx: gx + 3, gz: gz + 1 },
          { gx: gx + 1, gz: gz - 1 },
          { gx: gx + 1, gz: gz + 3 },
        ];
        for (let p = 0; p < candPoles.length; p++) {
          const cp = candPoles[p];
          if (cp.gx === eject.targetGx && cp.gz === eject.targetGz) continue;
          if (isTileAvailable(engine, cp.gx, cp.gz, reserved)) {
            poleSpot = cp;
            break;
          }
        }
        if (!poleSpot) continue;

        const score = manhattan({ gx: eject.targetGx, gz: eject.targetGz }, nearTarget) - coalCount * 2;
        if (!bestDrill || score < bestDrill.score) {
          bestDrill = {
            gx,
            gz,
            dir,
            ejectGx: eject.targetGx,
            ejectGz: eject.targetGz,
            poleGx: poleSpot.gx,
            poleGz: poleSpot.gz,
            score,
          };
        }
      }
    }
  }

  if (!bestDrill) return null;

  reserveRect(reserved, bestDrill.gx, bestDrill.gz, 3, 3);
  reserved.add(tileKey(bestDrill.poleGx, bestDrill.poleGz));
  reserved.add(tileKey(bestDrill.ejectGx, bestDrill.ejectGz));

  return {
    machines: [
      {
        kind: 'place_machine',
        label: 'Military Coal Mining Drill',
        machineType: 'drill',
        toolId: 'electric_mining_drill',
        gx: bestDrill.gx,
        gz: bestDrill.gz,
        dir: bestDrill.dir,
        thought: 'A dedicated Electric Mining Drill on Coal supplies both Grenade assembly and our Steel smelting furnace.',
      },
      {
        kind: 'place_machine',
        label: 'Military Coal Drill Pole',
        machineType: 'pole',
        toolId: 'small_electric_pole',
        gx: bestDrill.poleGx,
        gz: bestDrill.poleGz,
        dir: 0,
      },
    ],
    beltStart: { gx: bestDrill.ejectGx, gz: bestDrill.ejectGz },
    beltStartDir: bestDrill.dir,
    powerAnchor: { gx: bestDrill.poleGx, gz: bestDrill.poleGz },
  };
}

function collectExistingPowerNodes(engine: CapytorioFactoryEngine): PlannedPowerNode[] {
  const nodes: PlannedPowerNode[] = [
    {
      gx: CAPYTORIO_LANDING_PAD_GX,
      gz: CAPYTORIO_LANDING_PAD_GZ,
      poleId: 'small_electric_pole',
      isLandingPad: true,
    },
  ];
  const machines = engine.getMachines();
  for (let i = 0; i < machines.length; i++) {
    const m = machines[i];
    if (!isCapytorioElectricPoleVariant(m.variantItemId)) continue;
    const poleId =
      m.variantItemId === 'substation' ||
      m.variantItemId === 'big_electric_pole' ||
      m.variantItemId === 'medium_electric_pole'
        ? m.variantItemId
        : 'small_electric_pole';
    nodes.push({ gx: m.gx, gz: m.gz, poleId });
  }
  return nodes;
}

function appendStampPowerNodes(
  powerNodes: PlannedPowerNode[],
  inst: InstantiatedTutorialStamp
): void {
  for (let i = 0; i < inst.machines.length; i++) {
    const m = inst.machines[i];
    if (m.machineType === 'pole') {
      powerNodes.push({
        gx: m.gx,
        gz: m.gz,
        poleId: 'small_electric_pole',
      });
    }
  }
}

function findNearestPowerNode(
  nodes: readonly PlannedPowerNode[],
  target: GridCoord
): PlannedPowerNode {
  let best = nodes[0];
  let bestD = Infinity;
  for (let i = 0; i < nodes.length; i++) {
    const d = Math.hypot(nodes[i].gx - target.gx, nodes[i].gz - target.gz);
    if (d < bestD) {
      bestD = d;
      best = nodes[i];
    }
  }
  return best;
}

function planPowerLink(
  engine: CapytorioFactoryEngine,
  powerNodes: PlannedPowerNode[],
  target: GridCoord,
  reserved: Set<string>,
  labelPrefix: string
): PlannedMachineBuild[] {
  const anchor = findNearestPowerNode(powerNodes, target);
  if (Math.hypot(anchor.gx - target.gx, anchor.gz - target.gz) <= 7.2) {
    return [];
  }
  const budget = createTutorialPoleBudget(engine);
  const bridge = planMultiTierPoleBridge(
    engine,
    anchor,
    target,
    reserved,
    budget,
    labelPrefix
  );
  if (bridge.ok && bridge.poles.length > 0) {
    for (let i = 0; i < bridge.poles.length; i++) {
      const p = bridge.poles[i];
      reservePoleFootprint(reserved, p.gx, p.gz, p.poleId);
      powerNodes.push({ gx: p.gx, gz: p.gz, poleId: p.poleId });
    }
    return bridge.actions;
  }
  return [];
}

function buildBeltDragAction(
  engine: CapytorioFactoryEngine,
  start: GridCoord,
  goal: GridCoord,
  goalEntryDir: CapytorioDirection,
  reserved: Set<string>,
  label: string,
  thought: string,
  allowGoalOccupied: boolean = true
): PlannedBeltDrag | null {
  // Approach the tile immediately behind `goal` along `goalEntryDir` so we feed straight into the stamp port belt
  const preGoal: GridCoord = allowGoalOccupied
    ? {
        gx: goal.gx - CAPYTORIO_DIR_DX[goalEntryDir],
        gz: goal.gz - CAPYTORIO_DIR_DZ[goalEntryDir],
      }
    : goal;

  const routeTarget = isDryTile(preGoal.gx, preGoal.gz) ? preGoal : goal;
  const routed = routeBeltWithTunnels(engine, start, routeTarget, reserved, {
    maxExpansions: 5600,
    searchPadding: 28,
    allowTunnelUnderBlocked: true,
    allowStartOccupied: true,
  });
  if (!routed) return null;

  const fullPath: GridCoord[] = [...routed.path];
  // Do NOT overwrite the stamp's port belt itself if it's already placed by the stamp — stop at preGoal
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

  return {
    kind: 'belt_drag',
    label,
    path: fullPath,
    tunnels: routed.tunnels,
    finalDir,
    thought,
  };
}

function buildTapAndBeltActions(
  engine: CapytorioFactoryEngine,
  itemId: CapytorioItemId,
  itemDisplayName: string,
  destPort: ResolvedStampPort,
  reserved: Set<string>,
  powerNodes: PlannedPowerNode[]
): { actions: ScienceTutorialAction[]; ok: boolean } {
  const actions: ScienceTutorialAction[] = [];

  const tap = findTapOnExistingProducer(engine, itemId, destPort, reserved, true);
  if (!tap) {
    return { actions, ok: false };
  }

  reserved.add(tileKey(tap.inserterGx, tap.inserterGz));
  reserved.add(tileKey(tap.beltStartGx, tap.beltStartGz));

  actions.push({
    kind: 'place_machine',
    label: `Tap ${itemDisplayName} Inserter`,
    machineType: 'inserter',
    toolId: 'inserter',
    gx: tap.inserterGx,
    gz: tap.inserterGz,
    dir: tap.inserterDir,
    thought: `Pulling ${itemDisplayName} directly from the existing Starter Factory avoids rebuilding smelters or mall assemblers.`,
  });

  // Ensure the tap inserter is powered
  const insPow = planPowerLink(
    engine,
    powerNodes,
    { gx: tap.inserterGx, gz: tap.inserterGz },
    reserved,
    `${itemDisplayName} Tap Pole`
  );
  actions.push(...insPow);

  const drag = buildBeltDragAction(
    engine,
    { gx: tap.beltStartGx, gz: tap.beltStartGz },
    { gx: destPort.gx, gz: destPort.gz },
    destPort.dir,
    reserved,
    `Route ${itemDisplayName} Belt`,
    `Belting ${itemDisplayName} straight into the Science wing with automatic underground tunnels around obstacles.`
  );
  if (!drag) {
    return { actions: [], ok: false };
  }
  actions.push(drag);
  return { actions, ok: true };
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
    else if (m.machineType === 'pole') poles.push(m);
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
  const reserved = new Set<string>();
  const powerNodes = collectExistingPowerNodes(engine);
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
        gx: readiness.factoryCenter.gx,
        gz: readiness.factoryCenter.gz,
        thought: 'Reusing your Starter Iron, Copper, Brick, Gear, Belt, and Inserter lines lets us expand cleanly into Science.',
      },
    ],
  });

  // Search anchor biased near the factory center + landing pad
  const searchCenter: GridCoord = {
    gx: Math.round((readiness.factoryCenter.gx + CAPYTORIO_LANDING_PAD_GX) * 0.5),
    gz: Math.round((readiness.factoryCenter.gz + CAPYTORIO_LANDING_PAD_GZ) * 0.5),
  };

  // Phase 2: 4-Lab Dual-Corridor Research Array
  const labAnchorsInput: StampAnchorTarget[] = [
    { target: readiness.factoryCenter, weight: 1.4 },
    { target: { gx: CAPYTORIO_LANDING_PAD_GX, gz: CAPYTORIO_LANDING_PAD_GZ }, weight: 0.6 },
  ];
  const labCands = searchBestStampPlacements(
    engine,
    SCIENCE_LAB_ARRAY_STAMP,
    searchCenter,
    46,
    reserved,
    { stride: 2, anchors: labAnchorsInput, maxResults: 4 }
  );
  if (labCands.length === 0) {
    return {
      ok: false,
      plan: null,
      blockedReason:
        'Could not find open dry ground near the Starter Factory for the 4-Lab research array.',
    };
  }
  const labInst = labCands[0].instance;
  reserveInstantiatedStamp(reserved, labInst, false);
  const labRedPort = getPort(labInst, 'red_in');
  const labGreenPort = getPort(labInst, 'green_in');
  const labMilitaryPort = getPort(labInst, 'military_in');
  const labPowerPort = getPort(labInst, 'power_in');

  const labPowerBridge = planPowerLink(
    engine,
    powerNodes,
    { gx: labPowerPort.gx, gz: labPowerPort.gz },
    reserved,
    'Lab Array Grid Pole'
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
  const redCands = searchBestStampPlacements(
    engine,
    RED_SCIENCE_WING_STAMP,
    { gx: labRedPort.gx, gz: labRedPort.gz },
    44,
    reserved,
    {
      stride: 2,
      anchors: [
        { portId: 'red_out', target: labRedPort, weight: 1.8 },
        { target: readiness.factoryCenter, weight: 1.0 },
      ],
      maxResults: 4,
    }
  );
  if (redCands.length === 0) {
    return {
      ok: false,
      plan: null,
      blockedReason:
        'Could not find open dry ground for the Automation (Red) Science assembly wing.',
    };
  }
  const redInst = redCands[0].instance;
  reserveInstantiatedStamp(reserved, redInst, false);
  const redCopperPort = getPort(redInst, 'copper_in');
  const redGearPort = getPort(redInst, 'gear_in');
  const redOutPort = getPort(redInst, 'red_out');
  const redPowerPort = getPort(redInst, 'power_in');

  const redPowerBridge = planPowerLink(
    engine,
    powerNodes,
    { gx: redPowerPort.gx, gz: redPowerPort.gz },
    reserved,
    'Red Science Pole'
  );
  appendStampPowerNodes(powerNodes, redInst);

  const redCopperTap = buildTapAndBeltActions(
    engine,
    'copper_plate',
    'Copper Plate',
    redCopperPort,
    reserved,
    powerNodes
  );
  const redGearTap = buildTapAndBeltActions(
    engine,
    'iron_gear_wheel',
    'Iron Gear',
    redGearPort,
    reserved,
    powerNodes
  );

  const redStartTile: GridCoord = {
    gx: redOutPort.gx + CAPYTORIO_DIR_DX[redOutPort.dir],
    gz: redOutPort.gz + CAPYTORIO_DIR_DZ[redOutPort.dir],
  };
  const redToLabs = buildBeltDragAction(
    engine,
    redStartTile,
    { gx: labRedPort.gx, gz: labRedPort.gz },
    labRedPort.dir,
    reserved,
    'Belt Red Science to Labs',
    'Connecting Automation (Red) Science directly to the Labs’ dedicated outer north belt.'
  );
  if (!redCopperTap.ok || !redGearTap.ok || !redToLabs) {
    return {
      ok: false,
      plan: null,
      blockedReason:
        'Could not route Copper Plates, Iron Gears, and Red Science belts cleanly to the Labs.',
    };
  }

  phases.push({
    id: 'science_red_wing',
    title: 'Automate Red Science',
    summary: 'Tap Copper Plates and Iron Gears into 2 Automation Science assemblers and belt packs straight into the Labs.',
    actions: [
      ...stampBeltMachinesFirstThenBuildings(redInst),
      ...redPowerBridge,
      ...redCopperTap.actions,
      ...redGearTap.actions,
      redToLabs,
    ],
  });

  // Phase 4: Green Science Wing (Logistic science pack)
  const greenCands = searchBestStampPlacements(
    engine,
    GREEN_SCIENCE_WING_STAMP,
    { gx: labGreenPort.gx, gz: labGreenPort.gz },
    44,
    reserved,
    {
      stride: 2,
      anchors: [
        { portId: 'green_out', target: labGreenPort, weight: 1.8 },
        { target: readiness.factoryCenter, weight: 1.0 },
      ],
      maxResults: 4,
    }
  );
  if (greenCands.length === 0) {
    return {
      ok: false,
      plan: null,
      blockedReason:
        'Could not find open dry ground for the Logistic (Green) Science assembly wing.',
    };
  }
  const greenInst = greenCands[0].instance;
  reserveInstantiatedStamp(reserved, greenInst, false);
  const greenBeltPort = getPort(greenInst, 'belt_in');
  const greenInsPort = getPort(greenInst, 'inserter_in');
  const greenOutPort = getPort(greenInst, 'green_out');
  const greenPowerPort = getPort(greenInst, 'power_in');

  const greenPowerBridge = planPowerLink(
    engine,
    powerNodes,
    { gx: greenPowerPort.gx, gz: greenPowerPort.gz },
    reserved,
    'Green Science Pole'
  );
  appendStampPowerNodes(powerNodes, greenInst);

  const greenBeltTap = buildTapAndBeltActions(
    engine,
    'transport_belt',
    'Transport Belt',
    greenBeltPort,
    reserved,
    powerNodes
  );
  const greenInsTap = buildTapAndBeltActions(
    engine,
    'inserter',
    'Inserter',
    greenInsPort,
    reserved,
    powerNodes
  );

  const greenStartTile: GridCoord = {
    gx: greenOutPort.gx + CAPYTORIO_DIR_DX[greenOutPort.dir],
    gz: greenOutPort.gz + CAPYTORIO_DIR_DZ[greenOutPort.dir],
  };
  const greenToLabs = buildBeltDragAction(
    engine,
    greenStartTile,
    { gx: labGreenPort.gx, gz: labGreenPort.gz },
    labGreenPort.dir,
    reserved,
    'Belt Green Science to Labs',
    'Routing Logistic (Green) Science onto its own dedicated north belt so Red and Green never block each other.'
  );
  if (!greenBeltTap.ok || !greenInsTap.ok || !greenToLabs) {
    return {
      ok: false,
      plan: null,
      blockedReason:
        'Could not route Transport Belts, Inserters, and Green Science belts cleanly to the Labs.',
    };
  }

  phases.push({
    id: 'science_green_wing',
    title: 'Automate Green Science',
    summary: 'Tap Transport Belts and Inserters from the Starter Mall into 2 Logistic Science assemblers feeding all 4 Labs.',
    actions: [
      ...stampBeltMachinesFirstThenBuildings(greenInst),
      ...greenPowerBridge,
      ...greenBeltTap.actions,
      ...greenInsTap.actions,
      greenToLabs,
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
export function planMilitaryScienceWingForEngine(
  engine: CapytorioFactoryEngine,
  labMilitaryPortOverride: ResolvedStampPort | null = null,
  labAnchorsOverride: GridCoord[] | null = null
): ScienceTutorialPlanResult {
  const readiness = inspectScienceFactoryReadiness(engine);
  const reserved = new Set<string>();
  const powerNodes = collectExistingPowerNodes(engine);

  // Locate Lab Military input port (either passed from Stage 1 or detected from live Labs)
  let labMilitaryPort = labMilitaryPortOverride;
  let labAnchors: GridCoord[] = labAnchorsOverride ? [...labAnchorsOverride] : [];
  if (labAnchors.length === 0) {
    const machines = engine.getMachines();
    for (let i = 0; i < machines.length; i++) {
      const m = machines[i];
      if (m.type === 'lab' && (m.variantItemId ?? 'lab') === 'lab') {
        labAnchors.push({ gx: m.gx, gz: m.gz });
      }
    }
  }
  if (!labMilitaryPort && labAnchors.length > 0) {
    // Fallback: pick an open belt tile adjacent to the first Lab so we can feed it with an inserter
    const firstLab = labAnchors[0];
    const beltsNearLab = engine
      .getMachines()
      .filter(
        (m) =>
          m.type === 'belt' &&
          Math.abs(m.gx - firstLab.gx) <= 6 &&
          Math.abs(m.gz - firstLab.gz) <= 6
      );
    if (beltsNearLab.length > 0) {
      // Prefer the belt farthest on the south side of the first Lab
      beltsNearLab.sort((a, b) => b.gz - a.gz);
      const b = beltsNearLab[0];
      labMilitaryPort = {
        id: 'military_in',
        kind: 'belt',
        flow: 'input',
        gx: b.gx,
        gz: b.gz,
        dir: b.dir,
        resourceTag: 'military_science_pack',
      };
    }
  }
  if (!labMilitaryPort) {
    return {
      ok: false,
      plan: null,
      blockedReason: 'Could not locate the Lab array Military Science input belt.',
    };
  }

  const phases: ScienceTutorialPhase[] = [];

  // 1) Place Military Science Pack Wing near the Lab Military input belt
  const milPackCands = searchBestStampPlacements(
    engine,
    MILITARY_SCIENCE_PACK_STAMP,
    { gx: labMilitaryPort.gx, gz: labMilitaryPort.gz },
    48,
    reserved,
    {
      stride: 2,
      anchors: [
        { portId: 'military_out', target: labMilitaryPort, weight: 2.0 },
        { target: readiness.factoryCenter, weight: 0.8 },
      ],
      maxResults: 4,
    }
  );
  if (milPackCands.length === 0) {
    return {
      ok: false,
      plan: null,
      blockedReason: 'Could not find open dry ground for the Military Science assembly wing.',
    };
  }
  const milPackInst = milPackCands[0].instance;
  reserveInstantiatedStamp(reserved, milPackInst, false);
  const milPiercingPort = getPort(milPackInst, 'piercing_in');
  const milGrenadePort = getPort(milPackInst, 'grenade_in');
  const milWallPort = getPort(milPackInst, 'wall_in');
  const milOutPort = getPort(milPackInst, 'military_out');
  const milPowerPort = getPort(milPackInst, 'power_in');
  const milPackPowerBridge = planPowerLink(
    engine,
    powerNodes,
    { gx: milPowerPort.gx, gz: milPowerPort.gz },
    reserved,
    'Military Wing Pole'
  );
  appendStampPowerNodes(powerNodes, milPackInst);

  // 2) Place Steel & Piercing Rounds Cell near the Military Pack Wing
  const ammoCands = searchBestStampPlacements(
    engine,
    MILITARY_STEEL_AMMO_STAMP,
    { gx: milPiercingPort.gx, gz: milPiercingPort.gz },
    52,
    reserved,
    {
      stride: 2,
      anchors: [
        { portId: 'piercing_out', target: milPiercingPort, weight: 1.6 },
        { target: readiness.factoryCenter, weight: 1.0 },
      ],
      maxResults: 4,
    }
  );
  if (ammoCands.length === 0) {
    return {
      ok: false,
      plan: null,
      blockedReason: 'Could not find open dry ground for the Steel & Piercing Rounds cell.',
    };
  }
  const ammoInst = ammoCands[0].instance;
  reserveInstantiatedStamp(reserved, ammoInst, false);
  const ammoIronPort = getPort(ammoInst, 'iron_in');
  const ammoCoalPort = getPort(ammoInst, 'coal_in');
  const ammoCopperPort = getPort(ammoInst, 'copper_in');
  const ammoOutPort = getPort(ammoInst, 'piercing_out');
  const ammoPowerPort = getPort(ammoInst, 'power_in');
  const ammoPowerBridge = planPowerLink(
    engine,
    powerNodes,
    { gx: ammoPowerPort.gx, gz: ammoPowerPort.gz },
    reserved,
    'Ammo Cell Pole'
  );
  appendStampPowerNodes(powerNodes, ammoInst);

  // 3) Place Grenade & Wall Cell near the Military Pack Wing
  const gwCands = searchBestStampPlacements(
    engine,
    MILITARY_GRENADE_WALL_STAMP,
    { gx: milGrenadePort.gx, gz: milGrenadePort.gz },
    52,
    reserved,
    {
      stride: 2,
      anchors: [
        { portId: 'grenade_out', target: milGrenadePort, weight: 1.4 },
        { portId: 'wall_out', target: milWallPort, weight: 1.4 },
        { target: readiness.factoryCenter, weight: 0.9 },
      ],
      maxResults: 4,
    }
  );
  if (gwCands.length === 0) {
    return {
      ok: false,
      plan: null,
      blockedReason: 'Could not find open dry ground for the Grenade & Stone Wall cell.',
    };
  }
  const gwInst = gwCands[0].instance;
  reserveInstantiatedStamp(reserved, gwInst, false);
  const gwCoalPort = getPort(gwInst, 'coal_in');
  const gwIronPort = getPort(gwInst, 'iron_in');
  const gwBrickPort = getPort(gwInst, 'brick_in');
  const gwGrenadeOutPort = getPort(gwInst, 'grenade_out');
  const gwWallOutPort = getPort(gwInst, 'wall_out');
  const gwPowerPort = getPort(gwInst, 'power_in');
  const gwPowerBridge = planPowerLink(
    engine,
    powerNodes,
    { gx: gwPowerPort.gx, gz: gwPowerPort.gz },
    reserved,
    'Grenade & Wall Pole'
  );
  appendStampPowerNodes(powerNodes, gwInst);

  // 4) Tap inputs for Steel & Piercing Rounds Cell (Iron, Copper, Coal)
  const ammoIronTap = buildTapAndBeltActions(
    engine,
    'iron_plate',
    'Iron Plate (Ammo)',
    ammoIronPort,
    reserved,
    powerNodes
  );
  const ammoCopperTap = buildTapAndBeltActions(
    engine,
    'copper_plate',
    'Copper Plate (Ammo)',
    ammoCopperPort,
    reserved,
    powerNodes
  );
  let ammoCoalActions: ScienceTutorialAction[] = [];
  const ammoCoalTap = buildTapAndBeltActions(
    engine,
    'coal',
    'Coal (Steel Furnace)',
    ammoCoalPort,
    reserved,
    powerNodes
  );
  if (ammoCoalTap.ok) {
    ammoCoalActions = ammoCoalTap.actions;
  } else {
    const drillPlan = planFallbackCoalDrill(engine, ammoCoalPort, reserved);
    if (!drillPlan) {
      return {
        ok: false,
        plan: null,
        blockedReason: 'Could not find a Coal supply for the Steel smelting furnace.',
      };
    }
    const drillPow = planPowerLink(
      engine,
      powerNodes,
      drillPlan.powerAnchor,
      reserved,
      'Coal Drill Grid Pole'
    );
    powerNodes.push({
      gx: drillPlan.powerAnchor.gx,
      gz: drillPlan.powerAnchor.gz,
      poleId: 'small_electric_pole',
    });
    const drillBelt = buildBeltDragAction(
      engine,
      drillPlan.beltStart,
      { gx: ammoCoalPort.gx, gz: ammoCoalPort.gz },
      ammoCoalPort.dir,
      reserved,
      'Belt Coal to Steel Furnace',
      'Feeding Coal directly from a fresh Electric Mining Drill into our Steel Furnace.'
    );
    if (!drillBelt) {
      return {
        ok: false,
        plan: null,
        blockedReason: 'Could not route Coal belt from the Coal patch to the Steel Furnace.',
      };
    }
    ammoCoalActions = [...drillPlan.machines, ...drillPow, drillBelt];
  }

  if (!ammoIronTap.ok || !ammoCopperTap.ok) {
    return {
      ok: false,
      plan: null,
      blockedReason: 'Could not tap Iron and Copper plates for the Steel & Piercing Rounds cell.',
    };
  }

  phases.push({
    id: 'science_military_ammo',
    title: 'Build Steel & Piercing Rounds Cell',
    summary: 'Smelt Steel Plates and assemble Firearm -> Piercing Rounds Magazines with direct insertion.',
    actions: [
      ...stampBeltMachinesFirstThenBuildings(ammoInst),
      ...ammoPowerBridge,
      ...ammoIronTap.actions,
      ...ammoCopperTap.actions,
      ...ammoCoalActions,
    ],
  });

  // 5) Tap inputs for Grenade & Stone Wall Cell (Coal, Iron, Stone Brick)
  const gwIronTap = buildTapAndBeltActions(
    engine,
    'iron_plate',
    'Iron Plate (Grenade)',
    gwIronPort,
    reserved,
    powerNodes
  );
  const gwBrickTap = buildTapAndBeltActions(
    engine,
    'stone_brick',
    'Stone Brick (Wall)',
    gwBrickPort,
    reserved,
    powerNodes
  );
  let gwCoalActions: ScienceTutorialAction[] = [];
  const gwCoalTap = buildTapAndBeltActions(
    engine,
    'coal',
    'Coal (Grenade)',
    gwCoalPort,
    reserved,
    powerNodes
  );
  if (gwCoalTap.ok) {
    gwCoalActions = gwCoalTap.actions;
  } else {
    const drillPlan = planFallbackCoalDrill(engine, gwCoalPort, reserved);
    if (!drillPlan) {
      return {
        ok: false,
        plan: null,
        blockedReason: 'Could not find a Coal supply for the Grenade assembler.',
      };
    }
    const drillPow = planPowerLink(
      engine,
      powerNodes,
      drillPlan.powerAnchor,
      reserved,
      'Grenade Coal Pole'
    );
    powerNodes.push({
      gx: drillPlan.powerAnchor.gx,
      gz: drillPlan.powerAnchor.gz,
      poleId: 'small_electric_pole',
    });
    const drillBelt = buildBeltDragAction(
      engine,
      drillPlan.beltStart,
      { gx: gwCoalPort.gx, gz: gwCoalPort.gz },
      gwCoalPort.dir,
      reserved,
      'Belt Coal to Grenade Assembler',
      'Supplying Coal straight into the Grenade assembler for Military Science.'
    );
    if (!drillBelt) {
      return {
        ok: false,
        plan: null,
        blockedReason: 'Could not route Coal belt to the Grenade assembler.',
      };
    }
    gwCoalActions = [...drillPlan.machines, ...drillPow, drillBelt];
  }

  if (!gwIronTap.ok || !gwBrickTap.ok) {
    return {
      ok: false,
      plan: null,
      blockedReason: 'Could not tap Iron Plates and Stone Bricks for Grenades and Walls.',
    };
  }

  phases.push({
    id: 'science_military_grenade_wall',
    title: 'Build Grenade & Stone Wall Cell',
    summary: 'Combine Coal + Iron Plates into Grenades and Starter Stone Bricks into Stone Walls.',
    actions: [
      ...stampBeltMachinesFirstThenBuildings(gwInst),
      ...gwPowerBridge,
      ...gwIronTap.actions,
      ...gwBrickTap.actions,
      ...gwCoalActions,
    ],
  });

  // 6) Connect Piercing Rounds, Grenades, and Walls into Military Science Wing -> Labs Belt 2
  const piercingStart: GridCoord = {
    gx: ammoOutPort.gx + CAPYTORIO_DIR_DX[ammoOutPort.dir],
    gz: ammoOutPort.gz + CAPYTORIO_DIR_DZ[ammoOutPort.dir],
  };
  const grenadeStart: GridCoord = {
    gx: gwGrenadeOutPort.gx + CAPYTORIO_DIR_DX[gwGrenadeOutPort.dir],
    gz: gwGrenadeOutPort.gz + CAPYTORIO_DIR_DZ[gwGrenadeOutPort.dir],
  };
  const wallStart: GridCoord = {
    gx: gwWallOutPort.gx + CAPYTORIO_DIR_DX[gwWallOutPort.dir],
    gz: gwWallOutPort.gz + CAPYTORIO_DIR_DZ[gwWallOutPort.dir],
  };
  const milStart: GridCoord = {
    gx: milOutPort.gx + CAPYTORIO_DIR_DX[milOutPort.dir],
    gz: milOutPort.gz + CAPYTORIO_DIR_DZ[milOutPort.dir],
  };

  const piercingBelt = buildBeltDragAction(
    engine,
    piercingStart,
    { gx: milPiercingPort.gx, gz: milPiercingPort.gz },
    milPiercingPort.dir,
    reserved,
    'Belt Piercing Rounds to Military Science',
    'Feeding Piercing Rounds Magazines onto Military Science’s top input belt.'
  );
  const grenadeBelt = buildBeltDragAction(
    engine,
    grenadeStart,
    { gx: milGrenadePort.gx, gz: milGrenadePort.gz },
    milGrenadePort.dir,
    reserved,
    'Belt Grenades to Military Science',
    'Feeding Grenades onto Military Science’s inner north input belt.'
  );
  const wallBelt = buildBeltDragAction(
    engine,
    wallStart,
    { gx: milWallPort.gx, gz: milWallPort.gz },
    milWallPort.dir,
    reserved,
    'Belt Stone Walls to Military Science',
    'Feeding Stone Walls onto Military Science’s outer south input belt.'
  );
  const milToLabsBelt = buildBeltDragAction(
    engine,
    milStart,
    { gx: labMilitaryPort.gx, gz: labMilitaryPort.gz },
    labMilitaryPort.dir,
    reserved,
    'Belt Military Science to Labs',
    'Delivering Military Science Packs along the Labs’ south belt so Red, Green, and Military all research in parallel.'
  );

  if (!piercingBelt || !grenadeBelt || !wallBelt || !milToLabsBelt) {
    return {
      ok: false,
      plan: null,
      blockedReason:
        'Could not route Piercing Rounds, Grenades, Walls, and Military Science belts to the Labs.',
    };
  }

  phases.push({
    id: 'science_military_pack_wing',
    title: 'Automate Military Science & Link Labs',
    summary: 'Assemble Military Science Packs from Piercing Rounds, Grenades, and Walls and feed all 4 Labs.',
    actions: [
      ...stampBeltMachinesFirstThenBuildings(milPackInst),
      ...milPackPowerBridge,
      piercingBelt,
      grenadeBelt,
      wallBelt,
      milToLabsBelt,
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
