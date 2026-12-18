// Pure Deterministic Cross-Tutorial Factory Zone, Runway & Module Spacing Planner
// Derives live factory districts and open expansion runways directly from `CapytorioFactoryEngine`
// (zero save-schema overhead, works across save/reload and all 8 rotations/mirrors) so Starter,
// Coal Power, Science, and future stage tutorials never collide or invade each other's growth lanes.
// Zero Three.js dependencies — 100% unit-testable via node:test.

import {
  CAPYTORIO_LANDING_PAD_GX,
  CAPYTORIO_LANDING_PAD_GZ,
  type CapytorioDirection,
} from '../core/CapytorioData';
import type { CapytorioFactoryEngine, CapytorioMachine } from '../sim/CapytorioFactoryEngine';
import { CAPYTORIO_DIR_DX, CAPYTORIO_DIR_DZ } from '../core/CapytorioLogisticsMath';
import {
  getActiveCapytorioMapGen,
  getActiveCapytorioPlanet,
  sampleCapytorioBaseResource,
} from '../mapgen/CapytorioTerrainGen';
import {
  canPlaceDryRect,
  computeMachineSizeForDir,
  getMachineVariant,
  isWaterTile,
  reserveRect,
  transformFrameSubRect,
  transformFrameTile,
  type GridCoord,
  type WorldRect,
} from './CapytorioTutorialSpatialCore';
import {
  reserveInstantiatedStamp,
  searchBestStampPlacements,
  type InstantiatedTutorialStamp,
  type StampClearanceZone,
  type StampPlacementCandidate,
  type StampSearchOptions,
  type TutorialStampSpec,
} from './CapytorioTutorialStampEngine';

/** Recommended breathing room between distinct factory modules to allow future expansion. */
export const DEFAULT_MODULE_CLEARANCE_TILES = 12;

const COAL_POWER_BLOCK_W = 6;
const COAL_POWER_BLOCK_H = 15;
const COAL_POWER_COLUMN_W = 3;
const COAL_POWER_MAX_BOILERS = 20;

export type FactoryZoneKind =
  | 'landing_pad'
  | 'ore_patch'
  | 'starter_smelter'
  | 'starter_hub'
  | 'starter_mining'
  | 'coal_power_plant'
  | 'coal_mining'
  | 'science_labs'
  | 'science_wing'
  | 'oil_refinery'
  | 'player_cluster';

export interface ReservedFactoryZone extends StampClearanceZone {
  id: string;
  kind: FactoryZoneKind;
  bounds: WorldRect;
  /** Open corridor reserved for in-place 1x -> 2x -> 4x module growth */
  expansionRunway: WorldRect | null;
  /** Preferred dry clearance ring around `bounds` for foreign modules (default 12 tiles) */
  preferredBufferTiles: number;
}

export const DEFAULT_BEHIND_MODULE_MAX_RUNWAY_TILES = 160;

/**
 * Parametric full-length outward expansion runway strip behind a Main Spine module.
 * Projects outward away from the Spine (`outwardDx, outwardDz`) as far as open land extends
 * (up to `DEFAULT_BEHIND_MODULE_MAX_RUNWAY_TILES` or the first natural/ore/district barrier)
 * so belts and standalone complexes stay clear of future module expansion.
 */
export interface BehindModuleExclusionStrip {
  rect: WorldRect;
  outwardDx: number;
  outwardDz: number;
  /** Outward-axis coordinate right behind the module's outer back face (distance = 0). */
  originOutwardCoord: number;
  depthTiles: number;
}

export interface FactoryZoneMap {
  zones: ReservedFactoryZone[];
  /** Hard-reserved tiles for active expansion runways of existing modules */
  hardReservedRunways: Set<string>;
  /** Soft-avoid tiles for belts/pipes/poles so logistics route through corridors instead of runways */
  runwayLogisticsAvoid: Set<string>;
  /** Full-length parametric behind-module expansion strips for Spine bays (O(1) lookup) */
  behindModuleStrips: BehindModuleExclusionStrip[];
  /** Hard-excluded Main Spine corridor + forward projection rectangles (never relaxed in stamp search) */
  spineCorridorExcludeRects: WorldRect[];
}

export interface SpacedStampSearchOptions extends StampSearchOptions {
  /** Preferred minimum gap in tiles between this module and existing zones (defaults to 12) */
  preferredClearance?: number;
  /** Progressive search radii tried at full clearance before stepping clearance down */
  radiusSteps?: readonly number[];
  /** Progressive fallback clearance ladder used only if water/cliffs prevent full clearance */
  clearanceFallbacks?: readonly number[];
}

export interface SpacedStampSearchResult {
  candidates: StampPlacementCandidate[];
  achievedClearance: number;
  usedRadius: number;
}

/**
 * Computes the Chebyshev tile gap between two axis-aligned world rectangles.
 * Returns `-1` when rectangles overlap, `0` when edge-adjacent (touching with 0 empty tiles between),
 * and `>= 1` for the number of open tiles separating them along the separating axis.
 */
export function computeRectGap(a: WorldRect, b: WorldRect): number {
  const gapX = Math.max(b.gx - (a.gx + a.width), a.gx - (b.gx + b.width));
  const gapZ = Math.max(b.gz - (a.gz + a.height), a.gz - (b.gz + b.height));
  if (gapX < 0 && gapZ < 0) return -1;
  return Math.max(gapX, gapZ);
}

/**
 * Returns true if two axis-aligned world rectangles share at least one tile.
 */
export function rectsOverlap(a: WorldRect, b: WorldRect): boolean {
  return (
    a.gx < b.gx + b.width &&
    a.gx + a.width > b.gx &&
    a.gz < b.gz + b.height &&
    a.gz + a.height > b.gz
  );
}

/**
 * Computes the minimum Chebyshev gap in tiles from `rect` to any non-ignored zone in `zones`.
 * Returns `Infinity` when no non-ignored zones exist.
 */
export function computeMinZoneClearance(
  rect: WorldRect,
  zones: readonly StampClearanceZone[],
  ignoreZoneIds?: ReadonlySet<string>
): number {
  let minGap = Infinity;
  for (let i = 0; i < zones.length; i++) {
    const z = zones[i];
    if (ignoreZoneIds && ignoreZoneIds.has(z.id)) continue;
    const gap = computeRectGap(rect, z.bounds);
    if (gap < minGap) minGap = gap;
  }
  return minGap;
}

function getMachineRect(m: CapytorioMachine): WorldRect {
  const { w, h } = computeMachineSizeForDir(m.type, m.dir, getMachineVariant(m));
  return { gx: m.gx, gz: m.gz, width: w, height: h };
}

function expandBoundsToInclude(target: WorldRect, item: WorldRect): void {
  const minX = Math.min(target.gx, item.gx);
  const minZ = Math.min(target.gz, item.gz);
  const maxX = Math.max(target.gx + target.width, item.gx + item.width);
  const maxZ = Math.max(target.gz + target.height, item.gz + item.height);
  target.gx = minX;
  target.gz = minZ;
  target.width = maxX - minX;
  target.height = maxZ - minZ;
}

function isWaterConnectorMachine(m: CapytorioMachine | null | undefined): boolean {
  if (!m) return false;
  const v = getMachineVariant(m);
  return (
    v === 'pipe' ||
    v === 'pipe_to_ground' ||
    v === 'offshore_pump' ||
    v === 'pump' ||
    v === 'storage_tank'
  );
}

function computeBoilerFrameOrigin(b: CapytorioMachine): { originGx: number; originGz: number } {
  if (b.dir === 0) return { originGx: b.gx, originGz: b.gz - 11 };
  if (b.dir === 1) return { originGx: b.gx - 2, originGz: b.gz };
  if (b.dir === 2) return { originGx: b.gx - 3, originGz: b.gz - 2 };
  return { originGx: b.gx - 11, originGz: b.gz - 3 };
}

/**
 * Reconstructs all active Coal Power Boiler/Steam-Engine rows and their exact remaining
 * `3x15` expansion runway columns up to 20 Boilers so Starter, Science, and future tutorials
 * never build across Coal Power's in-place doubling corridor.
 */
function detectCoalPowerZones(
  engine: CapytorioFactoryEngine,
  consumedMachineIds: Set<number>
): ReservedFactoryZone[] {
  const boilers: CapytorioMachine[] = [];
  for (const m of engine.machines.values()) {
    if (getMachineVariant(m) === 'boiler') {
      boilers.push(m);
    }
  }
  if (boilers.length === 0) return [];

  const groups = new Map<string, CapytorioMachine[]>();
  for (const b of boilers) {
    const lineCoord = b.dir === 0 || b.dir === 2 ? b.gz : b.gx;
    const key = `${b.dir}:${lineCoord}`;
    const arr = groups.get(key);
    if (arr) arr.push(b);
    else groups.set(key, [b]);
  }

  const getLocalXCoord = (b: CapytorioMachine): number => {
    if (b.dir === 0) return b.gx;
    if (b.dir === 1) return b.gz;
    if (b.dir === 2) return -b.gx;
    return -b.gz;
  };

  const zones: ReservedFactoryZone[] = [];
  let stationIdx = 0;

  for (const arr of groups.values()) {
    arr.sort((a, b) => getLocalXCoord(a) - getLocalXCoord(b));
    // Split into contiguous 3-tile runs
    const runs: CapytorioMachine[][] = [];
    let curRun: CapytorioMachine[] = [arr[0]];
    for (let i = 1; i < arr.length; i++) {
      const prev = curRun[curRun.length - 1];
      const next = arr[i];
      if (getLocalXCoord(next) - getLocalXCoord(prev) === COAL_POWER_COLUMN_W) {
        curRun.push(next);
      } else {
        runs.push(curRun);
        curRun = [next];
      }
    }
    runs.push(curRun);

    for (const run of runs) {
      const anchor = run[0];
      const blockDir = anchor.dir;
      const { originGx, originGz } = computeBoilerFrameOrigin(anchor);
      const rowCount = run.length;

      // Determine expansion direction (+X vs -X in local block frame)
      const westWater = transformFrameTile(
        COAL_POWER_BLOCK_W,
        COAL_POWER_BLOCK_H,
        originGx,
        originGz,
        blockDir,
        -1,
        12
      );
      const eastWater = transformFrameTile(
        COAL_POWER_BLOCK_W,
        COAL_POWER_BLOCK_H,
        originGx,
        originGz,
        blockDir,
        rowCount * COAL_POWER_COLUMN_W,
        12
      );
      const westHasWater = isWaterConnectorMachine(engine.getMachineAt(westWater.gx, westWater.gz));
      const eastHasWater = isWaterConnectorMachine(engine.getMachineAt(eastWater.gx, eastWater.gz));

      const plusXDir = ((1 + blockDir) & 3) as CapytorioDirection;
      const minusXDir = ((3 + blockDir) & 3) as CapytorioDirection;
      let beltPlus = 0;
      let beltMinus = 0;
      for (let lx = 0; lx < rowCount * COAL_POWER_COLUMN_W; lx++) {
        const bt = transformFrameTile(
          COAL_POWER_BLOCK_W,
          COAL_POWER_BLOCK_H,
          originGx,
          originGz,
          blockDir,
          lx,
          14
        );
        const bm = engine.getMachineAt(bt.gx, bt.gz);
        if (bm && bm.type === 'belt') {
          if (bm.dir === plusXDir) beltPlus++;
          else if (bm.dir === minusXDir) beltMinus++;
        }
      }

      let expandSign: 1 | -1;
      if (westHasWater && !eastHasWater) {
        expandSign = 1;
      } else if (eastHasWater && !westHasWater) {
        expandSign = -1;
      } else if (beltPlus > beltMinus) {
        expandSign = 1;
      } else if (beltMinus > beltPlus) {
        expandSign = -1;
      } else {
        const empty = new Set<string>();
        const plusRect = transformFrameSubRect(
          COAL_POWER_BLOCK_W,
          COAL_POWER_BLOCK_H,
          originGx,
          originGz,
          blockDir,
          rowCount * COAL_POWER_COLUMN_W,
          0,
          COAL_POWER_COLUMN_W,
          COAL_POWER_BLOCK_H,
          0
        );
        const plusOk = canPlaceDryRect(
          engine,
          plusRect.gx,
          plusRect.gz,
          plusRect.width,
          plusRect.height,
          empty
        );
        expandSign = plusOk ? 1 : -1;
      }

      const boundsRect = transformFrameSubRect(
        COAL_POWER_BLOCK_W,
        COAL_POWER_BLOCK_H,
        originGx,
        originGz,
        blockDir,
        0,
        0,
        rowCount * COAL_POWER_COLUMN_W,
        COAL_POWER_BLOCK_H,
        0
      );
      const bounds: WorldRect = {
        gx: boundsRect.gx,
        gz: boundsRect.gz,
        width: boundsRect.width,
        height: boundsRect.height,
      };

      // Reserve remaining expansion columns up to 20 boilers (or at least 4 doubling columns = 12 tiles)
      const remainingCols = Math.max(0, COAL_POWER_MAX_BOILERS - rowCount);
      let expansionRunway: WorldRect | null = null;
      if (remainingCols > 0) {
        // Measure contiguous dry open columns so we don't reserve across oceans unnecessarily,
        // while guaranteeing at least the next doubling wave (up to remainingCols) is protected.
        const maxScanCols = Math.min(remainingCols, Math.max(rowCount * 2, 8));
        const empty = new Set<string>();
        let clearCols = 0;
        for (let c = 0; c < maxScanCols; c++) {
          const lx =
            expandSign === 1
              ? (rowCount + c) * COAL_POWER_COLUMN_W
              : -(c + 1) * COAL_POWER_COLUMN_W;
          const colRect = transformFrameSubRect(
            COAL_POWER_BLOCK_W,
            COAL_POWER_BLOCK_H,
            originGx,
            originGz,
            blockDir,
            lx,
            0,
            COAL_POWER_COLUMN_W,
            COAL_POWER_BLOCK_H,
            0
          );
          if (!canPlaceDryRect(engine, colRect.gx, colRect.gz, colRect.width, colRect.height, empty)) {
            break;
          }
          clearCols++;
        }
        if (clearCols > 0) {
          const runLx =
            expandSign === 1
              ? rowCount * COAL_POWER_COLUMN_W
              : -clearCols * COAL_POWER_COLUMN_W;
          const runRect = transformFrameSubRect(
            COAL_POWER_BLOCK_W,
            COAL_POWER_BLOCK_H,
            originGx,
            originGz,
            blockDir,
            runLx,
            0,
            clearCols * COAL_POWER_COLUMN_W,
            COAL_POWER_BLOCK_H,
            0
          );
          expansionRunway = {
            gx: runRect.gx,
            gz: runRect.gz,
            width: runRect.width,
            height: runRect.height,
          };
        }
      }

      // Mark machines inside this Coal Power footprint as consumed
      for (const m of engine.machines.values()) {
        if (rectsOverlap(bounds, getMachineRect(m))) {
          consumedMachineIds.add(m.id);
        }
      }

      zones.push({
        id: `coal_power_${stationIdx++}`,
        kind: 'coal_power_plant',
        bounds,
        expansionRunway,
        preferredBufferTiles: DEFAULT_MODULE_CLEARANCE_TILES,
      });
    }
  }

  return zones;
}

/**
 * Detects Science Lab arrays (across all 4 rotations & mirrors) and reserves their downstream
 * expansion runway along the parallel Lab science belts so Labs can double `4 -> 6 -> 8 -> ...`
 * infinitely without another module blocking the corridor.
 */
function detectScienceLabZones(
  engine: CapytorioFactoryEngine,
  consumedMachineIds: Set<number>
): ReservedFactoryZone[] {
  const labs: CapytorioMachine[] = [];
  for (const m of engine.machines.values()) {
    if (consumedMachineIds.has(m.id)) continue;
    if (m.type === 'lab') {
      labs.push(m);
    }
  }
  if (labs.length === 0) return [];

  // Cluster labs within 4 tiles of each other
  const visited = new Set<number>();
  const clusters: CapytorioMachine[][] = [];
  for (const lab of labs) {
    if (visited.has(lab.id)) continue;
    const queue: CapytorioMachine[] = [lab];
    const cluster: CapytorioMachine[] = [];
    visited.add(lab.id);
    while (queue.length > 0) {
      const cur = queue.shift()!;
      cluster.push(cur);
      for (const other of labs) {
        if (visited.has(other.id)) continue;
        if (Math.abs(other.gx - cur.gx) <= 5 && Math.abs(other.gz - cur.gz) <= 5) {
          visited.add(other.id);
          queue.push(other);
        }
      }
    }
    clusters.push(cluster);
  }

  const zones: ReservedFactoryZone[] = [];
  let idx = 0;
  for (const cluster of clusters) {
    const bounds = getMachineRect(cluster[0]);
    for (let i = 1; i < cluster.length; i++) {
      expandBoundsToInclude(bounds, getMachineRect(cluster[i]));
    }
    // Expand bounds by 3 tiles on the inserter/belt sides to include the dual science belt corridors
    const beltVotes = [0, 0, 0, 0];
    const padBounds: WorldRect = {
      gx: bounds.gx - 3,
      gz: bounds.gz - 3,
      width: bounds.width + 6,
      height: bounds.height + 6,
    };
    const fullBounds: WorldRect = { ...bounds };
    for (const m of engine.machines.values()) {
      const mr = getMachineRect(m);
      if (!rectsOverlap(padBounds, mr)) continue;
      if (m.type === 'belt') {
        beltVotes[m.dir]++;
        expandBoundsToInclude(fullBounds, mr);
      } else if (m.type === 'inserter' || m.type === 'lab') {
        expandBoundsToInclude(fullBounds, mr);
      }
    }

    // Determine dominant Lab belt direction for downstream expansion runway
    let flowDir: CapytorioDirection = 1;
    let bestVotes = 0;
    for (let d = 0 as CapytorioDirection; d < 4; d = (d + 1) as CapytorioDirection) {
      if (beltVotes[d] > bestVotes) {
        bestVotes = beltVotes[d];
        flowDir = d;
      }
    }
    if (bestVotes === 0) {
      flowDir = fullBounds.width >= fullBounds.height ? 1 : 2;
    }

    const runwayDepth = 24;
    const dx = CAPYTORIO_DIR_DX[flowDir];
    const dz = CAPYTORIO_DIR_DZ[flowDir];
    let expansionRunway: WorldRect;
    if (dx === 1) {
      expansionRunway = {
        gx: fullBounds.gx + fullBounds.width,
        gz: fullBounds.gz,
        width: runwayDepth,
        height: fullBounds.height,
      };
    } else if (dx === -1) {
      expansionRunway = {
        gx: fullBounds.gx - runwayDepth,
        gz: fullBounds.gz,
        width: runwayDepth,
        height: fullBounds.height,
      };
    } else if (dz === 1) {
      expansionRunway = {
        gx: fullBounds.gx,
        gz: fullBounds.gz + fullBounds.height,
        width: fullBounds.width,
        height: runwayDepth,
      };
    } else {
      expansionRunway = {
        gx: fullBounds.gx,
        gz: fullBounds.gz - runwayDepth,
        width: fullBounds.width,
        height: runwayDepth,
      };
    }

    for (const m of engine.machines.values()) {
      if (rectsOverlap(fullBounds, getMachineRect(m))) {
        consumedMachineIds.add(m.id);
      }
    }

    zones.push({
      id: `science_labs_${idx++}`,
      kind: 'science_labs',
      bounds: fullBounds,
      expansionRunway,
      preferredBufferTiles: DEFAULT_MODULE_CLEARANCE_TILES,
    });
  }

  return zones;
}

/**
 * Detects smelting furnace arrays and reserves a 12-tile expansion tail along their row axis.
 */
function detectSmelterZones(
  engine: CapytorioFactoryEngine,
  consumedMachineIds: Set<number>
): ReservedFactoryZone[] {
  const furnaces: CapytorioMachine[] = [];
  for (const m of engine.machines.values()) {
    if (consumedMachineIds.has(m.id)) continue;
    if (m.type === 'furnace') {
      furnaces.push(m);
    }
  }
  if (furnaces.length === 0) return [];

  const visited = new Set<number>();
  const zones: ReservedFactoryZone[] = [];
  let idx = 0;

  for (const f of furnaces) {
    if (visited.has(f.id)) continue;
    const queue: CapytorioMachine[] = [f];
    const cluster: CapytorioMachine[] = [];
    visited.add(f.id);
    while (queue.length > 0) {
      const cur = queue.shift()!;
      cluster.push(cur);
      for (const other of furnaces) {
        if (visited.has(other.id)) continue;
        if (Math.abs(other.gx - cur.gx) <= 8 && Math.abs(other.gz - cur.gz) <= 8) {
          visited.add(other.id);
          queue.push(other);
        }
      }
    }

    const bounds = getMachineRect(cluster[0]);
    for (let i = 1; i < cluster.length; i++) {
      expandBoundsToInclude(bounds, getMachineRect(cluster[i]));
    }
    // Include adjacent inserters & immediate input/output belts (2-tile pad)
    const padded: WorldRect = {
      gx: bounds.gx - 2,
      gz: bounds.gz - 2,
      width: bounds.width + 4,
      height: bounds.height + 4,
    };
    const fullBounds: WorldRect = { ...bounds };
    for (const m of engine.machines.values()) {
      if (consumedMachineIds.has(m.id)) continue;
      const mr = getMachineRect(m);
      if (rectsOverlap(padded, mr) && (m.type === 'inserter' || m.type === 'belt' || m.type === 'furnace')) {
        expandBoundsToInclude(fullBounds, mr);
        consumedMachineIds.add(m.id);
      }
    }

    // Reserve a 24-tile radially outward tail corridor along the longer smelter axis away from the
    // factory core (Landing Pad) so Coal Power & Science never block infinite outward smelting growth.
    let expansionRunway: WorldRect | null = null;
    if (cluster.length >= 2) {
      const empty = new Set<string>();
      const horizontal = fullBounds.width >= fullBounds.height;
      const centerGx = fullBounds.gx + fullBounds.width * 0.5;
      const centerGz = fullBounds.gz + fullBounds.height * 0.5;
      const outwardPos = horizontal
        ? centerGx - CAPYTORIO_LANDING_PAD_GX >= 0
        : centerGz - CAPYTORIO_LANDING_PAD_GZ >= 0;
      const makeCand = (posSide: boolean, len: number): WorldRect =>
        horizontal
          ? posSide
            ? { gx: fullBounds.gx + fullBounds.width, gz: fullBounds.gz, width: len, height: fullBounds.height }
            : { gx: fullBounds.gx - len, gz: fullBounds.gz, width: len, height: fullBounds.height }
          : posSide
            ? { gx: fullBounds.gx, gz: fullBounds.gz + fullBounds.height, width: fullBounds.width, height: len }
            : { gx: fullBounds.gx, gz: fullBounds.gz - len, width: fullBounds.width, height: len };
      const candidates: WorldRect[] = [
        makeCand(outwardPos, 24),
        makeCand(outwardPos, 12),
        makeCand(!outwardPos, 24),
        makeCand(!outwardPos, 12),
      ];
      for (let ci = 0; ci < candidates.length; ci++) {
        const c = candidates[ci];
        if (canPlaceDryRect(engine, c.gx, c.gz, c.width, c.height, empty)) {
          expansionRunway = c;
          break;
        }
      }
    }

    zones.push({
      id: `starter_smelter_${idx++}`,
      kind: 'starter_smelter',
      bounds: fullBounds,
      expansionRunway,
      preferredBufferTiles: DEFAULT_MODULE_CLEARANCE_TILES,
    });
  }

  return zones;
}

/**
 * Clusters remaining production buildings (assemblers, refineries, chemical plants, drills,
 * reactors, silos) into logical factory zones so new modules keep >= 12 tiles of clearance.
 */
function detectRemainingProductionZones(
  engine: CapytorioFactoryEngine,
  consumedMachineIds: Set<number>
): ReservedFactoryZone[] {
  const candidates: CapytorioMachine[] = [];
  for (const m of engine.machines.values()) {
    if (consumedMachineIds.has(m.id)) continue;
    const v = getMachineVariant(m);
    if (
      m.type === 'assembler' ||
      m.type === 'drill' ||
      m.type === 'generator' ||
      v === 'nuclear_reactor' ||
      v === 'rocket_silo'
    ) {
      candidates.push(m);
    }
  }
  if (candidates.length === 0) return [];

  const visited = new Set<number>();
  const zones: ReservedFactoryZone[] = [];
  let idx = 0;

  for (const m of candidates) {
    if (visited.has(m.id)) continue;
    const queue: CapytorioMachine[] = [m];
    const cluster: CapytorioMachine[] = [];
    visited.add(m.id);
    while (queue.length > 0) {
      const cur = queue.shift()!;
      cluster.push(cur);
      const curR = getMachineRect(cur);
      for (const other of candidates) {
        if (visited.has(other.id)) continue;
        if (computeRectGap(curR, getMachineRect(other)) <= 6) {
          visited.add(other.id);
          queue.push(other);
        }
      }
    }

    const bounds = getMachineRect(cluster[0]);
    for (let i = 1; i < cluster.length; i++) {
      expandBoundsToInclude(bounds, getMachineRect(cluster[i]));
    }
    // Include immediate surrounding inserters/chests/belts within 2 tiles
    const padded: WorldRect = {
      gx: bounds.gx - 2,
      gz: bounds.gz - 2,
      width: bounds.width + 4,
      height: bounds.height + 4,
    };
    const fullBounds: WorldRect = { ...bounds };
    for (const other of engine.machines.values()) {
      if (consumedMachineIds.has(other.id)) continue;
      if (other.type === 'inserter' || other.type === 'chest') {
        const or = getMachineRect(other);
        if (rectsOverlap(padded, or)) {
          expandBoundsToInclude(fullBounds, or);
        }
      }
    }

    let kind: FactoryZoneKind = 'player_cluster';
    let hasRefinery = false;
    let hasScience = false;
    let hasDrillOnly = true;
    for (const c of cluster) {
      const v = getMachineVariant(c);
      if (v === 'oil_refinery' || v === 'chemical_plant') hasRefinery = true;
      if (c.recipeId && c.recipeId.endsWith('_science_pack')) hasScience = true;
      if (c.type !== 'drill') hasDrillOnly = false;
    }
    if (hasRefinery) kind = 'oil_refinery';
    else if (hasScience) kind = 'science_wing';
    else if (hasDrillOnly) kind = 'starter_mining';
    else if (cluster.some((c) => c.type === 'assembler')) kind = 'starter_hub';

    zones.push({
      id: `${kind}_${idx++}`,
      kind,
      bounds: fullBounds,
      expansionRunway: null,
      preferredBufferTiles: DEFAULT_MODULE_CLEARANCE_TILES,
    });
  }

  return zones;
}

function addRunwayToZoneMap(zoneMap: FactoryZoneMap, runway: WorldRect | null): void {
  if (!runway) return;
  reserveRect(zoneMap.hardReservedRunways, runway.gx, runway.gz, runway.width, runway.height);
  reserveRect(zoneMap.runwayLogisticsAvoid, runway.gx, runway.gz, runway.width, runway.height);
}

let cachedOreZonesKey = '';
let cachedOreZonesResult: ReservedFactoryZone[] = [];

const PLANETARY_FLUID_VENT_RESOURCES: ReadonlySet<string> = new Set([
  'crude_oil',
  'sulfuric_acid',
  'lithium_brine',
  'fluorine',
]);

/**
 * Returns true when a Capytorio base resource ID is a liquid/gas vent extracted by
 * pumpjacks (exempt from solid-ore miner-apron exclusion across all 5 planets).
 */
export function isCapytorioPlanetaryFluidVent(resourceId: string): boolean {
  return PLANETARY_FLUID_VENT_RESOURCES.has(resourceId);
}

/**
 * Scans solid resource patches within `searchRadius` tiles of the Landing Pad at stride 4
 * and clusters them into axis-aligned bounding zones so non-mining factory districts
 * preserve a clean `>= 12`-tile inter-section buffer around ore patches and their future miners.
 * Results are memoized per active planet and mapgen config so repeated zone inspections are O(1).
 */
export function detectRawOrePatchZones(
  centerGx: number = CAPYTORIO_LANDING_PAD_GX,
  centerGz: number = CAPYTORIO_LANDING_PAD_GZ,
  searchRadius: number = 112
): ReservedFactoryZone[] {
  const planetId = getActiveCapytorioPlanet();
  const cfg = getActiveCapytorioMapGen();
  const cacheKey = `${planetId}|${centerGx},${centerGz},${searchRadius}|${JSON.stringify(cfg)}`;
  if (cacheKey === cachedOreZonesKey) {
    return cachedOreZonesResult.map((z) => ({
      ...z,
      bounds: { ...z.bounds },
    }));
  }

  const step = 4;
  const minX = centerGx - searchRadius;
  const maxX = centerGx + searchRadius;
  const minZ = centerGz - searchRadius;
  const maxZ = centerGz + searchRadius;
  const cols = Math.floor((maxX - minX) / step) + 1;
  const rows = Math.floor((maxZ - minZ) / step) + 1;
  const grid = new Array<string | null>(cols * rows).fill(null);

  for (let rz = 0; rz < rows; rz++) {
    const gz = minZ + rz * step;
    const rowOff = rz * cols;
    for (let rx = 0; rx < cols; rx++) {
      const gx = minX + rx * step;
      const res = sampleCapytorioBaseResource(gx, gz);
      if (res && !isCapytorioPlanetaryFluidVent(res.resource)) {
        grid[rowOff + rx] = res.resource;
      }
    }
  }

  const visited = new Uint8Array(cols * rows);
  const zones: ReservedFactoryZone[] = [];
  const queueX: number[] = [];
  const queueZ: number[] = [];

  for (let rz = 0; rz < rows; rz++) {
    for (let rx = 0; rx < cols; rx++) {
      const startIdx = rz * cols + rx;
      const resType = grid[startIdx];
      if (!resType || visited[startIdx]) continue;

      visited[startIdx] = 1;
      queueX.length = 0;
      queueZ.length = 0;
      queueX.push(rx);
      queueZ.push(rz);

      let bMinX = minX + rx * step;
      let bMaxX = bMinX + step - 1;
      let bMinZ = minZ + rz * step;
      let bMaxZ = bMinZ + step - 1;
      let count = 0;

      for (let head = 0; head < queueX.length; head++) {
        const cx = queueX[head];
        const cz = queueZ[head];
        count++;
        const wx = minX + cx * step;
        const wz = minZ + cz * step;
        if (wx < bMinX) bMinX = wx;
        if (wx + step - 1 > bMaxX) bMaxX = wx + step - 1;
        if (wz < bMinZ) bMinZ = wz;
        if (wz + step - 1 > bMaxZ) bMaxZ = wz + step - 1;

        for (let dz = -1; dz <= 1; dz++) {
          const nz = cz + dz;
          if (nz < 0 || nz >= rows) continue;
          const nOff = nz * cols;
          for (let dx = -1; dx <= 1; dx++) {
            const nx = cx + dx;
            if (nx < 0 || nx >= cols) continue;
            const nIdx = nOff + nx;
            if (visited[nIdx] || grid[nIdx] !== resType) continue;
            visited[nIdx] = 1;
            queueX.push(nx);
            queueZ.push(nz);
          }
        }
      }

      if (count >= 2) {
        zones.push({
          id: `ore_patch_${resType}_${zones.length}`,
          kind: 'ore_patch',
          bounds: {
            gx: bMinX,
            gz: bMinZ,
            width: bMaxX - bMinX + 1,
            height: bMaxZ - bMinZ + 1,
          },
          expansionRunway: null,
          preferredBufferTiles: DEFAULT_MODULE_CLEARANCE_TILES,
        });
      }
    }
  }

  cachedOreZonesKey = cacheKey;
  cachedOreZonesResult = zones;
  return zones.map((z) => ({
    ...z,
    bounds: { ...z.bounds },
  }));
}

/**
 * Inspects the live `CapytorioFactoryEngine` state and builds a complete cross-tutorial
 * `FactoryZoneMap` containing every existing district's footprint and active expansion runway.
 */
export function detectLiveFactoryZones(engine: CapytorioFactoryEngine): FactoryZoneMap {
  const zoneMap: FactoryZoneMap = {
    zones: [],
    hardReservedRunways: new Set<string>(),
    runwayLogisticsAvoid: new Set<string>(),
    behindModuleStrips: [],
    spineCorridorExcludeRects: [],
  };

  // 0. Always register the parked UFO Landing Pad zone
  zoneMap.zones.push({
    id: 'landing_pad',
    kind: 'landing_pad',
    bounds: {
      gx: CAPYTORIO_LANDING_PAD_GX - 2,
      gz: CAPYTORIO_LANDING_PAD_GZ - 2,
      width: 5,
      height: 5,
    },
    expansionRunway: null,
    preferredBufferTiles: 8,
  });

  // 0b. Register raw ore patches so new factory districts preserve an inter-section buffer
  // around unmined and mined ore patches alike (never hugging miners or patch edges).
  const oreZones = detectRawOrePatchZones();
  for (let i = 0; i < oreZones.length; i++) {
    zoneMap.zones.push(oreZones[i]);
  }

  const consumed = new Set<number>();

  // 1. Coal Power stations & their exact 3x15 boiler expansion runways
  const coalZones = detectCoalPowerZones(engine, consumed);
  for (const z of coalZones) {
    zoneMap.zones.push(z);
    addRunwayToZoneMap(zoneMap, z.expansionRunway);
  }

  // 2. Science Lab arrays & their downstream 4-belt expansion runways
  const labZones = detectScienceLabZones(engine, consumed);
  for (const z of labZones) {
    zoneMap.zones.push(z);
    addRunwayToZoneMap(zoneMap, z.expansionRunway);
  }

  // 3. Smelter arrays & their 12-tile tail corridors
  const smelterZones = detectSmelterZones(engine, consumed);
  for (const z of smelterZones) {
    zoneMap.zones.push(z);
    addRunwayToZoneMap(zoneMap, z.expansionRunway);
  }

  // 4. Remaining production districts (Starter Hub, Mining, Science Wings, Oil Refineries, Player builds)
  const otherZones = detectRemainingProductionZones(engine, consumed);
  for (const z of otherZones) {
    zoneMap.zones.push(z);
    addRunwayToZoneMap(zoneMap, z.expansionRunway);
  }

  return zoneMap;
}

/**
 * Registers a newly planned `InstantiatedTutorialStamp` into `zoneMap` and optionally reserves
 * its footprint + expansion runway into `reserved`.
 */
export function registerStampZone(
  zoneMap: FactoryZoneMap,
  instance: InstantiatedTutorialStamp,
  kind: FactoryZoneKind,
  reserved?: Set<string>,
  options: {
    id?: string;
    preferredBufferTiles?: number;
    reserveRunwayInHardSet?: boolean;
  } = {}
): ReservedFactoryZone {
  const zone: ReservedFactoryZone = {
    id: options.id ?? `${instance.stampId}_${zoneMap.zones.length}`,
    kind,
    bounds: { ...instance.bounds },
    expansionRunway: instance.runwayBounds ? { ...instance.runwayBounds } : null,
    preferredBufferTiles: options.preferredBufferTiles ?? DEFAULT_MODULE_CLEARANCE_TILES,
  };
  zoneMap.zones.push(zone);
  addRunwayToZoneMap(zoneMap, zone.expansionRunway);
  if (reserved) {
    reserveInstantiatedStamp(reserved, instance, options.reserveRunwayInHardSet ?? true);
  }
  return zone;
}

/**
 * Registers an arbitrary non-stamp module (e.g., Starter Hub, Oil Pumpjack pad, Coal Power block)
 * into `zoneMap` so subsequent modules respect its buffer and growth runway.
 */
export function registerCustomZone(
  zoneMap: FactoryZoneMap,
  zone: ReservedFactoryZone
): void {
  zoneMap.zones.push(zone);
  addRunwayToZoneMap(zoneMap, zone.expansionRunway);
}

/**
 * Projects a behind-module expansion runway outward from `bayBounds` along `outwardDir`
 * as far as open buildable land extends (up to `maxDepth`, default `160` tiles), stopping
 * cleanly at the first natural barrier (water wall, cliff, solid ore patch, or foreign district).
 */
export function projectOutwardExpansionStrip(
  engine: CapytorioFactoryEngine,
  bayBounds: WorldRect,
  outwardDir: CapytorioDirection,
  zoneMap: FactoryZoneMap,
  maxDepth: number = DEFAULT_BEHIND_MODULE_MAX_RUNWAY_TILES
): BehindModuleExclusionStrip | null {
  const odx = CAPYTORIO_DIR_DX[outwardDir];
  const odz = CAPYTORIO_DIR_DZ[outwardDir];
  const isHoriz = odx !== 0;
  const crossStart = isHoriz ? bayBounds.gz : bayBounds.gx;
  const crossLen = isHoriz ? bayBounds.height : bayBounds.width;
  const originOutwardCoord =
    odx > 0
      ? bayBounds.gx + bayBounds.width
      : odx < 0
        ? -(bayBounds.gx - 1)
        : odz > 0
          ? bayBounds.gz + bayBounds.height
          : -(bayBounds.gz - 1);

  // Exclude zones overlapping this bay itself so we don't immediately terminate on self
  const foreignZones: ReservedFactoryZone[] = [];
  for (let i = 0; i < zoneMap.zones.length; i++) {
    const z = zoneMap.zones[i];
    if (rectsOverlap(z.bounds, bayBounds)) continue;
    foreignZones.push(z);
  }

  let achievedDepth = 0;
  const sliceRect: WorldRect = { gx: 0, gz: 0, width: 1, height: 1 };
  for (let step = 0; step < maxDepth; step++) {
    const worldOut =
      odx > 0
        ? bayBounds.gx + bayBounds.width + step
        : odx < 0
          ? bayBounds.gx - 1 - step
          : odz > 0
            ? bayBounds.gz + bayBounds.height + step
            : bayBounds.gz - 1 - step;

    if (isHoriz) {
      sliceRect.gx = worldOut;
      sliceRect.gz = crossStart;
      sliceRect.width = 1;
      sliceRect.height = crossLen;
    } else {
      sliceRect.gx = crossStart;
      sliceRect.gz = worldOut;
      sliceRect.width = crossLen;
      sliceRect.height = 1;
    }

    // Stop cleanly when hitting an ore patch edge (leave 2-tile miner apron) or another district
    let hitZone = false;
    for (let zi = 0; zi < foreignZones.length; zi++) {
      const z = foreignZones[zi];
      const gap = computeRectGap(sliceRect, z.bounds);
      if (z.kind === 'ore_patch' ? gap <= 2 : gap < 0) {
        hitZone = true;
        break;
      }
    }
    if (hitZone) break;

    // Sample cross-span for water wall / cliff barrier (every 2 tiles for speed)
    let samples = 0;
    let blockedSamples = 0;
    for (let c = 0; c < crossLen; c += 2) {
      const sx = isHoriz ? worldOut : crossStart + c;
      const sz = isHoriz ? crossStart + c : worldOut;
      samples++;
      if (isWaterTile(sx, sz) || engine.hasCliffAt(sx, sz)) {
        blockedSamples++;
      } else {
        const res = sampleCapytorioBaseResource(sx, sz);
        if (res && !isCapytorioPlanetaryFluidVent(res.resource)) {
          blockedSamples++;
        }
      }
    }
    if (samples > 0 && blockedSamples * 2 > samples) {
      break;
    }
    achievedDepth = step + 1;
  }

  if (achievedDepth < 4) return null;

  let rect: WorldRect;
  if (odx > 0) {
    rect = {
      gx: bayBounds.gx + bayBounds.width,
      gz: bayBounds.gz,
      width: achievedDepth,
      height: bayBounds.height,
    };
  } else if (odx < 0) {
    rect = {
      gx: bayBounds.gx - achievedDepth,
      gz: bayBounds.gz,
      width: achievedDepth,
      height: bayBounds.height,
    };
  } else if (odz > 0) {
    rect = {
      gx: bayBounds.gx,
      gz: bayBounds.gz + bayBounds.height,
      width: bayBounds.width,
      height: achievedDepth,
    };
  } else {
    rect = {
      gx: bayBounds.gx,
      gz: bayBounds.gz - achievedDepth,
      width: bayBounds.width,
      height: achievedDepth,
    };
  }

  return {
    rect,
    outwardDx: odx,
    outwardDz: odz,
    originOutwardCoord,
    depthTiles: achievedDepth,
  };
}

/**
 * Projects and attaches full-length outward expansion runways behind every Spine bay
 * (`Side A` along `sideADir`, `Side B` along `sideBDir`) onto `zoneMap.behindModuleStrips`.
 */
export function attachSpineBehindModuleRunways(
  engine: CapytorioFactoryEngine,
  zoneMap: FactoryZoneMap,
  bays: ReadonlyArray<{ bounds: WorldRect; outwardDir: CapytorioDirection }>,
  maxDepth: number = DEFAULT_BEHIND_MODULE_MAX_RUNWAY_TILES
): void {
  for (let i = 0; i < bays.length; i++) {
    const b = bays[i];
    const strip = projectOutwardExpansionStrip(engine, b.bounds, b.outwardDir, zoneMap, maxDepth);
    if (!strip) continue;
    // Deduplicate identical rects across repeated calls
    const dup = zoneMap.behindModuleStrips.some(
      (existing) =>
        existing.rect.gx === strip.rect.gx &&
        existing.rect.gz === strip.rect.gz &&
        existing.rect.width === strip.rect.width &&
        existing.rect.height === strip.rect.height
    );
    if (!dup) {
      zoneMap.behindModuleStrips.push(strip);
    }
  }
}

export function doesRectOverlapBehindModuleStrips(
  rect: WorldRect,
  strips: readonly BehindModuleExclusionStrip[]
): boolean {
  for (let i = 0; i < strips.length; i++) {
    if (rectsOverlap(rect, strips[i].rect)) return true;
  }
  return false;
}

/**
 * Adaptive free-form stamp placement search with preferred `>= 12`-tile inter-module clearance.
 * Expands the search radius outward (`baseRadius -> +40 -> +84`) to preserve the full preferred
 * clearance between factory modules before gracefully stepping down the clearance buffer
 * (`12 -> 8 -> 4 -> 2 -> 0`) only on severely water-locked or cliff-crowded seeds.
 * Never places a module inside another module's `hardReservedRunways` or behind-module expansion strips
 * unless zero non-overlapping dry sites exist.
 */
export function searchSpacedStampPlacements(
  engine: CapytorioFactoryEngine,
  stamp: TutorialStampSpec,
  searchCenter: GridCoord,
  baseRadius: number,
  reserved: ReadonlySet<string>,
  zoneMap: FactoryZoneMap,
  options: SpacedStampSearchOptions = {}
): SpacedStampSearchResult {
  const preferredClearance = Math.max(0, options.preferredClearance ?? DEFAULT_MODULE_CLEARANCE_TILES);
  const radiusSteps =
    options.radiusSteps && options.radiusSteps.length > 0
      ? options.radiusSteps
      : [baseRadius, Math.max(96, baseRadius + 40), Math.max(140, baseRadius + 84)];

  const defaultFallbacks =
    preferredClearance >= 12
      ? [preferredClearance, 8, 4, 2, 0]
      : preferredClearance > 0
        ? [preferredClearance, Math.floor(preferredClearance / 2), 0]
        : [0];
  const clearanceFallbacks =
    options.clearanceFallbacks && options.clearanceFallbacks.length > 0
      ? options.clearanceFallbacks
      : defaultFallbacks;

  const baseStride = Math.max(1, Math.floor(options.stride ?? 2));
  const strips = zoneMap.behindModuleStrips;
  const hardSpineRects = zoneMap.spineCorridorExcludeRects;
  const callerExcludeRects = options.excludeRects ?? [];
  const allExcludeRects: readonly WorldRect[] | undefined =
    strips.length > 0 || hardSpineRects.length > 0 || callerExcludeRects.length > 0
      ? [...callerExcludeRects, ...hardSpineRects, ...strips.map((s) => s.rect)]
      : undefined;
  const hardOnlyExcludeRects: readonly WorldRect[] | undefined =
    hardSpineRects.length > 0 || callerExcludeRects.length > 0
      ? [...callerExcludeRects, ...hardSpineRects]
      : undefined;

  // Pass 1: Expand search radius outward at full preferred clearance first, excluding spine corridor & behind-module strips!
  for (let ri = 0; ri < radiusSteps.length; ri++) {
    const radius = radiusSteps[ri];
    // Use a slightly coarser stride on wide outer rings (> 90 tiles) to keep planning fast (< 25ms)
    const effectiveStride = radius > 110 ? Math.max(baseStride, 4) : radius > 80 ? Math.max(baseStride, 3) : baseStride;
    const cands = searchBestStampPlacements(engine, stamp, searchCenter, radius, reserved, {
      ...options,
      stride: effectiveStride,
      existingZones: zoneMap.zones,
      minZoneClearance: preferredClearance,
      hardRunwayReserved: zoneMap.hardReservedRunways,
      excludeRects: allExcludeRects,
    });
    if (cands.length > 0) {
      return {
        candidates: cands,
        achievedClearance: preferredClearance,
        usedRadius: radius,
      };
    }
  }

  // Pass 2: Graceful clearance step-down only when lakes/cliffs block full preferred clearance everywhere
  const widestRadius = radiusSteps[radiusSteps.length - 1];
  for (let ci = 0; ci < clearanceFallbacks.length; ci++) {
    const clearance = clearanceFallbacks[ci];
    if (clearance >= preferredClearance) continue;
    const searchR = clearance >= 4 ? Math.min(widestRadius, Math.max(baseRadius + 24, 88)) : Math.max(baseRadius, 64);
    const effectiveStride = searchR > 80 ? Math.max(baseStride, 3) : baseStride;
    const cands = searchBestStampPlacements(engine, stamp, searchCenter, searchR, reserved, {
      ...options,
      stride: effectiveStride,
      existingZones: zoneMap.zones,
      minZoneClearance: clearance,
      hardRunwayReserved: zoneMap.hardReservedRunways,
      excludeRects: allExcludeRects,
    });
    if (cands.length > 0) {
      return {
        candidates: cands,
        achievedClearance: clearance,
        usedRadius: searchR,
      };
    }
    if (clearance === 0 && strips.length > 0) {
      // Last-resort fallback only if the entire island is covered by behind-module strips;
      // NEVER relax `hardSpineRects` (never place any module in the path of the Main Spine!).
      const fallbackCands = searchBestStampPlacements(engine, stamp, searchCenter, searchR, reserved, {
        ...options,
        stride: effectiveStride,
        existingZones: zoneMap.zones,
        minZoneClearance: 0,
        hardRunwayReserved: zoneMap.hardReservedRunways,
        excludeRects: hardOnlyExcludeRects,
      });
      if (fallbackCands.length > 0) {
        return {
          candidates: fallbackCands,
          achievedClearance: 0,
          usedRadius: searchR,
        };
      }
    }
  }

  return {
    candidates: [],
    achievedClearance: 0,
    usedRadius: widestRadius,
  };
}
