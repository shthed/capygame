// Zappy World (zappy_world) Autopilot Tutorial Planner — Electromagnetic Science Pack
// Pure DAG leaf in `feature-capytorio-tutorial-planet-zappy` (ZERO runtime imports from
// `planets/`, `space/`, `rail/`, or `three`).

import {
  type CapytorioDirection,
  type CapytorioItemId,
} from '../../../core/CapytorioData';
import { CAPYTORIO_DIR_DX, CAPYTORIO_DIR_DZ } from '../../../core/CapytorioLogisticsMath';
import {
  findNearestCapytorioResourceTiles,
  isCapytorioWaterTerrain,
  sampleCapytorioBaseResource,
  sampleCapytorioCliffAt,
  sampleCapytorioTerrainDetail,
} from '../../../mapgen/CapytorioTerrainGen';
import type { CapytorioFactoryEngine } from '../../../sim/CapytorioFactoryEngine';
import {
  computeMachineSizeForDir,
  isRectAvailable,
  reserveRect,
  tileKey,
  type GridCoord,
  type PlannedMachineBuild,
  type TutorialLandfillOptions,
} from '../../CapytorioTutorialSpatialCore';
import {
  type PlanetTutorialStepAction,
} from '../CapytorioPlanetTutorialBase';
import {
  buildPlanetMachine as buildMachine,
  getDrillDropTile,
  hasSolidOreAt,
  isDryCliffFreeAvailable,
  isRectCoveredByPole,
  makePoleNode,
  routePlanetBelt,
  routePlanetPipe,
  type PlanetPoleNode as PoleNode,
} from '../CapytorioPlanetBuildHelpers';

export const ZAPPY_WORLD_REQUIRED_TECHS: readonly string[] = [
  'planet_discovery_zappy_world',
  'electric_energy_accumulators',
  'advanced_oil_processing',
  'space_platform_thruster',
  'recycling',
  'holmium_processing',
  'electromagnetic_plant',
  'electromagnetic_science_pack',
];

export interface ZappyInserterFilterSpec {
  gx: number;
  gz: number;
  filterMode: 'whitelist' | 'blacklist';
  filters: CapytorioItemId[];
}

export interface ZappyModuleInstallSpec {
  gx: number;
  gz: number;
  moduleId: CapytorioItemId;
  count: number;
}

export interface ZappyCircuitReserveSpec {
  tankGx: number;
  tankGz: number;
  targetGx: number;
  targetGz: number;
  fluidSignal: string;
  threshold: number;
}

export interface ZappyWorldTutorialPlan {
  ok: boolean;
  adopted: boolean;
  blockedReason?: string;
  actions: PlanetTutorialStepAction[];
  batches: Map<string, PlannedMachineBuild[]>;
  inserterFilters: ZappyInserterFilterSpec[];
  moduleInstalls: ZappyModuleInstallSpec[];
  circuitReserves?: ZappyCircuitReserveSpec[];
  scienceChestPos?: GridCoord;
  sciencePlantPos?: GridCoord;
  primaryRecyclerPositions: GridCoord[];
  foundationTiles?: GridCoord[];
}

const OIL_OCEAN_TERRAINS: ReadonlySet<string> = new Set([
  'oil-ocean-shallow',
  'oil-ocean-deep',
  'heavy_oil',
]);

function isOilOceanTile(gx: number, gz: number): boolean {
  const det = sampleCapytorioTerrainDetail(gx, gz);
  return (
    det.isWater ||
    isCapytorioWaterTerrain(det.type) ||
    (det.factorioTileName ? OIL_OCEAN_TERRAINS.has(det.factorioTileName) : false) ||
    (det.liquidKind ? OIL_OCEAN_TERRAINS.has(det.liquidKind) : false) ||
    OIL_OCEAN_TERRAINS.has(det.type)
  );
}

function isDryPlateauAvailable(
  engine: CapytorioFactoryEngine,
  reserved: ReadonlySet<string>,
  islandTiles: ReadonlySet<string>,
  gx: number,
  gz: number,
  w: number,
  h: number,
  avoidSolidOres: boolean
): boolean {
  return isDryCliffFreeAvailable(engine, reserved, gx, gz, w, h, avoidSolidOres, islandTiles);
}

interface ScrapIslandDiscovery {
  islandTiles: Set<string>;
  islandTileList: GridCoord[];
  mainScrapTiles: GridCoord[];
  scrapCentroid: GridCoord;
  shoreline: {
    pumpGx: number;
    pumpGz: number;
    pumpDir: CapytorioDirection;
    pipeStart: GridCoord;
  };
}

/**
 * Island-aware Zappy World discovery:
 * 1. Scans outward from (0,0) for nearest `scrap` tile (handles 0 scrap on starting island).
 * 2. Flood-fills the connected dry plateau island.
 * 3. Selects the LARGEST 4-connected `scrap` component on that island (fixes seed 1337 2-tile speck).
 * 4. Finds the closest `oil-ocean-*` shoreline on the SAME island with a dry, non-scrap output tile.
 */
function discoverScrapPlateauIsland(
  engine: CapytorioFactoryEngine
): ScrapIslandDiscovery | null {
  const trySeedList = (
    rawScrap: ReturnType<typeof findNearestCapytorioResourceTiles>
  ): ScrapIslandDiscovery | null => {
    const triedSeeds = new Set<string>();
    for (let si = 0; si < rawScrap.length; si++) {
      const seed = rawScrap[si];
      const seedKey = tileKey(seed.gx, seed.gz);
      if (triedSeeds.has(seedKey)) continue;
      if (isOilOceanTile(seed.gx, seed.gz)) continue;

    // BFS flood-fill connected dry plateau island (cap 8000 tiles)
    const islandTiles = new Set<string>([seedKey]);
    const islandTileList: GridCoord[] = [{ gx: seed.gx, gz: seed.gz }];
    const allScrapOnIsland: GridCoord[] = [];
    const queue: GridCoord[] = [{ gx: seed.gx, gz: seed.gz }];
    let head = 0;

    while (head < queue.length && islandTiles.size < 8000) {
      const cur = queue[head++];
      const res = sampleCapytorioBaseResource(cur.gx, cur.gz);
      if (res && res.resource === 'scrap' && res.initialAmount > 0) {
        allScrapOnIsland.push(cur);
        triedSeeds.add(tileKey(cur.gx, cur.gz));
      }
      for (let d = 0; d < 4; d++) {
        const nx = cur.gx + CAPYTORIO_DIR_DX[d];
        const nz = cur.gz + CAPYTORIO_DIR_DZ[d];
        const nk = tileKey(nx, nz);
        if (islandTiles.has(nk)) continue;
        if (isOilOceanTile(nx, nz)) continue;
        islandTiles.add(nk);
        const pt = { gx: nx, gz: nz };
        islandTileList.push(pt);
        queue.push(pt);
      }
    }

    if (islandTiles.size < 600 || allScrapOnIsland.length < 16) continue;

    // Find LARGEST connected component of scrap tiles on this island
    const scrapSet = new Set<string>();
    for (let i = 0; i < allScrapOnIsland.length; i++) {
      scrapSet.add(tileKey(allScrapOnIsland[i].gx, allScrapOnIsland[i].gz));
    }
    const visitedScrap = new Set<string>();
    let mainScrapTiles: GridCoord[] = [];
    for (let i = 0; i < allScrapOnIsland.length; i++) {
      const st = allScrapOnIsland[i];
      const sk = tileKey(st.gx, st.gz);
      if (visitedScrap.has(sk)) continue;
      const comp: GridCoord[] = [st];
      visitedScrap.add(sk);
      let cHead = 0;
      while (cHead < comp.length) {
        const c = comp[cHead++];
        for (let d = 0; d < 4; d++) {
          const nx = c.gx + CAPYTORIO_DIR_DX[d];
          const nz = c.gz + CAPYTORIO_DIR_DZ[d];
          const nk = tileKey(nx, nz);
          if (!visitedScrap.has(nk) && scrapSet.has(nk)) {
            visitedScrap.add(nk);
            comp.push({ gx: nx, gz: nz });
          }
        }
      }
      if (comp.length > mainScrapTiles.length) {
        mainScrapTiles = comp;
      }
    }
    if (mainScrapTiles.length < 12) continue;

    let sumX = 0;
    let sumZ = 0;
    for (let i = 0; i < mainScrapTiles.length; i++) {
      sumX += mainScrapTiles[i].gx;
      sumZ += mainScrapTiles[i].gz;
    }
    const scrapCentroid: GridCoord = {
      gx: Math.round(sumX / mainScrapTiles.length),
      gz: Math.round(sumZ / mainScrapTiles.length),
    };

    // Find closest oil-ocean shoreline on THIS island with dry, cliff-free, non-scrap output tile
    const cardinals: ReadonlyArray<{ dx: number; dz: number; outDir: CapytorioDirection }> = [
      { dx: 0, dz: -1, outDir: 2 },
      { dx: 1, dz: 0, outDir: 3 },
      { dx: 0, dz: 1, outDir: 0 },
      { dx: -1, dz: 0, outDir: 1 },
    ];
    let bestShore: {
      pumpGx: number;
      pumpGz: number;
      pumpDir: CapytorioDirection;
      pipeStart: GridCoord;
      distSq: number;
    } | null = null;

    for (let i = 0; i < islandTileList.length; i++) {
      const pt = islandTileList[i];
      if (sampleCapytorioCliffAt(pt.gx, pt.gz) > 0) continue;
      if (hasSolidOreAt(pt.gx, pt.gz)) continue;
      if (!isRectAvailable(engine, new Set(), pt.gx, pt.gz, 1, 1, false)) continue;

      for (let c = 0; c < cardinals.length; c++) {
        const step = cardinals[c];
        const lGx = pt.gx + step.dx;
        const lGz = pt.gz + step.dz;
        if (!isOilOceanTile(lGx, lGz)) continue;
        const outGx = pt.gx + CAPYTORIO_DIR_DX[step.outDir];
        const outGz = pt.gz + CAPYTORIO_DIR_DZ[step.outDir];
        if (!islandTiles.has(tileKey(outGx, outGz))) continue;
        if (sampleCapytorioCliffAt(outGx, outGz) > 0) continue;
        if (hasSolidOreAt(outGx, outGz)) continue;
        if (!isRectAvailable(engine, new Set(), outGx, outGz, 1, 1, false)) continue;
        const d2 =
          (pt.gx - scrapCentroid.gx) * (pt.gx - scrapCentroid.gx) +
          (pt.gz - scrapCentroid.gz) * (pt.gz - scrapCentroid.gz);
        if (!bestShore || d2 < bestShore.distSq) {
          bestShore = {
            pumpGx: pt.gx,
            pumpGz: pt.gz,
            pumpDir: step.outDir,
            pipeStart: { gx: outGx, gz: outGz },
            distSq: d2,
          };
        }
        break;
      }
    }

    if (!bestShore) continue;

    return {
      islandTiles,
      islandTileList,
      mainScrapTiles,
      scrapCentroid,
      shoreline: {
        pumpGx: bestShore.pumpGx,
        pumpGz: bestShore.pumpGz,
        pumpDir: bestShore.pumpDir,
        pipeStart: bestShore.pipeStart,
      },
    };
  }
    return null;
  };

  const quickScrap = findNearestCapytorioResourceTiles('scrap', 0, 0, 280, 24, 0);
  const quickMatch = trySeedList(quickScrap);
  if (quickMatch) return quickMatch;
  const fullScrap = findNearestCapytorioResourceTiles('scrap', 0, 0, 280, 256, 0);
  return trySeedList(fullScrap);
}

interface IslandPadOptions {
  preferOutwardClearance?: boolean;
  foundationFallback?: {
    maxTiles: number;
    protectedWaterTiles: ReadonlySet<string>;
    outFoundationTiles: GridCoord[];
    islandTilesMut: Set<string>;
  };
}

function findIslandPad(
  engine: CapytorioFactoryEngine,
  reserved: ReadonlySet<string>,
  islandTiles: ReadonlySet<string>,
  islandTileList: readonly GridCoord[],
  w: number,
  h: number,
  preferCenter: GridCoord,
  preferWideApron = false,
  options?: IslandPadOptions
): GridCoord | null {
  // Prefer a pad with an outward expansion halo (for EM Plant pads) or verified 2-tile / 1-tile
  // dry, cliff-free, non-ore apron on all 4 sides so edge ports never dead-end against Scrap or cliffs;
  // fall back to exact (w, h) dry, and finally minimal conditional `foundation` on ultra-tight islands.
  let bestWithExpansion: GridCoord | null = null;
  let bestExpansionScore = Infinity;
  let bestWithWideApron: GridCoord | null = null;
  let bestWideApronScore = Infinity;
  let bestWithApron: GridCoord | null = null;
  let bestApronScore = Infinity;
  let bestPlain: GridCoord | null = null;
  let bestPlainScore = Infinity;
  for (let i = 0; i < islandTileList.length; i++) {
    const pt = islandTileList[i];
    if (!isDryPlateauAvailable(engine, reserved, islandTiles, pt.gx, pt.gz, w, h, true)) continue;
    const cx = pt.gx + w * 0.5;
    const cz = pt.gz + h * 0.5;
    const d = Math.hypot(cx - preferCenter.gx, cz - preferCenter.gz);
    if (
      options?.preferOutwardClearance &&
      d < bestExpansionScore &&
      isDryPlateauAvailable(engine, reserved, islandTiles, pt.gx - 3, pt.gz - 3, w + 6, h + 6, true)
    ) {
      bestExpansionScore = d;
      bestWithExpansion = pt;
    }
    if (
      preferWideApron &&
      d < bestWideApronScore &&
      isDryPlateauAvailable(engine, reserved, islandTiles, pt.gx - 2, pt.gz - 2, w + 4, h + 4, true)
    ) {
      bestWideApronScore = d;
      bestWithWideApron = pt;
    }
    if (
      d < bestApronScore &&
      isDryPlateauAvailable(engine, reserved, islandTiles, pt.gx - 1, pt.gz - 1, w + 2, h + 2, true)
    ) {
      bestApronScore = d;
      bestWithApron = pt;
    }
    if (d < bestPlainScore) {
      bestPlainScore = d;
      bestPlain = pt;
    }
  }
  const baselineDry = bestWithWideApron ?? bestWithApron ?? bestPlain;
  const baselineScore = bestWithWideApron
    ? bestWideApronScore
    : bestWithApron
      ? bestApronScore
      : bestPlainScore;
  const dryBest =
    bestWithExpansion && bestExpansionScore <= baselineScore + 6 ? bestWithExpansion : baselineDry;
  if (dryBest || !options?.foundationFallback) return dryBest;

  // Conditional `foundation` fallback when a tight Scrap island cannot fit the pad on pure dry land:
  // pave minimal shallow Heavy oil edge tiles while strictly protecting ore, cliffs, and the offshore pump halo.
  const fb = options.foundationFallback;
  let bestPaved: { pt: GridCoord; paveTiles: GridCoord[]; score: number } | null = null;
  for (let i = 0; i < islandTileList.length; i++) {
    const pt = islandTileList[i];
    const cx = pt.gx + w * 0.5;
    const cz = pt.gz + h * 0.5;
    const d = Math.hypot(cx - preferCenter.gx, cz - preferCenter.gz);
    if (bestPaved && d >= bestPaved.score) continue;

    let ok = true;
    let touchesIsland = false;
    const paveTiles: GridCoord[] = [];
    for (let dx = 0; dx < w && ok; dx++) {
      for (let dz = 0; dz < h; dz++) {
        const tx = pt.gx + dx;
        const tz = pt.gz + dz;
        const tk = tileKey(tx, tz);
        if (reserved.has(tk) || sampleCapytorioCliffAt(tx, tz) > 0 || hasSolidOreAt(tx, tz)) {
          ok = false;
          break;
        }
        if (engine.getMachineAt(tx, tz)) {
          ok = false;
          break;
        }
        if (islandTiles.has(tk)) {
          touchesIsland = true;
          continue;
        }
        if (fb.protectedWaterTiles.has(tk)) {
          ok = false;
          break;
        }
        if (!engine.canFootprintFit(tx, tz, 1, 1, undefined, true, false)) {
          ok = false;
          break;
        }
        paveTiles.push({ gx: tx, gz: tz });
        if (paveTiles.length > fb.maxTiles) {
          ok = false;
          break;
        }
      }
    }
    if (!ok || !touchesIsland) continue;
    const score = d + paveTiles.length * 6;
    if (!bestPaved || score < bestPaved.score) {
      bestPaved = { pt, paveTiles, score };
    }
  }
  if (!bestPaved) return null;
  for (let i = 0; i < bestPaved.paveTiles.length; i++) {
    const ft = bestPaved.paveTiles[i];
    fb.outFoundationTiles.push(ft);
    fb.islandTilesMut.add(tileKey(ft.gx, ft.gz));
  }
  return bestPaved.pt;
}

function getDrillDropTile3x3(gx: number, gz: number, dir: CapytorioDirection): GridCoord {
  return getDrillDropTile(gx, gz, 3, dir);
}

interface ScrapDrillSite {
  gx: number;
  gz: number;
  dir: CapytorioDirection;
  dropTile: GridCoord;
}

function findScrapDrillPlacements(
  engine: CapytorioFactoryEngine,
  reserved: Set<string>,
  islandTiles: ReadonlySet<string>,
  scrapTiles: readonly GridCoord[],
  targetHub: GridCoord,
  maxDrills: number
): ScrapDrillSite[] {
  const seen = new Set<string>();
  const candidates: Array<ScrapDrillSite & { score: number }> = [];

  for (let i = 0; i < scrapTiles.length; i++) {
    const t = scrapTiles[i];
    for (let ox = -3; ox <= 1; ox++) {
      for (let oz = -3; oz <= 1; oz++) {
        const gx = t.gx + ox;
        const gz = t.gz + oz;
        const k = tileKey(gx, gz);
        if (seen.has(k)) continue;
        seen.add(k);
        if (!isDryPlateauAvailable(engine, reserved, islandTiles, gx, gz, 3, 3, false)) continue;

        let footprintScrap = 0;
        let harvestScrap = 0;
        for (let dx = -1; dx <= 3; dx++) {
          for (let dz = -1; dz <= 3; dz++) {
            const s = sampleCapytorioBaseResource(gx + dx, gz + dz);
            if (s && s.resource === 'scrap' && s.initialAmount > 0) {
              harvestScrap++;
              if (dx >= 0 && dx < 3 && dz >= 0 && dz < 3) footprintScrap++;
            }
          }
        }
        if (harvestScrap <= 0) continue;

        for (let d = 0 as CapytorioDirection; d < 4; d = (d + 1) as CapytorioDirection) {
          const drop = getDrillDropTile3x3(gx, gz, d);
          if (!isDryPlateauAvailable(engine, reserved, islandTiles, drop.gx, drop.gz, 1, 1, true)) {
            continue;
          }
          const dist = Math.hypot(drop.gx - targetHub.gx, drop.gz - targetHub.gz);
          const score = dist - (footprintScrap > 0 ? 35 : 0) - Math.min(18, harvestScrap) * 0.5;
          candidates.push({ gx, gz, dir: d, dropTile: drop, score });
        }
      }
    }
  }

  candidates.sort((a, b) => a.score - b.score);
  const placed: ScrapDrillSite[] = [];
  for (let i = 0; i < candidates.length && placed.length < maxDrills; i++) {
    const c = candidates[i];
    if (!isDryPlateauAvailable(engine, reserved, islandTiles, c.gx, c.gz, 3, 3, false)) continue;
    if (!isDryPlateauAvailable(engine, reserved, islandTiles, c.dropTile.gx, c.dropTile.gz, 1, 1, true)) {
      continue;
    }
    reserveRect(reserved, c.gx, c.gz, 3, 3);
    reserved.add(tileKey(c.dropTile.gx, c.dropTile.gz));
    placed.push({ gx: c.gx, gz: c.gz, dir: c.dir, dropTile: c.dropTile });
  }
  return placed;
}

function routeZappyBelt(
  engine: CapytorioFactoryEngine,
  start: GridCoord,
  goal: GridCoord,
  reserved: Set<string>,
  oreBlocked: Set<string>,
  finalDirOverride?: CapytorioDirection,
  allowTiles?: readonly GridCoord[],
  allowOre = false,
  landfillOptions?: TutorialLandfillOptions,
  outLandfillTiles?: GridCoord[]
): PlannedMachineBuild[] | null {
  return routePlanetBelt(engine, start, goal, reserved, oreBlocked, {
    finalDirOverride,
    allowTiles,
    allowOre,
    allowMidpointSplit: false,
    minCompressPathLength: 16,
    floodCap: 300,
    landfillOptions,
    outLandfillTiles,
  });
}

function routeZappyPipe(
  engine: CapytorioFactoryEngine,
  start: GridCoord,
  goal: GridCoord,
  reserved: Set<string>,
  oreBlocked: Set<string>,
  otherFluidPipeTiles: ReadonlySet<string>,
  allowTiles?: readonly GridCoord[],
  landfillOptions?: TutorialLandfillOptions
): { builds: PlannedMachineBuild[]; pipeTiles: GridCoord[]; landfillTiles?: GridCoord[] } | null {
  return routePlanetPipe(engine, start, goal, reserved, oreBlocked, otherFluidPipeTiles, {
    allowTiles,
    maxNodes: 72000,
    floodCap: 300,
    landfillOptions,
  });
}

function connectIslandTargetWithPoles(
  engine: CapytorioFactoryEngine,
  reserved: Set<string>,
  islandTiles: ReadonlySet<string>,
  gridNodes: PoleNode[],
  targetRect: { gx: number; gz: number; w: number; h: number },
  outBuilds: PlannedMachineBuild[]
): boolean {
  for (let i = 0; i < gridNodes.length; i++) {
    if (isRectCoveredByPole(gridNodes[i], targetRect)) return true;
  }

  const tCx = targetRect.gx + (targetRect.w - 1) * 0.5;
  const tCz = targetRect.gz + (targetRect.h - 1) * 0.5;

  let anchor: PoleNode | null = null;
  for (const tool of ['medium_electric_pole', 'substation'] as const) {
    const w = tool === 'medium_electric_pole' ? 1 : 2;
    const maxR = tool === 'substation' ? 8 : 5;
    let bestLocal: PoleNode | null = null;
    let bestD = Infinity;
    for (let dx = -maxR; dx <= maxR; dx++) {
      for (let dz = -maxR; dz <= maxR; dz++) {
        const gx = Math.round(tCx) + dx;
        const gz = Math.round(tCz) + dz;
        if (!isDryPlateauAvailable(engine, reserved, islandTiles, gx, gz, w, w, true)) continue;
        const cand = makePoleNode(gx, gz, tool);
        if (!isRectCoveredByPole(cand, targetRect)) continue;
        const d = Math.hypot(cand.cx - tCx, cand.cz - tCz);
        if (d < bestD) {
          bestD = d;
          bestLocal = cand;
        }
      }
    }
    if (bestLocal) {
      anchor = bestLocal;
      break;
    }
  }
  if (!anchor) return false;

  let cur = gridNodes[0];
  let bestDist = Infinity;
  for (let i = 0; i < gridNodes.length; i++) {
    const d = Math.hypot(gridNodes[i].cx - anchor.cx, gridNodes[i].cz - anchor.cz);
    if (d < bestDist) {
      bestDist = d;
      cur = gridNodes[i];
    }
  }

  const placeNode = (n: PoleNode): void => {
    const sz = n.toolId === 'medium_electric_pole' ? 1 : 2;
    reserveRect(reserved, n.gx, n.gz, sz, sz);
    gridNodes.push(n);
    outBuilds.push(buildMachine('chest', n.toolId, n.gx, n.gz, 0));
  };

  // Reserve anchor before stepping intermediate hops so a hop never lands on anchor's footprint!
  const anchorSz = anchor.toolId === 'medium_electric_pole' ? 1 : 2;
  reserveRect(reserved, anchor.gx, anchor.gz, anchorSz, anchorSz);

  for (let hop = 0; hop < 20; hop++) {
    const dist = Math.hypot(anchor.cx - cur.cx, anchor.cz - cur.cz);
    const directLimit = Math.min(cur.maxWire, anchor.maxWire) - 0.75;
    if (dist <= directLimit) {
      placeNode(anchor);
      return true;
    }

    const stepMax = Math.min(cur.maxWire, 18) - 2.0;
    const aimFrac = Math.min(1, stepMax / dist);
    const aimX = cur.cx + (anchor.cx - cur.cx) * aimFrac;
    const aimZ = cur.cz + (anchor.cz - cur.cz) * aimFrac;

    let next: PoleNode | null = null;
    for (const tool of ['big_electric_pole', 'substation', 'medium_electric_pole'] as const) {
      const sz = tool === 'medium_electric_pole' ? 1 : 2;
      const wLim = Math.min(cur.maxWire, tool === 'big_electric_pole' ? 32 : tool === 'substation' ? 18 : 9) - 0.75;
      let best: PoleNode | null = null;
      let bestScore = Infinity;
      const rx = Math.round(aimX);
      const rz = Math.round(aimZ);
      for (let dx = -10; dx <= 10; dx++) {
        for (let dz = -10; dz <= 10; dz++) {
          const gx = rx + dx;
          const gz = rz + dz;
          if (!isDryPlateauAvailable(engine, reserved, islandTiles, gx, gz, sz, sz, true)) continue;
          const cand = makePoleNode(gx, gz, tool);
          if (Math.hypot(cand.cx - cur.cx, cand.cz - cur.cz) > wLim) continue;
          const sc = Math.hypot(cand.cx - anchor.cx, cand.cz - anchor.cz);
          if (sc < bestScore) {
            bestScore = sc;
            best = cand;
          }
        }
      }
      if (best) {
        next = best;
        break;
      }
    }
    if (!next) return false;
    placeNode(next);
    cur = next;
  }
  return false;
}

/**
 * Greedy set-cover Lightning Rod placement guaranteeing 100% multi-tile coverage
 * (`dx*dx + dz*dz <= 225` for every tile `(gx+ox, gz+oz)` of every placed non-attractor machine).
 */
function planFullLightningRodCoverage(
  engine: CapytorioFactoryEngine,
  reserved: Set<string>,
  islandTiles: ReadonlySet<string>,
  allPlannedMachines: readonly PlannedMachineBuild[]
): PlannedMachineBuild[] {
  const tileSet = new Set<string>();
  const targetTiles: GridCoord[] = [];

  for (let i = 0; i < allPlannedMachines.length; i++) {
    const b = allPlannedMachines[i];
    const toolId = b.toolId ?? b.machineType;
    if (toolId === 'lightning_rod' || toolId === 'lightning_collector') continue;
    const { w, h } = computeMachineSizeForDir(b.machineType, b.dir, b.toolId);
    for (let ox = 0; ox < w; ox++) {
      for (let oz = 0; oz < h; oz++) {
        const tx = b.gx + ox;
        const tz = b.gz + oz;
        const k = tileKey(tx, tz);
        if (!tileSet.has(k)) {
          tileSet.add(k);
          targetTiles.push({ gx: tx, gz: tz });
        }
      }
    }
  }

  const covered = new Uint8Array(targetTiles.length);
  const rods: PlannedMachineBuild[] = [];
  const rodRadiusSq = 15 * 15; // 225 (exact match to CapytorioZappyWorldKernel LIGHTNING_ROD_RADIUS_TILES)
  const collectorRadiusSq = 25 * 25; // 625 (exact match to CapytorioZappyWorldKernel LIGHTNING_COLLECTOR_RADIUS_TILES)

  // Opportunistically deploy 1 upgraded 2x2 Lightning Collector (25-tile radius, 5x storm harvest)
  // near the factory centroid so players see both Lightning Collectors and perimeter Lightning Rods live!
  if (targetTiles.length > 0) {
    let sumX = 0;
    let sumZ = 0;
    for (let i = 0; i < targetTiles.length; i++) {
      sumX += targetTiles[i].gx;
      sumZ += targetTiles[i].gz;
    }
    const cx = Math.round(sumX / targetTiles.length);
    const cz = Math.round(sumZ / targetTiles.length);
    let bestCol: GridCoord | null = null;
    let bestColDistSq = Infinity;
    for (let dx = -16; dx <= 16; dx += 2) {
      for (let dz = -16; dz <= 16; dz += 2) {
        const dSq = dx * dx + dz * dz;
        if (dSq >= bestColDistSq) continue;
        const rx = cx + dx;
        const rz = cz + dz;
        if (!isDryPlateauAvailable(engine, reserved, islandTiles, rx, rz, 2, 2, true)) continue;
        bestColDistSq = dSq;
        bestCol = { gx: rx, gz: rz };
      }
    }
    if (bestCol) {
      reserveRect(reserved, bestCol.gx, bestCol.gz, 2, 2);
      rods.push(buildMachine('chest', 'lightning_collector', bestCol.gx, bestCol.gz, 0));
      const colCx = bestCol.gx + 0.5;
      const colCz = bestCol.gz + 0.5;
      for (let i = 0; i < targetTiles.length; i++) {
        const ddx = targetTiles[i].gx - colCx;
        const ddz = targetTiles[i].gz - colCz;
        if (ddx * ddx + ddz * ddz <= collectorRadiusSq) {
          covered[i] = 1;
        }
      }
    }
  }

  for (let pass = 0; pass < 80; pass++) {
    let firstUncoveredIdx = -1;
    for (let i = 0; i < targetTiles.length; i++) {
      if (covered[i] === 0) {
        firstUncoveredIdx = i;
        break;
      }
    }
    if (firstUncoveredIdx < 0) break;

    const anchor = targetTiles[firstUncoveredIdx];
    let bestRod: GridCoord | null = null;
    let bestCoveredCount = -1;

    // Search candidate rod tiles within radius 14 of the uncovered tile (guaranteed to cover anchor!)
    for (let dx = -14; dx <= 14; dx += 2) {
      for (let dz = -14; dz <= 14; dz += 2) {
        if (dx * dx + dz * dz > rodRadiusSq) continue;
        const rx = anchor.gx + dx;
        const rz = anchor.gz + dz;
        if (!isDryPlateauAvailable(engine, reserved, islandTiles, rx, rz, 1, 1, true)) continue;
        let count = 0;
        for (let i = 0; i < targetTiles.length; i++) {
          if (covered[i] !== 0) continue;
          const ddx = targetTiles[i].gx - rx;
          const ddz = targetTiles[i].gz - rz;
          if (ddx * ddx + ddz * ddz <= rodRadiusSq) count++;
        }
        if (count > bestCoveredCount) {
          bestCoveredCount = count;
          bestRod = { gx: rx, gz: rz };
        }
      }
    }

    // Fine 1-tile fallback if stride-2 missed a tight pocket
    if (!bestRod) {
      const checkRod = (dx: number, dz: number): void => {
        if (bestRod || dx * dx + dz * dz > rodRadiusSq) return;
        const rx = anchor.gx + dx;
        const rz = anchor.gz + dz;
        if (isDryPlateauAvailable(engine, reserved, islandTiles, rx, rz, 1, 1, true)) {
          bestRod = { gx: rx, gz: rz };
        }
      };
      for (let r = 0; r <= 15 && !bestRod; r++) {
        if (r === 0) {
          checkRod(0, 0);
          continue;
        }
        for (let dx = -r; dx <= r && !bestRod; dx++) {
          checkRod(dx, -r);
          checkRod(dx, r);
        }
        for (let dz = -r + 1; dz <= r - 1 && !bestRod; dz++) {
          checkRod(-r, dz);
          checkRod(r, dz);
        }
      }
    }

    if (!bestRod) break;
    reserved.add(tileKey(bestRod.gx, bestRod.gz));
    rods.push(buildMachine('chest', 'lightning_rod', bestRod.gx, bestRod.gz, 0));
    for (let i = 0; i < targetTiles.length; i++) {
      if (covered[i] !== 0) continue;
      const ddx = targetTiles[i].gx - bestRod.gx;
      const ddz = targetTiles[i].gz - bestRod.gz;
      if (ddx * ddx + ddz * ddz <= rodRadiusSq) {
        covered[i] = 1;
      }
    }
  }

  // Guarantee at least 1 classic lightning_rod accompanies the central lightning_collector on compact islands
  if (!rods.some((r) => r.toolId === 'lightning_rod') && targetTiles.length > 0) {
    const anchor = targetTiles[0];
    for (let r = 1; r <= 15; r++) {
      let placed = false;
      for (let dz = -r; dz <= r && !placed; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
          if (dx * dx + dz * dz > rodRadiusSq) continue;
          const rx = anchor.gx + dx;
          const rz = anchor.gz + dz;
          if (isDryPlateauAvailable(engine, reserved, islandTiles, rx, rz, 1, 1, true)) {
            reserved.add(tileKey(rx, rz));
            rods.push(buildMachine('chest', 'lightning_rod', rx, rz, 0));
            placed = true;
            break;
          }
        }
      }
      if (placed) break;
    }
  }

  return rods;
}

/**
 * Checks whether an already-built Zappy World Electromagnetic Science factory exists
 * so re-running adopts cleanly with 0 duplicate machines (`F14-T1-05`).
 */
export function detectExistingZappyWorldFactory(engine: CapytorioFactoryEngine): {
  complete: boolean;
  scienceChestPos?: GridCoord;
  primaryRecyclerPositions: GridCoord[];
} {
  let hasScrapDrill = false;
  let hasOffshore = false;
  let hasLightningRod = false;
  let accumulatorCount = 0;
  let recyclerCount = 0;
  let hasIceMelting = false;
  let hasHeavyCracking = false;
  let hasHolmiumSol = false;
  let hasHolmiumPlate = false;
  let hasAccumAssembler = false;
  let hasElectrolyte = false;
  let hasSuperconductor = false;
  let hasSupercapacitor = false;
  let emSciencePos: GridCoord | undefined;
  const primaryRecyclerPositions: GridCoord[] = [];

  const machines = engine.getMachineListReadonly();
  for (let i = 0; i < machines.length; i++) {
    const m = machines[i];
    const v = m.variantItemId ?? '';
    if (v === 'electric_mining_drill') hasScrapDrill = true;
    else if (v === 'offshore_pump') hasOffshore = true;
    else if (v === 'lightning_rod' || v === 'lightning_collector') hasLightningRod = true;
    else if (v === 'accumulator') accumulatorCount++;
    else if (v === 'recycler') {
      recyclerCount++;
      primaryRecyclerPositions.push({ gx: m.gx, gz: m.gz });
    } else if (m.type === 'assembler') {
      if (m.recipeId === 'ice_melting') hasIceMelting = true;
      else if (m.recipeId === 'heavy_oil_cracking') hasHeavyCracking = true;
      else if (m.recipeId === 'holmium_solution') hasHolmiumSol = true;
      else if (m.recipeId === 'holmium_plate') hasHolmiumPlate = true;
      else if (m.recipeId === 'accumulator') hasAccumAssembler = true;
      else if (m.recipeId === 'electrolyte') hasElectrolyte = true;
      else if (m.recipeId === 'superconductor') hasSuperconductor = true;
      else if (m.recipeId === 'supercapacitor') hasSupercapacitor = true;
      else if (m.recipeId === 'electromagnetic_science_pack') {
        emSciencePos = { gx: m.gx, gz: m.gz };
      }
    }
  }

  let scienceChestPos: GridCoord | undefined;
  if (emSciencePos) {
    const chest = engine.getMachineAt(emSciencePos.gx - 2, emSciencePos.gz + 1);
    if (chest && chest.type === 'chest') {
      scienceChestPos = { gx: chest.gx, gz: chest.gz };
    }
  }

  const complete = Boolean(
    hasScrapDrill &&
      hasOffshore &&
      hasLightningRod &&
      accumulatorCount >= 40 &&
      recyclerCount >= 4 &&
      hasIceMelting &&
      hasHeavyCracking &&
      hasHolmiumSol &&
      hasHolmiumPlate &&
      hasAccumAssembler &&
      hasElectrolyte &&
      hasSuperconductor &&
      hasSupercapacitor &&
      emSciencePos
  );
  return { complete, scienceChestPos, primaryRecyclerPositions };
}

export function buildZappyWorldTutorialPlan(
  engine: CapytorioFactoryEngine
): ZappyWorldTutorialPlan {
  const existing = detectExistingZappyWorldFactory(engine);
  if (existing.complete) {
    return {
      ok: true,
      adopted: true,
      actions: [],
      batches: new Map(),
      inserterFilters: [],
      moduleInstalls: [],
      scienceChestPos: existing.scienceChestPos,
      primaryRecyclerPositions: existing.primaryRecyclerPositions,
    };
  }

  // 1. Island-aware discovery: nearest scrap plateau island, largest scrap component, same-island heavy oil shoreline
  const island = discoverScrapPlateauIsland(engine);
  if (!island) {
    return {
      ok: false,
      adopted: false,
      blockedReason:
        'Could not locate a Zappy World Scrap plateau island with a Heavy oil shoreline.',
      actions: [],
      batches: new Map(),
      inserterFilters: [],
      moduleInstalls: [],
      primaryRecyclerPositions: [],
    };
  }

  const baseIslandTiles = new Set<string>(island.islandTiles);
  const tryBuildForApron = (preferWideApron: boolean): ZappyWorldTutorialPlan => {
    island.islandTiles = new Set<string>(baseIslandTiles);
  const reserved = new Set<string>();
  const oreBlocked = new Set<string>();
  for (const pt of island.mainScrapTiles) oreBlocked.add(tileKey(pt.gx, pt.gz));

  // Reserve offshore pump and its immediate output pipe tile, and protect its 3x3 Heavy oil pump apron
  reserved.add(tileKey(island.shoreline.pumpGx, island.shoreline.pumpGz));
  reserved.add(tileKey(island.shoreline.pipeStart.gx, island.shoreline.pipeStart.gz));
  const protectedOilPumpTiles = new Set<string>();
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      protectedOilPumpTiles.add(tileKey(island.shoreline.pumpGx + dx, island.shoreline.pumpGz + dz));
    }
  }
  const padFoundationTiles: GridCoord[] = [];
  const padFoundationFallback = {
    maxTiles: 36,
    protectedWaterTiles: protectedOilPumpTiles,
    outFoundationTiles: padFoundationTiles,
    islandTilesMut: island.islandTiles,
  };

  // 2. Place compact modular sub-pads (all <= 14x14!) on the SAME scrap plateau island
  //    - Sub-Pad 1 (14x13): Scrap Recyclers, Sorting Belt, Secondary Salvage S1/S2 & 3-Recycler Void Loop
  //    - Sub-Pad 2A (13x12): Chemistry (Ice Melting, Heavy Oil Cracking, Holmium Solution) & Holmium Plate
  //    - Sub-Pad 2B (14x14): 4x Electromagnetic Plants (Electrolyte, Superconductor, Supercapacitor, EM Science)
  //    - Sub-Pad 2C (7x5): Accumulator Assembling Machine 2
  const pad1 = findIslandPad(
    engine,
    reserved,
    island.islandTiles,
    island.islandTileList,
    14,
    13,
    island.scrapCentroid,
    preferWideApron,
    { foundationFallback: padFoundationFallback }
  );
  if (!pad1) {
    return {
      ok: false,
      adopted: false,
      blockedReason: 'Could not find a 14x13 clear pad on the Scrap island for Recycling & Sorting.',
      actions: [],
      batches: new Map(),
      inserterFilters: [],
      moduleInstalls: [],
      primaryRecyclerPositions: [],
    };
  }
  const padRectsReserved = new Set<string>(reserved);
  reserveRect(padRectsReserved, pad1.gx, pad1.gz, 14, 13);

  const pad1Center: GridCoord = { gx: pad1.gx + 7, gz: pad1.gz + 6 };

  const padMarginReserved = new Set<string>(padRectsReserved);
  reserveRect(padMarginReserved, pad1.gx - 4, pad1.gz - 4, 22, 21);
  const padMarginTight = new Set<string>(padRectsReserved);
  reserveRect(padMarginTight, pad1.gx - 2, pad1.gz - 2, 18, 17);

  const pad2A =
    findIslandPad(
      engine,
      padMarginReserved,
      island.islandTiles,
      island.islandTileList,
      13,
      13,
      pad1Center,
      preferWideApron
    ) ??
    findIslandPad(
      engine,
      padMarginTight,
      island.islandTiles,
      island.islandTileList,
      13,
      13,
      pad1Center,
      preferWideApron
    ) ??
    findIslandPad(
      engine,
      padRectsReserved,
      island.islandTiles,
      island.islandTileList,
      13,
      13,
      pad1Center,
      false,
      { foundationFallback: padFoundationFallback }
    );
  if (!pad2A) {
    return {
      ok: false,
      adopted: false,
      blockedReason: 'Could not find a 13x13 clear pad on the Scrap island for Holmium Chemistry.',
      actions: [],
      batches: new Map(),
      inserterFilters: [],
      moduleInstalls: [],
      primaryRecyclerPositions: [],
    };
  }
  reserveRect(padRectsReserved, pad2A.gx, pad2A.gz, 13, 13);
  reserveRect(padMarginReserved, pad2A.gx - 4, pad2A.gz - 4, 21, 21);
  reserveRect(padMarginTight, pad2A.gx - 2, pad2A.gz - 2, 17, 17);

  // Pad 2B-1 (8x14): Electrolyte + Electromagnetic Science Pack (preferring outward EM Plant expansion clearance!)
  const pad2B1 =
    findIslandPad(
      engine,
      padMarginReserved,
      island.islandTiles,
      island.islandTileList,
      8,
      14,
      { gx: pad2A.gx + 6, gz: pad2A.gz + 6 },
      preferWideApron,
      { preferOutwardClearance: true }
    ) ??
    findIslandPad(
      engine,
      padMarginTight,
      island.islandTiles,
      island.islandTileList,
      8,
      14,
      { gx: pad2A.gx + 6, gz: pad2A.gz + 6 },
      preferWideApron,
      { preferOutwardClearance: true }
    ) ??
    findIslandPad(
      engine,
      padRectsReserved,
      island.islandTiles,
      island.islandTileList,
      8,
      14,
      { gx: pad2A.gx + 6, gz: pad2A.gz + 6 },
      false,
      { preferOutwardClearance: true, foundationFallback: padFoundationFallback }
    );
  if (!pad2B1) {
    return {
      ok: false,
      adopted: false,
      blockedReason:
        'Could not find an 8x14 clear pad on the Scrap island for Electrolyte & Science Electromagnetic plants.',
      actions: [],
      batches: new Map(),
      inserterFilters: [],
      moduleInstalls: [],
      primaryRecyclerPositions: [],
    };
  }
  reserveRect(padRectsReserved, pad2B1.gx, pad2B1.gz, 8, 14);
  reserveRect(padMarginReserved, pad2B1.gx - 4, pad2B1.gz - 4, 16, 22);
  reserveRect(padMarginTight, pad2B1.gx - 2, pad2B1.gz - 2, 12, 18);

  // Pad 2B-2 (8x12): Superconductor + Supercapacitor (preferring outward EM Plant expansion clearance!)
  const pad2B2 =
    findIslandPad(
      engine,
      padMarginReserved,
      island.islandTiles,
      island.islandTileList,
      8,
      12,
      { gx: pad2B1.gx + 4, gz: pad2B1.gz + 4 },
      preferWideApron,
      { preferOutwardClearance: true }
    ) ??
    findIslandPad(
      engine,
      padMarginTight,
      island.islandTiles,
      island.islandTileList,
      8,
      12,
      { gx: pad2B1.gx + 4, gz: pad2B1.gz + 4 },
      preferWideApron,
      { preferOutwardClearance: true }
    ) ??
    findIslandPad(
      engine,
      padRectsReserved,
      island.islandTiles,
      island.islandTileList,
      8,
      12,
      { gx: pad2B1.gx + 4, gz: pad2B1.gz + 4 },
      false,
      { preferOutwardClearance: true, foundationFallback: padFoundationFallback }
    );
  if (!pad2B2) {
    return {
      ok: false,
      adopted: false,
      blockedReason:
        'Could not find an 8x12 clear pad on the Scrap island for Superconductor & Supercapacitor plants.',
      actions: [],
      batches: new Map(),
      inserterFilters: [],
      moduleInstalls: [],
      primaryRecyclerPositions: [],
    };
  }
  reserveRect(padRectsReserved, pad2B2.gx, pad2B2.gz, 8, 12);
  reserveRect(padMarginReserved, pad2B2.gx - 4, pad2B2.gz - 4, 16, 20);
  reserveRect(padMarginTight, pad2B2.gx - 2, pad2B2.gz - 2, 12, 16);

  const pad2C =
    findIslandPad(
      engine,
      padMarginReserved,
      island.islandTiles,
      island.islandTileList,
      7,
      5,
      { gx: pad2B1.gx + 2, gz: pad2B1.gz + 2 },
      preferWideApron
    ) ??
    findIslandPad(
      engine,
      padMarginTight,
      island.islandTiles,
      island.islandTileList,
      7,
      5,
      { gx: pad2B1.gx + 2, gz: pad2B1.gz + 2 }
    ) ??
    findIslandPad(
      engine,
      padRectsReserved,
      island.islandTiles,
      island.islandTileList,
      7,
      5,
      { gx: pad2B1.gx + 2, gz: pad2B1.gz + 2 },
      false,
      { foundationFallback: padFoundationFallback }
    );
  if (!pad2C) {
    return {
      ok: false,
      adopted: false,
      blockedReason: 'Could not find a 7x5 clear pad on the Scrap island for Accumulator assembly.',
      actions: [],
      batches: new Map(),
      inserterFilters: [],
      moduleInstalls: [],
      primaryRecyclerPositions: [],
    };
  }
  reserveRect(padRectsReserved, pad2C.gx, pad2C.gz, 7, 5);

  // 3. Place up to 10 Electric mining drills on the main scrap component (~6 scrap/s at low power!)
  const scrapDrills = findScrapDrillPlacements(
    engine,
    padRectsReserved,
    island.islandTiles,
    island.mainScrapTiles,
    { gx: pad1.gx, gz: pad1.gz },
    10
  );
  for (const d of scrapDrills) {
    reserveRect(reserved, d.gx, d.gz, 3, 3);
    reserved.add(tileKey(d.dropTile.gx, d.dropTile.gz));
  }
  if (scrapDrills.length === 0) {
    return {
      ok: false,
      adopted: false,
      blockedReason: 'Could not place Electric mining drills on the Zappy World Scrap deposit.',
      actions: [],
      batches: new Map(),
      inserterFilters: [],
      moduleInstalls: [],
      primaryRecyclerPositions: [],
    };
  }

  // 4. Construct Sub-Pad 1 (Scrap Recycling, Secondary Salvage & 3-Recycler Voiding Loop)
  const r1x = pad1.gx;
  const r1z = pad1.gz;
  const pad1Substation = makePoleNode(r1x + 4, r1z + 3, 'substation');
  const primaryRecyclerPositions: GridCoord[] = [
    { gx: r1x + 0, gz: r1z + 2 },
    { gx: r1x + 2, gz: r1z + 2 },
  ];

  const pad1Recyclers: PlannedMachineBuild[] = [
    // Primary Scrap Recyclers R1, R2 (2x4, dir=0)
    buildMachine('furnace', 'recycler', r1x + 0, r1z + 2, 0),
    buildMachine('furnace', 'recycler', r1x + 2, r1z + 2, 0),
    // Void A, Void B (2x4, dir=0) & Void C (2x4, dir=0)
    buildMachine('furnace', 'recycler', r1x + 7, r1z + 2, 0),
    buildMachine('furnace', 'recycler', r1x + 10, r1z + 2, 0),
    buildMachine('furnace', 'recycler', r1x + 12, r1z + 9, 0),
    // Secondary Salvage S1 (iron_gear_wheel -> iron_plate, 2x4 dir=0)
    buildMachine('furnace', 'recycler', r1x + 4, r1z + 9, 0),
    // Secondary Salvage S2 (copper_cable/LDS/AC/PU -> copper_plate/plastic_bar/electronic_circuit, 4x2 dir=1)
    buildMachine('furnace', 'recycler', r1x + 7, r1z + 9, 1),
  ];

  const pad1SortingBuilds: PlannedMachineBuild[] = [
    // Scrap input belt along z = 0 (r1x+0, r1z+0 placed by scrap_belt -> runs East across R1 & R2)
    buildMachine('belt', 'express_transport_belt', r1x + 1, r1z + 0, 1),
    buildMachine('belt', 'express_transport_belt', r1x + 2, r1z + 0, 1),
    buildMachine('belt', 'express_transport_belt', r1x + 3, r1z + 0, 1),
    // Feed R1 & R2 (4x fast_inserter)
    buildMachine('inserter', 'fast_inserter', r1x + 0, r1z + 1, 2),
    buildMachine('inserter', 'fast_inserter', r1x + 1, r1z + 1, 2),
    buildMachine('inserter', 'fast_inserter', r1x + 2, r1z + 1, 2),
    buildMachine('inserter', 'fast_inserter', r1x + 3, r1z + 1, 2),
    // Extract R1 (2x fast_inserter) & R2 (2x fast_inserter: (2,6) unfiltered + (3,6) blacklisting ice)
    // onto Main Sorting Belt z = 7 at x = 0..3 so R2 never backs up under 500-scrap surges while 100% of ice
    // still routes through x=2 -> (2,8), stone through x=3 -> (3,8), and holmium_ore/battery through x=6!
    buildMachine('inserter', 'fast_inserter', r1x + 0, r1z + 6, 2),
    buildMachine('inserter', 'fast_inserter', r1x + 1, r1z + 6, 2),
    buildMachine('inserter', 'fast_inserter', r1x + 2, r1z + 6, 2),
    buildMachine('inserter', 'fast_inserter', r1x + 3, r1z + 6, 2),
    // Main Sorting Belt z = 7 heading East x = 0..11 (express_transport_belt 9.9 items/s = 4.95/s per lane -> ample headroom over R1+R2 surge output!)
    buildMachine('belt', 'express_transport_belt', r1x + 0, r1z + 7, 1),
    buildMachine('belt', 'express_transport_belt', r1x + 1, r1z + 7, 1),
    buildMachine('belt', 'express_transport_belt', r1x + 2, r1z + 7, 1),
    buildMachine('belt', 'express_transport_belt', r1x + 3, r1z + 7, 1),
    buildMachine('belt', 'express_transport_belt', r1x + 4, r1z + 7, 1),
    buildMachine('belt', 'express_transport_belt', r1x + 5, r1z + 7, 1),
    buildMachine('belt', 'express_transport_belt', r1x + 6, r1z + 7, 1),
    buildMachine('belt', 'express_transport_belt', r1x + 7, r1z + 7, 1),
    buildMachine('belt', 'express_transport_belt', r1x + 8, r1z + 7, 1),
    buildMachine('belt', 'express_transport_belt', r1x + 9, r1z + 7, 1),
    buildMachine('belt', 'express_transport_belt', r1x + 10, r1z + 7, 1),
    buildMachine('belt', 'express_transport_belt', r1x + 11, r1z + 7, 1),
    // Facing South (dir=2) into Void C's inserter (12,8) so (12,7) accepts BOTH (11,7) East AND (13,7) West
    // without colliding head-on and NEVER side-loads into any inter-pad belt passing through (12,6)!
    buildMachine('belt', 'express_transport_belt', r1x + 12, r1z + 7, 2),
    buildMachine('belt', 'express_transport_belt', r1x + 13, r1z + 7, 3),

    // Filtered pick-off bulk_inserters on express sorting belt z=7 (tierMult=3.0 -> reachSpeed=13.8 -> 1st-tick capture, zero slip-by!):
    // - Dual holmium_ore catchers at (5,6) -> (5,5) E -> (6,5) N and (6,6) -> (6,5) N (100% capture of 1% holmium_ore!)
    // - stone at (3,8) S (exits S at (3,12)), ice at (2,8) S (exits S at (2,12))
    // - Dual battery catchers at (1,8) S and (6,8) S (exits W at (0,11))
    buildMachine('inserter', 'bulk_inserter', r1x + 5, r1z + 6, 0), // holmium_ore catcher #1 -> (5,5) E -> (6,5) N
    buildMachine('belt', 'fast_transport_belt', r1x + 5, r1z + 5, 1),
    buildMachine('inserter', 'bulk_inserter', r1x + 6, r1z + 6, 0), // holmium_ore catcher #2 -> (6,5)..(6,0) N
    buildMachine('belt', 'fast_transport_belt', r1x + 6, r1z + 5, 0),
    buildMachine('belt', 'fast_transport_belt', r1x + 6, r1z + 4, 0),
    buildMachine('belt', 'fast_transport_belt', r1x + 6, r1z + 3, 0),
    buildMachine('belt', 'fast_transport_belt', r1x + 6, r1z + 2, 0),
    buildMachine('belt', 'fast_transport_belt', r1x + 6, r1z + 1, 0),
    buildMachine('inserter', 'bulk_inserter', r1x + 1, r1z + 8, 2), // battery #1 -> (1,9)..(0,11)
    buildMachine('inserter', 'bulk_inserter', r1x + 2, r1z + 8, 2), // ice -> (2,9)..(2,12)
    buildMachine('inserter', 'bulk_inserter', r1x + 3, r1z + 8, 2), // stone -> (3,9)..(3,12)
    buildMachine('inserter', 'fast_inserter', r1x + 4, r1z + 8, 2), // iron_gear_wheel -> S1
    buildMachine('inserter', 'bulk_inserter', r1x + 7, r1z + 8, 2), // copper_cable/LDS/AC/PU -> S2

    // Secondary Salvage S1 -> iron_plate belt start (r1x+7, r1z+12)
    buildMachine('inserter', 'inserter', r1x + 6, r1z + 12, 1),
    // Secondary Salvage S2 -> pure copper_plate / plastic_bar / electronic_circuit belts + Void C waste dump
    buildMachine('inserter', 'inserter', r1x + 8, r1z + 11, 2), // copper_plate -> (8,12)
    buildMachine('inserter', 'inserter', r1x + 9, r1z + 11, 2), // plastic_bar -> (9,12)
    buildMachine('inserter', 'inserter', r1x + 10, r1z + 11, 2), // electronic_circuit -> (10,12)
    buildMachine('inserter', 'inserter', r1x + 11, r1z + 9, 1), // S2 waste -> Void C
    buildMachine('inserter', 'inserter', r1x + 11, r1z + 10, 1), // S2 sub-waste -> Void C

    // Void A, B, C overflow feeders & ping-pong voiding loop (bulk_inserter at Void C dead-end catcher prevents belt backup)
    buildMachine('inserter', 'fast_inserter', r1x + 7, r1z + 6, 0), // belt -> Void A (blacklists S2 items + holmium_ore)
    buildMachine('inserter', 'fast_inserter', r1x + 8, r1z + 6, 0), // belt -> Void A (blacklists S2 items + holmium_ore)
    buildMachine('inserter', 'fast_inserter', r1x + 10, r1z + 6, 0), // belt -> Void B (unfiltered)
    buildMachine('inserter', 'fast_inserter', r1x + 11, r1z + 6, 0), // belt -> Void B (unfiltered)
    buildMachine('inserter', 'fast_inserter', r1x + 9, r1z + 2, 1), // Void A -> Void B
    buildMachine('inserter', 'inserter', r1x + 9, r1z + 3, 1), // Void A -> Void B
    buildMachine('inserter', 'fast_inserter', r1x + 9, r1z + 4, 3), // Void B -> Void A
    buildMachine('inserter', 'inserter', r1x + 9, r1z + 5, 3), // Void B -> Void A
    buildMachine('inserter', 'bulk_inserter', r1x + 12, r1z + 8, 2), // belt -> Void C (unfiltered end-catcher)
    buildMachine('inserter', 'fast_inserter', r1x + 13, r1z + 8, 0), // Void C -> (13,7) W -> (12,7) S -> Void C

    // Clean non-crowding lead-out belts strictly INSIDE Pad 1 (terminal tiles placed by routers so dir matches!):
    // - battery R1 (1,9) -> (1,10) -> (0,10) -> (0,11) AND R2 downstream pick-off (6,8) -> (6,9..10) -> tunnel (6,11)->(1,11) -> (0,11)
    buildMachine('belt', 'fast_transport_belt', r1x + 1, r1z + 9, 2),
    buildMachine('belt', 'fast_transport_belt', r1x + 1, r1z + 10, 3),
    buildMachine('belt', 'fast_transport_belt', r1x + 0, r1z + 10, 2),
    buildMachine('inserter', 'bulk_inserter', r1x + 6, r1z + 8, 2),
    buildMachine('belt', 'fast_transport_belt', r1x + 6, r1z + 9, 2),
    buildMachine('belt', 'fast_transport_belt', r1x + 6, r1z + 10, 2),
    buildMachine('tunnel', 'express_underground_belt', r1x + 6, r1z + 11, 3),
    buildMachine('tunnel', 'express_underground_belt', r1x + 1, r1z + 11, 3),
    // - ice (2,9) -> (2,10) -> (2,11) -> starts at (r1x+2, r1z+12)
    buildMachine('belt', 'fast_transport_belt', r1x + 2, r1z + 9, 2),
    buildMachine('belt', 'fast_transport_belt', r1x + 2, r1z + 10, 2),
    buildMachine('belt', 'fast_transport_belt', r1x + 2, r1z + 11, 2),
    // - stone (3,9) -> (3,10) -> (3,11) -> starts at (r1x+3, r1z+12)
    buildMachine('belt', 'fast_transport_belt', r1x + 3, r1z + 9, 2),
    buildMachine('belt', 'fast_transport_belt', r1x + 3, r1z + 10, 2),
    buildMachine('belt', 'fast_transport_belt', r1x + 3, r1z + 11, 2),
  ];

  const inserterFilters: ZappyInserterFilterSpec[] = [
    // R2 second extractor at (3,6) blacklists ice so 100% of R2's ice still flows past the ice pick-off at (2,8)
    { gx: r1x + 3, gz: r1z + 6, filterMode: 'blacklist', filters: ['ice'] },
    { gx: r1x + 5, gz: r1z + 6, filterMode: 'whitelist', filters: ['holmium_ore'] },
    { gx: r1x + 6, gz: r1z + 6, filterMode: 'whitelist', filters: ['holmium_ore'] },
    { gx: r1x + 1, gz: r1z + 8, filterMode: 'whitelist', filters: ['battery'] },
    { gx: r1x + 6, gz: r1z + 8, filterMode: 'whitelist', filters: ['battery'] },
    { gx: r1x + 2, gz: r1z + 8, filterMode: 'whitelist', filters: ['ice'] },
    { gx: r1x + 3, gz: r1z + 8, filterMode: 'whitelist', filters: ['stone'] },
    { gx: r1x + 4, gz: r1z + 8, filterMode: 'whitelist', filters: ['iron_gear_wheel'] },
    {
      gx: r1x + 7,
      gz: r1z + 8,
      filterMode: 'whitelist',
      filters: ['copper_cable', 'low_density_structure', 'advanced_circuit', 'processing_unit'],
    },
    { gx: r1x + 6, gz: r1z + 12, filterMode: 'whitelist', filters: ['iron_plate'] },
    { gx: r1x + 8, gz: r1z + 11, filterMode: 'whitelist', filters: ['copper_plate'] },
    { gx: r1x + 9, gz: r1z + 11, filterMode: 'whitelist', filters: ['plastic_bar'] },
    { gx: r1x + 10, gz: r1z + 11, filterMode: 'whitelist', filters: ['electronic_circuit'] },
    {
      gx: r1x + 11,
      gz: r1z + 9,
      filterMode: 'whitelist',
      filters: ['steel_plate', 'copper_cable', 'advanced_circuit'],
    },
    {
      gx: r1x + 11,
      gz: r1z + 10,
      filterMode: 'whitelist',
      filters: ['iron_plate', 'stone', 'stone_brick', 'iron_ore'],
    },
    // Void A blacklists S2's 4 inputs + holmium_ore (5-slot max) so S2 at x=7 gets priority, while Void B & C void overflow!
    {
      gx: r1x + 7,
      gz: r1z + 6,
      filterMode: 'blacklist',
      filters: ['copper_cable', 'low_density_structure', 'advanced_circuit', 'processing_unit', 'holmium_ore'],
    },
    {
      gx: r1x + 8,
      gz: r1z + 6,
      filterMode: 'blacklist',
      filters: ['copper_cable', 'low_density_structure', 'advanced_circuit', 'processing_unit', 'holmium_ore'],
    },
  ];

  // 5. Construct Sub-Pad 2A (Chemistry & Holmium Plate)
  const c2x = pad2A.gx;
  const c2z = pad2A.gz;
  const pad2ASubstation = makePoleNode(c2x + 5, c2z + 8, 'substation');
  const pad2AMachines: PlannedMachineBuild[] = [
    buildMachine('assembler', 'chemical_plant', c2x + 2, c2z + 8, 0, 'ice_melting'),
    buildMachine('assembler', 'chemical_plant', c2x + 7, c2z + 4, 0, 'holmium_solution'),
    buildMachine('assembler', 'chemical_plant', c2x + 2, c2z + 4, 0, 'heavy_oil_cracking'),
    // dir = 2 rotates assembling_machine_2 fluid input port to SOUTH (c2x+7, c2z+2 S)
    buildMachine('assembler', 'assembling_machine_2', c2x + 6, c2z + 0, 2, 'holmium_plate'),
  ];
  const pad2APipesAndInserters: PlannedMachineBuild[] = [
    // Water header: ice_melting (c2x+2, c2z+8 N) -> heavy_oil_cracking S-Left (c2x+2, c2z+6 S) & holmium_solution (c2x+7, c2z+6 S)
    buildMachine('chest', 'pipe', c2x + 2, c2z + 7, 0),
    buildMachine('chest', 'pipe_to_ground', c2x + 3, c2z + 7, 1),
    buildMachine('chest', 'pipe_to_ground', c2x + 5, c2z + 7, 3),
    buildMachine('chest', 'pipe', c2x + 6, c2z + 7, 0),
    buildMachine('chest', 'pipe', c2x + 7, c2z + 7, 0),
    // Heavy oil underground dive under ice_melting -> heavy_oil_cracking S-Right (c2x+4, c2z+6 S)
    buildMachine('chest', 'pipe_to_ground', c2x + 4, c2z + 7, 2),
    buildMachine('chest', 'pipe_to_ground', c2x + 4, c2z + 11, 0),
    buildMachine('chest', 'pipe', c2x + 4, c2z + 12, 0),
    buildMachine('chest', 'pipe', c2x + 3, c2z + 12, 0),
    // Holmium solution reserve tank at [3..5, 0..2] (SE corner port (5,2) S -> (5,3)-(6,3)-(7,3)-(8,3)-(9,3))
    // Wired via red circuit wire to holmium_plate (> 45) so Electrolyte & EM Science always have guaranteed Holmium solution!
    buildMachine('chest', 'storage_tank', c2x + 3, c2z + 0, 0),
    buildMachine('chest', 'pipe', c2x + 5, c2z + 3, 0),
    buildMachine('chest', 'pipe', c2x + 6, c2z + 3, 0),
    // Holmium solution direct bridge from output box 0 (c2x+7, c2z+4 N) to holmium_plate + external port (c2x+9, c2z+3)
    buildMachine('chest', 'pipe', c2x + 7, c2z + 3, 0),
    buildMachine('chest', 'pipe', c2x + 8, c2z + 3, 0),
    buildMachine('chest', 'pipe', c2x + 9, c2z + 3, 0),
    // Light oil exit port
    buildMachine('chest', 'pipe', c2x + 2, c2z + 3, 0),
    // Dead-end Pad 2A intakes + priority stone intake for holmium_solution over electrolyte forwarder
    buildMachine('inserter', 'inserter', c2x + 1, c2z + 9, 1), // ice -> ice_melting
    buildMachine('inserter', 'inserter', c2x + 10, c2z + 4, 3), // holmium_ore (11,4) -> holmium_solution
    buildMachine('inserter', 'fast_inserter', c2x + 10, c2z + 6, 3), // stone (11,6) -> holmium_solution (1st priority!)
    buildMachine('inserter', 'inserter', c2x + 11, c2z + 7, 2), // forwards surplus stone (11,6) -> (11,8) -> electrolyte
    buildMachine('inserter', 'inserter', c2x + 9, c2z + 1, 1), // holmium_plate -> (c2x+10, c2z+1) belt
  ];

  // 6. Construct Pad 2B-1 (Electrolyte + EM Science, 8x14), Pad 2B-2 (Superconductor + Supercapacitor, 8x12), Pad 2C (Accumulator, 7x5)
  const e1x = pad2B1.gx;
  const e1z = pad2B1.gz;
  const pad2B1Substation = makePoleNode(e1x + 6, e1z + 6, 'substation');
  const scienceChestPos: GridCoord = { gx: e1x + 0, gz: e1z + 1 };

  const e2x = pad2B2.gx;
  const e2z = pad2B2.gz;
  const pad2B2Substation = makePoleNode(e2x + 6, e2z + 9, 'substation');

  // Place electromagnetic_science_pack FIRST so it steps before electrolyte on shared holmium_solution!
  const pad2BMachines: PlannedMachineBuild[] = [
    buildMachine(
      'assembler',
      'electromagnetic_plant',
      e1x + 2,
      e1z + 0,
      0,
      'electromagnetic_science_pack'
    ),
    buildMachine('assembler', 'electromagnetic_plant', e1x + 1, e1z + 6, 0, 'electrolyte'),
    buildMachine('assembler', 'electromagnetic_plant', e2x + 2, e2z + 6, 0, 'superconductor'),
    buildMachine('assembler', 'electromagnetic_plant', e2x + 2, e2z + 0, 0, 'supercapacitor'),
  ];

  const pad2BPipesAndInserters: PlannedMachineBuild[] = [
    // --- Pad 2B-1 (Electrolyte + EM Science) ---
    // Electrolyte network: EM #1 output box 0 (e1x+2, e1z+6 N) -> (2,5)-(3,5)-(3,4) -> EM #4 S-Left (3,3 S) & exit East (4..7,5)
    buildMachine('chest', 'pipe', e1x + 2, e1z + 5, 0),
    buildMachine('chest', 'pipe', e1x + 3, e1z + 5, 0),
    buildMachine('chest', 'pipe', e1x + 3, e1z + 4, 0),
    buildMachine('chest', 'pipe', e1x + 4, e1z + 5, 0),
    buildMachine('chest', 'pipe', e1x + 5, e1z + 5, 0),
    buildMachine('chest', 'pipe', e1x + 6, e1z + 5, 0),
    buildMachine('chest', 'pipe', e1x + 7, e1z + 5, 0),
    // Holmium solution: EM #4 S-Right (e1x+4, e1z+3 S) underground dive under electrolyte & EM #1 -> (e1x+4, e1z+10) -> header (3..5, 11) + EM #1 S-Right (e1x+3, e1z+9 S)
    buildMachine('chest', 'pipe_to_ground', e1x + 4, e1z + 4, 2),
    buildMachine('chest', 'pipe_to_ground', e1x + 4, e1z + 10, 0),
    buildMachine('chest', 'pipe', e1x + 3, e1z + 10, 0),
    buildMachine('chest', 'pipe', e1x + 3, e1z + 11, 0),
    buildMachine('chest', 'pipe', e1x + 4, e1z + 11, 0),
    buildMachine('chest', 'pipe', e1x + 5, e1z + 11, 0),
    // Heavy oil to EM #1 S-Left (e1x+2, e1z+9 S) via pipe_to_ground so it NEVER mixes East with (e1x+3, e1z+10) holmium_solution!
    buildMachine('chest', 'pipe_to_ground', e1x + 2, e1z + 10, 2),
    buildMachine('chest', 'pipe_to_ground', e1x + 2, e1z + 12, 0),
    buildMachine('chest', 'pipe', e1x + 2, e1z + 13, 0),
    // Pad 2B-1 Inserters
    buildMachine('inserter', 'inserter', e1x + 5, e1z + 8, 3), // stone (6,8) -> EM #1 (4,8)
    buildMachine('inserter', 'inserter', e1x + 6, e1z + 1, 3), // supercapacitor (7,1) -> EM #4 (5,1)
    buildMachine('inserter', 'inserter', e1x + 1, e1z + 2, 1), // accumulator (0,2) -> EM #4 (2,2)
    buildMachine('inserter', 'inserter', e1x + 1, e1z + 1, 3), // EM #4 (2,1) -> output steel_chest (0,1)
    buildMachine('chest', 'steel_chest', scienceChestPos.gx, scienceChestPos.gz, 0),

    // --- Pad 2B-2 (Superconductor + Supercapacitor) ---
    // Electrolyte intake along z=5 from West (e2x+0..3, e2z+5) -> (3,4) into EM #3 (e2x+3, e2z+3 S), leaving (0,4) free for Battery forwarder!
    buildMachine('chest', 'pipe', e2x + 0, e2z + 5, 0),
    buildMachine('chest', 'pipe', e2x + 1, e2z + 5, 0),
    buildMachine('chest', 'pipe', e2x + 2, e2z + 5, 0),
    buildMachine('chest', 'pipe', e2x + 3, e2z + 5, 0),
    buildMachine('chest', 'pipe', e2x + 3, e2z + 4, 0),
    // Light oil intake to EM #2 (e2x+3, e2z+9 S)
    buildMachine('chest', 'pipe', e2x + 3, e2z + 10, 0),
    buildMachine('chest', 'pipe', e2x + 3, e2z + 11, 0),
    // Pad 2B-2 Inserters & internal holmium_plate/battery dead-end forwarders (100% capture, zero slip-by!)
    buildMachine('inserter', 'inserter', e2x + 1, e2z + 7, 1), // copper_plate (0,7) -> EM #2 (2,7)
    buildMachine('inserter', 'inserter', e2x + 1, e2z + 8, 1), // plastic_bar (0,8) -> EM #2 (2,8)
    buildMachine('inserter', 'long_handed_inserter', e2x + 5, e2z + 4, 0), // EM #2 (5,6) -> EM #3 (5,2)
    buildMachine('inserter', 'inserter', e2x + 1, e2z + 1, 1), // electronic_circuit (0,1) -> EM #3 (2,1)
    buildMachine('inserter', 'fast_inserter', e2x + 1, e2z + 2, 1), // battery (0,2) -> EM #3 (1st priority, finite 4-cap!)
    buildMachine('inserter', 'inserter', e2x + 0, e2z + 3, 2), // forwards surplus batteries (0,2) -> (0,4) -> Accumulator
    // Holmium plate dead-ends at Supercapacitor (7,3) (finite 4-plate buffer!) then forwards South to Superconductor (7,7)!
    buildMachine('inserter', 'fast_inserter', e2x + 6, e2z + 3, 3), // holmium_plate dead-end (7,3) -> EM #3 (1st priority!)
    buildMachine('inserter', 'inserter', e2x + 7, e2z + 4, 2), // forwards surplus holmium_plate (7,3) -> (7,5)..(7,7) -> EM #2
    buildMachine('belt', 'fast_transport_belt', e2x + 7, e2z + 5, 2),
    buildMachine('belt', 'fast_transport_belt', e2x + 7, e2z + 6, 2),
    buildMachine('belt', 'fast_transport_belt', e2x + 7, e2z + 7, 2),
    buildMachine('inserter', 'inserter', e2x + 6, e2z + 7, 3), // holmium_plate (7,7) -> EM #2 (superconductor)
    buildMachine('inserter', 'inserter', e2x + 6, e2z + 1, 1), // EM #3 (5,1) -> supercapacitor (7,1)
  ];

  // Sub-Pad 2C (Accumulator Assembling Machine 2 — NEVER Electromagnetic Plant!)
  const a2x = pad2C.gx;
  const a2z = pad2C.gz;
  const pad2CMachines: PlannedMachineBuild[] = [
    buildMachine('assembler', 'assembling_machine_2', a2x + 2, a2z + 1, 0, 'accumulator'),
  ];
  const pad2CInserters: PlannedMachineBuild[] = [
    buildMachine('inserter', 'inserter', a2x + 1, a2z + 1, 1), // iron_plate (0,1) -> accumulator assembler
    buildMachine('inserter', 'inserter', a2x + 1, a2z + 3, 1), // battery (0,3) -> accumulator assembler
    buildMachine('inserter', 'inserter', a2x + 5, a2z + 2, 1), // accumulator -> (6,2) belt start
  ];

  // 7. Track all 5 disjoint fluid pipe tile sets to guarantee 0 fluid mixing (`F14-T2-04`)
  const waterPipeTiles = new Set<string>([
    tileKey(c2x + 2, c2z + 7),
    tileKey(c2x + 3, c2z + 7),
    tileKey(c2x + 5, c2z + 7),
    tileKey(c2x + 6, c2z + 7),
    tileKey(c2x + 7, c2z + 7),
  ]);
  const electrolytePipeTiles = new Set<string>([
    tileKey(e1x + 2, e1z + 5),
    tileKey(e1x + 3, e1z + 4),
    tileKey(e1x + 3, e1z + 5),
    tileKey(e1x + 4, e1z + 5),
    tileKey(e1x + 5, e1z + 5),
    tileKey(e1x + 6, e1z + 5),
    tileKey(e1x + 7, e1z + 5),
    tileKey(e2x + 0, e2z + 5),
    tileKey(e2x + 1, e2z + 5),
    tileKey(e2x + 2, e2z + 5),
    tileKey(e2x + 3, e2z + 5),
    tileKey(e2x + 3, e2z + 4),
  ]);
  const lightOilPipeTiles = new Set<string>([
    tileKey(c2x + 2, c2z + 3),
    tileKey(e2x + 3, e2z + 10),
    tileKey(e2x + 3, e2z + 11),
  ]);
  const holmiumSolPipeTiles = new Set<string>([
    tileKey(c2x + 3, c2z + 0),
    tileKey(c2x + 4, c2z + 0),
    tileKey(c2x + 5, c2z + 0),
    tileKey(c2x + 3, c2z + 1),
    tileKey(c2x + 4, c2z + 1),
    tileKey(c2x + 5, c2z + 1),
    tileKey(c2x + 3, c2z + 2),
    tileKey(c2x + 4, c2z + 2),
    tileKey(c2x + 5, c2z + 2),
    tileKey(c2x + 5, c2z + 3),
    tileKey(c2x + 6, c2z + 3),
    tileKey(c2x + 7, c2z + 3),
    tileKey(c2x + 8, c2z + 3),
    tileKey(c2x + 9, c2z + 3),
    tileKey(e1x + 4, e1z + 4),
    tileKey(e1x + 4, e1z + 10),
    tileKey(e1x + 3, e1z + 10),
    tileKey(e1x + 3, e1z + 11),
    tileKey(e1x + 4, e1z + 11),
    tileKey(e1x + 5, e1z + 11),
  ]);
  const heavyOilPipeTiles = new Set<string>([
    tileKey(c2x + 4, c2z + 7),
    tileKey(c2x + 4, c2z + 11),
    tileKey(c2x + 4, c2z + 12),
    tileKey(c2x + 3, c2z + 12),
    tileKey(e1x + 2, e1z + 10),
    tileKey(e1x + 2, e1z + 12),
    tileKey(e1x + 2, e1z + 13),
    tileKey(island.shoreline.pipeStart.gx, island.shoreline.pipeStart.gz),
  ]);

  // Reserve EXACT built machine/pipe/inserter/substation footprints across all 5 pads (never blocking empty interior space!)
  const reservePlannedList = (list: readonly PlannedMachineBuild[]): void => {
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      const { w, h } = computeMachineSizeForDir(b.machineType, b.dir, b.toolId);
      reserveRect(reserved, b.gx, b.gz, w, h);
    }
  };
  reserveRect(reserved, pad1Substation.gx, pad1Substation.gz, 2, 2);
  reserveRect(reserved, pad2ASubstation.gx, pad2ASubstation.gz, 2, 2);
  reserveRect(reserved, pad2B1Substation.gx, pad2B1Substation.gz, 2, 2);
  reserveRect(reserved, pad2B2Substation.gx, pad2B2Substation.gz, 2, 2);
  reservePlannedList(pad1Recyclers);
  reservePlannedList(pad1SortingBuilds);
  reservePlannedList(pad2AMachines);
  reservePlannedList(pad2APipesAndInserters);
  reservePlannedList(pad2BMachines);
  reservePlannedList(pad2BPipesAndInserters);
  reservePlannedList(pad2CMachines);
  reservePlannedList(pad2CInserters);

  // Reserve recycler auto-eject chute tiles so inter-pad belts can NEVER pass in front of Void A/B/C or S1 and get contaminated!
  for (const chute of [
    { gx: r1x + 7, gz: r1z + 1 },
    { gx: r1x + 8, gz: r1z + 1 },
    { gx: r1x + 10, gz: r1z + 1 },
    { gx: r1x + 11, gz: r1z + 1 },
    { gx: r1x + 4, gz: r1z + 13 },
    { gx: r1x + 5, gz: r1z + 13 },
    { gx: r1x + 12, gz: r1z + 13 },
    { gx: r1x + 13, gz: r1z + 13 },
    // Guard dead-end holmium_plate feed belt (e2x+7, e2z+7) dir=2 so no passing belt steals items into a loop!
    { gx: e2x + 7, gz: e2z + 8 },
  ]) {
    reserved.add(tileKey(chute.gx, chute.gz));
  }

  // Reserve EVERY belt/pipe start & goal endpoint BEFORE routing so no earlier route ever walks across a later port!
  for (const pt of [
    { gx: r1x + 0, gz: r1z + 0 },
    { gx: r1x + 6, gz: r1z + 0 },
    { gx: r1x + 0, gz: r1z + 11 },
    { gx: r1x + 2, gz: r1z + 12 },
    { gx: r1x + 3, gz: r1z + 12 },
    { gx: r1x + 7, gz: r1z + 12 },
    { gx: r1x + 8, gz: r1z + 12 },
    { gx: r1x + 9, gz: r1z + 12 },
    { gx: r1x + 10, gz: r1z + 12 },
    { gx: c2x + 0, gz: c2z + 9 },
    { gx: c2x + 10, gz: c2z + 1 },
    { gx: c2x + 11, gz: c2z + 4 },
    { gx: c2x + 11, gz: c2z + 6 },
    { gx: c2x + 11, gz: c2z + 8 },
    { gx: e1x + 0, gz: e1z + 2 },
    { gx: e1x + 7, gz: e1z + 1 },
    { gx: e1x + 6, gz: e1z + 8 },
    { gx: e2x + 0, gz: e2z + 1 },
    { gx: e2x + 0, gz: e2z + 2 },
    { gx: e2x + 0, gz: e2z + 4 },
    { gx: e2x + 0, gz: e2z + 7 },
    { gx: e2x + 0, gz: e2z + 8 },
    { gx: e2x + 7, gz: e2z + 1 },
    { gx: e2x + 7, gz: e2z + 3 },
    { gx: a2x + 0, gz: a2z + 1 },
    { gx: a2x + 0, gz: a2z + 3 },
    { gx: a2x + 6, gz: a2z + 2 },
  ]) {
    reserved.add(tileKey(pt.gx, pt.gz));
  }

  // Helper to run the full pipeline + belt routing pass with configurable stub depth, belt ordering,
  // and optional conditional Foundation fallback over shallow Heavy oil ocean when zero-ore routing
  // is constrained on tight Scrap islands.
  const routeAllPipesAndBelts = (
    useTwoTileStubs: boolean,
    battFirst: boolean,
    reverseExtra = false,
    landfillOptions?: TutorialLandfillOptions,
    reserveHolmStubs = false,
    heavyFirst = false,
    relaxCopperStub = false
  ): {
    ok: boolean;
    blockedReason?: string;
    reserved: Set<string>;
    foundationTiles: GridCoord[];
    heavyOilBuilds: PlannedMachineBuild[];
    lightBuilds: PlannedMachineBuild[];
    holmiumSolBuilds: PlannedMachineBuild[];
    electrolyteBuilds: PlannedMachineBuild[];
    scrapBeltBuilds: PlannedMachineBuild[];
    interPadBeltBuilds: PlannedMachineBuild[];
  } => {
    const passReserved = new Set<string>(reserved);
    const passOreBlocked = new Set<string>(oreBlocked);
    const passWater = new Set<string>(waterPipeTiles);
    const passElec = new Set<string>(electrolytePipeTiles);
    const passLight = new Set<string>(lightOilPipeTiles);
    const passHolm = new Set<string>(holmiumSolPipeTiles);
    const passHeavy = new Set<string>(heavyOilPipeTiles);
    const passFoundationTiles: GridCoord[] = [];
    const recordFoundation = (tiles?: readonly GridCoord[]): void => {
      if (!tiles || tiles.length === 0) return;
      for (let i = 0; i < tiles.length; i++) passFoundationTiles.push(tiles[i]);
    };

    const addPassStubs = (list: GridCoord[], pts: readonly GridCoord[]): void => {
      for (const pt of pts) {
        if (isDryPlateauAvailable(engine, passReserved, island.islandTiles, pt.gx, pt.gz, 1, 1, true)) {
          list.push(pt);
          passReserved.add(tileKey(pt.gx, pt.gz));
        }
      }
    };

    const pipeStubElec: GridCoord[] = [];
    const pipeStubHolm: GridCoord[] = [];
    const pipeStubLight: GridCoord[] = [];
    addPassStubs(pipeStubElec, [
      { gx: e1x + 7, gz: e1z + 4 },
      { gx: e1x + 6, gz: e1z + 4 },
      { gx: e2x - 1, gz: e2z + 5 },
    ]);
    addPassStubs(pipeStubHolm, [
      { gx: c2x + 9, gz: c2z + 2 },
      { gx: c2x + 10, gz: c2z + 3 },
      { gx: e1x + 5, gz: e1z + 12 },
      { gx: e1x + 6, gz: e1z + 11 },
    ]);
    addPassStubs(pipeStubLight, [
      { gx: c2x + 1, gz: c2z + 3 },
      { gx: c2x + 0, gz: c2z + 3 },
      { gx: c2x + 1, gz: c2z + 2 },
      { gx: e2x + 2, gz: e2z + 11 },
      { gx: e2x + 4, gz: e2z + 11 },
      { gx: e2x + 3, gz: e2z + 12 },
    ]);

    const bStubIce: GridCoord[] = [];
    const bStubStoneA: GridCoord[] = [];
    const bStubStoneB: GridCoord[] = [];
    const bStubBattIn: GridCoord[] = [];
    const bStubBattOut: GridCoord[] = [];
    const bStubHolm: GridCoord[] = [];
    const bStubIron: GridCoord[] = [];
    const bStubCopper: GridCoord[] = [];
    const bStubPlastic: GridCoord[] = [];
    const bStubCircuit: GridCoord[] = [];
    const bStubHolmPlate: GridCoord[] = [];
    const bStubSupercap: GridCoord[] = [];
    const bStubAccum: GridCoord[] = [];
    if (reserveHolmStubs) {
      addPassStubs(
        bStubHolm,
        useTwoTileStubs
          ? [
              { gx: r1x + 6, gz: r1z - 1 },
              { gx: r1x + 6, gz: r1z - 2 },
              { gx: c2x + 12, gz: c2z + 4 },
              { gx: c2x + 13, gz: c2z + 4 },
            ]
          : [
              { gx: r1x + 6, gz: r1z - 1 },
              { gx: c2x + 12, gz: c2z + 4 },
            ]
      );
    }
    addPassStubs(
      bStubIce,
      useTwoTileStubs
        ? [
            { gx: r1x + 2, gz: r1z + 13 },
            { gx: r1x + 2, gz: r1z + 14 },
            { gx: c2x - 1, gz: c2z + 9 },
            { gx: c2x - 2, gz: c2z + 9 },
          ]
        : [
            { gx: r1x + 2, gz: r1z + 13 },
            { gx: c2x - 1, gz: c2z + 9 },
          ]
    );
    addPassStubs(
      bStubStoneA,
      useTwoTileStubs
        ? [
            { gx: r1x + 3, gz: r1z + 13 },
            { gx: r1x + 3, gz: r1z + 14 },
            { gx: c2x + 12, gz: c2z + 6 },
            { gx: c2x + 13, gz: c2z + 6 },
          ]
        : [
            { gx: r1x + 3, gz: r1z + 13 },
            { gx: c2x + 12, gz: c2z + 6 },
          ]
    );
    addPassStubs(
      bStubStoneB,
      useTwoTileStubs
        ? [
            { gx: c2x + 12, gz: c2z + 8 },
            { gx: c2x + 13, gz: c2z + 8 },
            { gx: e1x + 7, gz: e1z + 8 },
          ]
        : [
            { gx: c2x + 12, gz: c2z + 8 },
            { gx: e1x + 7, gz: e1z + 8 },
          ]
    );
    addPassStubs(
      bStubBattIn,
      useTwoTileStubs
        ? [
            { gx: r1x - 1, gz: r1z + 11 },
            { gx: r1x + 0, gz: r1z + 12 },
            { gx: e2x - 1, gz: e2z + 2 },
            { gx: e2x - 2, gz: e2z + 2 },
          ]
        : [
            { gx: r1x + 0, gz: r1z + 12 },
            { gx: e2x - 1, gz: e2z + 2 },
          ]
    );
    addPassStubs(
      bStubBattOut,
      useTwoTileStubs
        ? [
            { gx: e2x - 1, gz: e2z + 4 },
            { gx: e2x - 2, gz: e2z + 4 },
            { gx: a2x - 1, gz: a2z + 3 },
          ]
        : [
            { gx: e2x - 1, gz: e2z + 4 },
            { gx: a2x - 1, gz: a2z + 3 },
          ]
    );
    addPassStubs(
      bStubIron,
      useTwoTileStubs
        ? [
            { gx: r1x + 7, gz: r1z + 13 },
            { gx: a2x - 1, gz: a2z + 1 },
          ]
        : [
            { gx: r1x + 7, gz: r1z + 13 },
            { gx: a2x - 1, gz: a2z + 1 },
          ]
    );
    addPassStubs(
      bStubCopper,
      useTwoTileStubs
        ? [
            { gx: r1x + 8, gz: r1z + 13 },
            { gx: r1x + 8, gz: r1z + 14 },
            { gx: r1x + 8, gz: r1z + 15 },
            { gx: e2x - 1, gz: e2z + 7 },
            { gx: e2x - 2, gz: e2z + 7 },
          ]
        : relaxCopperStub
          ? [
              { gx: r1x + 8, gz: r1z + 13 },
              { gx: e2x - 1, gz: e2z + 7 },
            ]
          : [
              { gx: r1x + 8, gz: r1z + 13 },
              { gx: r1x + 8, gz: r1z + 14 },
              { gx: e2x - 1, gz: e2z + 7 },
            ]
    );
    addPassStubs(
      bStubPlastic,
      useTwoTileStubs
        ? [
            { gx: r1x + 9, gz: r1z + 13 },
            { gx: r1x + 9, gz: r1z + 14 },
            { gx: e2x - 1, gz: e2z + 8 },
            { gx: e2x - 2, gz: e2z + 8 },
          ]
        : [
            { gx: r1x + 9, gz: r1z + 13 },
            { gx: e2x - 1, gz: e2z + 8 },
          ]
    );
    addPassStubs(
      bStubCircuit,
      useTwoTileStubs
        ? [
            { gx: r1x + 10, gz: r1z + 13 },
            { gx: e2x - 1, gz: e2z + 1 },
            { gx: e2x - 2, gz: e2z + 1 },
          ]
        : [
            { gx: r1x + 10, gz: r1z + 13 },
            { gx: e2x - 1, gz: e2z + 1 },
          ]
    );
    addPassStubs(bStubHolmPlate, [
      { gx: c2x + 10, gz: c2z + 0 },
      { gx: c2x + 11, gz: c2z + 1 },
      { gx: e2x + 8, gz: e2z + 3 },
    ]);
    addPassStubs(bStubSupercap, [
      { gx: e2x + 8, gz: e2z + 1 },
      { gx: e2x + 7, gz: e2z + 0 },
      { gx: e1x + 8, gz: e1z + 1 },
      { gx: e1x + 7, gz: e1z + 0 },
    ]);
    addPassStubs(
      bStubAccum,
      useTwoTileStubs
        ? [
            { gx: a2x + 7, gz: a2z + 2 },
            { gx: a2x + 8, gz: a2z + 2 },
            { gx: e1x - 1, gz: e1z + 2 },
            { gx: e1x - 2, gz: e1z + 2 },
          ]
        : [
            { gx: a2x + 7, gz: a2z + 2 },
            { gx: e1x - 1, gz: e1z + 2 },
          ]
    );

    const failPass = (blockedReason: string) => ({
      ok: false,
      blockedReason,
      reserved: passReserved,
      foundationTiles: [],
      heavyOilBuilds: [],
      lightBuilds: [],
      holmiumSolBuilds: [],
      electrolyteBuilds: [],
      scrapBeltBuilds: [],
      interPadBeltBuilds: [],
    });

    // 8. Pipelines
    let electrolyteRoute: ReturnType<typeof routeZappyPipe> = null;
    let lightRoute: ReturnType<typeof routeZappyPipe> = null;
    let holmiumSolRoute: ReturnType<typeof routeZappyPipe> = null;
    const heavyOilBuilds: PlannedMachineBuild[] = [];

    const routeHeavyPipelines = (): string | null => {
      const nonHeavyFluids = new Set<string>([...passWater, ...passElec, ...passLight, ...passHolm]);
      passReserved.add(tileKey(c2x + 3, c2z + 12));
      const heavyToPad2A = routeZappyPipe(
        engine,
        island.shoreline.pipeStart,
        { gx: c2x + 4, gz: c2z + 12 },
        passReserved,
        passOreBlocked,
        nonHeavyFluids,
        undefined,
        landfillOptions
      );
      if (!heavyToPad2A) return 'Could not route Heavy oil pipeline from Offshore pump to Heavy oil cracking.';
      recordFoundation(heavyToPad2A.landfillTiles);
      for (let i = 0; i < heavyToPad2A.builds.length - 1; i++) heavyOilBuilds.push(heavyToPad2A.builds[i]);
      for (const pt of heavyToPad2A.pipeTiles) passHeavy.add(tileKey(pt.gx, pt.gz));

      let heavyToPad2B1 = routeZappyPipe(
        engine,
        { gx: c2x + 3, gz: c2z + 12 },
        { gx: e1x + 2, gz: e1z + 13 },
        passReserved,
        passOreBlocked,
        nonHeavyFluids,
        undefined,
        landfillOptions
      );
      if (!heavyToPad2B1) {
        const candidates = [...heavyToPad2A.builds]
          .filter((b) => b.toolId === 'pipe')
          .sort(
            (a, b) =>
              Math.hypot(a.gx - (e1x + 2), a.gz - (e1z + 13)) -
              Math.hypot(b.gx - (e1x + 2), b.gz - (e1z + 13))
          );
        for (let i = 0; i < Math.min(8, candidates.length); i++) {
          const cand = routeZappyPipe(
            engine,
            { gx: candidates[i].gx, gz: candidates[i].gz },
            { gx: e1x + 2, gz: e1z + 13 },
            passReserved,
            passOreBlocked,
            nonHeavyFluids,
            undefined,
            landfillOptions
          );
          if (cand) {
            heavyToPad2B1 = cand;
            break;
          }
        }
      }
      if (!heavyToPad2B1) return 'Could not branch Heavy oil pipeline to Electrolyte Electromagnetic plant.';
      recordFoundation(heavyToPad2B1.landfillTiles);
      for (let i = 1; i < heavyToPad2B1.builds.length - 1; i++) heavyOilBuilds.push(heavyToPad2B1.builds[i]);
      for (const pt of heavyToPad2B1.pipeTiles) passHeavy.add(tileKey(pt.gx, pt.gz));
      return null;
    };

    const routeInternalPipelines = (): string | null => {
      electrolyteRoute = routeZappyPipe(
        engine,
        { gx: e1x + 7, gz: e1z + 5 },
        { gx: e2x + 0, gz: e2z + 5 },
        passReserved,
        passOreBlocked,
        new Set<string>([...passWater, ...passHeavy, ...passLight, ...passHolm]),
        pipeStubElec,
        landfillOptions
      );
      if (!electrolyteRoute) return 'Could not route Electrolyte pipeline to Supercapacitor Electromagnetic plant.';
      recordFoundation(electrolyteRoute.landfillTiles);
      for (const pt of electrolyteRoute.pipeTiles) passElec.add(tileKey(pt.gx, pt.gz));

      lightRoute = routeZappyPipe(
        engine,
        { gx: c2x + 2, gz: c2z + 3 },
        { gx: e2x + 3, gz: e2z + 11 },
        passReserved,
        passOreBlocked,
        new Set<string>([...passWater, ...passElec, ...passHeavy, ...passHolm]),
        pipeStubLight,
        landfillOptions
      );
      if (!lightRoute) return 'Could not route Light oil pipeline to Superconductor Electromagnetic plant.';
      recordFoundation(lightRoute.landfillTiles);
      for (const pt of lightRoute.pipeTiles) passLight.add(tileKey(pt.gx, pt.gz));

      holmiumSolRoute = routeZappyPipe(
        engine,
        { gx: c2x + 9, gz: c2z + 3 },
        { gx: e1x + 5, gz: e1z + 11 },
        passReserved,
        passOreBlocked,
        new Set<string>([...passWater, ...passElec, ...passHeavy, ...passLight]),
        pipeStubHolm,
        landfillOptions
      );
      if (!holmiumSolRoute) return 'Could not route Holmium solution pipeline to Electromagnetic plants.';
      recordFoundation(holmiumSolRoute.landfillTiles);
      for (const pt of holmiumSolRoute.pipeTiles) passHolm.add(tileKey(pt.gx, pt.gz));
      return null;
    };

    if (heavyFirst) {
      const hErr = routeHeavyPipelines();
      if (hErr) return failPass(hErr);
      const iErr = routeInternalPipelines();
      if (iErr) return failPass(iErr);
    } else {
      const iErr = routeInternalPipelines();
      if (iErr) return failPass(iErr);
      const hErr = routeHeavyPipelines();
      if (hErr) return failPass(hErr);
    }
    if (!electrolyteRoute || !lightRoute || !holmiumSolRoute) {
      return failPass('Could not route internal Zappy World chemical pipelines.');
    }

    const usedPipeKeys = new Set<string>([...passWater, ...passHeavy, ...passElec, ...passHolm, ...passLight]);
    for (const grp of [pipeStubElec, pipeStubHolm, pipeStubLight]) {
      for (const pt of grp) {
        const k = tileKey(pt.gx, pt.gz);
        if (!usedPipeKeys.has(k)) passReserved.delete(k);
      }
    }

    // 9. Belts — route main scrap trunk first (allowOre=true so drills inside the scrap patch connect!), then inter-pad belts, then merge all remaining scrap drills!
    const scrapBeltBuilds: PlannedMachineBuild[] = [];
    let trunkIdx = -1;
    let mainScrapRoute: PlannedMachineBuild[] | null = null;
    for (let i = 0; i < scrapDrills.length; i++) {
      const cand = routeZappyBelt(
        engine,
        scrapDrills[i].dropTile,
        { gx: r1x + 0, gz: r1z + 0 },
        passReserved,
        passOreBlocked,
        1,
        undefined,
        true,
        landfillOptions,
        passFoundationTiles
      );
      if (cand) {
        trunkIdx = i;
        mainScrapRoute = cand;
        break;
      }
    }
    if (!mainScrapRoute || trunkIdx < 0) return failPass('Could not route Scrap belt from drills to primary Recyclers.');
    for (const b of mainScrapRoute) scrapBeltBuilds.push(b);

    const interPadBeltBuilds: PlannedMachineBuild[] = [];
    const routeSingleBelt = (
      start: GridCoord,
      goal: GridCoord,
      finalDir?: CapytorioDirection,
      allowTiles?: readonly GridCoord[],
      slowLastTile?: boolean
    ): PlannedMachineBuild[] | null => {
      const r = routeZappyBelt(
        engine,
        start,
        goal,
        passReserved,
        passOreBlocked,
        finalDir,
        allowTiles,
        false,
        landfillOptions,
        passFoundationTiles
      );
      if (!r) return null;
      if (slowLastTile) {
        const last = r[r.length - 1];
        if (last && last.machineType === 'belt') last.toolId = 'transport_belt';
      }
      for (const b of r) interPadBeltBuilds.push(b);
      return r;
    };

    // Battery dead-ends at Supercapacitor (e2x+0, e2z+2) dir=1 E (100% guaranteed capture!), while inline inserter
    // at (e2x+0, e2z+3) forwards surplus batteries onto (e2x+0, e2z+4) -> Accumulator (a2x+0, a2z+3)!
    const routeBattery = (): string | null => {
      const battTo2B2 = routeZappyBelt(
        engine,
        { gx: r1x + 0, gz: r1z + 11 },
        { gx: e2x + 0, gz: e2z + 2 },
        passReserved,
        passOreBlocked,
        1,
        bStubBattIn,
        false,
        landfillOptions,
        passFoundationTiles
      );
      const battTo2C = battTo2B2
        ? routeZappyBelt(
            engine,
            { gx: e2x + 0, gz: e2z + 4 },
            { gx: a2x + 0, gz: a2z + 3 },
            passReserved,
            passOreBlocked,
            1,
            bStubBattOut,
            false,
            landfillOptions,
            passFoundationTiles
          )
        : null;
      if (!battTo2B2 || !battTo2C) return 'Could not route Battery belt to Accumulator and Supercapacitor bays.';
      for (const b of battTo2B2) interPadBeltBuilds.push(b);
      for (const b of battTo2C) interPadBeltBuilds.push(b);
      return null;
    };

    // Stone dead-ends at Holmium solution (c2x+11, c2z+6) dir=3 W, while inline inserter at (c2x+11, c2z+7)
    // forwards surplus stone onto (c2x+11, c2z+8) -> Electrolyte (e1x+6, e1z+8)!
    const routeHolmAndStone = (): string | null => {
      if (
        !routeSingleBelt(
          { gx: r1x + 6, gz: r1z + 0 },
          { gx: c2x + 11, gz: c2z + 4 },
          3,
          bStubHolm.length > 0 ? bStubHolm : undefined
        )
      ) {
        return 'Could not route Holmium ore belt to Holmium solution plant.';
      }
      const stoneTo2A = routeZappyBelt(
        engine,
        { gx: r1x + 3, gz: r1z + 12 },
        { gx: c2x + 11, gz: c2z + 6 },
        passReserved,
        passOreBlocked,
        3,
        bStubStoneA,
        false,
        landfillOptions,
        passFoundationTiles
      );
      const stoneTo2B1 = stoneTo2A
        ? routeZappyBelt(
            engine,
            { gx: c2x + 11, gz: c2z + 8 },
            { gx: e1x + 6, gz: e1z + 8 },
            passReserved,
            passOreBlocked,
            3,
            bStubStoneB,
            false,
            landfillOptions,
            passFoundationTiles
          )
        : null;
      if (!stoneTo2A || !stoneTo2B1) return 'Could not route Stone belt to Holmium solution and Electrolyte plants.';
      for (const b of stoneTo2A) interPadBeltBuilds.push(b);
      for (const b of stoneTo2B1) interPadBeltBuilds.push(b);
      return null;
    };

    if (battFirst) {
      const e1 = routeBattery();
      if (e1) return failPass(e1);
      const e2 = routeHolmAndStone();
      if (e2) return failPass(e2);
    } else {
      const e1 = routeHolmAndStone();
      if (e1) return failPass(e1);
      const e2 = routeBattery();
      if (e2) return failPass(e2);
    }

    if (!routeSingleBelt({ gx: r1x + 2, gz: r1z + 12 }, { gx: c2x + 0, gz: c2z + 9 }, 1, bStubIce)) {
      return failPass('Could not route Ice belt to Ice melting chemical plant.');
    }

    // EVERY dead-end belt explicitly faces directly into its target inserter so zero items ever cross-sideload!
    const extraBelts: Array<{
      name: string;
      start: GridCoord;
      goal: GridCoord;
      finalDir?: CapytorioDirection;
      allow?: readonly GridCoord[];
    }> = [
      { name: 'Iron plate', start: { gx: r1x + 7, gz: r1z + 12 }, goal: { gx: a2x + 0, gz: a2z + 1 }, finalDir: 1, allow: bStubIron },
      { name: 'Copper plate', start: { gx: r1x + 8, gz: r1z + 12 }, goal: { gx: e2x + 0, gz: e2z + 7 }, finalDir: 1, allow: bStubCopper },
      { name: 'Plastic bar', start: { gx: r1x + 9, gz: r1z + 12 }, goal: { gx: e2x + 0, gz: e2z + 8 }, finalDir: 1, allow: bStubPlastic },
      { name: 'Electronic circuit', start: { gx: r1x + 10, gz: r1z + 12 }, goal: { gx: e2x + 0, gz: e2z + 1 }, finalDir: 1, allow: bStubCircuit },
      { name: 'Holmium plate', start: { gx: c2x + 10, gz: c2z + 1 }, goal: { gx: e2x + 7, gz: e2z + 3 }, finalDir: 3, allow: bStubHolmPlate },
      { name: 'Supercapacitor', start: { gx: e2x + 7, gz: e2z + 1 }, goal: { gx: e1x + 7, gz: e1z + 1 }, finalDir: 3, allow: bStubSupercap },
      { name: 'Accumulator', start: { gx: a2x + 6, gz: a2z + 2 }, goal: { gx: e1x + 0, gz: e1z + 2 }, finalDir: 1, allow: bStubAccum },
    ];
    if (reverseExtra) {
      // Route inner south-edge ports (Copper plate, Plastic bar) first so outer Iron/Circuit belts never box them in.
      // When heavyFirst fallback is active, also prioritize Accumulator so tight islands never box in Pad 2C.
      extraBelts.sort((a, b) => {
        const rank = (name: string): number =>
          heavyFirst && name === 'Accumulator'
            ? -1
            : name === 'Copper plate'
              ? 0
              : name === 'Plastic bar'
                ? 1
                : name === 'Electronic circuit'
                  ? 2
                  : name === 'Iron plate'
                    ? 3
                    : 4;
        return rank(a.name) - rank(b.name);
      });
    }
    for (const eb of extraBelts) {
      if (!routeSingleBelt(eb.start, eb.goal, eb.finalDir, eb.allow)) {
        return failPass(`Could not route ${eb.name} belt on the Scrap island.`);
      }
    }

    // Now merge ALL remaining scrap drills cleanly across the scrap patch into the growing scrap trunk (allowOre=true)!
    for (let i = 0; i < scrapDrills.length; i++) {
      if (i === trunkIdx) continue;
      const beltTargets = scrapBeltBuilds
        .filter((b) => b.machineType === 'belt')
        .sort(
          (a, b) =>
            Math.hypot(a.gx - scrapDrills[i].dropTile.gx, a.gz - scrapDrills[i].dropTile.gz) -
            Math.hypot(b.gx - scrapDrills[i].dropTile.gx, b.gz - scrapDrills[i].dropTile.gz)
        );
      for (let t = 0; t < Math.min(20, beltTargets.length); t++) {
        const tgt = beltTargets[t];
        const mergeRoute = routeZappyBelt(
          engine,
          scrapDrills[i].dropTile,
          { gx: tgt.gx, gz: tgt.gz },
          passReserved,
          passOreBlocked,
          undefined,
          undefined,
          true,
          landfillOptions,
          passFoundationTiles
        );
        if (mergeRoute) {
          for (let j = 0; j < mergeRoute.length - 1; j++) scrapBeltBuilds.push(mergeRoute[j]);
          break;
        }
      }
    }

    return {
      ok: true,
      reserved: passReserved,
      foundationTiles: passFoundationTiles,
      heavyOilBuilds,
      lightBuilds: lightRoute.builds,
      holmiumSolBuilds: holmiumSolRoute.builds,
      electrolyteBuilds: electrolyteRoute.builds,
      scrapBeltBuilds,
      interPadBeltBuilds,
    };
  };

  let routed = routeAllPipesAndBelts(true, false, false);
  if (!routed.ok) routed = routeAllPipesAndBelts(false, false, false);
  if (!routed.ok) routed = routeAllPipesAndBelts(true, true, false);
  if (!routed.ok) routed = routeAllPipesAndBelts(false, true, false);
  if (!routed.ok) routed = routeAllPipesAndBelts(true, false, true);
  if (!routed.ok) routed = routeAllPipesAndBelts(false, false, true);
  if (!routed.ok) routed = routeAllPipesAndBelts(true, true, true);
  if (!routed.ok) routed = routeAllPipesAndBelts(false, true, true);
  if (!routed.ok) routed = routeAllPipesAndBelts(true, false, true, undefined, true);
  if (!routed.ok) routed = routeAllPipesAndBelts(false, true, true, undefined, true);
  if (!routed.ok) routed = routeAllPipesAndBelts(true, false, true, undefined, false, true, false);
  if (!routed.ok) routed = routeAllPipesAndBelts(false, false, false, undefined, false, true, true);
  if (!routed.ok) routed = routeAllPipesAndBelts(false, true, true, undefined, false, true, true);
  if (!routed.ok) {
    // Conditional Foundation fallback: pave minimal Heavy oil ocean edge tiles so inter-pad belts
    // and pipes cleanly detour around Scrap patches without ever crossing ore tiles, while strictly
    // protecting a >= 3-tile Heavy oil apron around the Offshore pump intake.
    const protectedOilTiles = new Set<string>();
    for (let dx = -3; dx <= 3; dx++) {
      for (let dz = -3; dz <= 3; dz++) {
        const gx = island.shoreline.pumpGx + dx;
        const gz = island.shoreline.pumpGz + dz;
        if (isOilOceanTile(gx, gz)) protectedOilTiles.add(tileKey(gx, gz));
      }
    }
    const foundationOpts: TutorialLandfillOptions = {
      enabled: true,
      tileId: 'foundation',
      protectedWaterTiles: protectedOilTiles,
      tileCost: 22,
      maxTiles: 96,
    };
    routed = routeAllPipesAndBelts(true, false, false, foundationOpts);
    if (!routed.ok) routed = routeAllPipesAndBelts(false, false, false, foundationOpts);
    if (!routed.ok) routed = routeAllPipesAndBelts(true, true, false, foundationOpts);
    if (!routed.ok) routed = routeAllPipesAndBelts(false, true, false, foundationOpts);
    if (!routed.ok) routed = routeAllPipesAndBelts(true, false, true, foundationOpts);
    if (!routed.ok) routed = routeAllPipesAndBelts(false, false, true, foundationOpts);
    if (!routed.ok) routed = routeAllPipesAndBelts(true, true, true, foundationOpts);
    if (!routed.ok) routed = routeAllPipesAndBelts(false, true, true, foundationOpts);
    if (!routed.ok) routed = routeAllPipesAndBelts(true, false, true, foundationOpts, true);
    if (!routed.ok) routed = routeAllPipesAndBelts(false, true, true, foundationOpts, true);
    if (!routed.ok) routed = routeAllPipesAndBelts(true, false, true, foundationOpts, false, true, false);
    if (!routed.ok) routed = routeAllPipesAndBelts(true, true, true, foundationOpts, true, true, false);
    if (!routed.ok) routed = routeAllPipesAndBelts(false, false, false, foundationOpts, false, true, true);
    if (!routed.ok) routed = routeAllPipesAndBelts(false, true, true, foundationOpts, false, true, true);
  }
  if (!routed.ok) {
    return {
      ok: false,
      adopted: false,
      blockedReason: routed.blockedReason ?? 'Could not route inter-pad pipes and belts on the Scrap island.',
      actions: [],
      batches: new Map(),
      inserterFilters: [],
      moduleInstalls: [],
      primaryRecyclerPositions: [],
    };
  }
  reserved.clear();
  for (const k of routed.reserved) reserved.add(k);
  const uniqueFoundationTiles: GridCoord[] = [];
  const seenFoundationKeys = new Set<string>();
  const registerFoundationTiles = (tiles: readonly GridCoord[]): void => {
    for (let i = 0; i < tiles.length; i++) {
      const pt = tiles[i];
      const k = tileKey(pt.gx, pt.gz);
      if (seenFoundationKeys.has(k) || protectedOilPumpTiles.has(k)) continue;
      seenFoundationKeys.add(k);
      uniqueFoundationTiles.push(pt);
      island.islandTiles.add(k);
    }
  };
  registerFoundationTiles(padFoundationTiles);
  registerFoundationTiles(routed.foundationTiles);
  const { heavyOilBuilds, scrapBeltBuilds, interPadBeltBuilds } = routed;
  const lightRoute = { builds: routed.lightBuilds };
  const holmiumSolRoute = { builds: routed.holmiumSolBuilds };
  const electrolyteRoute = { builds: routed.electrolyteBuilds };

  // 10. Wire Electric Grid + Place >= 72 Accumulators (360 MJ -> full 90s calm-phase survival!)
  const gridNodes: PoleNode[] = [pad1Substation];
  const powerBuilds: PlannedMachineBuild[] = [];
  const bridgeSub = (node: PoleNode): void => {
    const close = gridNodes.some(
      (n) => Math.hypot(n.cx - node.cx, n.cz - node.cz) <= Math.min(n.maxWire, node.maxWire) - 0.5
    );
    if (!close) {
      connectIslandTargetWithPoles(
        engine,
        reserved,
        island.islandTiles,
        gridNodes,
        { gx: node.gx, gz: node.gz, w: 2, h: 2 },
        powerBuilds
      );
    }
    gridNodes.push(node);
  };
  bridgeSub(pad2ASubstation);
  bridgeSub(pad2B1Substation);
  bridgeSub(pad2B2Substation);
  // Cover EVERY active machine & inserter on Pad 2C individually (isRectCoveredByPole checks overlap, not containment!)
  for (const pt of [
    { gx: a2x + 2, gz: a2z + 1, w: 3, h: 3 },
    { gx: a2x + 1, gz: a2z + 1, w: 1, h: 1 },
    { gx: a2x + 1, gz: a2z + 3, w: 1, h: 1 },
    { gx: a2x + 5, gz: a2z + 2, w: 1, h: 1 },
  ]) {
    connectIslandTargetWithPoles(engine, reserved, island.islandTiles, gridNodes, pt, powerBuilds);
  }
  for (const d of scrapDrills) {
    connectIslandTargetWithPoles(
      engine,
      reserved,
      island.islandTiles,
      gridNodes,
      { gx: d.gx, gz: d.gz, w: 3, h: 3 },
      powerBuilds
    );
  }

  // 10a. Compact Export Rocket Silo on Scrap plateau BEFORE greedy 2x2 accumulators fill remaining 9x9 pockets
  const exportSiloBuilds: PlannedMachineBuild[] = [];
  let exportSiloPos: GridCoord | null = null;
  const hasExistingZappySilo = engine
    .getMachineListReadonly()
    .some((m) => m.variantItemId === 'rocket_silo');
  if (!hasExistingZappySilo) {
    const directSiloGx = e1x - 10;
    const directSiloGz = e1z - 3;
    const directInsGx = e1x - 1;
    const directInsGz = e1z + 1;
    if (
      isDryPlateauAvailable(engine, reserved, island.islandTiles, directSiloGx, directSiloGz, 9, 9, true) &&
      isDryPlateauAvailable(engine, reserved, island.islandTiles, directInsGx, directInsGz, 1, 1, true)
    ) {
      reserveRect(reserved, directSiloGx, directSiloGz, 9, 9);
      reserveRect(reserved, directInsGx, directInsGz, 1, 1);
      exportSiloPos = { gx: directSiloGx, gz: directSiloGz };
      exportSiloBuilds.push(
        buildMachine('assembler', 'rocket_silo', directSiloGx, directSiloGz, 0, 'rocket_part'),
        buildMachine('inserter', 'fast_inserter', directInsGx, directInsGz, 3)
      );
      connectIslandTargetWithPoles(
        engine,
        reserved,
        island.islandTiles,
        gridNodes,
        { gx: directSiloGx, gz: directSiloGz, w: 9, h: 9 },
        exportSiloBuilds
      );
    } else {
      const siloFoundationTiles: GridCoord[] = [];
      const siloPad = findIslandPad(
        engine,
        reserved,
        island.islandTiles,
        island.islandTileList,
        9,
        9,
        scienceChestPos,
        false,
        {
          foundationFallback: {
            ...padFoundationFallback,
            maxTiles: 81,
            outFoundationTiles: siloFoundationTiles,
          },
        }
      );
      if (siloPad) {
        registerFoundationTiles(siloFoundationTiles);
        reserveRect(reserved, siloPad.gx, siloPad.gz, 9, 9);
        exportSiloPos = { gx: siloPad.gx, gz: siloPad.gz };
        exportSiloBuilds.push(
          buildMachine('assembler', 'rocket_silo', siloPad.gx, siloPad.gz, 0, 'rocket_part')
        );
        connectIslandTargetWithPoles(
          engine,
          reserved,
          island.islandTiles,
          gridNodes,
          { gx: siloPad.gx, gz: siloPad.gz, w: 9, h: 9 },
          exportSiloBuilds
        );
      }
    }
  }

  // Greedily place 144 normal Accumulators (2x2 each, 720 MJ total -> 100s+ full calm-phase survival even at endgame productivity!)
  const targetAccumulators = 144;
  const accumulatorBuilds: PlannedMachineBuild[] = [];
  const sortedIslandByNearPad = [...island.islandTileList].sort(
    (a, b) =>
      (a.gx - pad1Center.gx) * (a.gx - pad1Center.gx) +
      (a.gz - pad1Center.gz) * (a.gz - pad1Center.gz) -
      ((b.gx - pad1Center.gx) * (b.gx - pad1Center.gx) +
        (b.gz - pad1Center.gz) * (b.gz - pad1Center.gz))
  );

  for (
    let i = 0;
    i < sortedIslandByNearPad.length && accumulatorBuilds.length < targetAccumulators;
    i++
  ) {
    const pt = sortedIslandByNearPad[i];
    if (!isDryPlateauAvailable(engine, reserved, island.islandTiles, pt.gx, pt.gz, 2, 2, true)) {
      continue;
    }
    const rect = { gx: pt.gx, gz: pt.gz, w: 2, h: 2 };
    if (!gridNodes.some((n) => isRectCoveredByPole(n, rect))) continue;
    reserveRect(reserved, pt.gx, pt.gz, 2, 2);
    accumulatorBuilds.push(buildMachine('generator', 'accumulator', pt.gx, pt.gz, 0));
  }

  for (let block = 0; block < 10 && accumulatorBuilds.length < targetAccumulators; block++) {
    let subSpot: GridCoord | null = null;
    for (let i = 0; i < sortedIslandByNearPad.length; i++) {
      const pt = sortedIslandByNearPad[i];
      if (!isDryPlateauAvailable(engine, reserved, island.islandTiles, pt.gx, pt.gz, 2, 2, true)) {
        continue;
      }
      if (gridNodes.some((n) => Math.hypot(n.cx - (pt.gx + 0.5), n.cz - (pt.gz + 0.5)) < 12)) {
        continue;
      }
      subSpot = pt;
      break;
    }
    if (!subSpot) break;
    const subNode = makePoleNode(subSpot.gx, subSpot.gz, 'substation');
    reserveRect(reserved, subSpot.gx, subSpot.gz, 2, 2);
    powerBuilds.push(buildMachine('chest', 'substation', subSpot.gx, subSpot.gz, 0));
    bridgeSub(subNode);

    for (let dx = -8; dx <= 8 && accumulatorBuilds.length < targetAccumulators; dx += 2) {
      for (let dz = -8; dz <= 8 && accumulatorBuilds.length < targetAccumulators; dz += 2) {
        const ax = subSpot.gx + dx;
        const az = subSpot.gz + dz;
        if (!isDryPlateauAvailable(engine, reserved, island.islandTiles, ax, az, 2, 2, true)) {
          continue;
        }
        if (!isRectCoveredByPole(subNode, { gx: ax, gz: az, w: 2, h: 2 })) continue;
        reserveRect(reserved, ax, az, 2, 2);
        accumulatorBuilds.push(buildMachine('generator', 'accumulator', ax, az, 0));
      }
    }
  }

  if (accumulatorBuilds.length < 48) {
    return {
      ok: false,
      adopted: false,
      blockedReason: `Could only place ${accumulatorBuilds.length} Accumulators on the Scrap island (need >= 48 for calm-phase survival).`,
      actions: [],
      batches: new Map(),
      inserterFilters: [],
      moduleInstalls: [],
      primaryRecyclerPositions: [],
    };
  }

  // 11. Collect ALL placed non-attractor machines and plan 100% multi-tile Lightning Rod coverage!
  const allNonAttractorBuilds: PlannedMachineBuild[] = [
    buildMachine(
      'drill',
      'offshore_pump',
      island.shoreline.pumpGx,
      island.shoreline.pumpGz,
      island.shoreline.pumpDir
    ),
    ...scrapDrills.map((d) => buildMachine('drill', 'electric_mining_drill', d.gx, d.gz, d.dir)),
    buildMachine('chest', 'substation', pad1Substation.gx, pad1Substation.gz, 0),
    buildMachine('chest', 'substation', pad2ASubstation.gx, pad2ASubstation.gz, 0),
    buildMachine('chest', 'substation', pad2B1Substation.gx, pad2B1Substation.gz, 0),
    buildMachine('chest', 'substation', pad2B2Substation.gx, pad2B2Substation.gz, 0),
    ...pad1Recyclers,
    ...pad1SortingBuilds,
    ...pad2AMachines,
    ...pad2APipesAndInserters,
    ...pad2BMachines,
    ...pad2BPipesAndInserters,
    ...pad2CMachines,
    ...pad2CInserters,
    ...heavyOilBuilds,
    ...lightRoute.builds,
    ...holmiumSolRoute.builds,
    ...electrolyteRoute.builds,
    ...scrapBeltBuilds,
    ...interPadBeltBuilds,
    ...powerBuilds,
    ...accumulatorBuilds,
    ...exportSiloBuilds,
  ];

  const lightningRodBuilds = planFullLightningRodCoverage(
    engine,
    reserved,
    island.islandTiles,
    allNonAttractorBuilds
  );
  if (lightningRodBuilds.length === 0) {
    return {
      ok: false,
      adopted: false,
      blockedReason: 'Could not place Lightning rods for storm protection on the Scrap island.',
      actions: [],
      batches: new Map(),
      inserterFilters: [],
      moduleInstalls: [],
      primaryRecyclerPositions: [],
    };
  }

  // 12. Power-balanced module tuning (<= 6.5 MW -> 144 accumulators survive 90s+ calm on all seeds!)
  const moduleInstalls: ZappyModuleInstallSpec[] = [];
  if (exportSiloPos) {
    // 3x efficiency_module_2 caps rocket_silo continuous draw from 4.0 MW down to 0.8 MW (-80%)!
    moduleInstalls.push({ gx: exportSiloPos.gx, gz: exportSiloPos.gz, moduleId: 'efficiency_module_2', count: 3 });
  }
  for (const d of scrapDrills) {
    moduleInstalls.push({ gx: d.gx, gz: d.gz, moduleId: 'speed_module', count: 1 });
    moduleInstalls.push({ gx: d.gx, gz: d.gz, moduleId: 'efficiency_module_2', count: 2 });
  }
  for (let i = 0; i < pad1Recyclers.length; i++) {
    const r = pad1Recyclers[i];
    if (i < 2) {
      // Primary Scrap Recyclers R1 & R2: 3x speed_module_2 (+90% -> 3.8 scrap/s each = 7.6/s -> ~4.7 items/s) + 1x efficiency_module_2!
      moduleInstalls.push({ gx: r.gx, gz: r.gz, moduleId: 'speed_module_2', count: 3 });
      moduleInstalls.push({ gx: r.gx, gz: r.gz, moduleId: 'efficiency_module_2', count: 1 });
    } else if (i < 5) {
      // Void A, Void B, Void C overflow shredders: 2x speed_module_2 (+60% void throughput for endgame scrap_recycling_productivity) + 2x efficiency_module_2!
      moduleInstalls.push({ gx: r.gx, gz: r.gz, moduleId: 'speed_module_2', count: 2 });
      moduleInstalls.push({ gx: r.gx, gz: r.gz, moduleId: 'efficiency_module_2', count: 2 });
    } else {
      moduleInstalls.push({ gx: r.gx, gz: r.gz, moduleId: 'efficiency_module', count: 3 });
    }
  }
  for (const m of pad2AMachines) {
    if (m.toolId === 'assembling_machine_2') {
      moduleInstalls.push({ gx: m.gx, gz: m.gz, moduleId: 'efficiency_module_2', count: 2 });
    } else {
      moduleInstalls.push({ gx: m.gx, gz: m.gz, moduleId: 'efficiency_module', count: 3 });
    }
  }
  for (const m of pad2BMachines) {
    // All 4 Electromagnetic plants at -80% energy (0.4 MW each -> 1.6 MW total!)
    moduleInstalls.push({ gx: m.gx, gz: m.gz, moduleId: 'efficiency_module', count: 3 });
  }
  moduleInstalls.push({
    gx: a2x + 2,
    gz: a2z + 1,
    moduleId: 'efficiency_module_2',
    count: 2,
  });

  const circuitReserves: ZappyCircuitReserveSpec[] = [
    {
      tankGx: c2x + 3,
      tankGz: c2z + 0,
      targetGx: c2x + 6,
      targetGz: c2z + 0,
      fluidSignal: 'holmium_solution',
      threshold: 65,
    },
    {
      // Only crack heavy oil into light oil while Holmium solution has stock (> 0), so heavy_oil_cracking never starves holmium_solution of water!
      tankGx: c2x + 3,
      tankGz: c2z + 0,
      targetGx: c2x + 2,
      targetGz: c2z + 4,
      fluidSignal: 'holmium_solution',
      threshold: 0,
    },
  ];

  // 13. Build phased PlanetTutorialStepActions & grouped custom batches
  const batches = new Map<string, PlannedMachineBuild[]>();
  const actions: PlanetTutorialStepAction[] = [];

  const pushMachineAction = (
    phaseIndex: number,
    label: string,
    thought: string,
    build: PlannedMachineBuild
  ): void => {
    actions.push({
      kind: 'place_machine',
      phaseIndex,
      label,
      thought,
      gx: build.gx,
      gz: build.gz,
      build,
    });
  };

  const pushBatchAction = (
    phaseIndex: number,
    tag: string,
    label: string,
    thought: string,
    builds: PlannedMachineBuild[]
  ): void => {
    if (builds.length === 0) return;
    batches.set(tag, builds);
    actions.push({
      kind: 'custom',
      phaseIndex,
      label,
      thought,
      gx: builds[0].gx,
      gz: builds[0].gz,
      customTag: tag,
    });
  };

  // Phase 0: Optional Foundation Edge Paving + Lightning Protection & Accumulator Storm Grid
  if (uniqueFoundationTiles.length > 0) {
    actions.push({
      kind: 'custom',
      phaseIndex: 0,
      label: `Pave Foundation Pads & Bridges (${uniqueFoundationTiles.length} tiles)`,
      thought: 'Lay Foundation over shallow Heavy oil edge tiles so the export Rocket Silo and inter-pad belts route cleanly around the Scrap deposit.',
      gx: uniqueFoundationTiles[0].gx,
      gz: uniqueFoundationTiles[0].gz,
      customTag: 'pave_foundation_bridge',
    });
  }
  const collectorCount = lightningRodBuilds.filter((b) => b.toolId === 'lightning_collector').length;
  const rodCount = lightningRodBuilds.length - collectorCount;
  pushBatchAction(
    0,
    'lightning_rods',
    collectorCount > 0
      ? `Deploy ${collectorCount} Lightning Collector & ${rodCount} Lightning Rods (100% Multi-Tile Shield)`
      : `Deploy ${lightningRodBuilds.length} Lightning Rods (100% Multi-Tile Shield)`,
    collectorCount > 0
      ? 'Cover every footprint tile on the Scrap plateau with a central 25-tile Lightning Collector and 15-tile perimeter Lightning Rods.'
      : 'Cover every footprint tile on the Scrap plateau within 15-tile Lightning rod protection.',
    lightningRodBuilds
  );
  pushMachineAction(
    0,
    'Place Recycling Bay Substation',
    'Anchor the Scrap plateau electric grid for our storm Accumulators and Recyclers.',
    buildMachine('chest', 'substation', pad1Substation.gx, pad1Substation.gz, 0)
  );
  pushMachineAction(
    0,
    'Place Chemistry Substation',
    'Extend high-voltage coverage to Ice melting, Oil cracking, and Holmium processing.',
    buildMachine('chest', 'substation', pad2ASubstation.gx, pad2ASubstation.gz, 0)
  );
  pushMachineAction(
    0,
    'Place Electrolyte & Science Substation',
    'Power the Electrolyte and Electromagnetic science pack plants.',
    buildMachine('chest', 'substation', pad2B1Substation.gx, pad2B1Substation.gz, 0)
  );
  pushMachineAction(
    0,
    'Place Superconductor & Supercapacitor Substation',
    'Power the Superconductor and Supercapacitor Electromagnetic plants.',
    buildMachine('chest', 'substation', pad2B2Substation.gx, pad2B2Substation.gz, 0)
  );
  pushBatchAction(
    0,
    'power_grid',
    'Wire Island Pole Bridges & Battery Substations',
    'Unify all Scrap drills, Recyclers, Chemistry, Electromagnetic plants, and Accumulators.',
    powerBuilds
  );
  pushBatchAction(
    0,
    'accumulator_bank',
    `Deploy ${accumulatorBuilds.length} Storm Accumulators (${accumulatorBuilds.length * 5} MJ)`,
    'Store nocturnal lightning surges so the entire factory stays at 100% power through the 90s calm phase.',
    accumulatorBuilds
  );

  // Phase 1: Scrap Mining, Primary Recycling, Secondary Salvage & Anti-Jam Voiding
  pushMachineAction(
    1,
    'Place Heavy Oil Offshore Pump',
    'Pump endless Heavy oil directly from Zappy World oil-ocean shoreline.',
    buildMachine(
      'drill',
      'offshore_pump',
      island.shoreline.pumpGx,
      island.shoreline.pumpGz,
      island.shoreline.pumpDir
    )
  );
  for (let i = 0; i < scrapDrills.length; i++) {
    const d = scrapDrills[i];
    pushMachineAction(
      1,
      `Place Scrap Mining Drill #${i + 1}`,
      'Harvest ancient Scrap deposits on the discovered plateau island.',
      buildMachine('drill', 'electric_mining_drill', d.gx, d.gz, d.dir)
    );
  }
  pushBatchAction(
    1,
    'recyclers',
    'Place Primary, Secondary Salvage & 3-Way Voiding Recyclers',
    'Recycle Scrap into 12 products, salvage gears/circuits, and void excess overflow cleanly.',
    pad1Recyclers
  );
  pushBatchAction(
    1,
    'sorting_belt',
    'Build Filtered Sorting Bus & Voiding Loop',
    'Route Holmium ore, Stone, Ice, Battery, and salvage streams while keeping primary Recyclers jam-free.',
    pad1SortingBuilds
  );
  actions.push({
    kind: 'custom',
    phaseIndex: 1,
    label: 'Configure Whitelist & Overflow Inserter Filters',
    thought: 'Lock each pick-off inserter to its exact salvaged resource and blacklist overflow protection.',
    gx: r1x + 4,
    gz: r1z + 8,
    customTag: 'configure_inserter_filters',
  });

  // Phase 2: Ice Melting, Heavy Oil Cracking & Holmium Solution
  for (let i = 0; i < pad2AMachines.length; i++) {
    const m = pad2AMachines[i];
    if (m.recipeId === 'holmium_plate') continue; // Placed after EM plants so Electrolyte & Science share holmium_solution first!
    pushMachineAction(
      2,
      `Place ${(m.recipeId ?? m.toolId ?? 'machine').replace(/_/g, ' ')}`,
      'Melt Ice into Water, crack Heavy oil into Light oil, and dissolve Holmium ore into Holmium solution.',
      m
    );
  }
  pushBatchAction(
    2,
    'pad2a_pipes',
    'Wire Chemistry Pipes & Inserters',
    'Keep Water, Heavy oil, Light oil, and Holmium solution strictly segregated.',
    pad2APipesAndInserters
  );
  pushMachineAction(
    2,
    'Place Accumulator Assembling Machine 2',
    'Accumulators use crafting category in an Assembling machine (never an Electromagnetic plant).',
    pad2CMachines[0]
  );
  pushBatchAction(
    2,
    'pad2c_inserters',
    'Wire Accumulator Assembler Inserters',
    'Feed salvaged Iron plates and Batteries into Accumulator assembly.',
    pad2CInserters
  );

  // Phase 3: Electromagnetic Plant Science Core (placed before holmium_plate so Electrolyte & EM Science share holmium_solution first!)
  for (let i = 0; i < pad2BMachines.length; i++) {
    const m = pad2BMachines[i];
    pushMachineAction(
      3,
      `Place 4x4 Electromagnetic Plant (${(m.recipeId ?? '').replace(/_/g, ' ')})`,
      'Electromagnetic plants grant +50% built-in productivity for Electrolyte, Superconductors, Supercapacitors, and Science.',
      m
    );
  }
  const holmiumPlateMachine = pad2AMachines.find((m) => m.recipeId === 'holmium_plate');
  if (holmiumPlateMachine) {
    pushMachineAction(
      3,
      'Place holmium plate casting assembler',
      'Cast Holmium plates from Holmium solution after Electrolyte and Science manifolds are primed.',
      holmiumPlateMachine
    );
  }
  pushBatchAction(
    3,
    'pad2b_pipes',
    'Install Dual-Port Underground EM Manifolds',
    'Use Pipe to ground on adjacent Electromagnetic plant ports so all 5 fluids never cross-connect.',
    pad2BPipesAndInserters
  );
  pushBatchAction(
    3,
    'heavy_oil_pipe',
    'Route Heavy Oil Pipeline',
    'Pipe shoreline Heavy oil to Heavy oil cracking and Electrolyte synthesis.',
    heavyOilBuilds
  );
  pushBatchAction(
    3,
    'light_oil_pipe',
    'Route Light Oil Pipeline',
    'Deliver cracked Light oil to the Superconductor Electromagnetic plant.',
    lightRoute.builds
  );
  pushBatchAction(
    3,
    'holmium_sol_pipe',
    'Route Holmium Solution Pipeline',
    'Pipe Holmium solution to Electrolyte and Electromagnetic science pack synthesis.',
    holmiumSolRoute.builds
  );
  pushBatchAction(
    3,
    'electrolyte_pipe',
    'Route Electrolyte Pipeline',
    'Deliver Electrolyte from the Electrolyte bay to Supercapacitors.',
    electrolyteRoute.builds
  );
  pushBatchAction(
    3,
    'scrap_belt',
    'Route Scrap Feed Belts',
    'Deliver mined Scrap from all drills into the Primary Scrap Recyclers.',
    scrapBeltBuilds
  );
  pushBatchAction(
    3,
    'inter_pad_belts',
    'Route Pure Salvage & Intermediate Belts',
    'Connect all pure single-item belts between Recycling, Chemistry, Accumulators, and Electromagnetic plants.',
    interPadBeltBuilds
  );
  if (exportSiloBuilds.length > 0) {
    pushBatchAction(
      3,
      'export_rocket_silo',
      'Stage Export Rocket Silo for Electromagnetic Science',
      'Place a lightning-shielded export Rocket Silo on the Scrap plateau so Electromagnetic science packs can launch directly to orbit.',
      exportSiloBuilds
    );
  }
  actions.push({
    kind: 'custom',
    phaseIndex: 3,
    label: 'Install Efficiency Modules Across Processing Bays',
    thought: 'Cut machine electric draw by up to -80% so our Accumulator bank cruises through the 90s calm phase.',
    gx: e1x + 4,
    gz: e1z + 4,
    customTag: 'install_efficiency_modules',
  });

  return {
    ok: true,
    adopted: false,
    actions,
    batches,
    inserterFilters,
    moduleInstalls,
    circuitReserves,
    scienceChestPos,
    sciencePlantPos: { gx: e1x + 2, gz: e1z + 0 },
    primaryRecyclerPositions,
    foundationTiles: uniqueFoundationTiles,
  };
  };

  const compactAttempt = tryBuildForApron(false);
  if (compactAttempt.ok) return compactAttempt;
  return tryBuildForApron(true);
}
