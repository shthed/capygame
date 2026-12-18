// Declarative Parametric Stamps for the Capytorio Science & Labs Autopilot Tutorial
// Extracted from CapytorioTutorialSciencePlanner.ts — verified tile-by-tile, zero belt mixing.
// Routed to `feature-capytorio-tutorial-science` via Vite prefix match.

import type { CapytorioDirection } from '../core/CapytorioData';
import type {
  TutorialStampMachineEntry,
  TutorialStampSpec,
} from './CapytorioTutorialStampEngine';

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
      toolId: 'steel_furnace',
      lx: 0,
      lz: 5,
      dir: 0,
      label: 'Steel Furnace',
      thought: 'Smelt extra Steel here at 2x speed so Engines and later science packs stay stocked.',
    },
    {
      machineType: 'furnace',
      toolId: 'steel_furnace',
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
