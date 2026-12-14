/**
 * Capytorio Map Resource & Factory Search Engine (inspired by Factorio FFF-426).
 *
 * Pure, zero-Three.js search & patch-clustering engine supporting:
 * - Ore patches, oil fields, geysers, scrap, and fluid vents across all 5 Space Age planets
 * - Placed buildings & machines (turrets, beeports, rocket silos, labs, boilers, pumpjacks, etc.)
 * - Assemblers / furnaces / refineries / chemical plants / foundries / biochambers / EM plants
 *   filtered by active recipe or recipe output item
 * - Train stops (by station name) & storage/logistic chests (by stored item)
 * - Live-updating pinned resource patches & buildings (FFF-426)
 */

import {
  CAPYTORIO_MACHINE_SPECS,
  RECIPE_BY_ID,
  getCapytorioItemMeta,
  type CapytorioItemId,
  type CapytorioRecipeId,
} from '../core/CapytorioData';
import {
  expandExternalSearchTerms,
  getExternalSearchAliasText,
} from '../core/CapytorioExternalIdCodec';
import type { CapytorioMachine, CapytorioResourceTile } from '../sim/CapytorioFactoryEngine';
import {
  scanCapytorioChunkResourceSummariesInBounds,
  type CapytorioChunkResourceSummary,
  type CapytorioScannedResourceTile,
} from './CapytorioTerrainGen';
import {
  isSharedCapytorioTerrainWorkerReady,
  queueSharedCapytorioResourceChunkScan,
  subscribeSharedCapytorioResourceScanReady,
} from './CapytorioTerrainWorkerBridge';

export {
  isSharedCapytorioTerrainWorkerReady as isMapSearchWorkerReady,
  subscribeSharedCapytorioResourceScanReady as subscribeMapSearchWorkerReady,
};

export type CapytorioMapSearchCategory = 'all' | 'resource' | 'building' | 'recipe';

export type CapytorioMapSearchResultKind =
  | 'resource'
  | 'building'
  | 'recipe'
  | 'chest_item'
  | 'train_stop';

export interface CapytorioMapSearchResult {
  id: string;
  kind: CapytorioMapSearchResultKind;
  /** Stable grouping key for building, recipe, chest_item, and train_stop results. */
  groupKey?: string;
  title: string;
  subtitle: string;
  itemId?: CapytorioItemId;
  recipeId?: CapytorioRecipeId;
  resourceId?: CapytorioItemId;
  machineId?: number;
  gx: number;
  gz: number;
  radiusTiles: number;
  distanceTiles: number;
  tileCount?: number;
  remainingAmount?: number;
  colorHex: number;
  minGx?: number;
  maxGx?: number;
  minGz?: number;
  maxGz?: number;
}

export type CapytorioMapSearchGroupKind = Exclude<CapytorioMapSearchResultKind, 'resource'>;

export interface CapytorioMapSearchTypeGroup {
  groupKey: string;
  kind: CapytorioMapSearchGroupKind;
  label: string;
  itemId?: CapytorioItemId;
  recipeId?: CapytorioRecipeId;
  colorHex: number;
  /** Exact total count of matching instances across the surface (never truncated by maxResults). */
  totalCount: number;
  /** Best text-match relevance score across instances in this group. */
  bestScore: number;
  /** Nearest matching instance distance in grid tiles. */
  nearestDistanceTiles: number;
  /** Individual matching instances sorted nearest-first (capped at CAPYTORIO_MAP_SEARCH_MAX_HIGHLIGHTS). */
  items: CapytorioMapSearchResult[];
}

export interface CapytorioMapSearchPin {
  id: string;
  kind: CapytorioMapSearchResultKind;
  title: string;
  subtitle: string;
  itemId?: CapytorioItemId;
  recipeId?: CapytorioRecipeId;
  resourceId?: CapytorioItemId;
  machineId?: number;
  gx: number;
  gz: number;
  radiusTiles: number;
  colorHex: number;
  remainingAmount?: number;
  tileCount?: number;
  minGx?: number;
  maxGx?: number;
  minGz?: number;
  maxGz?: number;
  depleted?: boolean;
}

export interface CapytorioMapSearchQuickResource {
  resourceId: CapytorioItemId;
  label: string;
  patchCount: number;
  totalRemaining: number;
  colorHex: number;
}

export type CapytorioMapSearchStopReason = 'result_limit' | 'time_limit';

export interface CapytorioMapSearchResponse {
  query: string;
  category: CapytorioMapSearchCategory;
  scanRadiusTiles: number;
  scanHalfExtentX?: number;
  scanHalfExtentZ?: number;
  autoExpanded?: boolean;
  clampedToLimit?: boolean;
  pendingScanChunks?: number;
  totalScanChunks?: number;
  backgroundWorkerActive?: boolean;
  stoppedReason?: CapytorioMapSearchStopReason;
  missingChunkCoords?: number[];
  centerGx?: number;
  centerGz?: number;
  totalMatched: number;
  results: CapytorioMapSearchResult[];
  /** Grouped building, recipe, chest_item, and train_stop results sorted by relevance then count descending. */
  groups: CapytorioMapSearchTypeGroup[];
  quickResources: CapytorioMapSearchQuickResource[];
}

export interface CapytorioMapSearchHighlight {
  gx: number;
  gz: number;
  radiusTiles: number;
  colorHex: number;
  pinned?: boolean;
}

export interface CapytorioMapSearchEngineLike {
  surfaceId: string;
  machines: Map<string, CapytorioMachine>;
  getResourceAt(gx: number, gz: number): CapytorioResourceTile | null;
  getScannedResourceRemaining?(gx: number, gz: number, baseAmount: number): number;
  getOreRichnessMult?(): number;
  getOreDepletionAdjustmentsSnapshot?(): ReadonlyArray<{
    gx: number;
    gz: number;
    resource: CapytorioItemId;
    deltaAmount: number;
    depleted: boolean;
  }>;
  getMachineFootprint(m: CapytorioMachine): { width: number; height: number };
  getDemoOreOverridesSnapshot?(): ReadonlyArray<{
    gx: number;
    gz: number;
    resource: CapytorioItemId;
    initialAmount: number;
  }>;
  railNetwork?: {
    getAllTrainStops?(): ReadonlyArray<{
      id: number;
      name: string;
      gx: number;
      gz: number;
    }>;
  } | null;
}

export interface CapytorioMapSearchOptions {
  category?: CapytorioMapSearchCategory;
  centerGx?: number;
  centerGz?: number;
  scanRadiusTiles?: number;
  scanHalfExtentX?: number;
  scanHalfExtentZ?: number;
  autoExpanded?: boolean;
  clampedToLimit?: boolean;
  maxNewChunksPerScan?: number;
  maxResults?: number;
  /** Optional override to stop dispatching additional outer chunks early. */
  timeBudgetExceeded?: boolean;
  /** Optional injected tile list for deterministic unit testing without full mapgen scanning. */
  overrideScannedTiles?: ReadonlyArray<CapytorioScannedResourceTile>;
}

export const CAPYTORIO_MAP_SEARCH_MAX_HIGHLIGHTS = 128;
/** High result & 3D highlight capacity for fast in-memory building/recipe searches across large factories. */
export const CAPYTORIO_MAP_SEARCH_MAX_FACTORY_RESULTS = 4_096;
export const CAPYTORIO_MAP_SEARCH_MAX_RENDERED_HIGHLIGHTS = CAPYTORIO_MAP_SEARCH_MAX_FACTORY_RESULTS;
export const CAPYTORIO_MAP_SEARCH_MAX_ALTITUDE_M = 36_000;
export const CAPYTORIO_MAP_SEARCH_MAX_AUTO_EXTENT_TILES = 6_144;
export const CAPYTORIO_MAP_SEARCH_MAX_SCAN_CHUNKS = 49_152;
export const CAPYTORIO_MAP_SEARCH_MAX_SCAN_MS = 5_000;

export interface CapytorioVisibleMapSearchBounds {
  halfExtentX: number;
  halfExtentZ: number;
  effectiveRadiusTiles: number;
  autoExpanded: boolean;
  clampedToLimit: boolean;
}

export interface CapytorioMapSearchViewportInfo extends CapytorioVisibleMapSearchBounds {
  centerGx: number;
  centerGz: number;
  altitudeRadius?: number;
  factoryRevision?: number;
}

/**
 * Computes the rectangular map search half-extents (in grid tiles) required to cover the entire
 * visible camera frustum on the ground plane, never shrinking below `minRadiusTiles`.
 * Always covers the visible map extents up to orbital overview handoff; background scanning
 * runs until the entire visible map has been searched or `CAPYTORIO_MAP_SEARCH_MAX_HIGHLIGHTS`
 * resource matches have been found.
 */
export function computeVisibleMapSearchBounds(
  altitudeRadius: number,
  fovDeg: number,
  aspect: number,
  pitchRad: number,
  minRadiusTiles: number = 192,
  tileSizeM: number = 2.5
): CapytorioVisibleMapSearchBounds {
  const safeMinR = Math.max(
    32,
    Math.min(
      CAPYTORIO_MAP_SEARCH_MAX_AUTO_EXTENT_TILES,
      Math.round(Number.isFinite(minRadiusTiles) ? minRadiusTiles : 192)
    )
  );
  const safeAlt = Number.isFinite(altitudeRadius) ? Math.max(10, altitudeRadius) : 26;
  const safeFov = Number.isFinite(fovDeg) && fovDeg > 5 && fovDeg < 140 ? fovDeg : 58;
  const safeAspect = Number.isFinite(aspect) && aspect > 0.2 && aspect < 5 ? aspect : 16 / 9;
  const safePitch = Number.isFinite(pitchRad)
    ? Math.max(0.45, Math.min(Math.PI * 0.5, pitchRad))
    : (68 * Math.PI) / 180;
  const safeTileSize = Number.isFinite(tileSizeM) && tileSizeM > 0 ? tileSizeM : 2.5;

  const halfHeightM =
    (safeAlt * Math.tan((safeFov * Math.PI) / 360)) / Math.max(0.5, Math.sin(safePitch));
  const halfWidthM = halfHeightM * safeAspect;

  // Add 14% edge padding so patches right along the screen border are always included
  const rawHalfX = Math.ceil((halfWidthM * 1.14) / safeTileSize);
  const rawHalfZ = Math.ceil((halfHeightM * 1.14) / safeTileSize);

  let clampedToLimit =
    rawHalfX > CAPYTORIO_MAP_SEARCH_MAX_AUTO_EXTENT_TILES ||
    rawHalfZ > CAPYTORIO_MAP_SEARCH_MAX_AUTO_EXTENT_TILES;
  let halfX = Math.max(safeMinR, Math.min(CAPYTORIO_MAP_SEARCH_MAX_AUTO_EXTENT_TILES, rawHalfX));
  let halfZ = Math.max(safeMinR, Math.min(CAPYTORIO_MAP_SEARCH_MAX_AUTO_EXTENT_TILES, rawHalfZ));

  // Enforce high sanity ceiling while preserving viewport aspect ratio
  const chunksX = Math.ceil((halfX * 2) / 32) + 1;
  const chunksZ = Math.ceil((halfZ * 2) / 32) + 1;
  if (chunksX * chunksZ > CAPYTORIO_MAP_SEARCH_MAX_SCAN_CHUNKS) {
    const scale = Math.sqrt(CAPYTORIO_MAP_SEARCH_MAX_SCAN_CHUNKS / (chunksX * chunksZ));
    halfX = Math.max(safeMinR, Math.floor(halfX * scale) - 16);
    halfZ = Math.max(safeMinR, Math.floor(halfZ * scale) - 16);
    clampedToLimit = true;
  }

  return {
    halfExtentX: halfX,
    halfExtentZ: halfZ,
    effectiveRadiusTiles: Math.max(halfX, halfZ),
    autoExpanded: halfX > safeMinR || halfZ > safeMinR,
    clampedToLimit,
  };
}

export interface MapSearchHighlightVisualMetrics {
  visible: boolean;
  ringRadiusM: number;
  haloRadiusM: number;
  coreRadiusM: number;
  beaconWidthM: number;
  beaconHeightM: number;
  elevationYM: number;
  ringOpacity?: number;
  haloOpacity?: number;
}

/**
 * Pure, zero-allocation visual scaling math for static hollow 3D map search circles across all
 * camera zoom altitudes (ground close-up through 36 km planetary map overview).
 * Renders crisp non-pulsing hollow circles with zero center spikes: compact, thin, and
 * semi-transparent when zoomed in close over buildings so structures remain clearly visible,
 * smoothly becoming bold and vivid at regional map overview zoom for ore and Crude Oil fields,
 * and gently tapering screen-space circle size at far orbital zoom.
 */
export function computeMapSearchHighlightVisualMetrics(
  radiusTiles: number,
  altitudeRadius: number,
  pinned: boolean,
  _timeSec: number,
  tileSizeM: number,
  out: MapSearchHighlightVisualMetrics
): MapSearchHighlightVisualMetrics {
  const safeAlt = Number.isFinite(altitudeRadius) ? Math.max(1, altitudeRadius) : 26;
  if (safeAlt > CAPYTORIO_MAP_SEARCH_MAX_ALTITUDE_M) {
    out.visible = false;
    out.ringRadiusM = 0;
    out.haloRadiusM = 0;
    out.coreRadiusM = 0;
    out.beaconWidthM = 0;
    out.beaconHeightM = 0;
    out.elevationYM = 0.35;
    out.ringOpacity = 0;
    out.haloOpacity = 0;
    return out;
  }

  const safeRadiusTiles = Number.isFinite(radiusTiles) ? Math.max(0.6, radiusTiles) : 1.0;
  const safeTileSize = Number.isFinite(tileSizeM) && tileSizeM > 0 ? tileSizeM : 2.5;

  // Compact footprint-encircling radius close-up so buildings remain clear inside a noticeable ring
  const patchRadiusM = Math.max(1.55, safeRadiusTiles * safeTileSize * 0.9);
  // Smooth transition from translucent close-up factory framing (<=85m) to vivid map overview (>=240m)
  const mapOverviewT = safeAlt <= 85 ? 0 : Math.min(1, (safeAlt - 85) / (240 - 85));
  // Gently taper screen-space angular size from 1.0x at <=600m down to 0.56x at >=12km
  // so zoomed-out circles stay compact without overlapping while growing monotonically in world meters.
  const farZoomT =
    safeAlt <= 600
      ? 0
      : Math.min(1, Math.log10(safeAlt / 600) / Math.log10(12_000 / 600));
  const angularScale = 1.0 - 0.44 * farZoomT;
  const screenRadiusFrac =
    (pinned ? 0.011 : 0.0078) + mapOverviewT * (pinned ? 0.0025 : 0.0027);
  const minScreenRadiusM = safeAlt * screenRadiusFrac * angularScale;
  const ringRadiusM = Math.max(patchRadiusM, minScreenRadiusM);

  out.visible = true;
  out.ringRadiusM = ringRadiusM;
  out.haloRadiusM = ringRadiusM;
  out.coreRadiusM = 0;
  // Center spikes permanently removed so buildings and patches inside circles are never obstructed
  out.beaconHeightM = 0;
  out.beaconWidthM = 0;
  // Noticeable yet translucent close-up over buildings (~0.72 ring / ~0.58 rim), bold & vivid zoomed out
  out.ringOpacity = pinned ? 0.88 + mapOverviewT * 0.12 : 0.72 + mapOverviewT * 0.26;
  out.haloOpacity = pinned ? 0.74 + mapOverviewT * 0.21 : 0.58 + mapOverviewT * 0.34;
  // Anchored cleanly near ground so depthTest:false circles suffer zero oblique parallax drift
  out.elevationYM = 0.35;
  return out;
}

const RESOURCE_ACCENT_HEX: Readonly<Record<string, number>> = {
  iron_ore: 0x60a5fa,
  copper_ore: 0xfb923c,
  coal: 0x94a3b8,
  stone: 0xd6d3d1,
  uranium_ore: 0x84cc16,
  crude_oil: 0xf02eff,
  calcite: 0xf1f5f9,
  tungsten_ore: 0xa78bfa,
  sulfuric_acid: 0xfacc15,
  scrap: 0xf472b6,
  lithium_brine: 0x22d3ee,
  fluorine: 0x34d399,
};

const FLUID_SPOT_RESOURCES = new Set<string>([
  'crude_oil',
  'sulfuric_acid',
  'lithium_brine',
  'fluorine',
]);

export function getMapSearchResourceColorHex(resourceId: CapytorioItemId): number {
  return RESOURCE_ACCENT_HEX[resourceId] ?? 0x38bdf8;
}

export function formatCompactResourceAmount(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return '0';
  if (amount >= 1_000_000) return `${(amount / 1_000_000).toFixed(2)}M`;
  if (amount >= 10_000) return `${Math.round(amount / 1_000)}k`;
  if (amount >= 1_000) return `${(amount / 1_000).toFixed(1)}k`;
  return String(Math.round(amount));
}

function normalizeQuery(raw: string): string {
  return raw.trim().toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
}

function scoreTextMatch(queryNorm: string, ...haystacks: Array<string | undefined | null>): number {
  if (!queryNorm) return 1;
  const queryTerms = expandExternalSearchTerms(queryNorm);
  let best = 0;
  for (let qi = 0; qi < queryTerms.length; qi++) {
    const term = queryTerms[qi];
    const tokens = term.includes(' ') ? term.split(' ') : null;
    for (let i = 0; i < haystacks.length; i++) {
      const raw = haystacks[i];
      if (!raw) continue;
      const h = normalizeQuery(raw);
      if (!h) continue;
      if (h === term) return 4;
      if (h.startsWith(term)) {
        if (best < 3) best = 3;
        continue;
      }
      if (h.includes(term)) {
        if (best < 2) best = 2;
        continue;
      }
      if (tokens) {
        let allMatch = true;
        for (let t = 0; t < tokens.length; t++) {
          if (!h.includes(tokens[t])) {
            allMatch = false;
            break;
          }
        }
        if (allMatch && best < 1.5) best = 1.5;
      }
    }
  }
  return best;
}

interface ClusteredResourcePatch {
  resourceId: CapytorioItemId;
  gx: number;
  gz: number;
  minGx: number;
  maxGx: number;
  minGz: number;
  maxGz: number;
  tileCount: number;
  remainingAmount: number;
  radiusTiles: number;
}

const TILE_KEY_BIAS = 1_048_576;
const TILE_KEY_STRIDE = 2_097_152;

function packTileIntKey(gx: number, gz: number): number {
  return (gx + TILE_KEY_BIAS) * TILE_KEY_STRIDE + (gz + TILE_KEY_BIAS);
}

const CELL_KEY_BIAS = 65_536;
const CELL_KEY_STRIDE = 131_072;

function packCellIntKey(cx: number, cz: number): number {
  return (cx + CELL_KEY_BIAS) * CELL_KEY_STRIDE + (cz + CELL_KEY_BIAS);
}

/**
 * Groups scanned resource tiles into contiguous patches (using a wider merge radius for spaced
 * fluid geysers/oil fields) and computes live remaining ore via `engine.getResourceAt`.
 * Uses packed safe-integer tile keys with zero string allocations.
 */
export function clusterScannedResourcePatches(
  engine: CapytorioMapSearchEngineLike,
  scannedTiles: ReadonlyArray<CapytorioScannedResourceTile>
): ClusteredResourcePatch[] {
  // Deduplicate and resolve live remaining amounts (including depleted tiles and demo overrides)
  const tileMapByResource = new Map<
    CapytorioItemId,
    Map<number, { gx: number; gz: number; remaining: number }>
  >();

  const fastRemaining =
    typeof engine.getScannedResourceRemaining === 'function'
      ? engine.getScannedResourceRemaining.bind(engine)
      : null;

  const registerTile = (
    gx: number,
    gz: number,
    fallbackRes: CapytorioItemId,
    baseAmount?: number
  ): void => {
    let resId: CapytorioItemId;
    let remaining: number;
    if (fastRemaining && baseAmount !== undefined) {
      remaining = fastRemaining(gx, gz, baseAmount);
      if (remaining <= 0) return;
      resId = fallbackRes;
    } else {
      const live = engine.getResourceAt(gx, gz);
      if (!live || live.richness <= 0) return;
      resId = live.resource || fallbackRes;
      remaining = live.richness;
    }
    let bucket = tileMapByResource.get(resId);
    if (!bucket) {
      bucket = new Map();
      tileMapByResource.set(resId, bucket);
    }
    const key = packTileIntKey(gx, gz);
    if (!bucket.has(key)) {
      bucket.set(key, { gx, gz, remaining });
    }
  };

  for (let i = 0; i < scannedTiles.length; i++) {
    const t = scannedTiles[i];
    registerTile(t.gx, t.gz, t.resource, t.baseAmount);
  }
  const overrides = engine.getDemoOreOverridesSnapshot?.();
  if (overrides) {
    for (let i = 0; i < overrides.length; i++) {
      const o = overrides[i];
      registerTile(o.gx, o.gz, o.resource, o.initialAmount);
    }
  }

  const patches: ClusteredResourcePatch[] = [];

  for (const [resourceId, bucket] of tileMapByResource) {
    const isFluidSpot = FLUID_SPOT_RESOURCES.has(resourceId);
    const mergeRadius = isFluidSpot ? 24 : 2;

    if (isFluidSpot) {
      // Oil / geyser fields are sparse points: group nearby wells in the same field under one circle
      const allEntries = Array.from(bucket.values());
      const visitedIdx = new Uint8Array(allEntries.length);
      const queue: number[] = [];
      for (let i = 0; i < allEntries.length; i++) {
        if (visitedIdx[i]) continue;
        visitedIdx[i] = 1;
        queue.length = 0;
        queue.push(i);
        let totalAmt = 0;
        let count = 0;
        let minGx = Infinity;
        let maxGx = -Infinity;
        let minGz = Infinity;
        let maxGz = -Infinity;

        while (queue.length > 0) {
          const curIdx = queue.pop()!;
          const cur = allEntries[curIdx];
          totalAmt += cur.remaining;
          count++;
          if (cur.gx < minGx) minGx = cur.gx;
          if (cur.gx > maxGx) maxGx = cur.gx;
          if (cur.gz < minGz) minGz = cur.gz;
          if (cur.gz > maxGz) maxGz = cur.gz;

          for (let j = 0; j < allEntries.length; j++) {
            if (visitedIdx[j]) continue;
            const cand = allEntries[j];
            const dx = cand.gx - cur.gx;
            const dz = cand.gz - cur.gz;
            if (dx * dx + dz * dz <= mergeRadius * mergeRadius) {
              visitedIdx[j] = 1;
              queue.push(j);
            }
          }
        }
        const halfSpanX = (maxGx - minGx) * 0.5;
        const halfSpanZ = (maxGz - minGz) * 0.5;
        const enclosingRadius = Math.hypot(halfSpanX, halfSpanZ) + 2.5;
        patches.push({
          resourceId,
          gx: Math.round((minGx + maxGx) * 0.5),
          gz: Math.round((minGz + maxGz) * 0.5),
          minGx,
          maxGx,
          minGz,
          maxGz,
          tileCount: count,
          remainingAmount: Math.round(totalAmt),
          radiusTiles: Math.max(3.5, enclosingRadius),
        });
      }
      continue;
    }

    // Solid ore / scrap / calcite patches: O(N) integer-keyed grid-neighbor BFS flood-fill
    const visited = new Set<number>();
    const queue: Array<{ gx: number; gz: number; remaining: number }> = [];
    for (const [startKey, startTile] of bucket) {
      if (visited.has(startKey)) continue;
      visited.add(startKey);
      queue.length = 0;
      queue.push(startTile);

      let sumGx = 0;
      let sumGz = 0;
      let totalAmt = 0;
      let count = 0;
      let minGx = Infinity;
      let maxGx = -Infinity;
      let minGz = Infinity;
      let maxGz = -Infinity;

      while (queue.length > 0) {
        const cur = queue.pop()!;
        sumGx += cur.gx;
        sumGz += cur.gz;
        totalAmt += cur.remaining;
        count++;
        if (cur.gx < minGx) minGx = cur.gx;
        if (cur.gx > maxGx) maxGx = cur.gx;
        if (cur.gz < minGz) minGz = cur.gz;
        if (cur.gz > maxGz) maxGz = cur.gz;

        for (let dz = -mergeRadius; dz <= mergeRadius; dz++) {
          for (let dx = -mergeRadius; dx <= mergeRadius; dx++) {
            if (dx === 0 && dz === 0) continue;
            const nk = packTileIntKey(cur.gx + dx, cur.gz + dz);
            if (visited.has(nk)) continue;
            const neighbor = bucket.get(nk);
            if (neighbor) {
              visited.add(nk);
              queue.push(neighbor);
            }
          }
        }
      }

      const span = Math.max(maxGx - minGx + 1, maxGz - minGz + 1);
      patches.push({
        resourceId,
        gx: Math.round(sumGx / count),
        gz: Math.round(sumGz / count),
        minGx,
        maxGx,
        minGz,
        maxGz,
        tileCount: count,
        remainingAmount: Math.round(totalAmt),
        radiusTiles: Math.max(2.2, span * 0.55),
      });
    }
  }

  return patches;
}

/**
 * Fast O(K) cross-chunk merger for pre-clustered per-chunk resource summaries.
 * Replaces per-tile string-keyed BFS (~160k tiles / ~4M strings) with integer-keyed spatial cells
 * and Int32Array Union-Find over ~1-3 summaries per non-empty chunk (<1 ms even at 12km altitude).
 */
export function mergeChunkResourceSummaries(
  engine: CapytorioMapSearchEngineLike,
  chunkSummaries: ReadonlyArray<CapytorioChunkResourceSummary>
): ClusteredResourcePatch[] {
  const richnessMult =
    typeof engine.getOreRichnessMult === 'function' ? engine.getOreRichnessMult() : 1;
  const byResource = new Map<CapytorioItemId, CapytorioChunkResourceSummary[]>();

  for (let i = 0; i < chunkSummaries.length; i++) {
    const s = chunkSummaries[i];
    let list = byResource.get(s.resource);
    if (!list) {
      list = [];
      byResource.set(s.resource, list);
    }
    list.push(s);
  }

  const demoOverrides = engine.getDemoOreOverridesSnapshot?.();
  if (demoOverrides && demoOverrides.length > 0) {
    for (let i = 0; i < demoOverrides.length; i++) {
      const o = demoOverrides[i];
      if (o.initialAmount <= 0) continue;
      let list = byResource.get(o.resource);
      if (!list) {
        list = [];
        byResource.set(o.resource, list);
      }
      list.push({
        resource: o.resource,
        minGx: o.gx,
        maxGx: o.gx,
        minGz: o.gz,
        maxGz: o.gz,
        sumGx: o.gx,
        sumGz: o.gz,
        tileCount: 1,
        totalBaseAmount: o.initialAmount,
      });
    }
  }

  const patches: ClusteredResourcePatch[] = [];

  for (const [resourceId, items] of byResource) {
    const n = items.length;
    if (n === 0) continue;
    const isFluidSpot = FLUID_SPOT_RESOURCES.has(resourceId);
    const mergeRadius = isFluidSpot ? 24 : 2;
    const mergeRadiusSq = mergeRadius * mergeRadius;
    const cellSize = isFluidSpot ? 24 : 32;

    const parent = new Int32Array(n);
    for (let i = 0; i < n; i++) parent[i] = i;

    const find = (x: number): number => {
      let root = x;
      while (parent[root] !== root) root = parent[root];
      while (parent[x] !== root) {
        const next = parent[x];
        parent[x] = root;
        x = next;
      }
      return root;
    };

    const union = (a: number, b: number): void => {
      const ra = find(a);
      const rb = find(b);
      if (ra !== rb) parent[rb] = ra;
    };

    const grid = new Map<number, number[]>();
    for (let i = 0; i < n; i++) {
      const s = items[i];
      const cx = Math.floor(s.minGx / cellSize);
      const cz = Math.floor(s.minGz / cellSize);
      const cKey = packCellIntKey(cx, cz);
      let cell = grid.get(cKey);
      if (!cell) {
        cell = [i];
        grid.set(cKey, cell);
      } else {
        cell.push(i);
      }
    }

    for (let i = 0; i < n; i++) {
      const a = items[i];
      const cx = Math.floor(a.minGx / cellSize);
      const cz = Math.floor(a.minGz / cellSize);
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          const cell = grid.get(packCellIntKey(cx + dx, cz + dz));
          if (!cell) continue;
          for (let k = 0; k < cell.length; k++) {
            const j = cell[k];
            if (j <= i) continue;
            const b = items[j];
            if (isFluidSpot) {
              const ddx = a.minGx - b.minGx;
              const ddz = a.minGz - b.minGz;
              if (ddx * ddx + ddz * ddz <= mergeRadiusSq) {
                union(i, j);
              }
            } else if (
              a.minGx - mergeRadius <= b.maxGx &&
              b.minGx - mergeRadius <= a.maxGx &&
              a.minGz - mergeRadius <= b.maxGz &&
              b.minGz - mergeRadius <= a.maxGz
            ) {
              union(i, j);
            }
          }
        }
      }
    }

    // Aggregate merged Union-Find roots into ClusteredResourcePatch records
    const aggByRoot = new Map<
      number,
      {
        minGx: number;
        maxGx: number;
        minGz: number;
        maxGz: number;
        sumGx: number;
        sumGz: number;
        tileCount: number;
        totalBaseAmount: number;
      }
    >();
    for (let i = 0; i < n; i++) {
      const root = find(i);
      const s = items[i];
      let acc = aggByRoot.get(root);
      if (!acc) {
        acc = {
          minGx: s.minGx,
          maxGx: s.maxGx,
          minGz: s.minGz,
          maxGz: s.maxGz,
          sumGx: s.sumGx,
          sumGz: s.sumGz,
          tileCount: s.tileCount,
          totalBaseAmount: s.totalBaseAmount,
        };
        aggByRoot.set(root, acc);
      } else {
        if (s.minGx < acc.minGx) acc.minGx = s.minGx;
        if (s.maxGx > acc.maxGx) acc.maxGx = s.maxGx;
        if (s.minGz < acc.minGz) acc.minGz = s.minGz;
        if (s.maxGz > acc.maxGz) acc.maxGz = s.maxGz;
        acc.sumGx += s.sumGx;
        acc.sumGz += s.sumGz;
        acc.tileCount += s.tileCount;
        acc.totalBaseAmount += s.totalBaseAmount;
      }
    }

    for (const acc of aggByRoot.values()) {
      const remainingAmount = Math.max(0, Math.round(acc.totalBaseAmount * richnessMult));
      if (remainingAmount <= 0 || acc.tileCount <= 0) continue;
      if (isFluidSpot) {
        const halfSpanX = (acc.maxGx - acc.minGx) * 0.5;
        const halfSpanZ = (acc.maxGz - acc.minGz) * 0.5;
        const enclosingRadius = Math.hypot(halfSpanX, halfSpanZ) + 2.5;
        patches.push({
          resourceId,
          gx: Math.round((acc.minGx + acc.maxGx) * 0.5),
          gz: Math.round((acc.minGz + acc.maxGz) * 0.5),
          minGx: acc.minGx,
          maxGx: acc.maxGx,
          minGz: acc.minGz,
          maxGz: acc.maxGz,
          tileCount: acc.tileCount,
          remainingAmount,
          radiusTiles: Math.max(3.5, enclosingRadius),
        });
      } else {
        const span = Math.max(acc.maxGx - acc.minGx + 1, acc.maxGz - acc.minGz + 1);
        patches.push({
          resourceId,
          gx: Math.round(acc.sumGx / acc.tileCount),
          gz: Math.round(acc.sumGz / acc.tileCount),
          minGx: acc.minGx,
          maxGx: acc.maxGx,
          minGz: acc.minGz,
          maxGz: acc.maxGz,
          tileCount: acc.tileCount,
          remainingAmount,
          radiusTiles: Math.max(2.2, span * 0.55),
        });
      }
    }
  }

  // Apply exact live mining depletion in O(minedTiles) instead of checking 100k+ unmined tiles
  const depletions = engine.getOreDepletionAdjustmentsSnapshot?.();
  if (depletions && depletions.length > 0) {
    for (let i = 0; i < depletions.length; i++) {
      const d = depletions[i];
      for (let pIdx = 0; pIdx < patches.length; pIdx++) {
        const p = patches[pIdx];
        if (
          p.resourceId === d.resource &&
          d.gx >= p.minGx &&
          d.gx <= p.maxGx &&
          d.gz >= p.minGz &&
          d.gz <= p.maxGz
        ) {
          p.remainingAmount = Math.max(0, p.remainingAmount + d.deltaAmount);
          if (d.depleted && p.tileCount > 0) {
            p.tileCount -= 1;
          }
          break;
        }
      }
    }
    let writeIdx = 0;
    for (let i = 0; i < patches.length; i++) {
      const p = patches[i];
      if (p.remainingAmount > 0 && p.tileCount > 0) {
        patches[writeIdx++] = p;
      }
    }
    patches.length = writeIdx;
  }

  return patches;
}

/**
 * Searches the active Capytorio surface for resource patches (ore, oil, vents, scrap),
 * placed buildings, assemblers/crafters with active recipes, train stops, and chest contents.
 */
export function searchCapytorioMap(
  engine: CapytorioMapSearchEngineLike,
  rawQuery: string,
  options: CapytorioMapSearchOptions = {}
): CapytorioMapSearchResponse {
  const queryNorm = normalizeQuery(rawQuery);
  const category: CapytorioMapSearchCategory = options.category ?? 'all';
  const centerGx = Math.round(options.centerGx ?? 0);
  const centerGz = Math.round(options.centerGz ?? 0);
  const baseScanRadius = Math.max(
    32,
    Math.min(CAPYTORIO_MAP_SEARCH_MAX_AUTO_EXTENT_TILES, Math.round(options.scanRadiusTiles ?? 192))
  );
  const scanHalfExtentX = Math.max(
    32,
    Math.min(
      CAPYTORIO_MAP_SEARCH_MAX_AUTO_EXTENT_TILES,
      Math.round(options.scanHalfExtentX ?? baseScanRadius)
    )
  );
  const scanHalfExtentZ = Math.max(
    32,
    Math.min(
      CAPYTORIO_MAP_SEARCH_MAX_AUTO_EXTENT_TILES,
      Math.round(options.scanHalfExtentZ ?? baseScanRadius)
    )
  );
  const scanRadiusTiles = Math.max(baseScanRadius, scanHalfExtentX, scanHalfExtentZ);
  const isFactoryOnlyCategory = category === 'building' || category === 'recipe';
  const maxAllowedResults =
    category === 'resource'
      ? CAPYTORIO_MAP_SEARCH_MAX_HIGHLIGHTS
      : CAPYTORIO_MAP_SEARCH_MAX_FACTORY_RESULTS;
  const defaultMaxResults = isFactoryOnlyCategory
    ? CAPYTORIO_MAP_SEARCH_MAX_FACTORY_RESULTS
    : 48;
  const maxResults = Math.max(
    8,
    Math.min(maxAllowedResults, Math.round(options.maxResults ?? defaultMaxResults))
  );

  const isSpacePlatform = engine.surfaceId.startsWith('space_platform');
  let pendingScanChunks = 0;
  let totalScanChunks = 0;
  let missingChunkCoords: number[] = [];
  let patches: ClusteredResourcePatch[];
  if (isSpacePlatform || isFactoryOnlyCategory) {
    // Pure in-memory machine/recipe search skips terrain chunk scanning for instant (<1 ms) updates
    patches = [];
  } else if (options.overrideScannedTiles) {
    patches = clusterScannedResourcePatches(engine, options.overrideScannedTiles);
  } else {
    const scanRes = scanCapytorioChunkResourceSummariesInBounds(
      centerGx,
      centerGz,
      scanHalfExtentX,
      scanHalfExtentZ,
      options.maxNewChunksPerScan ?? Infinity
    );
    pendingScanChunks = scanRes.pendingChunks;
    totalScanChunks = scanRes.totalChunks;
    missingChunkCoords = scanRes.missingChunkCoords;
    patches = mergeChunkResourceSummaries(engine, scanRes.summaries);
  }

  // Build quick-pick resource summary for the active planet
  const quickMap = new Map<CapytorioItemId, CapytorioMapSearchQuickResource>();
  for (let i = 0; i < patches.length; i++) {
    const p = patches[i];
    const existing = quickMap.get(p.resourceId);
    if (existing) {
      existing.patchCount += 1;
      existing.totalRemaining += p.remainingAmount;
    } else {
      const meta = getCapytorioItemMeta(p.resourceId);
      quickMap.set(p.resourceId, {
        resourceId: p.resourceId,
        label: meta.name,
        patchCount: 1,
        totalRemaining: p.remainingAmount,
        colorHex: getMapSearchResourceColorHex(p.resourceId),
      });
    }
  }
  const quickResources = Array.from(quickMap.values()).sort((a, b) =>
    a.label.localeCompare(b.label)
  );

  const scored: Array<{ score: number; result: CapytorioMapSearchResult }> = [];
  const groupMap = new Map<string, CapytorioMapSearchTypeGroup>();
  let resourceMatchedCount = 0;

  const recordGroupItem = (
    groupKey: string,
    kind: CapytorioMapSearchGroupKind,
    label: string,
    rawScore: number,
    result: CapytorioMapSearchResult
  ): void => {
    const existing = groupMap.get(groupKey);
    if (existing) {
      existing.totalCount += 1;
      if (rawScore > existing.bestScore) existing.bestScore = rawScore;
      if (result.distanceTiles < existing.nearestDistanceTiles) {
        existing.nearestDistanceTiles = result.distanceTiles;
      }
      existing.items.push(result);
    } else {
      groupMap.set(groupKey, {
        groupKey,
        kind,
        label,
        itemId: result.itemId,
        recipeId: result.recipeId,
        colorHex: result.colorHex,
        totalCount: 1,
        bestScore: rawScore,
        nearestDistanceTiles: result.distanceTiles,
        items: [result],
      });
    }
  };

  // 1. Resource Patches (Ore, Oil, Scrap, Geysers, Vents)
  if (category === 'all' || category === 'resource') {
    for (let i = 0; i < patches.length; i++) {
      const p = patches[i];
      const meta = getCapytorioItemMeta(p.resourceId);
      const isFluid = FLUID_SPOT_RESOURCES.has(p.resourceId);
      const extraKeywords = isFluid
        ? p.resourceId === 'crude_oil'
          ? 'oil patch pumpjack fluid'
          : 'geyser vent fluid pumpjack'
        : 'ore patch mineral deposit resource';
      const matchScore = scoreTextMatch(
        queryNorm,
        meta.name,
        p.resourceId,
        getExternalSearchAliasText(p.resourceId),
        extraKeywords
      );
      if (matchScore <= 0) continue;

      const dist = Math.round(Math.hypot(p.gx - centerGx, p.gz - centerGz));
      const subtitle = isFluid
        ? `${p.tileCount} spot${p.tileCount === 1 ? '' : 's'} · ${formatCompactResourceAmount(p.remainingAmount)} yield`
        : `${formatCompactResourceAmount(p.remainingAmount)} left · ${p.tileCount} tiles`;

      resourceMatchedCount++;
      scored.push({
        score: matchScore + (queryNorm ? 0.25 : 0),
        result: {
          id: `res:${p.resourceId}:${p.gx},${p.gz}`,
          kind: 'resource',
          title: meta.name,
          subtitle,
          itemId: p.resourceId,
          resourceId: p.resourceId,
          gx: p.gx,
          gz: p.gz,
          radiusTiles: p.radiusTiles,
          distanceTiles: dist,
          tileCount: p.tileCount,
          remainingAmount: p.remainingAmount,
          colorHex: getMapSearchResourceColorHex(p.resourceId),
          minGx: p.minGx,
          maxGx: p.maxGx,
          minGz: p.minGz,
          maxGz: p.maxGz,
        },
      });
    }
  }

  // 2. Placed Buildings, Assemblers/Crafters with Active Recipe & Chest Contents
  if (category === 'all' || category === 'building' || category === 'recipe') {
    for (const m of engine.machines.values()) {
      const fp = engine.getMachineFootprint(m);
      const cx = Math.round(m.gx + (fp.width - 1) * 0.5);
      const cz = Math.round(m.gz + (fp.height - 1) * 0.5);
      const dist = Math.round(Math.hypot(cx - centerGx, cz - centerGz));
      const variantId = m.variantItemId;
      const itemMeta = variantId ? getCapytorioItemMeta(variantId) : null;
      const spec = CAPYTORIO_MACHINE_SPECS[m.type];
      const machineLabel = itemMeta?.name ?? spec?.name ?? m.type;
      const activeRecipe = m.recipeId ? RECIPE_BY_ID.get(m.recipeId) : null;
      const activeOutputMeta = activeRecipe ? getCapytorioItemMeta(activeRecipe.result) : null;

      // Active recipe search (assemblers, furnaces, refineries, chem plants, foundries, biochambers, EM plants)
      if (activeRecipe && (category === 'all' || category === 'recipe')) {
        const recipeScore = scoreTextMatch(
          queryNorm,
          activeRecipe.name,
          activeRecipe.id,
          getExternalSearchAliasText(activeRecipe.id),
          activeOutputMeta?.name,
          activeRecipe.result,
          getExternalSearchAliasText(activeRecipe.result),
          `${machineLabel} ${activeRecipe.name}`,
          'recipe crafting active'
        );
        if (recipeScore > 0) {
          const groupKey = `rec:${activeRecipe.id}`;
          const recResult: CapytorioMapSearchResult = {
            id: `rec:${m.id}`,
            kind: 'recipe',
            groupKey,
            title: activeRecipe.name,
            subtitle: `${machineLabel} at (${cx}, ${cz})`,
            itemId: activeRecipe.result,
            recipeId: activeRecipe.id,
            machineId: m.id,
            gx: cx,
            gz: cz,
            radiusTiles: Math.max(0.8, Math.max(fp.width, fp.height) * 0.58),
            distanceTiles: dist,
            colorHex: 0x38bdf8,
          };
          scored.push({
            score: recipeScore + 0.15,
            result: recResult,
          });
          recordGroupItem(groupKey, 'recipe', activeRecipe.name, recipeScore, recResult);
        }
      }

      // Building search (skip individual belts/pipes unless explicitly queried to keep empty-query view clean)
      if (category === 'all' || category === 'building') {
        const isBulkConnector =
          m.type === 'belt' ||
          m.variantItemId === 'pipe' ||
          m.variantItemId === 'stone_wall';
        if (!queryNorm && isBulkConnector) {
          // Don't flood empty search with hundreds of belt tiles
        } else {
          const buildingScore = scoreTextMatch(
            queryNorm,
            machineLabel,
            variantId,
            variantId ? getExternalSearchAliasText(variantId) : undefined,
            m.type,
            spec?.shortName,
            activeRecipe?.name,
            activeRecipe ? getExternalSearchAliasText(activeRecipe.id) : undefined,
            m.depleted ? 'depleted' : undefined
          );
          if (buildingScore > 0) {
            const subParts: string[] = [];
            if (activeRecipe) subParts.push(`Crafting ${activeRecipe.name}`);
            if (m.depleted) subParts.push('Depleted');
            if ((m.powerSatisfaction01 ?? 1) < 0.1 && (m.type === 'assembler' || m.type === 'lab')) {
              subParts.push('Low power');
            }
            if (subParts.length === 0) subParts.push(`(${cx}, ${cz})`);
            const groupKey = `bld:${variantId ?? m.type}`;
            const bldResult: CapytorioMapSearchResult = {
              id: `bld:${m.id}`,
              kind: 'building',
              groupKey,
              title: machineLabel,
              subtitle: subParts.join(' · '),
              itemId: variantId,
              recipeId: m.recipeId,
              machineId: m.id,
              gx: cx,
              gz: cz,
              radiusTiles: Math.max(0.76, Math.max(fp.width, fp.height) * 0.56),
              distanceTiles: dist,
              colorHex: 0xf59e0b,
            };
            scored.push({
              score: buildingScore,
              result: bldResult,
            });
            recordGroupItem(groupKey, 'building', machineLabel, buildingScore, bldResult);
          }
        }
      }

      // Storage / Logistic chest contents search when user enters a query
      if (queryNorm && (category === 'all' || category === 'building') && m.type === 'chest') {
        let bestChestScore = 0;
        let matchedItem: CapytorioItemId | null = null;
        let matchedQty = 0;
        for (const k in m.outputBuffer) {
          const qty = m.outputBuffer[k as CapytorioItemId] ?? 0;
          if (qty <= 0) continue;
          const storedId = k as CapytorioItemId;
          const storedMeta = getCapytorioItemMeta(storedId);
          const s = scoreTextMatch(
            queryNorm,
            storedMeta.name,
            storedId,
            getExternalSearchAliasText(storedId)
          );
          if (s > bestChestScore) {
            bestChestScore = s;
            matchedItem = storedId;
            matchedQty = qty;
          }
        }
        if (bestChestScore > 0 && matchedItem) {
          const storedMeta = getCapytorioItemMeta(matchedItem);
          const groupKey = `chest:${matchedItem}`;
          const chestResult: CapytorioMapSearchResult = {
            id: `chest:${m.id}:${matchedItem}`,
            kind: 'chest_item',
            groupKey,
            title: `${storedMeta.name} (${formatCompactResourceAmount(matchedQty)})`,
            subtitle: `${machineLabel} at (${cx}, ${cz})`,
            itemId: matchedItem,
            machineId: m.id,
            gx: cx,
            gz: cz,
            radiusTiles: 0.8,
            distanceTiles: dist,
            remainingAmount: matchedQty,
            colorHex: 0x22c55e,
          };
          scored.push({
            score: bestChestScore - 0.1,
            result: chestResult,
          });
          recordGroupItem(
            groupKey,
            'chest_item',
            `${storedMeta.name} (Chests)`,
            bestChestScore,
            chestResult
          );
        }
      }
    }
  }

  // 3. Train Stops (by custom station name or "train stop")
  if (category === 'all' || category === 'building') {
    const stops = engine.railNetwork?.getAllTrainStops?.();
    if (stops && stops.length > 0) {
      for (let i = 0; i < stops.length; i++) {
        const stop = stops[i];
        const s = scoreTextMatch(queryNorm, stop.name, 'train stop station rail');
        if (s <= 0) continue;
        const dist = Math.round(Math.hypot(stop.gx - centerGx, stop.gz - centerGz));
        const groupKey = 'stop:train_stop';
        const stopResult: CapytorioMapSearchResult = {
          id: `stop:${stop.id}`,
          kind: 'train_stop',
          groupKey,
          title: stop.name || `Train stop #${stop.id}`,
          subtitle: `Train stop at (${stop.gx}, ${stop.gz})`,
          itemId: 'train_stop',
          gx: stop.gx,
          gz: stop.gz,
          radiusTiles: 1.25,
          distanceTiles: dist,
          colorHex: 0xf43f5e,
        };
        scored.push({
          score: s + 0.1,
          result: stopResult,
        });
        recordGroupItem(groupKey, 'train_stop', 'Train stop', s, stopResult);
      }
    }
  }

  // Finalize grouped buildings/recipes: sort each group's instances nearest-first (capped at the
  // high factory limit 4096 while preserving exact totalCount), then sort groups by relevance ->
  // count descending -> label ascending.
  const groups = Array.from(groupMap.values());
  for (let i = 0; i < groups.length; i++) {
    const g = groups[i];
    g.items.sort((a, b) => {
      if (a.distanceTiles !== b.distanceTiles) return a.distanceTiles - b.distanceTiles;
      return a.id.localeCompare(b.id);
    });
    if (g.items.length > CAPYTORIO_MAP_SEARCH_MAX_FACTORY_RESULTS) {
      g.items.length = CAPYTORIO_MAP_SEARCH_MAX_FACTORY_RESULTS;
    }
    if (g.kind === 'train_stop' && g.totalCount === 1 && g.items[0]?.title) {
      g.label = g.items[0].title;
    }
  }
  groups.sort((a, b) => {
    if (b.bestScore !== a.bestScore) return b.bestScore - a.bestScore;
    if (b.totalCount !== a.totalCount) return b.totalCount - a.totalCount;
    return a.label.localeCompare(b.label);
  });

  // Sort by match relevance descending, then nearest distance ascending
  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.result.distanceTiles - b.result.distanceTiles;
  });

  const results = scored.slice(0, maxResults).map((s) => s.result);
  const workerReady = isSharedCapytorioTerrainWorkerReady();
  let stoppedReason: CapytorioMapSearchStopReason | undefined;
  if (pendingScanChunks > 0) {
    const resourceResultCap = Math.min(maxResults, CAPYTORIO_MAP_SEARCH_MAX_HIGHLIGHTS);
    if (resourceMatchedCount >= resourceResultCap) {
      stoppedReason = 'result_limit';
    } else if (options.timeBudgetExceeded) {
      stoppedReason = 'time_limit';
    } else if (
      options.maxNewChunksPerScan === 0 &&
      missingChunkCoords.length > 0 &&
      workerReady
    ) {
      queueSharedCapytorioResourceChunkScan(missingChunkCoords);
    }
  }

  return {
    query: rawQuery,
    category,
    scanRadiusTiles,
    scanHalfExtentX,
    scanHalfExtentZ,
    autoExpanded: Boolean(options.autoExpanded),
    clampedToLimit: Boolean(options.clampedToLimit),
    pendingScanChunks: stoppedReason ? 0 : pendingScanChunks,
    totalScanChunks,
    backgroundWorkerActive: Boolean(options.maxNewChunksPerScan === 0 && workerReady),
    stoppedReason,
    missingChunkCoords: stoppedReason ? [] : missingChunkCoords,
    centerGx,
    centerGz,
    totalMatched: scored.length,
    results,
    groups,
    quickResources,
  };
}

/**
 * Refreshes a pinned resource patch or building in real time (FFF-426):
 * - For pinned resource patches, re-sums live remaining ore across the patch's tile bounds so
 *   players can watch a patch run dry live.
 * - For pinned machines/recipes, checks live machine presence and active recipe.
 */
export function refreshCapytorioMapPin(
  engine: CapytorioMapSearchEngineLike,
  pin: CapytorioMapSearchPin
): CapytorioMapSearchPin {
  if (
    pin.kind === 'resource' &&
    pin.resourceId &&
    pin.minGx !== undefined &&
    pin.maxGx !== undefined &&
    pin.minGz !== undefined &&
    pin.maxGz !== undefined
  ) {
    let totalRemaining = 0;
    let liveTiles = 0;
    const minGx = Math.floor(pin.minGx);
    const maxGx = Math.min(Math.floor(pin.maxGx), minGx + 96);
    const minGz = Math.floor(pin.minGz);
    const maxGz = Math.min(Math.floor(pin.maxGz), minGz + 96);
    for (let gz = minGz; gz <= maxGz; gz++) {
      for (let gx = minGx; gx <= maxGx; gx++) {
        const res = engine.getResourceAt(gx, gz);
        if (res && res.resource === pin.resourceId && res.richness > 0) {
          totalRemaining += res.richness;
          liveTiles++;
        }
      }
    }
    const isFluid = FLUID_SPOT_RESOURCES.has(pin.resourceId);
    const subtitle =
      liveTiles === 0
        ? 'Depleted'
        : isFluid
          ? `${liveTiles} spot${liveTiles === 1 ? '' : 's'} · ${formatCompactResourceAmount(totalRemaining)} yield`
          : `${formatCompactResourceAmount(totalRemaining)} left · ${liveTiles} tiles`;
    return {
      ...pin,
      remainingAmount: Math.round(totalRemaining),
      tileCount: liveTiles,
      depleted: liveTiles === 0,
      subtitle,
    };
  }

  if (pin.machineId !== undefined) {
    let found: CapytorioMachine | null = null;
    for (const m of engine.machines.values()) {
      if (m.id === pin.machineId) {
        found = m;
        break;
      }
    }
    if (!found) {
      return { ...pin, depleted: true, subtitle: 'Removed' };
    }
    if (pin.kind === 'chest_item' && pin.itemId) {
      const qty = found.outputBuffer[pin.itemId] ?? 0;
      const itemMeta = getCapytorioItemMeta(pin.itemId);
      return {
        ...pin,
        title: `${itemMeta.name} (${formatCompactResourceAmount(qty)})`,
        remainingAmount: qty,
        depleted: qty <= 0,
        subtitle: qty <= 0 ? 'Empty' : pin.subtitle,
      };
    }
    const rec = found.recipeId ? RECIPE_BY_ID.get(found.recipeId) : null;
    if (pin.kind === 'recipe') {
      const baseTitle = pin.title.replace(/ \(idle\)$/, '');
      return {
        ...pin,
        recipeId: found.recipeId,
        title: rec ? rec.name : baseTitle,
        subtitle: rec ? `Crafting at (${pin.gx}, ${pin.gz})` : 'Idle',
        depleted: false,
      };
    }
    return {
      ...pin,
      depleted: Boolean(found.depleted),
      subtitle: rec ? `Crafting ${rec.name}` : found.depleted ? 'Depleted' : `(${pin.gx}, ${pin.gz})`,
    };
  }

  return pin;
}
