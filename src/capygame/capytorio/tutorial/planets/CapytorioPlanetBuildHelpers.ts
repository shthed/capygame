// Shared Pure Planet Build, Routing, Ore-Flood & Pole-Coverage Helpers (`T-4`)
// Routed into `feature-capytorio-tutorial-core` (pure DAG leaf: ZERO runtime imports from
// `planets/<planet>/`, `space/`, `rail/`, or `three`).

import {
  type CapytorioDirection,
  type CapytorioItemId,
  type CapytorioMachineType,
  type CapytorioRecipeId,
} from '../../core/CapytorioData';
import { CAPYTORIO_DIR_DX, CAPYTORIO_DIR_DZ } from '../../core/CapytorioLogisticsMath';
import {
  sampleCapytorioBaseResource,
  sampleCapytorioCliffAt,
} from '../../mapgen/CapytorioTerrainGen';
import type { CapytorioFactoryEngine } from '../../sim/CapytorioFactoryEngine';
import {
  canPlaceDryRect,
  tileKey,
  type GridCoord,
  type PlannedMachineBuild,
  type PlannedTunnelPair,
  type TutorialLandfillOptions,
} from '../CapytorioTutorialSpatialCore';
import {
  reserveBeltTunnelSpans,
  reservePipeTunnelSpans,
  routeBeltWithTunnels,
  routePipeWithUndergrounds,
} from '../CapytorioTutorialRouters';
import { isCapytorioPlanetaryFluidVent } from '../CapytorioTutorialZonePlanner';
import { countSolidOreTilesInPlanetaryRect } from './CapytorioPlanetTutorialBase';

export interface PlanetInserterConfigSpec {
  gx: number;
  gz: number;
  filterMode?: 'none' | 'whitelist' | 'blacklist';
  filters?: CapytorioItemId[];
  spoilPriority?: 'none' | 'spoiled_first' | 'freshest_first';
}

export interface PlanetCircuitLinkSpec {
  sourceGx: number;
  sourceGz: number;
  targetGx: number;
  targetGz: number;
  signal: CapytorioItemId;
  comparator: '>' | '<' | '=' | '>=' | '<=' | '!=';
  constant: number;
}

export interface PlanetInitialStockSpec {
  gx: number;
  gz: number;
  buffer: 'input' | 'output';
  items: Partial<Record<CapytorioItemId, number>>;
}

export interface PlanetPoleNode {
  gx: number;
  gz: number;
  cx: number;
  cz: number;
  toolId: 'substation' | 'big_electric_pole' | 'medium_electric_pole';
  maxWire: number;
}

/**
 * Unified builder for a `PlannedMachineBuild` entry across all Space Age planet planners.
 * Maps `'pipe'` and `'pole'` convenience aliases cleanly to `'chest'` archetype.
 */
export function buildPlanetMachine(
  machineType: CapytorioMachineType | 'pipe' | 'pole',
  toolId: CapytorioItemId,
  gx: number,
  gz: number,
  dir: CapytorioDirection = 0,
  recipeId?: CapytorioRecipeId,
  chestSlotLimit?: number
): PlannedMachineBuild {
  const resolvedType: CapytorioMachineType =
    machineType === 'pipe' || machineType === 'pole' ? 'chest' : machineType;
  return {
    kind: 'place_machine',
    label: `Place ${toolId.replace(/_/g, ' ')}`,
    machineType: resolvedType,
    toolId,
    gx,
    gz,
    dir,
    recipeId,
    ...(chestSlotLimit !== undefined ? { chestSlotLimit } : {}),
  };
}

/** Returns true when `(gx, gz)` contains a non-empty solid ore resource (ignoring fluid vents). */
export function hasSolidOreAt(gx: number, gz: number): boolean {
  const sample = sampleCapytorioBaseResource(gx, gz);
  return Boolean(sample && sample.initialAmount > 0 && !isCapytorioPlanetaryFluidVent(sample.resource));
}

/**
 * Checks whether a `(w x h)` rectangle at `(gx, gz)` is dry, cliff-free, available against `reserved`,
 * optionally inside `islandTiles`, and optionally free of solid ore tiles.
 */
export function isDryCliffFreeAvailable(
  engine: CapytorioFactoryEngine,
  reserved: ReadonlySet<string>,
  gx: number,
  gz: number,
  w: number,
  h: number,
  avoidSolidOres: boolean,
  islandTiles?: ReadonlySet<string>
): boolean {
  if (!canPlaceDryRect(engine, gx, gz, w, h, reserved, false)) return false;
  for (let dx = 0; dx < w; dx++) {
    for (let dz = 0; dz < h; dz++) {
      const tx = gx + dx;
      const tz = gz + dz;
      if (islandTiles && !islandTiles.has(tileKey(tx, tz))) return false;
      if (sampleCapytorioCliffAt(tx, tz) > 0) return false;
    }
  }
  if (avoidSolidOres && countSolidOreTilesInPlanetaryRect(gx, gz, w, h) > 0) return false;
  return true;
}

/** Computes the front drop tile for a square `size x size` mining drill facing `dir`. */
export function getDrillDropTile(
  gx: number,
  gz: number,
  size: number,
  dir: CapytorioDirection
): GridCoord {
  const half = size >> 1;
  if (dir === 0) return { gx: gx + half, gz: gz - 1 };
  if (dir === 1) return { gx: gx + size, gz: gz + half };
  if (dir === 2) return { gx: gx + half, gz: gz + size };
  return { gx: gx - 1, gz: gz + half };
}

/**
 * Flood-fills contiguous solid ore tiles starting from `(startGx, startGz)` into `blocked`
 * so subsequent belt/pipe routing attempts cleanly route around the ore patch.
 */
export function floodSolidOreIntoBlocked(
  blocked: Set<string>,
  startGx: number,
  startGz: number,
  maxVisited: number = 256
): void {
  const queue: GridCoord[] = [{ gx: startGx, gz: startGz }];
  const visited = new Set<string>([tileKey(startGx, startGz)]);
  let head = 0;
  while (head < queue.length && visited.size < maxVisited) {
    const cur = queue[head++];
    blocked.add(tileKey(cur.gx, cur.gz));
    for (let d = 0; d < 4; d++) {
      const nx = cur.gx + CAPYTORIO_DIR_DX[d];
      const nz = cur.gz + CAPYTORIO_DIR_DZ[d];
      const nk = tileKey(nx, nz);
      if (visited.has(nk)) continue;
      if (hasSolidOreAt(nx, nz)) {
        visited.add(nk);
        queue.push({ gx: nx, gz: nz });
      }
    }
  }
}

function stepDirBetween(a: GridCoord, b: GridCoord): CapytorioDirection | null {
  const dx = b.gx - a.gx;
  const dz = b.gz - a.gz;
  if (dx === 1 && dz === 0) return 1;
  if (dx === -1 && dz === 0) return 3;
  if (dx === 0 && dz === 1) return 2;
  if (dx === 0 && dz === -1) return 0;
  return null;
}

/**
 * Converts a routed belt path + underground tunnels into `PlannedMachineBuild[]`, optionally
 * compressing long straight interior runs into underground belt pairs for cleaner highways.
 */
export function convertBeltRouteToBuilds(
  path: readonly GridCoord[],
  tunnels: readonly PlannedTunnelPair[],
  beltTool: CapytorioItemId = 'express_transport_belt',
  tunnelTool: CapytorioItemId = 'express_underground_belt',
  finalDirOverride?: CapytorioDirection,
  compressRuns: boolean = true,
  minCompressPathLength: number = 30
): PlannedMachineBuild[] {
  const tunnelEntryByKey = new Map<string, PlannedTunnelPair>();
  const tunnelExitByKey = new Map<string, PlannedTunnelPair>();
  for (let i = 0; i < tunnels.length; i++) {
    const t = tunnels[i];
    tunnelEntryByKey.set(tileKey(t.entry.gx, t.entry.gz), t);
    tunnelExitByKey.set(tileKey(t.exit.gx, t.exit.gz), t);
  }
  const isTunnelAt = (idx: number): boolean => {
    const k = tileKey(path[idx].gx, path[idx].gz);
    return tunnelEntryByKey.has(k) || tunnelExitByKey.has(k);
  };

  const builds: PlannedMachineBuild[] = [];
  for (let i = 0; i < path.length; i++) {
    const pt = path[i];
    const k = tileKey(pt.gx, pt.gz);
    const tPair = tunnelEntryByKey.get(k) ?? tunnelExitByKey.get(k);
    if (tPair) {
      builds.push(buildPlanetMachine('tunnel', tunnelTool, pt.gx, pt.gz, tPair.dir));
      continue;
    }
    if (
      compressRuns &&
      path.length >= minCompressPathLength &&
      i >= 2 &&
      i + 4 <= path.length - 2 &&
      !isTunnelAt(i - 1)
    ) {
      const inDir = stepDirBetween(path[i - 1], pt);
      const outDir = stepDirBetween(pt, path[i + 1]);
      if (inDir !== null && inDir === outDir) {
        let end = i;
        while (
          end + 1 <= path.length - 3 &&
          end - i < 9 &&
          !isTunnelAt(end + 1) &&
          stepDirBetween(path[end], path[end + 1]) === inDir
        ) {
          end++;
        }
        if (end - i >= 4 && !isTunnelAt(end + 1) && stepDirBetween(path[end], path[end + 1]) === inDir) {
          builds.push(buildPlanetMachine('tunnel', tunnelTool, pt.gx, pt.gz, inDir));
          builds.push(buildPlanetMachine('tunnel', tunnelTool, path[end].gx, path[end].gz, inDir));
          i = end;
          continue;
        }
      }
    }
    let dir: CapytorioDirection = finalDirOverride ?? 0;
    if (i < path.length - 1) {
      const next = path[i + 1];
      const dx = next.gx - pt.gx;
      const dz = next.gz - pt.gz;
      if (dx > 0) dir = 1;
      else if (dx < 0) dir = 3;
      else if (dz > 0) dir = 2;
      else dir = 0;
    } else if (finalDirOverride === undefined && i > 0) {
      const prev = path[i - 1];
      const dx = pt.gx - prev.gx;
      const dz = pt.gz - prev.gz;
      if (dx > 0) dir = 1;
      else if (dx < 0) dir = 3;
      else if (dz > 0) dir = 2;
      else dir = 0;
    }
    builds.push(buildPlanetMachine('belt', beltTool, pt.gx, pt.gz, dir));
  }
  return builds;
}

/**
 * Converts a routed pipe path + underground spans into `PlannedMachineBuild[]`, compressing
 * long straight interior runs into `pipe_to_ground` pairs.
 */
export function convertPipeRouteToBuilds(
  path: readonly GridCoord[],
  tunnels: readonly PlannedTunnelPair[]
): PlannedMachineBuild[] {
  const tunnelEntryByKey = new Map<string, PlannedTunnelPair>();
  const tunnelExitByKey = new Map<string, PlannedTunnelPair>();
  for (let i = 0; i < tunnels.length; i++) {
    const t = tunnels[i];
    tunnelEntryByKey.set(tileKey(t.entry.gx, t.entry.gz), t);
    tunnelExitByKey.set(tileKey(t.exit.gx, t.exit.gz), t);
  }
  const isTunnelAt = (idx: number): boolean => {
    const k = tileKey(path[idx].gx, path[idx].gz);
    return tunnelEntryByKey.has(k) || tunnelExitByKey.has(k);
  };
  const builds: PlannedMachineBuild[] = [];
  for (let i = 0; i < path.length; i++) {
    const pt = path[i];
    const k = tileKey(pt.gx, pt.gz);
    const tEntry = tunnelEntryByKey.get(k);
    const tExit = tunnelExitByKey.get(k);
    if (tEntry || tExit) {
      const pair = tEntry ?? tExit!;
      const dir = (tEntry ? pair.dir : ((pair.dir + 2) & 3)) as CapytorioDirection;
      builds.push(buildPlanetMachine('chest', 'pipe_to_ground', pt.gx, pt.gz, dir));
      continue;
    }
    if (i >= 2 && i + 4 <= path.length - 2) {
      const inDir = stepDirBetween(path[i - 1], pt);
      const outDir = stepDirBetween(pt, path[i + 1]);
      if (inDir !== null && inDir === outDir) {
        let end = i;
        while (
          end + 1 <= path.length - 3 &&
          end - i < 10 &&
          !isTunnelAt(end + 1) &&
          stepDirBetween(path[end], path[end + 1]) === inDir
        ) {
          end++;
        }
        if (end - i >= 4 && !isTunnelAt(end + 1) && stepDirBetween(path[end], path[end + 1]) === inDir) {
          builds.push(buildPlanetMachine('chest', 'pipe_to_ground', pt.gx, pt.gz, inDir));
          builds.push(
            buildPlanetMachine(
              'chest',
              'pipe_to_ground',
              path[end].gx,
              path[end].gz,
              ((inDir + 2) & 3) as CapytorioDirection
            )
          );
          i = end;
          continue;
        }
      }
    }
    builds.push(buildPlanetMachine('chest', 'pipe', pt.gx, pt.gz, 0));
  }
  return builds;
}

/** Finds a dry, cliff-free, ore-free midpoint tile near the geometric midpoint of `start -> goal`. */
export function findClearMidpointTile(
  engine: CapytorioFactoryEngine,
  blocked: ReadonlySet<string>,
  start: GridCoord,
  goal: GridCoord,
  maxRadius: number = 14
): GridCoord | null {
  const mx = Math.round((start.gx + goal.gx) / 2);
  const mz = Math.round((start.gz + goal.gz) / 2);
  for (let r = 0; r <= maxRadius; r++) {
    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        if (r > 0 && Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
        const gx = mx + dx;
        const gz = mz + dz;
        if (blocked.has(tileKey(gx, gz))) continue;
        if (!isDryCliffFreeAvailable(engine, blocked, gx, gz, 1, 1, true)) continue;
        return { gx, gz };
      }
    }
  }
  return null;
}

export interface RoutePlanetBeltOptions {
  finalDirOverride?: CapytorioDirection;
  allowTiles?: readonly GridCoord[];
  allowOre?: boolean;
  allowMidpointSplit?: boolean;
  minCompressPathLength?: number;
  floodCap?: number;
  beltTool?: CapytorioItemId;
  tunnelTool?: CapytorioItemId;
  landfillOptions?: TutorialLandfillOptions;
  outLandfillTiles?: GridCoord[];
}

/**
 * Unified ore-aware belt router with optional >95-tile midpoint splitting, strict zero-ore
 * enforcement, and optional conditional landfill/foundation bridging for planetary planners.
 */
export function routePlanetBelt(
  engine: CapytorioFactoryEngine,
  start: GridCoord,
  goal: GridCoord,
  reserved: Set<string>,
  oreBlocked: Set<string>,
  options: RoutePlanetBeltOptions = {}
): PlannedMachineBuild[] | null {
  const {
    finalDirOverride,
    allowTiles,
    allowOre = false,
    allowMidpointSplit = false,
    minCompressPathLength = 30,
    beltTool = 'express_transport_belt',
    tunnelTool = 'express_underground_belt',
    landfillOptions,
    outLandfillTiles,
  } = options;

  const blocked = new Set<string>(reserved);
  if (!allowOre) {
    for (const k of oreBlocked) blocked.add(k);
  }
  blocked.delete(tileKey(start.gx, start.gz));
  blocked.delete(tileKey(goal.gx, goal.gz));
  if (allowTiles) {
    for (const pt of allowTiles) blocked.delete(tileKey(pt.gx, pt.gz));
  }

  const dist = Math.abs(start.gx - goal.gx) + Math.abs(start.gz - goal.gz);
  if (allowMidpointSplit && dist > 95) {
    const mid = findClearMidpointTile(engine, blocked, start, goal);
    if (mid) {
      const tempReserved = new Set<string>(reserved);
      const tempLandfill: GridCoord[] = [];
      const leg1 = routePlanetBelt(engine, start, mid, tempReserved, oreBlocked, {
        ...options,
        finalDirOverride: undefined,
        allowTiles: undefined,
        allowMidpointSplit: false,
        outLandfillTiles: outLandfillTiles ? tempLandfill : undefined,
      });
      if (leg1 && leg1.length > 0 && leg1[leg1.length - 1].machineType !== 'tunnel') {
        tempReserved.delete(tileKey(mid.gx, mid.gz));
        const leg2 = routePlanetBelt(engine, mid, goal, tempReserved, oreBlocked, {
          ...options,
          allowMidpointSplit: false,
          outLandfillTiles: outLandfillTiles ? tempLandfill : undefined,
        });
        if (leg2 && leg2.length > 0 && leg2[0].machineType !== 'tunnel') {
          const lastLeg1 = leg1[leg1.length - 1];
          const trimmedLeg1 =
            lastLeg1.gx === mid.gx && lastLeg1.gz === mid.gz ? leg1.slice(0, -1) : leg1;
          const seen = new Set<string>();
          let overlap = false;
          for (let i = 0; i < trimmedLeg1.length; i++) {
            seen.add(tileKey(trimmedLeg1[i].gx, trimmedLeg1[i].gz));
          }
          for (let i = 0; i < leg2.length; i++) {
            if (seen.has(tileKey(leg2[i].gx, leg2[i].gz))) {
              overlap = true;
              break;
            }
          }
          if (!overlap) {
            for (const k of tempReserved) reserved.add(k);
            reserved.add(tileKey(mid.gx, mid.gz));
            if (outLandfillTiles && tempLandfill.length > 0) {
              for (let i = 0; i < tempLandfill.length; i++) outLandfillTiles.push(tempLandfill[i]);
            }
            return [...trimmedLeg1, ...leg2];
          }
        }
      }
    }
  }

  let allowedOre: Set<string> | undefined;
  if (allowOre) {
    allowedOre = new Set<string>(oreBlocked);
    if (hasSolidOreAt(start.gx, start.gz)) {
      floodSolidOreIntoBlocked(allowedOre, start.gx, start.gz, 400);
    }
    if (hasSolidOreAt(goal.gx, goal.gz)) {
      floodSolidOreIntoBlocked(allowedOre, goal.gx, goal.gz, 400);
    }
  }
  const res = routeBeltWithTunnels(
    engine,
    start,
    goal,
    blocked,
    true,
    160000,
    8,
    undefined,
    14,
    allowedOre,
    landfillOptions,
    finalDirOverride
  );
  if (!res) return null;

  if (allowTiles) {
    for (const pt of allowTiles) reserved.delete(tileKey(pt.gx, pt.gz));
  }
  for (let i = 0; i < res.path.length; i++) {
    reserved.add(tileKey(res.path[i].gx, res.path[i].gz));
  }
  reserveBeltTunnelSpans(reserved, res.tunnels);
  if (outLandfillTiles && res.landfillTiles && res.landfillTiles.length > 0) {
    for (let i = 0; i < res.landfillTiles.length; i++) {
      outLandfillTiles.push(res.landfillTiles[i]);
    }
  }
  return convertBeltRouteToBuilds(
    res.path,
    res.tunnels,
    beltTool,
    tunnelTool,
    finalDirOverride,
    true,
    minCompressPathLength
  );
}

export interface RoutePlanetPipeOptions {
  allowTiles?: readonly GridCoord[];
  maxNodes?: number;
  floodCap?: number;
  landfillOptions?: TutorialLandfillOptions;
}

/**
 * Unified ore-aware, fluid-isolated pipe router enforcing 1-tile orthogonal separation from
 * `otherFluidPipeTiles` so pipes carrying different fluids never merge.
 */
export function routePlanetPipe(
  engine: CapytorioFactoryEngine,
  start: GridCoord,
  goal: GridCoord,
  reserved: Set<string>,
  oreBlocked: Set<string>,
  otherFluidPipeTiles: ReadonlySet<string>,
  options: RoutePlanetPipeOptions = {}
): { builds: PlannedMachineBuild[]; pipeTiles: GridCoord[]; landfillTiles?: GridCoord[] } | null {
  const { allowTiles, maxNodes = 90000, landfillOptions } = options;

  const blocked = new Set<string>(reserved);
  for (const k of oreBlocked) blocked.add(k);
  for (const fk of otherFluidPipeTiles) {
    const [fxStr, fzStr] = fk.split(',');
    const fx = Number(fxStr);
    const fz = Number(fzStr);
    blocked.add(fk);
    blocked.add(tileKey(fx + 1, fz));
    blocked.add(tileKey(fx - 1, fz));
    blocked.add(tileKey(fx, fz + 1));
    blocked.add(tileKey(fx, fz - 1));
  }
  blocked.delete(tileKey(start.gx, start.gz));
  blocked.delete(tileKey(goal.gx, goal.gz));
  if (allowTiles) {
    for (const pt of allowTiles) blocked.delete(tileKey(pt.gx, pt.gz));
  }

  const res = routePipeWithUndergrounds(
    engine,
    start,
    goal,
    blocked,
    maxNodes,
    10,
    undefined,
    0,
    true,
    undefined,
    undefined,
    landfillOptions
  );
  if (!res) return null;

  for (let i = 0; i < res.path.length; i++) {
    reserved.add(tileKey(res.path[i].gx, res.path[i].gz));
  }
  reservePipeTunnelSpans(reserved, res.tunnels);
  return {
    builds: convertPipeRouteToBuilds(res.path, res.tunnels),
    pipeTiles: res.path,
    ...(res.landfillTiles && res.landfillTiles.length > 0 ? { landfillTiles: res.landfillTiles } : {}),
  };
}

/** Creates a `PlanetPoleNode` with exact center offset and maximum copper wire span. */
export function makePoleNode(
  gx: number,
  gz: number,
  toolId: 'substation' | 'big_electric_pole' | 'medium_electric_pole'
): PlanetPoleNode {
  const is2x2 = toolId === 'substation' || toolId === 'big_electric_pole';
  const maxWire = toolId === 'big_electric_pole' ? 32 : toolId === 'substation' ? 18 : 9;
  return {
    gx,
    gz,
    cx: gx + (is2x2 ? 0.5 : 0),
    cz: gz + (is2x2 ? 0.5 : 0),
    toolId,
    maxWire,
  };
}

/** Returns true when `rect` overlaps the supply area of electric pole `n`. */
export function isRectCoveredByPole(
  n: PlanetPoleNode,
  rect: { gx: number; gz: number; w: number; h: number }
): boolean {
  const reach = n.toolId === 'substation' ? 9 : n.toolId === 'medium_electric_pole' ? 3.5 : 2;
  const is2x2 = n.toolId !== 'medium_electric_pole';
  const minX = is2x2 ? n.gx - (reach - 1) : n.gx - Math.floor(reach);
  const maxX = is2x2 ? n.gx + reach : n.gx + Math.floor(reach);
  const minZ = is2x2 ? n.gz - (reach - 1) : n.gz - Math.floor(reach);
  const maxZ = is2x2 ? n.gz + reach : n.gz + Math.floor(reach);
  return (
    rect.gx + rect.w - 1 >= minX &&
    rect.gx <= maxX &&
    rect.gz + rect.h - 1 >= minZ &&
    rect.gz <= maxZ
  );
}
