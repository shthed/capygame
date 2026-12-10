// Pure Deterministic Parametric Production Bay Synthesizer for Capytorio Autopilot Tutorials
// Converts `ProductionDagPlan` nodes from `CapytorioRecipeDagSolver` into flush-aligned (`lx = 0`),
// corridor-head-fed, corridor-head-drained, outward-expandable `TutorialStampSpec` bays plus matching
// repeatable extension slices (zero Three.js dependencies — 100% unit-testable via node:test).

import {
  RECIPE_BY_ID,
  ALL_RECIPE_BY_ID,
  type CapytorioDirection,
  type CapytorioItemId,
  type CapytorioMachineType,
  type CapytorioRecipeId,
} from '../core/CapytorioData';
import type { CapytorioFactoryEngine } from '../sim/CapytorioFactoryEngine';
import {
  analyzeDagLayoutAffinities,
  BELT_ITEMS_PER_SEC,
  type BeltTierId,
  type ProductionDagNode,
  type ProductionDagPlan,
} from './CapytorioRecipeDagSolver';
import type {
  TutorialStampMachineEntry,
  TutorialStampPort,
  TutorialStampSpec,
} from './CapytorioTutorialStampEngine';

export type BayArchetype =
  | 'lab_array'
  | 'dual_row_mirrored'
  | 'paired_shared_input'
  | 'direct_insertion_ratio'
  | 'single_row_multi_input'
  | 'fluid_chem_row';

export type BayPoleTier = 'small_electric_pole' | 'medium_electric_pole' | 'substation';
export type BayAssemblerTier = 'assembling_machine_1' | 'assembling_machine_2';

export interface BayGenerationPolicy {
  poleTier: BayPoleTier;
  assemblerTier: BayAssemblerTier;
  beltTier: BeltTierId;
  allowHalfBeltInputs: boolean;
}

export interface BayInputPortRequirement {
  portId: string;
  /** Single item or 2 half-belt-merged items entering this corridor-head port. */
  items: CapytorioItemId[];
  /** Individual throughput demand per item in `items` (items/sec or L/sec). */
  ratesPerSec: number[];
  isFluid: boolean;
  /** True when `items.length === 2` and corridor router must emit a half-belt T-merger into `portId`. */
  requiresHalfBeltMerge: boolean;
}

export interface BayOutputPortStream {
  portId: string;
  itemId: CapytorioItemId;
  ratePerSec: number;
  isFluid: boolean;
}

export interface SynthesizedBayPlan {
  id: string;
  name: string;
  archetype: BayArchetype;
  recipes: CapytorioRecipeId[];
  /** Primary output item IDs produced by this bay (empty for `lab_array`). */
  outputItems: CapytorioItemId[];
  /** Flush `lx = 0`, corridor-head I/O base bay stamp (outward tail `+X` stays 100% open). */
  baseStamp: TutorialStampSpec;
  /** Matching repeatable outward extension slice (splices directly onto `lx = baseStamp.width`). */
  extensionStamp: TutorialStampSpec | null;
  /** Corridor-head input requirements (all ports live on `lx = 0`). */
  inputs: BayInputPortRequirement[];
  /** Corridor-head output streams (all ports live on `lx = 0`). */
  outputs: BayOutputPortStream[];
  /** Number of machines placed in `baseStamp`. */
  machineCount: number;
  /** Estimated outward expansion runway depth reserved beyond `baseStamp.width`. */
  expansionRunwayWidth: number;
}

/**
 * Resolves compact, tech-aware bay generation policy from live engine state:
 * - Defaults to tucked `small_electric_pole` inside 3-tile inserter strips (zero bay-size drift).
 * - Upgrades to `medium_electric_pole` or `substation` only when unlocked AND stocked (or Free Build).
 * - Defaults to `assembling_machine_1` + yellow `transport_belt`, upgrading to `assembling_machine_2`
 *   for fluid recipes or when unlocked AND stocked.
 */
export function resolveBayGenerationPolicy(
  engine: CapytorioFactoryEngine | null | undefined,
  overrides: Partial<BayGenerationPolicy> = {}
): BayGenerationPolicy {
  let poleTier: BayPoleTier = 'small_electric_pole';
  let assemblerTier: BayAssemblerTier = 'assembling_machine_1';
  const beltTier: BeltTierId = overrides.beltTier ?? 'transport_belt';

  if (engine) {
    const stockOf = (itemId: CapytorioItemId): number =>
      engine.getPocketItemCount(itemId) + (engine.landingPadStorage[itemId] ?? 0);

    if (
      engine.unlockedTechs.has('electric_energy_distribution_2') &&
      (engine.freeBuildMode || stockOf('substation') >= 4)
    ) {
      poleTier = 'substation';
    } else if (
      engine.unlockedTechs.has('electric_energy_distribution_1') &&
      (engine.freeBuildMode || stockOf('medium_electric_pole') >= 6)
    ) {
      poleTier = 'medium_electric_pole';
    }

    if (
      engine.unlockedTechs.has('automation_2') &&
      (engine.freeBuildMode || stockOf('assembling_machine_2') >= 6)
    ) {
      assemblerTier = 'assembling_machine_2';
    }
  }

  return {
    poleTier: overrides.poleTier ?? poleTier,
    assemblerTier: overrides.assemblerTier ?? assemblerTier,
    beltTier,
    allowHalfBeltInputs: overrides.allowHalfBeltInputs ?? true,
  };
}

function buildBeltRow(
  xStart: number,
  xEnd: number,
  lz: number,
  dir: CapytorioDirection,
  beltTool: BeltTierId,
  label: string
): TutorialStampMachineEntry[] {
  const out: TutorialStampMachineEntry[] = [];
  for (let lx = xStart; lx <= xEnd; lx++) {
    out.push({
      machineType: 'belt',
      toolId: beltTool,
      lx,
      lz,
      dir,
      label,
    });
  }
  return out;
}

/**
 * Emits power poles cleanly inside a 1-tile inserter strip (`lx = x0 + 2` for each 3-tile machine column).
 * Keeps bay dimensions 100% invariant across all pole tiers:
 * - `small_electric_pole`: placed at every 2nd column + last column (wire span <= 6.0 <= 7.5, 100% coverage)
 * - `medium_electric_pole`: placed at every 2nd column + last column (wire span <= 6.0 <= 9.0, 7x7 supply)
 * - `substation`: falls back cleanly to `medium_electric_pole` / `small_electric_pole` inside 1-tile strips
 *   (because substations are 2x2 and would widen bays); `resolveStripPoleTool` guarantees 1x1 strip fit.
 */
function resolveStripPoleTool(policy: BayGenerationPolicy): CapytorioItemId {
  if (policy.poleTier === 'medium_electric_pole' || policy.poleTier === 'substation') {
    return 'medium_electric_pole';
  }
  return 'small_electric_pole';
}

function emitStripPoles(
  entries: TutorialStampMachineEntry[],
  cols: number,
  lz: number,
  poleTool: CapytorioItemId,
  labelPrefix: string,
  strideCols: number = 2
): number[] {
  const placedXs: number[] = [];
  if (cols <= 0) return placedXs;
  const step = Math.max(1, strideCols);
  for (let c = 0; c < cols; c += step) {
    const lx = c * 3 + 2;
    placedXs.push(lx);
    entries.push({
      machineType: 'chest',
      toolId: poleTool,
      lx,
      lz,
      dir: 0,
      label: `${labelPrefix} #${placedXs.length}`,
    });
  }
  const lastLx = (cols - 1) * 3 + 2;
  if (placedXs[placedXs.length - 1] !== lastLx) {
    placedXs.push(lastLx);
    entries.push({
      machineType: 'chest',
      toolId: poleTool,
      lx: lastLx,
      lz,
      dir: 0,
      label: `${labelPrefix} #${placedXs.length}`,
    });
  }
  return placedXs;
}

function resolveAssemblerToolForRecipe(
  recipeId: CapytorioRecipeId,
  policy: BayGenerationPolicy
): CapytorioItemId {
  const rec = RECIPE_BY_ID.get(recipeId) ?? ALL_RECIPE_BY_ID.get(recipeId);
  const needsFluid = Boolean(
    rec && ((rec.fluidIngredients && rec.fluidIngredients.length > 0) || (rec.fluidResults && rec.fluidResults.length > 0))
  );
  if (needsFluid) {
    const cat = (rec?.craftingCategory ?? '').toLowerCase();
    if (cat === 'oil-processing') return 'oil_refinery';
    if (cat === 'chemistry' || cat === 'chemistry-or-cryogenics') return 'chemical_plant';
    return 'assembling_machine_2';
  }
  return policy.assemblerTier;
}

// ---------------------------------------------------------------------------
// Archetype 1: 9-Tile, 8-Pack-Ready Expandable Lab Array
// ---------------------------------------------------------------------------

/**
 * Synthesizes a flush-aligned (`lx = 0`), 9-tile-tall Research Lab Array capable of receiving
 * all 7 Capys World + Orbital Science Packs (plus 1 reserved planetary lane) with zero rework:
 * - Row 0 (East): North Outer Belt — Purple (`production_science_pack`) + Yellow (`utility_science_pack`)
 * - Row 1 (East): North Inner Belt — Red (`automation_science_pack`) + Green (`logistic_science_pack`)
 * - Row 2: North Inserter + Pole strip (long-handed -> Row 0, standard -> Row 1, pole at `x0 + 2`)
 * - Rows 3..5: `labCount` x `3x3` Labs (`lx = 0, 3, 6, ...`)
 * - Row 6: South Inserter + Pole strip (long-handed -> Row 8, standard -> Row 7, pole at `x0 + 2`)
 * - Row 7 (East): South Inner Belt — Military (`military_science_pack`) + Blue (`chemical_science_pack`)
 * - Row 8 (East): South Outer Belt — Space (`space_science_pack`) + future planetary slot
 */
export function synthesizeLabArrayBay(
  labCount: number = 4,
  policy: BayGenerationPolicy = {
    poleTier: 'small_electric_pole',
    assemblerTier: 'assembling_machine_1',
    beltTier: 'transport_belt',
    allowHalfBeltInputs: true,
  }
): SynthesizedBayPlan {
  const count = Math.max(2, Math.trunc(labCount));
  const poleTool = resolveStripPoleTool(policy);
  const beltTool = policy.beltTier;

  const buildLabStamp = (
    id: string,
    name: string,
    nLabs: number,
    runwayW: number,
    includeThought: boolean
  ): TutorialStampSpec => {
    const width = nLabs * 3;
    const entries: TutorialStampMachineEntry[] = [
      ...buildBeltRow(0, width - 1, 0, 1, beltTool, 'Lab Purple+Yellow Science Belt'),
      ...buildBeltRow(0, width - 1, 1, 1, beltTool, 'Lab Red+Green Science Belt'),
      ...buildBeltRow(0, width - 1, 7, 1, beltTool, 'Lab Military+Blue Science Belt'),
      ...buildBeltRow(0, width - 1, 8, 1, beltTool, 'Lab Space Science Belt'),
    ];
    for (let i = 0; i < nLabs; i++) {
      const x0 = i * 3;
      entries.push({
        machineType: 'lab',
        toolId: 'lab',
        lx: x0,
        lz: 3,
        dir: 0,
        label: `Research Lab #${i + 1}`,
        ...(includeThought && i === 0
          ? {
              thought:
                'This 9-tile Lab row accepts up to 8 science packs (Red+Green & Purple+Yellow on top, Military+Blue & Space on bottom) and extends cleanly outward!',
            }
          : {}),
      });
      // North inserters: long-handed reaches Row 0 (Purple+Yellow), standard reaches Row 1 (Red+Green)
      entries.push(
        {
          machineType: 'inserter',
          toolId: 'long_handed_inserter',
          lx: x0,
          lz: 2,
          dir: 2,
          label: `Lab #${i + 1} Purple+Yellow Inserter`,
        },
        {
          machineType: 'inserter',
          toolId: 'inserter',
          lx: x0 + 1,
          lz: 2,
          dir: 2,
          label: `Lab #${i + 1} Red+Green Inserter`,
        }
      );
      // South inserters: long-handed reaches Row 8 (Space), standard reaches Row 7 (Military+Blue)
      entries.push(
        {
          machineType: 'inserter',
          toolId: 'long_handed_inserter',
          lx: x0,
          lz: 6,
          dir: 0,
          label: `Lab #${i + 1} Space Inserter`,
        },
        {
          machineType: 'inserter',
          toolId: 'inserter',
          lx: x0 + 1,
          lz: 6,
          dir: 0,
          label: `Lab #${i + 1} Military+Blue Inserter`,
        }
      );
    }
    const northPoles = emitStripPoles(entries, nLabs, 2, poleTool, 'Lab North Pole', 2);
    emitStripPoles(entries, nLabs, 6, poleTool, 'Lab South Pole', 2);

    const ports: TutorialStampPort[] = [
      { id: 'purple_yellow_in', kind: 'belt', flow: 'input', lx: 0, lz: 0, dir: 1, resourceTag: 'production_science_pack' },
      { id: 'red_green_in', kind: 'belt', flow: 'input', lx: 0, lz: 1, dir: 1, resourceTag: 'automation_science_pack' },
      { id: 'military_in', kind: 'belt', flow: 'input', lx: 0, lz: 7, dir: 1, resourceTag: 'military_science_pack' },
      { id: 'blue_in', kind: 'belt', flow: 'input', lx: 0, lz: 8, dir: 1, resourceTag: 'chemical_science_pack' },
      { id: 'power_in', kind: 'power', flow: 'bidirectional', lx: northPoles[0] ?? 2, lz: 2, dir: 0 },
    ];

    return {
      id,
      name,
      width,
      height: 9,
      allowMirror: true,
      entries,
      ports,
      expansionRunway: { lx: width, lz: 0, width: runwayW, height: 9, required: false },
    };
  };

  const baseStamp = buildLabStamp(
    `spine_lab_array_${count}`,
    `${count}-Lab 8-Pack Research Array`,
    count,
    24,
    true
  );
  const extensionStamp = buildLabStamp(
    'spine_lab_extension_2',
    '2-Lab Repeatable Extension Slice',
    2,
    12,
    false
  );

  return {
    id: 'bay_science_labs',
    name: `${count}-Lab Research Array`,
    archetype: 'lab_array',
    recipes: [],
    outputItems: [],
    baseStamp,
    extensionStamp,
    inputs: [
      {
        portId: 'red_green_in',
        items: ['automation_science_pack', 'logistic_science_pack'],
        ratesPerSec: [0.5, 0.5],
        isFluid: false,
        requiresHalfBeltMerge: true,
      },
      {
        portId: 'military_in',
        items: ['military_science_pack'],
        ratesPerSec: [0.5],
        isFluid: false,
        requiresHalfBeltMerge: false,
      },
      {
        portId: 'blue_in',
        items: ['chemical_science_pack', 'space_science_pack'],
        ratesPerSec: [0.5, 0.5],
        isFluid: false,
        requiresHalfBeltMerge: true,
      },
      {
        portId: 'purple_yellow_in',
        items: ['production_science_pack', 'utility_science_pack'],
        ratesPerSec: [0.5, 0.5],
        isFluid: false,
        requiresHalfBeltMerge: true,
      },
    ],
    outputs: [],
    machineCount: count,
    expansionRunwayWidth: 24,
  };
}

// ---------------------------------------------------------------------------
// Archetype 2: Dual-Row Mirrored Bay (1-2 Solid Inputs, Flush lx=0, Outward Expandable)
// ---------------------------------------------------------------------------

export interface DualRowMirroredOptions {
  recipeId: CapytorioRecipeId;
  outputItemId: CapytorioItemId;
  solidInputs: Array<{ itemId: CapytorioItemId; ratePerSec: number }>;
  outputRatePerSec: number;
  /** Total assemblers across both mirrored rows (rounded up to even >= 2). */
  machineCount: number;
  policy: BayGenerationPolicy;
  labelPrefix?: string;
  thought?: string;
}

/**
 * Synthesizes a flush-aligned (`lx = 0`) Dual-Row Mirrored assembler bay:
 * - Compact 10-tile mode (1 input belt: either 1 solid input OR 2 half-belt-merged inputs):
 *   - Rows 0..2: North assemblers (`cols` wide)
 *   - Row 3: North inserters (standard picks Row 4 In, long-handed drops Row 5 Out) + Poles
 *   - Row 4 (East): Center Input Belt (`in_0` at `(0,4)`)
 *   - Row 5 (West): Center Output Belt (`out_0` at `(0,5)`)
 *   - Row 6: South inserters (long-handed picks Row 4 In, standard drops Row 5 Out) + Poles
 *   - Rows 7..9: South assemblers (`cols` wide)
 * - Dual-belt 14-tile mode (when 2 solid inputs cannot share half-lanes due to throughput > 50% belt):
 *   - Row 0 (West) & Row 13 (West): Outer output belts (`out_north`, `out_south`)
 *   - Rows 6 & 7 (East): Shared center full input belts (`in_0`, `in_1`)
 */
export function synthesizeDualRowMirroredBay(opts: DualRowMirroredOptions): SynthesizedBayPlan {
  const { recipeId, outputItemId, solidInputs, outputRatePerSec, policy } = opts;
  const cols = Math.max(1, Math.ceil(Math.max(2, opts.machineCount) / 2));
  const totalMachines = cols * 2;
  const asmTool = resolveAssemblerToolForRecipe(recipeId, policy);
  const poleTool = resolveStripPoleTool(policy);
  const beltTool = policy.beltTier;
  const halfBeltCap = BELT_ITEMS_PER_SEC[beltTool] * 0.5;
  const prefix = opts.labelPrefix ?? recipeId.replace(/_/g, ' ');

  const canUseSingleCenterInputBelt =
    solidInputs.length <= 1 ||
    (solidInputs.length === 2 &&
      policy.allowHalfBeltInputs &&
      solidInputs[0].ratePerSec <= halfBeltCap + 1e-6 &&
      solidInputs[1].ratePerSec <= halfBeltCap + 1e-6);

  if (canUseSingleCenterInputBelt) {
    const buildCompactStamp = (
      id: string,
      name: string,
      nCols: number,
      runwayW: number,
      includeThought: boolean
    ): TutorialStampSpec => {
      const width = nCols * 3;
      const entries: TutorialStampMachineEntry[] = [
        ...buildBeltRow(0, width - 1, 4, 1, beltTool, `${prefix} Input Belt`),
        ...buildBeltRow(0, width - 1, 5, 3, beltTool, `${prefix} Output Belt`),
      ];
      for (let c = 0; c < nCols; c++) {
        const x0 = c * 3;
        entries.push(
          {
            machineType: 'assembler',
            toolId: asmTool,
            lx: x0,
            lz: 0,
            dir: 0,
            label: `${prefix} N#${c + 1}`,
            recipeId,
            ...(includeThought && c === 0 && opts.thought ? { thought: opts.thought } : {}),
          },
          { machineType: 'inserter', toolId: 'inserter', lx: x0, lz: 3, dir: 0, label: `${prefix} N#${c + 1} In` },
          {
            machineType: 'inserter',
            toolId: 'long_handed_inserter',
            lx: x0 + 1,
            lz: 3,
            dir: 2,
            label: `${prefix} N#${c + 1} Out`,
          },
          {
            machineType: 'assembler',
            toolId: asmTool,
            lx: x0,
            lz: 7,
            dir: 0,
            label: `${prefix} S#${c + 1}`,
            recipeId,
          },
          {
            machineType: 'inserter',
            toolId: 'long_handed_inserter',
            lx: x0,
            lz: 6,
            dir: 2,
            label: `${prefix} S#${c + 1} In`,
          },
          { machineType: 'inserter', toolId: 'inserter', lx: x0 + 1, lz: 6, dir: 0, label: `${prefix} S#${c + 1} Out` }
        );
      }
      const northPoles = emitStripPoles(entries, nCols, 3, poleTool, `${prefix} N Pole`, 2);
      emitStripPoles(entries, nCols, 6, poleTool, `${prefix} S Pole`, 2);

      const ports: TutorialStampPort[] = [
        {
          id: 'in_0',
          kind: 'belt',
          flow: 'input',
          lx: 0,
          lz: 4,
          dir: 1,
          resourceTag: solidInputs[0]?.itemId,
        },
        {
          id: 'out_0',
          kind: 'belt',
          flow: 'output',
          lx: 0,
          lz: 5,
          dir: 3,
          resourceTag: outputItemId,
        },
        {
          id: 'power_in',
          kind: 'power',
          flow: 'bidirectional',
          lx: northPoles[0] ?? 2,
          lz: 3,
          dir: 0,
        },
      ];

      return {
        id,
        name,
        width,
        height: 10,
        allowMirror: true,
        entries,
        ports,
        expansionRunway: { lx: width, lz: 0, width: runwayW, height: 10, required: false },
      };
    };

    const baseStamp = buildCompactStamp(
      `spine_dual_${recipeId}_${totalMachines}`,
      `${prefix} Dual-Row (${totalMachines}x)`,
      cols,
      18,
      true
    );
    const extCols = Math.min(2, cols);
    const extensionStamp = buildCompactStamp(
      `spine_dual_${recipeId}_ext_${extCols * 2}`,
      `${prefix} Extension (+${extCols * 2}x)`,
      extCols,
      12,
      false
    );

    const requiresHalfBeltMerge = solidInputs.length === 2;
    return {
      id: `bay_${recipeId}`,
      name: `${prefix} Dual-Row`,
      archetype: 'dual_row_mirrored',
      recipes: [recipeId],
      outputItems: [outputItemId],
      baseStamp,
      extensionStamp,
      inputs: [
        {
          portId: 'in_0',
          items: solidInputs.map((i) => i.itemId),
          ratesPerSec: solidInputs.map((i) => i.ratePerSec),
          isFluid: false,
          requiresHalfBeltMerge,
        },
      ],
      outputs: [
        {
          portId: 'out_0',
          itemId: outputItemId,
          ratePerSec: outputRatePerSec,
          isFluid: false,
        },
      ],
      machineCount: totalMachines,
      expansionRunwayWidth: 18,
    };
  }

  // High-throughput 2-full-belt mirrored dual-row (height = 14)
  const buildWideStamp = (
    id: string,
    name: string,
    nCols: number,
    runwayW: number,
    includeThought: boolean
  ): TutorialStampSpec => {
    const width = nCols * 3;
    const entries: TutorialStampMachineEntry[] = [
      ...buildBeltRow(0, width - 1, 0, 3, beltTool, `${prefix} North Out Belt`),
      ...buildBeltRow(0, width - 1, 6, 1, beltTool, `${prefix} Input 0 Belt`),
      ...buildBeltRow(0, width - 1, 7, 1, beltTool, `${prefix} Input 1 Belt`),
      ...buildBeltRow(0, width - 1, 13, 3, beltTool, `${prefix} South Out Belt`),
    ];
    for (let c = 0; c < nCols; c++) {
      const x0 = c * 3;
      entries.push(
        { machineType: 'inserter', toolId: 'inserter', lx: x0 + 1, lz: 1, dir: 0, label: `${prefix} N#${c + 1} Out` },
        {
          machineType: 'assembler',
          toolId: asmTool,
          lx: x0,
          lz: 2,
          dir: 0,
          label: `${prefix} N#${c + 1}`,
          recipeId,
          ...(includeThought && c === 0 && opts.thought ? { thought: opts.thought } : {}),
        },
        { machineType: 'inserter', toolId: 'inserter', lx: x0, lz: 5, dir: 0, label: `${prefix} N#${c + 1} In 0` },
        {
          machineType: 'inserter',
          toolId: 'long_handed_inserter',
          lx: x0 + 1,
          lz: 5,
          dir: 0,
          label: `${prefix} N#${c + 1} In 1`,
        },
        { machineType: 'inserter', toolId: 'inserter', lx: x0, lz: 8, dir: 2, label: `${prefix} S#${c + 1} In 1` },
        {
          machineType: 'inserter',
          toolId: 'long_handed_inserter',
          lx: x0 + 1,
          lz: 8,
          dir: 2,
          label: `${prefix} S#${c + 1} In 0`,
        },
        {
          machineType: 'assembler',
          toolId: asmTool,
          lx: x0,
          lz: 9,
          dir: 0,
          label: `${prefix} S#${c + 1}`,
          recipeId,
        },
        { machineType: 'inserter', toolId: 'inserter', lx: x0 + 1, lz: 12, dir: 2, label: `${prefix} S#${c + 1} Out` }
      );
    }
    emitStripPoles(entries, nCols, 1, poleTool, `${prefix} Top Pole`, 2);
    const midPoles = emitStripPoles(entries, nCols, 5, poleTool, `${prefix} MidN Pole`, 2);
    emitStripPoles(entries, nCols, 8, poleTool, `${prefix} MidS Pole`, 2);
    emitStripPoles(entries, nCols, 12, poleTool, `${prefix} Bot Pole`, 2);

    return {
      id,
      name,
      width,
      height: 14,
      allowMirror: true,
      entries,
      ports: [
        { id: 'out_north', kind: 'belt', flow: 'output', lx: 0, lz: 0, dir: 3, resourceTag: outputItemId },
        { id: 'in_0', kind: 'belt', flow: 'input', lx: 0, lz: 6, dir: 1, resourceTag: solidInputs[0].itemId },
        { id: 'in_1', kind: 'belt', flow: 'input', lx: 0, lz: 7, dir: 1, resourceTag: solidInputs[1].itemId },
        { id: 'out_south', kind: 'belt', flow: 'output', lx: 0, lz: 13, dir: 3, resourceTag: outputItemId },
        { id: 'power_in', kind: 'power', flow: 'bidirectional', lx: midPoles[0] ?? 2, lz: 5, dir: 0 },
      ],
      expansionRunway: { lx: width, lz: 0, width: runwayW, height: 14, required: false },
    };
  };

  return {
    id: `bay_${recipeId}`,
    name: `${prefix} High-Throughput Dual-Row`,
    archetype: 'dual_row_mirrored',
    recipes: [recipeId],
    outputItems: [outputItemId],
    baseStamp: buildWideStamp(`spine_dual_wide_${recipeId}_${totalMachines}`, `${prefix} Wide Dual-Row`, cols, 18, true),
    extensionStamp: buildWideStamp(`spine_dual_wide_${recipeId}_ext`, `${prefix} Wide Extension`, 2, 12, false),
    inputs: [
      {
        portId: 'in_0',
        items: [solidInputs[0].itemId],
        ratesPerSec: [solidInputs[0].ratePerSec],
        isFluid: false,
        requiresHalfBeltMerge: false,
      },
      {
        portId: 'in_1',
        items: [solidInputs[1].itemId],
        ratesPerSec: [solidInputs[1].ratePerSec],
        isFluid: false,
        requiresHalfBeltMerge: false,
      },
    ],
    outputs: [
      { portId: 'out_north', itemId: outputItemId, ratePerSec: outputRatePerSec * 0.5, isFluid: false },
      { portId: 'out_south', itemId: outputItemId, ratePerSec: outputRatePerSec * 0.5, isFluid: false },
    ],
    machineCount: totalMachines,
    expansionRunwayWidth: 18,
  };
}

// ---------------------------------------------------------------------------
// Archetype 3: Paired Shared-Input Bay (e.g., Transport Belt + Inserter)
// ---------------------------------------------------------------------------

export interface PairedSharedInputOptions {
  /** Top row recipe (2 solid inputs shared with bottom row — e.g. `transport_belt`). */
  recipeA: CapytorioRecipeId;
  outputItemA: CapytorioItemId;
  outputRateA: number;
  countA: number;
  /** Bottom row recipe (2 shared inputs + 0 or 1 unique input — e.g. `inserter` with `electronic_circuit`). */
  recipeB: CapytorioRecipeId;
  outputItemB: CapytorioItemId;
  outputRateB: number;
  countB: number;
  sharedInputs: [
    { itemId: CapytorioItemId; ratePerSec: number },
    { itemId: CapytorioItemId; ratePerSec: number },
  ];
  uniqueInputB?: { itemId: CapytorioItemId; ratePerSec: number };
  policy: BayGenerationPolicy;
  thought?: string;
}

/**
 * Synthesizes a flush `lx = 0` Paired Shared-Input Bay matching the clean back-to-back layout:
 * - Row 0 (West): Recipe A Output Belt (`out_a`)
 * - Row 1: Top Output Inserters + Poles
 * - Rows 2..4: Recipe A Assemblers (`cols` wide)
 * - Row 5: North Center Inserters + Poles
 * - Row 6 (East): Shared Input 0 Belt (`shared_in_0`)
 * - Row 7 (East): Shared Input 1 Belt (`shared_in_1`)
 * - Row 8: South Center Inserters + Poles
 * - Rows 9..11: Recipe B Assemblers (`cols` wide)
 * - Row 12: Bottom Inserters (picks Row 13 unique input if present, drops Row 14 output) + Poles
 * - Row 13 (East): Recipe B Unique Input Belt (`unique_b_in`, omitted if none -> height 14 else 15)
 * - Row 14 (West): Recipe B Output Belt (`out_b`)
 */
export function synthesizePairedSharedInputBay(opts: PairedSharedInputOptions): SynthesizedBayPlan {
  const { recipeA, outputItemA, recipeB, outputItemB, sharedInputs, uniqueInputB, policy } = opts;
  const cols = Math.max(2, opts.countA, opts.countB);
  const asmToolA = resolveAssemblerToolForRecipe(recipeA, policy);
  const asmToolB = resolveAssemblerToolForRecipe(recipeB, policy);
  const poleTool = resolveStripPoleTool(policy);
  const beltTool = policy.beltTier;
  const hasUniqueB = Boolean(uniqueInputB);
  const height = hasUniqueB ? 15 : 14;
  const outBRow = hasUniqueB ? 14 : 13;

  const buildStamp = (
    id: string,
    name: string,
    nCols: number,
    runwayW: number,
    includeThought: boolean
  ): TutorialStampSpec => {
    const width = nCols * 3;
    const entries: TutorialStampMachineEntry[] = [
      ...buildBeltRow(0, width - 1, 0, 3, beltTool, `${recipeA} Output Belt`),
      ...buildBeltRow(0, width - 1, 6, 1, beltTool, `Shared ${sharedInputs[0].itemId} Belt`),
      ...buildBeltRow(0, width - 1, 7, 1, beltTool, `Shared ${sharedInputs[1].itemId} Belt`),
      ...(hasUniqueB ? buildBeltRow(0, width - 1, 13, 1, beltTool, `${recipeB} ${uniqueInputB!.itemId} Belt`) : []),
      ...buildBeltRow(0, width - 1, outBRow, 3, beltTool, `${recipeB} Output Belt`),
    ];

    for (let c = 0; c < nCols; c++) {
      const x0 = c * 3;
      entries.push(
        { machineType: 'inserter', toolId: 'inserter', lx: x0 + 1, lz: 1, dir: 0, label: `${recipeA} #${c + 1} Out` },
        {
          machineType: 'assembler',
          toolId: asmToolA,
          lx: x0,
          lz: 2,
          dir: 0,
          label: `${recipeA} Assembler #${c + 1}`,
          recipeId: recipeA,
          ...(includeThought && c === 0 && opts.thought ? { thought: opts.thought } : {}),
        },
        { machineType: 'inserter', toolId: 'inserter', lx: x0, lz: 5, dir: 0, label: `${recipeA} #${c + 1} Shared 0 In` },
        {
          machineType: 'inserter',
          toolId: 'long_handed_inserter',
          lx: x0 + 1,
          lz: 5,
          dir: 0,
          label: `${recipeA} #${c + 1} Shared 1 In`,
        },
        // South center inserters: stagger Shared 1 (lx=x0) upstream of North (lx=x0+1) so both rows share smoothly
        { machineType: 'inserter', toolId: 'inserter', lx: x0, lz: 8, dir: 2, label: `${recipeB} #${c + 1} Shared 1 In` },
        {
          machineType: 'inserter',
          toolId: 'long_handed_inserter',
          lx: x0 + 1,
          lz: 8,
          dir: 2,
          label: `${recipeB} #${c + 1} Shared 0 In`,
        },
        {
          machineType: 'assembler',
          toolId: asmToolB,
          lx: x0,
          lz: 9,
          dir: 0,
          label: `${recipeB} Assembler #${c + 1}`,
          recipeId: recipeB,
        }
      );
      if (hasUniqueB) {
        entries.push(
          { machineType: 'inserter', toolId: 'inserter', lx: x0, lz: 12, dir: 0, label: `${recipeB} #${c + 1} Unique In` },
          {
            machineType: 'inserter',
            toolId: 'long_handed_inserter',
            lx: x0 + 1,
            lz: 12,
            dir: 2,
            label: `${recipeB} #${c + 1} Out`,
          }
        );
      } else {
        entries.push({
          machineType: 'inserter',
          toolId: 'inserter',
          lx: x0 + 1,
          lz: 12,
          dir: 2,
          label: `${recipeB} #${c + 1} Out`,
        });
      }
    }

    emitStripPoles(entries, nCols, 1, poleTool, 'Paired Top Pole', 2);
    const midPoles = emitStripPoles(entries, nCols, 5, poleTool, 'Paired MidN Pole', 2);
    emitStripPoles(entries, nCols, 8, poleTool, 'Paired MidS Pole', 2);
    emitStripPoles(entries, nCols, 12, poleTool, 'Paired Bot Pole', 2);

    const ports: TutorialStampPort[] = [
      { id: 'out_a', kind: 'belt', flow: 'output', lx: 0, lz: 0, dir: 3, resourceTag: outputItemA },
      { id: 'shared_in_0', kind: 'belt', flow: 'input', lx: 0, lz: 6, dir: 1, resourceTag: sharedInputs[0].itemId },
      { id: 'shared_in_1', kind: 'belt', flow: 'input', lx: 0, lz: 7, dir: 1, resourceTag: sharedInputs[1].itemId },
      ...(hasUniqueB
        ? [
            {
              id: 'unique_b_in',
              kind: 'belt' as const,
              flow: 'input' as const,
              lx: 0,
              lz: 13,
              dir: 1 as const,
              resourceTag: uniqueInputB!.itemId,
            },
          ]
        : []),
      { id: 'out_b', kind: 'belt', flow: 'output', lx: 0, lz: outBRow, dir: 3, resourceTag: outputItemB },
      { id: 'power_in', kind: 'power', flow: 'bidirectional', lx: midPoles[0] ?? 2, lz: 5, dir: 0 },
    ];

    return {
      id,
      name,
      width,
      height,
      allowMirror: true,
      entries,
      ports,
      expansionRunway: { lx: width, lz: 0, width: runwayW, height, required: false },
    };
  };

  const inputs: BayInputPortRequirement[] = [
    {
      portId: 'shared_in_0',
      items: [sharedInputs[0].itemId],
      ratesPerSec: [sharedInputs[0].ratePerSec],
      isFluid: false,
      requiresHalfBeltMerge: false,
    },
    {
      portId: 'shared_in_1',
      items: [sharedInputs[1].itemId],
      ratesPerSec: [sharedInputs[1].ratePerSec],
      isFluid: false,
      requiresHalfBeltMerge: false,
    },
  ];
  if (hasUniqueB && uniqueInputB) {
    inputs.push({
      portId: 'unique_b_in',
      items: [uniqueInputB.itemId],
      ratesPerSec: [uniqueInputB.ratePerSec],
      isFluid: false,
      requiresHalfBeltMerge: false,
    });
  }

  return {
    id: `bay_paired_${recipeA}_${recipeB}`,
    name: `Paired ${recipeA} + ${recipeB}`,
    archetype: 'paired_shared_input',
    recipes: [recipeA, recipeB],
    outputItems: [outputItemA, outputItemB],
    baseStamp: buildStamp(
      `spine_paired_${recipeA}_${recipeB}_${cols}`,
      `Paired ${recipeA} + ${recipeB} (${cols}+${cols})`,
      cols,
      18,
      true
    ),
    extensionStamp: buildStamp(
      `spine_paired_${recipeA}_${recipeB}_ext`,
      `Paired ${recipeA} + ${recipeB} Extension (+2+2)`,
      2,
      12,
      false
    ),
    inputs,
    outputs: [
      { portId: 'out_a', itemId: outputItemA, ratePerSec: opts.outputRateA, isFluid: false },
      { portId: 'out_b', itemId: outputItemB, ratePerSec: opts.outputRateB, isFluid: false },
    ],
    machineCount: cols * 2,
    expansionRunwayWidth: 18,
  };
}

// ---------------------------------------------------------------------------
// Archetype 4: Direct-Insertion Ratio Bay (3:2 Cable->Circuit, 1:1 Pairs)
// ---------------------------------------------------------------------------

export interface DirectInsertionRatioOptions {
  producerRecipeId: CapytorioRecipeId;
  producerInputItem: CapytorioItemId;
  producerInputRatePerSec: number;
  consumerRecipeId: CapytorioRecipeId;
  consumerOutputItem: CapytorioItemId;
  consumerOutputRatePerSec: number;
  /** Consumer's external solid inputs (excluding the direct-inserted intermediate). */
  consumerExternalInputs: Array<{ itemId: CapytorioItemId; ratePerSec: number }>;
  /** Supported tile ratios: `'3:2'` (9-tile wide) or `'1:1'` (3-tile wide). */
  ratio: '3:2' | '1:1';
  tileCount: number;
  policy: BayGenerationPolicy;
  thought?: string;
}

/**
 * Synthesizes a flush `lx = 0`, 12-tile-tall Direct-Insertion Ratio Bay:
 * - `'3:2'` (e.g., 3x `copper_cable` -> 2x `electronic_circuit`, 9 tiles per repeatable slice):
 *   exact match to the classic Factorio 3:2 direct-insertion tiling!
 * - `'1:1'` (e.g., 1x `iron_stick` -> 1x `rail`, 3 tiles per repeatable slice):
 *   direct top-to-bottom inserter bridge with 1--2 external consumer inputs on Row 10 (half-belt merged if 2)
 *   and output exiting West on Row 11.
 */
export function synthesizeDirectInsertionRatioBay(
  opts: DirectInsertionRatioOptions
): SynthesizedBayPlan {
  const {
    producerRecipeId,
    producerInputItem,
    producerInputRatePerSec,
    consumerRecipeId,
    consumerOutputItem,
    consumerOutputRatePerSec,
    consumerExternalInputs,
    ratio,
    policy,
  } = opts;
  const tiles = Math.max(1, Math.trunc(opts.tileCount));
  const prodTool = resolveAssemblerToolForRecipe(producerRecipeId, policy);
  const consTool = resolveAssemblerToolForRecipe(consumerRecipeId, policy);
  const poleTool = resolveStripPoleTool(policy);
  const beltTool = policy.beltTier;

  const buildStamp = (
    id: string,
    name: string,
    nTiles: number,
    runwayW: number,
    includeThought: boolean
  ): TutorialStampSpec => {
    const tileW = ratio === '3:2' ? 9 : 3;
    const width = nTiles * tileW;
    const entries: TutorialStampMachineEntry[] = [
      ...buildBeltRow(0, width - 1, 0, 1, beltTool, `${producerRecipeId} Input Belt`),
      ...(consumerExternalInputs.length > 0
        ? buildBeltRow(0, width - 1, 10, 1, beltTool, `${consumerRecipeId} Input Belt`)
        : []),
      ...buildBeltRow(0, width - 1, 11, 3, beltTool, `${consumerRecipeId} Output Belt`),
    ];

    let firstPowerLx = 2;

    if (ratio === '3:2') {
      firstPowerLx = 2;
      for (let t = 0; t < nTiles; t++) {
        const bx = t * 9;
        // Row 1: Top input inserters & poles
        entries.push(
          { machineType: 'inserter', toolId: 'inserter', lx: bx + 1, lz: 1, dir: 2, label: `${producerRecipeId} #${t * 3 + 1} In` },
          { machineType: 'chest', toolId: poleTool, lx: bx + 2, lz: 1, dir: 0, label: `DI Top Pole W#${t + 1}` },
          { machineType: 'inserter', toolId: 'inserter', lx: bx + 4, lz: 1, dir: 2, label: `${producerRecipeId} #${t * 3 + 2} In` },
          { machineType: 'chest', toolId: poleTool, lx: bx + 6, lz: 1, dir: 0, label: `DI Top Pole E#${t + 1}` },
          { machineType: 'inserter', toolId: 'inserter', lx: bx + 7, lz: 1, dir: 2, label: `${producerRecipeId} #${t * 3 + 3} In` }
        );
        // Rows 2..4: 3x producer assemblers
        entries.push(
          {
            machineType: 'assembler',
            toolId: prodTool,
            lx: bx,
            lz: 2,
            dir: 0,
            label: `${producerRecipeId} #${t * 3 + 1}`,
            recipeId: producerRecipeId,
            ...(includeThought && t === 0 && opts.thought ? { thought: opts.thought } : {}),
          },
          { machineType: 'assembler', toolId: prodTool, lx: bx + 3, lz: 2, dir: 0, label: `${producerRecipeId} #${t * 3 + 2}`, recipeId: producerRecipeId },
          { machineType: 'assembler', toolId: prodTool, lx: bx + 6, lz: 2, dir: 0, label: `${producerRecipeId} #${t * 3 + 3}`, recipeId: producerRecipeId }
        );
        // Row 5: Direct-insertion bridge (6 inserters + 3 poles per 9-tile slice)
        entries.push(
          { machineType: 'chest', toolId: poleTool, lx: bx, lz: 5, dir: 0, label: `DI Mid Pole W#${t + 1}` },
          { machineType: 'inserter', toolId: 'inserter', lx: bx + 1, lz: 5, dir: 2, label: `DI Bridge #${t * 6 + 1}` },
          { machineType: 'inserter', toolId: 'inserter', lx: bx + 2, lz: 5, dir: 2, label: `DI Bridge #${t * 6 + 2}` },
          { machineType: 'inserter', toolId: 'inserter', lx: bx + 3, lz: 5, dir: 2, label: `DI Bridge #${t * 6 + 3}` },
          { machineType: 'chest', toolId: poleTool, lx: bx + 4, lz: 5, dir: 0, label: `DI Mid Pole C#${t + 1}` },
          { machineType: 'inserter', toolId: 'inserter', lx: bx + 5, lz: 5, dir: 2, label: `DI Bridge #${t * 6 + 4}` },
          { machineType: 'inserter', toolId: 'inserter', lx: bx + 6, lz: 5, dir: 2, label: `DI Bridge #${t * 6 + 5}` },
          { machineType: 'inserter', toolId: 'inserter', lx: bx + 7, lz: 5, dir: 2, label: `DI Bridge #${t * 6 + 6}` },
          { machineType: 'chest', toolId: poleTool, lx: bx + 8, lz: 5, dir: 0, label: `DI Mid Pole E#${t + 1}` }
        );
        // Rows 6..8: 2x consumer assemblers at bx+1 and bx+5
        entries.push(
          { machineType: 'assembler', toolId: consTool, lx: bx + 1, lz: 6, dir: 0, label: `${consumerRecipeId} #${t * 2 + 1}`, recipeId: consumerRecipeId },
          { machineType: 'assembler', toolId: consTool, lx: bx + 5, lz: 6, dir: 0, label: `${consumerRecipeId} #${t * 2 + 2}`, recipeId: consumerRecipeId }
        );
        // Row 9: Consumer external input (Row 10) & output (Row 11) + poles
        if (consumerExternalInputs.length > 0) {
          entries.push(
            { machineType: 'inserter', toolId: 'inserter', lx: bx + 1, lz: 9, dir: 0, label: `${consumerRecipeId} #${t * 2 + 1} In` },
            { machineType: 'inserter', toolId: 'inserter', lx: bx + 5, lz: 9, dir: 0, label: `${consumerRecipeId} #${t * 2 + 2} In` }
          );
        }
        entries.push(
          { machineType: 'inserter', toolId: 'long_handed_inserter', lx: bx + 2, lz: 9, dir: 2, label: `${consumerRecipeId} #${t * 2 + 1} Out` },
          { machineType: 'chest', toolId: poleTool, lx: bx + 3, lz: 9, dir: 0, label: `DI Bot Pole W#${t + 1}` },
          { machineType: 'inserter', toolId: 'long_handed_inserter', lx: bx + 6, lz: 9, dir: 2, label: `${consumerRecipeId} #${t * 2 + 2} Out` },
          { machineType: 'chest', toolId: poleTool, lx: bx + 7, lz: 9, dir: 0, label: `DI Bot Pole E#${t + 1}` }
        );
      }
    } else {
      // 1:1 direct-insertion ratio (3 tiles per slice)
      for (let t = 0; t < nTiles; t++) {
        const bx = t * 3;
        entries.push(
          { machineType: 'inserter', toolId: 'inserter', lx: bx + 1, lz: 1, dir: 2, label: `${producerRecipeId} #${t + 1} In` },
          {
            machineType: 'assembler',
            toolId: prodTool,
            lx: bx,
            lz: 2,
            dir: 0,
            label: `${producerRecipeId} #${t + 1}`,
            recipeId: producerRecipeId,
            ...(includeThought && t === 0 && opts.thought ? { thought: opts.thought } : {}),
          },
          { machineType: 'inserter', toolId: 'inserter', lx: bx, lz: 5, dir: 2, label: `DI 1:1 #${t + 1} A` },
          { machineType: 'inserter', toolId: 'inserter', lx: bx + 1, lz: 5, dir: 2, label: `DI 1:1 #${t + 1} B` },
          { machineType: 'assembler', toolId: consTool, lx: bx, lz: 6, dir: 0, label: `${consumerRecipeId} #${t + 1}`, recipeId: consumerRecipeId },
          ...(consumerExternalInputs.length > 0
            ? [{ machineType: 'inserter' as const, toolId: 'inserter' as const, lx: bx, lz: 9, dir: 0 as const, label: `${consumerRecipeId} #${t + 1} In` }]
            : []),
          { machineType: 'inserter', toolId: 'long_handed_inserter', lx: bx + 1, lz: 9, dir: 2, label: `${consumerRecipeId} #${t + 1} Out` }
        );
      }
      const topPoles = emitStripPoles(entries, nTiles, 1, poleTool, 'DI 1:1 Top Pole', 2);
      emitStripPoles(entries, nTiles, 5, poleTool, 'DI 1:1 Mid Pole', 2);
      emitStripPoles(entries, nTiles, 9, poleTool, 'DI 1:1 Bot Pole', 2);
      firstPowerLx = topPoles[0] ?? 2;
    }

    const ports: TutorialStampPort[] = [
      { id: 'prod_in_0', kind: 'belt', flow: 'input', lx: 0, lz: 0, dir: 1, resourceTag: producerInputItem },
      ...(consumerExternalInputs.length > 0
        ? [
            {
              id: 'cons_in_0',
              kind: 'belt' as const,
              flow: 'input' as const,
              lx: 0,
              lz: 10,
              dir: 1 as const,
              resourceTag: consumerExternalInputs[0].itemId,
            },
          ]
        : []),
      { id: 'out_0', kind: 'belt', flow: 'output', lx: 0, lz: 11, dir: 3, resourceTag: consumerOutputItem },
      { id: 'power_in', kind: 'power', flow: 'bidirectional', lx: firstPowerLx, lz: 1, dir: 0 },
    ];

    return {
      id,
      name,
      width,
      height: 12,
      allowMirror: true,
      entries,
      ports,
      expansionRunway: { lx: width, lz: 0, width: runwayW, height: 12, required: false },
    };
  };

  const inputs: BayInputPortRequirement[] = [
    {
      portId: 'prod_in_0',
      items: [producerInputItem],
      ratesPerSec: [producerInputRatePerSec],
      isFluid: false,
      requiresHalfBeltMerge: false,
    },
  ];
  if (consumerExternalInputs.length > 0) {
    inputs.push({
      portId: 'cons_in_0',
      items: consumerExternalInputs.slice(0, 2).map((i) => i.itemId),
      ratesPerSec: consumerExternalInputs.slice(0, 2).map((i) => i.ratePerSec),
      isFluid: false,
      requiresHalfBeltMerge: consumerExternalInputs.length >= 2,
    });
  }

  const perSliceMachines = ratio === '3:2' ? 5 : 2;
  const extSlices = ratio === '3:2' ? 1 : 2;

  return {
    id: `bay_di_${producerRecipeId}_${consumerRecipeId}`,
    name: `${ratio} Direct-Insertion ${producerRecipeId} -> ${consumerRecipeId}`,
    archetype: 'direct_insertion_ratio',
    recipes: [producerRecipeId, consumerRecipeId],
    outputItems: [consumerOutputItem],
    baseStamp: buildStamp(
      `spine_di_${ratio.replace(':', '_')}_${consumerRecipeId}_${tiles}`,
      `${ratio} ${producerRecipeId} -> ${consumerRecipeId} (${tiles}x)`,
      tiles,
      18,
      true
    ),
    extensionStamp: buildStamp(
      `spine_di_${ratio.replace(':', '_')}_${consumerRecipeId}_ext`,
      `${ratio} ${consumerRecipeId} Extension`,
      extSlices,
      12,
      false
    ),
    inputs,
    outputs: [
      {
        portId: 'out_0',
        itemId: consumerOutputItem,
        ratePerSec: consumerOutputRatePerSec,
        isFluid: false,
      },
    ],
    machineCount: tiles * perSliceMachines,
    expansionRunwayWidth: 18,
  };
}

// ---------------------------------------------------------------------------
// Archetype 5: Single-Row Multi-Input Bay (2..4 Solid Inputs, Flush lx=0, Height 9)
// ---------------------------------------------------------------------------

export interface SingleRowMultiInputOptions {
  recipeId: CapytorioRecipeId;
  outputItemId: CapytorioItemId;
  solidInputs: Array<{ itemId: CapytorioItemId; ratePerSec: number }>;
  outputRatePerSec: number;
  machineCount: number;
  policy: BayGenerationPolicy;
  labelPrefix?: string;
  thought?: string;
}

/**
 * Synthesizes a flush `lx = 0`, 9-tile-tall Single-Row Multi-Input bay supporting 2, 3, or 4 solid inputs
 * (e.g., Military Science, Chemical Science, Production Science, Utility Science, Advanced Circuits,
 * Electric Furnaces, Flying Robot Frames, Low Density Structures):
 * - Row 0 (East): North Outer Input Belt (`in_0` — picked by long-handed inserters)
 * - Row 1 (East): North Inner Input Belt (`in_1` — picked by standard inserters)
 * - Row 2: North Inserter + Pole strip
 * - Rows 3..5: `cols` x `3x3` Assemblers (`lx = 0, 3, 6, ...`)
 * - Row 6: South Inserter + Pole strip (long-handed picks Row 8 `in_2`, standard drops Row 7 `out_0`)
 * - Row 7 (West): Output Belt (`out_0`)
 * - Row 8 (East): South Outer Input Belt (`in_2` — carries 3rd input, or half-belt-merged 3rd+4th inputs!)
 */
export function synthesizeSingleRowMultiInputBay(
  opts: SingleRowMultiInputOptions
): SynthesizedBayPlan {
  const { recipeId, outputItemId, solidInputs, outputRatePerSec, policy } = opts;
  const cols = Math.max(2, Math.trunc(opts.machineCount));
  const asmTool = resolveAssemblerToolForRecipe(recipeId, policy);
  const poleTool = resolveStripPoleTool(policy);
  const beltTool = policy.beltTier;
  const prefix = opts.labelPrefix ?? recipeId.replace(/_/g, ' ');

  const hasNorthOuter = solidInputs.length >= 2;
  const hasSouthOuter = solidInputs.length >= 3;

  // Pack inputs cleanly across up to 3 input belts (in_0, in_1, in_2), half-belt merging 3rd+4th if 4 inputs
  const beltInputSpecs: Array<{
    portId: string;
    lz: number;
    items: CapytorioItemId[];
    ratesPerSec: number[];
    requiresHalfBeltMerge: boolean;
  }> = [];

  if (solidInputs.length === 1) {
    beltInputSpecs.push({
      portId: 'in_1',
      lz: 1,
      items: [solidInputs[0].itemId],
      ratesPerSec: [solidInputs[0].ratePerSec],
      requiresHalfBeltMerge: false,
    });
  } else if (solidInputs.length === 2) {
    beltInputSpecs.push(
      {
        portId: 'in_0',
        lz: 0,
        items: [solidInputs[0].itemId],
        ratesPerSec: [solidInputs[0].ratePerSec],
        requiresHalfBeltMerge: false,
      },
      {
        portId: 'in_1',
        lz: 1,
        items: [solidInputs[1].itemId],
        ratesPerSec: [solidInputs[1].ratePerSec],
        requiresHalfBeltMerge: false,
      }
    );
  } else if (solidInputs.length === 3) {
    beltInputSpecs.push(
      {
        portId: 'in_0',
        lz: 0,
        items: [solidInputs[0].itemId],
        ratesPerSec: [solidInputs[0].ratePerSec],
        requiresHalfBeltMerge: false,
      },
      {
        portId: 'in_1',
        lz: 1,
        items: [solidInputs[1].itemId],
        ratesPerSec: [solidInputs[1].ratePerSec],
        requiresHalfBeltMerge: false,
      },
      {
        portId: 'in_2',
        lz: 8,
        items: [solidInputs[2].itemId],
        ratesPerSec: [solidInputs[2].ratePerSec],
        requiresHalfBeltMerge: false,
      }
    );
  } else if (solidInputs.length >= 4) {
    beltInputSpecs.push(
      {
        portId: 'in_0',
        lz: 0,
        items: [solidInputs[0].itemId],
        ratesPerSec: [solidInputs[0].ratePerSec],
        requiresHalfBeltMerge: false,
      },
      {
        portId: 'in_1',
        lz: 1,
        items: [solidInputs[1].itemId],
        ratesPerSec: [solidInputs[1].ratePerSec],
        requiresHalfBeltMerge: false,
      },
      {
        portId: 'in_2',
        lz: 8,
        items: [solidInputs[2].itemId, solidInputs[3].itemId],
        ratesPerSec: [solidInputs[2].ratePerSec, solidInputs[3].ratePerSec],
        requiresHalfBeltMerge: true,
      }
    );
  }

  const buildStamp = (
    id: string,
    name: string,
    nCols: number,
    runwayW: number,
    includeThought: boolean
  ): TutorialStampSpec => {
    const width = nCols * 3;
    const entries: TutorialStampMachineEntry[] = [];
    for (let i = 0; i < beltInputSpecs.length; i++) {
      const bs = beltInputSpecs[i];
      entries.push(...buildBeltRow(0, width - 1, bs.lz, 1, beltTool, `${prefix} Input ${bs.items.join('+')}`));
    }
    entries.push(...buildBeltRow(0, width - 1, 7, 3, beltTool, `${prefix} Output Belt`));

    for (let c = 0; c < nCols; c++) {
      const x0 = c * 3;
      entries.push({
        machineType: 'assembler',
        toolId: asmTool,
        lx: x0,
        lz: 3,
        dir: 0,
        label: `${prefix} Assembler #${c + 1}`,
        recipeId,
        ...(includeThought && c === 0 && opts.thought ? { thought: opts.thought } : {}),
      });
      if (hasNorthOuter) {
        entries.push({
          machineType: 'inserter',
          toolId: 'long_handed_inserter',
          lx: x0,
          lz: 2,
          dir: 2,
          label: `${prefix} #${c + 1} In 0`,
        });
      }
      entries.push({
        machineType: 'inserter',
        toolId: 'inserter',
        lx: x0 + 1,
        lz: 2,
        dir: 2,
        label: `${prefix} #${c + 1} In 1`,
      });
      if (hasSouthOuter) {
        entries.push({
          machineType: 'inserter',
          toolId: 'long_handed_inserter',
          lx: x0,
          lz: 6,
          dir: 0,
          label: `${prefix} #${c + 1} In 2`,
        });
      }
      entries.push({
        machineType: 'inserter',
        toolId: 'inserter',
        lx: x0 + 1,
        lz: 6,
        dir: 2,
        label: `${prefix} #${c + 1} Out`,
      });
    }

    const northPoles = emitStripPoles(entries, nCols, 2, poleTool, `${prefix} N Pole`, 2);
    emitStripPoles(entries, nCols, 6, poleTool, `${prefix} S Pole`, 2);

    const ports: TutorialStampPort[] = [
      ...beltInputSpecs.map((bs) => ({
        id: bs.portId,
        kind: 'belt' as const,
        flow: 'input' as const,
        lx: 0,
        lz: bs.lz,
        dir: 1 as const,
        resourceTag: bs.items[0],
      })),
      { id: 'out_0', kind: 'belt', flow: 'output', lx: 0, lz: 7, dir: 3, resourceTag: outputItemId },
      { id: 'power_in', kind: 'power', flow: 'bidirectional', lx: northPoles[0] ?? 2, lz: 2, dir: 0 },
    ];

    return {
      id,
      name,
      width,
      height: 9,
      allowMirror: true,
      entries,
      ports,
      expansionRunway: { lx: width, lz: 0, width: runwayW, height: 9, required: false },
    };
  };

  return {
    id: `bay_${recipeId}`,
    name: `${prefix} Row (${cols}x)`,
    archetype: 'single_row_multi_input',
    recipes: [recipeId],
    outputItems: [outputItemId],
    baseStamp: buildStamp(`spine_row_${recipeId}_${cols}`, `${prefix} Row (${cols}x)`, cols, 18, true),
    extensionStamp: buildStamp(`spine_row_${recipeId}_ext`, `${prefix} Extension (+2x)`, 2, 12, false),
    inputs: beltInputSpecs.map((bs) => ({
      portId: bs.portId,
      items: bs.items,
      ratesPerSec: bs.ratesPerSec,
      isFluid: false,
      requiresHalfBeltMerge: bs.requiresHalfBeltMerge,
    })),
    outputs: [
      {
        portId: 'out_0',
        itemId: outputItemId,
        ratePerSec: outputRatePerSec,
        isFluid: false,
      },
    ],
    machineCount: cols,
    expansionRunwayWidth: 18,
  };
}

// ---------------------------------------------------------------------------
// Archetype 6: Fluid + Solid Bay (AM2 Crafting-With-Fluid & Chemical Plants)
// ---------------------------------------------------------------------------

export interface FluidChemBayOptions {
  recipeId: CapytorioRecipeId;
  outputItemId: CapytorioItemId;
  machineVariant: 'assembling_machine_2' | 'chemical_plant';
  solidInputs: Array<{ itemId: CapytorioItemId; ratePerSec: number }>;
  fluidInputs: Array<{ itemId: CapytorioItemId; ratePerSec: number }>;
  outputRatePerSec: number;
  isFluidOutput: boolean;
  machineCount: number;
  policy: BayGenerationPolicy;
  labelPrefix?: string;
  thought?: string;
}

/**
 * Synthesizes a flush `lx = 0`, outward-expandable Fluid + Solid bay:
 * - For `assembling_machine_2` (`processing_unit`, `electric_engine_unit`, `rocket_fuel`):
 *   - Row 0: Horizontal fluid header pipe (`fluid_in_0` at `(0,0)`) connecting into each AM2's North center fluid port `(x0+1, 1)`
 *   - Rows 1..3: `cols` x `3x3` AM2s (`dir = 0`, fluid input on North face)
 *   - Row 4: South Inserters (standard picks Row 5 solid input(s), long-handed drops Row 6 output) + Poles
 *   - Row 5 (East): Solid Input Belt (`in_0` — half-belt merged if 2 solid inputs!)
 *   - Row 6 (West): Output Belt (`out_0`)
 *   Total height = `7` tiles, infinitely extendable outward in 3-tile columns!
 * - For `chemical_plant` (`plastic_bar`, `sulfur`, `sulfuric_acid`, `lubricant`, `battery`, `solid_fuel_from_light_oil`):
 *   - Places plants with clean non-mixing fluid headers (1-tile separation between distinct fluids so fluid boxes never mix!)
 *   - Height = `8` tiles (`lz = 0` output/solid belt, `lz = 1` inserter+pole strip, `lz = 2..4` chemical plants, `lz = 5..7` non-mixing fluid pipe headers), infinitely extendable outward!
 */
export function synthesizeFluidChemBay(opts: FluidChemBayOptions): SynthesizedBayPlan {
  const {
    recipeId,
    outputItemId,
    machineVariant,
    solidInputs,
    fluidInputs,
    outputRatePerSec,
    isFluidOutput,
    policy,
  } = opts;
  const cols = Math.max(1, Math.trunc(opts.machineCount));
  const poleTool = resolveStripPoleTool(policy);
  const beltTool = policy.beltTier;
  const prefix = opts.labelPrefix ?? recipeId.replace(/_/g, ' ');

  if (machineVariant === 'assembling_machine_2') {
    const buildAm2Stamp = (
      id: string,
      name: string,
      nCols: number,
      runwayW: number,
      includeThought: boolean
    ): TutorialStampSpec => {
      const width = nCols * 3;
      const entries: TutorialStampMachineEntry[] = [];
      // Buildings first so fluid box filters register before connecting pipes!
      for (let c = 0; c < nCols; c++) {
        const x0 = c * 3;
        entries.push({
          machineType: 'assembler',
          toolId: 'assembling_machine_2',
          lx: x0,
          lz: 1,
          dir: 0,
          label: `${prefix} AM2 #${c + 1}`,
          recipeId,
          ...(includeThought && c === 0 && opts.thought ? { thought: opts.thought } : {}),
        });
      }
      // Row 0: shared fluid header pipe spanning lx=0..width-1
      for (let lx = 0; lx < width; lx++) {
        entries.push({
          machineType: 'chest',
          toolId: 'pipe',
          lx,
          lz: 0,
          dir: 0,
          label: `${prefix} Fluid Header`,
        });
      }
      // Solid belts on Rows 5 & 6
      if (solidInputs.length > 0) {
        entries.push(...buildBeltRow(0, width - 1, 5, 1, beltTool, `${prefix} Solid Input Belt`));
      }
      entries.push(...buildBeltRow(0, width - 1, 6, 3, beltTool, `${prefix} Output Belt`));

      for (let c = 0; c < nCols; c++) {
        const x0 = c * 3;
        if (solidInputs.length > 0) {
          entries.push({
            machineType: 'inserter',
            toolId: 'inserter',
            lx: x0,
            lz: 4,
            dir: 0,
            label: `${prefix} #${c + 1} Solid In`,
          });
        }
        entries.push({
          machineType: 'inserter',
          toolId: 'long_handed_inserter',
          lx: x0 + 1,
          lz: 4,
          dir: 2,
          label: `${prefix} #${c + 1} Out`,
        });
      }
      const poles = emitStripPoles(entries, nCols, 4, poleTool, `${prefix} Pole`, 2);

      const ports: TutorialStampPort[] = [
        ...(fluidInputs.length > 0
          ? [
              {
                id: 'fluid_in_0',
                kind: 'pipe' as const,
                flow: 'input' as const,
                lx: 0,
                lz: 0,
                dir: 1 as const,
                resourceTag: fluidInputs[0].itemId,
              },
            ]
          : []),
        ...(solidInputs.length > 0
          ? [
              {
                id: 'in_0',
                kind: 'belt' as const,
                flow: 'input' as const,
                lx: 0,
                lz: 5,
                dir: 1 as const,
                resourceTag: solidInputs[0].itemId,
              },
            ]
          : []),
        { id: 'out_0', kind: 'belt', flow: 'output', lx: 0, lz: 6, dir: 3, resourceTag: outputItemId },
        { id: 'power_in', kind: 'power', flow: 'bidirectional', lx: poles[0] ?? 2, lz: 4, dir: 0 },
      ];

      return {
        id,
        name,
        width,
        height: 7,
        allowMirror: false,
        entries,
        ports,
        expansionRunway: { lx: width, lz: 0, width: runwayW, height: 7, required: false },
      };
    };

    const inputs: BayInputPortRequirement[] = [];
    if (fluidInputs.length > 0) {
      inputs.push({
        portId: 'fluid_in_0',
        items: [fluidInputs[0].itemId],
        ratesPerSec: [fluidInputs[0].ratePerSec],
        isFluid: true,
        requiresHalfBeltMerge: false,
      });
    }
    if (solidInputs.length > 0) {
      inputs.push({
        portId: 'in_0',
        items: solidInputs.slice(0, 2).map((i) => i.itemId),
        ratesPerSec: solidInputs.slice(0, 2).map((i) => i.ratePerSec),
        isFluid: false,
        requiresHalfBeltMerge: solidInputs.length >= 2,
      });
    }

    return {
      id: `bay_fluid_${recipeId}`,
      name: `${prefix} Fluid AM2 Row (${cols}x)`,
      archetype: 'fluid_chem_row',
      recipes: [recipeId],
      outputItems: [outputItemId],
      baseStamp: buildAm2Stamp(`spine_fluid_am2_${recipeId}_${cols}`, `${prefix} AM2 (${cols}x)`, cols, 15, true),
      extensionStamp: buildAm2Stamp(`spine_fluid_am2_${recipeId}_ext`, `${prefix} AM2 Ext (+2x)`, 2, 12, false),
      inputs,
      outputs: [{ portId: 'out_0', itemId: outputItemId, ratePerSec: outputRatePerSec, isFluid: false }],
      machineCount: cols,
      expansionRunwayWidth: 15,
    };
  }

  // Chemical Plant row (3x3 footprint, dir=0: South fluid inputs at (x0, 5) & (x0+2, 5), North fluid out at (x0, 1) or solid belts at lz=0..1)
  // For clean non-mixing headers when 2 fluid inputs exist, place fluid_0 header at lz=5 (tapping x0) with underground hops over x0+2,
  // or keep 1-plant / spaced 4-tile stride with dedicated pipe rows at lz=5 (fluid 0) and lz=7 (fluid 1)!
  const hasTwoFluids = fluidInputs.length >= 2;
  const height = hasTwoFluids ? 8 : 7;

  const buildChemStamp = (
    id: string,
    name: string,
    nCols: number,
    runwayW: number,
    includeThought: boolean
  ): TutorialStampSpec => {
    const needsUndergroundHop = hasTwoFluids || solidInputs.length > 0;
    const stride = needsUndergroundHop ? 4 : 3;
    const width = nCols * stride;
    const entries: TutorialStampMachineEntry[] = [];

    // Place Chemical Plants first so fluid boxes initialize before connecting pipes
    for (let c = 0; c < nCols; c++) {
      const x0 = c * stride;
      entries.push({
        machineType: 'assembler',
        toolId: 'chemical_plant',
        lx: x0,
        lz: 2,
        dir: 0,
        label: `${prefix} Chem Plant #${c + 1}`,
        recipeId,
        ...(includeThought && c === 0 && opts.thought ? { thought: opts.thought } : {}),
      });
    }

    // North side (lz=0..1): either fluid output header OR solid output belt + inserters + poles
    if (isFluidOutput) {
      for (let lx = 0; lx < width; lx++) {
        entries.push({
          machineType: 'chest',
          toolId: 'pipe',
          lx,
          lz: 1,
          dir: 0,
          label: `${prefix} Fluid Output Header`,
        });
      }
      if (solidInputs.length > 0 && !hasTwoFluids) {
        entries.push(...buildBeltRow(0, width - 1, 6, 1, beltTool, `${prefix} Solid Input Belt`));
      }
    } else {
      entries.push(...buildBeltRow(0, width - 1, 0, 3, beltTool, `${prefix} Output Belt`));
      if (solidInputs.length > 0 && !hasTwoFluids) {
        entries.push(...buildBeltRow(0, width - 1, 6, 1, beltTool, `${prefix} Solid Input Belt`));
      }
    }

    // Inserters & poles
    const poleXs: number[] = [];
    for (let c = 0; c < nCols; c++) {
      const x0 = c * stride;
      if (!isFluidOutput) {
        entries.push({
          machineType: 'inserter',
          toolId: 'inserter',
          lx: x0 + 1,
          lz: 1,
          dir: 0,
          label: `${prefix} #${c + 1} Out`,
        });
        const px = x0 + 2;
        poleXs.push(px);
        entries.push({
          machineType: 'chest',
          toolId: poleTool,
          lx: px,
          lz: 1,
          dir: 0,
          label: `${prefix} N Pole #${c + 1}`,
        });
        if (solidInputs.length > 0 && !hasTwoFluids) {
          entries.push(
            {
              machineType: 'inserter',
              toolId: 'inserter',
              lx: x0 + 2,
              lz: 5,
              dir: 0,
              label: `${prefix} #${c + 1} Solid In`,
            },
            {
              machineType: 'chest',
              toolId: poleTool,
              lx: x0 + 3,
              lz: 4,
              dir: 0,
              label: `${prefix} S Pole #${c + 1}`,
            }
          );
        }
      } else {
        const px = stride === 4 ? x0 + 3 : x0 + 2;
        const pz = stride === 4 ? 3 : 0;
        poleXs.push(px);
        entries.push({
          machineType: 'chest',
          toolId: poleTool,
          lx: px,
          lz: pz,
          dir: 0,
          label: `${prefix} Pole #${c + 1}`,
        });
        if (solidInputs.length > 0 && !hasTwoFluids) {
          entries.push({
            machineType: 'inserter',
            toolId: 'inserter',
            lx: x0 + 2,
            lz: 5,
            dir: 0,
            label: `${prefix} #${c + 1} Solid In`,
          });
        }
      }
    }

    // South fluid input pipe header(s)
    // Capytorio pipe_to_ground convention moving East: entry dir=1 (surface West, underground East), exit dir=3 (underground West, surface East)
    if (fluidInputs.length >= 1) {
      if (!hasTwoFluids) {
        if (solidInputs.length === 0) {
          for (let lx = 0; lx < width; lx++) {
            entries.push({
              machineType: 'chest',
              toolId: 'pipe',
              lx,
              lz: 5,
              dir: 0,
              label: `${prefix} Fluid 0 Header`,
            });
          }
        } else {
          for (let c = 0; c < nCols; c++) {
            const x0 = c * stride;
            entries.push({
              machineType: 'chest',
              toolId: 'pipe',
              lx: x0,
              lz: 5,
              dir: 0,
              label: `${prefix} Fluid 0 Stub #${c + 1}`,
            });
            if (c < nCols - 1) {
              entries.push(
                { machineType: 'chest', toolId: 'pipe_to_ground', lx: x0 + 1, lz: 5, dir: 1, label: `${prefix} Pipe Tunnel In` },
                { machineType: 'chest', toolId: 'pipe_to_ground', lx: x0 + 3, lz: 5, dir: 3, label: `${prefix} Pipe Tunnel Out` }
              );
            }
          }
        }
      } else {
        // Two distinct fluid inputs (e.g. sulfur: water at x0, petroleum_gas at x0+2)
        for (let c = 0; c < nCols; c++) {
          const x0 = c * stride;
          entries.push(
            { machineType: 'chest', toolId: 'pipe', lx: x0, lz: 5, dir: 0, label: `${prefix} Fluid 0 Port #${c + 1}` },
            { machineType: 'chest', toolId: 'pipe', lx: x0 + 2, lz: 5, dir: 0, label: `${prefix} Fluid 1 Stub A` },
            { machineType: 'chest', toolId: 'pipe', lx: x0 + 2, lz: 6, dir: 0, label: `${prefix} Fluid 1 Stub B` }
          );
          if (c < nCols - 1) {
            entries.push(
              { machineType: 'chest', toolId: 'pipe_to_ground', lx: x0 + 1, lz: 5, dir: 1, label: `${prefix} Fluid 0 Hop In` },
              { machineType: 'chest', toolId: 'pipe_to_ground', lx: x0 + 3, lz: 5, dir: 3, label: `${prefix} Fluid 0 Hop Out` }
            );
          }
        }
        for (let lx = 0; lx < width; lx++) {
          entries.push({
            machineType: 'chest',
            toolId: 'pipe',
            lx,
            lz: 7,
            dir: 0,
            label: `${prefix} Fluid 1 Header`,
          });
        }
      }
    }

    const ports: TutorialStampPort[] = [];
    if (fluidInputs.length >= 1) {
      ports.push({
        id: 'fluid_in_0',
        kind: 'pipe',
        flow: 'input',
        lx: 0,
        lz: 5,
        dir: 1,
        resourceTag: fluidInputs[0].itemId,
      });
    }
    if (hasTwoFluids) {
      ports.push({
        id: 'fluid_in_1',
        kind: 'pipe',
        flow: 'input',
        lx: 0,
        lz: 7,
        dir: 1,
        resourceTag: fluidInputs[1].itemId,
      });
    }
    if (solidInputs.length > 0 && !hasTwoFluids) {
      ports.push({
        id: 'in_0',
        kind: 'belt',
        flow: 'input',
        lx: 0,
        lz: 6,
        dir: 1,
        resourceTag: solidInputs[0].itemId,
      });
    }
    if (isFluidOutput) {
      ports.push({
        id: 'fluid_out_0',
        kind: 'pipe',
        flow: 'output',
        lx: 0,
        lz: 1,
        dir: 3,
        resourceTag: outputItemId,
      });
    } else {
      ports.push({
        id: 'out_0',
        kind: 'belt',
        flow: 'output',
        lx: 0,
        lz: 0,
        dir: 3,
        resourceTag: outputItemId,
      });
    }
    ports.push({
      id: 'power_in',
      kind: 'power',
      flow: 'bidirectional',
      lx: poleXs[0] ?? 2,
      lz: isFluidOutput ? (stride === 4 ? 3 : 0) : 1,
      dir: 0,
    });

    return {
      id,
      name,
      width,
      height,
      allowMirror: false,
      entries,
      ports,
      expansionRunway: { lx: width, lz: 0, width: runwayW, height, required: false },
    };
  };

  const inputs: BayInputPortRequirement[] = [];
  if (fluidInputs.length >= 1) {
    inputs.push({
      portId: 'fluid_in_0',
      items: [fluidInputs[0].itemId],
      ratesPerSec: [fluidInputs[0].ratePerSec],
      isFluid: true,
      requiresHalfBeltMerge: false,
    });
  }
  if (hasTwoFluids) {
    inputs.push({
      portId: 'fluid_in_1',
      items: [fluidInputs[1].itemId],
      ratesPerSec: [fluidInputs[1].ratePerSec],
      isFluid: true,
      requiresHalfBeltMerge: false,
    });
  }
  if (solidInputs.length > 0 && !hasTwoFluids) {
    inputs.push({
      portId: 'in_0',
      items: solidInputs.slice(0, 2).map((i) => i.itemId),
      ratesPerSec: solidInputs.slice(0, 2).map((i) => i.ratePerSec),
      isFluid: false,
      requiresHalfBeltMerge: solidInputs.length >= 2,
    });
  }

  return {
    id: `bay_chem_${recipeId}`,
    name: `${prefix} Chem Row (${cols}x)`,
    archetype: 'fluid_chem_row',
    recipes: [recipeId],
    outputItems: [outputItemId],
    baseStamp: buildChemStamp(`spine_chem_${recipeId}_${cols}`, `${prefix} Chem (${cols}x)`, cols, 12, true),
    extensionStamp: buildChemStamp(`spine_chem_${recipeId}_ext`, `${prefix} Chem Ext (+1x)`, 1, 8, false),
    inputs,
    outputs: [
      {
        portId: isFluidOutput ? 'fluid_out_0' : 'out_0',
        itemId: outputItemId,
        ratePerSec: outputRatePerSec,
        isFluid: isFluidOutput,
      },
    ],
    machineCount: cols,
    expansionRunwayWidth: 12,
  };
}

// ---------------------------------------------------------------------------
// High-Level DAG -> Synthesized Bays Compiler
// ---------------------------------------------------------------------------

export interface SynthesizeBaysFromDagOptions {
  policy: BayGenerationPolicy;
  /** Optional recipe IDs to exclude (e.g. raw smelting handled by Starter smelters or already adopted). */
  skipRecipes?: ReadonlySet<CapytorioRecipeId>;
  /** Optional per-recipe live machine capacity already adopted from the engine. */
  adoptedMachineCounts?: ReadonlyMap<CapytorioRecipeId, number>;
  /** Include an 8-pack Lab Array bay at index 0 when true. */
  includeLabArray?: boolean;
  labCount?: number;
}

/**
 * Compiles a `ProductionDagPlan` into an ordered list of flush-aligned, corridor-head I/O,
 * outward-expandable `SynthesizedBayPlan`s by automatically selecting:
 * 1. Direct-insertion ratio bays (e.g. 3:2 copper_cable -> electronic_circuit, 1:1 iron_stick -> rail)
 * 2. Paired shared-input bays (e.g. transport_belt + inserter sharing iron_plate + iron_gear_wheel)
 * 3. Fluid + solid AM2 / Chemical Plant rows
 * 4. Dual-row mirrored bays (1-2 solid inputs) & Single-row multi-input bays (3-4 solid inputs)
 */
export function synthesizeBaysFromDag(
  plan: ProductionDagPlan,
  options: SynthesizeBaysFromDagOptions
): SynthesizedBayPlan[] {
  const { policy, skipRecipes, adoptedMachineCounts } = options;
  const affinities = analyzeDagLayoutAffinities(plan);
  const nodeByRecipe = new Map<CapytorioRecipeId, ProductionDagNode>();
  for (let i = 0; i < plan.nodes.length; i++) {
    nodeByRecipe.set(plan.nodes[i].recipeId, plan.nodes[i]);
  }

  const remainingMachines = (node: ProductionDagNode): number => {
    if (skipRecipes?.has(node.recipeId)) return 0;
    const adopted = adoptedMachineCounts?.get(node.recipeId) ?? 0;
    return Math.max(0, node.machineCount - adopted);
  };

  const consumed = new Set<CapytorioRecipeId>();
  const bays: SynthesizedBayPlan[] = [];

  if (options.includeLabArray) {
    bays.push(synthesizeLabArrayBay(options.labCount ?? 4, policy));
  }

  // 1. Direct-insertion ratio bays
  for (let i = 0; i < affinities.directInsertionPairs.length; i++) {
    const pair = affinities.directInsertionPairs[i];
    const prod = nodeByRecipe.get(pair.producerRecipeId);
    const cons = nodeByRecipe.get(pair.consumerRecipeId);
    if (!prod || !cons) continue;
    const remProd = remainingMachines(prod);
    const remCons = remainingMachines(cons);
    if (remProd <= 0 && remCons <= 0) {
      consumed.add(prod.recipeId);
      consumed.add(cons.recipeId);
      continue;
    }
    if (pair.producerPerTile === 3 && pair.consumerPerTile === 2) {
      const tiles = Math.max(1, Math.ceil(remProd / 3), Math.ceil(remCons / 2));
      const prodIn = prod.inputs.find((x) => !x.isFluid);
      if (!prodIn) continue;
      const consExt = cons.inputs
        .filter((x) => !x.isFluid && x.itemId !== pair.itemId)
        .map((x) => ({ itemId: x.itemId, ratePerSec: x.ratePerSec }));
      if (consExt.length <= 2) {
        bays.push(
          synthesizeDirectInsertionRatioBay({
            producerRecipeId: prod.recipeId,
            producerInputItem: prodIn.itemId,
            producerInputRatePerSec: prodIn.ratePerSec,
            consumerRecipeId: cons.recipeId,
            consumerOutputItem: cons.outputItemId,
            consumerOutputRatePerSec: cons.outputRatePerSec,
            consumerExternalInputs: consExt,
            ratio: '3:2',
            tileCount: tiles,
            policy,
          })
        );
        consumed.add(prod.recipeId);
        consumed.add(cons.recipeId);
      }
    } else if (pair.producerPerTile === 1 && pair.consumerPerTile === 1) {
      const tiles = Math.max(1, remProd, remCons);
      const prodIn = prod.inputs.find((x) => !x.isFluid);
      if (!prodIn) continue;
      const consExt = cons.inputs
        .filter((x) => !x.isFluid && x.itemId !== pair.itemId)
        .map((x) => ({ itemId: x.itemId, ratePerSec: x.ratePerSec }));
      if (consExt.length <= 2) {
        bays.push(
          synthesizeDirectInsertionRatioBay({
            producerRecipeId: prod.recipeId,
            producerInputItem: prodIn.itemId,
            producerInputRatePerSec: prodIn.ratePerSec,
            consumerRecipeId: cons.recipeId,
            consumerOutputItem: cons.outputItemId,
            consumerOutputRatePerSec: cons.outputRatePerSec,
            consumerExternalInputs: consExt,
            ratio: '1:1',
            tileCount: tiles,
            policy,
          })
        );
        consumed.add(prod.recipeId);
        consumed.add(cons.recipeId);
      }
    }
  }

  // 2. Paired shared-input bays (e.g. transport_belt + inserter sharing iron_plate + iron_gear_wheel)
  for (let i = 0; i < affinities.sharedInputPairs.length; i++) {
    const sp = affinities.sharedInputPairs[i];
    if (consumed.has(sp.recipeA) || consumed.has(sp.recipeB)) continue;
    const nodeA = nodeByRecipe.get(sp.recipeA);
    const nodeB = nodeByRecipe.get(sp.recipeB);
    if (!nodeA || !nodeB) continue;
    const remA = remainingMachines(nodeA);
    const remB = remainingMachines(nodeB);
    if (remA <= 0 && remB <= 0) {
      consumed.add(nodeA.recipeId);
      consumed.add(nodeB.recipeId);
      continue;
    }

    const sharedSet = new Set(sp.sharedSolidInputs.slice(0, 2));
    const uniqueA = nodeA.inputs.filter((x) => !x.isFluid && !sharedSet.has(x.itemId));
    const uniqueB = nodeB.inputs.filter((x) => !x.isFluid && !sharedSet.has(x.itemId));

    // Arrange so the recipe with 0 unique inputs is top (`recipeA`) and the recipe with <=1 unique input is bottom (`recipeB`)
    let topNode = nodeA;
    let botNode = nodeB;
    let botUnique = uniqueB;
    if (uniqueA.length > 0 && uniqueB.length === 0) {
      topNode = nodeB;
      botNode = nodeA;
      botUnique = uniqueA;
    } else if (uniqueA.length > 0 || uniqueB.length > 1) {
      continue;
    }

    const s0 = sp.sharedSolidInputs[0];
    const s1 = sp.sharedSolidInputs[1];
    const rateS0 =
      (topNode.inputs.find((x) => x.itemId === s0)?.ratePerSec ?? 0) +
      (botNode.inputs.find((x) => x.itemId === s0)?.ratePerSec ?? 0);
    const rateS1 =
      (topNode.inputs.find((x) => x.itemId === s1)?.ratePerSec ?? 0) +
      (botNode.inputs.find((x) => x.itemId === s1)?.ratePerSec ?? 0);

    bays.push(
      synthesizePairedSharedInputBay({
        recipeA: topNode.recipeId,
        outputItemA: topNode.outputItemId,
        outputRateA: topNode.outputRatePerSec,
        countA: Math.max(1, remainingMachines(topNode)),
        recipeB: botNode.recipeId,
        outputItemB: botNode.outputItemId,
        outputRateB: botNode.outputRatePerSec,
        countB: Math.max(1, remainingMachines(botNode)),
        sharedInputs: [
          { itemId: s0, ratePerSec: rateS0 },
          { itemId: s1, ratePerSec: rateS1 },
        ],
        uniqueInputB: botUnique[0]
          ? { itemId: botUnique[0].itemId, ratePerSec: botUnique[0].ratePerSec }
          : undefined,
        policy,
      })
    );
    consumed.add(nodeA.recipeId);
    consumed.add(nodeB.recipeId);
  }

  // 3. Remaining individual DAG nodes
  for (let i = 0; i < plan.nodes.length; i++) {
    const node = plan.nodes[i];
    if (consumed.has(node.recipeId)) continue;
    const rem = remainingMachines(node);
    if (rem <= 0) {
      consumed.add(node.recipeId);
      continue;
    }
    if (node.station === 'furnace') {
      // Raw plate smelting is handled by dedicated smelting arrays (skip in assembler bay compiler)
      consumed.add(node.recipeId);
      continue;
    }

    const solidInputs = node.inputs
      .filter((x) => !x.isFluid)
      .map((x) => ({ itemId: x.itemId, ratePerSec: x.ratePerSec }));
    const fluidInputs = node.inputs
      .filter((x) => x.isFluid)
      .map((x) => ({ itemId: x.itemId, ratePerSec: x.ratePerSec }));
    const isFluidOut = node.outputs.some((o) => o.isFluid && o.itemId === node.outputItemId);

    if (fluidInputs.length > 0 || isFluidOut || node.machineVariant === 'chemical_plant') {
      const variant =
        node.machineVariant === 'chemical_plant' ? 'chemical_plant' : 'assembling_machine_2';
      bays.push(
        synthesizeFluidChemBay({
          recipeId: node.recipeId,
          outputItemId: node.outputItemId,
          machineVariant: variant,
          solidInputs,
          fluidInputs,
          outputRatePerSec: node.outputRatePerSec,
          isFluidOutput: isFluidOut,
          machineCount: rem,
          policy,
        })
      );
      consumed.add(node.recipeId);
      continue;
    }

    if (solidInputs.length <= 2) {
      bays.push(
        synthesizeDualRowMirroredBay({
          recipeId: node.recipeId,
          outputItemId: node.outputItemId,
          solidInputs,
          outputRatePerSec: node.outputRatePerSec,
          machineCount: rem,
          policy,
        })
      );
    } else {
      bays.push(
        synthesizeSingleRowMultiInputBay({
          recipeId: node.recipeId,
          outputItemId: node.outputItemId,
          solidInputs,
          outputRatePerSec: node.outputRatePerSec,
          machineCount: rem,
          policy,
        })
      );
    }
    consumed.add(node.recipeId);
  }

  return bays;
}
