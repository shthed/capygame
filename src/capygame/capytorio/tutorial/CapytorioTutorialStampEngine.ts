// Declarative Parametric Blueprint Stamp Engine for Capytorio Autopilot Tutorials
// Enables composable factory stages (Starter, Coal Power, Oil, Science, Nuclear, Space Platforms,
// Lava World/Zappy World/Swamp World/Penguin World) to declare reusable multi-tile stamps with typed I/O ports and
// open expansion runways instead of duplicating hand-coded coordinate arithmetic per tutorial.
// Zero Three.js dependencies — 100% unit-testable via node:test.

import {
  CAPYTORIO_LANDING_PAD_GX,
  CAPYTORIO_LANDING_PAD_GZ,
  CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE,
  type CapytorioDirection,
  type CapytorioItemId,
  type CapytorioMachineType,
  type CapytorioRecipeId,
} from '../core/CapytorioData';
import { canCapytorioToolFlip, isCapytorioInserterToolId } from '../core/CapytorioLogisticsMath';
import { sampleCapytorioBaseResource } from '../mapgen/CapytorioTerrainGen';
import type { CapytorioFactoryEngine } from '../sim/CapytorioFactoryEngine';
import {
  canPlaceDryRect,
  computeMachineSizeForDir,
  countOreTilesInRect,
  createHubSymmetry,
  manhattan,
  reserveRect,
  transformHubDir,
  transformHubPoint,
  type GridCoord,
  type HubSymmetryTransform,
  type PlannedMachineBuild,
  type WorldRect,
} from './CapytorioTutorialSpatialCore';

export type { WorldRect };

export interface StampClearanceZone {
  id: string;
  bounds: WorldRect;
  expansionRunway?: WorldRect | null;
  preferredBufferTiles?: number;
}

export type TutorialStampPortKind = 'belt' | 'pipe' | 'heat' | 'power';
export type TutorialStampPortFlow = 'input' | 'output' | 'bidirectional';

export interface TutorialStampPort {
  id: string;
  kind: TutorialStampPortKind;
  flow: TutorialStampPortFlow;
  /** Canonical local tile `(lx, lz)` inside or on the border of `[0..width-1, 0..height-1]` */
  lx: number;
  lz: number;
  /** Canonical facing direction (direction of flow or outward connection) */
  dir: CapytorioDirection;
  /** Optional item/fluid tag (e.g., 'iron_ore', 'water', 'steam') */
  resourceTag?: CapytorioItemId;
}

export interface TutorialStampMachineEntry {
  machineType: CapytorioMachineType;
  toolId?: CapytorioItemId;
  lx: number;
  lz: number;
  dir: CapytorioDirection;
  label: string;
  recipeId?: CapytorioRecipeId;
  chestSlotLimit?: number;
  flipped?: boolean;
  splitterConfig?: PlannedMachineBuild['splitterConfig'];
  thought?: string;
}

export interface TutorialStampRunwaySpec {
  /** Local top-left of the reserved expansion corridor relative to the canonical stamp box */
  lx: number;
  lz: number;
  width: number;
  height: number;
  /** If true, candidate placement fails when any tile of the runway is blocked */
  required?: boolean;
}

export interface TutorialStampSpec {
  id: string;
  name: string;
  width: number;
  height: number;
  /** Allow horizontal mirror symmetries (8 orientations instead of 4 rotations) */
  allowMirror?: boolean;
  entries: readonly TutorialStampMachineEntry[];
  ports: readonly TutorialStampPort[];
  /** Optional open runway rectangle scored or required for future in-place expansion */
  expansionRunway?: TutorialStampRunwaySpec;
}

export interface ResolvedStampPort {
  id: string;
  kind: TutorialStampPortKind;
  flow: TutorialStampPortFlow;
  gx: number;
  gz: number;
  dir: CapytorioDirection;
  resourceTag?: CapytorioItemId;
}

export interface InstantiatedTutorialStamp {
  stampId: string;
  transform: HubSymmetryTransform;
  bounds: WorldRect;
  runwayBounds: WorldRect | null;
  machines: PlannedMachineBuild[];
  ports: ResolvedStampPort[];
}

export interface StampAnchorTarget {
  /** Optional port ID on the stamp; if omitted, measures from the stamp center */
  portId?: string;
  target: GridCoord;
  weight: number;
}

export interface StampSearchOptions {
  /** Allowed rotations (defaults to `[0, 1, 2, 3]`) */
  rotations?: readonly CapytorioDirection[];
  /** Step stride when scanning the search grid (defaults to 2 tiles for speed) */
  stride?: number;
  /** Penalty added per ore tile covered by the stamp footprint (defaults to 18) */
  oreOverlapPenalty?: number;
  /** Penalty added per blocked tile in an optional expansion runway (defaults to 4) */
  runwayBlockedPenalty?: number;
  /** Weighted proximity targets (e.g., iron patch, water shoreline, main power hub) */
  anchors?: readonly StampAnchorTarget[];
  /** Maximum number of top diverse candidates to return (defaults to 6) */
  maxResults?: number;
  /** Minimum Manhattan separation between returned diverse candidates (defaults to 6) */
  minDiversityDist?: number;
  /** Require strict Landing Pad apron exclusion (`±2`) instead of 3x3 center (`±1`) */
  strictApron?: boolean;
  /** Existing factory zones used for inter-module clearance spacing and runway protection */
  existingZones?: readonly StampClearanceZone[];
  /** Hard minimum Chebyshev tile gap to any non-ignored zone in `existingZones` (defaults to 0) */
  minZoneClearance?: number;
  /** Optional zone IDs exempt from clearance checks (e.g., parent district being extended) */
  ignoreZoneIds?: ReadonlySet<string>;
  /** Soft penalty weight applied per missing tile below a zone's preferredBufferTiles (defaults to 3.5) */
  zoneClearancePenaltyWeight?: number;
  /** Additional hard-reserved runway tiles that footprints must never overlap */
  hardRunwayReserved?: ReadonlySet<string>;
  /** Optional world-space exclusion rectangles (e.g. behind-module outward expansion strips) rejected before candidate ranking */
  excludeRects?: readonly WorldRect[];
}

export interface StampPlacementCandidate {
  instance: InstantiatedTutorialStamp;
  score: number;
  oreTileCount: number;
  runwayClearFraction: number;
  /** Minimum Chebyshev gap in tiles to any foreign zone (Infinity when no foreign zones exist) */
  minZoneGap: number;
}

function transformLocalRectToWorld(
  t: HubSymmetryTransform,
  lx: number,
  lz: number,
  w: number,
  h: number
): WorldRect {
  const a = transformHubPoint(t, lx, lz);
  const b = transformHubPoint(t, lx + w - 1, lz + h - 1);
  const minGx = Math.min(a.gx, b.gx);
  const minGz = Math.min(a.gz, b.gz);
  return {
    gx: minGx,
    gz: minGz,
    width: Math.max(a.gx, b.gx) - minGx + 1,
    height: Math.max(a.gz, b.gz) - minGz + 1,
  };
}

/**
 * Instantiates a declarative `TutorialStampSpec` at a given world origin, rotation, and optional mirror state.
 * Pure, deterministic, zero-Three.js transformation preserving exact multi-tile footprints and facing directions.
 */
export function instantiateTutorialStamp(
  stamp: TutorialStampSpec,
  originGx: number,
  originGz: number,
  rot: CapytorioDirection,
  mirrorX: boolean = false
): InstantiatedTutorialStamp {
  const effectiveMirror = Boolean(mirrorX && stamp.allowMirror);
  const transform = createHubSymmetry(
    originGx,
    originGz,
    stamp.width,
    stamp.height,
    rot,
    effectiveMirror
  );

  const bounds: WorldRect = {
    gx: originGx,
    gz: originGz,
    width: transform.boxW,
    height: transform.boxH,
  };

  const runwayBounds = stamp.expansionRunway
    ? transformLocalRectToWorld(
        transform,
        stamp.expansionRunway.lx,
        stamp.expansionRunway.lz,
        stamp.expansionRunway.width,
        stamp.expansionRunway.height
      )
    : null;

  const machines: PlannedMachineBuild[] = [];
  for (let i = 0; i < stamp.entries.length; i++) {
    const entry = stamp.entries[i];
    const resolvedToolId = entry.toolId ?? CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[entry.machineType];
    const { w, h } = computeMachineSizeForDir(entry.machineType, entry.dir, resolvedToolId);
    const rect = transformLocalRectToWorld(transform, entry.lx, entry.lz, w, h);
    const build: PlannedMachineBuild = {
      kind: 'place_machine',
      label: entry.label,
      machineType: entry.machineType,
      toolId: resolvedToolId,
      gx: rect.gx,
      gz: rect.gz,
      dir: transformHubDir(entry.dir, transform.rot, transform.mirrorX),
    };
    if (entry.recipeId) build.recipeId = entry.recipeId;
    if (entry.chestSlotLimit !== undefined) build.chestSlotLimit = entry.chestSlotLimit;
    if (canCapytorioToolFlip(resolvedToolId)) {
      if (entry.flipped !== undefined) {
        build.flipped = effectiveMirror ? !entry.flipped : entry.flipped;
      } else if (effectiveMirror && !isCapytorioInserterToolId(resolvedToolId)) {
        build.flipped = true;
      }
    }
    if (entry.splitterConfig) {
      const flipSide = (s?: 'left' | 'none' | 'right') =>
        !effectiveMirror ? s : s === 'left' ? 'right' : s === 'right' ? 'left' : s;
      build.splitterConfig = {
        inputPriority: flipSide(entry.splitterConfig.inputPriority),
        outputPriority: flipSide(entry.splitterConfig.outputPriority),
        filterItem: entry.splitterConfig.filterItem,
      };
    }
    if (entry.thought) build.thought = entry.thought;
    machines.push(build);
  }

  const ports: ResolvedStampPort[] = [];
  for (let i = 0; i < stamp.ports.length; i++) {
    const p = stamp.ports[i];
    const worldPt = transformHubPoint(transform, p.lx, p.lz);
    ports.push({
      id: p.id,
      kind: p.kind,
      flow: p.flow,
      gx: worldPt.gx,
      gz: worldPt.gz,
      dir: transformHubDir(p.dir, transform.rot, transform.mirrorX),
      resourceTag: p.resourceTag,
    });
  }

  return {
    stampId: stamp.id,
    transform,
    bounds,
    runwayBounds,
    machines,
    ports,
  };
}

/**
 * Reserves every tile occupied by an instantiated stamp (and optionally its expansion runway).
 */
export function reserveInstantiatedStamp(
  reserved: Set<string>,
  instance: InstantiatedTutorialStamp,
  includeRunway: boolean = false
): void {
  reserveRect(
    reserved,
    instance.bounds.gx,
    instance.bounds.gz,
    instance.bounds.width,
    instance.bounds.height
  );
  if (includeRunway && instance.runwayBounds) {
    reserveRect(
      reserved,
      instance.runwayBounds.gx,
      instance.runwayBounds.gz,
      instance.runwayBounds.width,
      instance.runwayBounds.height
    );
  }
}

function computeBoxChebyshevGap(a: WorldRect, b: WorldRect): number {
  const gapX = Math.max(b.gx - (a.gx + a.width), a.gx - (b.gx + b.width));
  const gapZ = Math.max(b.gz - (a.gz + a.height), a.gz - (b.gz + b.height));
  if (gapX < 0 && gapZ < 0) return -1;
  return Math.max(gapX, gapZ);
}

/**
 * Validates and scores a single candidate placement of a `TutorialStampSpec` on a live engine map.
 * Returns `null` if the footprint (or a required expansion runway) collides with water, cliffs,
 * existing machines, reserved tiles, foreign expansion runways, or the Landing Pad, or violates
 * `options.minZoneClearance`.
 */
export function evaluateStampPlacement(
  engine: CapytorioFactoryEngine,
  stamp: TutorialStampSpec,
  originGx: number,
  originGz: number,
  rot: CapytorioDirection,
  mirrorX: boolean,
  reserved: ReadonlySet<string>,
  options: StampSearchOptions = {}
): StampPlacementCandidate | null {
  const effectiveMirror = Boolean(mirrorX && stamp.allowMirror);
  const oddRot = rot === 1 || rot === 3;
  const boxW = oddRot ? stamp.height : stamp.width;
  const boxH = oddRot ? stamp.width : stamp.height;
  const candBounds: WorldRect = { gx: originGx, gz: originGz, width: boxW, height: boxH };

  // Fast O(zones) inter-module clearance & foreign expansion runway overlap check BEFORE terrain sampling
  let minZoneGap = Infinity;
  let zoneBufferPenalty = 0;
  const existingZones = options.existingZones;
  if (existingZones && existingZones.length > 0) {
    const minReq = options.minZoneClearance ?? 0;
    const ignoreIds = options.ignoreZoneIds;
    const penWeight = options.zoneClearancePenaltyWeight ?? 3.5;
    for (let i = 0; i < existingZones.length; i++) {
      const z = existingZones[i];
      if (ignoreIds && ignoreIds.has(z.id)) continue;
      // Never overlap an existing zone's reserved expansion runway
      if (z.expansionRunway && computeBoxChebyshevGap(candBounds, z.expansionRunway) < 0) {
        return null;
      }
      const gap = computeBoxChebyshevGap(candBounds, z.bounds);
      const zoneMinReq =
        z.preferredBufferTiles !== undefined ? Math.min(minReq, z.preferredBufferTiles) : minReq;
      if (gap < zoneMinReq) {
        return null;
      }
      if (gap < minZoneGap) minZoneGap = gap;
      const pref = z.preferredBufferTiles ?? 0;
      if (pref > 0 && gap < pref) {
        zoneBufferPenalty += (pref - gap) * penWeight;
      }
    }
  }

  const strictApron = Boolean(options.strictApron);
  if (!canPlaceDryRect(engine, originGx, originGz, boxW, boxH, reserved, strictApron)) {
    return null;
  }
  const hardRunways = options.hardRunwayReserved;
  if (hardRunways && hardRunways.size > 0) {
    if (!canPlaceDryRect(engine, originGx, originGz, boxW, boxH, hardRunways, strictApron)) {
      return null;
    }
  }

  const instance = instantiateTutorialStamp(stamp, originGx, originGz, rot, effectiveMirror);

  // Validate or score optional expansion runway
  let runwayClearFraction = 1.0;
  let runwayBlockedCount = 0;
  if (instance.runwayBounds && stamp.expansionRunway) {
    const rb = instance.runwayBounds;
    const totalRunwayTiles = Math.max(1, rb.width * rb.height);
    if (stamp.expansionRunway.required) {
      if (!canPlaceDryRect(engine, rb.gx, rb.gz, rb.width, rb.height, reserved, strictApron)) {
        return null;
      }
    } else {
      for (let dx = 0; dx < rb.width; dx++) {
        for (let dz = 0; dz < rb.height; dz++) {
          if (!canPlaceDryRect(engine, rb.gx + dx, rb.gz + dz, 1, 1, reserved, strictApron)) {
            runwayBlockedCount++;
          }
        }
      }
      runwayClearFraction = Math.max(0, 1 - runwayBlockedCount / totalRunwayTiles);
    }
  }

  const oreTileCount = countOreTilesInRect(originGx, originGz, boxW, boxH);
  const orePenalty = options.oreOverlapPenalty ?? 18;
  const runwayPenalty = options.runwayBlockedPenalty ?? 4;

  let score =
    oreTileCount * orePenalty +
    runwayBlockedCount * runwayPenalty +
    zoneBufferPenalty;

  const anchors = options.anchors;
  if (anchors && anchors.length > 0) {
    const center: GridCoord = {
      gx: Math.round(originGx + (boxW - 1) * 0.5),
      gz: Math.round(originGz + (boxH - 1) * 0.5),
    };
    for (let i = 0; i < anchors.length; i++) {
      const a = anchors[i];
      let from: GridCoord = center;
      if (a.portId) {
        for (let p = 0; p < instance.ports.length; p++) {
          if (instance.ports[p].id === a.portId) {
            from = { gx: instance.ports[p].gx, gz: instance.ports[p].gz };
            break;
          }
        }
      }
      score += manhattan(from, a.target) * a.weight;
    }
  }

  return {
    instance,
    score,
    oreTileCount,
    runwayClearFraction,
    minZoneGap,
  };
}

interface StampSearchPrefixGrid {
  minGx: number;
  minGz: number;
  width: number;
  height: number;
  stride: number;
  blockedSum: Int32Array;
  oreSum: Int32Array;
}

function queryPrefixRectSum(
  grid: StampSearchPrefixGrid,
  sum: Int32Array,
  gx: number,
  gz: number,
  w: number,
  h: number
): number {
  const x0 = gx - grid.minGx;
  const z0 = gz - grid.minGz;
  const x1 = x0 + w;
  const z1 = z0 + h;
  const s = grid.stride;
  return sum[z1 * s + x1] - sum[z0 * s + x1] - sum[z1 * s + x0] + sum[z0 * s + x0];
}

function isRectInPrefixGrid(
  grid: StampSearchPrefixGrid,
  gx: number,
  gz: number,
  w: number,
  h: number
): boolean {
  return (
    gx >= grid.minGx &&
    gz >= grid.minGz &&
    gx + w <= grid.minGx + grid.width &&
    gz + h <= grid.minGz + grid.height
  );
}

export interface StampSearchStats {
  prefixGridBuilds: number;
  prefixGridTilesScanned: number;
  candidatePositionsEvaluated: number;
  fallbackRectScans: number;
}

const _stampSearchStats: StampSearchStats = {
  prefixGridBuilds: 0,
  prefixGridTilesScanned: 0,
  candidatePositionsEvaluated: 0,
  fallbackRectScans: 0,
};

export function resetStampSearchStats(): void {
  _stampSearchStats.prefixGridBuilds = 0;
  _stampSearchStats.prefixGridTilesScanned = 0;
  _stampSearchStats.candidatePositionsEvaluated = 0;
  _stampSearchStats.fallbackRectScans = 0;
}

export function getStampSearchStats(): Readonly<StampSearchStats> {
  return { ..._stampSearchStats };
}

function buildStampSearchPrefixGrid(
  engine: CapytorioFactoryEngine,
  minGx: number,
  minGz: number,
  width: number,
  height: number,
  reserved: ReadonlySet<string>,
  hardRunways: ReadonlySet<string> | undefined,
  strictApron: boolean
): StampSearchPrefixGrid {
  _stampSearchStats.prefixGridBuilds++;
  _stampSearchStats.prefixGridTilesScanned += width * height;
  const stride = width + 1;
  const blockedSum = new Int32Array(stride * (height + 1));
  const oreSum = new Int32Array(stride * (height + 1));
  const padHalf = strictApron ? 2 : 1;
  const hasReserved = reserved.size > 0;
  const hasHardRunways = Boolean(hardRunways && hardRunways.size > 0);

  for (let dz = 0; dz < height; dz++) {
    const gz = minGz + dz;
    const inPadZ = Math.abs(gz - CAPYTORIO_LANDING_PAD_GZ) <= padHalf;
    const rowOff = (dz + 1) * stride;
    const prevRowOff = dz * stride;
    let rowBlocked = 0;
    let rowOre = 0;
    for (let dx = 0; dx < width; dx++) {
      const gx = minGx + dx;
      let blocked = 0;
      if (inPadZ && Math.abs(gx - CAPYTORIO_LANDING_PAD_GX) <= padHalf) {
        blocked = 1;
      } else if (hasReserved && reserved.has(`${gx},${gz}`)) {
        blocked = 1;
      } else if (hasHardRunways && hardRunways!.has(`${gx},${gz}`)) {
        blocked = 1;
      } else if (!engine.canFootprintFit(gx, gz, 1, 1, undefined, false, false)) {
        blocked = 1;
      }
      rowBlocked += blocked;
      blockedSum[rowOff + dx + 1] = blockedSum[prevRowOff + dx + 1] + rowBlocked;

      if (sampleCapytorioBaseResource(gx, gz) !== null) {
        rowOre += 1;
      }
      oreSum[rowOff + dx + 1] = oreSum[prevRowOff + dx + 1] + rowOre;
    }
  }

  return { minGx, minGz, width, height, stride, blockedSum, oreSum };
}

/**
 * Deterministic spatial search scanning around `searchCenter` within `searchRadius` across all
 * allowed rotations (and mirrors if `stamp.allowMirror` is enabled), returning the top spatially
 * diverse valid stamp placements ordered by lowest score.
 *
 * Uses a single 2D `Int32Array` summed-area table (prefix-sum integral image) per search so
 * footprint, runway, and ore-overlap checks run in O(1) instead of rescanning tiles per candidate.
 */
export function searchBestStampPlacements(
  engine: CapytorioFactoryEngine,
  stamp: TutorialStampSpec,
  searchCenter: GridCoord,
  searchRadius: number,
  reserved: ReadonlySet<string>,
  options: StampSearchOptions = {}
): StampPlacementCandidate[] {
  const rotations: readonly CapytorioDirection[] = options.rotations ?? [0, 1, 2, 3];
  const mirrors: readonly boolean[] = stamp.allowMirror ? [false, true] : [false];
  const stride = Math.max(1, Math.floor(options.stride ?? 2));
  const maxResults = Math.max(1, options.maxResults ?? 6);
  const minDiversityDist = Math.max(1, options.minDiversityDist ?? 6);
  const strictApron = Boolean(options.strictApron);
  const existingZones = options.existingZones;
  const hasExistingZones = Boolean(existingZones && existingZones.length > 0);
  const minReq = options.minZoneClearance ?? 0;
  const ignoreIds = options.ignoreZoneIds;
  const penWeight = options.zoneClearancePenaltyWeight ?? 3.5;
  const orePenalty = options.oreOverlapPenalty ?? 18;
  const runwayPenalty = options.runwayBlockedPenalty ?? 4;
  const anchors = options.anchors;

  // Compute tight bounding box covering all stamp footprints + optional expansion runways
  const maxStampDim = Math.max(stamp.width, stamp.height);
  let runwayPad = 0;
  if (stamp.expansionRunway) {
    const rw = stamp.expansionRunway;
    runwayPad = Math.max(
      Math.abs(rw.lx),
      Math.abs(rw.lz),
      Math.abs(rw.lx + rw.width),
      Math.abs(rw.lz + rw.height)
    );
  }
  const padLo = runwayPad + 2;
  const padHi = maxStampDim + runwayPad + 2;
  const gridMinGx = searchCenter.gx - searchRadius - padLo;
  const gridMinGz = searchCenter.gz - searchRadius - padLo;
  const gridW = searchRadius * 2 + padLo + padHi + 1;
  const gridH = searchRadius * 2 + padLo + padHi + 1;

  const prefixGrid = buildStampSearchPrefixGrid(
    engine,
    gridMinGx,
    gridMinGz,
    gridW,
    gridH,
    reserved,
    options.hardRunwayReserved,
    strictApron
  );

  // Separate prefix grid without hardRunways for scoring non-required expansion runways
  // (preserves exact evaluateStampPlacement semantics where runway uses `reserved` only).
  const hasHardRunways = Boolean(options.hardRunwayReserved && options.hardRunwayReserved.size > 0);
  const runwayGrid =
    stamp.expansionRunway && hasHardRunways
      ? buildStampSearchPrefixGrid(
          engine,
          gridMinGx,
          gridMinGz,
          gridW,
          gridH,
          reserved,
          undefined,
          strictApron
        )
      : prefixGrid;

  interface ScoredPlacementStub {
    ox: number;
    oz: number;
    rot: CapytorioDirection;
    mirrorX: boolean;
    score: number;
    oreTileCount: number;
    runwayClearFraction: number;
    minZoneGap: number;
  }

  const all: ScoredPlacementStub[] = [];
  const candBounds: WorldRect = { gx: 0, gz: 0, width: 0, height: 0 };

  // Pre-resolve anchor port descriptors once outside the inner loop
  const anchorPortIndices: number[] | null =
    anchors && anchors.length > 0
      ? anchors.map((a) =>
          a.portId ? stamp.ports.findIndex((p) => p.id === a.portId) : -1
        )
      : null;

  for (let dz = -searchRadius; dz <= searchRadius; dz += stride) {
    const oz = searchCenter.gz + dz;
    for (let dx = -searchRadius; dx <= searchRadius; dx += stride) {
      const ox = searchCenter.gx + dx;
      _stampSearchStats.candidatePositionsEvaluated++;

      // Cache even-rot (W x H) and odd-rot (H x W) box clearance & zone scores once per (ox, oz)
      let evenChecked = false;
      let evenOk = false;
      let evenMinZoneGap = Infinity;
      let evenZonePenalty = 0;
      let evenOreCount = 0;

      let oddChecked = false;
      let oddOk = false;
      let oddMinZoneGap = Infinity;
      let oddZonePenalty = 0;
      let oddOreCount = 0;

      for (let r = 0; r < rotations.length; r++) {
        const rot = rotations[r];
        const oddRot = rot === 1 || rot === 3;
        const boxW = oddRot ? stamp.height : stamp.width;
        const boxH = oddRot ? stamp.width : stamp.height;

        if (oddRot ? !oddChecked : !evenChecked) {
          let ok = true;
          let minZoneGap = Infinity;
          let zoneBufferPenalty = 0;
          candBounds.gx = ox;
          candBounds.gz = oz;
          candBounds.width = boxW;
          candBounds.height = boxH;

          const excludeRects = options.excludeRects;
          if (excludeRects && excludeRects.length > 0) {
            for (let ei = 0; ei < excludeRects.length; ei++) {
              if (computeBoxChebyshevGap(candBounds, excludeRects[ei]) < 0) {
                ok = false;
                break;
              }
            }
          }

          if (ok && hasExistingZones) {
            for (let zi = 0; zi < existingZones!.length; zi++) {
              const z = existingZones![zi];
              if (ignoreIds && ignoreIds.has(z.id)) continue;
              if (z.expansionRunway && computeBoxChebyshevGap(candBounds, z.expansionRunway) < 0) {
                ok = false;
                break;
              }
              const gap = computeBoxChebyshevGap(candBounds, z.bounds);
              const zoneMinReq =
                z.preferredBufferTiles !== undefined ? Math.min(minReq, z.preferredBufferTiles) : minReq;
              if (gap < zoneMinReq) {
                ok = false;
                break;
              }
              if (gap < minZoneGap) minZoneGap = gap;
              const pref = z.preferredBufferTiles ?? 0;
              if (pref > 0 && gap < pref) {
                zoneBufferPenalty += (pref - gap) * penWeight;
              }
            }
          }

          let oreTileCount = 0;
          if (ok) {
            if (isRectInPrefixGrid(prefixGrid, ox, oz, boxW, boxH)) {
              ok = queryPrefixRectSum(prefixGrid, prefixGrid.blockedSum, ox, oz, boxW, boxH) === 0;
              if (ok) {
                oreTileCount = queryPrefixRectSum(prefixGrid, prefixGrid.oreSum, ox, oz, boxW, boxH);
              }
            } else {
              ok = canPlaceDryRect(engine, ox, oz, boxW, boxH, reserved, strictApron);
              if (ok && hasHardRunways) {
                ok = canPlaceDryRect(engine, ox, oz, boxW, boxH, options.hardRunwayReserved!, strictApron);
              }
              if (ok) {
                oreTileCount = countOreTilesInRect(ox, oz, boxW, boxH);
              }
            }
          }

          if (oddRot) {
            oddChecked = true;
            oddOk = ok;
            oddMinZoneGap = minZoneGap;
            oddZonePenalty = zoneBufferPenalty;
            oddOreCount = oreTileCount;
          } else {
            evenChecked = true;
            evenOk = ok;
            evenMinZoneGap = minZoneGap;
            evenZonePenalty = zoneBufferPenalty;
            evenOreCount = oreTileCount;
          }
        }

        if (!(oddRot ? oddOk : evenOk)) continue;

        const minZoneGap = oddRot ? oddMinZoneGap : evenMinZoneGap;
        const zoneBufferPenalty = oddRot ? oddZonePenalty : evenZonePenalty;
        const oreTileCount = oddRot ? oddOreCount : evenOreCount;
        const centerGx = Math.round(ox + (boxW - 1) * 0.5);
        const centerGz = Math.round(oz + (boxH - 1) * 0.5);

        for (let m = 0; m < mirrors.length; m++) {
          const effectiveMirror = Boolean(mirrors[m] && stamp.allowMirror);
          const transform = createHubSymmetry(ox, oz, stamp.width, stamp.height, rot, effectiveMirror);

          let runwayClearFraction = 1.0;
          let runwayBlockedCount = 0;
          if (stamp.expansionRunway) {
            const rw = stamp.expansionRunway;
            const rb = transformLocalRectToWorld(transform, rw.lx, rw.lz, rw.width, rw.height);
            const totalRunwayTiles = Math.max(1, rb.width * rb.height);
            if (isRectInPrefixGrid(runwayGrid, rb.gx, rb.gz, rb.width, rb.height)) {
              runwayBlockedCount = queryPrefixRectSum(
                runwayGrid,
                runwayGrid.blockedSum,
                rb.gx,
                rb.gz,
                rb.width,
                rb.height
              );
            } else {
              for (let rdx = 0; rdx < rb.width; rdx++) {
                for (let rdz = 0; rdz < rb.height; rdz++) {
                  if (!canPlaceDryRect(engine, rb.gx + rdx, rb.gz + rdz, 1, 1, reserved, strictApron)) {
                    runwayBlockedCount++;
                  }
                }
              }
            }
            if (rw.required && runwayBlockedCount > 0) {
              continue;
            }
            runwayClearFraction = Math.max(0, 1 - runwayBlockedCount / totalRunwayTiles);
          }

          let score =
            oreTileCount * orePenalty +
            runwayBlockedCount * runwayPenalty +
            zoneBufferPenalty;

          if (anchors && anchorPortIndices) {
            for (let ai = 0; ai < anchors.length; ai++) {
              const a = anchors[ai];
              const pIdx = anchorPortIndices[ai];
              let fx = centerGx;
              let fz = centerGz;
              if (pIdx >= 0) {
                const p = stamp.ports[pIdx];
                const pt = transformHubPoint(transform, p.lx, p.lz);
                fx = pt.gx;
                fz = pt.gz;
              }
              score += (Math.abs(fx - a.target.gx) + Math.abs(fz - a.target.gz)) * a.weight;
            }
          }

          all.push({
            ox,
            oz,
            rot,
            mirrorX: effectiveMirror,
            score,
            oreTileCount,
            runwayClearFraction,
            minZoneGap,
          });
        }
      }
    }
  }

  all.sort((a, b) => a.score - b.score);

  const diverse: StampPlacementCandidate[] = [];
  for (let i = 0; i < all.length && diverse.length < maxResults; i++) {
    const stub = all[i];
    let tooClose = false;
    for (let j = 0; j < diverse.length; j++) {
      const d = diverse[j].instance.bounds;
      if (Math.abs(d.gx - stub.ox) + Math.abs(d.gz - stub.oz) < minDiversityDist) {
        tooClose = true;
        break;
      }
    }
    if (!tooClose) {
      diverse.push({
        instance: instantiateTutorialStamp(stamp, stub.ox, stub.oz, stub.rot, stub.mirrorX),
        score: stub.score,
        oreTileCount: stub.oreTileCount,
        runwayClearFraction: stub.runwayClearFraction,
        minZoneGap: stub.minZoneGap,
      });
    }
  }

  return diverse;
}
