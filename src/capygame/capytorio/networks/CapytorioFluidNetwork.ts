/**
 * Factorio 2.0 / 2.1 Segment-Based Fluid Network for Capytorio.
 *
 * Pure TypeScript (zero Three.js imports) — executes deterministic O(segments) fluid
 * equalization with zero per-frame heap allocations in `step()`:
 * - Contiguous connected fluidboxes (`pipe`, `pipe_to_ground` linked pairs up to 10 tiles,
 *   `storage_tank` 25,000 cap, pass-through `boiler` water ports, pass-through `steam_engine`
 *   steam ports, and machine input/output fluid ports) merge into a `FluidSegment`
 *   (bounded at 320x320 extent with over-extent warning, matching Factorio 2.0/2.1).
 * - Directional `pump` (`1x2`, 29 kW, 1200/s) bridges two segments cleanly.
 * - `offshore_pump` (`1x1`, land tile + adjacent water intake) pumps 1200/s `water` (15 C).
 * - `boiler` (`3x2`, burner) converts up to 6/s `water` -> 60/s `steam` (165 C, 1:10 ratio).
 * - `steam_engine` (`3x5`, 30/s steam -> 900 kW) and `steam_turbine` (`3x5`, 60/s -> 5.82 MW)
 *   compute live available steam power for `CapytorioElectricNetwork` and throttle steam
 *   consumption proportionally to real electric load.
 * - Fluid-mixing prevention blocks placements/recipe changes that would merge two distinct
 *   non-empty fluids, and `flushSegment` / `flushMachineFluid` clear fluids on demand.
 */
import { profCount } from '../../engine/gpu/ProfilerHooks';

import {
  CAPYTORIO_FLUID_SPECS,
  CAPYTORIO_UNDERGROUND_PIPE_MAX_SPAN,
  RECIPE_BY_ID,
  getCapytorioBaseFootprint,
  getCapytorioFlamethrowerFluidBufferSize,
  getCapytorioFluidHeatCapacityKj,
  getCapytorioFluidSpec,
  getCapytorioPumpSpeedPerSec,
  getCapytorioQualityStatMultiplierFast,
  type CapytorioDirection,
  type CapytorioFluidId,
  type CapytorioMachineType,
  type CapytorioRecipeId,
} from '../core/CapytorioData';

export const CAPYTORIO_FLUID_SEGMENT_MAX_EXTENT = 320;
/** Minimum fluid volume considered non-empty by both mixing-lock union and segment restore (L-9). */
export const CAPYTORIO_FLUID_TRACE_EPSILON = 1e-4;
export const CAPYTORIO_OFFSHORE_PUMP_RATE_PER_SEC = 1200;
export const CAPYTORIO_PUMP_RATE_PER_SEC = 1200;
export const CAPYTORIO_WATER_TO_STEAM_RATIO = 10;
export const CAPYTORIO_BOILER_STEAM_RATE_PER_SEC = 60;
export const CAPYTORIO_BOILER_WATER_RATE_PER_SEC =
  CAPYTORIO_BOILER_STEAM_RATE_PER_SEC / CAPYTORIO_WATER_TO_STEAM_RATIO;
export const CAPYTORIO_HEAT_EXCHANGER_STEAM_RATE_PER_SEC = 103;
export const CAPYTORIO_HEAT_EXCHANGER_WATER_RATE_PER_SEC =
  CAPYTORIO_HEAT_EXCHANGER_STEAM_RATE_PER_SEC / CAPYTORIO_WATER_TO_STEAM_RATIO;
export const CAPYTORIO_STEAM_ENGINE_MAX_STEAM_PER_SEC = 30;
export const CAPYTORIO_STEAM_ENGINE_MAX_POWER_MW = 0.9;
export const CAPYTORIO_STEAM_TURBINE_MAX_STEAM_PER_SEC = 60;
export const CAPYTORIO_STEAM_TURBINE_MAX_POWER_MW = 5.82;
export const CAPYTORIO_PUMPJACK_OIL_RATE_PER_SEC = 10;

export type FluidPortRole = 'omni' | 'input' | 'output' | 'passthrough';

export interface CapytorioFluidBoxState {
  fluidId: CapytorioFluidId | null;
  amount: number;
  temperature: number;
}

export interface FluidMachineRef {
  id: number;
  type: CapytorioMachineType;
  variantItemId?: string;
  gx: number;
  gz: number;
  dir: CapytorioDirection;
  flipped?: boolean;
  turretDir8?: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
  pumpFilterFluidId?: CapytorioFluidId | null;
  circuitEnabled?: boolean;
  fluidOutputScale?: number;
  tierMult?: number;
  quality?: string;
  recipeId?: CapytorioRecipeId;
  fuelTimer: number;
  powerSatisfaction01?: number;
  fluidBoxes?: CapytorioFluidBoxState[];
  fluidSegmentIds?: number[];
  steamSupplyMw?: number;
  hasSteamConnection?: boolean;
  lastBoilerLoad01?: number;
}

export const CAPYTORIO_FLAMETHROWER_TURRET_FLUIDS: readonly CapytorioFluidId[] = Object.freeze([
  'crude_oil',
  'heavy_oil',
  'light_oil',
]);

export interface FluidBoxTemplate {
  boxIndex: number;
  volume: number;
  role: FluidPortRole;
  filterFluidId: CapytorioFluidId | null;
  allowedFluidIds?: readonly CapytorioFluidId[];
  ports: Array<{
    gx: number;
    gz: number;
    outDir: CapytorioDirection;
    role: FluidPortRole;
  }>;
}

export interface UndergroundPipeLink {
  machineIdA: number;
  machineIdB: number;
  ax: number;
  az: number;
  bx: number;
  bz: number;
  dirA: CapytorioDirection;
  fluidId: CapytorioFluidId | null;
}

export interface FluidBuildingConnectionSeam {
  ax: number;
  az: number;
  dirA: CapytorioDirection;
  bx: number;
  bz: number;
  dirB: CapytorioDirection;
  boxIdxA: number;
  boxIdxB: number;
  segmentId: number;
  isPipeA: boolean;
  isPipeB: boolean;
}

export interface FluidSegmentRuntime {
  segmentId: number;
  fluidId: CapytorioFluidId | null;
  filterFluidId: CapytorioFluidId | null;
  allowedFluidIds: readonly CapytorioFluidId[] | null;
  amount: number;
  capacity: number;
  temperature: number;
  boxCount: number;
  minGx: number;
  maxGx: number;
  minGz: number;
  maxGz: number;
  overExtent: boolean;
  hasMixingWarning: boolean;
  mixingConflictFluidId: CapytorioFluidId | null;
}

export interface CapytorioFluidBoxUiSnapshot {
  boxIndex: number;
  role: FluidPortRole;
  segmentId: number;
  fluidId: CapytorioFluidId | null;
  fluidName: string;
  fluidColor: string;
  amount: number;
  capacity: number;
  segmentAmount: number;
  segmentCapacity: number;
  temperature: number;
  filterFluidId: CapytorioFluidId | null;
  filterFluidName?: string | null;
  overExtent: boolean;
  hasMixingWarning?: boolean;
  mixingConflictFluidId?: CapytorioFluidId | null;
  mixingConflictFluidName?: string | null;
}

export interface FluidMixingCheckResult {
  ok: boolean;
  reason?: string;
  conflictFluidA?: CapytorioFluidId;
  conflictFluidB?: CapytorioFluidId;
}

export interface FluidSegmentBoxNodeView {
  readonly nodeIdx: number;
  readonly machine: FluidMachineRef;
  readonly boxIndex: number;
  readonly role: FluidPortRole;
  readonly filterFluidId: CapytorioFluidId | null;
  readonly segmentId: number;
  readonly ports: ReadonlyArray<{
    readonly gx: number;
    readonly gz: number;
    readonly outDir: CapytorioDirection;
    readonly role: FluidPortRole;
  }>;
}

export interface UndergroundPipePartnerInfo {
  partnerMachineId: number;
  partnerGx: number;
  partnerGz: number;
  spanTiles: number;
  dir: CapytorioDirection;
  fluidId: CapytorioFluidId | null;
  segmentId: number;
}

export interface UndergroundPipePartnerPreview {
  bx: number;
  bz: number;
  fluidId: CapytorioFluidId | null;
  partnerMachineId: number;
  segmentId: number;
  spanTiles: number;
}

export interface UndergroundPipeFocusState {
  active: boolean;
  mode: 'none' | 'selected' | 'hovered' | 'placement_preview';
  sourceGx: number;
  sourceGz: number;
  sourceDir: CapytorioDirection;
  sourceMachineId: number;
  segmentId: number;
  fluidId: CapytorioFluidId | null;
  hasPartner: boolean;
  partnerMachineId: number;
  partnerGx: number;
  partnerGz: number;
  partnerDir: CapytorioDirection;
  spanTiles: number;
}

/**
 * Returns a high-contrast luminous highlight hex color for a fluid network overlay.
 * Empty networks use crisp sky-cyan; near-black Crude oil lifts to luminous violet.
 */
export function resolveFluidHighlightColorHex(fluidId: CapytorioFluidId | null): number {
  if (!fluidId) return 0x38bdf8;
  if (fluidId === 'crude_oil') return 0xa855f7;
  return CAPYTORIO_FLUID_SPECS[fluidId]?.colorHex ?? 0x38bdf8;
}

export function createUndergroundPipeFocusScratch(): UndergroundPipeFocusState {
  return {
    active: false,
    mode: 'none',
    sourceGx: 0,
    sourceGz: 0,
    sourceDir: 0,
    sourceMachineId: -1,
    segmentId: 0,
    fluidId: null,
    hasPartner: false,
    partnerMachineId: -1,
    partnerGx: 0,
    partnerGz: 0,
    partnerDir: 0,
    spanTiles: 0,
  };
}

const _previewFocusScratch: UndergroundPipePartnerPreview = {
  bx: 0,
  bz: 0,
  fluidId: null,
  partnerMachineId: -1,
  segmentId: 0,
  spanTiles: 0,
};

/**
 * Zero-allocation resolver for which underground pipe (`pipe_to_ground`) should drive
 * the 3D fluid network highlight & partner pipe indicator:
 * 1. Holding `pipe_to_ground` over a tile that aligns with a placed partner -> highlight partner & its network.
 * 2. Selected/inspected placed `pipe_to_ground` -> highlight its network & paired partner (stays pinned!).
 * 3. Hovered placed `pipe_to_ground` -> live highlight of its network & paired partner.
 */
export function resolveUndergroundPipeFocus(
  selectedTool: string,
  hoveredGx: number,
  hoveredGz: number,
  selectedDir: CapytorioDirection,
  inspectedMachine: FluidMachineRef | null,
  hoveredMachine: FluidMachineRef | null,
  fluidNet: CapytorioFluidNetwork,
  out: UndergroundPipeFocusState
): UndergroundPipeFocusState {
  if (selectedTool === 'pipe_to_ground') {
    const preview = fluidNet.findUndergroundPipePartnerPreview(
      hoveredGx,
      hoveredGz,
      selectedDir,
      _previewFocusScratch
    );
    if (preview) {
      out.active = true;
      out.mode = 'placement_preview';
      out.sourceGx = hoveredGx;
      out.sourceGz = hoveredGz;
      out.sourceDir = selectedDir;
      out.sourceMachineId = -1;
      out.segmentId = preview.segmentId;
      out.fluidId = preview.fluidId;
      out.hasPartner = true;
      out.partnerMachineId = preview.partnerMachineId;
      out.partnerGx = preview.bx;
      out.partnerGz = preview.bz;
      out.partnerDir = oppositeFluidDir(selectedDir);
      out.spanTiles = preview.spanTiles;
      return out;
    }
  }

  let target: FluidMachineRef | null = null;
  let mode: 'selected' | 'hovered' | 'none' = 'none';
  if (inspectedMachine && inspectedMachine.variantItemId === 'pipe_to_ground') {
    target = inspectedMachine;
    mode = 'selected';
  } else if (hoveredMachine && hoveredMachine.variantItemId === 'pipe_to_ground') {
    target = hoveredMachine;
    mode = 'hovered';
  }

  if (target) {
    out.active = true;
    out.mode = mode;
    out.sourceGx = target.gx;
    out.sourceGz = target.gz;
    out.sourceDir = target.dir;
    out.sourceMachineId = target.id;
    out.segmentId = fluidNet.getPrimarySegmentIdForMachine(target.id);
    out.fluidId = fluidNet.getPrimaryFluidIdForMachine(target.id);
    const link = fluidNet.getUndergroundLinkForMachine(target.id);
    if (link) {
      const isA = link.machineIdA === target.id;
      out.hasPartner = true;
      out.partnerMachineId = isA ? link.machineIdB : link.machineIdA;
      out.partnerGx = isA ? link.bx : link.ax;
      out.partnerGz = isA ? link.bz : link.az;
      out.partnerDir = isA ? oppositeFluidDir(link.dirA) : link.dirA;
      out.spanTiles = Math.abs(link.bx - link.ax) + Math.abs(link.bz - link.az);
    } else {
      out.hasPartner = false;
      out.partnerMachineId = -1;
      out.partnerGx = 0;
      out.partnerGz = 0;
      out.partnerDir = 0;
      out.spanTiles = 0;
    }
    return out;
  }

  out.active = false;
  out.mode = 'none';
  out.sourceGx = 0;
  out.sourceGz = 0;
  out.sourceDir = 0;
  out.sourceMachineId = -1;
  out.segmentId = 0;
  out.fluidId = null;
  out.hasPartner = false;
  out.partnerMachineId = -1;
  out.partnerGx = 0;
  out.partnerGz = 0;
  out.partnerDir = 0;
  out.spanTiles = 0;
  return out;
}

interface BuiltFluidBoxNode {
  nodeIdx: number;
  machine: FluidMachineRef;
  boxIndex: number;
  volume: number;
  role: FluidPortRole;
  filterFluidId: CapytorioFluidId | null;
  allowedFluidIds?: readonly CapytorioFluidId[];
  segmentId: number;
  ports: Array<{
    gx: number;
    gz: number;
    outDir: CapytorioDirection;
    role: FluidPortRole;
  }>;
}

interface PumpLinkRuntime {
  machine: FluidMachineRef;
  inBoxIdx: number;
  outBoxIdx: number;
}

interface BoilerLinkRuntime {
  machine: FluidMachineRef;
  waterBoxIdx: number;
  steamBoxIdx: number;
  isHeatExchanger: boolean;
}

interface SteamGenRuntime {
  machine: FluidMachineRef;
  steamBoxIdx: number;
  maxSteamPerSec: number;
  maxPowerMw: number;
  maxTempC: number;
  hasExternalConnection: boolean;
  availableSteamThisTick: number;
  lastPotentialMw: number;
}

const DIR_DX = [0, 1, 0, -1] as const;
const DIR_DZ = [-1, 0, 1, 0] as const;

export function oppositeFluidDir(dir: CapytorioDirection): CapytorioDirection {
  return ((dir + 2) & 3) as CapytorioDirection;
}

function intersectAllowedFluidIds(
  a: readonly CapytorioFluidId[] | null | undefined,
  b: readonly CapytorioFluidId[] | null | undefined
): readonly CapytorioFluidId[] | null {
  if (!a) return b ?? null;
  if (!b) return a;
  if (a === b) return a;
  const out: CapytorioFluidId[] = [];
  for (let i = 0; i < a.length; i++) {
    if (b.includes(a[i])) out.push(a[i]);
  }
  return out;
}

function rotateLocalPort(
  lx: number,
  lz: number,
  localDir: CapytorioDirection,
  baseW: number,
  baseH: number,
  dir: CapytorioDirection
): { rx: number; rz: number; outDir: CapytorioDirection } {
  if (dir === 0) {
    return { rx: lx, rz: lz, outDir: localDir };
  }
  if (dir === 1) {
    return { rx: baseH - 1 - lz, rz: lx, outDir: ((localDir + 1) & 3) as CapytorioDirection };
  }
  if (dir === 2) {
    return {
      rx: baseW - 1 - lx,
      rz: baseH - 1 - lz,
      outDir: ((localDir + 2) & 3) as CapytorioDirection,
    };
  }
  return { rx: lz, rz: baseW - 1 - lx, outDir: ((localDir + 3) & 3) as CapytorioDirection };
}

export function portEdgeKey(gx: number, gz: number, outDir: CapytorioDirection): string {
  return `${gx},${gz},${outDir}`;
}

function mirrorLocalX(lx: number, baseW: number, flipped: boolean): number {
  return flipped ? baseW - 1 - lx : lx;
}

function mirrorLocalDirX(localDir: CapytorioDirection, flipped: boolean): CapytorioDirection {
  if (!flipped) return localDir;
  if (localDir === 1) return 3;
  if (localDir === 3) return 1;
  return localDir;
}

/**
 * Returns the authentic Factorio 2.1.26 / FFF-442 rotated & mirrored fluidbox & port layout for any entity.
 */
export function getMachineFluidBoxTemplates(
  type: CapytorioMachineType,
  variantItemId: string | undefined,
  gx: number,
  gz: number,
  dir: CapytorioDirection,
  recipeId?: CapytorioRecipeId,
  surfacePlanetId?: string,
  drillRequiresFluid: boolean = true,
  flipped: boolean = false,
  turretDir8?: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7,
  fluidOutputScale: number = 1
): FluidBoxTemplate[] {
  const v = variantItemId;
  if (!v) return [];
  const safeOutScale = Math.max(1, Number.isFinite(fluidOutputScale) ? fluidOutputScale : 1);
  const scaledOutVolume = Math.round(1000 * safeOutScale);

  if (v === 'pipe') {
    return [
      {
        boxIndex: 0,
        volume: 100,
        role: 'omni',
        filterFluidId: null,
        ports: [
          { gx, gz, outDir: 0, role: 'omni' },
          { gx, gz, outDir: 1, role: 'omni' },
          { gx, gz, outDir: 2, role: 'omni' },
          { gx, gz, outDir: 3, role: 'omni' },
        ],
      },
    ];
  }

  if (v === 'pipe_to_ground') {
    // `dir` points along the underground tunnel direction toward the partner;
    // the surface opening faces opposite(dir) so dragging connects seamlessly.
    const surfaceDir = oppositeFluidDir(dir);
    return [
      {
        boxIndex: 0,
        volume: 100,
        role: 'omni',
        filterFluidId: null,
        ports: [{ gx, gz, outDir: surfaceDir, role: 'omni' }],
      },
    ];
  }

  if (v === 'offshore_pump') {
    const offshoreFluid: CapytorioFluidId =
      surfacePlanetId === 'lava_world'
        ? 'lava'
        : surfacePlanetId === 'zappy_world'
          ? 'heavy_oil'
          : surfacePlanetId === 'penguin_world'
            ? 'ammoniacal_solution'
            : 'water';
    return [
      {
        boxIndex: 0,
        volume: 100,
        role: 'output',
        filterFluidId: offshoreFluid,
        ports: [{ gx, gz, outDir: dir, role: 'output' }],
      },
    ];
  }

  if (v === 'pump') {
    const base = getCapytorioBaseFootprint(type, v); // 1x2
    const inP = rotateLocalPort(0, 1, 2, base.width, base.height, dir);
    const outP = rotateLocalPort(0, 0, 0, base.width, base.height, dir);
    return [
      {
        boxIndex: 0,
        volume: 400,
        role: 'input',
        filterFluidId: null,
        ports: [{ gx: gx + inP.rx, gz: gz + inP.rz, outDir: inP.outDir, role: 'input' }],
      },
      {
        boxIndex: 1,
        volume: 400,
        role: 'output',
        filterFluidId: null,
        ports: [{ gx: gx + outP.rx, gz: gz + outP.rz, outDir: outP.outDir, role: 'output' }],
      },
    ];
  }

  if (v === 'storage_tank') {
    const base = getCapytorioBaseFootprint(type, v); // 3x3
    // Factorio Storage tank: 4 corner flanges (2 opposite corners, 2 perpendicular ports each)
    const p1 = rotateLocalPort(0, 0, 0, base.width, base.height, dir);
    const p2 = rotateLocalPort(0, 0, 3, base.width, base.height, dir);
    const p3 = rotateLocalPort(2, 2, 2, base.width, base.height, dir);
    const p4 = rotateLocalPort(2, 2, 1, base.width, base.height, dir);
    return [
      {
        boxIndex: 0,
        volume: 25000,
        role: 'omni',
        filterFluidId: null,
        ports: [
          { gx: gx + p1.rx, gz: gz + p1.rz, outDir: p1.outDir, role: 'omni' },
          { gx: gx + p2.rx, gz: gz + p2.rz, outDir: p2.outDir, role: 'omni' },
          { gx: gx + p3.rx, gz: gz + p3.rz, outDir: p3.outDir, role: 'omni' },
          { gx: gx + p4.rx, gz: gz + p4.rz, outDir: p4.outDir, role: 'omni' },
        ],
      },
    ];
  }

  if (v === 'boiler' || v === 'heat_exchanger') {
    const base = getCapytorioBaseFootprint(type, v); // 3x2
    // Single-buffer Water pass-through on West/East ends (row 1), Steam output on North center (row 0, col 1)
    const wLeft = rotateLocalPort(0, 1, 3, base.width, base.height, dir);
    const wRight = rotateLocalPort(2, 1, 1, base.width, base.height, dir);
    const sOut = rotateLocalPort(1, 0, 0, base.width, base.height, dir);
    return [
      {
        boxIndex: 0,
        volume: 200,
        role: 'passthrough',
        filterFluidId: 'water',
        ports: [
          { gx: gx + wLeft.rx, gz: gz + wLeft.rz, outDir: wLeft.outDir, role: 'passthrough' },
          { gx: gx + wRight.rx, gz: gz + wRight.rz, outDir: wRight.outDir, role: 'passthrough' },
        ],
      },
      {
        boxIndex: 1,
        volume: 200,
        role: 'output',
        filterFluidId: 'steam',
        ports: [{ gx: gx + sOut.rx, gz: gz + sOut.rz, outDir: sOut.outDir, role: 'output' }],
      },
    ];
  }

  if (v === 'steam_engine' || v === 'steam_turbine') {
    const base = getCapytorioBaseFootprint(type, v); // 3x5
    const sNorth = rotateLocalPort(1, 0, 0, base.width, base.height, dir);
    const sSouth = rotateLocalPort(1, 4, 2, base.width, base.height, dir);
    return [
      {
        boxIndex: 0,
        volume: 200,
        role: 'passthrough',
        filterFluidId: 'steam',
        ports: [
          { gx: gx + sNorth.rx, gz: gz + sNorth.rz, outDir: sNorth.outDir, role: 'passthrough' },
          { gx: gx + sSouth.rx, gz: gz + sSouth.rz, outDir: sSouth.outDir, role: 'passthrough' },
        ],
      },
    ];
  }

  if (v === 'pumpjack') {
    const base = getCapytorioBaseFootprint(type, v); // 3x3
    // Factorio / FFF-442 corner output nozzle: (2, 0) default, mirrored to (0, 0) when flipped
    const outLx = mirrorLocalX(2, base.width, flipped);
    const outP = rotateLocalPort(outLx, 0, 0, base.width, base.height, dir);
    const isAquilo = surfacePlanetId === 'penguin_world';
    const filterFluidId: CapytorioFluidId | null = isAquilo
      ? null
      : surfacePlanetId === 'lava_world'
        ? 'sulfuric_acid'
        : 'crude_oil';
    return [
      {
        boxIndex: 0,
        volume: 1000,
        role: 'output',
        filterFluidId,
        ...(isAquilo
          ? { allowedFluidIds: ['crude_oil', 'lithium_brine', 'fluorine'] as CapytorioFluidId[] }
          : {}),
        ports: [{ gx: gx + outP.rx, gz: gz + outP.rz, outDir: outP.outDir, role: 'output' }],
      },
    ];
  }

  if (v === 'electric_mining_drill' || v === 'big_mining_drill') {
    if (!drillRequiresFluid) return [];
    const base = getCapytorioBaseFootprint(type, v); // 3x3 or 5x5
    const midZ = Math.floor(base.height / 2);
    const leftP = rotateLocalPort(0, midZ, 3, base.width, base.height, dir);
    const rightP = rotateLocalPort(base.width - 1, midZ, 1, base.width, base.height, dir);
    return [
      {
        boxIndex: 0,
        volume: 200,
        role: 'passthrough',
        filterFluidId: 'sulfuric_acid',
        ports: [
          { gx: gx + leftP.rx, gz: gz + leftP.rz, outDir: leftP.outDir, role: 'passthrough' },
          { gx: gx + rightP.rx, gz: gz + rightP.rz, outDir: rightP.outDir, role: 'passthrough' },
        ],
      },
    ];
  }

  if (v === 'fusion_reactor') {
    const base = getCapytorioBaseFootprint(type, v); // 6x6
    const maxX = base.width - 1;
    const maxZ = base.height - 1;
    const in0 = rotateLocalPort(mirrorLocalX(1, base.width, flipped), maxZ, 2, base.width, base.height, dir);
    const in1 = rotateLocalPort(mirrorLocalX(maxX - 1, base.width, flipped), maxZ, 2, base.width, base.height, dir);
    const out0 = rotateLocalPort(mirrorLocalX(1, base.width, flipped), 0, 0, base.width, base.height, dir);
    const out1 = rotateLocalPort(mirrorLocalX(maxX - 1, base.width, flipped), 0, 0, base.width, base.height, dir);
    return [
      {
        boxIndex: 0,
        volume: 1000,
        role: 'input',
        filterFluidId: 'fluoroketone_cold',
        ports: [
          { gx: gx + in0.rx, gz: gz + in0.rz, outDir: in0.outDir, role: 'input' },
          { gx: gx + in1.rx, gz: gz + in1.rz, outDir: in1.outDir, role: 'input' },
        ],
      },
      {
        boxIndex: 1,
        volume: scaledOutVolume,
        role: 'output',
        filterFluidId: 'fusion_plasma',
        ports: [
          { gx: gx + out0.rx, gz: gz + out0.rz, outDir: out0.outDir, role: 'output' },
          { gx: gx + out1.rx, gz: gz + out1.rz, outDir: out1.outDir, role: 'output' },
        ],
      },
    ];
  }

  if (v === 'fusion_generator') {
    const base = getCapytorioBaseFootprint(type, v); // 3x5
    const maxZ = base.height - 1;
    const pIn = rotateLocalPort(1, maxZ, 2, base.width, base.height, dir);
    const pOut = rotateLocalPort(1, 0, 0, base.width, base.height, dir);
    return [
      {
        boxIndex: 0,
        volume: 1000,
        role: 'input',
        filterFluidId: 'fusion_plasma',
        ports: [{ gx: gx + pIn.rx, gz: gz + pIn.rz, outDir: pIn.outDir, role: 'input' }],
      },
      {
        boxIndex: 1,
        volume: scaledOutVolume,
        role: 'output',
        filterFluidId: 'fluoroketone_hot',
        ports: [{ gx: gx + pOut.rx, gz: gz + pOut.rz, outDir: pOut.outDir, role: 'output' }],
      },
    ];
  }

  if (v === 'foundry' || v === 'electromagnetic_plant' || v === 'biochamber' || v === 'cryogenic_plant') {
    const base = getCapytorioBaseFootprint(type, v); // 5x5, 4x4, or 3x3
    const rec = recipeId ? RECIPE_BY_ID.get(recipeId) : undefined;
    const fIns = rec?.fluidIngredients ?? [];
    const fOuts = rec?.fluidResults ?? [];

    const maxX = base.width - 1;
    const maxZ = base.height - 1;
    const leftLocalX = base.width <= 3 ? 0 : 1;
    const rightLocalX = base.width <= 3 ? maxX : Math.max(1, maxX - 1);
    const in0 = rotateLocalPort(
      mirrorLocalX(leftLocalX, base.width, flipped),
      maxZ,
      2,
      base.width,
      base.height,
      dir
    );
    const in1 = rotateLocalPort(
      mirrorLocalX(rightLocalX, base.width, flipped),
      maxZ,
      2,
      base.width,
      base.height,
      dir
    );
    const out0 = rotateLocalPort(
      mirrorLocalX(leftLocalX, base.width, flipped),
      0,
      0,
      base.width,
      base.height,
      dir
    );
    const out1 = rotateLocalPort(
      mirrorLocalX(rightLocalX, base.width, flipped),
      0,
      0,
      base.width,
      base.height,
      dir
    );

    const boxes: FluidBoxTemplate[] = [];
    if (fIns.length === 1) {
      boxes.push({
        boxIndex: boxes.length,
        volume: 1000,
        role: 'input',
        filterFluidId: fIns[0].fluid,
        ports: [
          { gx: gx + in0.rx, gz: gz + in0.rz, outDir: in0.outDir, role: 'input' },
          { gx: gx + in1.rx, gz: gz + in1.rz, outDir: in1.outDir, role: 'input' },
        ],
      });
    } else if (fIns.length >= 2) {
      boxes.push({
        boxIndex: boxes.length,
        volume: 1000,
        role: 'input',
        filterFluidId: fIns[0].fluid,
        ports: [{ gx: gx + in0.rx, gz: gz + in0.rz, outDir: in0.outDir, role: 'input' }],
      });
      boxes.push({
        boxIndex: boxes.length,
        volume: 1000,
        role: 'input',
        filterFluidId: fIns[1].fluid,
        ports: [{ gx: gx + in1.rx, gz: gz + in1.rz, outDir: in1.outDir, role: 'input' }],
      });
    }

    if (fOuts.length === 1) {
      boxes.push({
        boxIndex: boxes.length,
        volume: scaledOutVolume,
        role: 'output',
        filterFluidId: fOuts[0].fluid,
        ports: [
          { gx: gx + out0.rx, gz: gz + out0.rz, outDir: out0.outDir, role: 'output' },
          { gx: gx + out1.rx, gz: gz + out1.rz, outDir: out1.outDir, role: 'output' },
        ],
      });
    } else if (fOuts.length >= 2) {
      boxes.push({
        boxIndex: boxes.length,
        volume: scaledOutVolume,
        role: 'output',
        filterFluidId: fOuts[0].fluid,
        ports: [{ gx: gx + out0.rx, gz: gz + out0.rz, outDir: out0.outDir, role: 'output' }],
      });
      boxes.push({
        boxIndex: boxes.length,
        volume: scaledOutVolume,
        role: 'output',
        filterFluidId: fOuts[1].fluid,
        ports: [{ gx: gx + out1.rx, gz: gz + out1.rz, outDir: out1.outDir, role: 'output' }],
      });
    }
    return boxes;
  }

  if (v === 'oil_refinery') {
    const base = getCapytorioBaseFootprint(type, v); // 5x5
    const rec = recipeId ? RECIPE_BY_ID.get(recipeId) : undefined;
    const fIns = rec?.fluidIngredients ?? [];
    const fOuts = rec?.fluidResults ?? [];

    const inA = rotateLocalPort(mirrorLocalX(1, base.width, flipped), 4, 2, base.width, base.height, dir);
    const inB = rotateLocalPort(mirrorLocalX(3, base.width, flipped), 4, 2, base.width, base.height, dir);
    const out0 = rotateLocalPort(mirrorLocalX(0, base.width, flipped), 0, 0, base.width, base.height, dir);
    const out1 = rotateLocalPort(mirrorLocalX(2, base.width, flipped), 0, 0, base.width, base.height, dir);
    const out2 = rotateLocalPort(mirrorLocalX(4, base.width, flipped), 0, 0, base.width, base.height, dir);

    const boxes: FluidBoxTemplate[] = [];
    if (fIns.length <= 1) {
      boxes.push({
        boxIndex: 0,
        volume: 1000,
        role: 'input',
        filterFluidId: fIns[0]?.fluid ?? 'crude_oil',
        ports: [
          { gx: gx + inA.rx, gz: gz + inA.rz, outDir: inA.outDir, role: 'input' },
          { gx: gx + inB.rx, gz: gz + inB.rz, outDir: inB.outDir, role: 'input' },
        ],
      });
    } else {
      boxes.push({
        boxIndex: 0,
        volume: 1000,
        role: 'input',
        filterFluidId: fIns[0].fluid,
        ports: [{ gx: gx + inA.rx, gz: gz + inA.rz, outDir: inA.outDir, role: 'input' }],
      });
      boxes.push({
        boxIndex: 1,
        volume: 1000,
        role: 'input',
        filterFluidId: fIns[1].fluid,
        ports: [{ gx: gx + inB.rx, gz: gz + inB.rz, outDir: inB.outDir, role: 'input' }],
      });
    }

    if (fOuts.length <= 1) {
      boxes.push({
        boxIndex: boxes.length,
        volume: scaledOutVolume,
        role: 'output',
        filterFluidId: fOuts[0]?.fluid ?? 'petroleum_gas',
        ports: [
          { gx: gx + out0.rx, gz: gz + out0.rz, outDir: out0.outDir, role: 'output' },
          { gx: gx + out1.rx, gz: gz + out1.rz, outDir: out1.outDir, role: 'output' },
          { gx: gx + out2.rx, gz: gz + out2.rz, outDir: out2.outDir, role: 'output' },
        ],
      });
    } else {
      const outPorts = [out0, out1, out2];
      for (let i = 0; i < Math.min(3, fOuts.length); i++) {
        const p = outPorts[i];
        boxes.push({
          boxIndex: boxes.length,
          volume: scaledOutVolume,
          role: 'output',
          filterFluidId: fOuts[i].fluid,
          ports: [{ gx: gx + p.rx, gz: gz + p.rz, outDir: p.outDir, role: 'output' }],
        });
      }
    }
    return boxes;
  }

  if (v === 'chemical_plant') {
    const base = getCapytorioBaseFootprint(type, v); // 3x3
    const rec = recipeId ? RECIPE_BY_ID.get(recipeId) : undefined;
    const fIns = rec?.fluidIngredients ?? [];
    const fOuts = rec?.fluidResults ?? [];

    const in0 = rotateLocalPort(mirrorLocalX(0, base.width, flipped), 2, 2, base.width, base.height, dir);
    const in1 = rotateLocalPort(mirrorLocalX(2, base.width, flipped), 2, 2, base.width, base.height, dir);
    const out0 = rotateLocalPort(mirrorLocalX(0, base.width, flipped), 0, 0, base.width, base.height, dir);
    const out1 = rotateLocalPort(mirrorLocalX(2, base.width, flipped), 0, 0, base.width, base.height, dir);

    const boxes: FluidBoxTemplate[] = [];
    if (fIns.length === 1) {
      boxes.push({
        boxIndex: boxes.length,
        volume: 1000,
        role: 'input',
        filterFluidId: fIns[0].fluid,
        ports: [
          { gx: gx + in0.rx, gz: gz + in0.rz, outDir: in0.outDir, role: 'input' },
          { gx: gx + in1.rx, gz: gz + in1.rz, outDir: in1.outDir, role: 'input' },
        ],
      });
    } else if (fIns.length >= 2) {
      boxes.push({
        boxIndex: boxes.length,
        volume: 1000,
        role: 'input',
        filterFluidId: fIns[0].fluid,
        ports: [{ gx: gx + in0.rx, gz: gz + in0.rz, outDir: in0.outDir, role: 'input' }],
      });
      boxes.push({
        boxIndex: boxes.length,
        volume: 1000,
        role: 'input',
        filterFluidId: fIns[1].fluid,
        ports: [{ gx: gx + in1.rx, gz: gz + in1.rz, outDir: in1.outDir, role: 'input' }],
      });
    }

    if (fOuts.length === 1) {
      boxes.push({
        boxIndex: boxes.length,
        volume: scaledOutVolume,
        role: 'output',
        filterFluidId: fOuts[0].fluid,
        ports: [
          { gx: gx + out0.rx, gz: gz + out0.rz, outDir: out0.outDir, role: 'output' },
          { gx: gx + out1.rx, gz: gz + out1.rz, outDir: out1.outDir, role: 'output' },
        ],
      });
    } else if (fOuts.length >= 2) {
      boxes.push({
        boxIndex: boxes.length,
        volume: scaledOutVolume,
        role: 'output',
        filterFluidId: fOuts[0].fluid,
        ports: [{ gx: gx + out0.rx, gz: gz + out0.rz, outDir: out0.outDir, role: 'output' }],
      });
      boxes.push({
        boxIndex: boxes.length,
        volume: scaledOutVolume,
        role: 'output',
        filterFluidId: fOuts[1].fluid,
        ports: [{ gx: gx + out1.rx, gz: gz + out1.rz, outDir: out1.outDir, role: 'output' }],
      });
    }
    return boxes;
  }

  if (v === 'assembling_machine_2' || v === 'assembling_machine_3') {
    const rec = recipeId ? RECIPE_BY_ID.get(recipeId) : undefined;
    const fIns = rec?.fluidIngredients ?? [];
    const fOuts = rec?.fluidResults ?? [];
    if (fIns.length === 0 && fOuts.length === 0) return [];
    const base = getCapytorioBaseFootprint(type, v); // 3x3
    const effDir = flipped ? oppositeFluidDir(dir) : dir;
    const boxes: FluidBoxTemplate[] = [];
    if (fIns.length > 0) {
      const inP = rotateLocalPort(1, 0, 0, base.width, base.height, effDir);
      boxes.push({
        boxIndex: boxes.length,
        volume: 1000,
        role: 'input',
        filterFluidId: fIns[0].fluid,
        ports: [{ gx: gx + inP.rx, gz: gz + inP.rz, outDir: inP.outDir, role: 'input' }],
      });
    }
    if (fOuts.length > 0) {
      const outP = rotateLocalPort(1, 2, 2, base.width, base.height, effDir);
      boxes.push({
        boxIndex: boxes.length,
        volume: scaledOutVolume,
        role: 'output',
        filterFluidId: fOuts[0].fluid,
        ports: [{ gx: gx + outP.rx, gz: gz + outP.rz, outDir: outP.outDir, role: 'output' }],
      });
    }
    return boxes;
  }

  if (v === 'flamethrower_turret') {
    const flameBufferVol = getCapytorioFlamethrowerFluidBufferSize();
    // FFF-442 8-way diagonal flamethrower turret:
    // Diagonal orientations (1=NE, 3=SE, 5=SW, 7=NW) use a 3x3 square footprint with 2 rear-corner
    // orthogonal passthrough ports forming a wall-corner L-junction.
    if (turretDir8 !== undefined && (turretDir8 & 1) === 1) {
      let portA: { gx: number; gz: number; outDir: CapytorioDirection; role: FluidPortRole };
      let portB: { gx: number; gz: number; outDir: CapytorioDirection; role: FluidPortRole };
      if (turretDir8 === 1) {
        // NE: rear SW corner (0, 2) -> West & South
        portA = { gx: gx + 0, gz: gz + 2, outDir: 3, role: 'passthrough' };
        portB = { gx: gx + 0, gz: gz + 2, outDir: 2, role: 'passthrough' };
      } else if (turretDir8 === 3) {
        // SE: rear NW corner (0, 0) -> North & West
        portA = { gx: gx + 0, gz: gz + 0, outDir: 0, role: 'passthrough' };
        portB = { gx: gx + 0, gz: gz + 0, outDir: 3, role: 'passthrough' };
      } else if (turretDir8 === 5) {
        // SW: rear NE corner (2, 0) -> East & North
        portA = { gx: gx + 2, gz: gz + 0, outDir: 1, role: 'passthrough' };
        portB = { gx: gx + 2, gz: gz + 0, outDir: 0, role: 'passthrough' };
      } else {
        // NW (7): rear SE corner (2, 2) -> South & East
        portA = { gx: gx + 2, gz: gz + 2, outDir: 2, role: 'passthrough' };
        portB = { gx: gx + 2, gz: gz + 2, outDir: 1, role: 'passthrough' };
      }
      return [
        {
          boxIndex: 0,
          volume: flameBufferVol,
          role: 'passthrough',
          filterFluidId: null,
          allowedFluidIds: CAPYTORIO_FLAMETHROWER_TURRET_FLUIDS,
          ports: [portA, portB],
        },
      ];
    }
    const base = getCapytorioBaseFootprint(type, v); // 2x3 cardinal
    // Rear lateral oil passthrough ports (West & East on rear row 2) so adjacent turrets daisy-chain cleanly.
    const leftP = rotateLocalPort(0, 2, 3, base.width, base.height, dir);
    const rightP = rotateLocalPort(1, 2, 1, base.width, base.height, dir);
    return [
      {
        boxIndex: 0,
        volume: flameBufferVol,
        role: 'passthrough',
        filterFluidId: null,
        allowedFluidIds: CAPYTORIO_FLAMETHROWER_TURRET_FLUIDS,
        ports: [
          { gx: gx + leftP.rx, gz: gz + leftP.rz, outDir: leftP.outDir, role: 'passthrough' },
          { gx: gx + rightP.rx, gz: gz + rightP.rz, outDir: rightP.outDir, role: 'passthrough' },
        ],
      },
    ];
  }

  if (v === 'thruster') {
    const base = getCapytorioBaseFootprint(type, v); // 4x5
    const fuelTop = rotateLocalPort(mirrorLocalX(1, base.width, flipped), 0, 0, base.width, base.height, dir);
    const fuelWest = rotateLocalPort(
      mirrorLocalX(0, base.width, flipped),
      1,
      mirrorLocalDirX(3, flipped),
      base.width,
      base.height,
      dir
    );
    const fuelEast = rotateLocalPort(
      mirrorLocalX(3, base.width, flipped),
      1,
      mirrorLocalDirX(1, flipped),
      base.width,
      base.height,
      dir
    );
    const oxTop = rotateLocalPort(mirrorLocalX(2, base.width, flipped), 0, 0, base.width, base.height, dir);
    const oxWest = rotateLocalPort(
      mirrorLocalX(0, base.width, flipped),
      2,
      mirrorLocalDirX(3, flipped),
      base.width,
      base.height,
      dir
    );
    const oxEast = rotateLocalPort(
      mirrorLocalX(3, base.width, flipped),
      2,
      mirrorLocalDirX(1, flipped),
      base.width,
      base.height,
      dir
    );
    return [
      {
        boxIndex: 0,
        volume: 1000,
        role: 'passthrough',
        filterFluidId: 'thruster_fuel',
        ports: [
          { gx: gx + fuelTop.rx, gz: gz + fuelTop.rz, outDir: fuelTop.outDir, role: 'passthrough' },
          { gx: gx + fuelWest.rx, gz: gz + fuelWest.rz, outDir: fuelWest.outDir, role: 'passthrough' },
          { gx: gx + fuelEast.rx, gz: gz + fuelEast.rz, outDir: fuelEast.outDir, role: 'passthrough' },
        ],
      },
      {
        boxIndex: 1,
        volume: 1000,
        role: 'passthrough',
        filterFluidId: 'thruster_oxidizer',
        ports: [
          { gx: gx + oxTop.rx, gz: gz + oxTop.rz, outDir: oxTop.outDir, role: 'passthrough' },
          { gx: gx + oxWest.rx, gz: gz + oxWest.rz, outDir: oxWest.outDir, role: 'passthrough' },
          { gx: gx + oxEast.rx, gz: gz + oxEast.rz, outDir: oxEast.outDir, role: 'passthrough' },
        ],
      },
    ];
  }

  return [];
}

/**
 * Validates Offshore pump shoreline placement:
 * - Pump tile `(gx, gz)` must be dry land (`!isWater(gx, gz)`).
 * - Intake tile directly behind `dir` (`opposite(dir)`) must be water (`isWater`).
 */
export function isValidOffshorePumpShoreline(
  gx: number,
  gz: number,
  dir: CapytorioDirection,
  isWaterTile: (tx: number, tz: number) => boolean
): boolean {
  if (isWaterTile(gx, gz)) return false;
  const backDir = oppositeFluidDir(dir);
  const wx = gx + DIR_DX[backDir];
  const wz = gz + DIR_DZ[backDir];
  return isWaterTile(wx, wz);
}

/**
 * Finds the best Shoreline facing direction for an Offshore pump hovered at `(gx, gz)`.
 * Returns `preferredDir` if valid, otherwise scans cardinal neighbors for adjacent water.
 */
export function resolveOffshorePumpAutoDir(
  gx: number,
  gz: number,
  preferredDir: CapytorioDirection,
  isWaterTile: (tx: number, tz: number) => boolean
): CapytorioDirection | null {
  if (isWaterTile(gx, gz)) return null;
  if (isValidOffshorePumpShoreline(gx, gz, preferredDir, isWaterTile)) {
    return preferredDir;
  }
  for (let d = 0; d < 4; d++) {
    const cand = d as CapytorioDirection;
    if (isValidOffshorePumpShoreline(gx, gz, cand, isWaterTile)) {
      return cand;
    }
  }
  return null;
}

export class CapytorioFluidNetwork {
  public revision: number = 1;
  private dirty: boolean = true;

  public readonly segments: FluidSegmentRuntime[] = [];
  public readonly undergroundLinks: UndergroundPipeLink[] = [];
  public readonly connectedBuildingSeams: FluidBuildingConnectionSeam[] = [];
  private readonly segmentById = new Map<number, FluidSegmentRuntime>();
  private readonly segmentPool: FluidSegmentRuntime[] = [];

  private readonly boxes: BuiltFluidBoxNode[] = [];
  private readonly boxIndicesByMachineId = new Map<number, number[]>();
  private readonly boxesBySegmentId = new Map<number, BuiltFluidBoxNode[]>();
  private readonly undergroundLinkByMachineId = new Map<number, UndergroundPipeLink>();
  private readonly emptySegmentBoxes: readonly FluidSegmentBoxNodeView[] = [];
  private readonly portLookup = new Map<string, number>(); // "gx,gz,outDir" -> box nodeIdx
  private readonly connectedPortKeys = new Set<string>();
  private readonly pipeNeighborMaskByMachineId = new Map<number, number>();
  private readonly pipeAltBadgeAnchorMachineIds = new Set<number>();
  private readonly ufParent: number[] = [];
  private readonly ufFilterFluid: Array<CapytorioFluidId | null> = [];
  private readonly ufFluid: Array<CapytorioFluidId | null> = [];
  private readonly ufAllowedFluids: Array<readonly CapytorioFluidId[] | null> = [];
  private readonly blockedMixingSeams: Array<{ boxIdxA: number; boxIdxB: number }> = [];
  private readonly unidirectionalOutlets: Array<{ outBoxIdx: number; targetBoxIdx: number }> = [];
  private readonly unidirectionalOutletsByBoxIdx = new Map<number, number[]>();
  private lastMachines: readonly FluidMachineRef[] = [];

  private readonly pumps: PumpLinkRuntime[] = [];
  private readonly boilers: BoilerLinkRuntime[] = [];
  private readonly steamGens: SteamGenRuntime[] = [];
  private readonly offshorePumps: Array<{ machine: FluidMachineRef; boxIdx: number }> = [];
  private onFluidProducedHook: ((fluidId: CapytorioFluidId, amount: number) => void) | null = null;
  private onFluidConsumedHook: ((fluidId: CapytorioFluidId, amount: number) => void) | null = null;

  public setTelemetryHooks(
    onProduced: ((fluidId: CapytorioFluidId, amount: number) => void) | null,
    onConsumed: ((fluidId: CapytorioFluidId, amount: number) => void) | null
  ): void {
    this.onFluidProducedHook = onProduced;
    this.onFluidConsumedHook = onConsumed;
  }
  private readonly pumpjacks: Array<{ machine: FluidMachineRef; boxIdx: number }> = [];

  public markDirty(): void {
    this.dirty = true;
  }

  public isDirty(): boolean {
    return this.dirty;
  }

  private isCraftingOutputBox(box: BuiltFluidBoxNode): boolean {
    if (box.role !== 'output') return false;
    const v = box.machine.variantItemId;
    return (
      v === 'oil_refinery' ||
      v === 'chemical_plant' ||
      v === 'foundry' ||
      v === 'electromagnetic_plant' ||
      v === 'biochamber' ||
      v === 'cryogenic_plant' ||
      v === 'assembling_machine_2' ||
      v === 'assembling_machine_3' ||
      v === 'fusion_reactor' ||
      v === 'fusion_generator'
    );
  }

  private ufFind(i: number): number {
    let root = i;
    while (this.ufParent[root] !== root) {
      root = this.ufParent[root];
    }
    let cur = i;
    while (this.ufParent[cur] !== root) {
      const next = this.ufParent[cur];
      this.ufParent[cur] = root;
      cur = next;
    }
    return root;
  }

  /**
   * Flushes current segment amounts back onto each machine's `fluidBoxes` before rebuilding
   * or serializing so removing/adding pipes preserves existing fluid proportionally.
   */
  public syncFluidBoxesToMachines(): void {
    for (let i = 0; i < this.boxes.length; i++) {
      const box = this.boxes[i];
      const seg = this.segmentById.get(box.segmentId);
      const m = box.machine;
      if (!m.fluidBoxes) m.fluidBoxes = [];
      while (m.fluidBoxes.length <= box.boxIndex) {
        m.fluidBoxes.push({ fluidId: null, amount: 0, temperature: 15 });
      }
      const target = m.fluidBoxes[box.boxIndex];
      if (!seg || !seg.fluidId || seg.capacity <= 0 || seg.amount <= 1e-6) {
        target.fluidId = null;
        target.amount = 0;
        target.temperature = 15;
      } else {
        const ratio = Math.max(0, Math.min(1, seg.amount / seg.capacity));
        target.fluidId = seg.fluidId;
        target.amount = box.volume * ratio;
        target.temperature = seg.temperature;
      }
    }
  }

  private surfacePlanetId = 'capys_world';
  private drillRequiresFluidFn: ((gx: number, gz: number, variantItemId: string) => boolean) | null =
    null;

  public setSurfacePlanetId(planetId: string): void {
    const next = planetId || 'capys_world';
    if (this.surfacePlanetId !== next) {
      this.surfacePlanetId = next;
      this.dirty = true;
    }
  }

  public setDrillFluidPredicate(
    fn: ((gx: number, gz: number, variantItemId: string) => boolean) | null
  ): void {
    this.drillRequiresFluidFn = fn;
    this.dirty = true;
  }

  private resolveDrillRequiresFluid(
    gx: number,
    gz: number,
    variantItemId: string | undefined
  ): boolean {
    if (
      (variantItemId === 'electric_mining_drill' || variantItemId === 'big_mining_drill') &&
      this.drillRequiresFluidFn
    ) {
      return this.drillRequiresFluidFn(gx, gz, variantItemId);
    }
    return true;
  }

  /**
   * Rebuilds all contiguous fluid segments, underground pipe links, unidirectional crafting outlets,
   * bidirectional mixing-lock seams, and 4-way pipe neighbor bitmasks.
   */
  public rebuild(machines: readonly FluidMachineRef[]): void {
    profCount('fluid_rebuilds');
    if (this.boxes.length > 0 && this.segments.length > 0) {
      this.syncFluidBoxesToMachines();
    }
    this.lastMachines = machines;

    this.boxes.length = 0;
    this.boxIndicesByMachineId.clear();
    this.boxesBySegmentId.clear();
    this.undergroundLinkByMachineId.clear();
    this.portLookup.clear();
    this.connectedPortKeys.clear();
    this.pipeNeighborMaskByMachineId.clear();
    this.pipeAltBadgeAnchorMachineIds.clear();
    this.undergroundLinks.length = 0;
    this.connectedBuildingSeams.length = 0;
    this.blockedMixingSeams.length = 0;
    this.unidirectionalOutlets.length = 0;
    this.unidirectionalOutletsByBoxIdx.clear();
    this.pumps.length = 0;
    this.boilers.length = 0;
    this.steamGens.length = 0;
    this.offshorePumps.length = 0;
    this.pumpjacks.length = 0;

    // 1. Collect all fluidbox nodes & index ports
    const pipeToGroundList: Array<{ machine: FluidMachineRef; boxIdx: number }> = [];

    for (let mi = 0; mi < machines.length; mi++) {
      const m = machines[mi];
      const templates = getMachineFluidBoxTemplates(
        m.type,
        m.variantItemId,
        m.gx,
        m.gz,
        m.dir,
        m.recipeId,
        this.surfacePlanetId,
        this.resolveDrillRequiresFluid(m.gx, m.gz, m.variantItemId),
        Boolean(m.flipped),
        m.turretDir8,
        m.fluidOutputScale ?? 1
      );
      if (templates.length === 0) {
        m.fluidSegmentIds = undefined;
        m.hasSteamConnection = false;
        m.steamSupplyMw = undefined;
        continue;
      }

      const indices: number[] = [];
      for (let ti = 0; ti < templates.length; ti++) {
        const tpl = templates[ti];
        const nodeIdx = this.boxes.length;
        const node: BuiltFluidBoxNode = {
          nodeIdx,
          machine: m,
          boxIndex: tpl.boxIndex,
          volume: tpl.volume,
          role: tpl.role,
          filterFluidId: tpl.filterFluidId,
          allowedFluidIds: tpl.allowedFluidIds,
          segmentId: 0,
          ports: tpl.ports,
        };
        this.boxes.push(node);
        indices.push(nodeIdx);

        for (let pi = 0; pi < tpl.ports.length; pi++) {
          const p = tpl.ports[pi];
          this.portLookup.set(portEdgeKey(p.gx, p.gz, p.outDir), nodeIdx);
        }
      }
      this.boxIndicesByMachineId.set(m.id, indices);

      const v = m.variantItemId;
      if (v === 'pipe_to_ground') {
        pipeToGroundList.push({ machine: m, boxIdx: indices[0] });
      } else if (v === 'pump' && indices.length >= 2) {
        this.pumps.push({ machine: m, inBoxIdx: indices[0], outBoxIdx: indices[1] });
      } else if ((v === 'boiler' || v === 'heat_exchanger') && indices.length >= 2) {
        this.boilers.push({
          machine: m,
          waterBoxIdx: indices[0],
          steamBoxIdx: indices[1],
          isHeatExchanger: v === 'heat_exchanger',
        });
      } else if (v === 'steam_engine' || v === 'steam_turbine') {
        const isTurbine = v === 'steam_turbine';
        const maxTempC = isTurbine ? 500 : 165;
        const defaultTempC = CAPYTORIO_FLUID_SPECS.steam.defaultTemperature;
        const steamCpKj = getCapytorioFluidHeatCapacityKj('steam');
        const maxSteamPerSec = isTurbine
          ? CAPYTORIO_STEAM_TURBINE_MAX_STEAM_PER_SEC
          : CAPYTORIO_STEAM_ENGINE_MAX_STEAM_PER_SEC;
        const maxPowerMw =
          (maxSteamPerSec * Math.max(1, maxTempC - defaultTempC) * steamCpKj) / 1000;
        this.steamGens.push({
          machine: m,
          steamBoxIdx: indices[0],
          maxSteamPerSec,
          maxPowerMw,
          maxTempC,
          hasExternalConnection: false,
          availableSteamThisTick: 0,
          lastPotentialMw: 0,
        });
      } else if (v === 'offshore_pump') {
        this.offshorePumps.push({ machine: m, boxIdx: indices[0] });
      } else if (v === 'pumpjack') {
        this.pumpjacks.push({ machine: m, boxIdx: indices[0] });
      }
    }

    // 2. Initialize Union-Find over fluidboxes (tracking component-level filter, live fluid & allowedFluidIds)
    const nBoxes = this.boxes.length;
    this.ufParent.length = nBoxes;
    this.ufFilterFluid.length = nBoxes;
    this.ufFluid.length = nBoxes;
    this.ufAllowedFluids.length = nBoxes;
    for (let i = 0; i < nBoxes; i++) {
      const box = this.boxes[i];
      this.ufParent[i] = i;
      this.ufFilterFluid[i] = box.filterFluidId;
      this.ufAllowedFluids[i] = box.allowedFluidIds ?? null;
      const saved = box.machine.fluidBoxes?.[box.boxIndex];
      let savedFluid: CapytorioFluidId | null = null;
      if (saved && saved.fluidId && saved.amount > CAPYTORIO_FLUID_TRACE_EPSILON) {
        const okFilter = !box.filterFluidId || box.filterFluidId === saved.fluidId;
        const okAllowed = !box.allowedFluidIds || box.allowedFluidIds.includes(saved.fluidId);
        if (okFilter && okAllowed) {
          savedFluid = saved.fluidId;
        }
      }
      this.ufFluid[i] = savedFluid;
    }

    const canConnectBoxes = (a: BuiltFluidBoxNode, b: BuiltFluidBoxNode): boolean => {
      if (a.nodeIdx === b.nodeIdx) return false;
      if (a.machine.id === b.machine.id) return false;
      // Respect strict filter compatibility (e.g. water box never links to steam box)
      if (a.filterFluidId && b.filterFluidId && a.filterFluidId !== b.filterFluidId) {
        return false;
      }
      if (a.allowedFluidIds && b.filterFluidId && !a.allowedFluidIds.includes(b.filterFluidId)) {
        return false;
      }
      if (b.allowedFluidIds && a.filterFluidId && !b.allowedFluidIds.includes(a.filterFluidId)) {
        return false;
      }
      if (a.allowedFluidIds && b.allowedFluidIds) {
        let hasCommon = false;
        for (let k = 0; k < a.allowedFluidIds.length; k++) {
          if (b.allowedFluidIds.includes(a.allowedFluidIds[k])) {
            hasCommon = true;
            break;
          }
        }
        if (!hasCommon) return false;
      }
      return true;
    };

    const tryUnionCompatible = (idxA: number, idxB: number): boolean => {
      const rA = this.ufFind(idxA);
      const rB = this.ufFind(idxB);
      if (rA === rB) return true;
      const fA = this.ufFilterFluid[rA];
      const fB = this.ufFilterFluid[rB];
      if (fA && fB && fA !== fB) return false;
      const mergedFilter = fA ?? fB;
      const mergedAllowed = intersectAllowedFluidIds(
        this.ufAllowedFluids[rA],
        this.ufAllowedFluids[rB]
      );
      if (mergedAllowed !== null && mergedAllowed.length === 0) return false;
      if (mergedFilter && mergedAllowed && !mergedAllowed.includes(mergedFilter)) {
        return false;
      }
      // FFF-442 bidirectional non-merging lock: never union two segments with conflicting
      // non-empty fluids or a non-empty fluid that conflicts with the other side's filter/allowed set.
      const flA = this.ufFluid[rA];
      const flB = this.ufFluid[rB];
      if (flA && flB && flA !== flB) return false;
      if (flA && mergedFilter && flA !== mergedFilter) return false;
      if (flB && mergedFilter && flB !== mergedFilter) return false;
      if (flA && mergedAllowed && !mergedAllowed.includes(flA)) return false;
      if (flB && mergedAllowed && !mergedAllowed.includes(flB)) return false;

      this.ufParent[rB] = rA;
      this.ufFilterFluid[rA] = mergedFilter;
      this.ufFluid[rA] = flA ?? flB;
      this.ufAllowedFluids[rA] = mergedAllowed;
      return true;
    };

    const recordUnidirectionalOutlet = (outBoxIdx: number, targetBoxIdx: number): void => {
      let list = this.unidirectionalOutletsByBoxIdx.get(outBoxIdx);
      if (!list) {
        list = [];
        this.unidirectionalOutletsByBoxIdx.set(outBoxIdx, list);
      }
      if (!list.includes(targetBoxIdx)) {
        list.push(targetBoxIdx);
        this.unidirectionalOutlets.push({ outBoxIdx, targetBoxIdx });
      }
    };

    // 3. Connect adjacent facing surface ports, compute 4-way pipe neighbor masks,
    //    record unidirectional crafting outlets (preventing downstream smoothie-pipe filter lock),
    //    and record physical building-to-building & pipe-to-building connector seams
    for (let i = 0; i < nBoxes; i++) {
      const box = this.boxes[i];
      const isPipeA = box.machine.variantItemId === 'pipe';
      const isCraftOutA = this.isCraftingOutputBox(box);
      let pipeMask = 0;
      for (let pi = 0; pi < box.ports.length; pi++) {
        const p = box.ports[pi];
        const nx = p.gx + DIR_DX[p.outDir];
        const nz = p.gz + DIR_DZ[p.outDir];
        const oppDir = oppositeFluidDir(p.outDir);
        const otherIdx = this.portLookup.get(portEdgeKey(nx, nz, oppDir));
        if (otherIdx === undefined) continue;
        const other = this.boxes[otherIdx];
        if (box.machine.id === other.machine.id) continue;

        const isCraftOutB = this.isCraftingOutputBox(other);
        // FFF-442 Unidirectional crafting-machine outlet decoupling:
        // Keep crafting output buffers decoupled from downstream segments so scaled output
        // buffers flush proportionally without imposing a permanent filter lock on unfiltered pipes.
        if (isCraftOutA && !isCraftOutB) {
          if (canConnectBoxes(box, other)) {
            recordUnidirectionalOutlet(i, otherIdx);
            pipeMask |= 1 << p.outDir;
            this.connectedPortKeys.add(portEdgeKey(p.gx, p.gz, p.outDir));
            if (i < otherIdx) {
              const isPipeB = other.machine.variantItemId === 'pipe';
              if (!isPipeA || !isPipeB) {
                this.connectedBuildingSeams.push({
                  ax: p.gx,
                  az: p.gz,
                  dirA: p.outDir,
                  bx: nx,
                  bz: nz,
                  dirB: oppDir,
                  boxIdxA: i,
                  boxIdxB: otherIdx,
                  segmentId: 0,
                  isPipeA,
                  isPipeB,
                });
              }
            }
          }
          continue;
        }
        if (isCraftOutB && !isCraftOutA) {
          if (canConnectBoxes(other, box)) {
            recordUnidirectionalOutlet(otherIdx, i);
            pipeMask |= 1 << p.outDir;
            this.connectedPortKeys.add(portEdgeKey(p.gx, p.gz, p.outDir));
            if (i < otherIdx) {
              const isPipeB = other.machine.variantItemId === 'pipe';
              if (!isPipeA || !isPipeB) {
                this.connectedBuildingSeams.push({
                  ax: p.gx,
                  az: p.gz,
                  dirA: p.outDir,
                  bx: nx,
                  bz: nz,
                  dirB: oppDir,
                  boxIdxA: i,
                  boxIdxB: otherIdx,
                  segmentId: 0,
                  isPipeA,
                  isPipeB,
                });
              }
            }
          }
          continue;
        }

        if (!canConnectBoxes(box, other) || !tryUnionCompatible(i, otherIdx)) {
          if (i < otherIdx) {
            this.blockedMixingSeams.push({ boxIdxA: i, boxIdxB: otherIdx });
          }
          continue;
        }
        pipeMask |= 1 << p.outDir;
        this.connectedPortKeys.add(portEdgeKey(p.gx, p.gz, p.outDir));
        if (i < otherIdx) {
          const isPipeB = other.machine.variantItemId === 'pipe';
          if (!isPipeA || !isPipeB) {
            this.connectedBuildingSeams.push({
              ax: p.gx,
              az: p.gz,
              dirA: p.outDir,
              bx: nx,
              bz: nz,
              dirB: oppDir,
              boxIdxA: i,
              boxIdxB: otherIdx,
              segmentId: 0,
              isPipeA,
              isPipeB,
            });
          }
        }
      }
      if (box.machine.variantItemId === 'pipe' || box.machine.variantItemId === 'pipe_to_ground') {
        this.pipeNeighborMaskByMachineId.set(box.machine.id, pipeMask);
      }
    }

    // 4. Pair `pipe_to_ground` underground links (up to CAPYTORIO_UNDERGROUND_PIPE_MAX_SPAN = 10 tiles)
    const pipeByTile = new Map<string, { machine: FluidMachineRef; boxIdx: number }>();
    for (let i = 0; i < pipeToGroundList.length; i++) {
      const entry = pipeToGroundList[i];
      pipeByTile.set(`${entry.machine.gx},${entry.machine.gz}`, entry);
    }
    const pairedUndergroundIds = new Set<number>();
    for (let i = 0; i < pipeToGroundList.length; i++) {
      const entry = pipeToGroundList[i];
      const mA = entry.machine;
      if (pairedUndergroundIds.has(mA.id)) continue;
      const dx = DIR_DX[mA.dir];
      const dz = DIR_DZ[mA.dir];
      const oppDir = oppositeFluidDir(mA.dir);
      for (let step = 1; step <= CAPYTORIO_UNDERGROUND_PIPE_MAX_SPAN; step++) {
        const tx = mA.gx + dx * step;
        const tz = mA.gz + dz * step;
        const cand = pipeByTile.get(`${tx},${tz}`);
        if (!cand) continue;
        if (cand.machine.dir === oppDir) {
          if (!pairedUndergroundIds.has(cand.machine.id)) {
            if (!tryUnionCompatible(entry.boxIdx, cand.boxIdx)) {
              this.blockedMixingSeams.push({ boxIdxA: entry.boxIdx, boxIdxB: cand.boxIdx });
              break;
            }
            pairedUndergroundIds.add(mA.id);
            pairedUndergroundIds.add(cand.machine.id);
            const link: UndergroundPipeLink = {
              machineIdA: mA.id,
              machineIdB: cand.machine.id,
              ax: mA.gx,
              az: mA.gz,
              bx: cand.machine.gx,
              bz: cand.machine.gz,
              dirA: mA.dir,
              fluidId: null,
            };
            this.undergroundLinks.push(link);
            this.undergroundLinkByMachineId.set(mA.id, link);
            this.undergroundLinkByMachineId.set(cand.machine.id, link);
          }
          break;
        }
        if (cand.machine.dir === mA.dir) {
          // Same-direction underground pipe interrupts the tunnel span
          break;
        }
      }
    }

    // 5. Build pooled FluidSegmentRuntime objects from Union-Find roots
    this.segments.length = 0;
    this.segmentById.clear();
    const rootToSeg = new Map<number, FluidSegmentRuntime>();
    let nextSegId = 1;

    for (let i = 0; i < nBoxes; i++) {
      const box = this.boxes[i];
      const root = this.ufFind(i);
      let seg = rootToSeg.get(root);
      if (!seg) {
        const idx = this.segments.length;
        if (idx < this.segmentPool.length) {
          seg = this.segmentPool[idx];
        } else {
          seg = {
            segmentId: 0,
            fluidId: null,
            filterFluidId: null,
            allowedFluidIds: null,
            amount: 0,
            capacity: 0,
            temperature: 15,
            boxCount: 0,
            minGx: 0,
            maxGx: 0,
            minGz: 0,
            maxGz: 0,
            overExtent: false,
            hasMixingWarning: false,
            mixingConflictFluidId: null,
          };
          this.segmentPool.push(seg);
        }
        seg.segmentId = nextSegId++;
        seg.fluidId = null;
        seg.filterFluidId = this.ufFilterFluid[root] ?? null;
        seg.allowedFluidIds = null;
        seg.amount = 0;
        seg.capacity = 0;
        seg.temperature = 15;
        seg.boxCount = 0;
        seg.minGx = Number.POSITIVE_INFINITY;
        seg.maxGx = Number.NEGATIVE_INFINITY;
        seg.minGz = Number.POSITIVE_INFINITY;
        seg.maxGz = Number.NEGATIVE_INFINITY;
        seg.overExtent = false;
        seg.hasMixingWarning = false;
        seg.mixingConflictFluidId = null;
        rootToSeg.set(root, seg);
        this.segments.push(seg);
        this.segmentById.set(seg.segmentId, seg);
      }

      box.segmentId = seg.segmentId;
      let segBoxes = this.boxesBySegmentId.get(seg.segmentId);
      if (!segBoxes) {
        segBoxes = [];
        this.boxesBySegmentId.set(seg.segmentId, segBoxes);
      }
      segBoxes.push(box);
      seg.capacity += box.volume;
      seg.boxCount += 1;
      seg.allowedFluidIds = intersectAllowedFluidIds(seg.allowedFluidIds, box.allowedFluidIds);
      for (let pi = 0; pi < box.ports.length; pi++) {
        const p = box.ports[pi];
        if (p.gx < seg.minGx) seg.minGx = p.gx;
        if (p.gx > seg.maxGx) seg.maxGx = p.gx;
        if (p.gz < seg.minGz) seg.minGz = p.gz;
        if (p.gz > seg.maxGz) seg.maxGz = p.gz;
      }
    }

    // Restore persisted/snapshotted fluid from machine.fluidBoxes[boxIndex] AFTER segment
    // allowedFluidIds are computed so corrupted/mismatched fluids are never restored into
    // restricted segments (e.g. water into a flamethrower_turret).
    for (let i = 0; i < nBoxes; i++) {
      const box = this.boxes[i];
      const seg = this.segmentById.get(box.segmentId);
      if (!seg) continue;
      const savedBox = box.machine.fluidBoxes?.[box.boxIndex];
      const filterId = box.filterFluidId ?? seg.filterFluidId;
      if (savedBox && savedBox.fluidId && savedBox.amount > CAPYTORIO_FLUID_TRACE_EPSILON) {
        const allowedByBox =
          (!filterId || filterId === savedBox.fluidId) &&
          (!box.allowedFluidIds || box.allowedFluidIds.includes(savedBox.fluidId));
        const allowedBySeg =
          !seg.allowedFluidIds || seg.allowedFluidIds.includes(savedBox.fluidId);
        if (allowedByBox && allowedBySeg) {
          if (!seg.fluidId) {
            seg.fluidId = savedBox.fluidId;
            seg.amount = savedBox.amount;
            seg.temperature = savedBox.temperature;
          } else if (seg.fluidId === savedBox.fluidId) {
            const totalAmt = seg.amount + savedBox.amount;
            if (totalAmt > 1e-6) {
              seg.temperature =
                (seg.temperature * seg.amount + savedBox.temperature * savedBox.amount) / totalAmt;
            }
            seg.amount = totalAmt;
          }
        }
      }
    }

    // Flag FFF-442 non-merging bidirectional mixing warnings on both sides of any blocked seam
    for (let i = 0; i < this.blockedMixingSeams.length; i++) {
      const seam = this.blockedMixingSeams[i];
      const segA = this.segmentById.get(this.boxes[seam.boxIdxA].segmentId);
      const segB = this.segmentById.get(this.boxes[seam.boxIdxB].segmentId);
      if (!segA || !segB || segA.segmentId === segB.segmentId) continue;
      const fluidA = segA.fluidId ?? segA.filterFluidId ?? this.boxes[seam.boxIdxA].filterFluidId;
      const fluidB = segB.fluidId ?? segB.filterFluidId ?? this.boxes[seam.boxIdxB].filterFluidId;
      segA.hasMixingWarning = true;
      segB.hasMixingWarning = true;
      if (fluidB && !segA.mixingConflictFluidId) segA.mixingConflictFluidId = fluidB;
      if (fluidA && !segB.mixingConflictFluidId) segB.mixingConflictFluidId = fluidA;
    }

    // Clamp segment amounts, check 320x320 extent, and tag machines with segment IDs
    for (let si = 0; si < this.segments.length; si++) {
      const seg = this.segments[si];
      if (seg.amount > seg.capacity) {
        seg.amount = seg.capacity;
      }
      if (seg.boxCount > 0) {
        const spanX = seg.maxGx - seg.minGx + 1;
        const spanZ = seg.maxGz - seg.minGz + 1;
        seg.overExtent =
          spanX > CAPYTORIO_FLUID_SEGMENT_MAX_EXTENT || spanZ > CAPYTORIO_FLUID_SEGMENT_MAX_EXTENT;
      }
    }

    for (const [mId, indices] of this.boxIndicesByMachineId.entries()) {
      const m = this.boxes[indices[0]].machine;
      if (!m.fluidSegmentIds || m.fluidSegmentIds.length !== indices.length) {
        m.fluidSegmentIds = new Array<number>(indices.length);
      }
      for (let i = 0; i < indices.length; i++) {
        m.fluidSegmentIds[i] = this.boxes[indices[i]].segmentId;
      }
    }

    // Populate segment IDs on connected building seams
    for (let i = 0; i < this.connectedBuildingSeams.length; i++) {
      const seam = this.connectedBuildingSeams[i];
      seam.segmentId = this.boxes[seam.boxIdxA].segmentId;
    }

    // Choose well-spaced, non-overlapping Alt-mode indicator anchors per pipe segment
    // (prioritizes junctions, then endpoints, then straight runs with >= 4 tile Manhattan spacing,
    // while guaranteeing at least 1 indicator anchor for every pipe segment).
    const pipesBySegment = new Map<number, Array<{ id: number; gx: number; gz: number; deg: number }>>();
    for (let i = 0; i < nBoxes; i++) {
      const box = this.boxes[i];
      if (box.machine.variantItemId !== 'pipe') continue;
      const mask = this.pipeNeighborMaskByMachineId.get(box.machine.id) ?? 0;
      const deg = ((mask & 1) !== 0 ? 1 : 0) + ((mask & 2) !== 0 ? 1 : 0) + ((mask & 4) !== 0 ? 1 : 0) + ((mask & 8) !== 0 ? 1 : 0);
      let list = pipesBySegment.get(box.segmentId);
      if (!list) {
        list = [];
        pipesBySegment.set(box.segmentId, list);
      }
      list.push({ id: box.machine.id, gx: box.machine.gx, gz: box.machine.gz, deg });
    }
    for (const list of pipesBySegment.values()) {
      list.sort((a, b) => {
        const prioA = a.deg >= 3 ? 0 : a.deg <= 1 ? 1 : 2;
        const prioB = b.deg >= 3 ? 0 : b.deg <= 1 ? 1 : 2;
        if (prioA !== prioB) return prioA - prioB;
        if (a.gx !== b.gx) return a.gx - b.gx;
        return a.gz - b.gz;
      });
      const chosen: Array<{ gx: number; gz: number }> = [];
      for (let i = 0; i < list.length; i++) {
        const cand = list[i];
        let tooClose = false;
        for (let ci = 0; ci < chosen.length; ci++) {
          if (Math.abs(cand.gx - chosen[ci].gx) + Math.abs(cand.gz - chosen[ci].gz) < 4) {
            tooClose = true;
            break;
          }
        }
        if (!tooClose || chosen.length === 0) {
          chosen.push({ gx: cand.gx, gz: cand.gz });
          this.pipeAltBadgeAnchorMachineIds.add(cand.id);
        }
      }
    }

    // Determine which Steam engines/turbines are externally connected to a boiler/pipe/tank
    for (let i = 0; i < this.steamGens.length; i++) {
      const sg = this.steamGens[i];
      const seg = this.segmentById.get(this.boxes[sg.steamBoxIdx].segmentId);
      sg.hasExternalConnection = Boolean(seg && seg.boxCount > 1);
      sg.machine.hasSteamConnection = sg.hasExternalConnection;
      if (!sg.hasExternalConnection) {
        sg.machine.steamSupplyMw = undefined;
      }
    }

    // Refresh underground link fluid colors
    for (let i = 0; i < this.undergroundLinks.length; i++) {
      const link = this.undergroundLinks[i];
      const segId = this.getPrimarySegmentIdForMachine(link.machineIdA);
      const seg = segId ? this.segmentById.get(segId) : undefined;
      link.fluidId = seg?.fluidId ?? null;
    }

    if (this.boxes.length > 0 && this.segments.length > 0) {
      this.syncFluidBoxesToMachines();
    }
    this.dirty = false;
    this.revision++;
  }

  public getConnectedBuildingSeams(): readonly FluidBuildingConnectionSeam[] {
    return this.connectedBuildingSeams;
  }

  public isPortConnected(gx: number, gz: number, outDir: CapytorioDirection): boolean {
    return this.connectedPortKeys.has(portEdgeKey(gx, gz, outDir));
  }

  public isPipeAltBadgeAnchor(machineId: number): boolean {
    return this.pipeAltBadgeAnchorMachineIds.has(machineId);
  }

  public getPipeNeighborMask(machineId: number): number {
    return this.pipeNeighborMaskByMachineId.get(machineId) ?? 0;
  }

  /**
   * Computes the 4-bit cardinal neighbor mask (N=1, E=2, S=4, W=8) for a hypothetical
   * regular `pipe` previewed at `(gx, gz)`, querying both placed fluidboxes (`portLookup`)
   * and optional blueprint/ghost fluid port keys (`extraPorts`, keyed via `portEdgeKey`).
   */
  public computePipePreviewNeighborMask(
    gx: number,
    gz: number,
    extraPorts?: ReadonlySet<string>
  ): number {
    let mask = 0;
    for (let d = 0; d < 4; d++) {
      const nx = gx + DIR_DX[d];
      const nz = gz + DIR_DZ[d];
      const key = portEdgeKey(nx, nz, oppositeFluidDir(d as CapytorioDirection));
      if (this.portLookup.has(key) || (extraPorts !== undefined && extraPorts.has(key))) {
        mask |= 1 << d;
      }
    }
    return mask;
  }

  public getSegmentById(segmentId: number): FluidSegmentRuntime | null {
    return this.segmentById.get(segmentId) ?? null;
  }

  public getPrimarySegmentIdForMachine(machineId: number): number {
    const indices = this.boxIndicesByMachineId.get(machineId);
    if (!indices || indices.length === 0) return 0;
    return this.boxes[indices[0]].segmentId;
  }

  public getPrimaryFluidIdForMachine(machineId: number): CapytorioFluidId | null {
    const segId = this.getPrimarySegmentIdForMachine(machineId);
    const seg = segId ? this.segmentById.get(segId) : undefined;
    return seg && seg.amount > 1e-4 ? seg.fluidId : null;
  }

  /**
   * Returns the first active non-empty fluid across ANY fluidbox on `machineId`
   * (useful for multi-box entities like directional pumps where output or input may hold fluid).
   */
  public getActiveFluidIdForMachine(machineId: number): CapytorioFluidId | null {
    const indices = this.boxIndicesByMachineId.get(machineId);
    if (!indices || indices.length === 0) return null;
    for (let i = 0; i < indices.length; i++) {
      const seg = this.segmentById.get(this.boxes[indices[i]].segmentId);
      if (seg && seg.fluidId && seg.amount > 1e-4) {
        return seg.fluidId;
      }
    }
    return null;
  }

  /**
   * Zero-allocation 0..1 live fluid fill fraction for storage tanks and fluid containers.
   */
  public getMachineFluidFillFraction(machineId: number): number {
    const segId = this.getPrimarySegmentIdForMachine(machineId);
    const seg = segId ? this.segmentById.get(segId) : undefined;
    if (!seg || seg.capacity <= 1e-4 || seg.amount <= 1e-4) return 0;
    const raw = seg.amount / seg.capacity;
    return raw >= 1 ? 1 : raw <= 0 ? 0 : raw;
  }

  /**
   * Zero-allocation live fluid segment readout for direct pipe / pipe_to_ground / storage_tank
   * circuit network connections. Writes connected segment's fluidId & live total amount into `out`.
   */
  public getSegmentFluidReadoutForMachine(
    machineId: number,
    out: { fluidId: string | null; amount: number }
  ): boolean {
    const indices = this.boxIndicesByMachineId.get(machineId);
    if (!indices || indices.length === 0) {
      out.fluidId = null;
      out.amount = 0;
      return false;
    }
    const seg = this.segmentById.get(this.boxes[indices[0]].segmentId);
    if (!seg || !seg.fluidId || seg.amount <= 1e-4) {
      out.fluidId = null;
      out.amount = 0;
      return false;
    }
    out.fluidId = seg.fluidId;
    out.amount = seg.amount;
    return true;
  }

  /**
   * Returns true if any fluid segment attached to `machineId` currently has an active FFF-442
   * bidirectional fluid-mixing warning.
   */
  public hasMixingWarningForMachine(machineId: number): boolean {
    const indices = this.boxIndicesByMachineId.get(machineId);
    if (!indices || indices.length === 0) return false;
    for (let i = 0; i < indices.length; i++) {
      const seg = this.segmentById.get(this.boxes[indices[i]].segmentId);
      if (seg?.hasMixingWarning) return true;
    }
    return false;
  }

  /**
   * Flushes fluid from a dedicated crafting-machine output buffer into any connected compatible
   * downstream segment(s), derived proportionally from the output box's buffer volume (zero
   * 100/tick ceiling so Legendary beaconed Foundries exceed 12,000/s cleanly).
   */
  private flushUnidirectionalOutletsForBox(outBoxIdx: number, dtScale: number = 1): void {
    const targets = this.unidirectionalOutletsByBoxIdx.get(outBoxIdx);
    if (!targets || targets.length === 0) return;
    const outBox = this.boxes[outBoxIdx];
    const outSeg = this.segmentById.get(outBox.segmentId);
    if (!outSeg || !outSeg.fluidId || outSeg.amount <= 1e-6) return;
    const fluidId = outSeg.fluidId;
    const temp = outSeg.temperature;
    // Buffer-volume-derived max flow per step (proportional to box.volume, zero 100/tick cap)
    let remainingBudget = Math.min(outSeg.amount, outBox.volume * Math.max(1, dtScale));
    if (remainingBudget <= 1e-6) return;

    for (let ti = 0; ti < targets.length && remainingBudget > 1e-6; ti++) {
      const targetBox = this.boxes[targets[ti]];
      const targetSeg = this.segmentById.get(targetBox.segmentId);
      if (!targetSeg || targetSeg.segmentId === outSeg.segmentId || targetSeg.overExtent) continue;
      if (targetSeg.filterFluidId && targetSeg.filterFluidId !== fluidId) continue;
      if (targetSeg.allowedFluidIds && !targetSeg.allowedFluidIds.includes(fluidId)) continue;
      if (targetSeg.fluidId && targetSeg.fluidId !== fluidId && targetSeg.amount > 1e-4) continue;
      const free = Math.max(0, targetSeg.capacity - targetSeg.amount);
      if (free <= 1e-6) continue;
      const move = Math.min(remainingBudget, free);
      const pulled = this.pullFluidFromSegment(outSeg.segmentId, fluidId, move);
      if (pulled > 1e-6) {
        this.pushFluidToSegment(targetSeg.segmentId, fluidId, pulled, temp);
        remainingBudget -= pulled;
      }
    }
  }

  public getMachineBoxSegment(machineId: number, boxIndex: number): FluidSegmentRuntime | null {
    const indices = this.boxIndicesByMachineId.get(machineId);
    if (!indices || boxIndex < 0 || boxIndex >= indices.length) return null;
    return this.segmentById.get(this.boxes[indices[boxIndex]].segmentId) ?? null;
  }

  /**
   * Injects fluid into a specific segment (used by Offshore pumps, Boilers, Pumpjacks, Refineries, Chemical plants).
   * Returns exact amount actually inserted.
   */
  public pushFluidToSegment(
    segmentId: number,
    fluidId: CapytorioFluidId,
    amount: number,
    temperature?: number
  ): number {
    if (amount <= 0) return 0;
    const seg = this.segmentById.get(segmentId);
    if (!seg || seg.capacity <= 0) return 0;
    if (seg.overExtent) return 0;
    if (seg.filterFluidId && seg.filterFluidId !== fluidId) {
      return 0;
    }
    if (seg.allowedFluidIds && !seg.allowedFluidIds.includes(fluidId)) {
      return 0;
    }
    if (seg.fluidId && seg.fluidId !== fluidId && seg.amount > 1e-4) {
      return 0;
    }
    const free = Math.max(0, seg.capacity - seg.amount);
    if (free <= 1e-6) return 0;
    const add = Math.min(amount, free);
    const spec = CAPYTORIO_FLUID_SPECS[fluidId];
    const inTemp =
      temperature !== undefined && Number.isFinite(temperature) ? temperature : spec.defaultTemperature;
    if (!seg.fluidId || seg.amount <= 1e-6) {
      seg.fluidId = fluidId;
      seg.amount = add;
      seg.temperature = inTemp;
    } else {
      const nextAmt = seg.amount + add;
      seg.temperature = (seg.temperature * seg.amount + inTemp * add) / nextAmt;
      seg.amount = nextAmt;
    }
    return add;
  }

  /**
   * Pulls up to `amount` of `fluidId` from a segment. Returns exact amount withdrawn.
   */
  public pullFluidFromSegment(
    segmentId: number,
    fluidId: CapytorioFluidId,
    amount: number
  ): number {
    if (amount <= 0) return 0;
    const seg = this.segmentById.get(segmentId);
    if (!seg || seg.fluidId !== fluidId || seg.amount <= 1e-6) return 0;
    const take = Math.min(amount, seg.amount);
    seg.amount -= take;
    if (seg.amount <= 1e-6) {
      seg.amount = 0;
      seg.fluidId = null;
    }
    return take;
  }

  /**
   * Checks whether a machine has all required fluid ingredients available in its input segments.
   */
  public hasMachineFluidIngredients(
    machineId: number,
    fluidIngredients: readonly {
      fluid: CapytorioFluidId;
      amount: number;
      minimumTemperature?: number;
      maximumTemperature?: number;
    }[]
  ): boolean {
    const indices = this.boxIndicesByMachineId.get(machineId);
    if (!indices || indices.length === 0) return false;
    for (let i = 0; i < fluidIngredients.length; i++) {
      const req = fluidIngredients[i];
      let foundEnough = false;
      for (let bi = 0; bi < indices.length; bi++) {
        const box = this.boxes[indices[bi]];
        if (box.role !== 'input' && box.role !== 'omni' && box.role !== 'passthrough') continue;
        if (box.filterFluidId && box.filterFluidId !== req.fluid) continue;
        const seg = this.segmentById.get(box.segmentId);
        if (seg && seg.fluidId === req.fluid && seg.amount >= req.amount - 1e-5) {
          if (req.minimumTemperature !== undefined && seg.temperature < req.minimumTemperature - 1e-3) {
            continue;
          }
          if (req.maximumTemperature !== undefined && seg.temperature > req.maximumTemperature + 1e-3) {
            continue;
          }
          foundEnough = true;
          break;
        }
      }
      if (!foundEnough) return false;
    }
    return true;
  }

  /**
   * Checks whether a machine's output buffer (plus any compatible connected downstream segment)
   * has room for all fluid results of a recipe.
   */
  public hasMachineFluidOutputRoom(
    machineId: number,
    fluidResults: readonly { fluid: CapytorioFluidId; amount: number }[]
  ): boolean {
    const indices = this.boxIndicesByMachineId.get(machineId);
    if (!indices || indices.length === 0) return false;
    for (let i = 0; i < fluidResults.length; i++) {
      const res = fluidResults[i];
      let hasRoom = false;
      for (let bi = 0; bi < indices.length; bi++) {
        const box = this.boxes[indices[bi]];
        if (box.role !== 'output' && box.role !== 'omni') continue;
        if (box.filterFluidId && box.filterFluidId !== res.fluid) continue;
        const seg = this.segmentById.get(box.segmentId);
        if (!seg || seg.overExtent) continue;
        if (seg.allowedFluidIds && !seg.allowedFluidIds.includes(res.fluid)) continue;
        if (seg.fluidId && seg.fluidId !== res.fluid && seg.amount > 1e-4) continue;
        const outlets = this.unidirectionalOutletsByBoxIdx.get(box.nodeIdx);
        let availableFree: number;
        if (outlets && outlets.length > 0) {
          availableFree = 0;
          for (let oi = 0; oi < outlets.length; oi++) {
            const targetSeg = this.segmentById.get(this.boxes[outlets[oi]].segmentId);
            if (!targetSeg || targetSeg.segmentId === seg.segmentId || targetSeg.overExtent) continue;
            if (targetSeg.filterFluidId && targetSeg.filterFluidId !== res.fluid) continue;
            if (targetSeg.allowedFluidIds && !targetSeg.allowedFluidIds.includes(res.fluid)) continue;
            if (targetSeg.fluidId && targetSeg.fluidId !== res.fluid && targetSeg.amount > 1e-4) continue;
            availableFree += Math.max(0, targetSeg.capacity - targetSeg.amount);
          }
          if (seg.capacity - seg.amount < res.amount - 1e-5) {
            availableFree = 0;
          }
        } else {
          availableFree = Math.max(0, seg.capacity - seg.amount);
        }
        if (availableFree >= res.amount - 1e-5) {
          hasRoom = true;
          break;
        }
      }
      if (!hasRoom) return false;
    }
    return true;
  }

  /**
   * Consumes fluid ingredients for a recipe craft on `machineId`.
   */
  public consumeMachineFluidIngredients(
    machineId: number,
    fluidIngredients: readonly {
      fluid: CapytorioFluidId;
      amount: number;
      minimumTemperature?: number;
      maximumTemperature?: number;
    }[]
  ): void {
    const indices = this.boxIndicesByMachineId.get(machineId);
    if (!indices) return;
    for (let i = 0; i < fluidIngredients.length; i++) {
      const req = fluidIngredients[i];
      for (let bi = 0; bi < indices.length; bi++) {
        const box = this.boxes[indices[bi]];
        if (box.role !== 'input' && box.role !== 'omni' && box.role !== 'passthrough') continue;
        if (box.filterFluidId && box.filterFluidId !== req.fluid) continue;
        const seg = this.segmentById.get(box.segmentId);
        if (seg && seg.fluidId === req.fluid && seg.amount >= req.amount - 1e-5) {
          if (req.minimumTemperature !== undefined && seg.temperature < req.minimumTemperature - 1e-3) {
            continue;
          }
          if (req.maximumTemperature !== undefined && seg.temperature > req.maximumTemperature + 1e-3) {
            continue;
          }
          const pulled = this.pullFluidFromSegment(seg.segmentId, req.fluid, req.amount);
          if (pulled > 1e-6 && this.onFluidConsumedHook) {
            this.onFluidConsumedHook(req.fluid, pulled);
          }
          break;
        }
      }
    }
  }

  /**
   * Emits fluid results for a recipe craft on `machineId` into its scaled output buffer and
   * immediately flushes through any connected unidirectional downstream outlets.
   */
  public emitMachineFluidResults(
    machineId: number,
    fluidResults: readonly { fluid: CapytorioFluidId; amount: number; temperature?: number }[]
  ): void {
    const indices = this.boxIndicesByMachineId.get(machineId);
    if (!indices) return;
    for (let i = 0; i < fluidResults.length; i++) {
      const res = fluidResults[i];
      for (let bi = 0; bi < indices.length; bi++) {
        const box = this.boxes[indices[bi]];
        if (box.role !== 'output' && box.role !== 'omni') continue;
        if (box.filterFluidId && box.filterFluidId !== res.fluid) continue;
        const seg = this.segmentById.get(box.segmentId);
        if (!seg || seg.overExtent) continue;
        if (seg.allowedFluidIds && !seg.allowedFluidIds.includes(res.fluid)) continue;
        if (seg.fluidId && seg.fluidId !== res.fluid && seg.amount > 1e-4) continue;
        const pushedLocal = this.pushFluidToSegment(seg.segmentId, res.fluid, res.amount, res.temperature);
        this.flushUnidirectionalOutletsForBox(box.nodeIdx, 1);
        let totalPushed = pushedLocal;
        const rem = res.amount - pushedLocal;
        if (rem > 1e-5) {
          totalPushed += this.pushFluidToSegment(seg.segmentId, res.fluid, rem, res.temperature);
          this.flushUnidirectionalOutletsForBox(box.nodeIdx, 1);
        }
        if (totalPushed > 1e-6 && this.onFluidProducedHook) {
          this.onFluidProducedHook(res.fluid, totalPushed);
        }
        break;
      }
    }
  }

  private resolveSegmentAllowedFluidIds(
    segmentId: number,
    ignoreMachineId?: number
  ): readonly CapytorioFluidId[] | null {
    const seg = this.segmentById.get(segmentId);
    if (!seg) return null;
    if (ignoreMachineId === undefined) return seg.allowedFluidIds;
    const boxes = this.boxesBySegmentId.get(segmentId);
    if (!boxes) return null;
    let allowed: readonly CapytorioFluidId[] | null = null;
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      if (b.machine.id === ignoreMachineId) continue;
      allowed = intersectAllowedFluidIds(allowed, b.allowedFluidIds);
    }
    return allowed;
  }

  private resolveSegmentFilterFluidId(
    segmentId: number,
    ignoreMachineId?: number
  ): CapytorioFluidId | null {
    const boxes = this.boxesBySegmentId.get(segmentId);
    if (!boxes) return null;
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      if (ignoreMachineId !== undefined && b.machine.id === ignoreMachineId) continue;
      if (b.filterFluidId) return b.filterFluidId;
    }
    return null;
  }

  /**
   * Factorio 2.0/2.1 Fluid-Mixing Prevention:
   * Checks whether placing an entity (or changing its recipe) at `(gx, gz, dir)` would merge
   * two segments holding different fluids or connect an incompatible fluid to a locked filter port.
   */
  public checkFluidMixingForPlacement(
    type: CapytorioMachineType,
    variantItemId: string | undefined,
    gx: number,
    gz: number,
    dir: CapytorioDirection,
    recipeId?: CapytorioRecipeId,
    ignoreMachineId?: number,
    expectedFluidId?: CapytorioFluidId | null,
    flipped: boolean = false,
    turretDir8?: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7
  ): FluidMixingCheckResult {
    const templates = getMachineFluidBoxTemplates(
      type,
      variantItemId,
      gx,
      gz,
      dir,
      recipeId,
      this.surfacePlanetId,
      this.resolveDrillRequiresFluid(gx, gz, variantItemId),
      flipped,
      turretDir8
    );
    if (templates.length === 0) return { ok: true };

    const isPlacingCraftingOutput =
      variantItemId === 'oil_refinery' ||
      variantItemId === 'chemical_plant' ||
      variantItemId === 'foundry' ||
      variantItemId === 'electromagnetic_plant' ||
      variantItemId === 'biochamber' ||
      variantItemId === 'cryogenic_plant' ||
      variantItemId === 'assembling_machine_2' ||
      variantItemId === 'assembling_machine_3' ||
      variantItemId === 'fusion_reactor' ||
      variantItemId === 'fusion_generator';

    for (let ti = 0; ti < templates.length; ti++) {
      const tpl = templates[ti];
      const isTplUnidirectionalOut =
        tpl.role === 'output' && (variantItemId === 'pump' || isPlacingCraftingOutput);
      let detectedFluid: CapytorioFluidId | null = tpl.filterFluidId ?? expectedFluidId ?? null;
      let allowedConstraint: readonly CapytorioFluidId[] | null = tpl.allowedFluidIds ?? null;

      if (detectedFluid && allowedConstraint && !allowedConstraint.includes(detectedFluid)) {
        const nameA = getCapytorioFluidSpec(detectedFluid)?.name ?? detectedFluid;
        return {
          ok: false,
          reason: `Incompatible fluid filter (${nameA})`,
          conflictFluidA: detectedFluid,
        };
      }

      for (let pi = 0; pi < tpl.ports.length; pi++) {
        const p = tpl.ports[pi];
        const nx = p.gx + DIR_DX[p.outDir];
        const nz = p.gz + DIR_DZ[p.outDir];
        const oppDir = oppositeFluidDir(p.outDir);
        const otherIdx = this.portLookup.get(portEdgeKey(nx, nz, oppDir));
        if (otherIdx === undefined) continue;
        const other = this.boxes[otherIdx];
        if (ignoreMachineId !== undefined && other.machine.id === ignoreMachineId) continue;

        const isOtherUnidirectionalOut =
          (other.role === 'output' && other.machine.variantItemId === 'pump') ||
          this.isCraftingOutputBox(other);
        // FFF-442 Unidirectional "smoothie pipe" legality:
        // A pump outlet or crafting machine output connecting to an unfiltered omni pipe/tank
        // never triggers a bidirectional pipeline filter merge lock.
        if (
          (isOtherUnidirectionalOut &&
            tpl.role === 'omni' &&
            !tpl.filterFluidId &&
            !tpl.allowedFluidIds) ||
          (isTplUnidirectionalOut &&
            other.role === 'omni' &&
            !other.filterFluidId &&
            !other.allowedFluidIds &&
            !this.resolveSegmentAllowedFluidIds(other.segmentId, ignoreMachineId) &&
            !this.resolveSegmentFilterFluidId(other.segmentId, ignoreMachineId))
        ) {
          continue;
        }

        const seg = this.segmentById.get(other.segmentId);
        // Inspect neighbor & segment allowedFluidIds BEFORE skipping empty neighbors so empty
        // restricted boxes (e.g. flamethrower_turret or empty pipe chains attached to one)
        // enforce their allowed fluid set in both placement orders.
        const segAllowed = this.resolveSegmentAllowedFluidIds(other.segmentId, ignoreMachineId);
        const neighborAllowed = intersectAllowedFluidIds(other.allowedFluidIds, segAllowed);
        if (neighborAllowed) {
          allowedConstraint = intersectAllowedFluidIds(allowedConstraint, neighborAllowed);
          if (allowedConstraint !== null && allowedConstraint.length === 0) {
            return {
              ok: false,
              reason: 'Cannot connect fluidboxes with incompatible allowed fluids',
            };
          }
          if (detectedFluid && !allowedConstraint!.includes(detectedFluid)) {
            const nameA = getCapytorioFluidSpec(detectedFluid)?.name ?? detectedFluid;
            return {
              ok: false,
              reason: `Neighbor only accepts oil fuels (cannot connect ${nameA})`,
              conflictFluidA: detectedFluid,
            };
          }
        }

        const neighborFluid: CapytorioFluidId | null =
          seg && seg.fluidId && seg.amount > 1e-4
            ? seg.fluidId
            : (other.filterFluidId ??
              this.resolveSegmentFilterFluidId(other.segmentId, ignoreMachineId));
        if (!neighborFluid) continue;

        if (tpl.allowedFluidIds && !tpl.allowedFluidIds.includes(neighborFluid)) {
          const nameB = getCapytorioFluidSpec(neighborFluid)?.name ?? neighborFluid;
          return {
            ok: false,
            reason: `Flamethrower turret requires Crude, Heavy, or Light oil (cannot connect ${nameB})`,
            conflictFluidB: neighborFluid,
          };
        }
        if (allowedConstraint && !allowedConstraint.includes(neighborFluid)) {
          const nameB = getCapytorioFluidSpec(neighborFluid)?.name ?? neighborFluid;
          return {
            ok: false,
            reason: `Neighbor only accepts oil fuels (cannot connect ${nameB})`,
            conflictFluidB: neighborFluid,
          };
        }
        if (detectedFluid && detectedFluid !== neighborFluid) {
          const nameA = getCapytorioFluidSpec(detectedFluid)?.name ?? detectedFluid;
          const nameB = getCapytorioFluidSpec(neighborFluid)?.name ?? neighborFluid;
          return {
            ok: false,
            reason: `Cannot mix ${nameA} and ${nameB}`,
            conflictFluidA: detectedFluid,
            conflictFluidB: neighborFluid,
          };
        }
        detectedFluid = neighborFluid;
      }

      // Also check underground partner for pipe_to_ground
      if (variantItemId === 'pipe_to_ground') {
        const dx = DIR_DX[dir];
        const dz = DIR_DZ[dir];
        const oppDir = oppositeFluidDir(dir);
        for (let step = 1; step <= CAPYTORIO_UNDERGROUND_PIPE_MAX_SPAN; step++) {
          const tx = gx + dx * step;
          const tz = gz + dz * step;
          // Look up a pipe_to_ground at (tx, tz) via its surface port at opposite(oppDir) = dir
          const partnerIdx = this.portLookup.get(portEdgeKey(tx, tz, dir));
          if (partnerIdx === undefined) continue;
          const partner = this.boxes[partnerIdx];
          if (partner.machine.variantItemId !== 'pipe_to_ground') continue;
          if (ignoreMachineId !== undefined && partner.machine.id === ignoreMachineId) continue;
          if (partner.machine.dir !== oppDir) continue;
          const seg = this.segmentById.get(partner.segmentId);
          const partnerSegAllowed = this.resolveSegmentAllowedFluidIds(
            partner.segmentId,
            ignoreMachineId
          );
          const partnerAllowed = intersectAllowedFluidIds(
            partner.allowedFluidIds,
            partnerSegAllowed
          );
          if (partnerAllowed) {
            allowedConstraint = intersectAllowedFluidIds(allowedConstraint, partnerAllowed);
            if (allowedConstraint !== null && allowedConstraint.length === 0) {
              return {
                ok: false,
                reason: 'Cannot connect fluidboxes with incompatible allowed fluids',
              };
            }
            if (detectedFluid && !allowedConstraint!.includes(detectedFluid)) {
              const nameA = getCapytorioFluidSpec(detectedFluid)?.name ?? detectedFluid;
              return {
                ok: false,
                reason: `Neighbor only accepts oil fuels (cannot connect ${nameA})`,
                conflictFluidA: detectedFluid,
              };
            }
          }
          const pFluid: CapytorioFluidId | null =
            seg && seg.fluidId && seg.amount > 1e-4
              ? seg.fluidId
              : (partner.filterFluidId ??
                this.resolveSegmentFilterFluidId(partner.segmentId, ignoreMachineId));
          if (pFluid && allowedConstraint && !allowedConstraint.includes(pFluid)) {
            const nameB = getCapytorioFluidSpec(pFluid)?.name ?? pFluid;
            return {
              ok: false,
              reason: `Neighbor only accepts oil fuels (cannot connect ${nameB})`,
              conflictFluidB: pFluid,
            };
          }
          if (pFluid && detectedFluid && detectedFluid !== pFluid) {
            const nameA = getCapytorioFluidSpec(detectedFluid)?.name ?? detectedFluid;
            const nameB = getCapytorioFluidSpec(pFluid)?.name ?? pFluid;
            return {
              ok: false,
              reason: `Cannot mix ${nameA} and ${nameB}`,
              conflictFluidA: detectedFluid,
              conflictFluidB: pFluid,
            };
          }
          break;
        }
      }
    }

    return { ok: true };
  }

  /**
   * Flushes an entire fluid segment (clears `fluidId = null, amount = 0`).
   * If this segment was held unmerged by an FFF-442 bidirectional mixing warning,
   * immediately rebuilds topology so the cleared seam auto-merges cleanly.
   */
  public flushSegment(segmentId: number): boolean {
    const seg = this.segmentById.get(segmentId);
    if (!seg) return false;
    const hadMixingWarning = seg.hasMixingWarning;
    const prevFluidId = seg.fluidId;
    const prevAmount = seg.amount;
    seg.fluidId = null;
    seg.amount = 0;
    seg.temperature = 15;
    if (hadMixingWarning) {
      // If the player clicked "Flush Conflicting Fluid" on a filtered/empty machine port (e.g. a flipped
      // Oil refinery input), clear the conflicting fluid held in the adjacent unmerged pipe segment so
      // the seam immediately auto-merges on rebuild.
      for (let i = 0; i < this.blockedMixingSeams.length; i++) {
        const seam = this.blockedMixingSeams[i];
        const segAId = this.boxes[seam.boxIdxA]?.segmentId;
        const segBId = this.boxes[seam.boxIdxB]?.segmentId;
        if (segAId !== segmentId && segBId !== segmentId) continue;
        const otherSegId = segAId === segmentId ? segBId : segAId;
        if (otherSegId === undefined || otherSegId === segmentId) continue;
        const otherSeg = this.segmentById.get(otherSegId);
        if (!otherSeg || otherSeg.amount <= 1e-4 || !otherSeg.fluidId) continue;
        const conflictsWithSelfFilter =
          (seg.filterFluidId !== null && otherSeg.fluidId !== seg.filterFluidId) ||
          (seg.allowedFluidIds !== null && !seg.allowedFluidIds.includes(otherSeg.fluidId));
        if (conflictsWithSelfFilter || prevAmount <= 1e-4 || !prevFluidId) {
          otherSeg.fluidId = null;
          otherSeg.amount = 0;
          otherSeg.temperature = 15;
        }
      }
    }
    this.syncFluidBoxesToMachines();
    if (hadMixingWarning && this.lastMachines.length > 0) {
      this.rebuild(this.lastMachines);
    } else {
      this.revision++;
    }
    return true;
  }

  /**
   * Flushes all fluid segments connected to a machine (or a specific boxIndex).
   */
  public flushMachineFluid(machineId: number, boxIndex?: number): boolean {
    const indices = this.boxIndicesByMachineId.get(machineId);
    if (!indices || indices.length === 0) return false;
    let flushed = false;
    for (let i = 0; i < indices.length; i++) {
      if (boxIndex !== undefined && i !== boxIndex) continue;
      const curIndices = this.boxIndicesByMachineId.get(machineId);
      if (!curIndices || i >= curIndices.length) break;
      const segId = this.boxes[curIndices[i]].segmentId;
      if (this.flushSegment(segId)) flushed = true;
    }
    return flushed;
  }

  /**
   * Returns a UI snapshot of all fluidboxes attached to `machineId`.
   */
  public getMachineFluidSnapshots(machineId: number): CapytorioFluidBoxUiSnapshot[] {
    const indices = this.boxIndicesByMachineId.get(machineId);
    if (!indices || indices.length === 0) return [];
    const out: CapytorioFluidBoxUiSnapshot[] = [];
    for (let i = 0; i < indices.length; i++) {
      const box = this.boxes[indices[i]];
      const seg = this.segmentById.get(box.segmentId);
      const fluidId = seg && seg.amount > 1e-4 ? seg.fluidId : null;
      const spec = fluidId ? CAPYTORIO_FLUID_SPECS[fluidId] : null;
      const effectiveFilter = box.filterFluidId ?? seg?.filterFluidId ?? null;
      const filterSpec = effectiveFilter ? CAPYTORIO_FLUID_SPECS[effectiveFilter] : null;
      const conflictId = seg?.mixingConflictFluidId ?? null;
      const conflictSpec = conflictId ? CAPYTORIO_FLUID_SPECS[conflictId] : null;
      const ratio = seg && seg.capacity > 0 ? Math.max(0, Math.min(1, seg.amount / seg.capacity)) : 0;
      out.push({
        boxIndex: box.boxIndex,
        role: box.role,
        segmentId: box.segmentId,
        fluidId,
        fluidName: spec?.name ?? (filterSpec ? `Empty (${filterSpec.name})` : 'Empty'),
        fluidColor: spec?.cssColor ?? (filterSpec ? filterSpec.cssColor : '#64748b'),
        amount: +(box.volume * ratio).toFixed(1),
        capacity: box.volume,
        segmentAmount: +(seg?.amount ?? 0).toFixed(1),
        segmentCapacity: seg?.capacity ?? box.volume,
        temperature: Math.round(seg?.temperature ?? (spec?.defaultTemperature ?? 15)),
        filterFluidId: effectiveFilter,
        filterFluidName: filterSpec?.name ?? null,
        overExtent: Boolean(seg?.overExtent),
        hasMixingWarning: Boolean(seg?.hasMixingWarning),
        mixingConflictFluidId: conflictId,
        mixingConflictFluidName: conflictSpec?.name ?? null,
      });
    }
    return out;
  }

  /**
   * Zero-allocation iterator over all non-empty fluidboxes attached to `machineId`,
   * invoking `cb(fluidId, boxAmount)` for each box with > 0 fluid (used by Crafting Machine Read contents).
   */
  public forEachMachineFluidBox(
    machineId: number,
    cb: (fluidId: string, amount: number) => void
  ): void {
    const indices = this.boxIndicesByMachineId.get(machineId);
    if (!indices || indices.length === 0) return;
    for (let i = 0; i < indices.length; i++) {
      const box = this.boxes[indices[i]];
      const seg = this.segmentById.get(box.segmentId);
      if (!seg || !seg.fluidId || seg.amount <= 1e-4 || seg.capacity <= 0) continue;
      const ratio = Math.max(0, Math.min(1, seg.amount / seg.capacity));
      const boxAmt = box.volume * ratio;
      if (boxAmt > 1e-4) {
        cb(seg.fluidId, boxAmt);
      }
    }
  }

  /**
   * Returns the paired underground link for a placed `pipe_to_ground` machine in O(1), or `null` if unpaired.
   */
  public getUndergroundLinkForMachine(machineId: number): UndergroundPipeLink | null {
    return this.undergroundLinkByMachineId.get(machineId) ?? null;
  }

  /**
   * Returns structured partner details for a placed `pipe_to_ground` machine, or `null` if unpaired.
   */
  public getUndergroundPipePartner(machineId: number): UndergroundPipePartnerInfo | null {
    const link = this.undergroundLinkByMachineId.get(machineId);
    if (!link) return null;
    const isA = link.machineIdA === machineId;
    const segId = this.getPrimarySegmentIdForMachine(machineId);
    const seg = segId ? this.segmentById.get(segId) : undefined;
    return {
      partnerMachineId: isA ? link.machineIdB : link.machineIdA,
      partnerGx: isA ? link.bx : link.ax,
      partnerGz: isA ? link.bz : link.az,
      spanTiles: Math.abs(link.bx - link.ax) + Math.abs(link.bz - link.az),
      dir: isA ? link.dirA : oppositeFluidDir(link.dirA),
      fluidId: seg && seg.amount > 1e-4 ? seg.fluidId : null,
      segmentId: segId,
    };
  }

  /**
   * Returns all fluidbox nodes belonging to `segmentId` (zero-allocation read-only view).
   */
  public getSegmentBoxes(segmentId: number): readonly FluidSegmentBoxNodeView[] {
    if (segmentId <= 0) return this.emptySegmentBoxes;
    return this.boxesBySegmentId.get(segmentId) ?? this.emptySegmentBoxes;
  }

  /**
   * Finds any matching partner `pipe_to_ground` within 10 tiles when hovering/placing a `pipe_to_ground`.
   * Pass an optional scratch `out` object to avoid heap allocations in hot render loops.
   */
  public findUndergroundPipePartnerPreview(
    gx: number,
    gz: number,
    dir: CapytorioDirection,
    out?: UndergroundPipePartnerPreview
  ): UndergroundPipePartnerPreview | null {
    const dx = DIR_DX[dir];
    const dz = DIR_DZ[dir];
    const oppDir = oppositeFluidDir(dir);
    for (let step = 1; step <= CAPYTORIO_UNDERGROUND_PIPE_MAX_SPAN; step++) {
      const tx = gx + dx * step;
      const tz = gz + dz * step;
      const partnerIdx = this.portLookup.get(portEdgeKey(tx, tz, dir));
      if (partnerIdx !== undefined) {
        const partner = this.boxes[partnerIdx];
        if (partner.machine.variantItemId === 'pipe_to_ground' && partner.machine.dir === oppDir) {
          const seg = this.segmentById.get(partner.segmentId);
          const fluidId = seg && seg.amount > 1e-4 ? seg.fluidId : null;
          if (out) {
            out.bx = tx;
            out.bz = tz;
            out.fluidId = fluidId;
            out.partnerMachineId = partner.machine.id;
            out.segmentId = partner.segmentId;
            out.spanTiles = step;
            return out;
          }
          return {
            bx: tx,
            bz: tz,
            fluidId,
            partnerMachineId: partner.machine.id,
            segmentId: partner.segmentId,
            spanTiles: step,
          };
        }
      }
      // Same-direction underground pipe interrupts the tunnel span (surface port faces oppDir)
      const blockerIdx = this.portLookup.get(portEdgeKey(tx, tz, oppDir));
      if (blockerIdx !== undefined) {
        const blocker = this.boxes[blockerIdx];
        if (blocker.machine.variantItemId === 'pipe_to_ground' && blocker.machine.dir === dir) {
          return null;
        }
      }
    }
    return null;
  }

  /**
   * Resolves the optimal exit facing direction for a `pipe_to_ground` hovered at `(gx, gz)`:
   * keeps `preferredDir` when it already aligns with an unpaired entry pipe; otherwise scans
   * all 4 cardinal directions for the nearest unpaired `pipe_to_ground` within 10 tiles facing
   * `(gx, gz)` and returns the opposite direction so the exit rotates automatically to pair.
   */
  public resolveUndergroundPipeAutoDir(
    gx: number,
    gz: number,
    preferredDir: CapytorioDirection
  ): CapytorioDirection | null {
    const prefMatch = this.findUndergroundPipePartnerPreview(
      gx,
      gz,
      preferredDir,
      _previewFocusScratch
    );
    if (prefMatch && !this.undergroundLinkByMachineId.has(prefMatch.partnerMachineId)) {
      return preferredDir;
    }

    let bestDir: CapytorioDirection | null = null;
    let bestSpan = CAPYTORIO_UNDERGROUND_PIPE_MAX_SPAN + 1;
    for (let d = 0; d < 4; d++) {
      const candDir = d as CapytorioDirection;
      if (candDir === preferredDir) continue;
      const match = this.findUndergroundPipePartnerPreview(
        gx,
        gz,
        candDir,
        _previewFocusScratch
      );
      if (
        match &&
        !this.undergroundLinkByMachineId.has(match.partnerMachineId) &&
        match.spanTiles < bestSpan
      ) {
        bestSpan = match.spanTiles;
        bestDir = candDir;
      }
    }
    return bestDir;
  }

  /**
   * Steps all fluid producers, boilers, directional pumps, and computes available steam power
   * for Steam engines / Steam turbines BEFORE `CapytorioElectricNetwork.step()`.
   * Zero per-frame heap allocations.
   */
  public step(
    dt: number,
    machines: readonly FluidMachineRef[],
    isWaterTile?: (gx: number, gz: number) => boolean,
    sampleAndDepleteOil?: (gx: number, gz: number, baseExtractedOil: number) => number,
    drawHeatForExchanger?: (machineId: number, requestedMj: number) => number,
    sampleShorelineFluid?: (
      gx: number,
      gz: number,
      dir: CapytorioDirection
    ) => { fluidId: CapytorioFluidId; temperatureC: number } | null,
    samplePumpjackFluid?: (gx: number, gz: number) => CapytorioFluidId | null
  ): void {
    if (this.dirty) {
      this.rebuild(machines);
    }
    const safeDt = Math.max(0, Math.min(0.5, dt));
    if (safeDt <= 0) return;

    // 1. Offshore pumps produce 1200/s planetary shoreline liquid (Water 15 C, Lava 1500 C, Heavy oil 25 C, Ammoniacal solution -50 C)
    for (let i = 0; i < this.offshorePumps.length; i++) {
      const op = this.offshorePumps[i];
      const m = op.machine;
      if (isWaterTile && !isValidOffshorePumpShoreline(m.gx, m.gz, m.dir, isWaterTile)) {
        continue;
      }
      const segId = this.boxes[op.boxIdx].segmentId;
      const sampled = sampleShorelineFluid ? sampleShorelineFluid(m.gx, m.gz, m.dir) : null;
      const fluidId: CapytorioFluidId = sampled ? sampled.fluidId : 'water';
      const tempC = sampled ? sampled.temperatureC : 15;
      const pushed = this.pushFluidToSegment(
        segId,
        fluidId,
        getCapytorioPumpSpeedPerSec('offshore_pump', m.quality) * safeDt,
        tempC
      );
      if (pushed > 1e-6 && this.onFluidProducedHook) {
        this.onFluidProducedHook(fluidId, pushed);
      }
    }

    // 2. Pumpjacks extract Crude oil, Sulfuric acid geysers, Lithium brine, or Fluorine vents when electrically powered
    for (let i = 0; i < this.pumpjacks.length; i++) {
      const pj = this.pumpjacks[i];
      const m = pj.machine;
      if (m.circuitEnabled === false) continue;
      const sat = m.powerSatisfaction01 ?? 0;
      if (sat <= 0.001) continue;
      const segId = this.boxes[pj.boxIdx].segmentId;
      const outSeg = this.segmentById.get(segId);
      if (!outSeg || outSeg.overExtent || outSeg.amount >= outSeg.capacity - 1e-4) continue;
      const baseRate = CAPYTORIO_PUMPJACK_OIL_RATE_PER_SEC * sat * safeDt;
      const yieldMult = sampleAndDepleteOil ? sampleAndDepleteOil(m.gx, m.gz, baseRate) : (m.tierMult ?? 1.0);
      const produced = Math.min(Math.max(0, outSeg.capacity - outSeg.amount), baseRate * yieldMult);
      if (produced > 1e-6) {
        const geyserFluid: CapytorioFluidId = samplePumpjackFluid?.(m.gx, m.gz) ?? 'crude_oil';
        const defaultTemp = CAPYTORIO_FLUID_SPECS[geyserFluid]?.defaultTemperature ?? 25;
        const pushed = this.pushFluidToSegment(segId, geyserFluid, produced, defaultTemp);
        if (pushed > 1e-6 && this.onFluidProducedHook) {
          this.onFluidProducedHook(geyserFluid, pushed);
        }
      }
    }

    // 3. Directional Pumps actively transfer up to catalog pumping_speed * quality * satisfaction01 from upstream to downstream,
    //    acting as a 100% leak-free unidirectional check valve when unpowered or circuit-disabled,
    //    and enforcing optional `pumpFilterFluidId` without locking downstream unfiltered pipes.
    for (let i = 0; i < this.pumps.length; i++) {
      const p = this.pumps[i];
      if (p.machine.circuitEnabled === false) continue;
      const sat = p.machine.powerSatisfaction01 ?? 0;
      if (sat <= 0.001) continue;
      const inSeg = this.segmentById.get(this.boxes[p.inBoxIdx].segmentId);
      const outSeg = this.segmentById.get(this.boxes[p.outBoxIdx].segmentId);
      if (!inSeg || !outSeg || inSeg.segmentId === outSeg.segmentId) continue;
      if (!inSeg.fluidId || inSeg.amount <= 1e-5) continue;
      if (p.machine.pumpFilterFluidId && inSeg.fluidId !== p.machine.pumpFilterFluidId) continue;
      if (outSeg.overExtent) continue;
      if (outSeg.filterFluidId && outSeg.filterFluidId !== inSeg.fluidId) continue;
      if (outSeg.allowedFluidIds && !outSeg.allowedFluidIds.includes(inSeg.fluidId)) continue;
      if (outSeg.fluidId && outSeg.fluidId !== inSeg.fluidId && outSeg.amount > 1e-4) continue;

      const qualityRate = getCapytorioPumpSpeedPerSec('pump', p.machine.quality);
      const tierScale = p.machine.quality ? 1 : Math.max(1, p.machine.tierMult ?? 1);
      const maxMove = qualityRate * tierScale * sat * safeDt;
      const freeOut = Math.max(0, outSeg.capacity - outSeg.amount);
      const moved = Math.min(maxMove, inSeg.amount, freeOut);
      if (moved > 1e-6) {
        const fluidId = inSeg.fluidId;
        const temp = inSeg.temperature;
        this.pullFluidFromSegment(inSeg.segmentId, fluidId, moved);
        this.pushFluidToSegment(outSeg.segmentId, fluidId, moved, temp);
      }
    }

    // 3b. Flush scaled crafting-machine unidirectional output buffers into connected downstream segments
    //     at buffer-volume-derived max flow (zero 100/tick ceiling).
    const dtTickScale = Math.max(1, safeDt * 60);
    for (let i = 0; i < this.unidirectionalOutlets.length; i++) {
      this.flushUnidirectionalOutletsForBox(this.unidirectionalOutlets[i].outBoxIdx, dtTickScale);
    }

    // 4. Boilers (60/s 165 C Steam) & Heat Exchangers (103/s 500 C Steam from >= 500 C Heat pipes)
    const steamSpec = CAPYTORIO_FLUID_SPECS.steam;
    const defaultSteamTempC = steamSpec.defaultTemperature;
    const steamCpKj = getCapytorioFluidHeatCapacityKj('steam');
    for (let i = 0; i < this.boilers.length; i++) {
      const b = this.boilers[i];
      b.machine.lastBoilerLoad01 = 0;
      const wSeg = this.segmentById.get(this.boxes[b.waterBoxIdx].segmentId);
      const sSeg = this.segmentById.get(this.boxes[b.steamBoxIdx].segmentId);
      if (!wSeg || !sSeg || wSeg.fluidId !== 'water' || wSeg.amount <= 1e-5) continue;
      if (sSeg.overExtent) continue;
      if (sSeg.allowedFluidIds && !sSeg.allowedFluidIds.includes('steam')) continue;
      if (sSeg.fluidId && sSeg.fluidId !== 'steam' && sSeg.amount > 1e-4) continue;

      const boilerQualityMult = getCapytorioQualityStatMultiplierFast(b.machine.quality);
      const safeWaterTempC = Number.isFinite(wSeg.temperature) ? wSeg.temperature : defaultSteamTempC;

      if (b.isHeatExchanger) {
        // Factorio 2.1.26 Heat Exchanger: 10 MW * quality, waterInTemp -> 500 C steam using catalog heat_capacity
        const targetSteamTempC = 500;
        const waterInTempC = Math.max(defaultSteamTempC, Math.min(targetSteamTempC - 1, safeWaterTempC));
        const energyPerUnitSteamMj = ((targetSteamTempC - waterInTempC) * steamCpKj) / 1000;
        const thermalPowerMw = 10.0 * boilerQualityMult;
        const maxBoil = energyPerUnitSteamMj > 1e-9 ? (thermalPowerMw / energyPerUnitSteamMj) * safeDt : 0;
        const freeSteam = Math.max(0, sSeg.capacity - sSeg.amount);
        const maxSteamFromWater = wSeg.amount * CAPYTORIO_WATER_TO_STEAM_RATIO;
        const targetBoil = Math.min(maxBoil, maxSteamFromWater, freeSteam);
        if (targetBoil > 1e-6) {
          const fracOfMax = maxBoil > 0 ? targetBoil / maxBoil : 0;
          const reqMj = thermalPowerMw * safeDt * fracOfMax;
          const thermalRatio = drawHeatForExchanger ? drawHeatForExchanger(b.machine.id, reqMj) : 0;
          const boiled = targetBoil * thermalRatio;
          if (boiled > 1e-6) {
            const waterPulled = this.pullFluidFromSegment(
              wSeg.segmentId,
              'water',
              boiled / CAPYTORIO_WATER_TO_STEAM_RATIO
            );
            const steamPushed = this.pushFluidToSegment(sSeg.segmentId, 'steam', boiled, targetSteamTempC);
            if (waterPulled > 1e-6 && this.onFluidConsumedHook) {
              this.onFluidConsumedHook('water', waterPulled);
            }
            if (steamPushed > 1e-6 && this.onFluidProducedHook) {
              this.onFluidProducedHook('steam', steamPushed);
            }
            b.machine.lastBoilerLoad01 = maxBoil > 0 ? Math.min(1, boiled / maxBoil) : 1;
          }
        }
        continue;
      }

      if (b.machine.fuelTimer <= 0) continue;
      // Factorio 2.1.26 Boiler: 1.8 MW * quality, waterInTemp -> 165 C steam using catalog heat_capacity
      const targetSteamTempC = 165;
      const waterInTempC = Math.max(defaultSteamTempC, Math.min(targetSteamTempC - 1, safeWaterTempC));
      const energyPerUnitSteamMj = ((targetSteamTempC - waterInTempC) * steamCpKj) / 1000;
      const boilerPowerMw = 1.8 * boilerQualityMult;
      const maxBoil = energyPerUnitSteamMj > 1e-9 ? (boilerPowerMw / energyPerUnitSteamMj) * safeDt : 0;
      const freeSteam = Math.max(0, sSeg.capacity - sSeg.amount);
      const maxSteamFromWater = wSeg.amount * CAPYTORIO_WATER_TO_STEAM_RATIO;
      const boiled = Math.min(maxBoil, maxSteamFromWater, freeSteam);
      if (boiled > 1e-6) {
        const waterPulled = this.pullFluidFromSegment(
          wSeg.segmentId,
          'water',
          boiled / CAPYTORIO_WATER_TO_STEAM_RATIO
        );
        const steamPushed = this.pushFluidToSegment(sSeg.segmentId, 'steam', boiled, targetSteamTempC);
        if (waterPulled > 1e-6 && this.onFluidConsumedHook) {
          this.onFluidConsumedHook('water', waterPulled);
        }
        if (steamPushed > 1e-6 && this.onFluidProducedHook) {
          this.onFluidProducedHook('steam', steamPushed);
        }
        b.machine.lastBoilerLoad01 = maxBoil > 0 ? Math.min(1, boiled / maxBoil) : 1;
      }
    }

    // 5. Evaluate available steam power on every connected Steam engine / Steam turbine
    for (let i = 0; i < this.steamGens.length; i++) {
      const sg = this.steamGens[i];
      if (!sg.hasExternalConnection) {
        sg.availableSteamThisTick = 0;
        sg.lastPotentialMw = 0;
        continue;
      }
      const sgQualityMult = getCapytorioQualityStatMultiplierFast(sg.machine.quality);
      const sSeg = this.segmentById.get(this.boxes[sg.steamBoxIdx].segmentId);
      const maxNeed = sg.maxSteamPerSec * sgQualityMult * safeDt;
      if (!sSeg || sSeg.fluidId !== 'steam' || sSeg.amount <= 1e-5 || maxNeed <= 0) {
        sg.availableSteamThisTick = 0;
        sg.lastPotentialMw = 0;
        sg.machine.steamSupplyMw = 0;
      } else {
        const avail = Math.min(maxNeed, sSeg.amount);
        const ratio = avail / maxNeed;
        // Authentic Factorio 2.1.26 enthalpy scaling (zero artificial floor: 15 C steam = 0 MW):
        // Steam engine maxTempC = 165 -> /150 (0.9 MW * quality at 165 C);
        // Steam turbine maxTempC = 500 -> /485 (1.80 MW * quality at 165 C, 5.82 MW * quality at 500 C).
        const safeSteamTempC = Number.isFinite(sSeg.temperature) ? sSeg.temperature : defaultSteamTempC;
        const tempDenom = Math.max(1, sg.maxTempC - defaultSteamTempC);
        const deltaT = Math.max(0, Math.min(sg.maxTempC, safeSteamTempC) - defaultSteamTempC);
        const tempScale = deltaT / tempDenom;
        sg.availableSteamThisTick = tempScale > 1e-6 ? avail : 0;
        sg.lastPotentialMw = sg.maxPowerMw * sgQualityMult * ratio * tempScale;
        sg.machine.steamSupplyMw = sg.lastPotentialMw;
      }
    }

    // Keep underground link fluid colors synced (zero allocations)
    for (let i = 0; i < this.undergroundLinks.length; i++) {
      const link = this.undergroundLinks[i];
      const segId = this.getPrimarySegmentIdForMachine(link.machineIdA);
      const seg = segId ? this.segmentById.get(segId) : undefined;
      link.fluidId = seg && seg.amount > 1e-4 ? seg.fluidId : null;
    }
  }

  /**
   * Called right AFTER `CapytorioElectricNetwork.step()` to throttle Steam engine / Steam turbine
   * steam consumption proportionally to actual electric network load (0..1).
   */
  public consumeSteamForElectricLoad(getGeneratorLoad01: (machineId: number) => number): void {
    for (let i = 0; i < this.steamGens.length; i++) {
      const sg = this.steamGens[i];
      if (!sg.hasExternalConnection || sg.availableSteamThisTick <= 1e-6) continue;
      const load01 = Math.max(0, Math.min(1, getGeneratorLoad01(sg.machine.id)));
      if (load01 <= 1e-5) continue;
      const sSegId = this.boxes[sg.steamBoxIdx].segmentId;
      const pulled = this.pullFluidFromSegment(sSegId, 'steam', sg.availableSteamThisTick * load01);
      if (pulled > 1e-6 && this.onFluidConsumedHook) {
        this.onFluidConsumedHook('steam', pulled);
      }
    }
  }
}
