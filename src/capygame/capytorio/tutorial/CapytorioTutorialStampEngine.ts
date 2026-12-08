// Declarative Parametric Blueprint Stamp Engine for Capytorio Autopilot Tutorials
// Enables composable factory stages (Starter, Coal Power, Oil, Science, Nuclear, Space Platforms,
// Lava World/Zappy World/Swamp World/Penguin World) to declare reusable multi-tile stamps with typed I/O ports and
// open expansion runways instead of duplicating hand-coded coordinate arithmetic per tutorial.
// Zero Three.js dependencies — 100% unit-testable via node:test.

import {
  CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE,
  type CapytorioDirection,
  type CapytorioItemId,
  type CapytorioMachineType,
  type CapytorioRecipeId,
} from '../core/CapytorioData';
import { canCapytorioToolFlip, isCapytorioInserterToolId } from '../core/CapytorioLogisticsMath';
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
      if (gap < minReq) {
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

/**
 * Deterministic spatial search scanning around `searchCenter` within `searchRadius` across all
 * allowed rotations (and mirrors if `stamp.allowMirror` is enabled), returning the top spatially
 * diverse valid stamp placements ordered by lowest score.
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

  const all: StampPlacementCandidate[] = [];

  for (let dz = -searchRadius; dz <= searchRadius; dz += stride) {
    for (let dx = -searchRadius; dx <= searchRadius; dx += stride) {
      const ox = searchCenter.gx + dx;
      const oz = searchCenter.gz + dz;
      for (let r = 0; r < rotations.length; r++) {
        const rot = rotations[r];
        for (let m = 0; m < mirrors.length; m++) {
          const cand = evaluateStampPlacement(
            engine,
            stamp,
            ox,
            oz,
            rot,
            mirrors[m],
            reserved,
            options
          );
          if (cand) {
            all.push(cand);
          }
        }
      }
    }
  }

  all.sort((a, b) => a.score - b.score);

  const diverse: StampPlacementCandidate[] = [];
  for (let i = 0; i < all.length && diverse.length < maxResults; i++) {
    const cand = all[i];
    const cx = cand.instance.bounds.gx;
    const cz = cand.instance.bounds.gz;
    let tooClose = false;
    for (let j = 0; j < diverse.length; j++) {
      const d = diverse[j].instance.bounds;
      if (Math.abs(d.gx - cx) + Math.abs(d.gz - cz) < minDiversityDist) {
        tooClose = true;
        break;
      }
    }
    if (!tooClose) {
      diverse.push(cand);
    }
  }

  return diverse;
}
