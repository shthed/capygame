// Lava World (lava_world) Autopilot Tutorial Planner — Metallurgic Science Pack
// Pure DAG leaf in `feature-capytorio-tutorial-planet-lava` (ZERO runtime imports from
// `planets/`, `space/`, `rail/`, or `three`).

import {
  type CapytorioDirection,
  type CapytorioItemId,
} from '../../../core/CapytorioData';
import { CAPYTORIO_DIR_DX, CAPYTORIO_DIR_DZ } from '../../../core/CapytorioLogisticsMath';
import {
  isCapytorioWaterTerrain,
  sampleCapytorioBaseResource,
  sampleCapytorioCliffAt,
  sampleCapytorioTerrainDetail,
} from '../../../mapgen/CapytorioTerrainGen';
import type { CapytorioFactoryEngine } from '../../../sim/CapytorioFactoryEngine';
import {
  isRectAvailable,
  reserveRect,
  tileKey,
  type GridCoord,
  type PlannedMachineBuild,
  type TutorialLandfillOptions,
} from '../../CapytorioTutorialSpatialCore';
import { isCapytorioPlanetaryFluidVent } from '../../CapytorioTutorialZonePlanner';
import {
  findClearBuildPadWithLandfill,
  findNearestPlanetaryResourceCluster,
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

export const LAVA_WORLD_REQUIRED_TECHS: readonly string[] = [
  'planet_discovery_lava_world',
  'calcite_processing',
  'tungsten_carbide',
  'foundry',
  'big_mining_drill',
  'tungsten_steel',
  'metallurgic_science_pack',
];

export interface LavaWorldBatchPlan {
  tag: string;
  builds: PlannedMachineBuild[];
}

export interface LavaWorldTutorialPlan {
  ok: boolean;
  adopted: boolean;
  blockedReason?: string;
  actions: PlanetTutorialStepAction[];
  batches: Map<string, PlannedMachineBuild[]>;
  scienceChestPos?: GridCoord;
  acidPlantPos?: GridCoord;
  metallurgicFoundryPos?: GridCoord;
  steamTurbinePositions: GridCoord[];
  foundryPositions: GridCoord[];
}

const LAVA_TERRAINS: ReadonlySet<string> = new Set(['lava', 'lava-hot']);

function isLavaLiquidTile(gx: number, gz: number): boolean {
  const d = sampleCapytorioTerrainDetail(gx, gz);
  return (
    (d.factorioTileName ? LAVA_TERRAINS.has(d.factorioTileName) : false) ||
    (d.liquidKind ? LAVA_TERRAINS.has(d.liquidKind) : false) ||
    LAVA_TERRAINS.has(d.type)
  );
}

function findLavaShorelineWithDryOutput(
  engine: CapytorioFactoryEngine,
  reserved: ReadonlySet<string>,
  centerGx: number,
  centerGz: number,
  maxRadius: number
): { pumpGx: number; pumpGz: number; pumpDir: CapytorioDirection; pipeStart: GridCoord } | null {
  const cx = Math.floor(centerGx);
  const cz = Math.floor(centerGz);
  const cardinals: ReadonlyArray<{ dx: number; dz: number; outDir: CapytorioDirection }> = [
    { dx: 0, dz: -1, outDir: 2 },
    { dx: 1, dz: 0, outDir: 3 },
    { dx: 0, dz: 1, outDir: 0 },
    { dx: -1, dz: 0, outDir: 1 },
  ];

  type ShoreCandidate = {
    pumpGx: number;
    pumpGz: number;
    pumpDir: CapytorioDirection;
    pipeStart: GridCoord;
    distSq: number;
  };
  const bestRef: { value: ShoreCandidate | null } = { value: null };

  const isLavaDetail = (d: ReturnType<typeof sampleCapytorioTerrainDetail>): boolean =>
    Boolean(
      (d.factorioTileName && LAVA_TERRAINS.has(d.factorioTileName)) ||
        (d.liquidKind && LAVA_TERRAINS.has(d.liquidKind)) ||
        LAVA_TERRAINS.has(d.type)
    );

  const checkTile = (dx: number, dz: number): void => {
    const d2 = dx * dx + dz * dz;
    if (bestRef.value && d2 > bestRef.value.distSq + 4) return;
    const lx = cx + dx;
    const lz = cz + dz;
    const det = sampleCapytorioTerrainDetail(lx, lz);
    if (!isLavaDetail(det)) return;

    // Found lava at (lx, lz); check its 4 cardinal neighbors as dry offshore_pump candidates
    for (let c = 0; c < cardinals.length; c++) {
      const step = cardinals[c];
      // If pump is at (lx - step.dx, lz - step.dz), then (pump + step) === (lx, lz) is lava, and pump outputs in step.outDir
      const gx = lx - step.dx;
      const gz = lz - step.dz;
      const pdx = gx - cx;
      const pdz = gz - cz;
      const pd2 = pdx * pdx + pdz * pdz;
      if (bestRef.value && pd2 >= bestRef.value.distSq) continue;
      const pDet = sampleCapytorioTerrainDetail(gx, gz);
      if (pDet.isWater || isCapytorioWaterTerrain(pDet.type) || isLavaDetail(pDet)) continue;
      if (sampleCapytorioCliffAt(gx, gz) > 0) continue;
      if (hasSolidOreAt(gx, gz)) continue;
      if (!isRectAvailable(engine, reserved, gx, gz, 1, 1, false)) continue;
      const outGx = gx + CAPYTORIO_DIR_DX[step.outDir];
      const outGz = gz + CAPYTORIO_DIR_DZ[step.outDir];
      if (!isDryCliffFreeAvailable(engine, reserved, outGx, outGz, 1, 1, true)) continue;
      bestRef.value = {
        pumpGx: gx,
        pumpGz: gz,
        pumpDir: step.outDir,
        pipeStart: { gx: outGx, gz: outGz },
        distSq: pd2,
      };
    }
  };

  for (let r = 1; r <= maxRadius; r++) {
    if (bestRef.value && r * r > bestRef.value.distSq) break;
    for (let dx = -r; dx <= r; dx++) {
      checkTile(dx, -r);
      checkTile(dx, r);
    }
    for (let dz = -r + 1; dz <= r - 1; dz++) {
      checkTile(-r, dz);
      checkTile(r, dz);
    }
  }
  const finalBest = bestRef.value;
  return finalBest
    ? {
        pumpGx: finalBest.pumpGx,
        pumpGz: finalBest.pumpGz,
        pumpDir: finalBest.pumpDir,
        pipeStart: finalBest.pipeStart,
      }
    : null;
}

function getPumpjackOutputTile(gx: number, gz: number, dir: CapytorioDirection): GridCoord {
  if (dir === 0) return { gx: gx + 2, gz: gz - 1 };
  if (dir === 1) return { gx: gx + 3, gz: gz + 2 };
  if (dir === 2) return { gx, gz: gz + 3 };
  return { gx: gx - 1, gz };
}

interface PlacedMinerCandidate {
  gx: number;
  gz: number;
  dir: CapytorioDirection;
  exitTile: GridCoord;
}

function findPumpjackPlacements(
  engine: CapytorioFactoryEngine,
  reserved: Set<string>,
  tiles: ReadonlyArray<{ gx: number; gz: number; amount: number }>,
  targetCenter: GridCoord,
  maxCount: number
): PlacedMinerCandidate[] {
  const results: PlacedMinerCandidate[] = [];
  const seenAnchors = new Set<string>();
  const candidates: Array<PlacedMinerCandidate & { score: number }> = [];

  for (let i = 0; i < tiles.length; i++) {
    const t = tiles[i];
    for (let ox = -2; ox <= 0; ox++) {
      for (let oz = -2; oz <= 0; oz++) {
        const gx = t.gx + ox;
        const gz = t.gz + oz;
        const k = tileKey(gx, gz);
        if (seenAnchors.has(k)) continue;
        seenAnchors.add(k);
        if (!isDryCliffFreeAvailable(engine, reserved, gx, gz, 3, 3, true)) continue;

        let acidCount = 0;
        for (let dx = 0; dx < 3; dx++) {
          for (let dz = 0; dz < 3; dz++) {
            const s = sampleCapytorioBaseResource(gx + dx, gz + dz);
            if (s && s.resource === 'sulfuric_acid' && s.initialAmount > 0) acidCount++;
          }
        }
        if (acidCount <= 0) continue;

        for (let d = 0 as CapytorioDirection; d < 4; d = (d + 1) as CapytorioDirection) {
          const out = getPumpjackOutputTile(gx, gz, d);
          if (!isDryCliffFreeAvailable(engine, reserved, out.gx, out.gz, 1, 1, true)) continue;
          const distToHub = Math.hypot(out.gx - targetCenter.gx, out.gz - targetCenter.gz);
          candidates.push({
            gx,
            gz,
            dir: d,
            exitTile: out,
            score: distToHub - acidCount * 0.5,
          });
        }
      }
    }
  }

  candidates.sort((a, b) => a.score - b.score);
  for (let i = 0; i < candidates.length && results.length < maxCount; i++) {
    const cand = candidates[i];
    if (!isDryCliffFreeAvailable(engine, reserved, cand.gx, cand.gz, 3, 3, true)) continue;
    if (!isDryCliffFreeAvailable(engine, reserved, cand.exitTile.gx, cand.exitTile.gz, 1, 1, true)) {
      continue;
    }
    reserveRect(reserved, cand.gx, cand.gz, 3, 3);
    reserved.add(tileKey(cand.exitTile.gx, cand.exitTile.gz));
    results.push({ gx: cand.gx, gz: cand.gz, dir: cand.dir, exitTile: cand.exitTile });
  }
  return results;
}

function findSolidDrillPlacements(
  engine: CapytorioFactoryEngine,
  reserved: Set<string>,
  resourceId: CapytorioItemId,
  tiles: ReadonlyArray<{ gx: number; gz: number; amount: number }>,
  size: 3 | 5,
  padding: 1 | 4,
  targetCenter: GridCoord,
  maxCount: number
): PlacedMinerCandidate[] {
  const results: PlacedMinerCandidate[] = [];
  const seenAnchors = new Set<string>();
  const candidates: Array<PlacedMinerCandidate & { score: number }> = [];

  for (let i = 0; i < tiles.length; i++) {
    const t = tiles[i];
    const minOff = -(size - 1 + padding);
    const maxOff = padding;
    for (let ox = minOff; ox <= maxOff; ox++) {
      for (let oz = minOff; oz <= maxOff; oz++) {
        const gx = t.gx + ox;
        const gz = t.gz + oz;
        const k = tileKey(gx, gz);
        if (seenAnchors.has(k)) continue;
        seenAnchors.add(k);

        if (!isDryCliffFreeAvailable(engine, reserved, gx, gz, size, size, false)) continue;

        let footprintOre = 0;
        let harvestOre = 0;
        let foreignSolidOre = 0;
        for (let dx = -padding; dx < size + padding; dx++) {
          for (let dz = -padding; dz < size + padding; dz++) {
            const s = sampleCapytorioBaseResource(gx + dx, gz + dz);
            if (!s || s.initialAmount <= 0 || isCapytorioPlanetaryFluidVent(s.resource)) continue;
            if (s.resource === resourceId) {
              harvestOre++;
              if (dx >= 0 && dx < size && dz >= 0 && dz < size) footprintOre++;
            } else {
              foreignSolidOre++;
            }
          }
        }
        if (harvestOre <= 0) continue;
        if (foreignSolidOre > 0) continue;

        for (let d = 0 as CapytorioDirection; d < 4; d = (d + 1) as CapytorioDirection) {
          const drop = getDrillDropTile(gx, gz, size, d);
          // Front drop tile MUST be dry, cliff-free, and free of solid ore so belt has 0 ore overlap!
          if (!isDryCliffFreeAvailable(engine, reserved, drop.gx, drop.gz, 1, 1, true)) continue;
          const distToHub = Math.hypot(drop.gx - targetCenter.gx, drop.gz - targetCenter.gz);
          // Prefer drills that cover ore inside their direct footprint and have high harvest ore count
          const score = distToHub - (footprintOre > 0 ? 40 : 0) - Math.min(25, harvestOre) * 0.6;
          candidates.push({ gx, gz, dir: d, exitTile: drop, score });
        }
      }
    }
  }

  candidates.sort((a, b) => a.score - b.score);
  for (let i = 0; i < candidates.length && results.length < maxCount; i++) {
    const cand = candidates[i];
    if (!isDryCliffFreeAvailable(engine, reserved, cand.gx, cand.gz, size, size, false)) continue;
    if (!isDryCliffFreeAvailable(engine, reserved, cand.exitTile.gx, cand.exitTile.gz, 1, 1, true)) {
      continue;
    }
    reserveRect(reserved, cand.gx, cand.gz, size, size);
    reserved.add(tileKey(cand.exitTile.gx, cand.exitTile.gz));
    results.push({ gx: cand.gx, gz: cand.gz, dir: cand.dir, exitTile: cand.exitTile });
  }
  return results;
}

function routeOreFreeBelt(
  engine: CapytorioFactoryEngine,
  start: GridCoord,
  goal: GridCoord,
  reserved: Set<string>,
  extraOreBlocked: Set<string>,
  finalDirOverride?: CapytorioDirection,
  allowTiles?: readonly GridCoord[],
  allowMidpointSplit = true,
  foundationFallback?: {
    landfillOptions: TutorialLandfillOptions;
    outFoundationTiles: GridCoord[];
  }
): PlannedMachineBuild[] | null {
  const dry = routePlanetBelt(engine, start, goal, reserved, extraOreBlocked, {
    finalDirOverride,
    allowTiles,
    allowOre: false,
    allowMidpointSplit,
    minCompressPathLength: 30,
    floodCap: 256,
  });
  if (dry || !foundationFallback) return dry;
  return routePlanetBelt(engine, start, goal, reserved, extraOreBlocked, {
    finalDirOverride,
    allowTiles,
    allowOre: false,
    allowMidpointSplit,
    minCompressPathLength: 30,
    floodCap: 256,
    landfillOptions: foundationFallback.landfillOptions,
    outLandfillTiles: foundationFallback.outFoundationTiles,
  });
}

function routeOreFreePipe(
  engine: CapytorioFactoryEngine,
  start: GridCoord,
  goal: GridCoord,
  reserved: Set<string>,
  extraOreBlocked: Set<string>,
  otherFluidPipeTiles: ReadonlySet<string>,
  allowTiles?: readonly GridCoord[],
  foundationFallback?: {
    landfillOptions: TutorialLandfillOptions;
    outFoundationTiles: GridCoord[];
  }
): { builds: PlannedMachineBuild[]; pipeTiles: GridCoord[] } | null {
  const dry = routePlanetPipe(engine, start, goal, reserved, extraOreBlocked, otherFluidPipeTiles, {
    allowTiles,
    maxNodes: 90000,
    floodCap: 256,
  });
  if (dry || !foundationFallback) return dry;
  const withFill = routePlanetPipe(
    engine,
    start,
    goal,
    reserved,
    extraOreBlocked,
    otherFluidPipeTiles,
    {
      allowTiles,
      maxNodes: 90000,
      floodCap: 256,
      landfillOptions: foundationFallback.landfillOptions,
    }
  );
  if (withFill?.landfillTiles && withFill.landfillTiles.length > 0) {
    for (let i = 0; i < withFill.landfillTiles.length; i++) {
      foundationFallback.outFoundationTiles.push(withFill.landfillTiles[i]);
    }
  }
  return withFill;
}

function findNearestOreFreePoleSpot(
  engine: CapytorioFactoryEngine,
  reserved: ReadonlySet<string>,
  targetX: number,
  targetZ: number,
  toolId: 'substation' | 'big_electric_pole' | 'medium_electric_pole',
  maxRadius: number,
  wireFrom?: PoleNode
): PoleNode | null {
  const w = toolId === 'medium_electric_pole' ? 1 : 2;
  const h = w;
  const maxWire = toolId === 'big_electric_pole' ? 32 : toolId === 'substation' ? 18 : 9;
  const wireLimit = wireFrom ? Math.min(maxWire, wireFrom.maxWire) - 0.75 : Infinity;
  const tx = Math.round(targetX);
  const tz = Math.round(targetZ);

  let best: PoleNode | null = null;
  let bestScore = Infinity;

  const checkSpot = (dx: number, dz: number): void => {
    const gx = tx + dx;
    const gz = tz + dz;
    if (!isDryCliffFreeAvailable(engine, reserved, gx, gz, w, h, true)) return;
    const node = makePoleNode(gx, gz, toolId);
    if (wireFrom && Math.hypot(node.cx - wireFrom.cx, node.cz - wireFrom.cz) > wireLimit) {
      return;
    }
    const score = Math.hypot(node.cx - targetX, node.cz - targetZ);
    if (score < bestScore) {
      bestScore = score;
      best = node;
    }
  };

  for (let r = 0; r <= maxRadius; r++) {
    if (best && r > bestScore + 2) break;
    if (r === 0) {
      checkSpot(0, 0);
      continue;
    }
    for (let dx = -r; dx <= r; dx++) {
      checkSpot(dx, -r);
      checkSpot(dx, r);
    }
    for (let dz = -r + 1; dz <= r - 1; dz++) {
      checkSpot(-r, dz);
      checkSpot(r, dz);
    }
  }
  return best;
}

function connectTargetWithPoleChain(
  engine: CapytorioFactoryEngine,
  reserved: Set<string>,
  gridNodes: PoleNode[],
  targetRect: { gx: number; gz: number; w: number; h: number },
  outBuilds: PlannedMachineBuild[],
  guidePath?: readonly PlannedMachineBuild[]
): boolean {
  const tCx = targetRect.gx + (targetRect.w - 1) * 0.5;
  const tCz = targetRect.gz + (targetRect.h - 1) * 0.5;

  // Check if any existing grid node already supplies targetRect
  const isCoveredBy = (n: PoleNode): boolean => isRectCoveredByPole(n, targetRect);

  for (let i = 0; i < gridNodes.length; i++) {
    if (isCoveredBy(gridNodes[i])) return true;
  }

  // Pick a local coverage pole (medium_electric_pole or substation) covering targetRect
  let anchor: PoleNode | null = null;
  for (const tool of ['medium_electric_pole', 'substation'] as const) {
    const maxR = tool === 'substation' ? 8 : 5;
    let bestLocal: PoleNode | null = null;
    let bestD = Infinity;
    const w = tool === 'medium_electric_pole' ? 1 : 2;
    for (let dx = -maxR; dx <= maxR; dx++) {
      for (let dz = -maxR; dz <= maxR; dz++) {
        const gx = Math.round(tCx) + dx;
        const gz = Math.round(tCz) + dz;
        if (!isDryCliffFreeAvailable(engine, reserved, gx, gz, w, w, true)) continue;
        const cand = makePoleNode(gx, gz, tool);
        if (!isCoveredBy(cand)) continue;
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
  // Reserve anchor before stepping intermediate hops so a relay pole never lands on anchor's footprint!
  const anchorSz = anchor.toolId === 'medium_electric_pole' ? 1 : 2;
  reserveRect(reserved, anchor.gx, anchor.gz, anchorSz, anchorSz);

  const placeNode = (n: PoleNode): void => {
    const sz = n.toolId === 'medium_electric_pole' ? 1 : 2;
    reserveRect(reserved, n.gx, n.gz, sz, sz);
    gridNodes.push(n);
    outBuilds.push(buildMachine('chest', n.toolId, n.gx, n.gz, 0));
  };

  const bridgeStraight = (from: PoleNode, to: PoleNode): boolean => {
    let cur = from;
    for (let hop = 0; hop < 35; hop++) {
      const dist = Math.hypot(to.cx - cur.cx, to.cz - cur.cz);
      const directLimit = Math.min(cur.maxWire, to.maxWire) - 0.75;
      if (dist <= directLimit) {
        return true;
      }
      const stepMax = Math.min(cur.maxWire, 32) - 2.0;
      let aimX: number;
      let aimZ: number;
      if (dist <= stepMax + Math.min(32, to.maxWire) - 2.5) {
        const pullBack = Math.max(0, Math.min(to.maxWire - 2.5, dist * 0.35));
        const ux = (cur.cx - to.cx) / dist;
        const uz = (cur.cz - to.cz) / dist;
        aimX = to.cx + ux * pullBack;
        aimZ = to.cz + uz * pullBack;
        const dAim = Math.hypot(aimX - cur.cx, aimZ - cur.cz);
        if (dAim > stepMax) {
          aimX = cur.cx + ((aimX - cur.cx) / dAim) * stepMax;
          aimZ = cur.cz + ((aimZ - cur.cz) / dAim) * stepMax;
        }
      } else {
        const frac = stepMax / dist;
        aimX = cur.cx + (to.cx - cur.cx) * frac;
        aimZ = cur.cz + (to.cz - cur.cz) * frac;
      }

      const next =
        findNearestOreFreePoleSpot(engine, reserved, aimX, aimZ, 'big_electric_pole', 14, cur) ??
        findNearestOreFreePoleSpot(engine, reserved, aimX, aimZ, 'substation', 10, cur) ??
        findNearestOreFreePoleSpot(engine, reserved, aimX, aimZ, 'medium_electric_pole', 8, cur);
      if (!next) return false;
      placeNode(next);
      cur = next;
    }
    return false;
  };

  // Find closest existing node in gridNodes to bridge from
  let closest = gridNodes[0];
  let bestDist = Infinity;
  for (let i = 0; i < gridNodes.length; i++) {
    const d = Math.hypot(gridNodes[i].cx - anchor.cx, gridNodes[i].cz - anchor.cz);
    if (d < bestDist) {
      bestDist = d;
      closest = gridNodes[i];
    }
  }

  if (bridgeStraight(closest, anchor)) {
    placeNode(anchor);
    return true;
  }

  // Fallback: walk along the already-verified dry belt/pipe guidePath (reversed from hub -> extractor!)
  // so poles reliably skirt any wide lava ocean or cliff wall!
  if (guidePath && guidePath.length > 0) {
    // Determine which end of guidePath is closer to the existing grid
    const firstPt = guidePath[0];
    const lastPt = guidePath[guidePath.length - 1];
    let minDFirst = Infinity;
    let minDLast = Infinity;
    let startNodeFirst = gridNodes[0];
    let startNodeLast = gridNodes[0];
    for (let i = 0; i < gridNodes.length; i++) {
      const df = Math.hypot(gridNodes[i].cx - firstPt.gx, gridNodes[i].cz - firstPt.gz);
      if (df < minDFirst) {
        minDFirst = df;
        startNodeFirst = gridNodes[i];
      }
      const dl = Math.hypot(gridNodes[i].cx - lastPt.gx, gridNodes[i].cz - lastPt.gz);
      if (dl < minDLast) {
        minDLast = dl;
        startNodeLast = gridNodes[i];
      }
    }
    const forward = minDFirst <= minDLast;
    let cur = forward ? startNodeFirst : startNodeLast;

    // Sample waypoints along the verified dry path from hub end toward extractor end
    const count = guidePath.length;
    for (let step = 0; step < count; step++) {
      const idx = forward ? step : count - 1 - step;
      const wp = guidePath[idx];
      const distToCur = Math.hypot(wp.gx - cur.cx, wp.gz - cur.cz);
      const wireMax = Math.min(cur.maxWire, 32) - 4.0;
      if (distToCur < Math.min(18, wireMax * 0.72) && step < count - 1) continue;

      // Place a big_electric_pole (or medium) near the previous reachable waypoint along the belt/pipe
      const backIdx = forward ? Math.max(0, step - 2) : Math.min(count - 1, count - 1 - step + 2);
      const targetWp = distToCur <= wireMax ? wp : guidePath[backIdx];
      const next =
        findNearestOreFreePoleSpot(engine, reserved, targetWp.gx, targetWp.gz, 'big_electric_pole', 8, cur) ??
        findNearestOreFreePoleSpot(engine, reserved, targetWp.gx, targetWp.gz, 'medium_electric_pole', 6, cur);
      if (next) {
        placeNode(next);
        cur = next;
        if (
          Math.hypot(anchor.cx - cur.cx, anchor.cz - cur.cz) <=
          Math.min(cur.maxWire, anchor.maxWire) - 0.75
        ) {
          placeNode(anchor);
          return true;
        }
      }
    }
    if (bridgeStraight(cur, anchor)) {
      placeNode(anchor);
      return true;
    }
  }
  return false;
}

/**
 * Checks whether an already-built Lava World Metallurgic Science factory exists on the engine
 * so re-running the tutorial adopts it cleanly with 0 duplicate machines (`F13-T1-05`).
 */
export function detectExistingLavaWorldFactory(engine: CapytorioFactoryEngine): {
  complete: boolean;
  scienceChestPos?: GridCoord;
  acidPlantPos?: GridCoord;
  metallurgicFoundryPos?: GridCoord;
  steamTurbinePositions: GridCoord[];
  foundryPositions: GridCoord[];
} {
  let hasSolar = false;
  let hasPumpjack = false;
  let hasOffshore = false;
  let hasBigDrill = false;
  let hasCarbon = false;
  let hasCarbide = false;
  let hasMoltenIron = false;
  let hasMoltenCopper = false;
  let hasTungstenPlate = false;
  let acidPlantPos: GridCoord | undefined;
  let metallurgicFoundryPos: GridCoord | undefined;
  let scienceChestPos: GridCoord | undefined;
  const steamTurbinePositions: GridCoord[] = [];
  const foundryPositions: GridCoord[] = [];

  const machines = engine.getMachineListReadonly();
  for (let i = 0; i < machines.length; i++) {
    const m = machines[i];
    const v = m.variantItemId ?? '';
    if (v === 'solar_panel') hasSolar = true;
    else if (v === 'pumpjack') hasPumpjack = true;
    else if (v === 'offshore_pump') hasOffshore = true;
    else if (v === 'big_mining_drill') hasBigDrill = true;
    else if (v === 'steam_turbine') steamTurbinePositions.push({ gx: m.gx, gz: m.gz });
    else if (v === 'foundry') {
      foundryPositions.push({ gx: m.gx, gz: m.gz });
      if (m.recipeId === 'molten_iron_from_lava') hasMoltenIron = true;
      else if (m.recipeId === 'molten_copper_from_lava') hasMoltenCopper = true;
      else if (m.recipeId === 'tungsten_plate') hasTungstenPlate = true;
      else if (m.recipeId === 'metallurgic_science_pack') {
        metallurgicFoundryPos = { gx: m.gx, gz: m.gz };
      }
    } else if (m.type === 'assembler') {
      if (m.recipeId === 'acid_neutralisation') acidPlantPos = { gx: m.gx, gz: m.gz };
      else if (m.recipeId === 'carbon') hasCarbon = true;
      else if (m.recipeId === 'tungsten_carbide') hasCarbide = true;
    }
  }

  if (metallurgicFoundryPos) {
    // Expected output chest sits at (+6, +2) relative to Metallurgic Foundry anchor
    const candChest = engine.getMachineAt(
      metallurgicFoundryPos.gx + 6,
      metallurgicFoundryPos.gz + 2
    );
    if (candChest && candChest.type === 'chest') {
      scienceChestPos = { gx: candChest.gx, gz: candChest.gz };
    }
  }

  const complete = Boolean(
    hasSolar &&
      hasPumpjack &&
      hasOffshore &&
      hasBigDrill &&
      acidPlantPos &&
      steamTurbinePositions.length >= 2 &&
      hasCarbon &&
      hasCarbide &&
      hasMoltenIron &&
      hasMoltenCopper &&
      hasTungstenPlate &&
      metallurgicFoundryPos
  );
  return {
    complete,
    scienceChestPos,
    acidPlantPos,
    metallurgicFoundryPos,
    steamTurbinePositions,
    foundryPositions,
  };
}

export function buildLavaWorldTutorialPlan(engine: CapytorioFactoryEngine): LavaWorldTutorialPlan {
  const existing = detectExistingLavaWorldFactory(engine);
  if (existing.complete) {
    return {
      ok: true,
      adopted: true,
      actions: [],
      batches: new Map(),
      scienceChestPos: existing.scienceChestPos,
      acidPlantPos: existing.acidPlantPos,
      metallurgicFoundryPos: existing.metallurgicFoundryPos,
      steamTurbinePositions: existing.steamTurbinePositions,
      foundryPositions: existing.foundryPositions,
    };
  }

  const reserved = new Set<string>();
  const oreBlocked = new Set<string>();

  // 1. Seed-adaptive planetary resource discovery
  const coalCluster = findNearestPlanetaryResourceCluster('coal', 0, 0, 0, 380, 1, 20);
  if (!coalCluster) {
    return {
      ok: false,
      adopted: false,
      blockedReason: 'Could not locate a Coal deposit on Lava World within 380 tiles.',
      actions: [],
      batches: new Map(),
      steamTurbinePositions: [],
      foundryPositions: [],
    };
  }
  const acidCluster = findNearestPlanetaryResourceCluster('sulfuric_acid', 0, 0, 0, 380, 1, 20);
  if (!acidCluster) {
    return {
      ok: false,
      adopted: false,
      blockedReason: 'Could not locate a Sulfuric acid geyser on Lava World within 380 tiles.',
      actions: [],
      batches: new Map(),
      steamTurbinePositions: [],
      foundryPositions: [],
    };
  }
  const calciteCluster =
    findNearestPlanetaryResourceCluster('calcite', 0, 0, 110, 380, 1, 22) ??
    findNearestPlanetaryResourceCluster('calcite', 0, 0, 0, 380, 1, 22);
  if (!calciteCluster) {
    return {
      ok: false,
      adopted: false,
      blockedReason: 'Could not locate a Calcite deposit on Lava World within 380 tiles.',
      actions: [],
      batches: new Map(),
      steamTurbinePositions: [],
      foundryPositions: [],
    };
  }
  const tungstenCluster =
    findNearestPlanetaryResourceCluster('tungsten_ore', 0, 0, 170, 420, 1, 22) ??
    findNearestPlanetaryResourceCluster('tungsten_ore', 0, 0, 0, 420, 1, 22);
  if (!tungstenCluster) {
    return {
      ok: false,
      adopted: false,
      blockedReason: 'Could not locate a Tungsten ore deposit on Lava World within 420 tiles.',
      actions: [],
      batches: new Map(),
      steamTurbinePositions: [],
      foundryPositions: [],
    };
  }
  const lavaShore = findLavaShorelineWithDryOutput(engine, reserved, 0, 0, 220);
  if (!lavaShore) {
    return {
      ok: false,
      adopted: false,
      blockedReason: 'Could not locate a Lava shoreline for Offshore pump within 220 tiles.',
      actions: [],
      batches: new Map(),
      steamTurbinePositions: [],
      foundryPositions: [],
    };
  }

  for (const t of coalCluster.tiles) oreBlocked.add(tileKey(t.gx, t.gz));
  for (const t of calciteCluster.tiles) oreBlocked.add(tileKey(t.gx, t.gz));
  for (const t of tungstenCluster.tiles) oreBlocked.add(tileKey(t.gx, t.gz));

  // Reserve offshore pump and its immediate output tile, and protect a 3x3 liquid apron around the pump
  reserved.add(tileKey(lavaShore.pumpGx, lavaShore.pumpGz));
  reserved.add(tileKey(lavaShore.pipeStart.gx, lavaShore.pipeStart.gz));
  const protectedLavaTiles = new Set<string>();
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      protectedLavaTiles.add(tileKey(lavaShore.pumpGx + dx, lavaShore.pumpGz + dz));
    }
  }
  const foundationTiles: GridCoord[] = [];
  const lavaFoundationFallback = {
    landfillOptions: {
      enabled: true,
      tileId: 'foundation' as const,
      maxTiles: 48,
      protectedWaterTiles: protectedLavaTiles,
    },
    outFoundationTiles: foundationTiles,
  };

  // 2. Find 3 compact clear dry pads near (0,0), validating a 1-tile dry/cliff-free/ore-free apron
  //    around Pad B (19x20 -> inner 17x18) and Pad A (17x14 -> inner 15x12), separated by 4-tile avenues,
  //    with minimal conditional `foundation` paving ONLY when volcanic terrain is lava-constrained.
  const padBOuter = findClearBuildPadWithLandfill(engine, 19, 20, -9, -9, 120, {
    avoidSolidOres: true,
    reservedKeys: reserved,
    step: 1,
    maxLandfillTiles: 48,
    protectedWaterTiles: protectedLavaTiles,
  });
  if (!padBOuter) {
    return {
      ok: false,
      adopted: false,
      blockedReason: 'Could not find a clear 19x20 volcanic plateau pad for the Foundry Core.',
      actions: [],
      batches: new Map(),
      steamTurbinePositions: [],
      foundryPositions: [],
    };
  }
  for (const ft of padBOuter.paveTiles) foundationTiles.push(ft);
  const padB: GridCoord = { gx: padBOuter.gx + 1, gz: padBOuter.gz + 1 };
  reserveRect(reserved, padB.gx, padB.gz, 17, 18);
  // Keep open entry lanes inside Pad B clear so external routers can connect cleanly:
  for (let lx = 0; lx <= 6; lx++) {
    for (let lz = 0; lz <= 3; lz++) reserved.delete(tileKey(padB.gx + lx, padB.gz + lz));
  }
  for (let lx = 14; lx <= 16; lx++) {
    for (let lz = 0; lz <= 1; lz++) reserved.delete(tileKey(padB.gx + lx, padB.gz + lz));
  }
  reserved.delete(tileKey(padB.gx + 16, padB.gz + 3));
  reserved.delete(tileKey(padB.gx + 3, padB.gz + 17));
  reserved.delete(tileKey(padB.gx + 8, padB.gz + 17));

  const padMarginReserved = new Set<string>(reserved);
  reserveRect(padMarginReserved, padB.gx - 4, padB.gz - 4, 25, 26);

  const padAOuter = findClearBuildPadWithLandfill(engine, 17, 14, padB.gx + 8, padB.gz + 6, 120, {
    avoidSolidOres: true,
    reservedKeys: padMarginReserved,
    step: 1,
    maxLandfillTiles: 48,
    protectedWaterTiles: protectedLavaTiles,
  });
  if (!padAOuter) {
    return {
      ok: false,
      adopted: false,
      blockedReason: 'Could not find a clear 17x14 dry pad for Acid Neutralisation steam power.',
      actions: [],
      batches: new Map(),
      steamTurbinePositions: [],
      foundryPositions: [],
    };
  }
  for (const ft of padAOuter.paveTiles) foundationTiles.push(ft);
  const padA: GridCoord = { gx: padAOuter.gx + 1, gz: padAOuter.gz + 1 };
  reserveRect(reserved, padA.gx, padA.gz, 15, 12);
  reserveRect(padMarginReserved, padA.gx - 4, padA.gz - 4, 23, 20);
  // Keep Pad A open entry lanes clear for sulfuric_acid (ax+2/4, az+10..11) and calcite (ax+0, az+0..11)
  for (let lz = 0; lz < 12; lz++) reserved.delete(tileKey(padA.gx, padA.gz + lz));
  for (let lx = 1; lx <= 5; lx++) {
    for (let lz = 10; lz <= 11; lz++) reserved.delete(tileKey(padA.gx + lx, padA.gz + lz));
  }

  const solarPad = findClearBuildPadWithLandfill(engine, 12, 8, padA.gx + 4, padA.gz + 4, 120, {
    avoidSolidOres: true,
    reservedKeys: padMarginReserved,
    step: 1,
    maxLandfillTiles: 36,
    protectedWaterTiles: protectedLavaTiles,
  });
  if (!solarPad) {
    return {
      ok: false,
      adopted: false,
      blockedReason: 'Could not find a clear 12x8 dry pad for the 400% Solar bootstrap array.',
      actions: [],
      batches: new Map(),
      steamTurbinePositions: [],
      foundryPositions: [],
    };
  }
  for (const ft of solarPad.paveTiles) foundationTiles.push(ft);
  reserveRect(reserved, solarPad.gx, solarPad.gz, 12, 8);

  const hubCenter: GridCoord = { gx: padB.gx + 8, gz: padB.gz + 9 };

  // 3. Place remote resource extractors (dry, cliff-free, ore-free front exit tiles)
  const pumpjacks = findPumpjackPlacements(engine, reserved, acidCluster.tiles, hubCenter, 2);
  if (pumpjacks.length === 0) {
    return {
      ok: false,
      adopted: false,
      blockedReason: 'Could not place a Pumpjack on the discovered Sulfuric acid geyser.',
      actions: [],
      batches: new Map(),
      steamTurbinePositions: [],
      foundryPositions: [],
    };
  }

  const coalDrills = findSolidDrillPlacements(
    engine,
    reserved,
    'coal',
    coalCluster.tiles,
    3,
    1,
    hubCenter,
    2
  );
  if (coalDrills.length === 0) {
    return {
      ok: false,
      adopted: false,
      blockedReason: 'Could not place an Electric mining drill on Coal with a dry exit tile.',
      actions: [],
      batches: new Map(),
      steamTurbinePositions: [],
      foundryPositions: [],
    };
  }

  const calciteDrills = findSolidDrillPlacements(
    engine,
    reserved,
    'calcite',
    calciteCluster.tiles,
    3,
    1,
    hubCenter,
    3
  );
  if (calciteDrills.length === 0) {
    return {
      ok: false,
      adopted: false,
      blockedReason: 'Could not place an Electric mining drill on Calcite with a dry exit tile.',
      actions: [],
      batches: new Map(),
      steamTurbinePositions: [],
      foundryPositions: [],
    };
  }

  const tungstenDrills = findSolidDrillPlacements(
    engine,
    reserved,
    'tungsten_ore',
    tungstenCluster.tiles,
    5,
    4,
    hubCenter,
    1
  );
  if (tungstenDrills.length === 0) {
    return {
      ok: false,
      adopted: false,
      blockedReason: 'Could not place a 5x5 Big mining drill on Tungsten ore with a dry exit tile.',
      actions: [],
      batches: new Map(),
      steamTurbinePositions: [],
      foundryPositions: [],
    };
  }

  // 4. Construct Pad A (Acid Neutralisation + Storage Tank + 3x Steam Turbines)
  const ax = padA.gx;
  const az = padA.gz;
  const padASubstation = makePoleNode(ax + 6, az + 9, 'substation');
  const acidPlantPos: GridCoord = { gx: ax + 2, gz: az + 7 };
  const steamTankPos: GridCoord = { gx: ax + 2, gz: az + 3 };
  const steamTurbinePositions: GridCoord[] = [
    { gx: ax + 6, gz: az + 3 },
    { gx: ax + 9, gz: az + 3 },
    { gx: ax + 12, gz: az + 3 },
  ];
  const padASteamPipes: PlannedMachineBuild[] = [
    // Connects acid_neutralisation output box 0 (ax+2, az+7) N across to storage_tank (ax+4, az+5) S
    buildMachine('chest', 'pipe', ax + 2, az + 6, 0),
    buildMachine('chest', 'pipe', ax + 3, az + 6, 0),
    buildMachine('chest', 'pipe', ax + 4, az + 6, 0),
  ];
  for (let lx = 2; lx <= 13; lx++) {
    padASteamPipes.push(buildMachine('chest', 'pipe', ax + lx, az + 2, 0));
  }
  const padAAcidPort: GridCoord = { gx: ax + 2, gz: az + 10 };
  const padACalciteBeltTile: GridCoord = { gx: ax, gz: az + 8 };

  // 5. Construct Solar Pad (8x Solar Panels + 1 Substation = 1.92 MW at 400%)
  const sx = solarPad.gx;
  const sz = solarPad.gz;
  const solarSubstation = makePoleNode(sx + 5, sz + 6, 'substation');
  const solarBuilds: PlannedMachineBuild[] = [
    buildMachine('generator', 'solar_panel', sx + 0, sz + 0, 0),
    buildMachine('generator', 'solar_panel', sx + 3, sz + 0, 0),
    buildMachine('generator', 'solar_panel', sx + 6, sz + 0, 0),
    buildMachine('generator', 'solar_panel', sx + 9, sz + 0, 0),
    buildMachine('generator', 'solar_panel', sx + 0, sz + 3, 0),
    buildMachine('generator', 'solar_panel', sx + 3, sz + 3, 0),
    buildMachine('generator', 'solar_panel', sx + 6, sz + 3, 0),
    buildMachine('generator', 'solar_panel', sx + 9, sz + 3, 0),
  ];

  // 6. Construct Pad B (4x Foundries, Carbon Chem Plant, Tungsten Carbide Assembler, Stone Clearing)
  const bx = padB.gx;
  const bz = padB.gz;
  const padBSubstation = makePoleNode(bx + 7, bz + 9, 'substation');
  const foundryIronPos: GridCoord = { gx: bx + 2, gz: bz + 12 };
  const foundryCopperPos: GridCoord = { gx: bx + 10, gz: bz + 12 };
  const foundryTungstenPos: GridCoord = { gx: bx + 2, gz: bz + 6 };
  const metallurgicFoundryPos: GridCoord = { gx: bx + 10, gz: bz + 6 };
  const foundryPositions: GridCoord[] = [
    foundryIronPos,
    foundryCopperPos,
    foundryTungstenPos,
    metallurgicFoundryPos,
  ];
  const carbideAssemblerPos: GridCoord = { gx: bx + 8, gz: bz + 2 };
  const carbonPlantPos: GridCoord = { gx: bx + 12, gz: bz + 2 };
  const scienceChestPos: GridCoord = { gx: bx + 16, gz: bz + 8 };

  const padBLavaPort: GridCoord = { gx: bx + 3, gz: bz + 17 };
  const padBAcidPort: GridCoord = { gx: bx + 14, gz: bz + 1 };
  const padBCalciteGoal: GridCoord = { gx: bx + 8, gz: bz + 17 };
  const padBCoalGoal: GridCoord = { gx: bx + 16, gz: bz + 3 };
  const padBTungstenGoal: GridCoord = { gx: bx + 6, gz: bz + 3 };

  const padBInternalPipes: PlannedMachineBuild[] = [
    // Lava header along z = bz + 17 using back-to-back underground pipes (hopping under calcite belt at bx+8)
    buildMachine('chest', 'pipe', bx + 3, bz + 17, 0),
    buildMachine('chest', 'pipe_to_ground', bx + 4, bz + 17, 1),
    buildMachine('chest', 'pipe_to_ground', bx + 6, bz + 17, 3),
    buildMachine('chest', 'pipe_to_ground', bx + 7, bz + 17, 1),
    buildMachine('chest', 'pipe_to_ground', bx + 9, bz + 17, 3),
    buildMachine('chest', 'pipe', bx + 10, bz + 17, 0),
    buildMachine('chest', 'pipe', bx + 11, bz + 17, 0),
    // Molten iron direct 1-tile bridge: Foundry #1 (bx+3, bz+12 N) -> Foundry #3 (bx+3, bz+10 S)
    buildMachine('chest', 'pipe', bx + 3, bz + 11, 0),
    // Molten copper direct 1-tile bridge: Foundry #2 (bx+13, bz+12 N) -> Foundry #4 (bx+13, bz+10 S)
    buildMachine('chest', 'pipe', bx + 13, bz + 11, 0),
    // Sulfuric acid header along z = bz + 1 feeding tungsten_carbide (bx+9, bz+2 N) & carbon (bx+12/14, bz+2 N)
    buildMachine('chest', 'pipe', bx + 9, bz + 1, 0),
    buildMachine('chest', 'pipe', bx + 10, bz + 1, 0),
    buildMachine('chest', 'pipe', bx + 11, bz + 1, 0),
    buildMachine('chest', 'pipe', bx + 12, bz + 1, 0),
    buildMachine('chest', 'pipe', bx + 13, bz + 1, 0),
    buildMachine('chest', 'pipe', bx + 14, bz + 1, 0),
  ];

  const padBInternalLogistics: PlannedMachineBuild[] = [
    // Calcite center belt inside Pad B heading North into both Lava Foundries ((bx+8, bz+17) placed by calcite_belt)
    buildMachine('belt', 'turbo_transport_belt', bx + 8, bz + 16, 0),
    buildMachine('belt', 'turbo_transport_belt', bx + 8, bz + 15, 0),
    buildMachine('belt', 'turbo_transport_belt', bx + 8, bz + 14, 0),
    buildMachine('inserter', 'fast_inserter', bx + 7, bz + 14, 3), // calcite -> Foundry #1
    buildMachine('inserter', 'fast_inserter', bx + 9, bz + 14, 1), // calcite -> Foundry #2

    // Active Stone byproduct clearing for Foundry #1 (2x fast_inserter -> 2x steel_chest, 4,800 stone buffer)
    buildMachine('chest', 'steel_chest', bx + 0, bz + 12, 0),
    buildMachine('chest', 'steel_chest', bx + 0, bz + 14, 0),
    buildMachine('inserter', 'fast_inserter', bx + 1, bz + 12, 3),
    buildMachine('inserter', 'fast_inserter', bx + 1, bz + 14, 3),

    // Active Stone byproduct clearing for Foundry #2 (3x fast_inserter = 6.93/s > 5.625/s -> 3x steel_chest, 7,200 stone)
    buildMachine('chest', 'steel_chest', bx + 16, bz + 12, 0),
    buildMachine('chest', 'steel_chest', bx + 16, bz + 13, 0),
    buildMachine('chest', 'steel_chest', bx + 16, bz + 15, 0),
    buildMachine('inserter', 'fast_inserter', bx + 15, bz + 12, 1),
    buildMachine('inserter', 'fast_inserter', bx + 15, bz + 13, 1),
    buildMachine('inserter', 'fast_inserter', bx + 15, bz + 15, 1),

    // Coal intake ((bx+16, bz+3) placed by coal_belt) -> Carbon -> Tungsten Carbide -> Metallurgic Science Pack
    buildMachine('inserter', 'fast_inserter', bx + 15, bz + 3, 3), // coal -> carbon
    buildMachine('inserter', 'fast_inserter', bx + 11, bz + 3, 3), // carbon -> tungsten_carbide
    buildMachine('inserter', 'fast_inserter', bx + 10, bz + 5, 2), // tungsten_carbide -> Foundry #4

    // Tungsten ore intake ((bx+6, bz+3) placed by tungsten_belt) -> Tungsten Carbide & Foundry #3 (Tungsten plate)
    buildMachine('belt', 'turbo_transport_belt', bx + 6, bz + 4, 3),
    buildMachine('belt', 'turbo_transport_belt', bx + 5, bz + 4, 3),
    buildMachine('belt', 'turbo_transport_belt', bx + 4, bz + 4, 3),
    buildMachine('inserter', 'fast_inserter', bx + 7, bz + 3, 1), // tungsten_ore -> tungsten_carbide
    buildMachine('inserter', 'fast_inserter', bx + 4, bz + 5, 2), // tungsten_ore -> Foundry #3
    buildMachine('inserter', 'fast_inserter', bx + 5, bz + 5, 2), // tungsten_ore -> Foundry #3 (2nd)

    // Tungsten plate Foundry #3 -> buffer steel_chest (slot limit 2) -> Metallurgic Science Pack Foundry #4
    buildMachine('chest', 'steel_chest', bx + 8, bz + 7, 0, undefined, 2),
    buildMachine('inserter', 'fast_inserter', bx + 7, bz + 7, 1),
    buildMachine('inserter', 'fast_inserter', bx + 9, bz + 7, 1),

    // Metallurgic Science Pack output -> dedicated output steel_chest
    buildMachine('inserter', 'fast_inserter', bx + 15, bz + 8, 1),
    buildMachine('chest', 'steel_chest', scienceChestPos.gx, scienceChestPos.gz, 0),
  ];

  // Track pipe tiles per fluid network so routed external pipes NEVER touch a foreign fluid!
  const steamPipeTiles = new Set<string>();
  for (const p of padASteamPipes) steamPipeTiles.add(tileKey(p.gx, p.gz));
  const moltenPipeTiles = new Set<string>([
    tileKey(bx + 3, bz + 11),
    tileKey(bx + 13, bz + 11),
  ]);
  const lavaPipeTiles = new Set<string>();
  for (let lx = 3; lx <= 11; lx++) {
    if (lx !== 8) lavaPipeTiles.add(tileKey(bx + lx, bz + 17));
  }
  const acidPipeTiles = new Set<string>();
  for (let lx = 9; lx <= 14; lx++) acidPipeTiles.add(tileKey(bx + lx, bz + 1));
  acidPipeTiles.add(tileKey(padAAcidPort.gx, padAAcidPort.gz));

  // Protect 2-tile doorway stubs in front of every belt/pipe port so earlier routes never seal off later ports!
  const stubAcidA: GridCoord[] = [{ gx: ax + 2, gz: az + 11 }];
  const stubAcidBranch: GridCoord[] = [{ gx: ax + 4, gz: az + 11 }];
  const stubAcidB: GridCoord[] = [{ gx: bx + 14, gz: bz + 0 }, { gx: bx + 15, gz: bz + 1 }];
  const stubLavaB: GridCoord[] = [{ gx: bx + 3, gz: bz + 18 }, { gx: bx + 3, gz: bz + 19 }];
  const stubCalciteAIn: GridCoord[] = [{ gx: ax, gz: az + 9 }, { gx: ax, gz: az + 10 }];
  const stubCalciteAOut: GridCoord[] = [{ gx: ax, gz: az + 7 }, { gx: ax, gz: az + 6 }];
  const stubCalciteB: GridCoord[] = [{ gx: bx + 8, gz: bz + 18 }, { gx: bx + 8, gz: bz + 19 }];
  const stubCoalB: GridCoord[] = [{ gx: bx + 17, gz: bz + 3 }, { gx: bx + 18, gz: bz + 3 }];
  const stubTungstenB: GridCoord[] = [{ gx: bx + 6, gz: bz + 2 }, { gx: bx + 5, gz: bz + 3 }];
  for (const grp of [
    stubAcidA,
    stubAcidBranch,
    stubAcidB,
    stubLavaB,
    stubCalciteAIn,
    stubCalciteAOut,
    stubCalciteB,
    stubCoalB,
    stubTungstenB,
  ]) {
    for (const pt of grp) reserved.add(tileKey(pt.gx, pt.gz));
  }
  reserved.add(tileKey(padACalciteBeltTile.gx, padACalciteBeltTile.gz));

  // 7. Route all external pipelines (Sulfuric acid & Lava) with strict 0-fluid-mixing clearance
  const nonAcidFluids = new Set<string>([...steamPipeTiles, ...moltenPipeTiles, ...lavaPipeTiles]);
  const acidPipeBuilds: PlannedMachineBuild[] = [];
  const primaryAcidRoute = routeOreFreePipe(
    engine,
    pumpjacks[0].exitTile,
    padAAcidPort,
    reserved,
    oreBlocked,
    nonAcidFluids,
    stubAcidA,
    lavaFoundationFallback
  );
  if (!primaryAcidRoute) {
    return {
      ok: false,
      adopted: false,
      blockedReason: 'Could not route Sulfuric acid pipeline from Pumpjack to Acid neutralisation.',
      actions: [],
      batches: new Map(),
      steamTurbinePositions: [],
      foundryPositions: [],
    };
  }
  for (const b of primaryAcidRoute.builds) acidPipeBuilds.push(b);
  for (const pt of primaryAcidRoute.pipeTiles) acidPipeTiles.add(tileKey(pt.gx, pt.gz));

  // If 2nd pumpjack placed, tie it into pumpjack #1's exit pipe
  if (pumpjacks.length >= 2) {
    const tieRoute = routeOreFreePipe(
      engine,
      pumpjacks[1].exitTile,
      pumpjacks[0].exitTile,
      reserved,
      oreBlocked,
      nonAcidFluids,
      undefined,
      lavaFoundationFallback
    );
    if (tieRoute) {
      for (const b of tieRoute.builds) acidPipeBuilds.push(b);
      for (const pt of tieRoute.pipeTiles) acidPipeTiles.add(tileKey(pt.gx, pt.gz));
    }
  }

  // Branch Sulfuric acid from Pad A (ax+4, az+10) S port of acid_neutralisation to Pad B (bx+14, bz+1)
  const padAAcidBranchStart: GridCoord = { gx: ax + 4, gz: az + 10 };
  const acidToPadB = routeOreFreePipe(
    engine,
    padAAcidBranchStart,
    padBAcidPort,
    reserved,
    oreBlocked,
    nonAcidFluids,
    [...stubAcidBranch, ...stubAcidB],
    lavaFoundationFallback
  );
  if (!acidToPadB) {
    return {
      ok: false,
      adopted: false,
      blockedReason: 'Could not branch Sulfuric acid pipeline to Carbon & Tungsten carbide bay.',
      actions: [],
      batches: new Map(),
      steamTurbinePositions: [],
      foundryPositions: [],
    };
  }
  for (const b of acidToPadB.builds) acidPipeBuilds.push(b);
  for (const pt of acidToPadB.pipeTiles) acidPipeTiles.add(tileKey(pt.gx, pt.gz));

  // Route Lava pipeline from Offshore pump to Pad B (bx+3, bz+17)
  const nonLavaFluids = new Set<string>([...steamPipeTiles, ...moltenPipeTiles, ...acidPipeTiles]);
  const lavaPipeRoute = routeOreFreePipe(
    engine,
    lavaShore.pipeStart,
    padBLavaPort,
    reserved,
    oreBlocked,
    nonLavaFluids,
    stubLavaB,
    lavaFoundationFallback
  );
  if (!lavaPipeRoute) {
    return {
      ok: false,
      adopted: false,
      blockedReason: 'Could not route Lava pipeline from Offshore pump to Lava Foundries.',
      actions: [],
      batches: new Map(),
      steamTurbinePositions: [],
      foundryPositions: [],
    };
  }

  // 8. Route all external belts (Calcite -> Pad A -> Pad B, Coal -> Pad B, Tungsten ore -> Pad B)
  // Pass calcite North through Pad A: arrive at (ax, az+9) -> (ax, az+8) dir=0 -> depart from (ax, az+7) -> Pad B (bx+8, bz+17)!
  const calciteBeltBuilds: PlannedMachineBuild[] = [];
  let calciteTrunkIdx = -1;
  let calciteToPadA: PlannedMachineBuild[] | null = null;
  for (let i = 0; i < calciteDrills.length; i++) {
    const cand = routeOreFreeBelt(
      engine,
      calciteDrills[i].exitTile,
      { gx: ax, gz: az + 9 },
      reserved,
      oreBlocked,
      0,
      stubCalciteAIn,
      true,
      lavaFoundationFallback
    );
    if (cand) {
      calciteTrunkIdx = i;
      calciteToPadA = cand;
      break;
    }
  }
  if (!calciteToPadA || calciteTrunkIdx < 0) {
    return {
      ok: false,
      adopted: false,
      blockedReason: 'Could not route Calcite belt to Acid neutralisation.',
      actions: [],
      batches: new Map(),
      steamTurbinePositions: [],
      foundryPositions: [],
    };
  }
  for (const b of calciteToPadA) calciteBeltBuilds.push(b);
  // Dead-end calcite at (ax, az+9): both inserters are normal (0.83/s) with Pad A first in step order,
  // so 1st calcite fires acid_neutralisation to 100% power immediately while surplus from 3 drills (1.5/s)
  // flows continuously to Pad B in parallel with filling the 25,000 steam tank!
  calciteBeltBuilds.push(buildMachine('inserter', 'inserter', ax + 1, az + 9, 1));
  calciteBeltBuilds.push(buildMachine('inserter', 'inserter', ax, az + 8, 0));
  reserved.add(tileKey(padACalciteBeltTile.gx, padACalciteBeltTile.gz));

  for (let i = 0; i < calciteDrills.length; i++) {
    if (i === calciteTrunkIdx) continue;
    const mergeC = routeOreFreeBelt(
      engine,
      calciteDrills[i].exitTile,
      calciteDrills[calciteTrunkIdx].exitTile,
      reserved,
      oreBlocked,
      undefined,
      undefined,
      true,
      lavaFoundationFallback
    );
    if (mergeC) {
      for (let j = 0; j < mergeC.length - 1; j++) calciteBeltBuilds.push(mergeC[j]);
    }
  }

  // Continue Calcite belt from (ax, az+7) -> Pad B (bx+8, bz+17)
  const calciteToPadB = routeOreFreeBelt(
    engine,
    { gx: ax, gz: az + 7 },
    padBCalciteGoal,
    reserved,
    oreBlocked,
    0,
    [...stubCalciteAOut, ...stubCalciteB],
    true,
    lavaFoundationFallback
  );
  if (!calciteToPadB) {
    return {
      ok: false,
      adopted: false,
      blockedReason: 'Could not continue Calcite belt from Power Plant to Lava Foundries.',
      actions: [],
      batches: new Map(),
      steamTurbinePositions: [],
      foundryPositions: [],
    };
  }
  for (const b of calciteToPadB) calciteBeltBuilds.push(b);

  // Route Coal belt to Pad B (bx+16, bz+3) — try every coal drill as trunk!
  const coalBeltBuilds: PlannedMachineBuild[] = [];
  let coalTrunkIdx = -1;
  let coalRoute: PlannedMachineBuild[] | null = null;
  for (let i = 0; i < coalDrills.length; i++) {
    const cand = routeOreFreeBelt(
      engine,
      coalDrills[i].exitTile,
      padBCoalGoal,
      reserved,
      oreBlocked,
      3,
      stubCoalB,
      true,
      lavaFoundationFallback
    );
    if (cand) {
      coalTrunkIdx = i;
      coalRoute = cand;
      break;
    }
  }
  if (!coalRoute || coalTrunkIdx < 0) {
    return {
      ok: false,
      adopted: false,
      blockedReason: 'Could not route Coal belt to Carbon chemical plant.',
      actions: [],
      batches: new Map(),
      steamTurbinePositions: [],
      foundryPositions: [],
    };
  }
  for (const b of coalRoute) coalBeltBuilds.push(b);
  for (let i = 0; i < coalDrills.length; i++) {
    if (i === coalTrunkIdx) continue;
    const mergeCoal = routeOreFreeBelt(
      engine,
      coalDrills[i].exitTile,
      coalDrills[coalTrunkIdx].exitTile,
      reserved,
      oreBlocked,
      undefined,
      undefined,
      true,
      lavaFoundationFallback
    );
    if (mergeCoal) {
      for (let j = 0; j < mergeCoal.length - 1; j++) coalBeltBuilds.push(mergeCoal[j]);
    }
  }

  // Route Tungsten ore belt from 5x5 Big mining drill to Pad B (bx+6, bz+3)
  const tungstenRoute = routeOreFreeBelt(
    engine,
    tungstenDrills[0].exitTile,
    padBTungstenGoal,
    reserved,
    oreBlocked,
    2,
    stubTungstenB,
    true,
    lavaFoundationFallback
  );
  if (!tungstenRoute) {
    return {
      ok: false,
      adopted: false,
      blockedReason: 'Could not route Tungsten ore belt from Big mining drill to Metallurgy bay.',
      actions: [],
      batches: new Map(),
      steamTurbinePositions: [],
      foundryPositions: [],
    };
  }

  // 9. Wire unified Electric Grid (Solar Pad <-> Pad A <-> Pad B <-> all remote extractors)
  const gridNodes: PoleNode[] = [solarSubstation];
  const powerRelayBuilds: PlannedMachineBuild[] = [];
  const connectGridNode = (target: PoleNode): boolean => {
    const ok = connectTargetWithPoleChain(
      engine,
      reserved,
      gridNodes,
      { gx: target.gx, gz: target.gz, w: 2, h: 2 },
      powerRelayBuilds
    );
    gridNodes.push(target);
    return ok;
  };
  // Ensure Pad A substation & Pad B substation are bridged to Solar Pad
  if (
    Math.hypot(padASubstation.cx - solarSubstation.cx, padASubstation.cz - solarSubstation.cz) > 17.25
  ) {
    connectGridNode(padASubstation);
  } else {
    gridNodes.push(padASubstation);
  }
  if (
    !gridNodes.some(
      (n) => Math.hypot(n.cx - padBSubstation.cx, n.cz - padBSubstation.cz) <= Math.min(n.maxWire, 18) - 0.5
    )
  ) {
    connectGridNode(padBSubstation);
  } else {
    gridNodes.push(padBSubstation);
  }

  // Bridge all remote electric consumers, passing their verified dry belt/pipe route as a fallback guide!
  for (const pj of pumpjacks) {
    connectTargetWithPoleChain(
      engine,
      reserved,
      gridNodes,
      { gx: pj.gx, gz: pj.gz, w: 3, h: 3 },
      powerRelayBuilds,
      primaryAcidRoute.builds
    );
  }
  for (const cd of coalDrills) {
    connectTargetWithPoleChain(
      engine,
      reserved,
      gridNodes,
      { gx: cd.gx, gz: cd.gz, w: 3, h: 3 },
      powerRelayBuilds,
      coalRoute
    );
  }
  for (const calD of calciteDrills) {
    connectTargetWithPoleChain(
      engine,
      reserved,
      gridNodes,
      { gx: calD.gx, gz: calD.gz, w: 3, h: 3 },
      powerRelayBuilds,
      calciteToPadA
    );
  }
  for (const td of tungstenDrills) {
    connectTargetWithPoleChain(
      engine,
      reserved,
      gridNodes,
      { gx: td.gx, gz: td.gz, w: 5, h: 5 },
      powerRelayBuilds,
      tungstenRoute
    );
  }

  // 10. Assemble cleanly phased PlanetTutorialStepActions & grouped custom batches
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

  // Phase 0: Optional Conditional Foundation Paving + 400% Solar & Acid Neutralisation Steam Power
  const seenFoundation = new Set<string>();
  const uniqueFoundationTiles: GridCoord[] = [];
  for (let i = 0; i < foundationTiles.length; i++) {
    const ft = foundationTiles[i];
    const fk = tileKey(ft.gx, ft.gz);
    if (!seenFoundation.has(fk) && !protectedLavaTiles.has(fk)) {
      seenFoundation.add(fk);
      uniqueFoundationTiles.push(ft);
    }
  }
  for (let i = 0; i < uniqueFoundationTiles.length; i++) {
    const ft = uniqueFoundationTiles[i];
    actions.push({
      kind: 'place_overlay',
      phaseIndex: 0,
      label: `Pave Foundation (${i + 1}/${uniqueFoundationTiles.length})`,
      thought: 'Lay minimal Foundation over lava edge tiles so pads and logistics stay ore-free and connected.',
      gx: ft.gx,
      gz: ft.gz,
      overlayTileId: 'foundation',
    });
  }
  pushMachineAction(
    0,
    'Place Solar Substation',
    'Connect our 400% Solar bootstrap array to the volcanic power grid.',
    buildMachine('chest', 'substation', solarSubstation.gx, solarSubstation.gz, 0)
  );
  pushBatchAction(
    0,
    'solar_array',
    'Place 400% Solar Panel Bootstrap Array',
    'Lava World solar panels output 400% (240 kW each) to jump-start our Pumpjacks and Calcite drills.',
    solarBuilds
  );
  pushMachineAction(
    0,
    'Place Power Plant Substation',
    'Power the Acid neutralisation chemical plant and Steam turbines.',
    buildMachine('chest', 'substation', padASubstation.gx, padASubstation.gz, 0)
  );
  for (let i = 0; i < pumpjacks.length; i++) {
    const pj = pumpjacks[i];
    pushMachineAction(
      0,
      `Place Sulfuric Acid Pumpjack #${i + 1}`,
      'Tap volcanic Sulfuric acid geysers for steam power, Carbon, and Tungsten carbide.',
      buildMachine('drill', 'pumpjack', pj.gx, pj.gz, pj.dir)
    );
  }
  for (let i = 0; i < calciteDrills.length; i++) {
    const cd = calciteDrills[i];
    pushMachineAction(
      0,
      `Place Calcite Mining Drill #${i + 1}`,
      'Mine Calcite to neutralise Sulfuric acid into 500 C steam and flux molten lava.',
      buildMachine('drill', 'electric_mining_drill', cd.gx, cd.gz, cd.dir)
    );
  }
  pushMachineAction(
    0,
    'Place Acid Neutralisation Chemical Plant',
    'React 1 Calcite + 100 Sulfuric acid into 1,000 units of 500 C steam.',
    buildMachine('assembler', 'chemical_plant', acidPlantPos.gx, acidPlantPos.gz, 0, 'acid_neutralisation')
  );
  pushMachineAction(
    0,
    'Place Steam Buffer Storage Tank',
    'A 25,000-unit Storage tank guarantees >= 1,000 steam burst headroom so Acid neutralisation never stalls.',
    buildMachine('chest', 'storage_tank', steamTankPos.gx, steamTankPos.gz, 0)
  );
  for (let i = 0; i < steamTurbinePositions.length; i++) {
    const st = steamTurbinePositions[i];
    pushMachineAction(
      0,
      `Place Steam Turbine #${i + 1}`,
      'Convert 500 C volcanic steam into 5.82 MW of 24/7 power for our 2.5 MW Foundries.',
      buildMachine('generator', 'steam_turbine', st.gx, st.gz, 0)
    );
  }
  pushBatchAction(
    0,
    'steam_manifold',
    'Pipe 500 C Steam to Storage Tank & Turbines',
    'Isolate the 500 C steam header strictly from Sulfuric acid and Lava.',
    padASteamPipes
  );

  // Phase 1: Lava Pumping, Coal Mining & Tungsten Big Mining Drill
  pushMachineAction(
    1,
    'Place Lava Offshore Pump',
    'Pump 1500 C molten Lava straight from the volcanic shoreline.',
    buildMachine('drill', 'offshore_pump', lavaShore.pumpGx, lavaShore.pumpGz, lavaShore.pumpDir)
  );
  for (let i = 0; i < coalDrills.length; i++) {
    const cd = coalDrills[i];
    pushMachineAction(
      1,
      `Place Coal Mining Drill #${i + 1}`,
      'Mine Coal to synthesize Carbon for Tungsten carbide.',
      buildMachine('drill', 'electric_mining_drill', cd.gx, cd.gz, cd.dir)
    );
  }
  pushMachineAction(
    1,
    'Place 5x5 Big Mining Drill on Tungsten Ore',
    'Tungsten ore is too dense for standard drills — only a 5x5 Big mining drill can harvest it.',
    buildMachine(
      'drill',
      'big_mining_drill',
      tungstenDrills[0].gx,
      tungstenDrills[0].gz,
      tungstenDrills[0].dir
    )
  );
  pushMachineAction(
    1,
    'Place Metallurgy Substation',
    'Provide high-voltage coverage across the entire 17x18 Foundry and Science Core.',
    buildMachine('chest', 'substation', padBSubstation.gx, padBSubstation.gz, 0)
  );
  pushBatchAction(
    1,
    'power_relays',
    'Wire Big Electric Pole Transmission Lines',
    'Connect Solar, Steam Power, Foundries, Pumpjacks, and every remote mining outpost into one grid.',
    powerRelayBuilds
  );

  // Phase 2: Molten Iron & Molten Copper Foundries + Active Stone Clearing
  pushMachineAction(
    2,
    'Place Molten Iron Foundry',
    'Smelt 500 Lava + 1 Calcite into 250 Molten iron with +50% built-in Foundry productivity.',
    buildMachine('assembler', 'foundry', foundryIronPos.gx, foundryIronPos.gz, 0, 'molten_iron_from_lava')
  );
  pushMachineAction(
    2,
    'Place Molten Copper Foundry',
    'Smelt 500 Lava + 1 Calcite into 250 Molten copper with active Stone byproduct clearing.',
    buildMachine('assembler', 'foundry', foundryCopperPos.gx, foundryCopperPos.gz, 0, 'molten_copper_from_lava')
  );
  pushMachineAction(
    2,
    'Place Carbon Chemical Plant',
    'Combine Coal + Sulfuric acid into Carbon.',
    buildMachine('assembler', 'chemical_plant', carbonPlantPos.gx, carbonPlantPos.gz, 2, 'carbon')
  );
  pushMachineAction(
    2,
    'Place Tungsten Carbide Assembling Machine 2',
    'Tungsten carbide uses crafting-with-fluid in an Assembling machine fed by Sulfuric acid.',
    buildMachine(
      'assembler',
      'assembling_machine_2',
      carbideAssemblerPos.gx,
      carbideAssemblerPos.gz,
      0,
      'tungsten_carbide'
    )
  );

  // Phase 3: Tungsten Plate & Metallurgic Science Pack Foundries + Logistics
  pushMachineAction(
    3,
    'Place Tungsten Plate Foundry',
    'Cast Tungsten ore + Molten iron into dense Tungsten plates.',
    buildMachine('assembler', 'foundry', foundryTungstenPos.gx, foundryTungstenPos.gz, 0, 'tungsten_plate')
  );
  pushMachineAction(
    3,
    'Place Metallurgic Science Pack Foundry',
    'Combine Tungsten carbide, Tungsten plates, and Molten copper under 4000 hPa pressure.',
    buildMachine(
      'assembler',
      'foundry',
      metallurgicFoundryPos.gx,
      metallurgicFoundryPos.gz,
      0,
      'metallurgic_science_pack'
    )
  );
  pushBatchAction(
    3,
    'pad_b_pipes',
    'Install Segregated Foundry Fluid Manifolds',
    'Keep Lava, Sulfuric acid, Molten iron, and Molten copper on strictly disjoint pipe networks.',
    padBInternalPipes
  );
  pushBatchAction(
    3,
    'acid_pipeline',
    'Route Sulfuric Acid Pipeline',
    'Deliver volcanic Sulfuric acid to Acid neutralisation, Carbon, and Tungsten carbide.',
    acidPipeBuilds
  );
  pushBatchAction(
    3,
    'lava_pipeline',
    'Route 1500 C Lava Pipeline',
    'Pipe molten Lava straight from the shoreline Offshore pump into both Lava Foundries.',
    lavaPipeRoute.builds
  );
  pushBatchAction(
    3,
    'pad_b_logistics',
    'Wire Foundry Inserters & Stone Byproduct Disposal',
    'Extract Stone byproducts at > 5.625/s into buffer chests paired with Stone Overflow Recyclers so Foundries never stall.',
    padBInternalLogistics
  );

  // Sustainable Stone Overflow Recyclers beside Foundry #1 & #2 stone chests (recycles stone -> 25% stone
  // in a closed 3-belt self-voiding loop, voiding 75% per pass so Metallurgic Science runs indefinitely).
  const stoneVoidBuilds: PlannedMachineBuild[] = [];
  const tryAddStoneVoidRecycler = (
    insGx: number,
    insGz: number,
    insDir: CapytorioDirection,
    recGx: number,
    recGz: number,
    poleGx: number,
    poleGz: number
  ): void => {
    // Recycler (2x4, dir=0 North) ejects onto (recGx, recGz-1) -> belt North -> (recGx, recGz-2) East
    // -> (recGx+1, recGz-2) South -> return fast_inserter at (recGx+1, recGz-1) dir=2 back into (recGx+1, recGz)
    const beltOutGx = recGx;
    const beltOutGz = recGz - 1;
    const beltTurn1Gx = recGx;
    const beltTurn1Gz = recGz - 2;
    const beltTurn2Gx = recGx + 1;
    const beltTurn2Gz = recGz - 2;
    const retGx = recGx + 1;
    const retGz = recGz - 1;
    const needed: Array<{ gx: number; gz: number; w: number; h: number }> = [
      { gx: insGx, gz: insGz, w: 1, h: 1 },
      { gx: recGx, gz: recGz, w: 2, h: 4 },
      { gx: beltOutGx, gz: beltOutGz, w: 1, h: 1 },
      { gx: beltTurn1Gx, gz: beltTurn1Gz, w: 1, h: 1 },
      { gx: beltTurn2Gx, gz: beltTurn2Gz, w: 1, h: 1 },
      { gx: retGx, gz: retGz, w: 1, h: 1 },
      { gx: poleGx, gz: poleGz, w: 1, h: 1 },
    ];
    for (let i = 0; i < needed.length; i++) {
      const n = needed[i];
      if (!isDryCliffFreeAvailable(engine, reserved, n.gx, n.gz, n.w, n.h, true)) return;
      for (let dx = 0; dx < n.w; dx++) {
        for (let dz = 0; dz < n.h; dz++) {
          if (oreBlocked.has(tileKey(n.gx + dx, n.gz + dz))) return;
        }
      }
    }
    for (let i = 0; i < needed.length; i++) {
      reserveRect(reserved, needed[i].gx, needed[i].gz, needed[i].w, needed[i].h);
    }
    stoneVoidBuilds.push(
      buildMachine('furnace', 'recycler', recGx, recGz, 0),
      buildMachine('belt', 'fast_transport_belt', beltOutGx, beltOutGz, 0),
      buildMachine('belt', 'fast_transport_belt', beltTurn1Gx, beltTurn1Gz, 1),
      buildMachine('belt', 'fast_transport_belt', beltTurn2Gx, beltTurn2Gz, 2),
      buildMachine('inserter', 'fast_inserter', insGx, insGz, insDir),
      buildMachine('inserter', 'fast_inserter', retGx, retGz, 2),
      buildMachine('pole', 'medium_electric_pole', poleGx, poleGz, 0)
    );
  };
  // Both poles sit 8.63 tiles (<= 9.0 max wire reach) from padBSubstation at (bx+7, bz+9)
  tryAddStoneVoidRecycler(bx - 1, bz + 12, 3, bx - 3, bz + 12, bx - 1, bz + 11);
  tryAddStoneVoidRecycler(bx + 17, bz + 12, 1, bx + 18, bz + 12, bx + 16, bz + 11);
  if (stoneVoidBuilds.length > 0) {
    pushBatchAction(
      3,
      'pad_b_stone_voiding',
      'Install Stone Overflow Voiding Recyclers',
      'Recycle surplus Stone byproducts in a self-voiding loop so molten Lava Foundries run indefinitely without chest deadlocks.',
      stoneVoidBuilds
    );
  }
  pushBatchAction(
    3,
    'calcite_belt',
    'Route Calcite Supply Belt',
    'Feed Calcite first to Acid neutralisation power, then onward into both Lava Foundries.',
    calciteBeltBuilds
  );
  pushBatchAction(
    3,
    'coal_belt',
    'Route Coal Supply Belt',
    'Deliver Coal from the volcanic ridge to the Carbon chemical plant.',
    coalBeltBuilds
  );
  pushBatchAction(
    3,
    'tungsten_belt',
    'Route Tungsten Ore Belt',
    'Bring dense Tungsten ore from the 5x5 Big mining drill into Tungsten carbide and Tungsten plates.',
    tungstenRoute
  );

  // Compact Export Rocket Silo near Metallurgic Science chest so Lava World packs ship to Capys World Labs
  const hasExistingSilo = engine
    .getMachineListReadonly()
    .some((m) => m.variantItemId === 'rocket_silo');
  if (!hasExistingSilo) {
    const exportSiloBuilds: PlannedMachineBuild[] = [];
    const isClearOreFreeDry = (gx: number, gz: number, w: number, h: number): boolean => {
      if (!isDryCliffFreeAvailable(engine, reserved, gx, gz, w, h, true)) return false;
      for (let dx = 0; dx < w; dx++) {
        for (let dz = 0; dz < h; dz++) {
          if (oreBlocked.has(tileKey(gx + dx, gz + dz))) return false;
        }
      }
      return true;
    };

    // Preferred direct-fed site: silo at (bx+18, bz+4) [9x9: x=bx+18..26, z=bz+4..12] fed by
    // fast_inserter at (bx+17, bz+8, dir=1) from scienceChest (bx+16, bz+8), powered by disjoint
    // substation at (bx+18, bz+2) [2x2: x=bx+18..19, z=bz+2..3] (dist 13.04 <= 18 from padBSubstation (bx+7, bz+9))
    const directSiloGx = bx + 18;
    const directSiloGz = bz + 4;
    const directInsGx = bx + 17;
    const directInsGz = bz + 8;
    const directSubGx = bx + 18;
    const directSubGz = bz + 2;
    if (
      isClearOreFreeDry(directSiloGx, directSiloGz, 9, 9) &&
      isClearOreFreeDry(directInsGx, directInsGz, 1, 1) &&
      isClearOreFreeDry(directSubGx, directSubGz, 2, 2)
    ) {
      reserveRect(reserved, directSiloGx, directSiloGz, 9, 9);
      reserveRect(reserved, directInsGx, directInsGz, 1, 1);
      reserveRect(reserved, directSubGx, directSubGz, 2, 2);
      exportSiloBuilds.push(
        buildMachine('assembler', 'rocket_silo', directSiloGx, directSiloGz, 0, 'rocket_part'),
        buildMachine('inserter', 'fast_inserter', directInsGx, directInsGz, 1),
        buildMachine('chest', 'substation', directSubGx, directSubGz, 0)
      );
    } else {
      // Fallback: find nearest clear dry cliff-free, ore-free 9x9 spot near Pad B + substation within 17.5 tiles of gridNodes
      let placedFallback = false;
      for (let rad = 10; rad <= 28 && !placedFallback; rad += 3) {
        for (let dz = -rad; dz <= rad && !placedFallback; dz += 3) {
          for (let dx = -rad; dx <= rad && !placedFallback; dx += 3) {
            const sx = scienceChestPos.gx + dx;
            const sz = scienceChestPos.gz + dz;
            if (!isClearOreFreeDry(sx, sz, 9, 9)) continue;
            // Find adjacent substation spot within 17.5 tiles of any existing grid node
            const subCandidates: GridCoord[] = [
              { gx: sx - 2, gz: sz + 3 },
              { gx: sx + 9, gz: sz + 3 },
              { gx: sx + 3, gz: sz - 2 },
              { gx: sx + 3, gz: sz + 9 },
            ];
            for (const sc of subCandidates) {
              if (!isClearOreFreeDry(sc.gx, sc.gz, 2, 2)) continue;
              const subCx = sc.gx + 0.5;
              const subCz = sc.gz + 0.5;
              const reachesGrid = gridNodes.some(
                (n) => Math.hypot(n.cx - subCx, n.cz - subCz) <= Math.min(n.maxWire, 18) - 0.5
              );
              if (!reachesGrid) continue;
              reserveRect(reserved, sx, sz, 9, 9);
              reserveRect(reserved, sc.gx, sc.gz, 2, 2);
              exportSiloBuilds.push(
                buildMachine('assembler', 'rocket_silo', sx, sz, 0, 'rocket_part'),
                buildMachine('chest', 'substation', sc.gx, sc.gz, 0)
              );
              placedFallback = true;
              break;
            }
          }
        }
      }
    }

    if (exportSiloBuilds.length > 0) {
      pushBatchAction(
        3,
        'export_rocket_silo',
        'Stage Export Rocket Silo for Metallurgic Science',
        'Place an efficiency-tuned export Rocket Silo next to Metallurgic Science so your Interplanetary Transport Ship can haul packs straight to Capys World Labs.',
        exportSiloBuilds
      );
    }
  }

  return {
    ok: true,
    adopted: false,
    actions,
    batches,
    scienceChestPos,
    acidPlantPos,
    metallurgicFoundryPos,
    steamTurbinePositions,
    foundryPositions,
  };
}
