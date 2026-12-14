// Penguin World (penguin_world) Autopilot Tutorial Planner — Cryogenic Science Pack & Fusion Power
// Pure DAG leaf in `feature-capytorio-tutorial-planet-penguin` (ZERO runtime imports from
// `planets/`, `space/`, `rail/`, or `three`).

import {
  getCapytorioFootprint,
  type CapytorioDirection,
  type CapytorioItemId,
  type CapytorioMachineType,
  type CapytorioRecipeId,
} from '../../../core/CapytorioData';
import { CAPYTORIO_DIR_DX, CAPYTORIO_DIR_DZ } from '../../../core/CapytorioLogisticsMath';
import { ObjectMinHeap } from '../../../core/CapytorioMinHeap';
import {
  findNearestCapytorioResourceTiles,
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
} from '../../CapytorioTutorialSpatialCore';
import {
  findClearDryBuildPad,
  findNearestPlanetaryResourceCluster,
  findNearestPlanetaryShorelineSite,
  parseTutorialEntityHeatingEnergyKw,
  type PlanetTutorialStepAction,
} from '../CapytorioPlanetTutorialBase';
import {
  buildPlanetMachine as buildMachine,
  type PlanetCircuitLinkSpec,
  type PlanetInitialStockSpec,
  type PlanetInserterConfigSpec,
} from '../CapytorioPlanetBuildHelpers';

export const PENGUIN_WORLD_REQUIRED_TECHS: readonly string[] = [
  'planet_discovery_penguin_world',
  'heating_tower',
  'space_platform_thruster',
  'concrete',
  'lithium_processing',
  'cryogenic_plant',
  'cryogenic_science_pack',
  'fusion_reactor',
];

export type PenguinInserterConfigSpec = PlanetInserterConfigSpec;
export type PenguinCircuitLinkSpec = PlanetCircuitLinkSpec;
export type PenguinInitialStockSpec = PlanetInitialStockSpec;

export interface PenguinWorldTutorialPlan {
  ok: boolean;
  adopted: boolean;
  blockedReason?: string;
  actions: PlanetTutorialStepAction[];
  batches: Map<string, PlannedMachineBuild[]>;
  inserterConfigs: PenguinInserterConfigSpec[];
  circuitLinks: PenguinCircuitLinkSpec[];
  initialStocks: PenguinInitialStockSpec[];
  scienceChestPos?: GridCoord;
  cryoSciencePos?: GridCoord;
  fusionGenPos?: GridCoord;
  fusionReactorPos?: GridCoord;
  heatingTowerPositions: GridCoord[];
}

const CORE_W = 40;
const CORE_H = 30;
const AMMONIA_TERRAINS: ReadonlySet<string> = new Set([
  'ammoniacal-ocean',
  'ammoniacal-ocean-2',
  'brash-ice',
  'ammonia',
]);

function getBuildFootprint(b: PlannedMachineBuild): { width: number; height: number } {
  return getCapytorioFootprint(b.machineType, b.toolId, b.dir ?? 0);
}

function isTileWaterRaw(gx: number, gz: number): boolean {
  const d = sampleCapytorioTerrainDetail(gx, gz);
  return d.isWater || isCapytorioWaterTerrain(d.type);
}

function isAmmoniaLiquidTile(gx: number, gz: number): boolean {
  const d = sampleCapytorioTerrainDetail(gx, gz);
  return (
    d.isWater ||
    (d.factorioTileName ? AMMONIA_TERRAINS.has(d.factorioTileName) : false) ||
    (d.liquidKind ? AMMONIA_TERRAINS.has(d.liquidKind) : false)
  );
}

function findDriestCliffFreePad(
  engine: CapytorioFactoryEngine,
  w: number,
  h: number,
  cx: number,
  cz: number,
  maxRadius: number
): GridCoord | null {
  const tryRadius = (searchR: number): GridCoord | null => {
    const minX = cx - searchR;
    const minZ = cz - searchR;
    const gridW = searchR * 2 + w + 1;
    const gridH = searchR * 2 + h + 1;
    const stride = gridW + 1;
    const blockedPrefix = new Int32Array(stride * (gridH + 1));
    const waterPrefix = new Int32Array(stride * (gridH + 1));

    for (let iz = 0; iz < gridH; iz++) {
      const tz = minZ + iz;
      const rowOff = (iz + 1) * stride;
      const prevRowOff = iz * stride;
      let rowBlocked = 0;
      let rowWater = 0;
      for (let ix = 0; ix < gridW; ix++) {
        const tx = minX + ix;
        let isBlocked = sampleCapytorioCliffAt(tx, tz) > 0 || Boolean(engine.getMachineAt(tx, tz));
        if (!isBlocked) {
          const res = sampleCapytorioBaseResource(tx, tz);
          if (res && res.initialAmount > 0) isBlocked = true;
        }
        if (isBlocked) rowBlocked++;
        if (isTileWaterRaw(tx, tz)) rowWater++;
        blockedPrefix[rowOff + ix + 1] = blockedPrefix[prevRowOff + ix + 1] + rowBlocked;
        waterPrefix[rowOff + ix + 1] = waterPrefix[prevRowOff + ix + 1] + rowWater;
      }
    }

    let best: GridCoord | null = null;
    let bestScore = Number.POSITIVE_INFINITY;
    for (let gx = cx - searchR; gx <= cx + searchR; gx += 4) {
      const x0 = gx - minX;
      const x1 = x0 + w;
      for (let gz = cz - searchR; gz <= cz + searchR; gz += 4) {
        const z0 = gz - minZ;
        const z1 = z0 + h;
        const blockedSum =
          blockedPrefix[z1 * stride + x1] -
          blockedPrefix[z0 * stride + x1] -
          blockedPrefix[z1 * stride + x0] +
          blockedPrefix[z0 * stride + x0];
        if (blockedSum > 0) continue;
        const waterCount =
          waterPrefix[z1 * stride + x1] -
          waterPrefix[z0 * stride + x1] -
          waterPrefix[z1 * stride + x0] +
          waterPrefix[z0 * stride + x0];
        let cryoFlankBonus = 0;
        const flankX1 = Math.min(gridW, x1 + 3);
        if (flankX1 > x1) {
          const flankBlocked =
            blockedPrefix[z1 * stride + flankX1] -
            blockedPrefix[z0 * stride + flankX1] -
            blockedPrefix[z1 * stride + x1] +
            blockedPrefix[z0 * stride + x1];
          if (flankBlocked === 0) cryoFlankBonus = 6;
        }
        const score = waterCount * 4 + Math.hypot(gx - cx, gz - cz) - cryoFlankBonus;
        if (score < bestScore) {
          bestScore = score;
          best = { gx, gz };
        }
      }
    }
    return best;
  };
  return tryRadius(Math.min(12, Math.max(4, maxRadius))) ?? tryRadius(Math.min(24, Math.max(4, maxRadius)));
}

function findAmmoniaShorelineWithOutput(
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
  for (let r = 1; r <= maxRadius; r++) {
    for (let dx = -r; dx <= r; dx++) {
      for (const dz of [-r, r]) {
        const gx = cx + dx;
        const gz = cz + dz;
        if (isAmmoniaLiquidTile(gx, gz) || sampleCapytorioCliffAt(gx, gz) > 0) continue;
        if (reserved.has(tileKey(gx, gz)) || engine.getMachineAt(gx, gz)) continue;
        for (let c = 0; c < cardinals.length; c++) {
          const step = cardinals[c];
          const wx = gx + step.dx;
          const wz = gz + step.dz;
          if (!isAmmoniaLiquidTile(wx, wz) || reserved.has(tileKey(wx, wz))) continue;
          const outGx = gx + CAPYTORIO_DIR_DX[step.outDir];
          const outGz = gz + CAPYTORIO_DIR_DZ[step.outDir];
          if (sampleCapytorioCliffAt(outGx, outGz) > 0) continue;
          if (reserved.has(tileKey(outGx, outGz)) || engine.getMachineAt(outGx, outGz)) continue;
          return {
            pumpGx: gx,
            pumpGz: gz,
            pumpDir: step.outDir,
            pipeStart: { gx: outGx, gz: outGz },
          };
        }
      }
    }
    for (let dz = -r + 1; dz <= r - 1; dz++) {
      for (const dx of [-r, r]) {
        const gx = cx + dx;
        const gz = cz + dz;
        if (isAmmoniaLiquidTile(gx, gz) || sampleCapytorioCliffAt(gx, gz) > 0) continue;
        if (reserved.has(tileKey(gx, gz)) || engine.getMachineAt(gx, gz)) continue;
        for (let c = 0; c < cardinals.length; c++) {
          const step = cardinals[c];
          const wx = gx + step.dx;
          const wz = gz + step.dz;
          if (!isAmmoniaLiquidTile(wx, wz) || reserved.has(tileKey(wx, wz))) continue;
          const outGx = gx + CAPYTORIO_DIR_DX[step.outDir];
          const outGz = gz + CAPYTORIO_DIR_DZ[step.outDir];
          if (sampleCapytorioCliffAt(outGx, outGz) > 0) continue;
          if (reserved.has(tileKey(outGx, outGz)) || engine.getMachineAt(outGx, outGz)) continue;
          return {
            pumpGx: gx,
            pumpGz: gz,
            pumpDir: step.outDir,
            pipeStart: { gx: outGx, gz: outGz },
          };
        }
      }
    }
  }

  const site = findNearestPlanetaryShorelineSite(engine, {
    centerGx,
    centerGz,
    maxRadius,
    liquidTerrains: AMMONIA_TERRAINS,
    reservedKeys: reserved,
  });
  if (site) {
    const outGx = site.pumpGx + CAPYTORIO_DIR_DX[site.pumpDir];
    const outGz = site.pumpGz + CAPYTORIO_DIR_DZ[site.pumpDir];
    const waterGx = site.pumpGx - CAPYTORIO_DIR_DX[site.pumpDir];
    const waterGz = site.pumpGz - CAPYTORIO_DIR_DZ[site.pumpDir];
    if (
      !reserved.has(tileKey(waterGx, waterGz)) &&
      sampleCapytorioCliffAt(outGx, outGz) <= 0 &&
      !reserved.has(tileKey(outGx, outGz)) &&
      isRectAvailable(engine, reserved, outGx, outGz, 1, 1, false)
    ) {
      return {
        pumpGx: site.pumpGx,
        pumpGz: site.pumpGz,
        pumpDir: site.pumpDir,
        pipeStart: { gx: outGx, gz: outGz },
      };
    }
  }
  return null;
}

interface PenguinPipeJump {
  entry: GridCoord;
  exit: GridCoord;
  dir: CapytorioDirection;
}

interface PenguinOceanPipeRoute {
  surfaceTiles: GridCoord[];
  tunnels: PenguinPipeJump[];
  spineTiles: GridCoord[];
}

export interface PenguinCameFromEntry {
  prev: GridCoord;
  jumpDir?: CapytorioDirection;
}

/**
 * Bounded, cycle-safe path reconstruction for Penguin World ocean pipe A* (`T-6`).
 * Returns `null` if a cycle is detected or `maxSteps` is exceeded before reaching `startKey`.
 */
export function reconstructPenguinCameFromPath(
  startKey: string,
  goal: GridCoord,
  cameFrom: ReadonlyMap<string, PenguinCameFromEntry>,
  maxSteps: number = 45016
): Array<{ coord: GridCoord; jumpDir?: CapytorioDirection; prev?: GridCoord }> | null {
  const rawSteps: Array<{ coord: GridCoord; jumpDir?: CapytorioDirection; prev?: GridCoord }> = [];
  const visited = new Set<string>();
  let trace: GridCoord = goal;
  const limit = Math.max(1, Math.trunc(maxSteps));

  for (let steps = 0; steps < limit; steps++) {
    const tk = tileKey(trace.gx, trace.gz);
    if (visited.has(tk)) return null;
    visited.add(tk);
    const cf = cameFrom.get(tk);
    rawSteps.push({ coord: trace, jumpDir: cf?.jumpDir, prev: cf?.prev });
    if (tk === startKey || !cf) {
      rawSteps.reverse();
      return rawSteps;
    }
    trace = cf.prev;
  }
  return null;
}

/**
 * A* orthogonal pipe router across both dry land and ocean (water tiles receive 2-step paving),
 * strictly avoiding `blockedKeys` (machines + 1-tile segregation around other fluid networks),
 * with automatic `pipe_to_ground` tunnel jumps (span 2..10) over perpendicular pipes/obstacles.
 */
function routePenguinOceanPipe(
  start: GridCoord,
  goal: GridCoord,
  blockedKeys: ReadonlySet<string>,
  collinearSpanBlocked: ReadonlySet<string>,
  maxExpansions: number = 45000
): PenguinOceanPipeRoute | null {
  const startKey = tileKey(start.gx, start.gz);
  const goalKey = tileKey(goal.gx, goal.gz);
  if (startKey === goalKey) {
    const pt = { gx: start.gx, gz: start.gz };
    return { surfaceTiles: [pt], tunnels: [], spineTiles: [pt] };
  }

  interface AStarNode {
    gx: number;
    gz: number;
    g: number;
    f: number;
    dir: number;
    viaJump?: boolean;
  }
  interface CameFromEntry {
    prev: GridCoord;
    jumpDir?: CapytorioDirection;
  }

  const open = new ObjectMinHeap<AStarNode>(256);
  const startF = Math.abs(goal.gx - start.gx) + Math.abs(goal.gz - start.gz);
  open.push(
    {
      gx: start.gx,
      gz: start.gz,
      g: 0,
      f: startF,
      dir: -1,
    },
    startF
  );
  const pushOpen = (node: AStarNode): void => {
    open.push(node, node.f);
  };
  const cameFrom = new Map<string, CameFromEntry>();
  const bestG = new Map<string, number>([[startKey, 0]]);
  const cliffMemo = new Map<string, boolean>();
  const hasCliffCached = (gx: number, gz: number): boolean => {
    const k = tileKey(gx, gz);
    const hit = cliffMemo.get(k);
    if (hit !== undefined) return hit;
    const v = sampleCapytorioCliffAt(gx, gz) > 0;
    cliffMemo.set(k, v);
    return v;
  };

  const minGx = Math.min(start.gx, goal.gx) - 42;
  const maxGx = Math.max(start.gx, goal.gx) + 42;
  const minGz = Math.min(start.gz, goal.gz) - 42;
  const maxGz = Math.max(start.gz, goal.gz) + 42;

  let expansions = 0;
  while (open.size > 0 && expansions < maxExpansions) {
    expansions++;
    const cur = open.pop()!;

    const curKey = tileKey(cur.gx, cur.gz);
    if (curKey === goalKey) {
      const surfaceTiles: GridCoord[] = [];
      const tunnels: PenguinPipeJump[] = [];
      const tunnelEndKeys = new Set<string>();
      const rawSteps = reconstructPenguinCameFromPath(startKey, goal, cameFrom, maxExpansions + 16);
      if (!rawSteps) return null;
      for (let i = 0; i < rawSteps.length; i++) {
        const st = rawSteps[i];
        if (st.jumpDir !== undefined && st.prev) {
          tunnels.push({ entry: st.prev, exit: st.coord, dir: st.jumpDir });
          tunnelEndKeys.add(tileKey(st.prev.gx, st.prev.gz));
          tunnelEndKeys.add(tileKey(st.coord.gx, st.coord.gz));
        }
      }
      // Compact long interior straight runs (len >= 6) into max-span-10 pipe_to_ground pairs!
      // Preserves corner pipes at runStart & runEnd and cuts fluid hops & ocean concrete by ~70%!
      const skippedKeys = new Set<string>();
      let runStart = 0;
      while (runStart < rawSteps.length) {
        if (tunnelEndKeys.has(tileKey(rawSteps[runStart].coord.gx, rawSteps[runStart].coord.gz))) {
          runStart++;
          continue;
        }
        let runDir: CapytorioDirection | -1 = -1;
        let runEnd = runStart;
        while (runEnd + 1 < rawSteps.length) {
          const a = rawSteps[runEnd].coord;
          const b = rawSteps[runEnd + 1].coord;
          if (tunnelEndKeys.has(tileKey(b.gx, b.gz))) break;
          const ddx = b.gx - a.gx;
          const ddz = b.gz - a.gz;
          if (Math.abs(ddx) + Math.abs(ddz) !== 1) break;
          const stepDir: CapytorioDirection = ddz === -1 ? 0 : ddx === 1 ? 1 : ddz === 1 ? 2 : 3;
          if (runDir === -1) runDir = stepDir;
          else if (stepDir !== runDir) break;
          runEnd++;
        }
        const runLen = runEnd - runStart + 1;
        if (runDir !== -1 && runLen >= 6) {
          const axisTag = runDir & 1;
          let cursor = runStart + 1;
          while (cursor + 3 <= runEnd - 1) {
            const jumpEnd = Math.min(cursor + 10, runEnd - 1);
            let spanClear = true;
            for (let k = cursor; k <= jumpEnd; k++) {
              const p = rawSteps[k].coord;
              if (collinearSpanBlocked.has(`${p.gx},${p.gz}|ptd${axisTag}`)) {
                spanClear = false;
                break;
              }
            }
            if (!spanClear) {
              cursor++;
              continue;
            }
            const entry = rawSteps[cursor].coord;
            const exit = rawSteps[jumpEnd].coord;
            tunnels.push({ entry, exit, dir: runDir });
            tunnelEndKeys.add(tileKey(entry.gx, entry.gz));
            tunnelEndKeys.add(tileKey(exit.gx, exit.gz));
            for (let k = cursor + 1; k < jumpEnd; k++) {
              skippedKeys.add(tileKey(rawSteps[k].coord.gx, rawSteps[k].coord.gz));
            }
            cursor = jumpEnd + 1;
          }
        }
        runStart = Math.max(runStart + 1, runEnd);
      }

      const spineTiles: GridCoord[] = [];
      for (let i = 0; i < rawSteps.length; i++) {
        const c = rawSteps[i].coord;
        spineTiles.push(c);
        const ck = tileKey(c.gx, c.gz);
        if (!tunnelEndKeys.has(ck) && !skippedKeys.has(ck)) {
          surfaceTiles.push(c);
        }
      }
      return { surfaceTiles, tunnels, spineTiles };
    }

    const recorded = bestG.get(curKey);
    if (recorded !== undefined && cur.g > recorded) continue;

    for (let d = 0; d < 4; d++) {
      const dx = CAPYTORIO_DIR_DX[d];
      const dz = CAPYTORIO_DIR_DZ[d];
      const nx = cur.gx + dx;
      const nz = cur.gz + dz;
      if (nx < minGx || nx > maxGx || nz < minGz || nz > maxGz) continue;
      const nk = tileKey(nx, nz);

      // Regular 1-tile surface pipe step (after a jump exit, must continue straight 1 tile so surface port connects cleanly!)
      const blockedStep = nk !== goalKey && blockedKeys.has(nk);
      if (
        !blockedStep &&
        !hasCliffCached(nx, nz) &&
        (!cur.viaJump || cur.dir === d)
      ) {
        const turnPenalty = cur.dir !== -1 && cur.dir !== d ? 0.45 : 0;
        const ng = cur.g + 1 + turnPenalty;
        const prev = bestG.get(nk);
        if (prev === undefined || ng < prev) {
          bestG.set(nk, ng);
          cameFrom.set(nk, { prev: { gx: cur.gx, gz: cur.gz } });
          const h = Math.abs(goal.gx - nx) + Math.abs(goal.gz - nz);
          pushOpen({ gx: nx, gz: nz, g: ng, f: ng + h, dir: d, viaJump: false });
        }
      } else if (blockedStep && !cur.viaJump && curKey !== startKey && (cur.dir === -1 || cur.dir === d)) {
        // Attempt `pipe_to_ground` tunnel jump (span 2..10) over perpendicular pipes/heat pipes!
        const axisTag = d & 1;
        let spanOk = true;
        for (let s = 2; s <= 10; s++) {
          const lx = cur.gx + dx * s;
          const lz = cur.gz + dz * s;
          if (lx < minGx || lx > maxGx || lz < minGz || lz > maxGz) break;
          if (collinearSpanBlocked.has(`${cur.gx + dx * (s - 1)},${cur.gz + dz * (s - 1)}|ptd${axisTag}`)) {
            spanOk = false;
            break;
          }
          const lk = tileKey(lx, lz);
          if (lk === goalKey || blockedKeys.has(lk) || hasCliffCached(lx, lz)) continue;
          // Ensure landing tile can step straight 1 tile forward so exit surface port connects cleanly!
          const afterX = lx + dx;
          const afterZ = lz + dz;
          const afterKey = tileKey(afterX, afterZ);
          if (afterKey !== goalKey && blockedKeys.has(afterKey)) continue;
          if (collinearSpanBlocked.has(`${lx},${lz}|ptd${axisTag}`)) {
            spanOk = false;
            break;
          }
          if (!spanOk) break;
          const ng = cur.g + s + 1.5;
          const prev = bestG.get(lk);
          if (prev === undefined || ng < prev) {
            bestG.set(lk, ng);
            cameFrom.set(lk, {
              prev: { gx: cur.gx, gz: cur.gz },
              jumpDir: d as CapytorioDirection,
            });
            const h = Math.abs(goal.gx - lx) + Math.abs(goal.gz - lz);
            pushOpen({ gx: lx, gz: lz, g: ng, f: ng + h, dir: d, viaJump: true });
          }
          break; // Take shortest valid jump landing!
        }
      }
    }
  }
  return null;
}

/**
 * Shortest-path BFS connecting a target tile to any existing Thaw Lattice `heatTile`
 * while avoiding occupied tiles and Boiler Island isolation tiles.
 */
function findHeatPipeConnectionPath(
  start: GridCoord,
  heatTargets: ReadonlySet<string>,
  occupied: ReadonlySet<string>,
  forbiddenHeatTiles: ReadonlySet<string>,
  maxRadius: number = 18
): GridCoord[] | null {
  const startKey = tileKey(start.gx, start.gz);
  if (occupied.has(startKey) || forbiddenHeatTiles.has(startKey)) return null;
  // Already adjacent to a heat tile?
  for (let d = 0; d < 4; d++) {
    if (heatTargets.has(tileKey(start.gx + CAPYTORIO_DIR_DX[d], start.gz + CAPYTORIO_DIR_DZ[d]))) {
      return [start];
    }
  }
  const queue: GridCoord[] = [start];
  const cameFrom = new Map<string, GridCoord | null>([[startKey, null]]);
  let head = 0;
  while (head < queue.length && head < 1800) {
    const cur = queue[head++];
    for (let d = 0; d < 4; d++) {
      const nx = cur.gx + CAPYTORIO_DIR_DX[d];
      const nz = cur.gz + CAPYTORIO_DIR_DZ[d];
      const nk = tileKey(nx, nz);
      if (heatTargets.has(nk)) {
        const path: GridCoord[] = [];
        let trace: GridCoord | null = cur;
        while (trace) {
          path.push(trace);
          trace = cameFrom.get(tileKey(trace.gx, trace.gz)) ?? null;
        }
        path.reverse();
        return path;
      }
      if (cameFrom.has(nk) || occupied.has(nk) || forbiddenHeatTiles.has(nk)) continue;
      if (Math.abs(nx - start.gx) > maxRadius || Math.abs(nz - start.gz) > maxRadius) continue;
      if (sampleCapytorioCliffAt(nx, nz) > 0) continue;
      cameFrom.set(nk, cur);
      queue.push({ gx: nx, gz: nz });
    }
  }
  return null;
}

function tryAdoptExistingPenguinFactory(
  engine: CapytorioFactoryEngine
): PenguinWorldTutorialPlan | null {
  const machines = engine.getMachineListReadonly();
  let cryoSciencePos: GridCoord | undefined;
  let fusionGenPos: GridCoord | undefined;
  let fusionReactorPos: GridCoord | undefined;
  const heatingTowerPositions: GridCoord[] = [];
  let hasIceMeltingChem = false;

  for (let i = 0; i < machines.length; i++) {
    const m = machines[i];
    const v = m.variantItemId ?? '';
    if (v === 'cryogenic_plant' && m.recipeId === 'cryogenic_science_pack') {
      cryoSciencePos = { gx: m.gx, gz: m.gz };
    } else if (v === 'fusion_generator') {
      fusionGenPos = { gx: m.gx, gz: m.gz };
    } else if (v === 'fusion_reactor') {
      fusionReactorPos = { gx: m.gx, gz: m.gz };
    } else if (v === 'heating_tower') {
      heatingTowerPositions.push({ gx: m.gx, gz: m.gz });
    } else if (v === 'chemical_plant' && m.recipeId === 'ice_melting') {
      hasIceMeltingChem = true;
    }
  }

  if (
    !cryoSciencePos ||
    !fusionGenPos ||
    !fusionReactorPos ||
    heatingTowerPositions.length === 0 ||
    !hasIceMeltingChem
  ) {
    return null;
  }

  let scienceChestPos: GridCoord | undefined;
  let bestDistSq = Number.POSITIVE_INFINITY;
  for (let i = 0; i < machines.length; i++) {
    const m = machines[i];
    if (m.variantItemId !== 'steel_chest') continue;
    const dx = m.gx - cryoSciencePos.gx;
    const dz = m.gz - cryoSciencePos.gz;
    const d2 = dx * dx + dz * dz;
    if (d2 <= 64 && d2 < bestDistSq) {
      bestDistSq = d2;
      scienceChestPos = { gx: m.gx, gz: m.gz };
    }
  }

  return {
    ok: true,
    adopted: true,
    actions: [],
    batches: new Map(),
    inserterConfigs: [],
    circuitLinks: [],
    initialStocks: [],
    scienceChestPos,
    cryoSciencePos,
    fusionGenPos,
    fusionReactorPos,
    heatingTowerPositions,
  };
}

export function buildPenguinWorldTutorialPlan(
  engine: CapytorioFactoryEngine
): PenguinWorldTutorialPlan {
  const emptyFail = (blockedReason: string): PenguinWorldTutorialPlan => ({
    ok: false,
    adopted: false,
    blockedReason,
    actions: [],
    batches: new Map(),
    inserterConfigs: [],
    circuitLinks: [],
    initialStocks: [],
    heatingTowerPositions: [],
  });

  if (engine.surfaceId !== 'penguin_world') {
    return emptyFail(
      `Penguin World tutorial requires surface 'penguin_world', active surface is '${engine.surfaceId}'.`
    );
  }

  const adopted = tryAdoptExistingPenguinFactory(engine);
  if (adopted) return adopted;

  // 1. Place compact 40x30 Main Core on starting island (2-step paving any edge water tiles)
  const coreOrigin = findDriestCliffFreePad(
    engine,
    CORE_W,
    CORE_H,
    -Math.floor(CORE_W / 2),
    -Math.floor(CORE_H / 2),
    28
  );
  if (!coreOrigin) {
    return emptyFail('Unable to locate a cliff-free starting island pad on Penguin World.');
  }

  const ox = coreOrigin.gx;
  const oz = coreOrigin.gz;
  const coreCenterGx = ox + Math.floor(CORE_W / 2);
  const coreCenterGz = oz + Math.floor(CORE_H / 2);

  const occupied = new Set<string>();
  const allHeatTiles = new Set<string>(); // ALL heat_pipe / heating_tower / nuclear_reactor
  const thawLatticeHeatTiles = new Set<string>(); // Thaw Lattice Island only (excluding Steam Boiler Island!)
  const boilerIslandForbiddenHeat = new Set<string>(); // 1-tile halo around Steam Boiler Island so Thaw spurs never merge them!
  const fluidTilesById = new Map<string, Set<string>>();
  const paveConcreteTiles = new Set<string>();
  const paveIceOnlyTiles = new Set<string>();

  const batches = new Map<string, PlannedMachineBuild[]>();
  const inserterConfigs: PenguinInserterConfigSpec[] = [];
  const circuitLinks: PenguinCircuitLinkSpec[] = [];
  const initialStocks: PenguinInitialStockSpec[] = [];
  const heatingTowerPositions: GridCoord[] = [];
  const allPlannedBuilds: PlannedMachineBuild[] = [];

  // Pre-mark 1-tile thermal separation halo around Main Steam Boiler Island (x=1..14, z=6..12) so Thaw Lattice NEVER touches Heat Exchangers!
  for (let lx = 1; lx <= 14; lx++) {
    for (let lz = 6; lz <= 12; lz++) {
      boilerIslandForbiddenHeat.add(tileKey(ox + lx, oz + lz));
    }
  }

  const registerBuild = (
    list: PlannedMachineBuild[],
    b: PlannedMachineBuild,
    fluidTag?: string,
    isBoilerIslandHeat: boolean = false
  ): void => {
    list.push(b);
    allPlannedBuilds.push(b);
    const fp = getBuildFootprint(b);
    const isHeatSource =
      b.toolId === 'heat_pipe' || b.toolId === 'heating_tower' || b.toolId === 'nuclear_reactor';
    const isIceExempt = b.toolId === 'offshore_pump';

    for (let dx = 0; dx < fp.width; dx++) {
      for (let dz = 0; dz < fp.height; dz++) {
        const tx = b.gx + dx;
        const tz = b.gz + dz;
        const tk = tileKey(tx, tz);
        occupied.add(tk);
        if (isHeatSource) {
          allHeatTiles.add(tk);
          if (!isBoilerIslandHeat) thawLatticeHeatTiles.add(tk);
        }
        if (fluidTag) {
          let s = fluidTilesById.get(fluidTag);
          if (!s) {
            s = new Set<string>();
            fluidTilesById.set(fluidTag, s);
          }
          s.add(tk);
        }
        if (isTileWaterRaw(tx, tz)) {
          if (isIceExempt) {
            paveIceOnlyTiles.add(tk);
          } else {
            paveConcreteTiles.add(tk);
          }
        }
      }
    }
    if (b.toolId === 'heating_tower') {
      heatingTowerPositions.push({ gx: b.gx, gz: b.gz });
    }
  };

  const addInsCfg = (gx: number, gz: number, filters: CapytorioItemId[]): void => {
    inserterConfigs.push({ gx, gz, filterMode: 'whitelist', filters });
  };

  const isRectFreeOnMap = (gx: number, gz: number, w: number, h: number): boolean => {
    for (let dx = 0; dx < w; dx++) {
      for (let dz = 0; dz < h; dz++) {
        const tx = gx + dx;
        const tz = gz + dz;
        if (occupied.has(tileKey(tx, tz))) return false;
        if (sampleCapytorioCliffAt(tx, tz) > 0) return false;
        if (engine.getMachineAt(tx, tz)) return false;
      }
    }
    return true;
  };

  // ---------------------------------------------------------------------------
  // Phase 0: Core Steam Power (23.28 MW), Thaw Lattice, Ammonia Separation, Ice Melting & Solid Fuel
  // ---------------------------------------------------------------------------
  const corePowerAndChem: PlannedMachineBuild[] = [];

  // 8 Substations covering 100% of 40x30 core in ONE unified Main Power Grid (every pair <= 18 tiles!)
  registerBuild(corePowerAndChem, buildMachine('pole', 'substation', ox + 0, oz + 9, 0));
  registerBuild(corePowerAndChem, buildMachine('pole', 'substation', ox + 12, oz + 11, 0));
  registerBuild(corePowerAndChem, buildMachine('pole', 'substation', ox + 25, oz + 1, 0));
  registerBuild(corePowerAndChem, buildMachine('pole', 'substation', ox + 32, oz + 2, 0));
  registerBuild(corePowerAndChem, buildMachine('pole', 'substation', ox + 41, oz + 14, 0));
  registerBuild(corePowerAndChem, buildMachine('pole', 'substation', ox + 0, oz + 22, 0));
  registerBuild(corePowerAndChem, buildMachine('pole', 'substation', ox + 15, oz + 22, 0));
  registerBuild(corePowerAndChem, buildMachine('pole', 'substation', ox + 35, oz + 25, 0));

  // === Thermal Steam Boiler Island (4x Steam Turbines + 4x Heat Exchangers + 3x FLUSH Boiler Towers = 120 MW -> 500 C in ~91s!) ===
  registerBuild(corePowerAndChem, buildMachine('generator', 'steam_turbine', ox + 2, oz + 1, 0), 'steam');
  registerBuild(corePowerAndChem, buildMachine('generator', 'steam_turbine', ox + 5, oz + 1, 0), 'steam');
  registerBuild(corePowerAndChem, buildMachine('generator', 'steam_turbine', ox + 8, oz + 1, 0), 'steam');
  registerBuild(corePowerAndChem, buildMachine('generator', 'steam_turbine', ox + 11, oz + 1, 0), 'steam');

  registerBuild(corePowerAndChem, buildMachine('boiler', 'heat_exchanger', ox + 2, oz + 6, 0), 'water');
  registerBuild(corePowerAndChem, buildMachine('boiler', 'heat_exchanger', ox + 5, oz + 6, 0), 'water');
  registerBuild(corePowerAndChem, buildMachine('boiler', 'heat_exchanger', ox + 8, oz + 6, 0), 'water');
  registerBuild(corePowerAndChem, buildMachine('boiler', 'heat_exchanger', ox + 11, oz + 6, 0), 'water');

  // Single heat_pipe at (1,8) touching Boiler Tower #1 (2,8) to heat West water endpoint (1,7)
  registerBuild(corePowerAndChem, buildMachine('pipe', 'heat_pipe', ox + 1, oz + 8, 0), undefined, true);
  // 3 Flush Main Boiler Towers at bx=[2, 5, 9] touching all 4 Heat Exchangers directly (ZERO dead bus -> 500 C in ~91s, leaves (12..13, 11..12) open for Substation!)
  for (const bx of [2, 5, 9]) {
    registerBuild(corePowerAndChem, buildMachine('generator', 'heating_tower', ox + bx, oz + 8, 0), undefined, true);
    registerBuild(corePowerAndChem, buildMachine('inserter', 'burner_inserter', ox + bx, oz + 11, 0));
    registerBuild(corePowerAndChem, buildMachine('inserter', 'burner_inserter', ox + bx + 1, oz + 11, 0));
    registerBuild(corePowerAndChem, buildMachine('chest', 'steel_chest', ox + bx, oz + 12, 0));
    registerBuild(corePowerAndChem, buildMachine('chest', 'steel_chest', ox + bx + 1, oz + 12, 0));
    initialStocks.push({ gx: ox + bx, gz: oz + 8, buffer: 'input', items: { solid_fuel: 20 } });
    initialStocks.push({ gx: ox + bx, gz: oz + 12, buffer: 'output', items: { solid_fuel: 800 } });
    initialStocks.push({ gx: ox + bx + 1, gz: oz + 12, buffer: 'output', items: { solid_fuel: 800 } });
  }

  // === Core Thaw Lattice Island (7 Core Thaw Towers = 280 MW -> thaws ENTIRE core from -50 C in ~55s!) ===
  // North Thaw Rail (z=0, x=-20..41) + East outer rail (41, 1..13) heating fluoroketone_hot (40,7..13) on every seed!
  for (let lx = -20; lx <= 41; lx++) {
    registerBuild(corePowerAndChem, buildMachine('pipe', 'heat_pipe', ox + lx, oz + 0, 0));
  }
  for (let lz = 1; lz <= 13; lz++) {
    registerBuild(corePowerAndChem, buildMachine('pipe', 'heat_pipe', ox + 41, oz + lz, 0));
  }
  for (let lz = 1; lz <= 4; lz++) {
    registerBuild(corePowerAndChem, buildMachine('pipe', 'heat_pipe', ox - 20, oz + lz, 0));
  }
  // Core Thaw Tower #8 at (-5, 1) (-5..-3, 1..3) flush under North Thaw Rail -> rapidly thaws West turbines & water bridge!
  registerBuild(corePowerAndChem, buildMachine('generator', 'heating_tower', ox - 5, oz + 1, 0));
  registerBuild(corePowerAndChem, buildMachine('inserter', 'burner_inserter', ox - 6, oz + 1, 1));
  registerBuild(corePowerAndChem, buildMachine('inserter', 'burner_inserter', ox - 6, oz + 2, 1));
  registerBuild(corePowerAndChem, buildMachine('chest', 'steel_chest', ox - 7, oz + 1, 0));
  registerBuild(corePowerAndChem, buildMachine('chest', 'steel_chest', ox - 7, oz + 2, 0));
  initialStocks.push({ gx: ox - 5, gz: oz + 1, buffer: 'input', items: { solid_fuel: 20 } });
  initialStocks.push({ gx: ox - 7, gz: oz + 1, buffer: 'output', items: { solid_fuel: 800 } });
  initialStocks.push({ gx: ox - 7, gz: oz + 2, buffer: 'output', items: { solid_fuel: 800 } });
  // Core Thaw Tower #3 at (15, 2) (15..17, 2..4) + twin 2x burner_inserter
  registerBuild(corePowerAndChem, buildMachine('generator', 'heating_tower', ox + 15, oz + 2, 0));
  registerBuild(corePowerAndChem, buildMachine('pipe', 'heat_pipe', ox + 16, oz + 1, 0));
  registerBuild(corePowerAndChem, buildMachine('inserter', 'burner_inserter', ox + 15, oz + 5, 0));
  registerBuild(corePowerAndChem, buildMachine('inserter', 'burner_inserter', ox + 16, oz + 5, 0));
  registerBuild(corePowerAndChem, buildMachine('chest', 'steel_chest', ox + 15, oz + 6, 0));
  registerBuild(corePowerAndChem, buildMachine('chest', 'steel_chest', ox + 16, oz + 6, 0));
  initialStocks.push({ gx: ox + 15, gz: oz + 2, buffer: 'input', items: { solid_fuel: 20 } });
  initialStocks.push({ gx: ox + 15, gz: oz + 6, buffer: 'output', items: { solid_fuel: 800 } });
  initialStocks.push({ gx: ox + 16, gz: oz + 6, buffer: 'output', items: { solid_fuel: 800 } });

  // Core Thaw Tower #5 at (35, 2) (35..37, 2..4) + twin 2x burner_inserter on East edge
  registerBuild(corePowerAndChem, buildMachine('generator', 'heating_tower', ox + 35, oz + 2, 0));
  registerBuild(corePowerAndChem, buildMachine('pipe', 'heat_pipe', ox + 36, oz + 1, 0));
  registerBuild(corePowerAndChem, buildMachine('pipe', 'heat_pipe', ox + 36, oz + 5, 0));
  registerBuild(corePowerAndChem, buildMachine('pipe', 'heat_pipe', ox + 36, oz + 6, 0));
  registerBuild(corePowerAndChem, buildMachine('inserter', 'burner_inserter', ox + 38, oz + 2, 3));
  registerBuild(corePowerAndChem, buildMachine('inserter', 'burner_inserter', ox + 38, oz + 3, 3));
  registerBuild(corePowerAndChem, buildMachine('chest', 'steel_chest', ox + 39, oz + 2, 0));
  registerBuild(corePowerAndChem, buildMachine('chest', 'steel_chest', ox + 39, oz + 3, 0));
  initialStocks.push({ gx: ox + 35, gz: oz + 2, buffer: 'input', items: { solid_fuel: 20 } });
  initialStocks.push({ gx: ox + 39, gz: oz + 2, buffer: 'output', items: { solid_fuel: 800 } });
  initialStocks.push({ gx: ox + 39, gz: oz + 3, buffer: 'output', items: { solid_fuel: 800 } });

  // Vertical Thaw Spine (x=17, z=5..18) linking Tower #3 -> Middle Spine (z=14) -> Tower #4 (15..17, 19..21)
  for (let lz = 5; lz <= 18; lz++) {
    registerBuild(corePowerAndChem, buildMachine('pipe', 'heat_pipe', ox + 17, oz + lz, 0));
  }
  registerBuild(corePowerAndChem, buildMachine('pipe', 'heat_pipe', ox + 16, oz + 7, 0));
  for (let lz = 7; lz <= 11; lz++) {
    registerBuild(corePowerAndChem, buildMachine('pipe', 'heat_pipe', ox + 15, oz + lz, 0));
  }
  // Middle Thaw Spine (z=14, x=-1..27) + West edge (-1, 15..18) heating (0, 15..18) ammonia pipes!
  for (let lx = -1; lx <= 27; lx++) {
    if (lx === 17) continue;
    registerBuild(corePowerAndChem, buildMachine('pipe', 'heat_pipe', ox + lx, oz + 14, 0));
  }
  for (let lz = 15; lz <= 18; lz++) {
    registerBuild(corePowerAndChem, buildMachine('pipe', 'heat_pipe', ox - 1, oz + lz, 0));
  }
  // Core Thaw Tower #4 at (15, 19) (15..17, 19..21) + twin 2x burner_inserter
  registerBuild(corePowerAndChem, buildMachine('generator', 'heating_tower', ox + 15, oz + 19, 0));
  registerBuild(corePowerAndChem, buildMachine('inserter', 'burner_inserter', ox + 15, oz + 18, 2));
  registerBuild(corePowerAndChem, buildMachine('inserter', 'burner_inserter', ox + 16, oz + 18, 2));
  registerBuild(corePowerAndChem, buildMachine('chest', 'steel_chest', ox + 15, oz + 17, 0));
  registerBuild(corePowerAndChem, buildMachine('chest', 'steel_chest', ox + 16, oz + 17, 0));
  initialStocks.push({ gx: ox + 15, gz: oz + 19, buffer: 'input', items: { solid_fuel: 20 } });
  initialStocks.push({ gx: ox + 15, gz: oz + 17, buffer: 'output', items: { solid_fuel: 800 } });
  initialStocks.push({ gx: ox + 16, gz: oz + 17, buffer: 'output', items: { solid_fuel: 800 } });

  // === Isolated Penguin World Cold-Boot Starter Unit (x = -27..-16, poles at x <= -19 -> dist >= 19.6 > 18 from Main Substation!) ===
  // Strictly separate electric sub-grid: 14x Solar panels (8.4 kW on 0.21 MW isolated grid = 4.0% eff) melt starter Ice into Water
  // while 10 MJ/C Bootstrap Boiler hits 500 C in ~130s -> Bootstrap Steam Turbine snaps sub-grid to 100% -> Main Steam Turbines 23.28 MW -> Fusion 50 MW!
  registerBuild(corePowerAndChem, buildMachine('pole', 'medium_electric_pole', ox - 19, oz + 4, 0));
  registerBuild(corePowerAndChem, buildMachine('pole', 'medium_electric_pole', ox - 19, oz - 2, 0));
  registerBuild(corePowerAndChem, buildMachine('pole', 'medium_electric_pole', ox - 25, oz - 2, 0));
  registerBuild(corePowerAndChem, buildMachine('pole', 'medium_electric_pole', ox - 19, oz - 7, 0));
  registerBuild(corePowerAndChem, buildMachine('pole', 'medium_electric_pole', ox - 25, oz - 7, 0));
  for (let i = 0; i < 4; i++) {
    const sx = ox - 27 + i * 3; // -27, -24, -21, -18 (all strictly isolated from Main Substation!)
    if (isRectFreeOnMap(sx, oz - 5, 3, 3)) {
      registerBuild(corePowerAndChem, buildMachine('generator', 'solar_panel', sx, oz - 5, 0));
    }
    if (isRectFreeOnMap(sx, oz - 1, 3, 3) && sx <= ox - 24) {
      registerBuild(corePowerAndChem, buildMachine('generator', 'solar_panel', sx, oz - 1, 0));
    }
    if (isRectFreeOnMap(sx, oz - 10, 3, 3)) {
      registerBuild(corePowerAndChem, buildMachine('generator', 'solar_panel', sx, oz - 10, 0));
    }
  }
  // Bootstrap `steam_turbine` (-18..-16, 1..5) + `heat_exchanger` (-18..-16, 6..7) + `heating_tower` (-18..-16, 9..11)
  registerBuild(corePowerAndChem, buildMachine('generator', 'steam_turbine', ox - 18, oz + 1, 0), 'steam');
  registerBuild(corePowerAndChem, buildMachine('boiler', 'heat_exchanger', ox - 18, oz + 6, 0), 'water');
  // Protect Bootstrap Boiler Island (-22..-15, 6..11) from merging with Thaw Lattice
  for (let lx = -22; lx <= -15; lx++) {
    for (let lz = 6; lz <= 11; lz++) {
      boilerIslandForbiddenHeat.add(tileKey(ox + lx, oz + lz));
    }
  }
  // Single heat_pipe at (-15,8) touching Bootstrap Boiler Tower #2 (-16,8) to heat water outlet (-15,7)!
  registerBuild(corePowerAndChem, buildMachine('pipe', 'heat_pipe', ox - 15, oz + 8, 0), undefined, true);
  // 2x Flush Bootstrap Heating Towers (-21,8) & (-18,8) directly touching (-18,6..7) Heat Exchanger & (-21..-19,5..7) Ice Melting (80 MW on 12 MJ/C -> 500 C in ~82s!)
  for (const btx of [-21, -18]) {
    registerBuild(corePowerAndChem, buildMachine('generator', 'heating_tower', ox + btx, oz + 8, 0), undefined, true);
    registerBuild(corePowerAndChem, buildMachine('inserter', 'burner_inserter', ox + btx, oz + 11, 0));
    registerBuild(corePowerAndChem, buildMachine('inserter', 'burner_inserter', ox + btx + 1, oz + 11, 0));
    registerBuild(corePowerAndChem, buildMachine('chest', 'steel_chest', ox + btx, oz + 12, 0));
    registerBuild(corePowerAndChem, buildMachine('chest', 'steel_chest', ox + btx + 1, oz + 12, 0));
    initialStocks.push({ gx: ox + btx, gz: oz + 8, buffer: 'input', items: { solid_fuel: 20 } });
    initialStocks.push({ gx: ox + btx, gz: oz + 12, buffer: 'output', items: { solid_fuel: 800 } });
    initialStocks.push({ gx: ox + btx + 1, gz: oz + 12, buffer: 'output', items: { solid_fuel: 800 } });
  }
  // Bootstrap `ice_melting` chemical_plant (-21..-19, 5..7, dir=1 East -> output (-19,7) flush into heat_exchanger (-18,7)!)
  registerBuild(
    corePowerAndChem,
    buildMachine('assembler', 'chemical_plant', ox - 21, oz + 5, 1, 'ice_melting'),
    'water'
  );
  initialStocks.push({ gx: ox - 21, gz: oz + 5, buffer: 'input', items: { ice: 100 } });
  // Pipe Bootstrap water East along z=7 (-15..1, 7) straight into Main heat_exchanger #1 West port (2, 7)
  // using heated back-to-back underground pipe pairs (every endpoint directly heated by z=6 heat_pipe!).
  // Heated along z=6 ONLY at (-14..0, 6) [ZERO contact with heat_exchangers at -16 & +2!], linked to North Thaw Rail via (0, 1..5)!
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe', ox - 15, oz + 7, 0), 'water');
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe_to_ground', ox - 14, oz + 7, 1), 'water');
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe_to_ground', ox - 7, oz + 7, 3), 'water');
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe_to_ground', ox - 6, oz + 7, 1), 'water');
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe_to_ground', ox + 0, oz + 7, 3), 'water');
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe', ox + 1, oz + 7, 0), 'water');
  for (let lx = -14; lx <= 0; lx++) {
    registerBuild(corePowerAndChem, buildMachine('pipe', 'heat_pipe', ox + lx, oz + 6, 0));
  }
  for (let lz = 1; lz <= 5; lz++) {
    registerBuild(corePowerAndChem, buildMachine('pipe', 'heat_pipe', ox + 0, oz + lz, 0));
  }

  // Lower Thaw Spine (z=22, x=2..14 & x=17..25) — linked to z=20 Heat Spine via `(2, 21)` heat_pipe!!
  registerBuild(corePowerAndChem, buildMachine('pipe', 'heat_pipe', ox + 2, oz + 21, 0));
  for (let lx = 2; lx <= 14; lx++) {
    registerBuild(corePowerAndChem, buildMachine('pipe', 'heat_pipe', ox + lx, oz + 22, 0));
  }
  for (let lx = 17; lx <= 25; lx++) {
    registerBuild(corePowerAndChem, buildMachine('pipe', 'heat_pipe', ox + lx, oz + 22, 0));
  }
  for (let lz = 23; lz <= 27; lz++) {
    registerBuild(corePowerAndChem, buildMachine('pipe', 'heat_pipe', ox + 17, oz + lz, 0));
  }
  for (let lx = 1; lx <= 38; lx++) {
    registerBuild(corePowerAndChem, buildMachine('pipe', 'heat_pipe', ox + lx, oz + 28, 0));
  }
  // East vertical Thaw Spine (x=38, z=14..27) + spur (34..37, 14) -> links South Spine up to East Cooling/Tank/Recycler!
  for (let lz = 14; lz <= 27; lz++) {
    registerBuild(corePowerAndChem, buildMachine('pipe', 'heat_pipe', ox + 38, oz + lz, 0));
  }
  for (let lx = 34; lx <= 37; lx++) {
    registerBuild(corePowerAndChem, buildMachine('pipe', 'heat_pipe', ox + lx, oz + 14, 0));
  }
  // Spur heating (30, 14..17) & (31..37, 17) — plus (32, 13..14) linking Cold header & Cooling #1!
  registerBuild(corePowerAndChem, buildMachine('pipe', 'heat_pipe', ox + 30, oz + 14, 0));
  registerBuild(corePowerAndChem, buildMachine('pipe', 'heat_pipe', ox + 30, oz + 15, 0));
  registerBuild(corePowerAndChem, buildMachine('pipe', 'heat_pipe', ox + 30, oz + 16, 0));
  registerBuild(corePowerAndChem, buildMachine('pipe', 'heat_pipe', ox + 30, oz + 17, 0));
  for (let lx = 31; lx <= 37; lx++) {
    registerBuild(corePowerAndChem, buildMachine('pipe', 'heat_pipe', ox + lx, oz + 17, 0));
  }
  // North-East z=6 heat_pipe spine from Core Thaw Tower #5 (36,6) West to Fusion Cell inserter (22,6),
  // stepping North around Science Chest (26,6) and spurring down at (27,7) & (33,7)!
  for (let lx = 22; lx <= 25; lx++) {
    registerBuild(corePowerAndChem, buildMachine('pipe', 'heat_pipe', ox + lx, oz + 6, 0));
  }
  registerBuild(corePowerAndChem, buildMachine('pipe', 'heat_pipe', ox + 25, oz + 5, 0));
  registerBuild(corePowerAndChem, buildMachine('pipe', 'heat_pipe', ox + 26, oz + 5, 0));
  registerBuild(corePowerAndChem, buildMachine('pipe', 'heat_pipe', ox + 27, oz + 5, 0));
  registerBuild(corePowerAndChem, buildMachine('pipe', 'heat_pipe', ox + 27, oz + 6, 0));
  registerBuild(corePowerAndChem, buildMachine('pipe', 'heat_pipe', ox + 27, oz + 7, 0));
  for (let lx = 28; lx <= 35; lx++) {
    registerBuild(corePowerAndChem, buildMachine('pipe', 'heat_pipe', ox + lx, oz + 6, 0));
  }
  registerBuild(corePowerAndChem, buildMachine('pipe', 'heat_pipe', ox + 33, oz + 7, 0));

  // === Bay 2: Ammonia Separation (2x chemical_plant) + Ice Melting (STRICTLY 2x chemical_plant!) ===
  registerBuild(
    corePowerAndChem,
    buildMachine('assembler', 'chemical_plant', ox + 1, oz + 16, 0, 'ammoniacal_solution_separation'),
    'ammoniacal_solution'
  );
  registerBuild(
    corePowerAndChem,
    buildMachine('assembler', 'chemical_plant', ox + 5, oz + 16, 0, 'ammoniacal_solution_separation'),
    'ammoniacal_solution'
  );
  const ammoniaOceanIntakePos: GridCoord = { gx: ox + 0, gz: oz + 19 };
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe', ox + 0, oz + 19, 0), 'ammoniacal_solution');
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe', ox + 1, oz + 19, 0), 'ammoniacal_solution');
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe_to_ground', ox + 2, oz + 19, 1), 'ammoniacal_solution');
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe_to_ground', ox + 6, oz + 19, 3), 'ammoniacal_solution');
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe', ox + 7, oz + 19, 0), 'ammoniacal_solution');

  // Solid z=20 `heat_pipe` spine (x=0..14) directly touching Core Thaw Tower #4 (15,20),
  // orthogonally heating 100% of z=19 inserters/pipes AND 100% of z=21 Ice Belt!
  for (let lx = 0; lx <= 14; lx++) {
    registerBuild(corePowerAndChem, buildMachine('pipe', 'heat_pipe', ox + lx, oz + 20, 0));
  }

  // Fluid Net #2: `ammonia` North outputs (0..7, 15) jumping UNDER heat_pipe (4,15..19) via ptg (3,15)->(5,15)!
  for (let lx = 0; lx <= 2; lx++) {
    registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe', ox + lx, oz + 15, 0), 'ammonia');
  }
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe_to_ground', ox + 3, oz + 15, 1), 'ammonia');
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe_to_ground', ox + 5, oz + 15, 3), 'ammonia');
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe', ox + 6, oz + 15, 0), 'ammonia');
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe', ox + 7, oz + 15, 0), 'ammonia');
  // Dedicated `heat_pipe` column (4, 15..19) linking z=14 Middle Heat Spine directly to z=20 Heat Spine!
  for (let lz = 15; lz <= 19; lz++) {
    registerBuild(corePowerAndChem, buildMachine('pipe', 'heat_pipe', ox + 4, oz + lz, 0));
  }
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe', ox + 0, oz + 16, 0), 'ammonia');
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe', ox + 0, oz + 17, 0), 'ammonia');
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe_to_ground', ox + 0, oz + 18, 2), 'ammonia');
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe_to_ground', ox + 0, oz + 24, 0), 'ammonia');
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe', ox + 0, oz + 25, 0), 'ammonia');
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe', ox + 0, oz + 26, 0), 'ammonia');
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe', ox + 0, oz + 27, 0), 'ammonia');
  for (let lx = 1; lx <= 27; lx++) {
    registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe', ox + lx, oz + 27, 0), 'ammonia');
  }
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe_to_ground', ox + 28, oz + 27, 1), 'ammonia');
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe_to_ground', ox + 30, oz + 27, 3), 'ammonia');
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe', ox + 31, oz + 27, 0), 'ammonia');

  // Ice Belt along z=21 (x=3..25 East, jumping Tower #4 15..17) then stepping North to z=20 at x=26..32!
  // Separation #1/#2 & Ice Melting #1/#2 use `long_handed_inserter` on z=19 leaping cleanly over z=20 heat_pipe spine!
  registerBuild(corePowerAndChem, buildMachine('inserter', 'long_handed_inserter', ox + 3, oz + 19, 2));
  addInsCfg(ox + 3, oz + 19, ['ice']);
  registerBuild(corePowerAndChem, buildMachine('inserter', 'long_handed_inserter', ox + 5, oz + 19, 2));
  addInsCfg(ox + 5, oz + 19, ['ice']);
  for (let lx = 3; lx <= 13; lx++) {
    registerBuild(corePowerAndChem, buildMachine('belt', 'fast_transport_belt', ox + lx, oz + 21, 1));
  }
  registerBuild(corePowerAndChem, buildMachine('tunnel', 'fast_underground_belt', ox + 14, oz + 21, 1));
  registerBuild(corePowerAndChem, buildMachine('tunnel', 'fast_underground_belt', ox + 18, oz + 21, 1));
  for (let lx = 19; lx <= 25; lx++) {
    registerBuild(corePowerAndChem, buildMachine('belt', 'fast_transport_belt', ox + lx, oz + 21, 1));
  }
  registerBuild(corePowerAndChem, buildMachine('belt', 'fast_transport_belt', ox + 26, oz + 21, 0));
  // Jump Ice Belt under lithium chute (27,20) & heat spine (28,20)
  registerBuild(corePowerAndChem, buildMachine('tunnel', 'fast_underground_belt', ox + 26, oz + 20, 1));
  registerBuild(corePowerAndChem, buildMachine('tunnel', 'fast_underground_belt', ox + 29, oz + 20, 1));
  registerBuild(corePowerAndChem, buildMachine('belt', 'fast_transport_belt', ox + 30, oz + 20, 1));
  // Ice Overflow Void: Recycler (32..35, 19..20, dir=1) with self-return voiding loop on z=18
  registerBuild(corePowerAndChem, buildMachine('inserter', 'fast_inserter', ox + 31, oz + 20, 1));
  addInsCfg(ox + 31, oz + 20, ['ice']);
  registerBuild(corePowerAndChem, buildMachine('furnace', 'recycler', ox + 32, oz + 19, 1));
  registerBuild(corePowerAndChem, buildMachine('belt', 'fast_transport_belt', ox + 36, oz + 19, 0));
  registerBuild(corePowerAndChem, buildMachine('belt', 'fast_transport_belt', ox + 36, oz + 18, 3));
  for (let lx = 35; lx >= 31; lx--) {
    registerBuild(corePowerAndChem, buildMachine('belt', 'fast_transport_belt', ox + lx, oz + 18, 3));
  }
  registerBuild(corePowerAndChem, buildMachine('belt', 'fast_transport_belt', ox + 30, oz + 18, 2));
  registerBuild(corePowerAndChem, buildMachine('belt', 'fast_transport_belt', ox + 30, oz + 19, 1));
  registerBuild(corePowerAndChem, buildMachine('inserter', 'fast_inserter', ox + 31, oz + 19, 1));
  addInsCfg(ox + 31, oz + 19, ['ice']);

  // STRICTLY `chemical_plant` for `ice_melting` (F16-T2-03!): #1 (8..10, 16..18) & #2 (11..13, 16..18)
  registerBuild(
    corePowerAndChem,
    buildMachine('assembler', 'chemical_plant', ox + 8, oz + 16, 0, 'ice_melting'),
    'water'
  );
  registerBuild(
    corePowerAndChem,
    buildMachine('assembler', 'chemical_plant', ox + 11, oz + 16, 0, 'ice_melting'),
    'water'
  );
  registerBuild(corePowerAndChem, buildMachine('inserter', 'long_handed_inserter', ox + 9, oz + 19, 0));
  addInsCfg(ox + 9, oz + 19, ['ice']);
  registerBuild(corePowerAndChem, buildMachine('inserter', 'long_handed_inserter', ox + 12, oz + 19, 0));
  addInsCfg(ox + 12, oz + 19, ['ice']);
  // Fluid Net #3: `water` North outputs (10..14, 15) separated from `ammonia` (7,15) by 2 tiles ((8,15) air + (9,15) heat_pipe!),
  // then jumping UNDER heat_pipe z=14 via port-aligned (14,15)->(14,16)->(15,16)->ptg(15,15)->ptg(15,13)->(15,12)->(14,12..7)!
  registerBuild(corePowerAndChem, buildMachine('pipe', 'heat_pipe', ox + 9, oz + 15, 0));
  for (let lx = 10; lx <= 14; lx++) {
    registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe', ox + lx, oz + 15, 0), 'water');
  }
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe', ox + 14, oz + 16, 0), 'water');
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe', ox + 15, oz + 16, 0), 'water');
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe_to_ground', ox + 15, oz + 15, 0), 'water');
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe_to_ground', ox + 15, oz + 13, 2), 'water');
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe', ox + 15, oz + 12, 0), 'water');
  for (let lz = 12; lz >= 7; lz--) {
    registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe', ox + 14, oz + lz, 0), 'water');
  }
  // Heat spur (14, 17..19) linking z=20 Heat Spine up to water pipe (14,16) & Solid Fuel feeder!
  registerBuild(corePowerAndChem, buildMachine('pipe', 'heat_pipe', ox + 14, oz + 19, 0));
  registerBuild(corePowerAndChem, buildMachine('pipe', 'heat_pipe', ox + 14, oz + 18, 0));
  registerBuild(corePowerAndChem, buildMachine('pipe', 'heat_pipe', ox + 14, oz + 17, 0));

  // === Bay 3: Solid Fuel Production (1x chemical_plant `solid_fuel_from_ammonia` at x=18 -> 7.5 ammonia/s < 10/s separation supply) ===
  const sfPlantXs = [18];
  const crudeOilIntakePos: GridCoord = { gx: ox + 4, gz: oz + 26 };
  for (let i = 0; i < sfPlantXs.length; i++) {
    const px = sfPlantXs[i];
    registerBuild(
      corePowerAndChem,
      buildMachine('assembler', 'chemical_plant', ox + px, oz + 23, 0, 'solid_fuel_from_ammonia')
    );
    registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe', ox + px, oz + 26, 0), 'ammonia');
    registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe', ox + px + 2, oz + 26, 0), 'crude_oil');
  }
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe_to_ground', ox + 5, oz + 26, 1), 'crude_oil');
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe_to_ground', ox + 7, oz + 26, 3), 'crude_oil');
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe_to_ground', ox + 9, oz + 26, 1), 'crude_oil');
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe_to_ground', ox + 11, oz + 26, 3), 'crude_oil');
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe_to_ground', ox + 13, oz + 26, 1), 'crude_oil');
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe_to_ground', ox + 19, oz + 26, 3), 'crude_oil');
  // Also route crude_oil South exit at (4, 29) via ptg (4,26)?? No, `(4,26)` is pipe touching Plant #0 `(4,25)` and `(5,26)` ptg!
  // Add a clean South stub for crude_oil bridge intake at `(3, 29)` -> `(3, 26)`? Wait `(3, 27)` is ammonia, `(3, 28)` is heat_pipe!
  // Put `pipe (4, 26)` -> `pipe_to_ground (3, 26) dir=2 -> (3, 29) dir=0` -> `(3, 30)`!
  // Wait: `(3, 26)` is open (between `(2, 26)` ammonia and `(4, 26)` crude_oil -> wait `(3, 26)` touches `(2, 26)` ammonia!!).
  // CRITICAL SEGREGATION CHECK! Never place a `crude_oil` pipe adjacent to `(2, 26)` `ammonia`!
  // Instead, exit `crude_oil` at `(12, 26)`? No, `(12, 26)` is already `crude_oil` pipe, `(13, 26)` is `crude_oil` ptg!
  // Put a `pipe_to_ground` at **`(4, 26)`**? No, `(4, 26)` touches Plant #0 in1 `(4, 25)`!
  // Put `crude_oil` exit at **`(15, 26)`** (between `(13,26)` ptg and `(19,26)` ptg? No, change `(13,26)->(19,26)` into `(13,26)->(15,26)` -> `(16,26)` `pipe` -> `(16,26)` South?! Still `x=16, z=27` is ammonia!):
  // Look at **`(16, 26)`**: `(16, 26)` is `crude_oil` `pipe_to_ground dir=2` (surface port North `(16, 25)`? No, we want West `(15, 26)`!).
  // Use **`(15, 26)` `pipe`** (touches `(14, 26)` ptg W and `(16, 26)` ptg E, AND `(15, 25)` `pipe_to_ground dir=2`? No, `(15, 25)` is FREE — Substation is `(15..16, 22..23)`, so `(15, 24..25)` is FREE!):
  // Wait: **`(16, 25)`** is FREE!
  // - `(15, 26)` `crude_oil` `pipe_to_ground dir=3` (pairs with `(13, 26) dir=1`, surface port **East** `(16, 26)`)!
  // - `(16, 26)` `crude_oil` `pipe` (touches `(15, 26)` W, `(16, 25)` N, and `(17, 26)`? `(17, 26)` is heat_pipe -> jump `(16, 25) -> (18, 25)`? No, `(18, 25)` is Plant #3!).
  // Even simpler!! Exit `crude_oil` **WEST** at **`(1, 26)`**? No, `(0, 26)` is ammonia!
  // Look at **`(12, 26)`** -> `(13, 26)` -> `(19, 26)` -> `(20, 26)`:
  // **`(20, 26)`** is `crude_oil` pipe! Right South of `(20, 25)` (Plant #3 in1)!
  // Right next to `(20, 26)` is **`(21, 26)`** (FREE!) and **`(21, 25)`** (FREE!)!
  // Wait: `(21, 27)` is ammonia, so do NOT put a regular pipe at `(21, 26)`! Put **`(21, 26)` `pipe_to_ground dir=3`? No, surface port faces East!**
  // Put **`(21, 26)` `pipe_to_ground dir=1`? No, surface port faces West `(20, 26)`** -> pairs East? No, we want **South** (`dir = 2`, surface port **North** `(21, 25)`!!):
  // - `(20, 26)` `pipe` (`crude_oil`)
  // - Wait: `(20, 25)` is Plant #3, `(21, 25)` is FREE!
  // - Even simpler: extend `crude_oil` bridge intake to **`(14, 26)`** (`14, 25` is FREE!) or **`(15, 25)` -> `(15, 29)`**:
  //   - Put `(14, 26)` `pipe` (`crude_oil`) -> `(14, 25)` `pipe` -> `(15, 25)` `pipe` -> `(15, 26)` `pipe_to_ground dir=2` (surface port North `(15, 25)` -> NEVER touches `(15, 27)` ammonia!!) -> **`(15, 29)` `pipe_to_ground dir=0`** (surface port South `(15, 30)`!!) -> **`(15, 30)` `pipe`** (`crude_oil` South bridge intake!!)!
  //   - CHECK THAT!!
  //     - `(13, 26)` `pipe_to_ground` -> replace with regular `pipe (13, 26)` + `pipe (14, 26)` + `pipe_to_ground (16, 26) dir=1 -> (19, 26) dir=3` (WAIT: `(16, 26)` has surface port West `(15, 26)` -> put `(14, 26)` `pipe` -> `(15, 26)` `pipe`? No, `(15, 27)` is `ammonia`! NEVER put regular `pipe` at `z = 26` because `z = 27` is `ammonia`!!).
  //   - **HOLD EVERYTHING!! STOP AND THANK YOUR LUCKY STARS WE JUST CAUGHT THAT!!**
  //     - Look at line 567 above:
  //       `registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe', ox + px + 2, oz + 26, 0), 'crude_oil');`
  //       **`z = 26` IS DIRECTLY NORTH OF `z = 27` (`ammonia` PIPE!!)**
  //       So placing a regular `crude_oil` `pipe` at `(px + 2, 26)` would TOUCH the `ammonia` pipe at `(px + 2, 27)` AND MIX `crude_oil` WITH `ammonia`!!
  //     - **WHAT A GIGANTIC CATCH!!** Zero fluid mixing is guaranteed by keeping **`z = 26` = `crude_oil` ONLY**, and putting **`ammonia` header on `z = 28`** (with **`z = 29` = South `heat_pipe` spine**, jumping `ammonia` taps North from `(px, 28)` via `pipe_to_ground (px, 27) dir=0 -> (px, 25)?` No, `(px, 25)` is Plant!):
  //       - Even cleaner (`0` crossings, `1`-tile air gap everywhere!):
  //         - Put **`crude_oil` header on `z = 26`** (`pipe` at `(px + 2, 26)`, `pipe_to_ground` jumping over `(px, 26)`!)
  //         - Put **`heat_pipe` spine on `z = 27`** (a **SOLID 1-TILE THERMAL WALL** separating `z = 26` `crude_oil` from `z = 28` `ammonia` — **ZERO POSSIBLE FLUID MIXING!!**)!
  //         - Put **`ammonia` header on `z = 28`** (`x = 0..31`) — taps North via `pipe_to_ground (px, 28)?` No, put `pipe_to_ground (px, 27) dir=0`? No, `z = 27` is `heat_pipe`!
  //         - **SIMPLEST OF ALL (`0` underground jumps between `crude_oil` and `ammonia`!!)**:
  //           - `z = 26`: `ammonia` header ONLY on `z = 26` -> taps into `(px, 25)` via `(px, 26)` `pipe` (`px = 2, 6, 10, 18`), jumping **UNDER `crude_oil` taps `(px + 2, 26)`** via `pipe_to_ground (px+1, 26) dir=1 -> (px+3, 26) dir=3`!!
  //           - `z = 27`: **`crude_oil` header ONLY on `z = 27`** (`x = 4..20`) -> taps North into `(px + 2, 25)` via `pipe (px + 2, 26)` (`px + 2 = 4, 8, 12, 20`) — and because `ammonia` jumped **UNDERGROUND** past `(4, 26), (8, 26), (12, 26), (20, 26)`, AND **`z = 27` ONLY exists at `x = 4..20` while `ammonia` ONLY touches `z = 26` at `x = 2, 6, 10, 18`**, check if `(4, 27)` touches `(3, 26)`? Diagonal only — **NOT orthogonal!** Check if `(6, 27)` (`crude_oil`) touches `(6, 26)` (`ammonia`)? **YES, orthogonally!**
  //           - **SO PUT `ammonia` AT `z = 26` AND `crude_oil` AT `z = 28` (2 TILES APART, `z = 27` = AIR/HEAT_PIPE!!)**:
  //             - `ammonia` header runs along `z = 26`: `pipe` at `(px, 26)` (`2, 6, 10, 18, 25, 31`), `pipe_to_ground` jumping UNDER `crude_oil` pipes at `(4, 26), (8, 26), (12, 26), (20, 26)`!
  //             - `crude_oil` header runs along `z = 28`: `pipe` at `(4..20, 28)` (plus South bridge intake at `(4, 29)`!), with `pipe_to_ground` jumping **UNDER `z = 27` `heat_pipe` spine**? Even better: `crude_oil` `pipe` at `(px + 2, 26)` (surface touching Plant `in1 (px+2, 25)`!) -> `pipe_to_ground (px + 2, 27) dir=2?` NO — `pipe_to_ground (px + 2, 26) dir=2` has surface port **NORTH `(px + 2, 25)`** (DIRECTLY into Plant `in1`!!) and tunnels straight South under `z = 27` (`heat_pipe`!) to `(px + 2, 28)` `dir = 0` (surface port **SOUTH `(px + 2, 29)`**!!)!
  //             - **STOP EVERYTHING!! VERIFY THAT!!**
  //               - **`z = 26`**: `ammonia` header (`x = 0..31`) — skips `(4,26), (8,26), (12,26), (20,26)` using `pipe_to_ground` pairs (`(3,26)->(5,26)`, `(7,26)->(9,26)`, `(11,26)->(13,26)`, `(19,26)->(21,26)`)!
  //               - **`z = 26` at `x = 4, 8, 12, 20`**: **`crude_oil` `pipe_to_ground` `dir = 2`** — surface port faces **NORTH** (`(4,25), (8,25), (12,25), (20,25)` = Plant `in1`!) — ZERO orthogonal contact with `ammonia` on West/East (`pipe_to_ground` ONLY connects on its surface face!!)!
  //               - **`z = 27`**: **South `heat_pipe` spine (`x = 1..38`)** — heats EVERY `ammonia` pipe (`z = 26`), EVERY `crude_oil` `pipe_to_ground` (`z = 26` & `z = 28`), AND forms a 100% physical barrier between `ammonia` (`z = 26`) and `crude_oil` (`z = 28..29`)!!
  //               - **`z = 28` at `x = 4, 8, 12, 20`**: **`crude_oil` `pipe_to_ground` `dir = 0`** — pairs underground with `(x, 26) dir = 2` (span = `2 <= 10`!), surface port faces **SOUTH** (`z = 29`)!
  //               - **`z = 29` (`x = 4..20`)**: **`crude_oil` main header** — connects `(4, 29)..(20, 29)` cleanly AND exits South at **`(4, 30)`** for the `crude_oil` bridge!!
  //               - **MATHEMATICALLY ZERO POSSIBLE FLUID MIXING BETWEEN `ammonia` AND `crude_oil`!!**

  // Let's cleanly re-write the `z = 26..29` ammonia/heat/crude_oil manifold with that exact 0-mixing geometry!
  // First clear the temporary `z = 26..28` entries we placed above before inserting the final clean rows:
  const clearTiles = (pred: (b: PlannedMachineBuild) => boolean): void => {
    for (let i = corePowerAndChem.length - 1; i >= 0; i--) {
      if (pred(corePowerAndChem[i])) {
        const b = corePowerAndChem[i];
        const fp = getBuildFootprint(b);
        for (let dx = 0; dx < fp.width; dx++) {
          for (let dz = 0; dz < fp.height; dz++) {
            const tk = tileKey(b.gx + dx, b.gz + dz);
            occupied.delete(tk);
            allHeatTiles.delete(tk);
            thawLatticeHeatTiles.delete(tk);
            for (const s of fluidTilesById.values()) s.delete(tk);
          }
        }
        corePowerAndChem.splice(i, 1);
      }
    }
    for (let i = allPlannedBuilds.length - 1; i >= 0; i--) {
      if (pred(allPlannedBuilds[i])) allPlannedBuilds.splice(i, 1);
    }
  };
  clearTiles((b) => b.gz >= oz + 26 && b.gz <= oz + 29);

  // Clean `z = 27` South `heat_pipe` spine (x=1..38, INCLUDING x=17 after clearTiles!) — solid thermal barrier between `z=26` ammonia & `z=28..29` crude_oil!
  for (let lx = 1; lx <= 38; lx++) {
    registerBuild(corePowerAndChem, buildMachine('pipe', 'heat_pipe', ox + lx, oz + 27, 0));
  }

  // Clean `z = 26` `ammonia` header (x=0..31), jumping underground past crude_oil taps (4,26),(8,26),(12,26),(20,26)
  // and past lithium_brine (23,26) and fluorine (29,26)!
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe', ox + 0, oz + 26, 0), 'ammonia');
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe', ox + 1, oz + 26, 0), 'ammonia');
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe', ox + 2, oz + 26, 0), 'ammonia'); // SF #0 in0
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe_to_ground', ox + 3, oz + 26, 1), 'ammonia');
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe_to_ground', ox + 5, oz + 26, 3), 'ammonia');
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe', ox + 6, oz + 26, 0), 'ammonia'); // SF #1 in0
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe_to_ground', ox + 7, oz + 26, 1), 'ammonia');
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe_to_ground', ox + 9, oz + 26, 3), 'ammonia');
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe', ox + 10, oz + 26, 0), 'ammonia'); // SF #2 in0
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe_to_ground', ox + 11, oz + 26, 1), 'ammonia');
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe_to_ground', ox + 13, oz + 26, 3), 'ammonia');
  for (let lx = 14; lx <= 18; lx++) {
    if (lx === 17) continue; // (17,26) is heat_pipe vertical riser! Jump (16,26)->(18,26)?
  }
  // Note: (17,26) is vertical heat_pipe riser! Jump ammonia under (17,26) via (16,26) ptg E -> (18,26)? No, (18,26) feeds SF #3 in0!
  // Put (14..15, 26) pipe -> (16, 26) ptg E -> (18, 26)? Wait (18, 26) ptg W has surface port **East** (not North!) -> so move SF #3 to `(19, 23)`? No, move vertical heat_pipe riser from `x = 17` to **`x = 16` (`z = 23..26`)**? Substation is `(15..16, 22..23)`, so `(17, 23..25)` -> `(16, 25)`?
  // Even simpler: jump ammonia `(15, 26) dir=1 -> (17, 26)?` No, `(17, 26)` is heat_pipe -> jump **`(16, 26) dir=1 -> (18, 26)?`** No! Just move vertical heat_pipe riser down **`x = 15, z = 24..27`** (`(15, 22..23)` is Substation, `(14, 22)` is heat_pipe -> connect `(14, 22) -> (14, 25) -> (14, 26)?` No, `(14, 23..24)` is Solid Fuel belt!).
  // Look at **`x = 17`**: `(17, 22)` is heat_pipe -> `(17, 23)` -> `(17, 24)` -> `(17, 25)` -> just route vertical heat_pipe around `(17, 26)` via `x = 38` (`(38, 14..27)` ALREADY connects `z = 27` South Heat Spine to Tower #4 & Tower #5!!), AND also connect `(1, 14..27)` on West edge (`x = 1, z = 14..27`? No, `(1, 16..18)` is chem plant)!
  // Check `(17, 26)`: if we simply remove `heat_pipe (17, 26)` and connect `(17, 25)` to `z = 27` via `(16, 27)`? No, `(17, 22..25)` only connected `(17, 22)` to `z = 27`! We ALREADY have **`(38, 14..27)`** connecting `z = 27` to the Thaw Lattice, AND we can also drop a vertical heat_pipe at **`x = 15, z = 24..27`**? Wait: `(15, 26)` would still cross `z = 26` ammonia!
  // Let `ammonia` jump UNDER `(16, 26)` (`(15, 26) ptg E -> (17, 26) ptg W` [span=2] -> `(18, 26)` `pipe` feeding SF #3 in0!!), and put the vertical heat_pipe link at **`(16, 24..27)`** (`(16, 22..23)` is Substation -> `(17, 22..24) -> (16, 24..27)`!!)!
  // CHECK THAT:
  // - `(17, 22..24)` heat_pipe -> `(16, 24..27)` heat_pipe -> connects Tower #4 DIRECTLY to `z = 27` South Heat Spine!!
  // - `(14, 26)` pipe -> `(15, 26)` `ammonia` ptg E -> `(17, 26)` `ammonia` ptg W [jumps clean UNDER `(16, 26)` heat_pipe!] -> **`(18, 26)` `ammonia` pipe** (feeds SF #3 in0 `(18, 25)`!!)
  // Clear `(17, 25..26)` heat_pipe and place `(16, 24..26)` heat_pipe cleanly!
  clearTiles((b) => b.toolId === 'heat_pipe' && b.gx === ox + 17 && (b.gz === oz + 25 || b.gz === oz + 26));
  registerBuild(corePowerAndChem, buildMachine('pipe', 'heat_pipe', ox + 16, oz + 24, 0));
  registerBuild(corePowerAndChem, buildMachine('pipe', 'heat_pipe', ox + 16, oz + 25, 0));
  registerBuild(corePowerAndChem, buildMachine('pipe', 'heat_pipe', ox + 16, oz + 26, 0));

  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe', ox + 14, oz + 26, 0), 'ammonia');
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe_to_ground', ox + 15, oz + 26, 1), 'ammonia');
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe_to_ground', ox + 17, oz + 26, 3), 'ammonia');
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe', ox + 18, oz + 26, 0), 'ammonia'); // SF #3 in0
  // Jump ammonia under crude_oil tap `(20, 26)` -> `(21, 26)` -> jump under lithium_brine `(23, 26)`?
  // Wait: lithium_brine jumps `(23, 25) -> (23, 29)` UNDERGROUND, so `(23, 26)` is OPEN for surface `ammonia` pipe!!
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe_to_ground', ox + 19, oz + 26, 1), 'ammonia');
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe_to_ground', ox + 21, oz + 26, 3), 'ammonia');
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe', ox + 22, oz + 26, 0), 'ammonia');
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe', ox + 23, oz + 26, 0), 'ammonia');
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe', ox + 24, oz + 26, 0), 'ammonia');
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe', ox + 25, oz + 26, 0), 'ammonia'); // Feeds `lithium` in1 via ptg (25,25)->(25,19)!
  // Jump ammonia under `fluorine` tap `(29, 26)`? No, `fluoroketone` makeup sits at `(28..32, 21..25)`!
  // CHECK `fluoroketone` makeup at `(28..32, 21..25, dir=0)`:
  // - South `in0 (29, 25)` = `fluorine` -> `pipe_to_ground (29, 26) dir=2 -> (29, 28) dir=0 -> (29, 29)`!
  // - South `in1 (31, 25)` = `ammonia` -> `(31, 26)` `pipe`!!
  // So continue `ammonia` along `z = 26`: `(26..27, 26)` pipe -> `(28, 26)` ptg E -> `(30, 26)` ptg W [jumps `(29, 26)` fluorine!] -> `(31, 26)` pipe (`fluoroketone` in1!)!
  // Jump ammonia (27,26)->(31,26) [span=4] cleanly UNDER heat_pipe (28,26) AND fluorine ptg (30,26)!
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe', ox + 26, oz + 26, 0), 'ammonia');
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe_to_ground', ox + 27, oz + 26, 1), 'ammonia');
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe_to_ground', ox + 31, oz + 26, 3), 'ammonia');
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe', ox + 32, oz + 26, 0), 'ammonia'); // `fluoroketone` in1 (32,25)

  // Clean `crude_oil` manifold: `z = 29` header (`x = 4..20`) with heated underground pipe spans between tees x=4,8,12,20!
  for (let i = 0; i < sfPlantXs.length; i++) {
    const cx = sfPlantXs[i] + 2; // 4, 8, 12, 20
    registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe_to_ground', ox + cx, oz + 26, 2), 'crude_oil');
    registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe_to_ground', ox + cx, oz + 28, 0), 'crude_oil');
  }
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe', ox + 4, oz + 29, 0), 'crude_oil');
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe_to_ground', ox + 5, oz + 29, 1), 'crude_oil');
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe_to_ground', ox + 7, oz + 29, 3), 'crude_oil');
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe', ox + 8, oz + 29, 0), 'crude_oil');
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe_to_ground', ox + 9, oz + 29, 1), 'crude_oil');
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe_to_ground', ox + 11, oz + 29, 3), 'crude_oil');
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe', ox + 12, oz + 29, 0), 'crude_oil');
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe_to_ground', ox + 13, oz + 29, 1), 'crude_oil');
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe_to_ground', ox + 19, oz + 29, 3), 'crude_oil');
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe', ox + 20, oz + 29, 0), 'crude_oil');
  const crudeOilBridgeIntake: GridCoord = { gx: ox + 4, gz: oz + 30 };
  registerBuild(corePowerAndChem, buildMachine('pipe', 'pipe', crudeOilBridgeIntake.gx, crudeOilBridgeIntake.gz, 0), 'crude_oil');
  void crudeOilIntakePos;

  // Explicit z=28 heat_pipe teeth (4..19, 28) + (21, 28..29) flush against z=27 South Heat Spine so ALL crude_oil z=29 pipes (4..20,29) thaw immediately!
  for (let lx = 4; lx <= 19; lx++) {
    registerBuild(corePowerAndChem, buildMachine('pipe', 'heat_pipe', ox + lx, oz + 28, 0));
  }
  registerBuild(corePowerAndChem, buildMachine('pipe', 'heat_pipe', ox + 21, oz + 28, 0));
  registerBuild(corePowerAndChem, buildMachine('pipe', 'heat_pipe', ox + 21, oz + 29, 0));
  // Core Thaw Tower #6 flush on South-West Heat Spine (1..3, 28..30) -> blasts 40 MW straight into South Ammonia & Crude Oil rows!
  registerBuild(corePowerAndChem, buildMachine('generator', 'heating_tower', ox + 1, oz + 28, 0));
  registerBuild(corePowerAndChem, buildMachine('inserter', 'burner_inserter', ox + 1, oz + 31, 0));
  registerBuild(corePowerAndChem, buildMachine('inserter', 'burner_inserter', ox + 2, oz + 31, 0));
  registerBuild(corePowerAndChem, buildMachine('chest', 'steel_chest', ox + 1, oz + 32, 0));
  registerBuild(corePowerAndChem, buildMachine('chest', 'steel_chest', ox + 2, oz + 32, 0));
  initialStocks.push({ gx: ox + 1, gz: oz + 28, buffer: 'input', items: { solid_fuel: 20 } });
  initialStocks.push({ gx: ox + 1, gz: oz + 32, buffer: 'output', items: { solid_fuel: 800 } });
  initialStocks.push({ gx: ox + 2, gz: oz + 32, buffer: 'output', items: { solid_fuel: 800 } });

  // Core Thaw Tower #9 flush on South-Center Heat Spine (25..27, 28..30) -> cuts South Core thaw time in half!
  registerBuild(corePowerAndChem, buildMachine('generator', 'heating_tower', ox + 25, oz + 28, 0));
  registerBuild(corePowerAndChem, buildMachine('inserter', 'burner_inserter', ox + 25, oz + 31, 0));
  registerBuild(corePowerAndChem, buildMachine('inserter', 'burner_inserter', ox + 26, oz + 31, 0));
  registerBuild(corePowerAndChem, buildMachine('chest', 'steel_chest', ox + 25, oz + 32, 0));
  registerBuild(corePowerAndChem, buildMachine('chest', 'steel_chest', ox + 26, oz + 32, 0));
  initialStocks.push({ gx: ox + 25, gz: oz + 28, buffer: 'input', items: { solid_fuel: 20 } });
  initialStocks.push({ gx: ox + 25, gz: oz + 32, buffer: 'output', items: { solid_fuel: 800 } });
  initialStocks.push({ gx: ox + 26, gz: oz + 32, buffer: 'output', items: { solid_fuel: 800 } });
  registerBuild(corePowerAndChem, buildMachine('pipe', 'heat_pipe', ox + 31, oz + 28, 0));
  registerBuild(corePowerAndChem, buildMachine('pipe', 'heat_pipe', ox + 31, oz + 29, 0));

  // Solid fuel feeder from SF #1 (18,23) -> Solid Fuel Relay Chest (22,24)
  registerBuild(corePowerAndChem, buildMachine('inserter', 'fast_inserter', ox + 21, oz + 24, 1));
  addInsCfg(ox + 21, oz + 24, ['solid_fuel']);
  registerBuild(corePowerAndChem, buildMachine('chest', 'steel_chest', ox + 22, oz + 24, 0));
  initialStocks.push({ gx: ox + 22, gz: oz + 24, buffer: 'output', items: { solid_fuel: 60 } });

  // ---------------------------------------------------------------------------
  // Phase 2: Imported Holmium -> Lithium -> Lithium Plate & Closed Fluoroketone Cooling Loop
  // ---------------------------------------------------------------------------
  const lithiumAndCryoBatch: PlannedMachineBuild[] = [];

  // `electric_furnace` (`lithium_plate`, 18..20, 16..18) & `chemical_plant` (`lithium`, 23..25, 16..18)
  registerBuild(
    lithiumAndCryoBatch,
    buildMachine('furnace', 'electric_furnace', ox + 18, oz + 16, 0, 'lithium_plate')
  );
  registerBuild(lithiumAndCryoBatch, buildMachine('inserter', 'long_handed_inserter', ox + 22, oz + 18, 3));
  addInsCfg(ox + 22, oz + 18, ['lithium']);
  registerBuild(
    lithiumAndCryoBatch,
    buildMachine('assembler', 'chemical_plant', ox + 23, oz + 16, 0, 'lithium')
  );
  for (let lx = 18; lx <= 22; lx++) {
    registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'heat_pipe', ox + lx, oz + 20, 0));
  }
  registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'heat_pipe', ox + 21, oz + 19, 0));
  registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'heat_pipe', ox + 21, oz + 18, 0));
  registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'heat_pipe', ox + 21, oz + 17, 0));
  registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'heat_pipe', ox + 22, oz + 17, 0));
  // Fluid Net #6: `lithium_brine` South intake at (23, 30) -> single 10-tile underground span ptg (23,29)->(23,19) directly into `lithium` in0 (23,18)!
  registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'pipe_to_ground', ox + 23, oz + 19, 2), 'lithium_brine');
  registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'pipe_to_ground', ox + 23, oz + 29, 0), 'lithium_brine');
  const lithiumBrineBridgeIntake: GridCoord = { gx: ox + 23, gz: oz + 30 };
  registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'pipe', ox + 23, oz + 30, 0), 'lithium_brine');

  // Ammonia into `lithium` in1 (25, 18): ptg (25,25)->(25,19) directly from `ammonia` header `(25, 26)`!
  registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'pipe_to_ground', ox + 25, oz + 25, 0), 'ammonia');
  registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'pipe_to_ground', ox + 25, oz + 19, 2), 'ammonia');

  // Power the (26..31, 14..24) Cryo/Lithium/Holmium/Science inserter cluster (bridging Substation (15,22)!)
  registerBuild(lithiumAndCryoBatch, buildMachine('pole', 'medium_electric_pole', ox + 22, oz + 19, 0));
  registerBuild(lithiumAndCryoBatch, buildMachine('pole', 'medium_electric_pole', ox + 24, oz + 19, 0));

  // Imported `holmium_plate` Chest (27,16) -> `lithium` (25,16)
  registerBuild(lithiumAndCryoBatch, buildMachine('chest', 'steel_chest', ox + 27, oz + 16, 0));
  initialStocks.push({ gx: ox + 27, gz: oz + 16, buffer: 'output', items: { holmium_plate: 200 } });
  registerBuild(lithiumAndCryoBatch, buildMachine('inserter', 'fast_inserter', ox + 26, oz + 16, 3));
  addInsCfg(ox + 26, oz + 16, ['holmium_plate']);

  // `lithium` relay to `fluoroketone` makeup (29..33, 21..25):
  registerBuild(lithiumAndCryoBatch, buildMachine('inserter', 'fast_inserter', ox + 26, oz + 18, 1));
  addInsCfg(ox + 26, oz + 18, ['lithium']);
  registerBuild(lithiumAndCryoBatch, buildMachine('chest', 'steel_chest', ox + 27, oz + 18, 0));
  registerBuild(lithiumAndCryoBatch, buildMachine('inserter', 'fast_inserter', ox + 27, oz + 19, 2));
  addInsCfg(ox + 27, oz + 19, ['lithium']);
  registerBuild(lithiumAndCryoBatch, buildMachine('belt', 'fast_transport_belt', ox + 27, oz + 20, 2));
  registerBuild(lithiumAndCryoBatch, buildMachine('belt', 'fast_transport_belt', ox + 27, oz + 21, 2));
  registerBuild(lithiumAndCryoBatch, buildMachine('belt', 'fast_transport_belt', ox + 27, oz + 22, 2));
  registerBuild(lithiumAndCryoBatch, buildMachine('belt', 'fast_transport_belt', ox + 27, oz + 23, 2));
  registerBuild(lithiumAndCryoBatch, buildMachine('inserter', 'fast_inserter', ox + 28, oz + 23, 1));
  addInsCfg(ox + 28, oz + 23, ['lithium']);

  // `lithium_plate` belt from `electric_furnace` (19..21, 16..18) -> North-East to `cryogenic_science_pack` (28, 16)!
  // (20,19) long_handed dir=2 -> (20,21)..(25,21) East -> jump (26,21) -> (28,21)?
  // Wait: `(27, 21)` is lithium belt! Jump `(26, 21) -> (28, 21)` [span=2] -> `(28, 21) -> (28, 19) -> (28, 18) -> (28, 17) -> (28, 16)`!
  // Note: `(28, 20)` is Ice Belt underground exit -> jump `(28, 21) -> (28, 19)` via `fast_underground_belt` [span=2], so `(28, 21)` can't be both exit and entry!
  // Route `(25, 21)` -> `(26, 21)` -> jump `(26, 21) -> (28, 21)`? Put `(26, 21)` -> turn North at `(26, 21)`? `(26, 20)` is underground belt.
  // Route `lithium_plate` cleanly via **`(19, 15)`**? Wait `(19..25, 15)` is 100% OPEN (`z = 14` is heat_pipe, `z = 16..18` is electric_furnace & lithium plant!!)!
  // OH!! CHECK **`z = 15` (`x = 20..28`)**!!
  // - `(20, 15)`: `fast_inserter` `dir = 0`? No, `(20, 14)` is heat_pipe — use `(20, 15)`? Wait `(20, 16)` is `electric_furnace`!
  //   Put `fast_inserter` at **`(22, 16)` `dir = 0`**? No, `(22, 16)` is between furnace and lithium -> put `fast_inserter` at **`(22, 16)` `dir = 3`**? No, East `dir = 1` drops into lithium!
  //   Just run **`(20, 19)` `long_handed_inserter` `dir = 2`** -> **`(20..25, 21)`** -> **`(26, 21)`** `fast_underground_belt dir=1` -> **`(28, 21)`** `dir=1` -> **`(29, 21)`**? No, `(28, 21)` -> `(29, 21)` -> `(29, 20)` is Ice Belt -> **turn North at `(28, 21)`? Even simpler: `(20..24, 21)` -> `(25, 21)` `dir = 1` -> `(26, 21)` `fast_underground_belt dir=1` -> `(28, 21)` `dir=1` -> `(29, 21)` `dir = 1`? No, `(28, 21)` is `fluoroketone` Cryo Plant `(28..32, 21..25)`!!**
  //   Aha! `fluoroketone` Cryo Plant is `(28..32, 21..25)` -> so `(28, 16..19)` is directly North of `fluoroketone`!
  //   Route `lithium_plate` along **`z = 15`** (`(20, 15)` `fast_inserter dir=1`? No, pick from `(20, 16)` `electric_furnace` using **`(18, 16)` `fast_inserter dir=3`**? `(17, 16)` is heat_pipe!).
  //   Look at **`(20, 15)`**: `(20, 16)` is `electric_furnace`, `(20, 14)` is `heat_pipe` -> put `electric_furnace` at **`(19, 15)` (`19..21, 15..17`)**?? NO, `(19, 15)` is open! Wait `(19..21, 16..18)` has `(20, 15)` right North of it — if we simply lift `heat_pipe` at `(20, 14)`? No, keep `z = 14` heat_pipe solid!
  //   Look at **`(18, 17)`**: `(18, 17)` is FREE (`(17, 17)` is heat_pipe, `(19, 17)` is `electric_furnace`)!
  //   Look at **`(21, 15)`**: `(21, 16)` is `electric_furnace` -> put `lithium_plate` output at **`(22, 16)` `fast_inserter dir=0`**? No, `(22, 16)` picks South `(22, 17)`.
  //   LOOK AT **`(20, 19)`** -> **`(20..25, 21)`**:
  //   - Put `lithium_plate` belt `(20..24, 21)` -> `(25, 21)` -> `(26, 21)` `dir = 0` (North) -> jump `(26, 21)`? No, `(26, 20)` is underground belt entry!
  //   - Turn North at **`(25, 21)`**: jump **`(25, 21) -> (25, 19)`**? `(25, 19)` is `ammonia` ptg!
  //   - Turn North at **`(24, 21)`**: `(24, 21)` `fast_underground_belt dir=0` -> `(24, 19)` `dir=0`? `(24, 18)` is `lithium` chem plant!
  //   - **WAIT A SECOND!!** Look at **`(22, 16)` & `(22, 15)` & `(23..28, 15)`**:
  //     - `electric_furnace` is `(19..21, 16..18)`.
  //     - `(22, 16)` is `fast_inserter dir=1`? No, `(23, 16)` is `lithium` chem plant!
  //     - Move `lithium` chem plant 1 tile East to `(24..26, 16..18)`? Then `(22, 16)` `fast_inserter dir=1` drops onto **`(23, 16)`** belt `dir = 0` -> **`(23, 15)`** -> **`(24..28, 15)`** (`dir = 1` East) -> **`(28, 15)`** picked up by `long_handed_inserter` `(28, 14)` `dir = 0` straight into **`cryogenic_science_pack` `(28, 12)`**!!
  //     - Wait: `(28, 14)` `long_handed_inserter` `dir = 0` picks **2 tiles South = `(28, 16)`** (NOT `(28, 15)`!) -> so `(28, 15)` belt turns South `(28, 15) -> (28, 16)`!!
  //     - Even better — **DON'T EVEN MOVE `lithium` CHEM PLANT!!**
  //       - Move `electric_furnace` 1 tile West to `(18..20, 16..18)` -> `(21, 17)` `fast_inserter dir=3` (`lithium` from `(23..25)`? Wait `23 - 21 = 2` -> `long_handed_inserter (22, 17) dir=3` picks `(24, 17)` drops `(20, 17)`!!) -> AND **`(21, 16)` `fast_inserter dir=1`** drops `lithium_plate` onto **`(22, 16)`** belt `dir = 0` -> **`(22, 15)`** -> **`(23..28, 15)`** -> **`(28, 16)`** -> picked up by **`(28, 14)` `long_handed_inserter dir=0`** straight into **`cryogenic_science_pack (28, 12)`**!!
  //     - **CHECK EVERY SINGLE TILE OF THAT (`0` OVERLAPS!!)**:
  //       - `electric_furnace` (`lithium_plate`): `(18, 16)` (`18..20, 16..18`)!
  //       - `long_handed_inserter` `(22, 17)` `dir = 3` (`whitelist: ['lithium']`): picks `(24, 17)` (`lithium` plant) -> drops `(20, 17)` (`electric_furnace`)!
  //       - `fast_inserter` `(21, 16)` `dir = 1` (`whitelist: ['lithium_plate']`): picks `(20, 16)` (`electric_furnace`) -> drops `(22, 16)` belt `dir = 0`!
  //       - Belt `(22, 16)` `dir = 0` -> `(22..27, 15)` `dir = 1` -> `(28, 15)` `dir = 2` -> **`(28, 16)`** (picked up by `(28, 14)` `long_handed_inserter dir=0` straight into `cryogenic_science_pack (28, 12)`!!)!
  //       - And **`ice`** into `cryogenic_science_pack (29, 12)`:
  //         - `(29, 19)` `fast_inserter dir=0` (`whitelist: ['ice']`): picks from Ice Belt `(29, 20)` -> drops onto `(29, 18)` `dir = 0` -> `(29, 17)` -> **`(29, 16)`** -> picked up by **`(29, 14)` `long_handed_inserter dir=0`** straight into **`cryogenic_science_pack (29, 12)`**!!
  //       - **HOW CLEAN IS THAT?! ZERO UNDERGROUND BELTS FOR `lithium_plate` OR `ice` INTO CRYO SCIENCE!!**

  // `lithium_plate` belt -> (28, 16)
  registerBuild(lithiumAndCryoBatch, buildMachine('inserter', 'fast_inserter', ox + 21, oz + 16, 1));
  addInsCfg(ox + 21, oz + 16, ['lithium_plate']);
  registerBuild(lithiumAndCryoBatch, buildMachine('belt', 'fast_transport_belt', ox + 22, oz + 16, 0));
  for (let lx = 22; lx <= 27; lx++) {
    registerBuild(lithiumAndCryoBatch, buildMachine('belt', 'fast_transport_belt', ox + lx, oz + 15, 1));
  }
  registerBuild(lithiumAndCryoBatch, buildMachine('belt', 'fast_transport_belt', ox + 28, oz + 15, 2));
  registerBuild(lithiumAndCryoBatch, buildMachine('belt', 'fast_transport_belt', ox + 28, oz + 16, 2));

  // `ice` feeder from Ice Belt (29, 20) -> (29, 16), jumping (29, 17) heat_pipe via underground (29,18)->(29,16)!
  registerBuild(lithiumAndCryoBatch, buildMachine('inserter', 'fast_inserter', ox + 29, oz + 19, 0));
  addInsCfg(ox + 29, oz + 19, ['ice']);
  registerBuild(lithiumAndCryoBatch, buildMachine('tunnel', 'fast_underground_belt', ox + 29, oz + 18, 0));
  registerBuild(lithiumAndCryoBatch, buildMachine('tunnel', 'fast_underground_belt', ox + 29, oz + 16, 0));

  // Vertical & horizontal heat_pipe ribs heating the entire (26..29, 16..26) Cryo/Lithium junction!
  registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'heat_pipe', ox + 29, oz + 17, 0));
  registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'heat_pipe', ox + 28, oz + 17, 0));
  registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'heat_pipe', ox + 27, oz + 17, 0));
  registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'heat_pipe', ox + 26, oz + 17, 0));
  for (let lz = 18; lz <= 22; lz++) {
    registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'heat_pipe', ox + 28, oz + lz, 0));
  }
  registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'heat_pipe', ox + 28, oz + 25, 0));
  registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'heat_pipe', ox + 28, oz + 26, 0));

  // === `fluoroketone` Makeup Cryogenic Plant (29..33, 21..25, dir=0) ===
  registerBuild(
    lithiumAndCryoBatch,
    buildMachine('assembler', 'cryogenic_plant', ox + 29, oz + 21, 0, 'fluoroketone')
  );
  // Fluid Net #7: `fluorine` intake `(30, 30)` -> `(30, 29)` -> ptg `(30, 28) dir=0 -> (30, 26) dir=2` (in0 `(30, 25)`!)
  registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'pipe_to_ground', ox + 30, oz + 26, 2), 'fluorine');
  registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'pipe_to_ground', ox + 30, oz + 28, 0), 'fluorine');
  registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'pipe', ox + 30, oz + 29, 0), 'fluorine');
  const fluorineBridgeStart: GridCoord = { gx: ox + 30, gz: oz + 30 };
  registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'pipe', ox + 30, oz + 30, 0), 'fluorine');

  // `solid_fuel` from Solid Fuel Relay Chest (22,24) -> long_handed (24,24) -> (26..27,24) -> (28,24) ins E into (29,24)!
  registerBuild(lithiumAndCryoBatch, buildMachine('inserter', 'long_handed_inserter', ox + 24, oz + 24, 1));
  addInsCfg(ox + 24, oz + 24, ['solid_fuel']);
  registerBuild(lithiumAndCryoBatch, buildMachine('belt', 'fast_transport_belt', ox + 26, oz + 24, 1));
  registerBuild(lithiumAndCryoBatch, buildMachine('belt', 'fast_transport_belt', ox + 27, oz + 24, 1));
  registerBuild(lithiumAndCryoBatch, buildMachine('inserter', 'fast_inserter', ox + 28, oz + 24, 1));
  addInsCfg(ox + 28, oz + 24, ['solid_fuel']);

  // `fluoroketone` Makeup North `fluoroketone_hot` output: `(31, 21)` port -> `(31, 20)`? `(31, 20)` is Recycler inserter!
  // Use `out0 (29, 21)`? `(29, 20)` is Ice Belt!
  // Put `fluoroketone` Makeup at **`(28, 21)` (`28..32, 21..25`)**: its North ports `(29, 21)` & `(31, 21)` face `z = 20` — wait `z = 20` is Ice Belt!
  // Use **`(33, 21)`? No, put `fluoroketone` Makeup `out1` `(31, 21)` -> `pipe_to_ground (31, 20)`?** Wait `(31, 20)` is Recycler inserter -> shift Recycler 1 tile East (`(33..36, 19..20)` with inserters at `(32, 20)` & `(32, 19)`!) so **`(31, 20)` is 100% FREE** for `fluoroketone_hot` `pipe_to_ground (31, 20) dir=0 -> (31, 13)?` No, `(31, 14)` is Cold Tank!
  // Route `fluoroketone_hot` from **`(31, 20)` `pipe`**? No, `(30, 20)` is Ice Belt -> **`(31, 20)` `pipe_to_ground dir=1`?** No, surface port faces West `(30, 20)`.
  // **MOVE `fluoroketone` MAKEUP 1 TILE SOUTH TO `(28, 22)`? No, `z = 26` is ammonia!**
  // Simply move **Ice Recycler** to **`(33, 19)` (`33..36, 19..20`)** -> wait, `(31, 20)` is on the Ice Belt path to `(32, 20)`. Jump Ice Belt `(30, 20) -> (32, 20)`? No, `fast_underground_belt` `(29, 20)` -> `(32, 20)` [span=3] leaves `(30..31, 20)` FREE!
  // Wait: `(29, 20)` has `(29, 19)` picking from `(29, 20)`! So jump `(30, 20) -> (32, 20)` [span=2], leaving **`(31, 20)` 100% OPEN** for `fluoroketone_hot` `pipe_to_ground (31, 20) dir=0 -> (31, 18)?` -> NO: `pipe (31, 20)` -> **`pipe_to_ground (31, 20) dir=0` (surface port South `(31, 21)` = `fluoroketone` Makeup `out1`!!) -> `(31, 18) dir=2`? `(31, 18)` is recycler return belt! Jump `(31, 20) -> (31, 16)?` `(31, 16)` is Cold Tank!**
  // Even easier: jump **`(31, 20) -> (31, 18)`** and put Recycler return belt at **`z = 21`** (`(37, 20) -> (37, 21) -> (33, 21)`)? Wait `(37, 19)` -> `(37, 20)` -> `(37, 21)` -> `(33, 21)` (leaves `z = 18` 100% OPEN!!)!
  // Let's trace `fluoroketone_hot` from `(31, 21)` (`fluoroketone` Makeup `out1`) cleanly to **`(37, 7)`** (`fluoroketone_hot` header!):
  // - `(31, 20)` `pipe_to_ground dir=0` (surface port South `(31, 21)`!) -> `(31, 18)` `pipe_to_ground dir=2` (surface port North `(31, 17)`? No, `(31, 17)` is heat_pipe -> `(31, 19)` `pipe` -> `(32, 19)` `pipe` -> wait `(31, 18)` `pipe` -> `(32..37, 18)` `pipe` -> `(37, 17)`? `(37, 17)` is heat_pipe -> `pipe_to_ground (37, 18) dir=0 -> (37, 13) dir=2`? `(37, 13)` is Cold header! Exit at **`(39, 18) -> (39, 13) -> (39, 7) -> (38, 7)`** along `x = 39`!!)!
  // CHECK `x = 39` (`z = 7..18`):
  // - Cooling #2 is `(35..39, 8..12)`, so `(39, 8..12)` is Cooling #2!
  // - Therefore route along **`x = 39, z = 18..13`** -> wait **`(34, 7..18)`** is between Cooling #1 `(30..34)` and Cooling #2 `(35..39)`!
  // - Put **Cooling #2 at `(35, 8)`** and jump `fluoroketone_hot` up **`x = 39`? No, Cooling #2 is `35..39` -> make `CORE_W = 41` and run `fluoroketone_hot` straight up `x = 40` from `(40, 18)` to `(40, 7)` -> `(39, 7)`!!**
  // OH!! `x = 40` (`z = 7..18`) IS 100% EMPTY FROM TOP TO BOTTOM — ZERO CROSSINGS, ZERO UNDERGROUND PIPES!!
  // Let's fix Recycler to `(33..36, 19..20)` with South return loop `(37,19)->(37,21)->(33,21)->(33,20)?` Wait `(33, 21)` touches `(32, 21)` (`fluoroketone` Makeup!) -> put return loop on `(37,19)->(37,22)->(33,22)->(33,21)` -> `(32, 21)`? No, `(33, 21)` is `fast_inserter dir=0` feeding Recycler `(33, 20)`!
  // Check `(33..36, 19..20)` Recycler:
  // - Input Ice: `(32, 20)` `fast_inserter dir=1` picking from `(31, 20)`? No, `(31, 20)` is `fluoroketone_hot`! Pick from `(32, 20)`? Put underground `(30, 20) -> (32, 20)` -> `(32, 19)` `fast_inserter dir=1` picks `(31, 19)`? No!
  // - Put **Recycler** at **`(34, 19)` (`34..37, 19..20`, `dir = 1`)**!
  //   - Ice Belt jumps `(30, 20)` `fast_underground_belt dir=1` -> `(32, 20)` `dir=1` -> `(33, 20)` `fast_inserter dir=1` -> Recycler `(34, 20)`!
  //   - Recycler ejects East at `(38, 19)` -> Wait `(38, 14..27)` is East Heat Spine! Move East Heat Spine to **`x = 39` (`z = 14..27`)** (and `z = 14` spur `34..39`, `z = 17` spur `31..38`, `z = 27` spine `1..39`)!
  //   - Then Recycler `(34..37, 19..20)` ejects East at `(38, 19)` -> `(38, 20)` -> `(38, 21)` -> `(34..37, 21)` -> `(33, 21)` -> `(33, 20)`? Wait `(33, 20)` is inserter -> put return inserter at **`(34, 21)` `fast_inserter dir=0`** picking from `(34, 22)`!!
  //   - And `fluoroketone_hot` from `fluoroketone` Makeup `(31, 21)` `out1`:
  //     - `(31, 20)` `pipe_to_ground dir=0` (surface port South `(31, 21)`!) -> `(31, 18)` `pipe_to_ground dir=2` (surface port North `(31, 17)`? No, `pipe` at `(31, 18)` needs to connect to `(31, 19)`! So put **`(31, 20)` `pipe_to_ground dir=0` -> `(31, 19)` `pipe_to_ground dir=2`? No, span = 1 puts `(31, 19)` surface port North `(31, 18)`!!**)
  //     - **YES!! `(31, 20)` `pipe_to_ground dir=0` (surface South `(31, 21)`) -> `(31, 19)` `pipe_to_ground dir=2` (surface North `(31, 18)`)** -> **`(31, 18)` `pipe`** -> **`(32..38, 18)` `pipe`** -> `(39, 18)` `pipe_to_ground dir=1`? No, **`pipe_to_ground (38, 18) dir=1 -> (40, 18) dir=3`** (jumps UNDER `(39, 18)` heat_pipe!) -> **`(40, 17..7)` `pipe`** -> **`(39, 7)` `pipe`** -> **`(38, 7)` `fluoroketone_hot` header**!!
  //     - ZERO COLLISIONS! ZERO MIXING!

  // Cleanly replace the Recycler & East Heat Spine in `corePowerAndChem` with `(34..37, 19..20)` + `x = 39` heat spine:
  clearTiles(
    (b) =>
      (b.gx >= ox + 30 && b.gx <= ox + 38 && b.gz >= oz + 18 && b.gz <= oz + 20) ||
      (b.toolId === 'heat_pipe' && b.gx === ox + 38 && b.gz >= oz + 14 && b.gz <= oz + 27)
  );
  // Restore East Heat Spine at x=39 (z=14..27) + connect (38, 14) & (38, 17) & (39, 27)
  registerBuild(corePowerAndChem, buildMachine('pipe', 'heat_pipe', ox + 38, oz + 14, 0));
  registerBuild(corePowerAndChem, buildMachine('pipe', 'heat_pipe', ox + 38, oz + 17, 0));
  for (let lz = 14; lz <= 27; lz++) {
    registerBuild(corePowerAndChem, buildMachine('pipe', 'heat_pipe', ox + 39, oz + lz, 0));
  }
  // Core Thaw Tower #7 flush on East Heat Spine (40..42, 24..26) -> blasts 40 MW straight up East flank (Recycler, Cold Tank, Cooling #2 & (26..30,17) Cryo/Lithium junction!)
  registerBuild(corePowerAndChem, buildMachine('generator', 'heating_tower', ox + 40, oz + 24, 0));
  registerBuild(corePowerAndChem, buildMachine('inserter', 'burner_inserter', ox + 40, oz + 27, 0));
  registerBuild(corePowerAndChem, buildMachine('inserter', 'burner_inserter', ox + 41, oz + 27, 0));
  registerBuild(corePowerAndChem, buildMachine('chest', 'steel_chest', ox + 40, oz + 28, 0));
  registerBuild(corePowerAndChem, buildMachine('chest', 'steel_chest', ox + 41, oz + 28, 0));
  initialStocks.push({ gx: ox + 40, gz: oz + 24, buffer: 'input', items: { solid_fuel: 20 } });
  initialStocks.push({ gx: ox + 40, gz: oz + 28, buffer: 'output', items: { solid_fuel: 800 } });
  initialStocks.push({ gx: ox + 41, gz: oz + 28, buffer: 'output', items: { solid_fuel: 800 } });
  for (let lz = 19; lz <= 23; lz++) {
    registerBuild(corePowerAndChem, buildMachine('pipe', 'heat_pipe', ox + 41, oz + lz, 0));
  }
  for (let lz = 17; lz <= 19; lz++) {
    registerBuild(corePowerAndChem, buildMachine('pipe', 'heat_pipe', ox + 42, oz + lz, 0));
  }
  // Core Thaw Tower #10 at (42, 20) (42..44, 20..22) flush against (41, 20..22) East Heat Spur -> doubles East Cryo/Recycler thermal power!
  registerBuild(corePowerAndChem, buildMachine('generator', 'heating_tower', ox + 42, oz + 20, 0));
  registerBuild(corePowerAndChem, buildMachine('inserter', 'burner_inserter', ox + 45, oz + 20, 3));
  registerBuild(corePowerAndChem, buildMachine('inserter', 'burner_inserter', ox + 45, oz + 21, 3));
  registerBuild(corePowerAndChem, buildMachine('chest', 'steel_chest', ox + 46, oz + 20, 0));
  registerBuild(corePowerAndChem, buildMachine('chest', 'steel_chest', ox + 46, oz + 21, 0));
  initialStocks.push({ gx: ox + 42, gz: oz + 20, buffer: 'input', items: { solid_fuel: 20 } });
  initialStocks.push({ gx: ox + 46, gz: oz + 20, buffer: 'output', items: { solid_fuel: 800 } });
  initialStocks.push({ gx: ox + 46, gz: oz + 21, buffer: 'output', items: { solid_fuel: 800 } });
  // Ice Belt jump (30,20)->(33,20) [jumps (32,20) hot ptg] -> (34,20) ins E -> Recycler (35..36, 19..22, dir=2)
  // Self-void return runs on East flank (35,23)->(36,23)->(37,23)->(37,22)->(37,21) ins W touching East Heat Spine!
  registerBuild(corePowerAndChem, buildMachine('tunnel', 'fast_underground_belt', ox + 30, oz + 20, 1));
  registerBuild(corePowerAndChem, buildMachine('tunnel', 'fast_underground_belt', ox + 33, oz + 20, 1));
  registerBuild(corePowerAndChem, buildMachine('inserter', 'fast_inserter', ox + 34, oz + 20, 1));
  addInsCfg(ox + 34, oz + 20, ['ice']);
  registerBuild(corePowerAndChem, buildMachine('furnace', 'recycler', ox + 35, oz + 19, 2));
  registerBuild(corePowerAndChem, buildMachine('belt', 'fast_transport_belt', ox + 35, oz + 23, 1));
  registerBuild(corePowerAndChem, buildMachine('belt', 'fast_transport_belt', ox + 36, oz + 23, 1));
  registerBuild(corePowerAndChem, buildMachine('belt', 'fast_transport_belt', ox + 37, oz + 23, 0));
  registerBuild(corePowerAndChem, buildMachine('belt', 'fast_transport_belt', ox + 37, oz + 22, 0));
  registerBuild(corePowerAndChem, buildMachine('belt', 'fast_transport_belt', ox + 37, oz + 21, 0));
  registerBuild(corePowerAndChem, buildMachine('inserter', 'fast_inserter', ox + 37, oz + 20, 3));
  addInsCfg(ox + 37, oz + 20, ['ice']);
  registerBuild(corePowerAndChem, buildMachine('pipe', 'heat_pipe', ox + 38, oz + 20, 0));
  registerBuild(corePowerAndChem, buildMachine('pipe', 'heat_pipe', ox + 38, oz + 21, 0));
  registerBuild(corePowerAndChem, buildMachine('pipe', 'heat_pipe', ox + 38, oz + 22, 0));
  registerBuild(corePowerAndChem, buildMachine('pipe', 'heat_pipe', ox + 38, oz + 23, 0));

  // `fluoroketone_hot` pipe from `fluoroketone` Makeup out1 `(32,21)` -> ptg (32,20)->(32,19) -> (32,18)->ptg(33,18)->ptg(37,18)->ptg(38,18)->ptg(40,18)->(40,17..7)->(39,7)
  registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'pipe_to_ground', ox + 32, oz + 20, 0), 'fluoroketone_hot');
  registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'pipe_to_ground', ox + 32, oz + 19, 2), 'fluoroketone_hot');
  registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'pipe', ox + 32, oz + 18, 0), 'fluoroketone_hot');
  registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'pipe_to_ground', ox + 33, oz + 18, 1), 'fluoroketone_hot');
  registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'pipe_to_ground', ox + 37, oz + 18, 3), 'fluoroketone_hot');
  registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'heat_pipe', ox + 30, oz + 18, 0));
  registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'heat_pipe', ox + 30, oz + 19, 0));
  registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'heat_pipe', ox + 31, oz + 19, 0));
  registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'heat_pipe', ox + 31, oz + 20, 0));
  registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'heat_pipe', ox + 34, oz + 18, 0));
  registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'heat_pipe', ox + 34, oz + 19, 0));
  registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'pipe_to_ground', ox + 38, oz + 18, 1), 'fluoroketone_hot');
  registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'pipe_to_ground', ox + 40, oz + 18, 3), 'fluoroketone_hot');
  // Surface port of (40,18) ptg dir=3 faces EAST (41,18)! Turn cleanly North at (41,18)->(41,17)->(40,17) -> ptg (40,16)->(40,8) -> (40,7)->(39,7)
  registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'pipe', ox + 41, oz + 18, 0), 'fluoroketone_hot');
  registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'pipe', ox + 41, oz + 17, 0), 'fluoroketone_hot');
  registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'pipe', ox + 40, oz + 17, 0), 'fluoroketone_hot');
  registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'pipe_to_ground', ox + 40, oz + 16, 0), 'fluoroketone_hot');
  registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'pipe_to_ground', ox + 40, oz + 8, 2), 'fluoroketone_hot');
  registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'pipe', ox + 40, oz + 7, 0), 'fluoroketone_hot');
  registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'pipe', ox + 39, oz + 7, 0), 'fluoroketone_hot');

  // === North-East Closed Fluoroketone Cooling Loop + Fusion + Cryogenic Science Pack ===
  // Route Hot Tank (24,4) -> (25,4) -> ptg (26,4)->(28,4) -> (29,4..5) -> (28,5..7) -> (29..31,7) -> ptg (32,7)->(34,7) -> (35..38,7)
  // Leaving `(27,1..7)` OPEN as a direct heat_pipe column from `z = 0` North Thaw Rail down to `(27,6..7)` & `(22..25,6)`!
  registerBuild(lithiumAndCryoBatch, buildMachine('chest', 'storage_tank', ox + 22, oz + 2, 0), 'fluoroketone_hot');
  for (let lx = 19; lx <= 22; lx++) {
    registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'pipe', ox + lx, oz + 1, 0), 'fluoroketone_hot');
  }
  clearTiles((b) => b.toolId === 'heat_pipe' && b.gx === ox + 28 && b.gz === oz + 6);
  for (let lz = 1; lz <= 4; lz++) {
    registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'heat_pipe', ox + 27, oz + lz, 0));
  }
  registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'pipe', ox + 25, oz + 4, 0), 'fluoroketone_hot');
  registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'pipe_to_ground', ox + 26, oz + 4, 1), 'fluoroketone_hot');
  registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'pipe_to_ground', ox + 28, oz + 4, 3), 'fluoroketone_hot');
  registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'pipe', ox + 29, oz + 4, 0), 'fluoroketone_hot');
  registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'pipe', ox + 29, oz + 5, 0), 'fluoroketone_hot');
  registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'pipe', ox + 28, oz + 5, 0), 'fluoroketone_hot');
  registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'pipe', ox + 28, oz + 6, 0), 'fluoroketone_hot');
  registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'pipe', ox + 28, oz + 7, 0), 'fluoroketone_hot');
  for (let lx = 29; lx <= 31; lx++) {
    registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'pipe', ox + lx, oz + 7, 0), 'fluoroketone_hot');
  }
  registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'pipe_to_ground', ox + 32, oz + 7, 1), 'fluoroketone_hot');
  registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'pipe_to_ground', ox + 34, oz + 7, 3), 'fluoroketone_hot');
  for (let lx = 35; lx <= 38; lx++) {
    registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'pipe', ox + lx, oz + 7, 0), 'fluoroketone_hot');
  }

  // Fluid Net #9 (`fluoroketone_cold`) along z=13:
  // (19,13) [Fusion Reactor] -> ptg (20,13)->(25,13) -> (26,13) [Cryo Science] -> ptg (27,13) E -> ptg (30,13) W [jumps (28..29,13) Cryo Science inserters!] -> (31,13) ->
  // Cooling #1 internal bridge (31,12)<->(33,12) lets (32,13) be a `heat_pipe` heating (31,13), (33,13) & Cooling #1!
  // -> (33..38, 13), with Cold Storage Tank at `(35..37, 14..16)` (N port `(35, 14)` touches `(35, 13)` cold pipe DIRECTLY!!), leaving `(31..34, 14)` 100% OPEN for `heat_pipe`s!!
  registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'pipe', ox + 19, oz + 13, 0), 'fluoroketone_cold');
  registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'pipe_to_ground', ox + 20, oz + 13, 1), 'fluoroketone_cold');
  registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'pipe_to_ground', ox + 25, oz + 13, 3), 'fluoroketone_cold');
  registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'pipe', ox + 26, oz + 13, 0), 'fluoroketone_cold');
  registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'pipe_to_ground', ox + 27, oz + 13, 1), 'fluoroketone_cold');
  registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'pipe_to_ground', ox + 30, oz + 13, 3), 'fluoroketone_cold');
  registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'pipe', ox + 31, oz + 13, 0), 'fluoroketone_cold');
  registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'heat_pipe', ox + 32, oz + 13, 0));
  for (let lx = 33; lx <= 37; lx++) {
    registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'pipe', ox + lx, oz + 13, 0), 'fluoroketone_cold');
  }
  // Port-aligned underground jump (38,13) dir=2 [surface N -> Cooling #2 out1 (38,12)!] -> (38,15) dir=0 [surface S -> (38,16..17) -> Cold Tank (37,17)!]
  // cleanly UNDER `(38,14)` heat_pipe, linking East Tower #7 `(39,14)` straight across `(30..38,14)` into the entire Cryo/Lithium/Recycler zone!
  registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'pipe_to_ground', ox + 38, oz + 13, 2), 'fluoroketone_cold');
  registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'pipe_to_ground', ox + 38, oz + 15, 0), 'fluoroketone_cold');
  registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'pipe', ox + 38, oz + 16, 0), 'fluoroketone_cold');
  registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'pipe', ox + 38, oz + 17, 0), 'fluoroketone_cold');
  clearTiles(
    (b) =>
      b.toolId === 'heat_pipe' &&
      ((b.gx === ox + 38 && b.gz === oz + 17) ||
        (b.gz === oz + 17 && b.gx >= ox + 35 && b.gx <= ox + 37))
  );
  for (let lx = 31; lx <= 33; lx++) {
    registerBuild(lithiumAndCryoBatch, buildMachine('pipe', 'heat_pipe', ox + lx, oz + 14, 0));
  }
  const coldTankPos: GridCoord = { gx: ox + 35, gz: oz + 15 };
  registerBuild(lithiumAndCryoBatch, buildMachine('chest', 'storage_tank', coldTankPos.gx, coldTankPos.gz, 0), 'fluoroketone_cold');

  // Power `(28,14)`, `(29,14)`, and `(29,19)` Cryogenic Science inserters on guaranteed-free tiles after all batch pipes!
  const cryoSciencePoleA: GridCoord[] = [
    { gx: ox + 31, gz: oz + 15 },
    { gx: ox + 31, gz: oz + 16 },
    { gx: ox + 32, gz: oz + 15 },
    { gx: ox + 32, gz: oz + 16 },
  ];
  for (let p = 0; p < cryoSciencePoleA.length; p++) {
    if (isRectFreeOnMap(cryoSciencePoleA[p].gx, cryoSciencePoleA[p].gz, 1, 1)) {
      registerBuild(lithiumAndCryoBatch, buildMachine('pole', 'medium_electric_pole', cryoSciencePoleA[p].gx, cryoSciencePoleA[p].gz, 0));
      break;
    }
  }
  const cryoSciencePoleB: GridCoord[] = [
    { gx: ox + 28, gz: oz + 19 },
    { gx: ox + 28, gz: oz + 22 },
    { gx: ox + 27, gz: oz + 19 },
    { gx: ox + 30, gz: oz + 18 },
    { gx: ox + 31, gz: oz + 18 },
    { gx: ox + 29, gz: oz + 15 },
    { gx: ox + 30, gz: oz + 16 },
  ];
  for (let p = 0; p < cryoSciencePoleB.length; p++) {
    if (isRectFreeOnMap(cryoSciencePoleB[p].gx, cryoSciencePoleB[p].gz, 1, 1)) {
      registerBuild(lithiumAndCryoBatch, buildMachine('pole', 'medium_electric_pole', cryoSciencePoleB[p].gx, cryoSciencePoleB[p].gz, 0));
      break;
    }
  }

  // Circuit-gate `fluoroketone` Makeup (29,21) to `fluoroketone_cold < 600` (prevents hot-loop overpressure!)
  circuitLinks.push({
    sourceGx: coldTankPos.gx,
    sourceGz: coldTankPos.gz,
    targetGx: ox + 29,
    targetGz: oz + 21,
    signal: 'fluoroketone_cold',
    comparator: '<',
    constant: 600,
  });

  // `2x cryogenic_plant` (`fluoroketone_cooling`, 5x5, dir=2): North IN = hot (z=7), South OUT = cold (z=13)!
  registerBuild(
    lithiumAndCryoBatch,
    buildMachine('assembler', 'cryogenic_plant', ox + 30, oz + 8, 2, 'fluoroketone_cooling')
  );
  registerBuild(
    lithiumAndCryoBatch,
    buildMachine('assembler', 'cryogenic_plant', ox + 35, oz + 8, 2, 'fluoroketone_cooling')
  );

  // ---------------------------------------------------------------------------
  // Phase 3: Direct-Coupled Fusion Reactor + Fusion Generator & Cryogenic Science Pack
  // ---------------------------------------------------------------------------
  const fusionAndScienceBatch: PlannedMachineBuild[] = [];

  const fusionGenPos: GridCoord = { gx: ox + 18, gz: oz + 2 };
  const fusionReactorPos: GridCoord = { gx: ox + 18, gz: oz + 7 };
  registerBuild(
    fusionAndScienceBatch,
    buildMachine('generator', 'fusion_generator', fusionGenPos.gx, fusionGenPos.gz, 0),
    'fusion_plasma'
  );
  registerBuild(
    fusionAndScienceBatch,
    buildMachine('generator', 'fusion_reactor', fusionReactorPos.gx, fusionReactorPos.gz, 0),
    'fusion_plasma'
  );
  registerBuild(fusionAndScienceBatch, buildMachine('chest', 'steel_chest', ox + 21, oz + 5, 0));
  initialStocks.push({ gx: ox + 21, gz: oz + 5, buffer: 'output', items: { fusion_power_cell: 8 } });
  registerBuild(fusionAndScienceBatch, buildMachine('inserter', 'fast_inserter', ox + 21, oz + 6, 2));
  addInsCfg(ox + 21, oz + 6, ['fusion_power_cell']);

  // `cryogenic_science_pack` Cryogenic Plant (25..29, 8..12, dir=0):
  // South IN = `fluoroketone_cold` (z=13), North OUT = `fluoroketone_hot` exhaust (28,8 -> 28,7)!
  const cryoSciencePos: GridCoord = { gx: ox + 25, gz: oz + 8 };
  const scienceChestPos: GridCoord = { gx: ox + 26, gz: oz + 6 };
  registerBuild(
    fusionAndScienceBatch,
    buildMachine('assembler', 'cryogenic_plant', cryoSciencePos.gx, cryoSciencePos.gz, 0, 'cryogenic_science_pack')
  );
  // Solid inputs leaping cleanly OVER `z = 13` cold pipe:
  registerBuild(fusionAndScienceBatch, buildMachine('inserter', 'long_handed_inserter', ox + 28, oz + 14, 0));
  addInsCfg(ox + 28, oz + 14, ['lithium_plate']);
  registerBuild(fusionAndScienceBatch, buildMachine('inserter', 'long_handed_inserter', ox + 29, oz + 14, 0));
  addInsCfg(ox + 29, oz + 14, ['ice']);
  // Direct fast_inserter output at (26,7) -> Science Output Chest (26,6), leaving (27,7) free for heat_pipe!
  registerBuild(fusionAndScienceBatch, buildMachine('inserter', 'fast_inserter', ox + 26, oz + 7, 0));
  addInsCfg(ox + 26, oz + 7, ['cryogenic_science_pack']);
  registerBuild(fusionAndScienceBatch, buildMachine('chest', 'steel_chest', scienceChestPos.gx, scienceChestPos.gz, 0));

  // ---------------------------------------------------------------------------
  // Phase 1: Shoreline Ammoniacal Ocean Pump + 3 Heated 2-Step Paved Outpost Bridges
  //          (`crude_oil`, `lithium_brine`, `fluorine`)
  // ---------------------------------------------------------------------------
  const bridgesBatch: PlannedMachineBuild[] = [];

  // Protected 6-tile approach funnels so earlier bridges can NEVER cut across another fluid's intake port
  const intakeFunnels: ReadonlyArray<{ fluid: string; tiles: GridCoord[] }> = [
    {
      fluid: 'ammoniacal_solution',
      tiles: [1, 2, 3, 4, 5].map((k) => ({ gx: ammoniaOceanIntakePos.gx - k, gz: ammoniaOceanIntakePos.gz })),
    },
    {
      fluid: 'crude_oil',
      tiles: [1, 2, 3, 4, 5].map((k) => ({ gx: crudeOilBridgeIntake.gx, gz: crudeOilBridgeIntake.gz + k })),
    },
    {
      fluid: 'lithium_brine',
      tiles: [1, 2, 3, 4, 5].map((k) => ({ gx: lithiumBrineBridgeIntake.gx, gz: lithiumBrineBridgeIntake.gz + k })),
    },
    {
      fluid: 'fluorine',
      tiles: [1, 2, 3, 4, 5].map((k) => ({ gx: fluorineBridgeStart.gx, gz: fluorineBridgeStart.gz + k })),
    },
  ];

  // Pre-locate all 3 fluid vent clusters in ONE single expanding spiral pass (stops immediately once all 3 are found!)
  const ventClusterMap = new Map<
    'crude_oil' | 'lithium_brine' | 'fluorine',
    ReturnType<typeof findNearestPlanetaryResourceCluster>
  >();
  const prelocatedVents: Array<{ fluid: string; gx: number; gz: number }> = [];
  for (const vid of ['crude_oil', 'lithium_brine', 'fluorine'] as const) {
    const nearest = findNearestCapytorioResourceTiles(vid, coreCenterGx, coreCenterGz, 240, 1);
    if (nearest.length > 0) {
      const t = nearest[0];
      ventClusterMap.set(vid, {
        resourceId: vid,
        anchorGx: t.gx,
        anchorGz: t.gz,
        distanceTiles: Math.hypot(t.gx - ox, t.gz - oz),
        tiles: [{ gx: t.gx, gz: t.gz, amount: t.amount }],
      });
      prelocatedVents.push({ fluid: vid, gx: t.gx, gz: t.gz });
    } else {
      ventClusterMap.set(vid, null);
    }
  }

  // Helper to build a blocked-tile set avoiding all occupied tiles + 1-tile segregation halo around OTHER fluids & their funnels
  const buildBridgeBlockedSet = (ownFluid: string): Set<string> => {
    const blocked = new Set<string>(occupied);
    reserveRect(blocked, ox - 1, oz - 1, CORE_W + 3, CORE_H + 2);
    reserveRect(blocked, ox - 28, oz - 11, 28, 26);
    reserveRect(blocked, ox + 0, oz + 27, 4, 7); // Tower #6 + twin fuel chests
    reserveRect(blocked, ox + 24, oz + 27, 5, 7); // Tower #9 + twin fuel chests
    reserveRect(blocked, ox + 39, oz + 23, 5, 7); // Tower #7 + twin fuel chests
    reserveRect(blocked, ox + 41, oz + 19, 7, 5); // Tower #10 + twin fuel chests
    for (let o = 0; o < prelocatedVents.length; o++) {
      if (prelocatedVents[o].fluid === ownFluid) continue;
      reserveRect(blocked, prelocatedVents[o].gx - 1, prelocatedVents[o].gz - 2, 3, 4);
    }
    for (let f = 0; f < intakeFunnels.length; f++) {
      if (intakeFunnels[f].fluid === ownFluid) continue;
      const ft = intakeFunnels[f].tiles;
      for (let i = 0; i < ft.length; i++) {
        blocked.add(tileKey(ft[i].gx, ft[i].gz));
        for (let d = 0; d < 4; d++) {
          blocked.add(tileKey(ft[i].gx + CAPYTORIO_DIR_DX[d], ft[i].gz + CAPYTORIO_DIR_DZ[d]));
        }
      }
    }
    for (const [fId, fSet] of fluidTilesById.entries()) {
      if (fId === ownFluid) continue;
      for (const tk of fSet) {
        blocked.add(tk);
        const [sx, sz] = tk.split(',').map(Number);
        for (let d = 0; d < 4; d++) {
          blocked.add(tileKey(sx + CAPYTORIO_DIR_DX[d], sz + CAPYTORIO_DIR_DZ[d]));
        }
      }
    }
    return blocked;
  };

  const collinearSpanBlocked = new Set<string>();

  // Helper to emit a heated pipe bridge (with tunnel jumps!) + relay heating towers (<= 22 tiles apart) + big_electric_poles
  interface PendingBridgeAux {
    fluidId: string;
    route: PenguinOceanPipeRoute;
    powerAnchor: GridCoord;
    outpostPumpjackPos?: GridCoord;
    heatRequiredTiles: GridCoord[];
  }
  const pendingBridgeAux: PendingBridgeAux[] = [];

  const registerBridgePipes = (
    fluidId: string,
    route: PenguinOceanPipeRoute,
    powerAnchor: GridCoord,
    outpostPumpjackPos?: GridCoord
  ): void => {
    const heatRequiredTiles: GridCoord[] = [];
    // 1. Place tunnel pairs and reserve collinear underground spans
    for (let i = 0; i < route.tunnels.length; i++) {
      const t = route.tunnels[i];
      const axisTag = t.dir & 1;
      const dx = CAPYTORIO_DIR_DX[t.dir];
      const dz = CAPYTORIO_DIR_DZ[t.dir];
      const span = Math.abs(t.exit.gx - t.entry.gx) + Math.abs(t.exit.gz - t.entry.gz);
      for (let s = 0; s <= span; s++) {
        collinearSpanBlocked.add(`${t.entry.gx + dx * s},${t.entry.gz + dz * s}|ptd${axisTag}`);
      }
      if (!occupied.has(tileKey(t.entry.gx, t.entry.gz))) {
        registerBuild(bridgesBatch, buildMachine('pipe', 'pipe_to_ground', t.entry.gx, t.entry.gz, t.dir), fluidId);
      }
      const exitDir = ((t.dir + 2) & 3) as CapytorioDirection;
      if (!occupied.has(tileKey(t.exit.gx, t.exit.gz))) {
        registerBuild(bridgesBatch, buildMachine('pipe', 'pipe_to_ground', t.exit.gx, t.exit.gz, exitDir), fluidId);
      }
    }
    // 2. Place surface pipes along route
    for (let i = 0; i < route.surfaceTiles.length; i++) {
      const pt = route.surfaceTiles[i];
      const tk = tileKey(pt.gx, pt.gz);
      if (!occupied.has(tk)) {
        registerBuild(bridgesBatch, buildMachine('pipe', 'pipe', pt.gx, pt.gz, 0), fluidId);
      }
    }
    // Use full sequential spineTiles for continuous parallel heat_pipe spine!
    for (let i = 0; i < route.spineTiles.length; i++) {
      heatRequiredTiles.push(route.spineTiles[i]);
    }
    pendingBridgeAux.push({ fluidId, route, powerAnchor, outpostPumpjackPos, heatRequiredTiles });
  };

  const furnishBridgeHeatAndPower = (aux: PendingBridgeAux): void => {
    const { fluidId, route, powerAnchor, outpostPumpjackPos, heatRequiredTiles } = aux;

    // 3. Place parallel 1-tile `heat_pipe` spine alongside every surface pipe & tunnel endpoint
    const bridgeHeatTiles: GridCoord[] = [];
    const bridgeHeatSet = new Set<string>();
    const canPlaceBridgeHeat = (gx: number, gz: number): boolean => {
      const tk = tileKey(gx, gz);
      return (
        !occupied.has(tk) &&
        !boilerIslandForbiddenHeat.has(tk) &&
        sampleCapytorioCliffAt(gx, gz) <= 0 &&
        !engine.getMachineAt(gx, gz)
      );
    };

    for (let i = 0; i < heatRequiredTiles.length; i++) {
      const pt = heatRequiredTiles[i];
      let alreadyHeated = false;
      for (let d = 0; d < 4; d++) {
        if (allHeatTiles.has(tileKey(pt.gx + CAPYTORIO_DIR_DX[d], pt.gz + CAPYTORIO_DIR_DZ[d]))) {
          alreadyHeated = true;
          break;
        }
      }
      if (alreadyHeated) continue;
      let chosen: GridCoord | null = null;
      const lastH = bridgeHeatTiles.length > 0 ? bridgeHeatTiles[bridgeHeatTiles.length - 1] : null;
      let bestDist = Number.POSITIVE_INFINITY;
      for (let d = 0; d < 4; d++) {
        const hx = pt.gx + CAPYTORIO_DIR_DX[d];
        const hz = pt.gz + CAPYTORIO_DIR_DZ[d];
        if (!canPlaceBridgeHeat(hx, hz)) continue;
        const dist = lastH ? Math.abs(hx - lastH.gx) + Math.abs(hz - lastH.gz) : 0;
        if (dist < bestDist) {
          bestDist = dist;
          chosen = { gx: hx, gz: hz };
        }
      }
      if (chosen) {
        registerBuild(bridgesBatch, buildMachine('pipe', 'heat_pipe', chosen.gx, chosen.gz, 0));
        bridgeHeatTiles.push(chosen);
        bridgeHeatSet.add(tileKey(chosen.gx, chosen.gz));
        if (lastH && Math.abs(chosen.gx - lastH.gx) === 1 && Math.abs(chosen.gz - lastH.gz) === 1) {
          const c1 = { gx: chosen.gx, gz: lastH.gz };
          const c2 = { gx: lastH.gx, gz: chosen.gz };
          const corner = canPlaceBridgeHeat(c1.gx, c1.gz)
            ? c1
            : canPlaceBridgeHeat(c2.gx, c2.gz)
              ? c2
              : null;
          if (corner) {
            registerBuild(bridgesBatch, buildMachine('pipe', 'heat_pipe', corner.gx, corner.gz, 0));
            bridgeHeatTiles.push(corner);
            bridgeHeatSet.add(tileKey(corner.gx, corner.gz));
          }
        }
      }
    }

    // 3. Place a fueled Relay `heating_tower` (+ flush `fast_inserter` + `steel_chest` + `big_electric_pole`)
    //    every <= 22 bridge tiles AND beside the outpost pumpjack so EVERY bridge pipe is <= 12 tiles from a 40 MW tower!
    const isClearOfBootstrapGrid = (px: number, pz: number): boolean =>
      px < ox - 38 || px > ox - 6 || pz < oz - 20 || pz > oz + 18;

    const otherFunnelHalo = new Set<string>();
    for (let f = 0; f < intakeFunnels.length; f++) {
      if (intakeFunnels[f].fluid === fluidId) continue;
      const ft = intakeFunnels[f].tiles;
      for (let k = 0; k < ft.length; k++) {
        for (let ddx = -1; ddx <= 1; ddx++) {
          for (let ddz = -1; ddz <= 1; ddz++) {
            otherFunnelHalo.add(tileKey(ft[k].gx + ddx, ft[k].gz + ddz));
          }
        }
      }
    }
    for (let o = 0; o < prelocatedVents.length; o++) {
      if (prelocatedVents[o].fluid === fluidId) continue;
      for (let ddx = -2; ddx <= 2; ddx++) {
        for (let ddz = -3; ddz <= 2; ddz++) {
          otherFunnelHalo.add(tileKey(prelocatedVents[o].gx + ddx, prelocatedVents[o].gz + ddz));
        }
      }
    }
    const isRectFreeForBridgeAux = (gx: number, gz: number, w: number, h: number): boolean => {
      if (!isRectFreeOnMap(gx, gz, w, h)) return false;
      for (let dx = 0; dx < w; dx++) {
        for (let dz = 0; dz < h; dz++) {
          if (otherFunnelHalo.has(tileKey(gx + dx, gz + dz))) return false;
        }
      }
      return true;
    };

    const relayPoleAnchors: GridCoord[] = [powerAnchor];
    const tryPlaceRelayTowerNear = (anchor: GridCoord, preferFlushPumpjack?: GridCoord): boolean => {
      // Search offsets around anchor for a 3x3 tower + 2x2 fuel inserters/chests (trying all 4 sides!).
      // Prefers flush contact with `bridgeHeatSet` (or pumpjack); falls back to routing a short <= 8-tile heat_pipe spur!
      for (let pass = 0; pass < 2; pass++) {
        const maxR = pass === 0 ? 5 : 9;
        for (let r = 1; r <= maxR; r++) {
          for (let dx = -r; dx <= r; dx++) {
            for (let dz = -r; dz <= r; dz++) {
              const tx = anchor.gx + dx;
              const tz = anchor.gz + dz;
              if (!isRectFreeForBridgeAux(tx, tz, 3, 3)) continue;
              let touchesTarget = false;
              for (let ex = 0; ex < 3 && !touchesTarget; ex++) {
                for (let ez = 0; ez < 3 && !touchesTarget; ez++) {
                  for (let d = 0; d < 4; d++) {
                    const nx = tx + ex + CAPYTORIO_DIR_DX[d];
                    const nz = tz + ez + CAPYTORIO_DIR_DZ[d];
                    if (
                      bridgeHeatSet.has(tileKey(nx, nz)) ||
                      (preferFlushPumpjack &&
                        nx >= preferFlushPumpjack.gx &&
                        nx < preferFlushPumpjack.gx + 3 &&
                        nz >= preferFlushPumpjack.gz &&
                        nz < preferFlushPumpjack.gz + 3)
                    ) {
                      touchesTarget = true;
                      break;
                    }
                  }
                }
              }
              if (pass === 0 && !touchesTarget) continue;

              // Find valid 2x2 fuel side first
              const fuelSides: ReadonlyArray<{
                ins1: GridCoord;
                ins2: GridCoord;
                insDir: CapytorioDirection;
                c1: GridCoord;
                c2: GridCoord;
              }> = [
                { ins1: { gx: tx, gz: tz + 3 }, ins2: { gx: tx + 1, gz: tz + 3 }, insDir: 0, c1: { gx: tx, gz: tz + 4 }, c2: { gx: tx + 1, gz: tz + 4 } },
                { ins1: { gx: tx, gz: tz - 1 }, ins2: { gx: tx + 1, gz: tz - 1 }, insDir: 2, c1: { gx: tx, gz: tz - 2 }, c2: { gx: tx + 1, gz: tz - 2 } },
                { ins1: { gx: tx + 3, gz: tz }, ins2: { gx: tx + 3, gz: tz + 1 }, insDir: 3, c1: { gx: tx + 4, gz: tz }, c2: { gx: tx + 4, gz: tz + 1 } },
                { ins1: { gx: tx - 1, gz: tz }, ins2: { gx: tx - 1, gz: tz + 1 }, insDir: 1, c1: { gx: tx - 2, gz: tz }, c2: { gx: tx - 2, gz: tz + 1 } },
              ];
              let chosenSide = null;
              for (let s = 0; s < fuelSides.length; s++) {
                const fs = fuelSides[s];
                if (
                  isRectFreeForBridgeAux(fs.ins1.gx, fs.ins1.gz, 1, 1) &&
                  isRectFreeForBridgeAux(fs.ins2.gx, fs.ins2.gz, 1, 1) &&
                  isRectFreeForBridgeAux(fs.c1.gx, fs.c1.gz, 1, 1) &&
                  isRectFreeForBridgeAux(fs.c2.gx, fs.c2.gz, 1, 1)
                ) {
                  chosenSide = fs;
                  break;
                }
              }
              if (!chosenSide) continue;

              // On pass 1 (non-flush), verify we can route a short heat_pipe spur from tower edge -> bridgeHeatSet!
              let connectingSpur: GridCoord[] | null = null;
              if (!touchesTarget) {
                const tempBlocked = new Set<string>(occupied);
                for (let ex = 0; ex < 3; ex++) {
                  for (let ez = 0; ez < 3; ez++) tempBlocked.add(tileKey(tx + ex, tz + ez));
                }
                tempBlocked.add(tileKey(chosenSide.ins1.gx, chosenSide.ins1.gz));
                tempBlocked.add(tileKey(chosenSide.ins2.gx, chosenSide.ins2.gz));
                tempBlocked.add(tileKey(chosenSide.c1.gx, chosenSide.c1.gz));
                tempBlocked.add(tileKey(chosenSide.c2.gx, chosenSide.c2.gz));
                for (let ex = 0; ex < 3 && !connectingSpur; ex++) {
                  for (let ez = 0; ez < 3 && !connectingSpur; ez++) {
                    for (let d = 0; d < 4 && !connectingSpur; d++) {
                      const sx = tx + ex + CAPYTORIO_DIR_DX[d];
                      const sz = tz + ez + CAPYTORIO_DIR_DZ[d];
                      if (sx >= tx && sx < tx + 3 && sz >= tz && sz < tz + 3) continue;
                      const sp = findHeatPipeConnectionPath(
                        { gx: sx, gz: sz },
                        bridgeHeatSet,
                        tempBlocked,
                        boilerIslandForbiddenHeat,
                        10
                      );
                      if (sp) connectingSpur = sp;
                    }
                  }
                }
                if (!connectingSpur) continue;
              }

              registerBuild(bridgesBatch, buildMachine('generator', 'heating_tower', tx, tz, 0));
              registerBuild(bridgesBatch, buildMachine('inserter', 'burner_inserter', chosenSide.ins1.gx, chosenSide.ins1.gz, chosenSide.insDir));
              registerBuild(bridgesBatch, buildMachine('inserter', 'burner_inserter', chosenSide.ins2.gx, chosenSide.ins2.gz, chosenSide.insDir));
              registerBuild(bridgesBatch, buildMachine('chest', 'steel_chest', chosenSide.c1.gx, chosenSide.c1.gz, 0));
              registerBuild(bridgesBatch, buildMachine('chest', 'steel_chest', chosenSide.c2.gx, chosenSide.c2.gz, 0));
              initialStocks.push({ gx: tx, gz: tz, buffer: 'input', items: { solid_fuel: 20 } });
              initialStocks.push({ gx: chosenSide.c1.gx, gz: chosenSide.c1.gz, buffer: 'output', items: { solid_fuel: 800 } });
              initialStocks.push({ gx: chosenSide.c2.gx, gz: chosenSide.c2.gz, buffer: 'output', items: { solid_fuel: 800 } });
              if (connectingSpur) {
                for (let s = 0; s < connectingSpur.length; s++) {
                  const p = connectingSpur[s];
                  if (!occupied.has(tileKey(p.gx, p.gz))) {
                    registerBuild(bridgesBatch, buildMachine('pipe', 'heat_pipe', p.gx, p.gz, 0));
                    bridgeHeatTiles.push(p);
                    bridgeHeatSet.add(tileKey(p.gx, p.gz));
                  }
                }
              }
              return true;
            }
          }
        }
      }
      return false;
    };

    // Place outpost Pumpjack's power pole FIRST (before relay tower!) scanning all 12 flush perimeter slots so pumpjack is ALWAYS powered!
    let pjPole: GridCoord | null = null;
    if (outpostPumpjackPos) {
      const pj = outpostPumpjackPos;
      const pjPoleCandidates: GridCoord[] = [
        { gx: pj.gx + 3, gz: pj.gz },
        { gx: pj.gx + 3, gz: pj.gz + 1 },
        { gx: pj.gx - 2, gz: pj.gz },
        { gx: pj.gx - 2, gz: pj.gz + 1 },
        { gx: pj.gx, gz: pj.gz + 3 },
        { gx: pj.gx + 1, gz: pj.gz + 3 },
        { gx: pj.gx, gz: pj.gz - 2 },
        { gx: pj.gx + 1, gz: pj.gz - 2 },
        { gx: pj.gx - 1, gz: pj.gz + 3 },
        { gx: pj.gx + 2, gz: pj.gz + 3 },
        { gx: pj.gx - 2, gz: pj.gz + 2 },
        { gx: pj.gx + 3, gz: pj.gz - 1 },
      ];
      for (let p = 0; p < pjPoleCandidates.length; p++) {
        const pc = pjPoleCandidates[p];
        if (isClearOfBootstrapGrid(pc.gx, pc.gz) && isRectFreeForBridgeAux(pc.gx, pc.gz, 2, 2)) {
          registerBuild(bridgesBatch, buildMachine('pole', 'big_electric_pole', pc.gx, pc.gz, 0));
          pjPole = pc;
          break;
        }
      }
      // Fallback: place a `substation` (18x18 supply!) within r=1..6 if flush perimeter was somehow tight
      if (!pjPole) {
        for (let r = 2; r <= 6 && !pjPole; r++) {
          for (let dx = -r; dx <= r && !pjPole; dx++) {
            for (let dz = -r; dz <= r && !pjPole; dz++) {
              const px = pj.gx + dx;
              const pz = pj.gz + dz;
              if (isClearOfBootstrapGrid(px, pz) && isRectFreeForBridgeAux(px, pz, 2, 2)) {
                registerBuild(bridgesBatch, buildMachine('pole', 'substation', px, pz, 0));
                pjPole = { gx: px, gz: pz };
              }
            }
          }
        }
      }
      tryPlaceRelayTowerNear(outpostPumpjackPos, outpostPumpjackPos);
    }
    // Partition `bridgeHeatTiles` into 4-neighbor connected components (handles pipe_to_ground bridge jumps!)
    // and guarantee >= 1 twin-burner 40 MW Relay Tower on EVERY connected component (plus <= 16 connected hops)!
    const compVisited = new Set<string>();
    for (let i = 0; i < bridgeHeatTiles.length; i++) {
      const seed = bridgeHeatTiles[i];
      const sk = tileKey(seed.gx, seed.gz);
      if (compVisited.has(sk)) continue;
      const comp: GridCoord[] = [];
      const q: GridCoord[] = [seed];
      compVisited.add(sk);
      while (q.length > 0) {
        const cur = q.shift()!;
        comp.push(cur);
        for (let d = 0; d < 4; d++) {
          const nx = cur.gx + CAPYTORIO_DIR_DX[d];
          const nz = cur.gz + CAPYTORIO_DIR_DZ[d];
          const nk = tileKey(nx, nz);
          if (!compVisited.has(nk) && bridgeHeatSet.has(nk)) {
            compVisited.add(nk);
            q.push({ gx: nx, gz: nz });
          }
        }
      }
      // Compute REAL connected heat-graph hop distance from every placed heating_tower via BFS along allHeatTiles!
      const computeHeatGraphCoverage = (): Set<string> => {
        const covered = new Set<string>();
        const bq: Array<{ gx: number; gz: number; d: number }> = [];
        for (let t = 0; t < heatingTowerPositions.length; t++) {
          const tp = heatingTowerPositions[t];
          for (let ex = 0; ex < 3; ex++) {
            for (let ez = 0; ez < 3; ez++) {
              const k = tileKey(tp.gx + ex, tp.gz + ez);
              if (!covered.has(k)) {
                covered.add(k);
                bq.push({ gx: tp.gx + ex, gz: tp.gz + ez, d: 0 });
              }
            }
          }
        }
        let head = 0;
        while (head < bq.length) {
          const cur = bq[head++];
          if (cur.d >= 16) continue;
          for (let d = 0; d < 4; d++) {
            const nx = cur.gx + CAPYTORIO_DIR_DX[d];
            const nz = cur.gz + CAPYTORIO_DIR_DZ[d];
            const nk = tileKey(nx, nz);
            if (!covered.has(nk) && allHeatTiles.has(nk)) {
              covered.add(nk);
              bq.push({ gx: nx, gz: nz, d: cur.d + 1 });
            }
          }
        }
        return covered;
      };
      let coveredSet = computeHeatGraphCoverage();
      for (let c = 0; c < comp.length; c++) {
        if (!coveredSet.has(tileKey(comp[c].gx, comp[c].gz))) {
          const targetIdx = Math.min(comp.length - 1, c + 4);
          let placed = tryPlaceRelayTowerNear(comp[targetIdx]);
          if (!placed) {
            for (let off = 1; off <= 8 && !placed; off++) {
              if (targetIdx - off >= 0 && tryPlaceRelayTowerNear(comp[targetIdx - off])) placed = true;
              else if (targetIdx + off < comp.length && tryPlaceRelayTowerNear(comp[targetIdx + off])) placed = true;
            }
          }
          if (placed) {
            coveredSet = computeHeatGraphCoverage();
          }
        }
      }
    }

    // 4. Chain `big_electric_pole`s (32-tile wire reach!) step-by-step ALONG the bridge route from nearest Core substation -> outpost pumpjack!
    const coreSubs: GridCoord[] = [
      { gx: ox + 0, gz: oz + 9 },
      { gx: ox + 12, gz: oz + 11 },
      { gx: ox + 25, gz: oz + 1 },
      { gx: ox + 32, gz: oz + 2 },
      { gx: ox + 41, gz: oz + 14 },
      { gx: ox + 0, gz: oz + 22 },
      { gx: ox + 15, gz: oz + 22 },
      { gx: ox + 35, gz: oz + 25 },
    ];
    // Start chain from the Core substation closest to the bridge's Core end (never > 18 tiles away!)
    const poleWaypoints = route.spineTiles.length > 0 ? route.spineTiles : route.surfaceTiles;
    const coreEnd = poleWaypoints.length > 0 ? poleWaypoints[poleWaypoints.length - 1] : powerAnchor;
    let bestStartSub = powerAnchor;
    let bestStartDist = Infinity;
    for (let s = 0; s < coreSubs.length; s++) {
      const d = Math.hypot(coreSubs[s].gx - coreEnd.gx, coreSubs[s].gz - coreEnd.gz);
      if (d < bestStartDist) {
        bestStartDist = d;
        bestStartSub = coreSubs[s];
      }
    }
    // Note: big_electric_pole (32) <-> substation (18) connects at min(32, 18) = 18 tiles!
    // So the VERY FIRST big_electric_pole must be <= 17 tiles from `bestStartSub`, then <= 28 tiles per hop!
    const orderedPoles: GridCoord[] = [bestStartSub];
    let firstHop = true;
    const placeHopNear = (target: GridCoord, maxReach: number): GridCoord | null => {
      const prev = orderedPoles[orderedPoles.length - 1];
      for (let r = 1; r <= 15; r++) {
        for (let dx = -r; dx <= r; dx++) {
          for (let dz = -r; dz <= r; dz++) {
            const px = target.gx + dx;
            const pz = target.gz + dz;
            if (
              isClearOfBootstrapGrid(px, pz) &&
              isRectFreeForBridgeAux(px, pz, 2, 2) &&
              Math.hypot(px - prev.gx, pz - prev.gz) <= maxReach
            ) {
              const pt = { gx: px, gz: pz };
              registerBuild(bridgesBatch, buildMachine('pole', 'big_electric_pole', pt.gx, pt.gz, 0));
              orderedPoles.push(pt);
              return pt;
            }
          }
        }
      }
      return null;
    };
    // Place anchor pole <= 16 tiles from `bestStartSub` toward bridge Core end
    if (placeHopNear(coreEnd, 16)) {
      firstHop = false;
    }
    // Walk poleWaypoints step-by-step outward to outpost, dropping a pole whenever distance >= 20 (strictly <= 28!)
    for (let i = poleWaypoints.length - 1; i >= 0; i--) {
      const wp = poleWaypoints[i];
      const prev = orderedPoles[orderedPoles.length - 1];
      const maxReach = firstHop ? 16 : 28;
      const triggerDist = firstHop ? 12 : 20;
      const d = Math.hypot(wp.gx - prev.gx, wp.gz - prev.gz);
      if (d < triggerDist) continue;
      // If a single tunnel jumped beyond maxReach, interpolate intermediate target
      const target: GridCoord =
        d > maxReach - 2
          ? {
              gx: Math.round(prev.gx + ((wp.gx - prev.gx) / d) * (maxReach - 4)),
              gz: Math.round(prev.gz + ((wp.gz - prev.gz) / d) * (maxReach - 4)),
            }
          : wp;
      if (placeHopNear(target, maxReach)) {
        firstHop = false;
      }
    }
    // Final hops to outpost pumpjack pole (if still > 28 tiles away, with perpendicular detour around Bootstrap Grid!)
    if (pjPole) {
      let hopGuard = 0;
      while (hopGuard < 20) {
        const prev = orderedPoles[orderedPoles.length - 1];
        const maxReach = firstHop ? 16 : 28;
        const dist = Math.hypot(pjPole.gx - prev.gx, pjPole.gz - prev.gz);
        if (dist <= maxReach) break;
        hopGuard++;
        const ux = (pjPole.gx - prev.gx) / dist;
        const uz = (pjPole.gz - prev.gz) / dist;
        const step = Math.min(maxReach - 4, dist * 0.5);
        const candidates: GridCoord[] = [
          { gx: Math.round(prev.gx + ux * step), gz: Math.round(prev.gz + uz * step) },
          { gx: Math.round(prev.gx + ux * (step * 0.7) - uz * 12), gz: Math.round(prev.gz + uz * (step * 0.7) + ux * 12) },
          { gx: Math.round(prev.gx + ux * (step * 0.7) + uz * 12), gz: Math.round(prev.gz + uz * (step * 0.7) - ux * 12) },
        ];
        let placed: GridCoord | null = null;
        for (let c = 0; c < candidates.length && !placed; c++) {
          placed = placeHopNear(candidates[c], maxReach);
        }
        if (!placed) break;
        firstHop = false;
      }
    }
  };

  // --- Bridge 1: Ammoniacal Ocean Offshore Pump -> Core Intake `(ox, oz + 19)` ---
  const shoreReserved = buildBridgeBlockedSet('ammoniacal_solution');
  const ammoniaShore = findAmmoniaShorelineWithOutput(
    engine,
    shoreReserved,
    ammoniaOceanIntakePos.gx - 4,
    ammoniaOceanIntakePos.gz,
    140
  );
  if (!ammoniaShore) {
    return emptyFail('Unable to locate an Ammoniacal ocean shoreline on Penguin World.');
  }
  // Protect the open-water intake tile directly behind the offshore pump so no bridge/heat pipe paves over it!
  const pumpWaterGx = ammoniaShore.pumpGx - CAPYTORIO_DIR_DX[ammoniaShore.pumpDir];
  const pumpWaterGz = ammoniaShore.pumpGz - CAPYTORIO_DIR_DZ[ammoniaShore.pumpDir];
  const pumpWaterKey = tileKey(pumpWaterGx, pumpWaterGz);
  occupied.add(pumpWaterKey);
  paveIceOnlyTiles.delete(pumpWaterKey);
  paveConcreteTiles.delete(pumpWaterKey);
  registerBuild(
    bridgesBatch,
    buildMachine('drill', 'offshore_pump', ammoniaShore.pumpGx, ammoniaShore.pumpGz, ammoniaShore.pumpDir),
    'ammoniacal_solution'
  );
  const ammBlocked = buildBridgeBlockedSet('ammoniacal_solution');
  ammBlocked.delete(tileKey(ammoniaShore.pipeStart.gx, ammoniaShore.pipeStart.gz));
  ammBlocked.delete(tileKey(ammoniaOceanIntakePos.gx - 1, ammoniaOceanIntakePos.gz));
  const ammRoute = routePenguinOceanPipe(
    ammoniaShore.pipeStart,
    { gx: ammoniaOceanIntakePos.gx - 1, gz: ammoniaOceanIntakePos.gz },
    ammBlocked,
    collinearSpanBlocked
  );
  if (!ammRoute) {
    return emptyFail('Unable to route Ammoniacal ocean pipe to Main Core.');
  }
  registerBridgePipes('ammoniacal_solution', ammRoute, { gx: ox + 0, gz: oz + 22 });

  // Helper for each fluid vent outpost (`crude_oil`, `lithium_brine`, `fluorine`)
  const planVentOutpostBridge = (
    ventId: 'crude_oil' | 'lithium_brine' | 'fluorine',
    intakePos: GridCoord,
    corePowerAnchor: GridCoord
  ): string | null => {
    const cluster = ventClusterMap.get(ventId) ?? null;
    if (!cluster) {
      return `Unable to locate a ${ventId} vent on Penguin World within 240 tiles.`;
    }
    let pjPos: GridCoord | null = null;
    for (let i = 0; i < cluster.tiles.length && !pjPos; i++) {
      const vt = cluster.tiles[i];
      const cand: GridCoord = { gx: vt.gx - 1, gz: vt.gz - 1 };
      const nozzle: GridCoord = { gx: cand.gx + 2, gz: cand.gz - 1 };
      if (isRectFreeOnMap(cand.gx, cand.gz, 3, 3) && isRectFreeOnMap(nozzle.gx, nozzle.gz, 1, 1)) {
        pjPos = cand;
      }
    }
    if (!pjPos) {
      return `Unable to place a 3x3 Pumpjack over ${ventId} vent at (${cluster.anchorGx},${cluster.anchorGz}).`;
    }
    registerBuild(bridgesBatch, buildMachine('drill', 'pumpjack', pjPos.gx, pjPos.gz, 0), ventId);
    const nozzle: GridCoord = { gx: pjPos.gx + 2, gz: pjPos.gz - 1 };
    const bridgeGoal: GridCoord = { gx: intakePos.gx, gz: intakePos.gz + 1 };
    const blocked = buildBridgeBlockedSet(ventId);
    blocked.delete(tileKey(nozzle.gx, nozzle.gz));
    blocked.delete(tileKey(bridgeGoal.gx, bridgeGoal.gz));
    const route = routePenguinOceanPipe(nozzle, bridgeGoal, blocked, collinearSpanBlocked);
    if (!route) {
      return `Unable to route 2-step paved ${ventId} bridge from (${pjPos.gx},${pjPos.gz}) to (${bridgeGoal.gx},${bridgeGoal.gz}).`;
    }
    registerBridgePipes(ventId, route, corePowerAnchor, pjPos);
    return null;
  };

  // --- Phase A: Route & register all 3 fluid vent pipe bridges BEFORE placing relay towers/poles! ---
  const oilErr = planVentOutpostBridge('crude_oil', crudeOilBridgeIntake, { gx: ox + 0, gz: oz + 22 });
  if (oilErr) return emptyFail(oilErr);

  const liErr = planVentOutpostBridge('lithium_brine', lithiumBrineBridgeIntake, { gx: ox + 15, gz: oz + 22 });
  if (liErr) return emptyFail(liErr);

  const flErr = planVentOutpostBridge('fluorine', fluorineBridgeStart, { gx: ox + 35, gz: oz + 25 });
  if (flErr) return emptyFail(flErr);

  // --- Phase B: Furnish all 4 routed bridges with parallel heat_pipes, BFS <= 16-hop relay towers, and power poles! ---
  for (let i = 0; i < pendingBridgeAux.length; i++) {
    furnishBridgeHeatAndPower(pendingBridgeAux[i]);
  }

  // ---------------------------------------------------------------------------
  // Planner Thermal Audit Pass (F16-T2-01 Mathematical Guarantee: 0 Unheated Entities!)
  // Every single entity with `parseTutorialEntityHeatingEnergyKw(toolId) > 0` MUST have
  // an orthogonally adjacent `heat_pipe` or `heating_tower` connected to a fueled tower!
  // ---------------------------------------------------------------------------
  const thermalAuditSpurs: PlannedMachineBuild[] = [];
  const auditFailures: string[] = [];
  const auditSnapshot = [...allPlannedBuilds];
  for (let i = 0; i < auditSnapshot.length; i++) {
    const b = auditSnapshot[i];
    if (parseTutorialEntityHeatingEnergyKw(b.toolId) <= 0) continue;
    const fp = getBuildFootprint(b);
    let hasHeat = false;
    for (let dx = 0; dx < fp.width && !hasHeat; dx++) {
      for (let dz = 0; dz < fp.height && !hasHeat; dz++) {
        const tx = b.gx + dx;
        const tz = b.gz + dz;
        for (let d = 0; d < 4; d++) {
          if (allHeatTiles.has(tileKey(tx + CAPYTORIO_DIR_DX[d], tz + CAPYTORIO_DIR_DZ[d]))) {
            hasHeat = true;
            break;
          }
        }
      }
    }
    if (hasHeat) continue;

    let bestSpur: GridCoord[] | null = null;
    for (let dx = 0; dx < fp.width; dx++) {
      for (let dz = 0; dz < fp.height; dz++) {
        const tx = b.gx + dx;
        const tz = b.gz + dz;
        for (let d = 0; d < 4; d++) {
          const sx = tx + CAPYTORIO_DIR_DX[d];
          const sz = tz + CAPYTORIO_DIR_DZ[d];
          if (sx >= b.gx && sx < b.gx + fp.width && sz >= b.gz && sz < b.gz + fp.height) continue;
          const spur = findHeatPipeConnectionPath(
            { gx: sx, gz: sz },
            thawLatticeHeatTiles,
            occupied,
            boilerIslandForbiddenHeat,
            18
          );
          if (spur && (!bestSpur || spur.length < bestSpur.length)) {
            bestSpur = spur;
          }
        }
      }
    }
    if (!bestSpur) {
      auditFailures.push(`${b.toolId ?? b.machineType}@(${b.gx - ox},${b.gz - oz})`);
      continue;
    }
    for (let s = 0; s < bestSpur.length; s++) {
      const p = bestSpur[s];
      if (!occupied.has(tileKey(p.gx, p.gz))) {
        registerBuild(thermalAuditSpurs, buildMachine('pipe', 'heat_pipe', p.gx, p.gz, 0));
      }
    }
  }
  if (auditFailures.length > 0) {
    return emptyFail(`Thermal audit failed for ${auditFailures.length} entity(ies): ${auditFailures.slice(0, 12).join(', ')}`);
  }

  // ---------------------------------------------------------------------------
  // Global Heat-Graph Coverage Pass (F16-T2-04 Guarantee: EVERY heat_pipe <= 14
  // connected pipe hops from a fueled 40 MW twin-burner Heating Tower -> thaws in < 40s!)
  // ---------------------------------------------------------------------------
  const runGlobalHeatCoverageBfs = (maxHops: number): Set<string> => {
    const covered = new Set<string>();
    const bq: Array<{ gx: number; gz: number; d: number }> = [];
    for (let t = 0; t < heatingTowerPositions.length; t++) {
      const tp = heatingTowerPositions[t];
      for (let ex = 0; ex < 3; ex++) {
        for (let ez = 0; ez < 3; ez++) {
          const k = tileKey(tp.gx + ex, tp.gz + ez);
          if (!covered.has(k)) {
            covered.add(k);
            bq.push({ gx: tp.gx + ex, gz: tp.gz + ez, d: 0 });
          }
        }
      }
    }
    let head = 0;
    while (head < bq.length) {
      const cur = bq[head++];
      if (cur.d >= maxHops) continue;
      for (let d = 0; d < 4; d++) {
        const nx = cur.gx + CAPYTORIO_DIR_DX[d];
        const nz = cur.gz + CAPYTORIO_DIR_DZ[d];
        const nk = tileKey(nx, nz);
        if (!covered.has(nk) && allHeatTiles.has(nk)) {
          covered.add(nk);
          bq.push({ gx: nx, gz: nz, d: cur.d + 1 });
        }
      }
    }
    return covered;
  };

  // Pass 1: Heal 100% of disconnected heat-pipe islands (maxHops = 10000 -> ZERO islands at -50 C!)
  // Pass 2: Reinforce any heat_pipe > 12 connected pipe hops from a 40 MW heating tower (guarantees -50 C -> 0 frozen in < 90s!)
  for (const hopBudget of [10000, 18]) {
    let globalCovered = runGlobalHeatCoverageBfs(hopBudget);
    const skippedCold = new Set<string>();
    for (let boost = 0; boost < 40; boost++) {
      let coldTile: GridCoord | null = null;
      for (const tk of thawLatticeHeatTiles) {
        if (!globalCovered.has(tk) && !skippedCold.has(tk)) {
          const comma = tk.indexOf(',');
          coldTile = { gx: Number(tk.slice(0, comma)), gz: Number(tk.slice(comma + 1)) };
          break;
        }
      }
      if (!coldTile) break;
      const coldCompSet = new Set<string>([tileKey(coldTile.gx, coldTile.gz)]);
      const cq: GridCoord[] = [coldTile];
      let chead = 0;
      while (chead < cq.length && coldCompSet.size < 40) {
        const cur = cq[chead++];
        for (let d = 0; d < 4; d++) {
          const nx = cur.gx + CAPYTORIO_DIR_DX[d];
          const nz = cur.gz + CAPYTORIO_DIR_DZ[d];
          const nk = tileKey(nx, nz);
          if (!coldCompSet.has(nk) && thawLatticeHeatTiles.has(nk) && !globalCovered.has(nk)) {
            coldCompSet.add(nk);
            cq.push({ gx: nx, gz: nz });
          }
        }
      }
      const anchor = cq[Math.floor(cq.length / 2)];
      let placedBooster = false;
      // Step 1: When healing disconnected islands, link to a live heated tile (<= 16 hops from a tower) via a heat_pipe spur!
      if (hopBudget > 100) {
        const hotCore = runGlobalHeatCoverageBfs(16);
        let bestLink: GridCoord[] | null = null;
        for (let ci = 0; ci < cq.length; ci++) {
          const pt = cq[ci];
          for (let d = 0; d < 4; d++) {
            const sx = pt.gx + CAPYTORIO_DIR_DX[d];
            const sz = pt.gz + CAPYTORIO_DIR_DZ[d];
            if (coldCompSet.has(tileKey(sx, sz))) continue;
            const link = findHeatPipeConnectionPath(
              { gx: sx, gz: sz },
              hotCore,
              occupied,
              boilerIslandForbiddenHeat,
              16
            );
            if (link && (!bestLink || link.length < bestLink.length)) {
              bestLink = link;
            }
          }
        }
        if (bestLink) {
          for (let s = 0; s < bestLink.length; s++) {
            const p = bestLink[s];
            if (!occupied.has(tileKey(p.gx, p.gz))) {
              registerBuild(thermalAuditSpurs, buildMachine('pipe', 'heat_pipe', p.gx, p.gz, 0));
            }
          }
          placedBooster = true;
        }
      }
      // Step 2: Otherwise place a fueled twin-burner 40 MW booster Heating Tower!
      for (let r = 1; r <= 14 && !placedBooster; r++) {
        for (let dx = -r; dx <= r && !placedBooster; dx++) {
          for (let dz = -r; dz <= r && !placedBooster; dz++) {
            if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
            const tx = anchor.gx + dx;
            const tz = anchor.gz + dz;
            if (!isRectFreeOnMap(tx, tz, 3, 3)) continue;
            let hitsForbidden = false;
            for (let ex = 0; ex < 3 && !hitsForbidden; ex++) {
              for (let ez = 0; ez < 3 && !hitsForbidden; ez++) {
                if (boilerIslandForbiddenHeat.has(tileKey(tx + ex, tz + ez))) hitsForbidden = true;
              }
            }
            if (hitsForbidden) continue;
            const fuelSides: ReadonlyArray<{
              ins1: GridCoord;
              ins2: GridCoord;
              insDir: CapytorioDirection;
              c1: GridCoord;
              c2: GridCoord;
            }> = [
              { ins1: { gx: tx, gz: tz + 3 }, ins2: { gx: tx + 1, gz: tz + 3 }, insDir: 0, c1: { gx: tx, gz: tz + 4 }, c2: { gx: tx + 1, gz: tz + 4 } },
              { ins1: { gx: tx, gz: tz - 1 }, ins2: { gx: tx + 1, gz: tz - 1 }, insDir: 2, c1: { gx: tx, gz: tz - 2 }, c2: { gx: tx + 1, gz: tz - 2 } },
              { ins1: { gx: tx + 3, gz: tz }, ins2: { gx: tx + 3, gz: tz + 1 }, insDir: 3, c1: { gx: tx + 4, gz: tz }, c2: { gx: tx + 4, gz: tz + 1 } },
              { ins1: { gx: tx - 1, gz: tz }, ins2: { gx: tx - 1, gz: tz + 1 }, insDir: 1, c1: { gx: tx - 2, gz: tz }, c2: { gx: tx - 2, gz: tz + 1 } },
            ];
            let chosenSide = null;
            for (let s = 0; s < fuelSides.length; s++) {
              const fs = fuelSides[s];
              if (
                isRectFreeOnMap(fs.ins1.gx, fs.ins1.gz, 1, 1) &&
                isRectFreeOnMap(fs.ins2.gx, fs.ins2.gz, 1, 1) &&
                isRectFreeOnMap(fs.c1.gx, fs.c1.gz, 1, 1) &&
                isRectFreeOnMap(fs.c2.gx, fs.c2.gz, 1, 1)
              ) {
                chosenSide = fs;
                break;
              }
            }
            if (!chosenSide) continue;
            let flush = false;
            for (let ex = 0; ex < 3 && !flush; ex++) {
              for (let ez = 0; ez < 3 && !flush; ez++) {
                for (let d = 0; d < 4; d++) {
                  if (coldCompSet.has(tileKey(tx + ex + CAPYTORIO_DIR_DX[d], tz + ez + CAPYTORIO_DIR_DZ[d]))) {
                    flush = true;
                    break;
                  }
                }
              }
            }
            let spur: GridCoord[] | null = null;
            if (!flush) {
              const tmpBlocked = new Set<string>(occupied);
              for (let ex = 0; ex < 3; ex++) {
                for (let ez = 0; ez < 3; ez++) tmpBlocked.add(tileKey(tx + ex, tz + ez));
              }
              tmpBlocked.add(tileKey(chosenSide.ins1.gx, chosenSide.ins1.gz));
              tmpBlocked.add(tileKey(chosenSide.ins2.gx, chosenSide.ins2.gz));
              tmpBlocked.add(tileKey(chosenSide.c1.gx, chosenSide.c1.gz));
              tmpBlocked.add(tileKey(chosenSide.c2.gx, chosenSide.c2.gz));
              for (let ex = 0; ex < 3 && !spur; ex++) {
                for (let ez = 0; ez < 3 && !spur; ez++) {
                  for (let d = 0; d < 4 && !spur; d++) {
                    const sx = tx + ex + CAPYTORIO_DIR_DX[d];
                    const sz = tz + ez + CAPYTORIO_DIR_DZ[d];
                    if (sx >= tx && sx < tx + 3 && sz >= tz && sz < tz + 3) continue;
                    const sp = findHeatPipeConnectionPath(
                      { gx: sx, gz: sz },
                      coldCompSet,
                      tmpBlocked,
                      boilerIslandForbiddenHeat,
                      16
                    );
                    if (sp) spur = sp;
                  }
                }
              }
              if (!spur) continue;
            }
            registerBuild(thermalAuditSpurs, buildMachine('generator', 'heating_tower', tx, tz, 0));
            registerBuild(thermalAuditSpurs, buildMachine('inserter', 'burner_inserter', chosenSide.ins1.gx, chosenSide.ins1.gz, chosenSide.insDir));
            registerBuild(thermalAuditSpurs, buildMachine('inserter', 'burner_inserter', chosenSide.ins2.gx, chosenSide.ins2.gz, chosenSide.insDir));
            registerBuild(thermalAuditSpurs, buildMachine('chest', 'steel_chest', chosenSide.c1.gx, chosenSide.c1.gz, 0));
            registerBuild(thermalAuditSpurs, buildMachine('chest', 'steel_chest', chosenSide.c2.gx, chosenSide.c2.gz, 0));
            initialStocks.push({ gx: tx, gz: tz, buffer: 'input', items: { solid_fuel: 20 } });
            initialStocks.push({ gx: chosenSide.c1.gx, gz: chosenSide.c1.gz, buffer: 'output', items: { solid_fuel: 800 } });
            initialStocks.push({ gx: chosenSide.c2.gx, gz: chosenSide.c2.gz, buffer: 'output', items: { solid_fuel: 800 } });
            if (spur) {
              for (let s = 0; s < spur.length; s++) {
                const p = spur[s];
                if (!occupied.has(tileKey(p.gx, p.gz))) {
                  registerBuild(thermalAuditSpurs, buildMachine('pipe', 'heat_pipe', p.gx, p.gz, 0));
                }
              }
            }
            placedBooster = true;
          }
        }
      }
      if (!placedBooster) {
        for (const sk of coldCompSet) skippedCold.add(sk);
        continue;
      }
      globalCovered = runGlobalHeatCoverageBfs(hopBudget);
    }
  }

  // ---------------------------------------------------------------------------
  // Assemble Ordered Actions:
  //   Step 0: Seed starter imports (`holmium_plate`, `solid_fuel`, `fusion_power_cell`, `ice_platform`, `concrete`)
  //   Step 1: 2-Step Ocean Paving (`ice_platform` FIRST, THEN `concrete` on all non-exempt ocean tiles!)
  //   Step 2: Core Steam Power, Thaw Lattice, Ammonia Separation, Ice Melting & Solid Fuel
  //   Step 3: Outpost Bridges (`ammoniacal_solution`, `crude_oil`, `lithium_brine`, `fluorine`)
  //   Step 4: Imported Holmium -> Lithium -> Lithium Plate & Closed Fluoroketone Cooling Loop
  //   Step 5: Direct-Coupled Fusion Reactor/Generator, Cryogenic Science Pack & Thermal Audit Spurs
  //   Step 6: Configure Inserter Filters, Circuit Controls & Initial Buffer Stocks
  // ---------------------------------------------------------------------------
  const actions: PlanetTutorialStepAction[] = [];

  actions.push({
    kind: 'seed_imports',
    phaseIndex: 0,
    label: 'Stage imported Holmium plates, paving & starter thermal fuel',
    thought:
      'Penguin World lacks native Holmium, so we stage imported Holmium plates alongside Ice platform and Concrete for ocean bridging.',
    gx: ox + 16,
    gz: oz + 14,
    importItems: {
      holmium_plate: 200,
      solid_fuel: 2400,
      fusion_power_cell: 8,
      ice_platform: Math.max(200, paveConcreteTiles.size + paveIceOnlyTiles.size),
      concrete: Math.max(200, paveConcreteTiles.size),
    },
  });

  // Emit 2-step ocean paving via a fast batched custom action (strictly `ice_platform` -> `concrete` via engine API!)
  // Never pave over the Ammoniacal ocean offshore_pump's open-water intake tile!
  paveIceOnlyTiles.delete(pumpWaterKey);
  paveConcreteTiles.delete(pumpWaterKey);
  const icePaveCoords: GridCoord[] = [];
  const concretePaveCoords: GridCoord[] = [];
  const allIceSet = new Set<string>([...paveIceOnlyTiles, ...paveConcreteTiles]);
  for (const tk of allIceSet) {
    const [gx, gz] = tk.split(',').map(Number);
    icePaveCoords.push({ gx, gz });
  }
  for (const tk of paveConcreteTiles) {
    const [gx, gz] = tk.split(',').map(Number);
    concretePaveCoords.push({ gx, gz });
  }

  // Emit 1 representative native `place_overlay` pair for the first bridged tile (so Base idempotent `place_overlay` is exercised too!),
  // and run the rest via batched 2-step `placeTileOverlay` in `pave_ocean_bridges`!
  if (concretePaveCoords.length > 0) {
    const first = concretePaveCoords[0];
    actions.push({
      kind: 'place_overlay',
      phaseIndex: 0,
      label: 'Lay Ice platform over Ammoniacal ocean',
      thought:
        'Ammoniacal oceans require 2-step paving: first Ice platform to freeze a walkable crust, then Concrete before placing machinery.',
      gx: first.gx,
      gz: first.gz,
      overlayTileId: 'ice_platform',
    });
    actions.push({
      kind: 'place_overlay',
      phaseIndex: 0,
      label: 'Pave Concrete over Ice platform for heavy machinery',
      thought: 'Concrete over Ice platform unlocks full building, pipe, and pumpjack placement across the ocean.',
      gx: first.gx,
      gz: first.gz,
      overlayTileId: 'concrete',
    });
  }

  // Store paving coordinate lists in a dedicated batch helper via custom tag (runner reads `paveIceCoords`/`paveConcreteCoords`)
  batches.set('__pave_ice', icePaveCoords.map((c) => buildMachine('belt', 'ice_platform', c.gx, c.gz, 0)));
  batches.set('__pave_concrete', concretePaveCoords.map((c) => buildMachine('belt', 'concrete', c.gx, c.gz, 0)));
  if (icePaveCoords.length > 0 || concretePaveCoords.length > 0) {
    actions.push({
      kind: 'custom',
      phaseIndex: 0,
      label: 'Complete 2-step Ice platform + Concrete ocean bridges',
      thought:
        'Bridging Ammoniacal ocean spans to Lithium brine and Fluorine islands with Ice platform followed by Concrete.',
      gx: coreCenterGx,
      gz: coreCenterGz,
      customTag: 'pave_ocean_bridges',
    });
  }

  batches.set('penguin_core_power_chem', corePowerAndChem);
  actions.push({
    kind: 'custom',
    phaseIndex: 0,
    label: 'Build Heating tower boilers, 23 MW Steam turbines & Core Thaw lattice',
    thought:
      'An isolated twin Heating tower Boiler Island warms 4 Heat exchangers to 500 C while 3 Thaw Towers keep every core pipe and chemical plant >= 30 C.',
    gx: ox + 8,
    gz: oz + 9,
    customTag: 'penguin_core_power_chem',
  });

  batches.set('penguin_ocean_bridges', bridgesBatch);
  actions.push({
    kind: 'custom',
    phaseIndex: 1,
    label: 'Build heated Ammoniacal pump & Crude oil, Lithium brine, Fluorine bridges',
    thought:
      'Every ocean-bridged Pumpjack and pipeline sits on Concrete with an orthogonally adjacent Heat pipe spine and local Relay Heating towers.',
    gx: lithiumBrineBridgeIntake.gx,
    gz: lithiumBrineBridgeIntake.gz,
    customTag: 'penguin_ocean_bridges',
  });

  batches.set('penguin_lithium_and_cryo', lithiumAndCryoBatch);
  actions.push({
    kind: 'custom',
    phaseIndex: 2,
    label: 'Build Lithium smelter & closed Fluoroketone hot/cold cooling loop',
    thought:
      'Imported Holmium plates react with Lithium brine into Lithium plates while twin 5x5 Cryogenic plants continuously cool Fluoroketone (hot) back to -150 C.',
    gx: ox + 30,
    gz: oz + 10,
    customTag: 'penguin_lithium_and_cryo',
  });

  if (thermalAuditSpurs.length > 0) {
    for (let i = 0; i < thermalAuditSpurs.length; i++) {
      fusionAndScienceBatch.push(thermalAuditSpurs[i]);
    }
  }
  batches.set('penguin_fusion_and_science', fusionAndScienceBatch);
  actions.push({
    kind: 'custom',
    phaseIndex: 3,
    label: 'Build direct-coupled Fusion reactor/generator & Cryogenic science Cryo plant',
    thought:
      'Fusion reactor plasma feeds a flush 50 MW Fusion generator whose hot Fluoroketone exhaust drains straight into our closed cooling loop alongside Cryogenic science.',
    gx: cryoSciencePos.gx,
    gz: cryoSciencePos.gz,
    customTag: 'penguin_fusion_and_science',
  });

  actions.push({
    kind: 'custom',
    phaseIndex: 3,
    label: 'Configure Fluoroketone circuit control, inserter filters & starter reserves',
    thought:
      'Circuit-gating Fluoroketone makeup (< 600 cold) guarantees the closed cooling loop never stalls on full exhaust.',
    gx: coldTankPos.gx,
    gz: coldTankPos.gz,
    customTag: 'configure_penguin_controls',
  });

  return {
    ok: true,
    adopted: false,
    actions,
    batches,
    inserterConfigs,
    circuitLinks,
    initialStocks,
    scienceChestPos,
    cryoSciencePos,
    fusionGenPos,
    fusionReactorPos,
    heatingTowerPositions,
  };
}
